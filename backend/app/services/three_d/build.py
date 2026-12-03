import time

from rdkit.Chem import rdDistGeom

from app.services.three_d import EMBED, ENGINE, GRADIENT, MAX_ITERS, SEED, ThreeDError, forcefield, molecule, verify, warning

ATTEMPTS = 3


def embed_params(seed: int, random_coords: bool = False) -> rdDistGeom.EmbedParameters:
    p = rdDistGeom.ETKDGv3()
    p.randomSeed = int(seed)
    p.enforceChirality = True
    p.useRandomCoords = random_coords
    p.numThreads = 1
    return p


def embed(model: molecule.Model, seed: int) -> int:
    for random_coords in (False, True):
        try:
            cid = rdDistGeom.EmbedMolecule(model.mol, embed_params(seed, random_coords))
        except Exception as exc:
            raise ThreeDError(f"The structure could not be embedded in 3D: {exc}") from exc
        if cid >= 0:
            return cid
    raise ThreeDError("The structure could not be embedded in 3D; check its valences and stereo.")


def _ms(t: float) -> float:
    return round((time.perf_counter() - t) * 1000, 1)


def build_model(model: molecule.Model, minimise: bool = True, method: str = "MMFF94", seed: int = SEED,
                max_iters: int = MAX_ITERS, gradient: float = GRADIENT) -> tuple[int, dict]:
    start = time.perf_counter()
    want = verify.expected(model)
    timing = {"embed": 0.0, "minimise": 0.0, "verify": 0.0}
    tried: list[int] = []
    mini, notes, check, cid = None, [], None, -1
    for k in range(ATTEMPTS):
        used = int(seed) + k
        tried.append(used)
        t = time.perf_counter()
        cid = embed(model, used)
        timing["embed"] += _ms(t)
        if minimise:
            t = time.perf_counter()
            mini, notes = forcefield.minimise(model.mol, cid, method, max_iters, gradient)
            timing["minimise"] += _ms(t)
        t = time.perf_counter()
        check = verify.stereo(model, cid, want)
        timing["verify"] += _ms(t)
        if check["kept"]:
            break
    t = time.perf_counter()
    found = verify.clashes(model, cid)
    timing["verify"] += _ms(t)
    timing["total"] = _ms(start)
    warnings = list(model.warnings) + notes + verify.stereo_warnings(check, verify.enhanced_note(model))
    if len(tried) > 1:
        warnings.append(warning("embed_retry", f"Embedded {len(tried)} times (seeds {', '.join(map(str, tried))}) to keep the drawn stereo."))
    if found:
        warnings.append(warning("clash", f"{len(found)} pair(s) of heavy atoms are closer than {verify.CLASH_SCALE} of their van der Waals contact.",
                                sorted({a for c in found for a in c["atoms"] if ':' not in a})))
    report = {
        "stereo": check, "clashes": found, "minimise": mini, "warnings": warnings,
        "timing_ms": {k: round(v, 1) for k, v in timing.items()},
        "atoms": model.mol.GetNumAtoms(), "heavy": model.heavy, "seed": tried[-1], "engine": ENGINE,
        "method": f"{EMBED}+{mini['method']}" if mini else EMBED,
    }
    return cid, report


def build(frag: dict, expansions: dict | None = None, minimise: bool = True, method: str = "MMFF94", seed: int = SEED,
          max_iters: int = MAX_ITERS, gradient: float = GRADIENT) -> dict:
    model = molecule.prepare(frag, expansions)
    cid, report = build_model(model, minimise, method, seed, max_iters, gradient)
    mini = report["minimise"]
    conformer = molecule.record(model, cid, mini["method"] if mini else "ETKDG", mini["energy_after"] if mini else None,
                                mini["converged"] if mini else None)
    return {"conformer": conformer, "report": report, "model": model, "conf_id": cid}
