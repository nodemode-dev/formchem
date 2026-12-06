import asyncio
import os
import shutil
import tempfile
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Awaitable, Callable

from app.services.three_d import warning
from app.services.xtb import CREST_LIMIT, MAX_LIMIT, METHODS, OPT_LEVELS, XTB_LIMIT, XtbError, discovery, inputs, method_of, parse, runner, solvents, writeback
from app.services.xtb.inputs import Start

KINDS = {"optimise": "xtb", "single": "xtb", "crest": "crest"}
TITLES = {"optimise": "xtb optimisation", "single": "xtb single point", "crest": "CREST conformer search"}
MAX_RUNNING = 1
KEEP_JOBS = 50
FORGET_AFTER = 3600.0
MAX_KEEP = 200
INPUT = "input.xyz"

Apply = Callable[[list[dict], str | None], Awaitable[dict]]
_jobs: dict[str, "Job"] = {}
_gate: dict[int, asyncio.Semaphore] = {}
_count = [0]


@dataclass
class Options:
    kind: str
    method: str = "gfn2"
    charge: int = 0
    uhf: int = 0
    solvent: str | None = None
    level: str = "normal"
    ewin: float = 6.0
    keep: int = 20
    threads: int = 1
    limit: float = XTB_LIMIT


@dataclass
class Job:
    id: str
    kind: str
    doc: str
    object: str
    options: Options
    start: Start
    found: discovery.Found
    apply: Apply
    agent: str | None = None
    state: str = "queued"
    stage: str = ""
    cycle: int | None = None
    step: int = 0
    steps: int = 1
    total: int = 0
    created: float = field(default_factory=time.time)
    began: float | None = None
    ended: float | None = None
    tail: list[str] = field(default_factory=list)
    error: str = ""
    folder: str | None = None
    command: str = ""
    table: list[dict] = field(default_factory=list)
    report: dict = field(default_factory=dict)
    changed: dict = field(default_factory=dict)
    cancel: threading.Event = field(default_factory=threading.Event)
    finished: asyncio.Event = field(default_factory=asyncio.Event)

    @property
    def program(self) -> dict:
        o = self.options
        return writeback.program(self.found.title, self.found.version, o.method, o.solvent, o.charge, o.uhf)

    def public(self) -> dict:
        now = self.ended or time.time()
        prog = self.program
        return {
            "id": self.id, "kind": self.kind, "title": TITLES[self.kind], "state": self.state, "doc": self.doc, "object": self.object,
            "program": prog, "label": writeback.label(prog), "path": self.found.path,
            "options": {"method": self.options.method, "charge": self.options.charge, "uhf": self.options.uhf, "solvent": self.options.solvent,
                        "level": self.options.level if self.kind == "optimise" else None, "ewin": self.options.ewin if self.kind == "crest" else None,
                        "threads": self.options.threads, "limit": self.options.limit},
            "elapsed": round(now - (self.began or now), 1), "limit": self.options.limit, "stage": self.stage, "cycle": self.cycle,
            "step": self.step, "steps": self.steps, "tail": self.tail, "error": self.error, "folder": self.folder, "command": self.command,
            "conformers": self.table, "report": self.report, **self.changed,
        }


def options(kind: str, body: dict, start: Start) -> Options:
    def whole(key: str, default: int, low: int, high: int) -> int:
        value = body.get(key, default)
        if value is None:
            value = default
        if isinstance(value, str):
            try:
                value = float(value)
            except ValueError:
                raise XtbError(f"{key} must be a whole number")
        if isinstance(value, bool) or not isinstance(value, (int, float)) or int(value) != value or not low <= value <= high:
            raise XtbError(f"{key} must be a whole number from {low} to {high}")
        return int(value)

    def number(key: str, default: float, low: float, high: float) -> float:
        value = body.get(key, default)
        if value is None:
            value = default
        try:
            value = float(value)
        except (TypeError, ValueError):
            raise XtbError(f"{key} must be a number from {low} to {high}")
        if isinstance(body.get(key), bool) or not low <= value <= high:
            raise XtbError(f"{key} must be a number from {low} to {high}")
        return value

    method = method_of(body.get("method"))
    level = body.get("level") or "normal"
    if level not in OPT_LEVELS:
        raise XtbError(f"level must be one of {', '.join(OPT_LEVELS)}")
    o = Options(kind, method, whole("charge", start.charge, -inputs.MAX_CHARGE, inputs.MAX_CHARGE), whole("uhf", start.uhf, 0, inputs.MAX_UHF),
                solvents.solvent_of(body.get("solvent")), level, number("ewin", 6.0, 0.1, 100.0), whole("keep", 20, 1, MAX_KEEP),
                whole("threads", discovery.threads(), 1, 256), number("limit", CREST_LIMIT if kind == "crest" else XTB_LIMIT, 1, MAX_LIMIT))
    inputs.electrons_check(start, o.charge, o.uhf)
    return o


def _gate_for_loop() -> asyncio.Semaphore:
    loop = asyncio.get_running_loop()
    gate = _gate.get(id(loop))
    if gate is None:
        gate = _gate[id(loop)] = asyncio.Semaphore(MAX_RUNNING)
    return gate


def _prune() -> None:
    now = time.time()
    done = [j for j in _jobs.values() if j.state not in ("queued", "running")]
    for j in done:
        if now - (j.ended or now) > FORGET_AFTER or len(_jobs) > KEEP_JOBS:
            _jobs.pop(j.id, None)
            if j.folder:
                shutil.rmtree(j.folder, ignore_errors=True)


def submit(kind: str, doc: str, fid: str, start: Start, opts: Options, found: discovery.Found, apply: Apply, agent: str | None = None) -> Job:
    _prune()
    _count[0] += 1
    job = Job(f"x{int(time.time() * 1000):x}{_count[0]:03d}", kind, doc, fid, opts, start, found, apply, agent)
    job.steps = len(start.geometries) if kind != "crest" else 1
    _jobs[job.id] = job
    asyncio.get_running_loop().create_task(_drive(job))
    return job


def get(job_id: str) -> Job:
    job = _jobs.get(job_id)
    if job is None:
        raise XtbError(f"No xtb or CREST job has the id {job_id}.", 404)
    return job


def listing() -> list[dict]:
    return [j.public() for j in sorted(_jobs.values(), key=lambda j: j.created, reverse=True)]


def cancel(job_id: str) -> Job:
    job = get(job_id)
    job.cancel.set()
    if job.state == "queued":
        _end(job, "cancelled", "Cancelled before it started.")
    return job


def _end(job: Job, state: str, error: str = "") -> None:
    if job.state in ("done", "failed", "cancelled", "timeout"):
        return
    job.state, job.error, job.ended = state, error, time.time()
    if job.folder and state != "failed":
        shutil.rmtree(job.folder, ignore_errors=True)
        job.folder = None
    job.finished.set()


def _env(job: Job) -> dict:
    env = discovery.child_env(job.options.threads)
    if job.kind == "crest":
        xtb = discovery.find("xtb")
        if xtb.state == "runs" and xtb.path:
            env["PATH"] = os.pathsep.join([str(Path(xtb.path).parent), env.get("PATH", "")])
    return env


def _argv(job: Job, path: str) -> list[str]:
    o = job.options
    if job.kind == "crest":
        return inputs.crest_argv(path, INPUT, o.method, o.charge, o.uhf, o.solvent, o.ewin, o.threads)
    return inputs.xtb_argv(path, INPUT, "opt" if job.kind == "optimise" else "sp", o.method, o.charge, o.uhf, o.solvent, o.threads, o.level)


def _on_line(job: Job) -> Callable[[str], None]:
    def seen(line: str) -> None:
        text = line.strip()
        if not text or set(text) <= set(".-=|* "):
            return
        n = parse.xtb_progress(text)
        if n is not None:
            job.cycle = n
        job.stage = text.strip(".-=|*: ")[:160]
    return seen


async def _drive(job: Job) -> None:
    async with _gate_for_loop():
        if job.cancel.is_set():
            _end(job, "cancelled", "Cancelled before it started.")
            return
        job.state, job.began = "running", time.time()
        try:
            job.folder = tempfile.mkdtemp(prefix="formchem-xtb-")
            results = await _run_all(job)
            if results is None:
                return
            await _finish(job, results)
        except XtbError as exc:
            _end(job, "failed", str(exc))
        except Exception as exc:
            _end(job, "failed", f"The job stopped: {exc}")


async def _run_all(job: Job) -> list[writeback.Result] | None:
    deadline = time.monotonic() + job.options.limit
    out: list[writeback.Result] = []
    geometries = job.start.geometries if job.kind != "crest" else job.start.geometries[:1]
    for k, points in enumerate(geometries):
        job.step, job.cycle = k + 1, None
        folder = Path(job.folder) / f"{k + 1:03d}"
        folder.mkdir()
        (folder / INPUT).write_text(inputs.xyz(job.start.symbols, points, f"FormChem {job.object}"), encoding="utf-8")
        argv = _argv(job, job.found.path or job.found.title)
        job.command = " ".join([Path(argv[0]).name, *argv[1:]])
        proc = runner.Process(argv, folder, _env(job), max(0.5, deadline - time.monotonic()), _on_line(job))
        outcome = await asyncio.to_thread(proc.run, job.cancel)
        job.tail = proc.tail()
        if outcome.state == "cancelled":
            _end(job, "cancelled", "Cancelled; the drawing was not changed.")
            return None
        if outcome.state == "timeout":
            _end(job, "timeout", f"Stopped at the time limit of {job.options.limit:g} s; the drawing was not changed.")
            return None
        if outcome.state != "done":
            if outcome.code is not None:
                _end(job, "failed", f"{job.found.title} stopped with exit code {outcome.code}; its last lines are below.")
            else:
                _end(job, "failed", f"{job.found.title} did not start; the messages it left are below.")
            return None
        out += await asyncio.to_thread(_collect, job, folder, points, proc.output(), job.start.ids[k] if k < len(job.start.ids) else None)
    return out


def _collect(job: Job, folder: Path, points: list, log: str, source: str | None) -> list[writeback.Result]:
    if job.kind == "crest":
        frames = parse.read_xyz(parse.read_text(folder / "crest_conformers.xyz"), "crest_conformers.xyz")
        if any(f.energy is None for f in frames) and (folder / "crest.energies").is_file():
            rows = parse.crest_energies(parse.read_text(folder / "crest.energies"))
            for f, row in zip(frames, rows):
                if f.energy is None and row[1] is not None:
                    f.energy = row[1]
        job.total = len(frames)
        return [writeback.Result(f.symbols, f.points, f.energy, None) for f in frames[:job.options.keep]]
    summary = parse.xtb_output(log)
    if job.kind == "single":
        if summary.energy is None:
            raise XtbError("xtb finished without a TOTAL ENERGY line.", 502)
        return [writeback.Result(job.start.symbols, points, summary.energy, None, summary.gap, source)]
    frame = parse.read_xyz(parse.read_text(folder / "xtbopt.xyz"), "xtbopt.xyz")[-1]
    converged = summary.converged
    if converged is None:
        converged = True if (folder / ".xtboptok").exists() else False if (folder / "NOT_CONVERGED").exists() else None
    energy = summary.energy if summary.energy is not None else frame.energy
    if energy is None:
        raise XtbError("xtb finished without a total energy.", 502)
    return [writeback.Result(frame.symbols, frame.points, energy, converged, summary.gap, source)]


async def _finish(job: Job, results: list[writeback.Result]) -> None:
    prog = job.program
    records, table, notes = await asyncio.to_thread(writeback.records, job.start, results, prog, job.kind == "crest")
    warnings = list(job.start.warnings) + notes
    if job.start.built:
        warnings.append(warning("built_first", "The structure had no 3D coordinates, so ETKDGv3+MMFF94 built a start geometry first."))
    if any(r.converged is False for r in results):
        warnings.append(warning("not_converged", "The geometry optimisation did not converge within xtb's cycle limit; try a looser level or a better start."))
    if job.kind == "crest" and job.total > len(results):
        warnings.append(warning("ensemble_cut", f"CREST found {job.total} conformers; the lowest {len(results)} were kept."))
    job.report = {"program": prog, "label": writeback.label(prog), "engine": f"{prog['name']} {prog['version']}", "method": METHODS[job.options.method],
                  "solvent": prog["solvent"], "warnings": warnings, "built": job.start.built, "kept": len(records), "found": job.total or len(results),
                  "command": job.command,
                  "populations": writeback.population_note(), "seconds": round(time.time() - (job.began or time.time()), 1)}
    job.table = table
    job.stage = "Writing the conformers into the drawing"
    job.changed = await job.apply(records, records[0]["id"] if records else None)
    _end(job, "done")


async def wait(job: Job) -> Job:
    await job.finished.wait()
    return job
