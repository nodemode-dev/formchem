import io as stdio
import re
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import IO, Callable, Iterator

from rdkit import Chem, RDLogger, rdBase

from app.services.chem import ids, io, labels, spins

STREAMED = ("sdf", "smiles", "cxsmiles", "inchi", "rdf", "molfile")
TARGETS = ("smiles", "cxsmiles", "inchi", "inchikey", "sdf", "molfile")
NOISE = ("****", "Violation occurred", "Failed Expression", "Stacktrace", "----------", "Post-condition", "Pre-condition", "Invariant Violation")


def explain(parse: Callable[[], object]) -> str:
    buf = stdio.StringIO()
    old = sys.stderr
    rdBase.LogToPythonStderr()
    RDLogger.EnableLog("rdApp.error")
    sys.stderr = buf
    try:
        parse()
    except Exception as exc:
        buf.write(f"\n{exc}\n")
    finally:
        sys.stderr = old
        RDLogger.DisableLog("rdApp.*")
    lines = [re.sub(r"^\[\d\d:\d\d:\d\d\]\s*", "", l).strip() for l in buf.getvalue().splitlines()]
    kept = [l for l in lines if l and not l.startswith(NOISE)]
    return "; ".join(dict.fromkeys(kept))[:240]


@dataclass
class Record:
    index: int
    mol: Chem.Mol | None
    name: str = ""
    block: str = ""
    error: str = ""
    extra: dict = field(default_factory=dict)

    @property
    def data(self) -> dict:
        if "data" not in self.extra:
            self.extra["data"] = io.sd_fields(self.block)[1] if self.block else {}
        return self.extra["data"]


def _sd_blocks(lines: Iterator[str]) -> Iterator[str]:
    buf: list[str] = []
    for line in lines:
        if line.rstrip("\r\n") == "$$$$":
            if any(l.strip() for l in buf):
                yield "".join(buf)
            buf = []
        else:
            buf.append(line)
    if any(l.strip() for l in buf):
        yield "".join(buf)


def _why(block: str) -> str:
    raw = Chem.MolFromMolBlock(block, sanitize=False, removeHs=False, strictParsing=False)
    if raw is None:
        return "not a readable connection table"
    try:
        Chem.SanitizeMol(raw)
    except Exception as exc:
        return str(exc).strip().splitlines()[0] if str(exc).strip() else exc.__class__.__name__
    return "could not be read"


def _molblock(i: int, block: str) -> Record:
    text = block.replace("\r\n", "\n")
    mol = Chem.MolFromMolBlock(text, strictParsing=False)
    name = text.split("\n", 1)[0].strip()
    if mol is None:
        why = explain(lambda: Chem.MolFromMolBlock(text, strictParsing=False))
        return Record(i, None, name, text, why or _why(text))
    spins.read(mol, text)
    return Record(i, mol, name, text)


def _is_file(source: object) -> bool:
    if isinstance(source, Path):
        return source.is_file()
    if not isinstance(source, str) or "\n" in source or len(source) > 4096:
        return False
    try:
        return Path(source).is_file()
    except OSError:
        return False


def _lines_of(source: str | Path | IO[str]) -> Iterator[str]:
    if _is_file(source):
        with open(source, "r", encoding="utf-8-sig", errors="replace", newline="") as fh:
            yield from fh
        return
    if hasattr(source, "read"):
        yield from source
        return
    yield from str(source).splitlines(keepends=True)


def kind_of(path: str | Path) -> str | None:
    return io.EXTENSIONS.get(Path(str(path)).suffix.lower())


def iter_records(source: str | Path | IO[str], fmt: str | None = None) -> Iterator[Record]:
    kind = fmt or (kind_of(source) if _is_file(source) else None)
    lines = _lines_of(source)
    if kind is None:
        head = []
        for line in lines:
            head.append(line)
            if len(head) > 200:
                break
        kind = io.detect("".join(head))
        lines = iter(head + list(lines))
    if kind in ("sdf", "molfile"):
        for i, block in enumerate(_sd_blocks(lines)):
            yield _molblock(i, block)
    elif kind in ("smiles", "cxsmiles"):
        params = io._smiles_params(True)
        for i, line in enumerate(l for l in lines if l.strip() and not l.lstrip().startswith("#")):
            text = line.strip()
            mol = Chem.MolFromSmiles(text, params)
            name = mol.GetProp("_Name").strip() if mol is not None and mol.HasProp("_Name") else ""
            if mol is None:
                why = explain(lambda: Chem.MolFromSmiles(text, params))
                if not why:
                    raw = Chem.MolFromSmiles(text, io._smiles_params(False))
                    why = "not a valid SMILES" if raw is None else _sanitize_error(raw)
                parts = text.split(None, 1)
                yield Record(i, None, parts[1].strip() if len(parts) > 1 else "", text, why)
            else:
                yield Record(i, mol, name, "")
    elif kind == "inchi":
        for i, line in enumerate(l for l in lines if l.strip()):
            token = line.split()[0]
            mol = Chem.MolFromInchi(token) if token.startswith("InChI=") else None
            yield Record(i, io.amide_form(mol) if mol is not None else None, line[len(token):].strip(), "", "" if mol is not None else "not a readable InChI")
    elif kind == "rdf":
        from app.services.chem import rdfio
        for i, rec in enumerate(rdfio.parse("".join(lines))):
            if rec.kind == "rxn":
                yield Record(i, None, "", rec.block, "a reaction record (convert reactions with the reaction formats)", {"data": rec.data})
            else:
                r = _molblock(i, rec.block)
                r.extra["data"] = rec.data
                yield r
    else:
        raise ValueError(f"{kind} files cannot be streamed record by record")


def _sanitize_error(mol: Chem.Mol) -> str:
    try:
        Chem.SanitizeMol(mol)
    except Exception as exc:
        return str(exc).strip().splitlines()[0] if str(exc).strip() else exc.__class__.__name__
    return "could not be read"


def write_record(rec: Record, to: str) -> str:
    mol = rec.mol
    if to == "smiles":
        text = Chem.MolToSmiles(mol)
        return f"{text} {rec.name}" if rec.name else text
    if to == "cxsmiles":
        text = Chem.MolToCXSmiles(mol, Chem.SmilesWriteParams(), ids.CX_FLAGS)
        return f"{text} {rec.name}" if rec.name else text
    if to in ("inchi", "inchikey"):
        inchi, key, notes = ids.inchi(mol)
        if not inchi:
            raise ValueError(notes[0]["text"] if notes else "no InChI")
        return key if to == "inchikey" else inchi
    if to in ("sdf", "molfile"):
        block = labels.molblock(mol)
        if to == "sdf":
            fields = "".join(f">  <{k}>\n{v}\n\n" for k, v in rec.data.items())
            return block + fields + "$$$$"
        return block
    raise ValueError(f"cannot write {to} record by record")


def convert(source: str | Path | IO[str], to: str, out: IO[str] | None = None, fmt: str | None = None,
            limit: int | None = None) -> dict:
    if to not in TARGETS:
        raise ValueError(f"to must be one of {', '.join(TARGETS)}")
    start = time.perf_counter()
    read = written = 0
    failed: list[dict] = []
    for rec in iter_records(source, fmt):
        if limit is not None and read >= limit:
            break
        read += 1
        if rec.mol is None:
            failed.append({"index": rec.index, "record": rec.index + 1, "name": rec.name, "error": rec.error})
            continue
        try:
            line = write_record(rec, to)
        except Exception as exc:
            failed.append({"index": rec.index, "record": rec.index + 1, "name": rec.name, "error": str(exc) or exc.__class__.__name__})
            continue
        written += 1
        if out is not None:
            out.write(line + "\n")
    return {"records": read, "written": written, "failed": failed, "seconds": round(time.perf_counter() - start, 3), "to": to}
