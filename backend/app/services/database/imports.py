import csv
import io as stdio
import re
import time
from dataclasses import dataclass, field
from itertools import chain, islice
from pathlib import Path
from typing import Iterator

from rdkit import Chem
from rdkit.Chem import rdDepictor

from app.services.chem import io as chemio
from app.services.chem import labels, rdfio, stream
from app.services.chem import records as chemrecords
from app.services.database import fields as fieldsmod
from app.services.database import info, jobs, records, schema, store
from app.services.database.store import DatabaseError

FORMATS = ("sdf", "rdf", "smiles", "csv", "tsv", "fchem", "molfile", "inchi")
MODES = ("new", "append", "merge")
BATCH = 250
SAMPLE = 200
DECIMAL_COMMA = re.compile(r"[+-]?(0,\d+|\d+,(\d{1,2}|\d{4,}))")
_SCANNED: dict[tuple, tuple[list[dict], dict]] = {}
NAME_COLUMN = "name"
STRUCTURE_HEADERS = ("smiles", "canonical_smiles", "isomeric_smiles", "smiles_string", "structure", "inchi", "std_inchi", "standard_inchi")
SKIP_BUILTINS = {"formula", "mw", "exact_mass", "smiles", "inchikey", "inchi", "uid", "number", "batch", "created", "modified", "structure"}


@dataclass
class Item:
    number: int
    structure: dict | None
    name: str = ""
    data: dict = field(default_factory=dict)
    error: str = ""


def format_of(path: Path, given: str | None = None) -> str:
    if given:
        g = given.lower().lstrip(".")
        g = {"sd": "sdf", "smi": "smiles", "rd": "rdf", "mol": "molfile", "txt": "tsv"}.get(g, g)
        if g not in FORMATS:
            raise DatabaseError(f"FormChem imports {', '.join(FORMATS)} into a database, not {given}.", 422)
        return g
    suffixes = [s.lower() for s in path.suffixes]
    if suffixes and suffixes[-1] == ".gz":
        suffixes = suffixes[:-1]
    ext = suffixes[-1] if suffixes else ""
    if ext in (".csv",):
        return "csv"
    if ext in (".tsv", ".tab", ".txt"):
        return "tsv"
    found = chemrecords.EXTENSIONS.get(ext)
    if found in FORMATS:
        return found
    raise DatabaseError(f"FormChem cannot tell the format of {path.name}; choose it in the import dialog.", 422)


def _path(path: str) -> Path:
    if not isinstance(path, str) or not path.strip():
        raise DatabaseError("Give the path of the file to import.", 422)
    p = Path(path.strip()).expanduser()
    if not p.is_file():
        raise DatabaseError(f"No file at {p}.", 404)
    return p


def _text_lines(path: Path) -> Iterator[str]:
    with stream.open_text(path, newline="") as fh:
        yield from fh


def _molblock_of(mol: Chem.Mol) -> str:
    drawn = Chem.Mol(mol)
    if drawn.GetNumConformers() == 0:
        rdDepictor.Compute2DCoords(drawn)
    return labels.molblock(drawn)


PLAIN_REASONS = (
    ("Range Error", "a bond names an atom the connection table does not have"),
    ("Atom line too short", "the connection table ends early or an atom line is cut short"),
    ("Explicit valence", "an atom has more bonds than its valence allows"),
)


def plain(reason: str) -> str:
    for start, text in PLAIN_REASONS:
        if reason.startswith(start):
            return f"{text} (RDKit: {reason})"
    return reason


def _chem_items(path: Path, fmt: str) -> Iterator[Item]:
    for rec in chemrecords.iter_records(path, fmt):
        number = rec.index + 1
        block = getattr(rec, "block", "") or ""
        data = {str(k): ("" if v is None else str(v)) for k, v in (rec.data or {}).items()}
        name = (rec.name or "").strip()
        if rec.mol is None:
            yield Item(number, None, name, data, plain(rec.error or "could not be read"))
            continue
        if fmt in ("sdf", "rdf", "molfile") and "M  END" in block:
            structure = {"molfile": chemio.sd_fields(block)[0]}
        else:
            structure = {"molfile": _molblock_of(rec.mol)}
        yield Item(number, structure, name, data)


def _delimiter(path: Path, fmt: str) -> str:
    return "," if fmt == "csv" else "\t"


def _structure_column(header: list[str], rows: list[list[str]]) -> tuple[str | None, str]:
    lowered = [h.strip().lower() for h in header]
    for i, h in enumerate(lowered):
        if h in STRUCTURE_HEADERS:
            values = [r[i] for r in rows if i < len(r) and r[i].strip()]
            return header[i], "inchi" if values and all(v.strip().startswith("InChI=") for v in values[:20]) or "inchi" in h else "smiles"
    best, kind, score = None, "smiles", 0.0
    for i, h in enumerate(header):
        values = [r[i].strip() for r in rows if i < len(r) and r[i].strip()][:50]
        if not values:
            continue
        if sum(v.startswith("InChI=") for v in values) >= 0.8 * len(values):
            return h, "inchi"
        if all(v.replace(".", "").replace("-", "").isdigit() for v in values):
            continue
        ok = sum(1 for v in values if " " not in v and Chem.MolFromSmiles(v) is not None)
        if ok / len(values) > max(score, 0.79):
            best, score = h, ok / len(values)
    return best, kind


def _table(path: Path, fmt: str) -> tuple[list[str], Iterator[list[str]]]:
    lines = _text_lines(path)
    reader = csv.reader(lines, delimiter=_delimiter(path, fmt))
    header = next(reader, None)
    if not header:
        raise DatabaseError(f"{path.name} is empty.", 422)
    seen: dict[str, int] = {}
    names = []
    for h in header:
        h = h.strip() or "column"
        seen[h] = seen.get(h, 0) + 1
        names.append(h if seen[h] == 1 else f"{h} {seen[h]}")
    return names, reader


def _table_items(path: Path, fmt: str) -> Iterator[Item]:
    header, reader = _table(path, fmt)
    head_rows: list[list[str]] = []
    for row in reader:
        head_rows.append(row)
        if len(head_rows) >= SAMPLE:
            break
    column, kind = _structure_column(header, head_rows)
    if column is None:
        raise DatabaseError(f"No column of {path.name} holds SMILES or InChI; name one smiles or inchi.", 422)
    at = header.index(column)

    def rows() -> Iterator[list[str]]:
        yield from head_rows
        yield from reader

    for n, row in enumerate(rows(), start=1):
        if not any(c.strip() for c in row):
            continue
        data = {h: (row[i] if i < len(row) else "") for i, h in enumerate(header) if i != at}
        text = row[at].strip() if at < len(row) else ""
        if not text:
            yield Item(n, None, "", data, f"no structure in the {column} column")
            continue
        if kind == "inchi":
            mol = Chem.MolFromInchi(text) if text.startswith("InChI=") else None
            if mol is None:
                yield Item(n, None, "", data, "not a readable InChI")
                continue
            yield Item(n, {"molfile": _molblock_of(chemio.amide_form(mol))}, "", data)
        elif Chem.MolFromSmiles(text) is None:
            yield Item(n, None, "", data, stream.explain(lambda: Chem.MolFromSmiles(text)) or "not a valid SMILES")
        else:
            yield Item(n, {"smiles": text}, "", data)


def items(path: Path, fmt: str) -> Iterator[Item]:
    if fmt in ("csv", "tsv"):
        yield from _table_items(path, fmt)
    else:
        yield from _chem_items(path, fmt)


def _count(path: Path, fmt: str) -> int:
    if fmt == "sdf":
        n, last = 0, ""
        for line in _text_lines(path):
            if line.startswith("$$$$"):
                n += 1
                last = ""
            elif line.strip():
                last = line
        return n + (1 if last else 0)
    if fmt in ("smiles", "inchi"):
        return sum(1 for line in _text_lines(path) if line.strip() and not line.lstrip().startswith("#"))
    if fmt in ("csv", "tsv"):
        _header, reader = _table(path, fmt)
        return sum(1 for row in reader if any(c.strip() for c in row))
    return sum(1 for _ in items(path, fmt))


@dataclass
class _Column:
    samples: list[str] = field(default_factory=list)
    code: bool = False
    comma: bool = False

    def take(self, value: str) -> None:
        if len(self.samples) < SAMPLE:
            self.samples.append(value)
        v = value.strip()
        if (v[:1] in ("0", "+", "-") or len(v) > 15) and fieldsmod.CODE.fullmatch(v):
            self.code = True
        elif "," in v and DECIMAL_COMMA.fullmatch(v):
            self.comma = True

    def as_dict(self, name: str) -> dict:
        found = fieldsmod.detect(self.samples)
        return {"name": name, "type": "text" if self.code and found in ("integer", "real") else found,
                "sample": [s for s in self.samples if s.strip()][:3], **({"decimal_comma": True} if self.comma else {})}


def _named_data(path: Path, fmt: str) -> Iterator[tuple[str, dict]]:
    if fmt == "sdf":
        for block in stream._sd_blocks(_text_lines(path)):
            text = block.replace("\r\n", "\n")
            yield text.split("\n", 1)[0].strip(), chemio.sd_fields(text)[1]
    elif fmt == "rdf":
        for rec in rdfio.parse("".join(_text_lines(path))):
            yield "" if rec.kind == "rxn" else rec.block.split("\n", 1)[0].strip(), rec.data
    else:
        for it in items(path, fmt) if fmt == "fchem" else islice(items(path, fmt), SAMPLE):
            yield it.name, it.data


def _columns(path: Path, fmt: str) -> tuple[list[dict], dict]:
    st = path.stat()
    key = (str(path), st.st_mtime_ns, st.st_size, fmt)
    if key not in _SCANNED:
        if len(_SCANNED) >= 16:
            _SCANNED.clear()
        _SCANNED[key] = _scan_columns(path, fmt)
    return _SCANNED[key]


def _scan_columns(path: Path, fmt: str) -> tuple[list[dict], dict]:
    found: dict[str, _Column] = {}
    extra: dict = {}
    if fmt in ("csv", "tsv"):
        header, reader = _table(path, fmt)
        rows = list(islice(reader, SAMPLE))
        column, kind = _structure_column(header, rows)
        extra = {"structure_column": column, "structure_kind": kind}
        found = {h: _Column() for h in header if h != column}
        cells = [(i, found[h]) for i, h in enumerate(header) if h != column]
        for row in chain(rows, reader):
            for i, col in cells:
                if i < len(row):
                    col.take(row[i])
    else:
        titles = _Column()
        for name, data in _named_data(path, fmt):
            if name:
                titles.take(name)
            for k, v in data.items():
                found.setdefault(k, _Column()).take("" if v is None else str(v))
        if titles.samples and NAME_COLUMN not in found:
            found = {NAME_COLUMN: titles, **found}
    return [col.as_dict(name) for name, col in found.items()], extra


def default_mapping(conn, columns: list[dict]) -> dict[str, str]:
    existing = fieldsmod.all_fields(conn)
    by_name = {f["name"]: f for f in existing}
    by_label = {f["label"].strip().lower(): f for f in existing}
    out: dict[str, str] = {}
    for col in columns:
        name = col["name"]
        found = by_name.get(name) or by_label.get(name.strip().lower())
        if found is not None and found["type"] != "computed":
            out[name] = found["name"]
        elif name.strip().lower() in SKIP_BUILTINS or found is not None:
            out[name] = ""
        else:
            out[name] = "+" + ("Name" if name == NAME_COLUMN else name)
    return out


def preview(db: store.Database, path: str, fmt: str | None = None) -> dict:
    p = _path(path)
    kind = format_of(p, fmt)
    try:
        cols, extra = _columns(p, kind)
        total = _count(p, kind)
    except (ValueError, OSError) as exc:
        raise DatabaseError(f"{p.name} could not be read: {exc}", 422)
    with store.reading(db):
        mapping = default_mapping(db.conn, cols)
    return {"format": kind, "count": total, "columns": cols, "mapping": mapping, "path": str(p), **extra}


def _check_mapping(conn, mapping: object, columns: list[dict]) -> dict[str, str]:
    if mapping is None:
        return default_mapping(conn, columns)
    if not isinstance(mapping, dict) or not all(isinstance(k, str) and isinstance(v, str) for k, v in mapping.items()):
        raise DatabaseError("mapping must be an object of column to field name, \"\" to skip, or \"+label\" for a new field.", 422)
    by_name = {f["name"]: f for f in fieldsmod.all_fields(conn)}
    for col, target in mapping.items():
        if not target or target.startswith("+"):
            if target.startswith("+") and not target[1:].strip():
                raise DatabaseError(f"The new field for {col} needs a label after the +.", 422)
            continue
        f = by_name.get(target)
        if f is None:
            raise DatabaseError(f"{col} is mapped to {target}, but this database has no such field.", 422)
        if f["type"] == "computed":
            raise DatabaseError(f"{col} is mapped to {f['label']}, which is computed from the structure.", 422)
    return dict(mapping)


def _targets(conn, mapping: dict[str, str], types: dict[str, str], create: bool) -> tuple[dict[str, dict], list[str]]:
    by_name = {f["name"]: f for f in fieldsmod.all_fields(conn)}
    taken = set(by_name)
    out: dict[str, dict] = {}
    made: list[str] = []
    for col, target in mapping.items():
        if not target:
            continue
        if target.startswith("+"):
            label = target[1:].strip()
            ftype = types.get(col, "text")
            if create:
                f = fieldsmod.create(conn, {"label": label, "type": ftype})
                made.append(f["name"])
            else:
                f = {"id": None, "name": fieldsmod.slug(label, taken), "label": label, "type": ftype, "choices": None}
            taken.add(f["name"])
            by_name[f["name"]] = f
            out[col] = f
        else:
            out[col] = by_name[target]
    return out, made


def _dup_key(reg: dict, rules: dict) -> str:
    key = reg["parent_key"] if rules.get("salts") == "strip" else reg["inchikey"]
    return key.split("-")[0] if key and rules.get("stereo") == "ignore" else key


def _by_field(conn, f: dict, num, txt) -> int | None:
    if f.get("id") is None:
        return None
    if txt is not None:
        row = conn.execute("SELECT compound FROM field_values WHERE field = ? AND txt = ? LIMIT 1", (f["id"], txt)).fetchone()
    else:
        row = conn.execute("SELECT compound FROM field_values WHERE field = ? AND num = ? LIMIT 1", (f["id"], num)).fetchone()
    return row[0] if row else None


@dataclass
class _Plan:
    db: store.Database
    mode: str
    key: str | None
    on_dup: str
    rules: dict
    comma: set = field(default_factory=set)
    seen: set = field(default_factory=set)


def _decide(conn, plan: _Plan, reg: dict, values: list) -> tuple[str, int | None]:
    if plan.mode == "merge":
        if plan.key == "structure":
            ids = records.duplicate_ids(conn, reg, plan.rules)
            mark = ("s", _dup_key(reg, plan.rules))
            return ("update", ids[0]) if ids else ("update", None) if mark in plan.seen else ("add", None)
        keyed = next(((f, n, t) for f, n, t in values if f["name"] == plan.key), None)
        if keyed is None:
            return "add", None
        found = _by_field(conn, *keyed)
        mark = ("f", keyed[1], keyed[2])
        return ("update", found) if found else ("update", None) if mark in plan.seen else ("add", None)
    if plan.on_dup in ("batch", "existing"):
        ids = records.duplicate_ids(conn, reg, plan.rules)
        if ids or ("s", _dup_key(reg, plan.rules)) in plan.seen:
            return ("skip", None) if plan.on_dup == "existing" else ("batch", ids[0] if ids else None)
    return "add", None


def _remember(plan: _Plan, reg: dict, values: list) -> None:
    plan.seen.add(("s", _dup_key(reg, plan.rules)))
    if plan.mode == "merge" and plan.key != "structure":
        keyed = next(((f, n, t) for f, n, t in values if f["name"] == plan.key), None)
        if keyed is not None:
            plan.seen.add(("f", keyed[1], keyed[2]))


def _flush(job: jobs.Job, plan: _Plan, pending: list) -> None:
    if not pending:
        return
    if job.dry_run:
        with store.reading(plan.db):
            for _number, reg, values in pending:
                action, _ = _decide(plan.db.conn, plan, reg, values)
                if action in ("add", "batch"):
                    job.added += 1
                elif action == "update":
                    job.updated += 1
                else:
                    job.skipped += 1
                _remember(plan, reg, values)
        return
    now = time.time()
    with store.writing(plan.db) as conn:
        for number, reg, values in pending:
            conn.execute("SAVEPOINT record")
            try:
                action, target = _decide(conn, plan, reg, values)
                if action == "update" and target is not None:
                    records.write_values(conn, target, values)
                    conn.execute("UPDATE compounds SET modified = ? WHERE id = ?", (now, target))
                    job.updated += 1
                elif action == "skip":
                    job.skipped += 1
                else:
                    records.insert(plan.db, conn, reg, values, target if action == "batch" else None, now)
                    job.added += 1
                conn.execute("RELEASE record")
            except Exception as exc:
                conn.execute("ROLLBACK TO record")
                conn.execute("RELEASE record")
                job.fail(number, f"not stored: {exc}")
    store.notify(plan.db, "records")


def _values_of(job: jobs.Job, it: Item, targets: dict[str, dict], comma: set[str]) -> list:
    out = []
    for col, f in targets.items():
        raw = it.data.get(col) if col in it.data else (it.name if col == NAME_COLUMN else None)
        if raw is None or not str(raw).strip():
            continue
        if col in comma and f["type"] in ("integer", "real") and fieldsmod.COMMA_NUMBER.fullmatch(raw.strip()):
            raw = raw.replace(",", ".")
        try:
            num, txt = fieldsmod.coerce(f, raw, text=True)
        except DatabaseError as exc:
            job.note(it.number, f"stored without this value: {exc}")
            continue
        if num is not None or txt is not None:
            out.append((f, num, txt))
    return out


def _work(job: jobs.Job, db: store.Database, p: Path, kind: str, mapping: dict, types: dict, plan: _Plan, actor: str) -> None:
    who = "import" if actor == "person" else actor
    if job.dry_run:
        with store.reading(db):
            targets, made = _targets(db.conn, mapping, types, create=False)
    else:
        with store.writing(db) as conn:
            targets, made = _targets(conn, mapping, types, create=True)
            if made:
                fieldsmod.rebuild_view(conn)
                from app.services.database import forms
                forms.refresh(conn, db.meta("title") or "")
        if made:
            store.notify(db, "fields")
            store.notify(db, "forms")
    job.detail["created_fields"] = made
    job.total = _count(p, kind)
    left_out: dict[str, int] = {}
    pending: list = []
    for it in items(p, kind):
        if job.cancelled:
            break
        job.read += 1
        if it.structure is None:
            job.fail(it.number, it.error or "could not be read")
            continue
        try:
            reg = records.register(it.structure)
        except DatabaseError as exc:
            job.fail(it.number, str(exc))
            continue
        for col in ([NAME_COLUMN] if it.name and NAME_COLUMN not in it.data else []) + [k for k, v in it.data.items() if str(v).strip()]:
            if col not in mapping:
                left_out[col] = left_out.get(col, 0) + 1
        pending.append((it.number, reg, _values_of(job, it, targets, plan.comma)))
        if len(pending) >= BATCH:
            _flush(job, plan, pending)
            pending = []
    if not job.cancelled:
        _flush(job, plan, pending)
    job.notes[:0] = [{"record": 0, "reason": f"The field {col} was not imported (records with it: {n})."} for col, n in left_out.items()]
    if not job.dry_run:
        with store.writing(db):
            store.audit(db, who, "import", None, {"file": str(p), "format": kind, "mode": plan.mode, "read": job.read, "added": job.added,
                                                  "updated": job.updated, "failed": job.failed, "cancelled": job.cancelled})
        store.notify(db, "info")
        info.remember(db, opened=False)


def start(db: store.Database, path: str, fmt: str | None = None, mode: str = "new", key: str | None = None, mapping: dict | None = None,
          dry_run: bool = False, actor: str = "person") -> dict:
    if not dry_run:
        db.writable()
    if mode not in MODES:
        raise DatabaseError(f"mode must be one of {', '.join(MODES)}.", 422)
    p = _path(path)
    kind = format_of(p, fmt)
    try:
        cols, _extra = _columns(p, kind)
    except (ValueError, OSError) as exc:
        raise DatabaseError(f"{p.name} could not be read: {exc}", 422)
    with store.reading(db):
        checked = _check_mapping(db.conn, mapping, cols)
        names = {f["name"] for f in fieldsmod.all_fields(db.conn)}
    if mode == "merge":
        key = key or "structure"
        new_names = {fieldsmod.slug(t[1:].strip(), names) for t in checked.values() if t.startswith("+")}
        mapped = {t for t in checked.values() if t and not t.startswith("+")} | new_names
        if key != "structure" and key not in mapped:
            raise DatabaseError(f"Merge on {key} needs a column mapped to that field.", 422)
    rules = db.rules()
    on_dup = "new" if rules["on_duplicate"] == "ask" else rules["on_duplicate"]
    plan = _Plan(db, mode, key if mode == "merge" else None, on_dup, rules, {c["name"] for c in cols if c.get("decimal_comma")})
    types = {c["name"]: c["type"] for c in cols}
    job = jobs.start("import", db.handle, lambda j: _work(j, db, p, kind, checked, types, plan, actor), dry_run,
                     {"format": kind, "mode": mode, "key": plan.key, "path": str(p)})
    return job.as_dict()


def job(job_id: str) -> dict:
    return jobs.get(job_id).as_dict()


def cancel(job_id: str) -> dict:
    return jobs.cancel(job_id).as_dict()


def wait(job_id: str, timeout: float | None = None) -> dict:
    return jobs.wait(job_id, timeout).as_dict()
