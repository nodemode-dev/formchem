import math
import time

from rdkit import Chem
from rdkit.Chem import rdDistGeom, rdMolAlign

from app.services.three_d import EMBED, ENGINE, KCAL_K, MAX_ITERS, SEED, TEMPERATURE, ThreeDError, build, forcefield, molecule, rounded, verify, warning

MAX_N = 1000
MAX_KEEP = 200
THREADS = 2


def _best_rms(heavy: Chem.Mol, a: int, b: int) -> float:
    try:
        return float(rdMolAlign.GetBestRMS(heavy, heavy, a, b, maxMatches=10000))
    except Exception:
        return float(rdMolAlign.AlignMol(heavy, heavy, a, b))


def populations(energies: list[float], temperature: float = TEMPERATURE) -> list[float]:
    if not energies:
        return []
    low = min(energies)
    kt = KCAL_K * temperature
    weights = [math.exp(-(e - low) / kt) for e in energies]
    total = sum(weights)
    return [w / total for w in weights]


def _embed_all(model: molecule.Model, n: int, rmsd: float, seed: int) -> list[int]:
    for random_coords in (False, True):
        p = build.embed_params(seed, random_coords)
        p.pruneRmsThresh = rmsd
        p.useSymmetryForPruning = True
        p.onlyHeavyAtomsForRMS = True
        p.numThreads = THREADS
        try:
            ids = list(rdDistGeom.EmbedMultipleConfs(model.mol, numConfs=n, params=p))
        except Exception as exc:
            raise ThreeDError(f"Conformers could not be embedded: {exc}") from exc
        if ids:
            return ids
    raise ThreeDError("No conformer could be embedded; check the structure's valences and stereo.")


def search(frag: dict, expansions: dict | None = None, n: int = 50, window: float = 10.0, keep: int = 10, rmsd: float = 0.5,
           method: str = "MMFF94", seed: int = SEED, max_iters: int = MAX_ITERS) -> dict:
    start = time.perf_counter()
    model = molecule.prepare(frag, expansions)
    want = verify.expected(model)
    ids = _embed_all(model, n, rmsd, seed)
    t_embed = time.perf_counter()
    used, results, notes = forcefield.optimise_all(model.mol, method, max_iters)
    t_min = time.perf_counter()
    order = [c.GetId() for c in model.mol.GetConformers()]
    rows, dropped = [], 0
    for cid, (converged, energy) in zip(order, results):
        if not verify.stereo(model, cid, want)["kept"]:
            dropped += 1
            continue
        rows.append((energy, cid, converged))
    if not rows:
        raise ThreeDError("Every embedded conformer lost the drawn stereo after minimisation.")
    rows.sort(key=lambda r: r[0])
    low = rows[0][0]
    heavy = Chem.RemoveHs(model.mol)
    kept: list[tuple[float, int, bool]] = []
    for row in rows:
        if row[0] - low > window or len(kept) >= keep:
            break
        if all(_best_rms(heavy, row[1], k[1]) > rmsd for k in kept):
            kept.append(row)
    pops = populations([r[0] for r in kept])
    records, table = [], []
    for (energy, cid, converged), pop in zip(kept, pops):
        rec = molecule.record(model, cid, used, energy, converged)
        records.append(rec)
        table.append({"id": rec["id"], "energy": rounded(energy), "relative": rounded(energy - low), "method": used,
                      "converged": converged, "rmsd_to_lowest": round(_best_rms(heavy, cid, kept[0][1]), 3) if cid != kept[0][1] else 0.0,
                      "population": round(pop, 4)})
    warnings = list(model.warnings) + notes
    if dropped:
        warnings.append(warning("stereo_dropped", f"{dropped} conformer(s) changed the drawn stereo during minimisation and were left out."))
    if model.heavy > 300:
        warnings.append(warning("large_molecule", "More than 300 heavy atoms: conformer sampling quality falls at this size."))
    note = verify.enhanced_note(model)
    if note:
        warnings.append(warning("enhanced_stereo", note))
    end = time.perf_counter()
    report = {
        "asked": n, "embedded": len(ids), "minimised": len(results), "within_window": sum(1 for r in rows if r[0] - low <= window),
        "kept": len(kept), "window": window, "rmsd": rmsd, "seed": seed, "temperature": TEMPERATURE, "warnings": warnings,
        "timing_ms": {"embed": round((t_embed - start) * 1000, 1), "minimise": round((t_min - t_embed) * 1000, 1),
                      "total": round((end - start) * 1000, 1)},
        "engine": ENGINE, "method": f"{EMBED}+{used}",
    }
    return {"conformers": records, "table": table, "report": report}
