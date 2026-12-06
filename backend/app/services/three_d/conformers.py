import math
import os
import threading
import time

from rdkit import Chem
from rdkit.Chem import rdDistGeom, rdMolAlign

from app.services.three_d import EMBED, ENGINE, KCAL_K, MAX_ITERS, SEED, TEMPERATURE, ThreeDError, build, forcefield, molecule, rounded, verify, warning

MAX_N = 5000
MAX_KEEP = 200
MAX_THREADS = 64
CHUNK = 25
JOBS: dict[str, threading.Event] = {}
_LOCK = threading.Lock()


def default_threads() -> int:
    return max(1, os.cpu_count() or 1)


def start_job(job: str | None) -> threading.Event:
    event = threading.Event()
    if job:
        with _LOCK:
            JOBS[job] = event
    return event


def finish_job(job: str | None) -> None:
    if job:
        with _LOCK:
            JOBS.pop(job, None)


def cancel_job(job: str) -> bool:
    with _LOCK:
        event = JOBS.get(job)
    if event is None:
        return False
    event.set()
    return True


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


def _embed(mol: Chem.Mol, n: int, rmsd: float, seed: int, threads: int) -> list[int]:
    for random_coords in (False, True):
        p = build.embed_params(seed, random_coords)
        p.pruneRmsThresh = rmsd
        p.useSymmetryForPruning = True
        p.onlyHeavyAtomsForRMS = True
        p.numThreads = threads
        try:
            ids = list(rdDistGeom.EmbedMultipleConfs(mol, numConfs=n, params=p))
        except Exception as exc:
            raise ThreeDError(f"Conformers could not be embedded: {exc}") from exc
        if ids:
            return ids
    return []


def _chunks(model: molecule.Model, n: int, rmsd: float, seed: int, method: str, max_iters: int, threads: int,
            cancel: threading.Event | None) -> tuple[list[tuple[int, bool, float]], str, list[dict], dict]:
    made: list[tuple[int, bool, float]] = []
    used, notes = method, []
    asked = embedded = 0
    t_embed = t_min = 0.0
    k = 0
    while asked < n:
        if cancel is not None and cancel.is_set():
            break
        size = min(CHUNK, n - asked)
        work = Chem.Mol(model.mol)
        work.RemoveAllConformers()
        t = time.perf_counter()
        ids = _embed(work, size, rmsd, seed + k, threads)
        t_embed += time.perf_counter() - t
        asked += size
        k += 1
        if not ids:
            continue
        embedded += len(ids)
        t = time.perf_counter()
        used, results, notes = forcefield.optimise_all(work, method, max_iters, threads)
        t_min += time.perf_counter() - t
        for conf, (converged, energy) in zip(work.GetConformers(), results):
            cid = model.mol.AddConformer(Chem.Conformer(conf), assignId=True)
            made.append((cid, converged, energy))
    stats = {"asked_run": asked, "embedded": embedded, "chunks": k, "embed_s": t_embed, "minimise_s": t_min}
    return made, used, notes, stats


def search(frag: dict, expansions: dict | None = None, n: int = 50, window: float = 10.0, keep: int = 10, rmsd: float = 0.5,
           method: str = "MMFF94", seed: int = SEED, max_iters: int = MAX_ITERS, threads: int | None = None,
           cancel: threading.Event | None = None) -> dict:
    start = time.perf_counter()
    threads = min(MAX_THREADS, max(1, int(threads))) if threads else default_threads()
    model = molecule.prepare(frag, expansions)
    want = verify.expected(model)
    made, used, notes, stats = _chunks(model, n, rmsd, seed, method, max_iters, threads, cancel)
    cancelled = stats["asked_run"] < n
    if not made:
        if cancelled:
            raise ThreeDError("The conformer search was cancelled before any conformer was made.", 409)
        raise ThreeDError("No conformer could be embedded; check the structure's valences and stereo.")
    rows, dropped = [], 0
    for cid, converged, energy in made:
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
    if cancelled:
        warnings.append(warning("cancelled", f"Cancelled after {stats['asked_run']} of {n} attempts; the conformers made so far are kept."))
    end = time.perf_counter()
    report = {
        "asked": n, "attempted": stats["asked_run"], "embedded": stats["embedded"], "minimised": len(made),
        "within_window": sum(1 for r in rows if r[0] - low <= window), "kept": len(kept), "window": window, "rmsd": rmsd, "seed": seed,
        "threads": threads, "chunks": stats["chunks"], "cancelled": cancelled, "temperature": TEMPERATURE, "warnings": warnings,
        "timing_ms": {"embed": round(stats["embed_s"] * 1000, 1), "minimise": round(stats["minimise_s"] * 1000, 1),
                      "total": round((end - start) * 1000, 1)},
        "engine": ENGINE, "method": f"{EMBED}+{used}",
    }
    return {"conformers": records, "table": table, "report": report}
