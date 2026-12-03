import time

from app.services.three_d import ENGINE, GRADIENT, MAX_ITERS, build, forcefield, molecule, verify


def minimise_conformer(frag: dict, expansions: dict | None = None, cid: str | None = None, method: str = "MMFF94",
                       max_iters: int = MAX_ITERS, gradient: float = GRADIENT) -> dict:
    start = time.perf_counter()
    if not frag.get("conformers"):
        made = build.build(frag, expansions, True, method, max_iters=max_iters, gradient=gradient)
        report = {**made["report"]["minimise"], "built": True, "stereo": made["report"]["stereo"],
                  "warnings": made["report"]["warnings"], "timing_ms": made["report"]["timing_ms"], "engine": ENGINE}
        return {"conformer": made["conformer"], "report": report, "replace": False}
    conformer = molecule.find_conformer(frag, cid)
    model = molecule.prepare(frag, expansions)
    want = verify.expected(model)
    conf_id = molecule.load(model, conformer)
    mini, notes = forcefield.minimise(model.mol, conf_id, method, max_iters, gradient)
    check = verify.stereo(model, conf_id, want)
    record = molecule.record(model, conf_id, mini["method"], mini["energy_after"], mini["converged"], cid=conformer["id"])
    warnings = notes + verify.stereo_warnings({**check, "chosen": []})
    report = {**mini, "built": False, "stereo": check, "warnings": warnings,
              "timing_ms": {"total": round((time.perf_counter() - start) * 1000, 1)}, "engine": ENGINE}
    return {"conformer": record, "report": report, "replace": True}
