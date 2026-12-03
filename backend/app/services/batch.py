import csv
import multiprocessing
import re
import sys
import time
from collections import Counter
from dataclasses import dataclass, field, replace
from itertools import chain, islice
from pathlib import Path
from typing import Iterable, Iterator

from rdkit import Chem

from app.services.chem import depict, ids, props, records, standardise
from app.services.chem.records import Record

CHUNK = 1000
MAX_DOCUMENT = 1000
EXT = {
    "smiles": ".smi", "cxsmiles": ".cxsmi", "sdf": ".sdf", "molfile": ".mol", "inchi": ".inchi", "inchikey": ".inchikey",
    "cml": ".cml", "rxn": ".rxn", "rsmiles": ".rsmi", "fchem": ".fchem",
}
ONE_PER_FILE = ("molfile", "cml", "rxn")
REPORT_FIELDS = ("file", "record", "name", "status", "message")
EXTRA_COLUMNS = (
    ("inchi", "InChI", "rdinchi.MolToInchi (InChI 1.07 standard)"),
    ("inchikey", "InChIKey", "Chem.InchiToInchiKey"),
    ("lipinski_violations", "Lipinski violations", "MW <= 500, cLogP <= 5, HBD <= 5, HBA <= 10; one allowed"),
    ("veber_violations", "Veber violations", "rotatable bonds <= 10, TPSA <= 140"),
)


class BadArguments(ValueError):
    pass


@dataclass
class Options:
    to: str
    source: str | None = None
    steps: list[str] = field(default_factory=list)
    v3000: bool = False
    jobs: int = 1
    task: str = "convert"
    keys: list[str] = field(default_factory=list)
    out_dir: str = ""
    size: tuple[int, int] = (-1, -1)
    transparent: bool = False


@dataclass
class Summary:
    source: str
    target: str
    format_in: str = ""
    format_out: str = ""
    records: int = 0
    written: int = 0
    failed: int = 0
    warned: int = 0
    seconds: float = 0.0
    jobs: int = 1
    rows: list[dict] = field(default_factory=list)
    outputs: list[str] = field(default_factory=list)
    changed: Counter = field(default_factory=Counter)

    def add(self, rows: list[dict], n: int, ok: int, changed: Counter) -> None:
        self.records += n
        self.written += ok
        self.rows.extend(rows)
        self.failed += sum(1 for r in rows if r["status"] == "failed")
        self.warned += sum(1 for r in rows if r["status"] == "warning")
        self.changed.update(changed)


def row(file: str, index: int | None, name: str, status: str, message: str) -> dict:
    return {"file": file, "record": "" if index is None else index + 1, "name": name, "status": status, "message": message}


def _standard(rec: Record, opts: Options, file: str) -> tuple[Chem.Mol | None, list[dict], list[str]]:
    mol, rows, changed = rec.mol, [], []
    if not opts.steps:
        return mol, rows, changed
    try:
        mol, report = standardise.standardise_mol(mol, opts.steps)
    except Exception as exc:
        return None, [row(file, rec.index, rec.name, "failed", f"standardise: {exc}")], []
    for r in report:
        if r.get("error"):
            rows.append(row(file, rec.index, rec.name, "warning", f"{r['label']}: {r['error']}"))
        elif r["changed"]:
            changed.append(r["step"])
    return mol, rows, changed


def descriptor_columns() -> list[tuple[str, str, str, str]]:
    out = [(k, label, unit, method) for k, label, unit, method, _note in props.ROWS]
    return out + [(k, label, "", method) for k, label, method in EXTRA_COLUMNS]


def parse_props(text: str | None) -> list[str]:
    known = [k for k, *_ in descriptor_columns()]
    if not text or text.strip().lower() == "default":
        return [k for k, *_ in props.ROWS]
    words = [w.strip().lower() for w in text.replace(";", ",").split(",") if w.strip()]
    if words == ["all"]:
        return known
    bad = [w for w in words if w not in known]
    if bad:
        raise BadArguments(f"unknown descriptor {bad[0]}; run ./formchem descriptors --list for the names")
    return [w for w in dict.fromkeys(words) if w != "smiles"]


def _describe(rec: Record, opts: Options, file: str) -> tuple[dict | None, list[dict], list[str]]:
    if rec.error:
        return None, [row(file, rec.index, rec.name, "failed", rec.error)], []
    if rec.mol is None:
        return None, [row(file, rec.index, rec.name, "failed", "a reaction has no descriptors; give single structures")], []
    mol, rows, changed = _standard(rec, opts, file)
    if mol is None:
        return None, rows, changed
    try:
        values, notes = props.measure(mol)
    except Exception as exc:
        return None, rows + [row(file, rec.index, rec.name, "failed", f"{type(exc).__name__}: {exc}")], changed
    rows.extend(row(file, rec.index, rec.name, "warning", n["text"]) for n in notes)
    out = {"record": rec.index + 1, "name": rec.name, "smiles": ids.smiles(ids.identifier_mol(mol))}
    if {"inchi", "inchikey"} & set(opts.keys):
        text, key, _notes = ids.inchi(ids.identifier_mol(mol))
        values["inchi"], values["inchikey"] = text, key
    values["lipinski_violations"] = sum(1 for k, limit in props.LIPINSKI if values.get(k) is None or values[k] > limit)
    values["veber_violations"] = sum(1 for k, limit in props.VEBER if values.get(k) is None or values[k] > limit)
    out.update((k, values.get(k)) for k in opts.keys)
    return out, rows, changed


def _safe(name: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]+", "_", name).strip("._")[:60]


def _render(rec: Record, opts: Options, file: str) -> tuple[str | None, list[dict], list[str]]:
    if rec.error:
        return None, [row(file, rec.index, rec.name, "failed", rec.error)], []
    reaction = getattr(rec, "reaction", None)
    item, rows, changed = (reaction, [], []) if reaction is not None else _standard(rec, opts, file)
    if item is None:
        return None, rows, changed
    stem = f"{rec.index + 1:05d}" + (f"-{_safe(rec.name)}" if _safe(rec.name) else "")
    path = Path(opts.out_dir) / f"{stem}.{opts.to}"
    try:
        if opts.to == "png":
            path.write_bytes(depict.png(item, opts.size, transparent=opts.transparent))
        else:
            path.write_text(depict.svg(item, opts.size, transparent=opts.transparent), encoding="utf-8")
    except Exception as exc:
        return None, rows + [row(file, rec.index, rec.name, "failed", f"{type(exc).__name__}: {exc}")], changed
    return str(path), rows, changed


def _process(rec: Record, opts: Options, file: str) -> tuple[object, list[dict], list[str]]:
    if opts.task == "describe":
        return _describe(rec, opts, file)
    if opts.task == "render":
        return _render(rec, opts, file)
    return _payload(rec, opts, file)


def _payload(rec: Record, opts: Options, file: str) -> tuple[str | Record | None, list[dict], list[str]]:
    if rec.error:
        return None, [row(file, rec.index, rec.name, "failed", rec.error)], []
    reaction = getattr(rec, "reaction", None)
    if reaction is not None:
        try:
            return records.reaction_text(reaction, opts.to, rec.name), [], []
        except Exception as exc:
            return None, [row(file, rec.index, rec.name, "failed", str(exc))], []
    if opts.to in records.REACTIONS:
        return None, [row(file, rec.index, rec.name, "failed", "a single structure is not a reaction; write it as sdf, smiles or molfile")], []
    mol, rows, changed = _standard(rec, opts, file)
    if mol is None:
        return None, rows, changed
    if opts.to == "fchem":
        return Record(rec.index, mol, rec.name, rec.data), rows, changed
    try:
        return records.mol_text(mol, opts.to, rec.name, rec.data, opts.v3000), rows, changed
    except Exception as exc:
        return None, rows + [row(file, rec.index, rec.name, "failed", str(exc))], changed


Result = tuple[list, list[dict], int, int, Counter]


def _run(items: Iterable[Record], opts: Options, file: str) -> Result:
    out, rows, n, ok, changed = [], [], 0, 0, Counter()
    for rec in items:
        n += 1
        payload, found, steps = _process(rec, opts, file)
        rows.extend(found)
        changed.update(steps)
        if payload is not None:
            out.append(payload)
            ok += 1
    return out, rows, n, ok, changed


def _chunk(task: tuple[str, str, int, Options, str]) -> Result:
    fmt, text, start, opts, file = task
    return _run(records.parse_chunk(fmt, text, start), opts, file)


class Sink:
    def __init__(self, target: str, fmt: str, title: str):
        self.target, self.fmt, self.title = target, fmt, title
        self.paths: list[str] = []
        self.count = 0
        self.first: str | None = None
        self.docs: list[Record] = []
        self.skipped = 0
        self.stream = None
        if target == "-":
            self.stream = sys.stdout
        elif fmt not in ONE_PER_FILE and fmt != "fchem":
            Path(target).parent.mkdir(parents=True, exist_ok=True)
            self.stream = open(target, "w", encoding="utf-8", newline="\n")
            self.paths.append(target)

    def _numbered(self, n: int) -> Path:
        p = Path(self.target)
        return p.with_name(f"{p.stem}-{n:04d}{p.suffix}")

    def write(self, payload: str | Record) -> bool:
        self.count += 1
        if isinstance(payload, Record):
            if len(self.docs) >= MAX_DOCUMENT:
                self.skipped += 1
                return False
            self.docs.append(payload)
            return True
        if self.stream is not None:
            self.stream.write(payload)
            return True
        if self.count == 1:
            self.first = payload
            return True
        if self.count == 2:
            self._save(self._numbered(1), self.first or "")
            self.first = None
        self._save(self._numbered(self.count), payload)
        return True

    def _save(self, p: Path, text: str) -> None:
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8", newline="\n")
        self.paths.append(str(p))

    def close(self) -> None:
        if self.first is not None:
            self._save(Path(self.target), self.first)
        if self.fmt == "fchem" and self.docs:
            if self.target == "-":
                raise BadArguments("a FormChem document cannot be written to the terminal; give a file name")
            Path(self.target).parent.mkdir(parents=True, exist_ok=True)
            records.write_document(self.target, self.docs, self.title)
            self.paths.append(self.target)
        if self.stream is not None and self.stream is not sys.stdout:
            self.stream.close()
            if not self.count:
                Path(self.target).unlink(missing_ok=True)
                self.paths.remove(self.target)
        elif self.stream is sys.stdout:
            sys.stdout.flush()


def formats(src: str | Path, dst: str, opts: Options) -> tuple[str, str]:
    fin = records.format_of(src, opts.source)
    fout = records.format_of(dst if dst != "-" else "", opts.to)
    if fin not in records.READ:
        raise BadArguments(f"cannot tell the format of {Path(str(src)).name}; give --from ({', '.join(records.READ)})")
    if fout not in records.WRITE:
        what = "to the terminal without --to" if dst == "-" and not fout else (fout or Path(dst).suffix or "that")
        raise BadArguments(f"cannot write {what}; give --to ({', '.join(records.WRITE)})")
    return fin, fout


def _results(src: Path, fin: str, opts: Options, file: str, summary: Summary) -> Iterator[Result]:
    if fin not in records.STREAMED:
        yield _run(records.iter_records(src, fin), opts, file)
        return
    tasks = ((fin, text, start, opts, file) for start, text in records.chunks(src, fin, CHUNK))
    jobs = max(1, opts.jobs)
    if jobs == 1:
        yield from map(_chunk, tasks)
        return
    head = list(islice(tasks, 2))
    if len(head) < 2:
        yield from map(_chunk, head)
        return
    summary.jobs = jobs
    with multiprocessing.get_context().Pool(jobs) as pool:
        yield from pool.imap(_chunk, chain(head, tasks))


def convert_file(src: str | Path, dst: str, opts: Options) -> Summary:
    t0 = time.perf_counter()
    src = Path(src)
    fin, fout = formats(src, dst, opts)
    if not src.is_file():
        raise BadArguments(f"{src} is not a file")
    if dst != "-" and Path(dst).resolve() == src.resolve():
        raise BadArguments("the output would overwrite the input; choose another name")
    opts = replace(opts, to=fout, source=fin, task="convert")
    summary = Summary(str(src), dst, fin, fout)
    sink = Sink(dst, fout, src.stem.split(".")[0])
    file = src.name
    try:
        for out, rows, n, ok, changed in _results(src, fin, opts, file, summary):
            for payload in out:
                sink.write(payload)
            summary.add(rows, n, ok, changed)
    except BadArguments:
        raise
    except Exception as exc:
        summary.rows.append(row(file, None, "", "failed", f"{type(exc).__name__}: {exc}"))
        summary.failed += 1
    finally:
        sink.close()
    if sink.skipped:
        summary.written -= sink.skipped
        summary.rows.append(row(file, None, "", "failed", f"{sink.skipped} records left out: a FormChem document here holds at most {MAX_DOCUMENT} structures"))
        summary.failed += sink.skipped
    summary.outputs = sink.paths
    summary.seconds = time.perf_counter() - t0
    return summary


def _convert_task(task: tuple[str, str, Options]) -> Summary:
    src, dst, opts = task
    try:
        return convert_file(src, dst, opts)
    except Exception as exc:
        s = Summary(src, dst)
        s.rows.append(row(Path(src).name, None, "", "failed", str(exc)))
        s.failed = 1
        return s


def batch_files(folder: str | Path, out: str | Path | None, recursive: bool = False) -> tuple[Path, list[Path]]:
    folder = Path(folder)
    if not folder.is_dir():
        raise BadArguments(f"{folder} is not a folder")
    target = Path(out) if out else folder / "converted"
    found = folder.rglob("*") if recursive else folder.iterdir()
    files = sorted(p for p in found if p.is_file() and records.format_of(p) in records.READ and target.resolve() not in p.resolve().parents)
    return target, files


def batch(folder: str | Path, opts: Options, out: str | Path | None = None, recursive: bool = False) -> list[Summary]:
    target, files = batch_files(folder, out, recursive)
    fout = records.format_of("", opts.to)
    if fout not in records.WRITE:
        raise BadArguments(f"cannot write {opts.to}; give --to ({', '.join(records.WRITE)})")
    taken: set[str] = set()
    tasks = []
    for p in files:
        rel = p.relative_to(Path(folder)).parent
        name = p.name[: -len(".gz")] if p.name.lower().endswith(".gz") else p.name
        stem, ext = Path(name).stem, Path(name).suffix.lstrip(".").lower()
        dst = target / rel / f"{stem}{EXT[fout]}"
        if str(dst) in taken:
            dst = target / rel / f"{stem}-{ext}{EXT[fout]}"
        taken.add(str(dst))
        tasks.append((str(p), str(dst), replace(opts, to=fout, source=None, jobs=1)))
    jobs = max(1, opts.jobs)
    if jobs > 1 and len(tasks) > 1:
        with multiprocessing.get_context().Pool(min(jobs, len(tasks))) as pool:
            return list(pool.imap(_convert_task, tasks))
    if len(tasks) == 1:
        tasks[0] = (tasks[0][0], tasks[0][1], replace(tasks[0][2], jobs=jobs))
    return [_convert_task(t) for t in tasks]


def _source(src: str | Path, opts: Options) -> tuple[Path, str]:
    src = Path(src)
    fin = records.format_of(src, opts.source)
    if fin not in records.READ:
        raise BadArguments(f"cannot tell the format of {src.name}; give --from ({', '.join(records.READ)})")
    if not src.is_file():
        raise BadArguments(f"{src} is not a file")
    return src, fin


def _drain(src: Path, fin: str, opts: Options, summary: Summary, take) -> None:
    try:
        for out, rows, n, ok, changed in _results(src, fin, opts, src.name, summary):
            take(out)
            summary.add(rows, n, ok, changed)
    except BadArguments:
        raise
    except Exception as exc:
        summary.rows.append(row(src.name, None, "", "failed", f"{type(exc).__name__}: {exc}"))
        summary.failed += 1


def descriptors_file(src: str | Path, dst: str, opts: Options) -> Summary:
    t0 = time.perf_counter()
    src, fin = _source(src, opts)
    opts = replace(opts, source=fin, task="describe", keys=opts.keys or parse_props(None))
    summary = Summary(str(src), dst, fin, "csv")
    stream = sys.stdout if dst == "-" else None
    if stream is None:
        Path(dst).parent.mkdir(parents=True, exist_ok=True)
        stream = open(dst, "w", encoding="utf-8", newline="")
    try:
        w = csv.DictWriter(stream, fieldnames=["record", "name", "smiles", *opts.keys], extrasaction="ignore")
        w.writeheader()
        _drain(src, fin, opts, summary, w.writerows)
    finally:
        if stream is not sys.stdout:
            stream.close()
    summary.outputs = [] if dst == "-" else [dst]
    summary.seconds = time.perf_counter() - t0
    return summary


def render_file(src: str | Path, out_dir: str | Path, opts: Options) -> Summary:
    t0 = time.perf_counter()
    src, fin = _source(src, opts)
    if opts.to not in depict.FORMATS:
        raise BadArguments(f"render writes {' or '.join(depict.FORMATS)}, not {opts.to}")
    Path(out_dir).mkdir(parents=True, exist_ok=True)
    opts = replace(opts, source=fin, task="render", out_dir=str(out_dir))
    summary = Summary(str(src), str(out_dir), fin, opts.to)
    _drain(src, fin, opts, summary, summary.outputs.extend)
    summary.seconds = time.perf_counter() - t0
    return summary


def write_report(path: str | Path, rows: list[dict], fields: tuple[str, ...] = REPORT_FIELDS) -> None:
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    with open(p, "w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=list(fields), extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)
