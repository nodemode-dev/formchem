import csv
import gzip
import io as stdio
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Iterator

from rdkit import Chem
from rdkit.Chem import rdDepictor

from app.services.chem import io as chemio
from app.services.chem import records as chemrecords
from app.services.database import fields as fieldsmod
from app.services.database import info, jobs, records, schema, store
from app.services.database.store import DatabaseError

FORMATS = ("sdf", "rdf", "smiles", "csv", "tsv", "fchem", "molfile", "inchi")
MODES = ("new", "append", "merge")
BATCH = 250
SAMPLE = 200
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
    opener = gzip.open(path, "rt", encoding="utf-8-sig", errors="replace", newline="") if path.suffix.lower() == ".gz" else \
        open(path, encoding="utf-8-sig", errors="replace", newline="")
    with opener as fh:
        yield from fh


def _molblock_of(mol: Chem.Mol) -> str:
    drawn = Chem.Mol(mol)
    if drawn.GetNumConformers() == 0:
        rdDepictor.Compute2DCoords(drawn)
    return Chem.MolToMolBlock(drawn)


def _chem_items(path: Path, fmt: str) -> Iterator[Item]:
    for rec in chemrecords.iter_records(path, fmt):
        number = rec.index + 1
        block = getattr(rec, "block", "") or ""
        data = {str(k): ("" if v is None else str(v)) for k, v in (rec.data or {}).items()}
        name = (rec.name or "").strip()
        if rec.mol is None:
            yield Item(number, None, name, data, rec.error or "could not be read")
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


def _columns(path: Path, fmt: str) -> tuple[list[dict], dict]:
    samples: dict[str, list[str]] = {}
    names_seen = False
    extra: dict = {}
    if fmt in ("csv", "tsv"):
        header, reader = _table(path, fmt)
        rows = [r for _, r in zip(range(SAMPLE), reader)]
        column, kind = _structure_column(header, rows)
        extra = {"structure_column": column, "structure_kind": kind}
        for i, h in enumerate(header):
            if h != column:
                samples[h] = [r[i] for r in rows if i < len(r)]
    else:
        for _, it in zip(range(SAMPLE), items(path, fmt)):
            if it.name:
                names_seen = True
            for k, v in it.data.items():
                samples.setdefault(k, []).append(v)
        if names_seen and NAME_COLUMN not in samples:
            samples = {NAME_COLUMN: [], **samples}
            for _, it in zip(range(SAMPLE), items(path, fmt)):
                samples[NAME_COLUMN].append(it.name)
    cols = [{"name": k, "type": fieldsmod.detect(v), "sample": [s for s in v if s.strip()][:3]} for k, v in samples.items()]
    return cols, extra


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
