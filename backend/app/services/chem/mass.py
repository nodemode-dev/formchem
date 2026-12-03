from functools import lru_cache

from rdkit import Chem

from app.services.chem import convert, ids

PT = Chem.GetPeriodicTable()
ELECTRON_MASS = 0.000548579909
PRUNE = 1e-4


def _isotope_mass(z: int, iso: int) -> float:
    m = PT.GetMassForIsotope(z, iso)
    return m if m > 0 else float(iso)


def _average(z: int, iso: int) -> float:
    return _isotope_mass(z, iso) if iso else PT.GetAtomicWeight(z)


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


def properties(conv: convert.Conversion) -> dict:
    mol = conv.mol
    shown = Chem.Mol(mol)
    _, charge = counts(mol)
    m = mz(mol)
    return {
        "formula": ids.formula(shown),
        "components": ids.component_formulas(shown),
        "mw": round(average_mass(mol), 4),
        "exact_mass": round(exact_mass(mol), 6),
        "charge": charge,
        "mz": round(m, 6) if m is not None else None,
        "elemental_analysis": elemental_analysis(mol),
        "isotope_pattern": isotope_pattern(mol),
        "excluded": sorted({conv.owner[a.GetIdx()] for a in mol.GetAtoms() if a.GetAtomicNum() == 0}),
    }
