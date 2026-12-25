import json
import sys
from functools import lru_cache
from pathlib import Path

from rdkit import Chem, rdBase

from app.core import config
from app.core.native import available
from app.services.chem import convert, ids

PT = Chem.GetPeriodicTable() if available("rdkit") else Chem.PeriodicTable
ELECTRON_MASS = 0.000548579909
PRUNE = 1e-4
WEIGHTS_FILE = "atomic_weights.json"


def _weights_path() -> Path:
    if getattr(sys, "frozen", False):
        return config.resource_dir() / "app" / "data" / WEIGHTS_FILE
    return Path(__file__).resolve().parents[2] / "data" / WEIGHTS_FILE


@lru_cache(maxsize=1)
def weight_table() -> dict:
    try:
        raw = json.loads(_weights_path().read_text(encoding="utf-8"))
        weights = {PT.GetAtomicNumber(s): float(v) for s, v in raw["weights"].items()}
        return {"table": str(raw["table"]), "year": int(raw["year"]), "source": str(raw["source"]), "weights": weights}
    except (OSError, ValueError, KeyError, TypeError, RuntimeError, AttributeError):
        return {"table": "RDKit periodic table", "year": None, "source": "the CIAAW table file was not found; RDKit values used", "weights": {}}


def weight_method() -> str:
    t = weight_table()
    if not t["weights"]:
        return f"RDKit {rdBase.rdkitVersion} periodic table (the CIAAW table file is missing)"
    return f"{t['table']}: standard atomic weights, conventional values where CIAAW gives an interval; elements without a standard weight use RDKit"


def _isotope_mass(z: int, iso: int) -> float:
    m = PT.GetMassForIsotope(z, iso)
    return m if m > 0 else float(iso)


def standard_weight(z: int) -> float:
    return weight_table()["weights"].get(z) or PT.GetAtomicWeight(z)


def _average(z: int, iso: int) -> float:
    return _isotope_mass(z, iso) if iso else standard_weight(z)


unit_weight = _average


def _mono(z: int, iso: int) -> float:
    return _isotope_mass(z, iso) if iso else PT.GetMostCommonIsotopeMass(z)


@lru_cache(maxsize=128)
def isotopes(z: int) -> tuple[tuple[int, float, float], ...]:
    centre = int(round(PT.GetAtomicWeight(z)))
    found = []
    for n in range(max(1, centre - 20), centre + 21):
        p = PT.GetAbundanceForIsotope(z, n)
        if p > 0:
            found.append((n, PT.GetMassForIsotope(z, n), p / 100.0))
    if not found:
        n = PT.GetMostCommonIsotope(z)
        found = [(n, PT.GetMostCommonIsotopeMass(z), 1.0)]
    total = sum(p for _, _, p in found)
    return tuple((n, m, p / total) for n, m, p in found)


def counts(mol: Chem.Mol) -> tuple[dict[tuple[int, int], int], int]:
    c, _labels, charge = ids.formula_counts(mol)
    return c, charge


def average_mass(mol: Chem.Mol) -> float:
    c, _ = counts(mol)
    return sum(_average(z, iso) * n for (z, iso), n in c.items())


def exact_mass(mol: Chem.Mol) -> float:
    c, charge = counts(mol)
    return sum(_mono(z, iso) * n for (z, iso), n in c.items()) - charge * ELECTRON_MASS


def mz(mol: Chem.Mol) -> float | None:
    _, charge = counts(mol)
    return exact_mass(mol) / abs(charge) if charge else None


def elemental_analysis(mol: Chem.Mol) -> dict[str, float]:
    c, _ = counts(mol)
    by_symbol: dict[str, float] = {}
    for (z, iso), n in c.items():
        sym = PT.GetElementSymbol(z)
        by_symbol[sym] = by_symbol.get(sym, 0.0) + _average(z, iso) * n
    total = sum(by_symbol.values())
    if total <= 0:
        return {}
    order = ids.hill({(PT.GetAtomicNumber(s), 0): 1 for s in by_symbol})
    keys = sorted(by_symbol, key=lambda s: order.find(s) if s in order else 999)
    return {s: round(by_symbol[s] / total * 100, 2) for s in keys}


def _convolve(dist: dict[int, list[float]], peaks: list[tuple[int, float, float]]) -> dict[int, list[float]]:
    out: dict[int, list[float]] = {}
    for n1, (p1, ms1) in dist.items():
        for n2, m2, p2 in peaks:
            p = p1 * p2
            slot = out.setdefault(n1 + n2, [0.0, 0.0])
            slot[0] += p
            slot[1] += ms1 * p2 + m2 * p
    top = max(v[0] for v in out.values())
    return {k: v for k, v in out.items() if v[0] >= top * PRUNE * 1e-2}


def isotope_pattern(mol: Chem.Mol, max_peaks: int = 10) -> list[dict]:
    c, charge = counts(mol)
    if not c:
        return []
    dist: dict[int, list[float]] = {0: [1.0, 0.0]}
    for (z, iso), n in sorted(c.items()):
        peaks = [(iso, _isotope_mass(z, iso), 1.0)] if iso else list(isotopes(z))
        for _ in range(n):
            dist = _convolve(dist, peaks)
    top = max(v[0] for v in dist.values())
    z_abs = abs(charge) or 1
    rows = []
    for nominal, (p, ms) in dist.items():
        rel = p / top * 100
        if rel >= PRUNE * 100:
            mass = ms / p - charge * ELECTRON_MASS
            rows.append({"nominal": nominal, "mass": round(mass, 4), "mz": round(mass / z_abs, 4), "intensity": round(rel, 2)})
    rows.sort(key=lambda r: -r["intensity"])
    rows = rows[:max_peaks]
    rows.sort(key=lambda r: r["mass"])
    return rows


FRAGMENT_LIMIT = 200


def _piece(mol: Chem.Mol, atoms: set[int]) -> dict:
    counts: dict[tuple[int, int], int] = {}
    charge = 0
    for i in atoms:
        a = mol.GetAtomWithIdx(i)
        charge += a.GetFormalCharge()
        if not a.GetAtomicNum():
            continue
        counts[(a.GetAtomicNum(), a.GetIsotope())] = counts.get((a.GetAtomicNum(), a.GetIsotope()), 0) + 1
        if a.GetTotalNumHs():
            counts[(1, 0)] = counts.get((1, 0), 0) + a.GetTotalNumHs()
    exact = sum(_mono(z, iso) * n for (z, iso), n in counts.items())
    return {"formula": ids.hill(counts, [], charge), "exact_mass": round(exact, 4), "cation_mz": round(exact - ELECTRON_MASS, 4)}


def fragments(conv: convert.Conversion, bond_ids: list[str] | None = None) -> dict:
    mol = conv.mol
    wanted = set(bond_ids or [])
    rows = []
    for b in mol.GetBonds():
        bid = conv.bond_id(b.GetIdx())
        if wanted and bid not in wanted:
            continue
        if b.IsInRing() or b.GetBondType() != Chem.BondType.SINGLE or not bid:
            continue
        cut = Chem.FragmentOnBonds(mol, [b.GetIdx()], addDummies=False)
        parts = Chem.GetMolFrags(cut, asMols=False, sanitizeFrags=False)
        if len(parts) != 2 + len(Chem.GetMolFrags(mol, asMols=False, sanitizeFrags=False)) - 1:
            continue
        begin = next(p for p in parts if b.GetBeginAtomIdx() in p)
        end = next(p for p in parts if b.GetEndAtomIdx() in p)
        left, right = _piece(mol, set(begin)), _piece(mol, set(end))
        rows.append({"bond": bid, "atoms": [conv.owner[b.GetBeginAtomIdx()], conv.owner[b.GetEndAtomIdx()]], "pieces": [left, right]})
        if len(rows) >= FRAGMENT_LIMIT:
            break
    return {"cuts": rows, "method": "homolytic cut of each acyclic single bond; each piece keeps the hydrogens it had, exact mass from the most abundant isotopes, "
            "cation m/z with one electron removed; a sketch for reading spectra, not a fragmentation prediction"}


def properties(conv: convert.Conversion) -> dict:
    mol = conv.mol
    shown = Chem.Mol(mol)
    _, charge = counts(mol)
    m = mz(mol)
    return {
        "formula": ids.formula(shown),
        "components": ids.component_formulas(shown),
        "mw": round(average_mass(mol), 4),
        "mw_method": weight_method(),
        "weights_year": weight_table()["year"],
        "exact_mass": round(exact_mass(mol), 6),
        "charge": charge,
        "mz": round(m, 6) if m is not None else None,
        "elemental_analysis": elemental_analysis(mol),
        "isotope_pattern": isotope_pattern(mol),
        "excluded": sorted({conv.owner[a.GetIdx()] for a in mol.GetAtoms() if a.GetAtomicNum() == 0}),
    }
