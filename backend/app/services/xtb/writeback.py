from dataclasses import dataclass

from app.services.three_d import TEMPERATURE, molecule, rounded, verify, warning
from app.services.three_d.conformers import populations
from app.services.xtb import EH_DIGITS, EV_DIGITS, METHODS, XtbError, kcal, solvents
from app.services.xtb.inputs import Start

CONFORMER_METHOD = "xtb"


@dataclass
class Result:
    symbols: list[str]
    points: list[tuple[float, float, float]]
    energy: float | None
    converged: bool | None = None
    gap: float | None = None
    source: str | None = None


def program(name: str, version: str | None, method: str, solvent: str | None, charge: int, uhf: int) -> dict:
    return {"name": name, "version": version or "unknown", "method": METHODS[method], "solvent": solvents.label(solvent),
            "charge": charge, "uhf": uhf}


def label(prog: dict) -> str:
    return f"{prog['name']} {prog['version']}, {prog['method']}, {prog['solvent']}"


def records(start: Start, results: list[Result], prog: dict, drop_lost: bool = False) -> tuple[list[dict], list[dict], list[dict]]:
    model = start.model
    want = verify.expected(model)
    rows: list[tuple[float, dict, Result]] = []
    lost, notes = 0, []
    for k, res in enumerate(results):
        if res.symbols != start.symbols:
            how = "in another order" if len(res.symbols) == len(start.symbols) else f"{len(res.symbols)} atoms for {len(start.symbols)}"
            raise XtbError(f"{prog['name']} returned the atoms {how}, so the result cannot be mapped back onto the structure.", 502)
        cid = molecule.add_conformer(model, res.points)
        if not verify.stereo(model, cid, want)["kept"]:
            lost += 1
            if drop_lost:
                continue
        energy = kcal(res.energy) if res.energy is not None else None
        rec = molecule.record(model, cid, CONFORMER_METHOD, energy, res.converged, cid=res.source)
        rec["program"] = {**prog, "energy_eh": round(res.energy, EH_DIGITS) if res.energy is not None else None,
                          **({"gap_ev": round(res.gap, EV_DIGITS)} if res.gap is not None else {})}
        rows.append((energy if energy is not None else float("inf"), rec, res))
    if lost:
        text = (f"{lost} conformer(s) from {prog['name']} changed the drawn stereo and were left out." if drop_lost
                else f"{lost} result(s) from {prog['name']} no longer match the drawn stereo; check the structure.")
        notes.append(warning("stereo_dropped" if drop_lost else "stereo_changed", text))
    if not rows:
        raise XtbError(f"Every conformer from {prog['name']} changed the drawn stereo; nothing was kept.", 409)
    rows.sort(key=lambda r: r[0])
    finite = [r[0] for r in rows if r[0] != float("inf")]
    low = min(finite) if finite else None
    pops = populations(finite) if len(finite) == len(rows) else [None] * len(rows)
    table = []
    for (energy, rec, res), pop in zip(rows, pops):
        table.append({"id": rec["id"], "energy": rec.get("energy"), "relative": rounded(energy - low) if low is not None and energy != float("inf") else None,
                      "energy_eh": rec["program"]["energy_eh"], "gap_ev": rec["program"].get("gap_ev"), "converged": res.converged,
                      "population": round(pop, 4) if pop is not None else None, "method": CONFORMER_METHOD, "label": label(prog)})
    return [r[1] for r in rows], table, notes


def population_note() -> str:
    return f"Boltzmann populations at {TEMPERATURE} K over the kept conformers"
