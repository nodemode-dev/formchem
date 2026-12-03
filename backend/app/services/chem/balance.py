import itertools
import math
from fractions import Fraction

from rdkit import Chem

from app.services.chem import ids, mass, perceive, warning
from app.services.chem.reactions import coefficient
from app.services.chem.rxnio import fragments_in, plain_text

PT = Chem.GetPeriodicTable()
MASS_TOLERANCE = 0.01
MAX_COEFFICIENT = 50
CO_PRODUCTS = (
    ("water", "O", {"H": 2, "O": 1}),
    ("hydrogen chloride", "Cl", {"H": 1, "Cl": 1}),
    ("hydrogen bromide", "Br", {"H": 1, "Br": 1}),
    ("carbon dioxide", "O=C=O", {"C": 1, "O": 2}),
    ("sulfur dioxide", "O=S=O", {"S": 1, "O": 2}),
    ("nitrogen", "N#N", {"N": 2}),
    ("hydrogen", "[H][H]", {"H": 2}),
    ("sodium chloride", "[Na+].[Cl-]", {"Na": 1, "Cl": 1}),
)


def _hill_key(symbols: set[str]):
    has_c = "C" in symbols
    return lambda s: (0 if has_c and s == "C" else 1 if has_c and s == "H" else 2, s)


def species(doc: dict, oid: str) -> dict | None:
    frags = fragments_in(doc, oid)
    if not frags:
        return None
    counts: dict[str, int] = {}
    charge = 0
    generic: list[str] = []
    mw = 0.0
    formulas = []
    for frag in frags:
        conv = perceive.prepare(frag, doc.get("expansions"))
        found, labels, q = ids.formula_counts(conv.mol)
        for (z, _iso), n in found.items():
            sym = PT.GetElementSymbol(z)
            counts[sym] = counts.get(sym, 0) + n
        charge += q
        generic.extend(labels)
        mw += mass.average_mass(conv.mol)
        formulas.append(ids.formula(conv.mol))
    return {"counts": counts, "charge": charge, "generic": generic, "mw": round(mw, 4), "formula": ".".join(f for f in formulas if f)}


def _nullspace(rows: list[list[Fraction]], n: int) -> list[list[Fraction]]:
    m = [list(r) for r in rows]
    pivots: list[int] = []
    r = 0
    for c in range(n):
        p = next((i for i in range(r, len(m)) if m[i][c] != 0), None)
        if p is None:
            continue
        m[r], m[p] = m[p], m[r]
        lead = m[r][c]
        m[r] = [v / lead for v in m[r]]
        for i in range(len(m)):
            if i != r and m[i][c] != 0:
                k = m[i][c]
                m[i] = [a - k * b for a, b in zip(m[i], m[r])]
        pivots.append(c)
        r += 1
        if r == len(m):
            break
    free = [c for c in range(n) if c not in pivots]
    basis = []
    for f in free:
        v = [Fraction(0)] * n
        v[f] = Fraction(1)
        for i, c in enumerate(pivots):
            v[c] = -m[i][f]
        basis.append(v)
    return basis


def solve(left: list[dict], right: list[dict]) -> list[int] | None:
    cols = left + right
    if not cols:
        return None
    symbols = sorted({s for c in cols for s in c["counts"]})
    sign = [1] * len(left) + [-1] * len(right)
    rows = [[Fraction(sign[j] * cols[j]["counts"].get(s, 0)) for j in range(len(cols))] for s in symbols]
    rows.append([Fraction(sign[j] * cols[j]["charge"]) for j in range(len(cols))])
    basis = _nullspace(rows, len(cols))
    if len(basis) != 1:
        return None
    v = basis[0]
    if all(x <= 0 for x in v):
        v = [-x for x in v]
    if any(x <= 0 for x in v):
        return None
    scale = math.lcm(*(x.denominator for x in v))
    ints = [int(x * scale) for x in v]
    g = math.gcd(*ints)
    ints = [i // g for i in ints]
    return ints if max(ints) <= MAX_COEFFICIENT else None


def _co_products(left: list[dict], right: list[dict]) -> list[dict]:
    extra = [{"counts": counts, "charge": 0, "name": name, "smiles": smiles} for name, smiles, counts in CO_PRODUCTS]
    for size in (1, 2):
        found = []
        for combo in itertools.combinations(extra, size):
            ints = solve(left, right + list(combo))
            if ints is not None:
                found.append({"add": [{"name": c["name"], "smiles": c["smiles"], "coefficient": ints[len(left) + len(right) + k]} for k, c in enumerate(combo)],
                              "coefficients": ints[: len(left) + len(right)]})
        if found:
            found.sort(key=lambda o: sum(o["coefficients"]) + sum(a["coefficient"] for a in o["add"]))
            return found[:3]
    return []


def _n(v: float) -> int | float:
    return int(v) if float(v).is_integer() else round(v, 4)


def _side_text(diff: dict[str, int], more: bool) -> str:
    parts = [f"{abs(n)} {s}" for s, n in diff.items() if (n > 0) == more and n]
    return ", ".join(parts)


def check(doc: dict, step: dict) -> dict:
    objects = doc.get("objects") or {}
    rows: list[dict] = []
    notes: list[dict] = []
    left: list[dict] = []
    right: list[dict] = []
    for key, role, side in (("reactants", "reactant", left), ("products", "product", right)):
        for oid in step.get(key) or []:
            found = species(doc, oid)
            if found is None:
                notes.append(warning("not_a_structure", f"The {role} {plain_text(objects.get(oid)) or oid} is not a structure, so it is not counted."))
                continue
            found.update({"id": oid, "role": role, "coefficient": _n(coefficient(step, oid))})
            side.append(found)
            rows.append(found)
            if found["generic"]:
                notes.append(warning("generic_atoms", f"{', '.join(sorted(set(found['generic'])))} in {oid} cannot be counted, so the balance is approximate."))
    symbols: set[str] = {s for r in rows for s in r["counts"]}
    total = lambda side, s: _n(sum(r["coefficient"] * r["counts"].get(s, 0) for r in side))
    elements = [{"element": s, "left": total(left, s), "right": total(right, s), "diff": _n(total(right, s) - total(left, s))} for s in sorted(symbols, key=_hill_key(symbols))]
    charge = {"left": _n(sum(r["coefficient"] * r["charge"] for r in left)), "right": _n(sum(r["coefficient"] * r["charge"] for r in right))}
    charge["diff"] = _n(charge["right"] - charge["left"])
    mass_left = round(sum(r["coefficient"] * r["mw"] for r in left), 4)
    mass_right = round(sum(r["coefficient"] * r["mw"] for r in right), 4)
    masses = {"left": mass_left, "right": mass_right, "diff": round(mass_right - mass_left, 4)}
    diff = {e["element"]: e["diff"] for e in elements}
    balanced = bool(left and right) and not any(diff.values()) and not charge["diff"]
    if left and right and not balanced:
        lost, gained = _side_text(diff, False), _side_text(diff, True)
        text = "Not balanced." + (f" More on the left: {lost}." if lost else "") + (f" More on the right: {gained}." if gained else "")
        if charge["diff"]:
            text += f" Charge {charge['left']:+g} on the left, {charge['right']:+g} on the right."
        notes.append(warning("unbalanced", text))
    if left and right and abs(masses["diff"]) > MASS_TOLERANCE:
        notes.append(warning("mass_balance", f"The products weigh {abs(masses['diff']):.2f} g/mol {'more' if masses['diff'] > 0 else 'less'} than the reactants."))
    suggestion = None
    if left and right and not balanced:
        ints = solve(left, right)
        if ints is not None:
            suggestion = {"coefficients": {r["id"]: n for r, n in zip(left + right, ints)}}
        else:
            options = _co_products(left, right)
            if options:
                suggestion = {"co_products": [{"add": o["add"], "coefficients": {r["id"]: n for r, n in zip(left + right, o["coefficients"])}} for o in options]}
    species_rows = [{k: r[k] for k in ("id", "role", "coefficient", "formula", "mw", "charge")} for r in rows]
    return {"step": step.get("id"), "balanced": balanced, "species": species_rows, "elements": elements, "charge": charge,
            "mass": masses, "suggestion": suggestion, "warnings": notes}


def coefficient_ops(path: list, step: dict, wanted: dict[str, int]) -> list[dict]:
    roles = set(step.get("reactants") or []) | set(step.get("products") or []) | set(step.get("agents") or [])
    merged = {k: v for k, v in (step.get("coefficients") or {}).items() if k in roles}
    for oid, n in wanted.items():
        if oid in roles:
            if n == 1:
                merged.pop(oid, None)
            else:
                merged[oid] = n
    if merged == (step.get("coefficients") or {}):
        return []
    op: dict = {"op": "set", "path": [*path, "coefficients"]}
    if merged:
        op["value"] = merged
    elif "coefficients" not in step:
        return []
    return [op]
