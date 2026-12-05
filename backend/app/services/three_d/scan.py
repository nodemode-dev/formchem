import time

from rdkit.Chem import rdMolTransforms

from app.services.three_d import ENGINE, ThreeDError, build, forcefield, molecule, rounded, warning

MAX_POINTS = 361
RESTRAINT = 1.0e4
SCAN_ITERS = 2000
PASSES = 2


def angles(start: float, end: float, step: float) -> list[float]:
    if step <= 0:
        raise ThreeDError("step must be a positive number of degrees")
    if end < start:
        raise ThreeDError("end must not be below start")
    count = int((end - start) / step + 1e-9) + 1
    if count > MAX_POINTS:
        raise ThreeDError(f"The scan would have {count} points; at most {MAX_POINTS}.")
    return [round(start + k * step, 6) for k in range(count)]


def chain(model: molecule.Model, ids: list[str]) -> tuple[list[int], list[dict]]:
    if len(ids) != 4:
        raise ThreeDError("A dihedral scan needs four atoms.")
    index = model.index()
    missing = [a for a in ids if a not in index]
    if missing:
        raise ThreeDError(f"Unknown atom(s) {', '.join(missing)}; use fragment atom ids or a hydrogen as a1:h0.")
    idx = [index[a] for a in ids]
    if len(set(idx)) != 4:
        raise ThreeDError("The four atoms must be different.")
    for p, q in zip(idx, idx[1:]):
        if model.mol.GetBondBetweenAtoms(p, q) is None:
            raise ThreeDError("The four atoms must form a chain of bonds (a1-a2-a3-a4).")
    notes = []
    if model.mol.GetBondBetweenAtoms(idx[1], idx[2]).IsInRing():
        notes.append(warning("ring_bond", "The central bond is in a ring; the ring is strained to follow the angle.", [ids[1], ids[2]]))
    return idx, notes


def _constrained(model: molecule.Model, conf_id: int, method: str, idx: list[int], angle: float):
    field = forcefield.setup(model.mol, method, conf_id)
    add = field.ff.UFFAddTorsionConstraint if field.method == "UFF" else field.ff.MMFFAddTorsionConstraint
    add(idx[0], idx[1], idx[2], idx[3], False, angle, angle, RESTRAINT)
    return field


def csv_text(out: dict) -> str:
    head = f"# dihedral {'-'.join(out['atoms'])}, {'relaxed' if out['relaxed'] else 'rigid'} scan, {out['method']}, {out['engine']}"
    rows = ["angle_deg,measured_deg,energy_kcal_mol,relative_kcal_mol,converged"]
    for p in out["points"]:
        conv = "" if p.get("converged") is None else str(bool(p["converged"])).lower()
        rows.append(f"{p['angle']},{p['measured']},{p['energy']},{p['relative']},{conv}")
    return "\n".join([head, *rows]) + "\n"


def run(frag: dict, expansions: dict | None, ids: list[str], start: float = -180.0, end: float = 180.0, step: float = 10.0,
        method: str = "MMFF94", cid: str | None = None, store: bool = False, max_iters: int = SCAN_ITERS, relaxed: bool = True) -> dict:
    began = time.perf_counter()
    steps = angles(start, end, step)
    model = molecule.prepare(frag, expansions)
    idx, notes = chain(model, ids)
    if frag.get("conformers"):
        conf_id = molecule.load(model, molecule.find_conformer(frag, cid))
    else:
        conf_id = build.embed(model, build.SEED)
        notes.append(warning("built", "The structure had no 3D coordinates; the scan started from a fresh embedding."))
    ring = model.mol.GetBondBetweenAtoms(idx[1], idx[2]).IsInRing()
    if ring and not relaxed:
        raise ThreeDError("A rigid scan cannot turn a ring bond; use a relaxed scan.")
    points, records, used, fallback = [], [], method, []
    base = [tuple(p) for p in model.mol.GetConformer(conf_id).GetPositions()]
    for angle in steps:
        conf = model.mol.GetConformer(conf_id)
        for i, p in enumerate(base):
            conf.SetAtomPosition(i, p)
        if not ring:
            rdMolTransforms.SetDihedralDeg(conf, *idx, angle)
        status = 0
        if relaxed:
            field = _constrained(model, conf_id, method, idx, angle)
            field.ff.Initialize()
            for _ in range(PASSES):
                status = field.ff.Minimize(maxIts=int(max_iters), **forcefield.TIGHT)
        plain = forcefield.setup(model.mol, method, conf_id)
        used = plain.method
        fallback = forcefield.fallback_warning(plain)
        energy = forcefield.energy(plain)
        measured = rdMolTransforms.GetDihedralDeg(model.mol.GetConformer(conf_id), *idx)
        points.append({"angle": angle, "measured": round(measured, 1), "energy": rounded(energy), "converged": status == 0 if relaxed else None})
        if store:
            pts = [tuple(p) for p in model.mol.GetConformer(conf_id).GetPositions()]
            records.append((energy, status == 0, pts, angle))
    low = min(p["energy"] for p in points)
    for p in points:
        p["relative"] = rounded(p["energy"] - low)
    best = min(points, key=lambda p: p["energy"])
    worst = max(points, key=lambda p: p["energy"])
    out = {
        "atoms": ids, "points": points, "minimum": {"angle": best["angle"], "energy": best["energy"]},
        "maximum": {"angle": worst["angle"], "energy": worst["energy"]}, "method": used, "engine": ENGINE,
        "relaxed": relaxed, "warnings": notes + fallback, "timing_ms": {"total": round((time.perf_counter() - began) * 1000, 1)},
    }
    out["csv"] = csv_text(out)
    if store:
        stored = []
        for energy, converged, pts, angle in records:
            sid = molecule.add_conformer(model, pts)
            rec = molecule.record(model, sid, used, energy, converged)
            rec["scan"] = {"atoms": ids, "angle": angle}
            stored.append(rec)
        out["conformers"] = stored
        out["active"] = stored[points.index(best)]["id"]
    return out
