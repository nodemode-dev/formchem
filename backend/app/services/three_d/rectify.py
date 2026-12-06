import math
import time

from app.services.three_d import ENGINE, GRADIENT, MAX_ITERS, ThreeDError, forcefield, molecule, warning


def _heavy_coords(model_labels: list[str], conformer: dict) -> dict[str, list[float]]:
    coords = conformer.get("coords") if isinstance(conformer.get("coords"), dict) else {}
    expanded = conformer.get("expanded") if isinstance(conformer.get("expanded"), dict) else {}
    out: dict[str, list[float]] = {}
    for label in model_labels:
        owner, tag = molecule.split(label)
        if not tag:
            p = coords.get(owner)
        else:
            seq = expanded.get(owner) if isinstance(expanded.get(owner), list) else []
            k = int(tag[1:])
            p = seq[k] if k < len(seq) else None
        if not isinstance(p, list) or len(p) != 3:
            raise ThreeDError(f"The conformer has no position for heavy atom {label}; build 3D again.", 409)
        out[label] = [float(v) for v in p]
    return out


def _h_count(conformer: dict) -> int:
    table = conformer.get("h") if isinstance(conformer.get("h"), dict) else {}
    return sum(len(v) for v in table.values() if isinstance(v, list))


def rectify(frag: dict, expansions: dict | None, cid: str | None = None, method: str = "MMFF94") -> dict:
    start = time.perf_counter()
    conformer = molecule.find_conformer(frag, cid)
    probe = molecule.prepare(frag, expansions)
    heavy = molecule.heavy_labels(probe.conv)
    given = _heavy_coords(heavy, conformer)
    model = molecule.prepare(frag, expansions, given)
    conf_id = model.mol.GetConformers()[0].GetId()
    field = forcefield.setup(model.mol, method, conf_id)
    for i in range(model.heavy):
        field.ff.AddFixedPoint(i)
    mini = forcefield.run(field, MAX_ITERS, GRADIENT)
    plain = forcefield.setup(model.mol, field.method, conf_id)
    energy = forcefield.energy(plain)
    record = molecule.record(model, conf_id, field.method, energy, mini["converged"], cid=conformer.get("id"))
    pts = model.mol.GetConformer(conf_id).GetPositions()
    sq = 0.0
    for i, label in enumerate(heavy):
        sq += sum((round(float(pts[i][k]), 4) - given[label][k]) ** 2 for k in range(3))
    rmsd = math.sqrt(sq / max(1, len(heavy)))
    before, after = _h_count(conformer), _h_count(record)
    notes = forcefield.fallback_warning(field)
    if before == after:
        notes.append(warning("hydrogens_same", f"The hydrogen count was already right ({after}); hydrogens were re-placed and relaxed."))
    report = {"hydrogens_before": before, "hydrogens_after": after, "added": max(0, after - before), "removed": max(0, before - after),
              "heavy_rmsd": round(rmsd, 6), "method": field.method, "energy": round(energy, 4), "converged": mini["converged"],
              "warnings": notes, "engine": ENGINE, "timing_ms": {"total": round((time.perf_counter() - start) * 1000, 1)}}
    return {"conformer": record, "report": report}
