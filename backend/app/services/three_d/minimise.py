import math
import time

from rdkit.Chem import rdMolTransforms

from app.services.three_d import ENGINE, GRADIENT, MAX_ITERS, ThreeDError, build, forcefield, molecule, rounded, terms, verify, warning

RESTRAINT = 1.0e4
KINDS = {"distance": 2, "angle": 3, "dihedral": 4}
LIMITS = {"distance": (0.5, 20.0), "angle": (0.0, 180.0), "dihedral": (-180.0, 180.0)}


def _indices(model: molecule.Model, ids: list, what: str) -> list[int]:
    index = model.index()
    out = []
    for a in ids:
        if not isinstance(a, str) or a not in index:
            raise ThreeDError(f"{what}: unknown atom {a}; use fragment atom ids, hydrogens as a1:h0.")
        out.append(index[a])
    return out


def _moving(model: molecule.Model, only: list[str] | None, fixed: list[str] | None) -> set[int]:
    frozen: set[int] = set()
    if only:
        free_owners = set(only)
        unknown = [a for a in free_owners if a not in model.index()]
        if unknown:
            raise ThreeDError(f"Selection: unknown atom(s) {', '.join(unknown[:5])}.")
        frozen |= {i for i, label in enumerate(model.labels) if molecule.split(label)[0] not in free_owners and label not in free_owners}
    if fixed:
        frozen |= set(_indices(model, fixed, "Fixed atoms"))
    return frozen


def constraint_list(raw: object) -> list[dict]:
    if raw is None:
        return []
    if not isinstance(raw, list):
        raise ThreeDError("constraints must be a list of {kind, atoms, value}")
    out = []
    for c in raw:
        if not isinstance(c, dict) or c.get("kind") not in KINDS:
            raise ThreeDError("each constraint needs kind distance, angle or dihedral")
        atoms = c.get("atoms")
        if not isinstance(atoms, list) or len(atoms) != KINDS[c["kind"]] or len(set(map(str, atoms))) != len(atoms):
            raise ThreeDError(f"a {c['kind']} constraint needs {KINDS[c['kind']]} different atoms")
        value = c.get("value")
        lo, hi = LIMITS[c["kind"]]
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or not lo <= value <= hi:
            raise ThreeDError(f"a {c['kind']} constraint needs a value from {lo} to {hi}")
        out.append({"kind": c["kind"], "atoms": [str(a) for a in atoms], "value": float(value)})
    return out


def _apply(field: forcefield.Field, model: molecule.Model, conf_id: int, frozen: set[int], cons: list[dict]) -> None:
    ff = field.ff
    uff = field.method == "UFF"
    conf = model.mol.GetConformer(conf_id)
    for c in cons:
        idx = _indices(model, c["atoms"], "Constraint")
        v = c["value"]
        if c["kind"] == "distance":
            (ff.UFFAddDistanceConstraint if uff else ff.MMFFAddDistanceConstraint)(idx[0], idx[1], False, v, v, RESTRAINT)
        elif c["kind"] == "angle":
            (ff.UFFAddAngleConstraint if uff else ff.MMFFAddAngleConstraint)(idx[0], idx[1], idx[2], False, v, v, RESTRAINT)
        else:
            bond = model.mol.GetBondBetweenAtoms(idx[1], idx[2])
            if bond is not None and not bond.IsInRing() and all(model.mol.GetBondBetweenAtoms(p, q) for p, q in zip(idx, idx[1:])):
                rdMolTransforms.SetDihedralDeg(conf, *idx, v)
            (ff.UFFAddTorsionConstraint if uff else ff.MMFFAddTorsionConstraint)(idx[0], idx[1], idx[2], idx[3], False, v, v, RESTRAINT)
    for i in sorted(frozen):
        ff.AddFixedPoint(i)


def _held(model: molecule.Model, conf_id: int, cons: list[dict]) -> list[dict]:
    conf = model.mol.GetConformer(conf_id)
    out = []
    for c in cons:
        idx = _indices(model, c["atoms"], "Constraint")
        if c["kind"] == "distance":
            got = round(rdMolTransforms.GetBondLength(conf, *idx), 3)
        elif c["kind"] == "angle":
            got = round(rdMolTransforms.GetAngleDeg(conf, *idx), 1)
        else:
            got = round(rdMolTransforms.GetDihedralDeg(conf, *idx), 1)
        out.append({**c, "measured": got + 0.0})
    return out


def _restrained(model: molecule.Model, conf_id: int, method: str, max_iters: int, gradient: float, frozen: set[int],
                cons: list[dict]) -> tuple[dict, list[dict]]:
    field = forcefield.setup(model.mol, method, conf_id)
    _apply(field, model, conf_id, frozen, cons)
    plain = forcefield.setup(model.mol, field.method, conf_id)
    before = forcefield.energy(plain)
    mini = forcefield.run(field, max_iters, gradient)
    plain = forcefield.setup(model.mol, field.method, conf_id)
    after = forcefield.energy(plain)
    mini.update({"energy_before": rounded(before), "energy_after": rounded(after), "restraint": rounded(mini["energy_after"] - after) if mini["energy_after"] is not None else None})
    return mini, forcefield.fallback_warning(field)


def minimise_conformer(frag: dict, expansions: dict | None = None, cid: str | None = None, method: str = "MMFF94",
                       max_iters: int = MAX_ITERS, gradient: float = GRADIENT, only: list[str] | None = None,
                       fixed: list[str] | None = None, constraints: list[dict] | None = None) -> dict:
    start = time.perf_counter()
    cons = constraint_list(constraints)
    if not frag.get("conformers"):
        if only or fixed or cons:
            raise ThreeDError(f"{frag.get('id')} has no 3D coordinates yet; build 3D before minimising with fixed atoms or constraints.", 409)
        made = build.build(frag, expansions, True, method, max_iters=max_iters, gradient=gradient)
        report = {**made["report"]["minimise"], "built": True, "stereo": made["report"]["stereo"],
                  "warnings": made["report"]["warnings"], "timing_ms": made["report"]["timing_ms"], "engine": ENGINE}
        return {"conformer": made["conformer"], "report": report, "replace": False}
    conformer = molecule.find_conformer(frag, cid)
    model = molecule.prepare(frag, expansions)
    want = verify.expected(model)
    conf_id = molecule.load(model, conformer)
    frozen = _moving(model, only, fixed)
    if frozen and len(frozen) >= model.mol.GetNumAtoms():
        raise ThreeDError("Every atom is frozen, so nothing can move; select the atoms to minimise.")
    if frozen or cons:
        mini, notes = _restrained(model, conf_id, method, max_iters, gradient, frozen, cons)
    else:
        mini, notes = forcefield.minimise(model.mol, conf_id, method, max_iters, gradient)
    check = verify.stereo(model, conf_id, want)
    record = molecule.record(model, conf_id, mini["method"], mini["energy_after"], mini["converged"], cid=conformer["id"])
    warnings = notes + verify.stereo_warnings({**check, "chosen": []})
    if frozen:
        warnings.append(warning("frozen", f"{len(frozen)} of {model.mol.GetNumAtoms()} atoms were held fixed."))
    try:
        energy_terms = terms.breakdown(model.mol, conf_id, mini["method"])
    except ThreeDError:
        energy_terms = None
    report = {**mini, "built": False, "stereo": check, "warnings": warnings, "frozen": len(frozen), "constraints": _held(model, conf_id, cons),
              "terms": energy_terms, "timing_ms": {"total": round((time.perf_counter() - start) * 1000, 1)}, "engine": ENGINE}
    return {"conformer": record, "report": report, "replace": True}
