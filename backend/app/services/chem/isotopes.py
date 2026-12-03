import re

from rdkit import Chem

from app.services.chem import ids, mass, perceive, warning

PT = Chem.GetPeriodicTable()
PROTON = 1.007276466812
SODIUM_ION = 22.98976928 - mass.ELECTRON_MASS
FINE = 1e-3
KEEP = 1e-7
THRESHOLD = 0.1
MERGE = 0.01
MAX_ATOMS = 20000

Peaks = list[tuple[float, float]]

ADDUCTS = (("[M+H]+", PROTON, 1), ("[M+Na]+", SODIUM_ION, 1), ("[M-H]-", -PROTON, -1))


def _merge(peaks: Peaks, width: float) -> Peaks:
    out: Peaks = []
    for m, p in sorted(peaks):
        if out and m - out[-1][0] <= width:
            m0, p0 = out[-1]
            total = p0 + p
            out[-1] = ((m0 * p0 + m * p) / total, total)
        else:
            out.append((m, p))
    return out


def _prune(peaks: Peaks) -> Peaks:
    top = max(p for _, p in peaks)
    return [(m, p) for m, p in peaks if p >= top * KEEP]


def _convolve(a: Peaks, b: Peaks) -> Peaks:
    return _prune(_merge([(ma + mb, pa * pb) for ma, pa in a for mb, pb in b], FINE))


def _power(base: Peaks, n: int) -> Peaks:
    out: Peaks = [(0.0, 1.0)]
    while n:
        if n & 1:
            out = _convolve(out, base)
        n >>= 1
        if n:
            base = _convolve(base, base)
    return out


def _element(z: int, iso: int) -> Peaks:
    if iso:
        m = PT.GetMassForIsotope(z, iso)
        return [(m if m > 0 else float(iso), 1.0)]
    return [(m, p) for _, m, p in mass.isotopes(z)]


def from_counts(counts: dict[tuple[int, int], int], charge: int = 0, threshold: float = THRESHOLD, merge: float = MERGE) -> dict:
    if sum(counts.values()) > MAX_ATOMS:
        raise ValueError(f"the isotope pattern is limited to {MAX_ATOMS} atoms")
    dist: Peaks = [(0.0, 1.0)]
    for (z, iso), n in sorted(counts.items()):
        if n > 0:
            dist = _convolve(dist, _power(_element(z, iso), n))
    total = sum(p for _, p in dist)
    shift = charge * mass.ELECTRON_MASS
    average = sum(m * p for m, p in dist) / total - shift if counts else 0.0
    merged = _merge(dist, merge)
    top = max(p for _, p in merged)
    z_abs = abs(charge) or 1
    peaks = []
    for m, p in merged:
        rel = p / top * 100
        if rel + 1e-12 < threshold:
            continue
        neutral = m - shift
        peaks.append({"mass": round(neutral, 4), "mz": round(neutral / z_abs, 4), "abundance": round(rel, 2), "fraction": round(p / total, 6)})
    mono = sum(n * (_element(z, iso)[0][0] if iso else PT.GetMostCommonIsotopeMass(z)) for (z, iso), n in counts.items()) - shift
    adducts = []
    if charge == 0 and counts:
        for name, delta, z_ion in ADDUCTS:
            adducts.append({"ion": name, "charge": z_ion, "mz": round(mono + delta, 4)})
    else:
        adducts.append({"ion": f"[M]{'' if z_abs == 1 else z_abs}{'+' if charge > 0 else '-'}", "charge": charge, "mz": round(mono / z_abs, 4)})
    return {
        "formula": ids.hill(counts, [], charge),
        "charge": charge,
        "monoisotopic": round(mono, 4),
        "average": round(average, 4),
        "peaks": peaks,
        "adducts": adducts,
        "threshold": threshold,
        "merge": merge,
        "method": "convolution of RDKit isotope masses and abundances; peaks within 0.01 Da merged, peaks under 0.1 % of the base peak dropped",
    }


def pattern(frag: dict, expansions: dict | None = None, threshold: float = THRESHOLD, merge: float = MERGE) -> dict:
    conv = perceive.prepare(frag, expansions)
    counts, labels, charge = ids.formula_counts(conv.mol)
    if not counts:
        raise ValueError("the structure has no atoms with an element")
    out = from_counts(counts, charge, threshold, merge)
    notes = []
    excluded = sorted({conv.owner[a.GetIdx()] for a in conv.mol.GetAtoms() if a.GetAtomicNum() == 0})
    if excluded or labels:
        notes.append(warning("incomplete", f"{len(excluded) or len(labels)} label(s) or R-group(s) are not counted in the isotope pattern.", excluded))
    out["warnings"] = notes
    return out


FORMULA_PART = re.compile(r"([A-Z][a-z]?)(\d*)")
HYDROGEN_ISOTOPES = {"D": 2, "T": 3}


def _atomic_number(symbol: str) -> int:
    try:
        return PT.GetAtomicNumber(symbol)
    except RuntimeError:
        return 0
CHARGE_TAIL = re.compile(r"([+-])(\d*)$|(\d+)([+-])$")


def parse_formula(text: str) -> tuple[dict[tuple[int, int], int], int]:
    body = text.strip().replace(" ", "")
    charge = 0
    tail = CHARGE_TAIL.search(body)
    if tail:
        sign = tail.group(1) or tail.group(4)
        n = int(tail.group(2) or tail.group(3) or 1)
        charge = n if sign == "+" else -n
        body = body[: tail.start()]
    if not body:
        raise ValueError("give a formula such as C13H18O2")
    counts: dict[tuple[int, int], int] = {}
    pos = 0
    for m in FORMULA_PART.finditer(body):
        if m.start() != pos:
            break
        pos = m.end()
        symbol = m.group(1)
        iso = HYDROGEN_ISOTOPES.get(symbol, 0)
        z = 1 if iso else _atomic_number(symbol)
        if z <= 0:
            raise ValueError(f"{symbol} is not an element")
        counts[(z, iso)] = counts.get((z, iso), 0) + (int(m.group(2)) if m.group(2) else 1)
    if pos != len(body):
        raise ValueError(f"cannot read the formula at '{body[pos:]}'")
    return counts, charge
