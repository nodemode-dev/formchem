import math

import numpy as np
from rdkit.Chem import AllChem

from app.services.three_d import ENGINE, ThreeDError, forcefield, molecule, warning

UNIT = {"distance": "Å", "angle": "°", "dihedral": "°"}
KINDS = {2: "distance", 3: "angle", 4: "dihedral"}
CHARGE_KINDS = ("gasteiger", "mmff")
ESP_LABEL = "approximate, from empirical charges"


def point(conformer: dict, label: str) -> np.ndarray:
    owner, tag = molecule.split(label)
    if not tag:
        found = (conformer.get("coords") or {}).get(owner)
    else:
        table = conformer.get("h" if tag[0] == molecule.H_TAG else "expanded") or {}
        seq = table.get(owner) or []
        try:
            k = int(tag[1:])
        except ValueError:
            k = -1
        found = seq[k] if 0 <= k < len(seq) else None
    if not isinstance(found, list) or len(found) != 3:
        raise ThreeDError(f"The conformer has no atom {label}.")
    return np.array([float(v) for v in found])


def distance(p: np.ndarray, q: np.ndarray) -> float:
    return float(np.linalg.norm(p - q))


def angle(p: np.ndarray, q: np.ndarray, r: np.ndarray) -> float:
    u, v = p - q, r - q
    nu, nv = np.linalg.norm(u), np.linalg.norm(v)
    if nu < 1e-9 or nv < 1e-9:
        raise ThreeDError("Two of the atoms sit on the same point.")
    return math.degrees(math.acos(max(-1.0, min(1.0, float(np.dot(u, v) / (nu * nv))))))


def dihedral(p: np.ndarray, q: np.ndarray, r: np.ndarray, s: np.ndarray) -> float:
    b0, b1, b2 = q - p, r - q, s - r
    n1, n2 = np.cross(b0, b1), np.cross(b1, b2)
    if np.linalg.norm(n1) < 1e-9 or np.linalg.norm(n2) < 1e-9:
        raise ThreeDError("Three of the atoms are on one line, so the dihedral is undefined.")
    m1 = np.cross(n1, b1 / np.linalg.norm(b1))
    return math.degrees(math.atan2(float(np.dot(m1, n2)), float(np.dot(n1, n2))))


def measure(conformer: dict, ids: list[str]) -> dict:
    kind = KINDS.get(len(ids))
    if kind is None:
        raise ThreeDError("Give two atoms for a distance, three for an angle or four for a dihedral.")
    if len(set(ids)) != len(ids):
        raise ThreeDError("The atoms must be different.")
    pts = [point(conformer, a) for a in ids]
    if kind == "distance":
        value = round(distance(*pts), 3)
    elif kind == "angle":
        value = round(angle(*pts), 1)
    else:
        value = round(dihedral(*pts), 1)
        value = 180.0 if value == -180.0 else value
    return {"kind": kind, "value": value + 0.0, "unit": UNIT[kind], "atoms": ids, "conformer": conformer.get("id"),
            "method": conformer.get("method")}


def charges(frag: dict, expansions: dict | None, kind: str = "gasteiger") -> dict:
    if kind not in CHARGE_KINDS:
        raise ThreeDError(f"kind must be one of {', '.join(CHARGE_KINDS)}")
    model = molecule.prepare(frag, expansions)
    notes: list[dict] = []
    values: list[float] | None = None
    method = "Gasteiger-Marsili"
    if kind == "mmff":
        props = forcefield.mmff_properties(model.mol)
        if props is None:
            notes.append(warning("mmff_charges_unavailable", "MMFF94 has no parameters for this structure; Gasteiger charges are shown instead."))
        else:
            values = [float(props.GetMMFFPartialCharge(i)) for i in range(model.mol.GetNumAtoms())]
            method = "MMFF94"
    if values is None:
        AllChem.ComputeGasteigerCharges(model.mol)
        values = []
        bad = []
        for a in model.mol.GetAtoms():
            q = a.GetDoubleProp("_GasteigerCharge") if a.HasProp("_GasteigerCharge") else float("nan")
            if not math.isfinite(q):
                bad.append(model.labels[a.GetIdx()])
                q = 0.0
            values.append(q)
        if bad:
            notes.append(warning("charges_missing", "No Gasteiger parameters for some atoms; they read 0.", [b for b in bad if ":" not in b]))
    out_atoms: dict[str, float] = {}
    groups: dict[str, dict[str, list[float]]] = {molecule.H_TAG: {}, molecule.X_TAG: {}}
    for label, q in zip(model.labels, values):
        owner, tag = molecule.split(label)
        if tag:
            groups[tag[0]].setdefault(owner, []).append(round(q, 4))
        else:
            out_atoms[owner] = round(q, 4)
    out = {"kind": kind, "method": method, "engine": ENGINE, "charges": out_atoms, "h": groups[molecule.H_TAG],
           "range": [round(min(values), 4), round(max(values), 4)] if values else [0.0, 0.0], "label": ESP_LABEL, "warnings": notes}
    if groups[molecule.X_TAG]:
        out["expanded"] = groups[molecule.X_TAG]
    return out
