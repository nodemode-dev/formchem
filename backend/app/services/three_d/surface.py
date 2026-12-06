import math
import time

import numpy as np
from rdkit import Chem

from app.services.three_d import ENGINE, ThreeDError, molecule

WATER_PROBE = 1.4
RESOLUTIONS = {"low": (100, 0.5), "medium": (400, 0.3), "high": (1600, 0.2)}
SOLVENT_DATA = (
    ("water", "Water", 18.015, 0.997),
    ("methanol", "Methanol", 32.04, 0.791),
    ("ethanol", "Ethanol", 46.07, 0.789),
    ("acetonitrile", "Acetonitrile", 41.05, 0.786),
    ("acetone", "Acetone", 58.08, 0.784),
    ("thf", "Tetrahydrofuran", 72.11, 0.889),
    ("dichloromethane", "Dichloromethane", 84.93, 1.326),
    ("dmso", "Dimethyl sulfoxide", 78.13, 1.100),
    ("chloroform", "Chloroform", 119.38, 1.479),
    ("benzene", "Benzene", 78.11, 0.874),
    ("toluene", "Toluene", 92.14, 0.865),
    ("hexane", "Hexane", 86.18, 0.655),
)
SOLVENT_METHOD = "water 1.4 Å by convention; other solvents scaled from water by the cube root of the molar volume ratio (M / density at 25 °C)"
AREA_METHOD = "Shrake-Rupley dots"
VOLUME_METHOD = "grid points inside the surface"
SES_AREA_METHOD = "grid boundary faces x 2/3 (isotropic estimate)"
RADII = "RDKit van der Waals radii"


def solvents() -> list[dict]:
    water_vm = SOLVENT_DATA[0][2] / SOLVENT_DATA[0][3]
    out = []
    for key, name, mass, density in SOLVENT_DATA:
        r = WATER_PROBE * ((mass / density) / water_vm) ** (1.0 / 3.0)
        out.append({"key": key, "name": name, "probe": round(r, 2), "molar_mass": mass, "density": density})
    return out


def probe_for(solvent: str | None, probe: float | None) -> tuple[float, str | None]:
    if solvent:
        found = next((s for s in solvents() if s["key"] == solvent), None)
        if found is None:
            raise ThreeDError(f"solvent must be one of {', '.join(s['key'] for s in solvents())}")
        return found["probe"], found["key"]
    return (WATER_PROBE if probe is None else float(probe)), None


def sphere_points(n: int) -> np.ndarray:
    k = np.arange(n) + 0.5
    phi = np.arccos(1 - 2 * k / n)
    theta = math.pi * (1 + 5 ** 0.5) * k
    return np.stack([np.cos(theta) * np.sin(phi), np.sin(theta) * np.sin(phi), np.cos(phi)], axis=1)


def _accessible(xyz: np.ndarray, radii: np.ndarray, dots: np.ndarray) -> tuple[np.ndarray, list[np.ndarray]]:
    frac = np.zeros(len(xyz))
    open_dots: list[np.ndarray] = []
    for i, (c, r) in enumerate(zip(xyz, radii)):
        pts = c + r * dots
        near = np.where(np.linalg.norm(xyz - c, axis=1) < r + radii)[0]
        near = near[near != i]
        ok = np.ones(len(pts), dtype=bool)
        for j in near:
            ok &= np.sum((pts - xyz[j]) ** 2, axis=1) >= radii[j] ** 2
        frac[i] = ok.mean()
        open_dots.append(pts[ok])
    return frac, open_dots


def _grid(xyz: np.ndarray, reach: float, h: float) -> tuple[np.ndarray, np.ndarray, tuple[int, int, int]]:
    lo = xyz.min(axis=0) - reach - 2 * h
    hi = xyz.max(axis=0) + reach + 2 * h
    shape = tuple(int(math.ceil(v)) + 1 for v in (hi - lo) / h)
    return lo, np.zeros(shape, dtype=bool), shape


def _fill(mask: np.ndarray, lo: np.ndarray, h: float, centres: np.ndarray, radii: np.ndarray, value: bool = True) -> None:
    shape = mask.shape
    for c, r in zip(centres, radii):
        a = np.maximum(np.floor((c - r - lo) / h).astype(int), 0)
        b = np.minimum(np.ceil((c + r - lo) / h).astype(int) + 1, shape)
        if np.any(b <= a):
            continue
        gx = lo[0] + h * np.arange(a[0], b[0]) - c[0]
        gy = lo[1] + h * np.arange(a[1], b[1]) - c[1]
        gz = lo[2] + h * np.arange(a[2], b[2]) - c[2]
        inside = (gx[:, None, None] ** 2 + gy[None, :, None] ** 2 + gz[None, None, :] ** 2) <= r * r
        view = mask[a[0]:b[0], a[1]:b[1], a[2]:b[2]]
        if value:
            view |= inside
        else:
            view &= ~inside


def _faces(mask: np.ndarray) -> int:
    m = mask.astype(np.int8)
    return int(sum(np.abs(np.diff(np.pad(m, 1), axis=k)).sum() for k in range(3)))


def metrics_for(xyz: np.ndarray, radii: np.ndarray, probe: float = WATER_PROBE, resolution: str = "medium") -> dict:
    if resolution not in RESOLUTIONS:
        raise ThreeDError(f"resolution must be one of {', '.join(RESOLUTIONS)}")
    if not 0 <= probe <= 5:
        raise ThreeDError("probe must be from 0 to 5 Å")
    n_dots, h = RESOLUTIONS[resolution]
    dots = sphere_points(n_dots)
    frac_vdw, _ = _accessible(xyz, radii, dots)
    sas_r = radii + probe
    frac_sas, open_sas = _accessible(xyz, sas_r, dots)
    vdw_area = float(np.sum(frac_vdw * 4 * math.pi * radii ** 2))
    sas_area = float(np.sum(frac_sas * 4 * math.pi * sas_r ** 2))
    lo, vdw_mask, _ = _grid(xyz, float(sas_r.max()), h)
    _fill(vdw_mask, lo, h, xyz, radii)
    sas_mask = np.zeros_like(vdw_mask)
    _fill(sas_mask, lo, h, xyz, sas_r)
    ses_mask = sas_mask.copy()
    if probe > 0:
        centres = np.concatenate([d for d in open_sas if len(d)]) if any(len(d) for d in open_sas) else np.zeros((0, 3))
        _fill(ses_mask, lo, h, centres, np.full(len(centres), probe), value=False)
        ses_mask |= vdw_mask
    voxel = h ** 3
    ses_area = _faces(ses_mask) * h * h * 2.0 / 3.0
    return {
        "vdw": {"area": round(vdw_area, 2), "volume": round(float(vdw_mask.sum()) * voxel, 2), "area_method": AREA_METHOD},
        "sas": {"area": round(sas_area, 2), "volume": round(float(sas_mask.sum()) * voxel, 2), "area_method": AREA_METHOD},
        "ses": {"area": round(ses_area, 2), "volume": round(float(ses_mask.sum()) * voxel, 2), "area_method": SES_AREA_METHOD},
        "probe": round(probe, 3), "resolution": resolution, "dots": n_dots, "grid": h, "volume_method": VOLUME_METHOD,
        "radii": RADII, "units": {"area": "Å²", "volume": "Å³"},
    }


def _conformer_atoms(frag: dict, expansions: dict | None, cid: str | None) -> tuple[np.ndarray, np.ndarray, str]:
    conformer = molecule.find_conformer(frag, cid)
    model = molecule.prepare(frag, expansions)
    pts = np.array(molecule.positions(model, conformer))
    table = Chem.GetPeriodicTable()
    radii = np.array([table.GetRvdw(a.GetAtomicNum()) for a in model.mol.GetAtoms()])
    return pts, radii, conformer.get("id")


def metrics(frag: dict, expansions: dict | None, cid: str | None = None, probe: float | None = None, resolution: str = "medium",
            solvent: str | None = None) -> dict:
    start = time.perf_counter()
    radius, chosen = probe_for(solvent, probe)
    xyz, radii, conf = _conformer_atoms(frag, expansions, cid)
    out = metrics_for(xyz, radii, radius, resolution)
    out.update({"object": frag.get("id"), "conformer": conf, "atoms": len(xyz), "solvent": chosen, "solvent_method": SOLVENT_METHOD if chosen else None,
                "engine": ENGINE, "timing_ms": {"total": round((time.perf_counter() - start) * 1000, 1)}})
    return out
