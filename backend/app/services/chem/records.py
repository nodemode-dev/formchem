import gzip
import importlib
import io as stdio
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Iterator

from rdkit import Chem, RDLogger, rdBase
from rdkit.Chem import rdChemReactions

from app.services.chem import ids, io, perceive

STREAM_MODULE = ""
READ = ("sdf", "smiles", "cxsmiles", "inchi", "molfile", "rxn", "rsmiles", "rdf", "cml", "cdxml", "cdx", "fchem")
WRITE = ("smiles", "cxsmiles", "sdf", "molfile", "inchi", "inchikey", "cml", "rxn", "rsmiles", "fchem")
STREAMED = ("sdf", "smiles", "cxsmiles", "inchi")
REACTIONS = ("rxn", "rsmiles")
EXTENSIONS = {
    ".sdf": "sdf", ".sd": "sdf", ".smi": "smiles", ".smiles": "smiles", ".ism": "smiles", ".cxsmi": "cxsmiles", ".cxsmiles": "cxsmiles",
    ".inchi": "inchi", ".ich": "inchi", ".mol": "molfile", ".mdl": "molfile", ".rxn": "rxn", ".rsmi": "rsmiles", ".cml": "cml",
    ".cdxml": "cdxml", ".cdx": "cdx", ".fchem": "fchem", ".inchikey": "inchikey", ".key": "inchikey", ".rdf": "rdf", ".rd": "rdf",
}
NAMES = {
    "sdf": "SD file", "smiles": "SMILES", "cxsmiles": "CXSMILES", "inchi": "InChI", "inchikey": "InChIKey", "molfile": "MDL molfile",
    "rxn": "MDL reaction file", "rsmiles": "reaction SMILES", "cml": "Chemical Markup Language", "cdxml": "CDXML", "cdx": "ChemDraw binary",
    "fchem": "FormChem document", "rdf": "RD file",
}
ALIASES = {"smi": "smiles", "mol": "molfile", "mdl": "molfile", "sd": "sdf", "cxsmi": "cxsmiles", "key": "inchikey", "rsmi": "rsmiles"}


@dataclass
class Record:
    index: int
    mol: Chem.Mol | None
    name: str = ""
    data: dict = field(default_factory=dict)
    error: str | None = None
    reaction: rdChemReactions.ChemicalReaction | None = None


def format_of(path: str | Path, given: str | None = None) -> str | None:
    if given:
        g = given.lower().lstrip(".")
        return ALIASES.get(g, g)
    p = Path(str(path))
    suffixes = [s.lower() for s in p.suffixes]
    if suffixes and suffixes[-1] == ".gz":
        suffixes = suffixes[:-1]
    return EXTENSIONS.get(suffixes[-1]) if suffixes else None


def read_text(path: str | Path) -> str:
    p = Path(path)
    raw = gzip.open(p, "rb").read() if p.suffix.lower() == ".gz" else p.read_bytes()
    if raw[:2] in (b"\xff\xfe", b"\xfe\xff"):
        return raw.decode("utf-16")
    try:
        return raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        return raw.decode("cp1252", errors="replace")


def _lines(path: str | Path) -> Iterator[str]:
    p = Path(path)
    opener = gzip.open(p, "rt", encoding="utf-8", errors="replace") if p.suffix.lower() == ".gz" else open(p, encoding="utf-8-sig", errors="replace")
    with opener as fh:
        yield from fh


def chunks(path: str | Path, fmt: str, size: int) -> Iterator[tuple[int, str]]:
    start, count, buf = 0, 0, []
    if fmt == "sdf":
        for line in _lines(path):
            buf.append(line)
            if line.startswith("$$$$"):
                count += 1
                if count == size:
                    yield start, "".join(buf)
                    start, count, buf = start + count, 0, []
        if any(s.strip() for s in buf):
            if not buf[-1].endswith("\n"):
                buf[-1] += "\n"
            yield start, "".join(buf) + ("" if buf[-1].startswith("$$$$") else "$$$$\n")
        return
    for line in _lines(path):
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        buf.append(line)
        if len(buf) == size:
            yield start, "".join(buf)
            start, buf = start + len(buf), []
    if buf:
        yield start, "".join(buf)


def _first_line(text: str) -> str:
    return next((l.strip() for l in text.splitlines()), "")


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


def _problem(mol: Chem.Mol | None) -> str:
    if mol is None:
        return "not readable"
    try:
        found = Chem.DetectChemistryProblems(mol)
    except Exception as exc:
        return str(exc)
    return "; ".join(p.Message() for p in found) or "not readable"


def _sdf(text: str, start: int) -> Iterator[Record]:
    supplier = Chem.SDMolSupplier()
    supplier.SetData(text, sanitize=True, removeHs=True, strictParsing=False)
    for i in range(len(supplier)):
        mol = supplier[i]
        if mol is not None:
            name = mol.GetProp("_Name").strip() if mol.HasProp("_Name") else ""
            yield Record(start + i, mol, name, io._data(mol))
            continue
        block = supplier.GetItemText(i)
        why = explain(lambda: Chem.MolFromMolBlock(block, sanitize=True, strictParsing=False))
        yield Record(start + i, None, _first_line(block), {}, why or _problem(Chem.MolFromMolBlock(block, sanitize=False, strictParsing=False)))


def _smiles(text: str, start: int) -> Iterator[Record]:
    params = io._smiles_params(True)
    for n, line in enumerate(text.splitlines()):
        line = line.strip()
        if not line:
            continue
        mol = Chem.MolFromSmiles(line, params)
        if mol is not None:
            name = mol.GetProp("_Name").strip() if mol.HasProp("_Name") else ""
            yield Record(start + n, mol, name)
            continue
        parts = line.split(None, 1)
        why = explain(lambda: Chem.MolFromSmiles(line, params))
        yield Record(start + n, None, parts[1].strip() if len(parts) > 1 else "", {}, why or "not a valid SMILES")


def _inchi(text: str, start: int) -> Iterator[Record]:
    for n, line in enumerate(text.splitlines()):
        parts = line.strip().split(None, 1)
        if not parts:
            continue
        name = parts[1].strip() if len(parts) > 1 else ""
        mol = Chem.MolFromInchi(parts[0], sanitize=True, removeHs=True)
        yield Record(start + n, mol, name, {}, None if mol is not None else "not a readable InChI")


def stream_module():
    if not STREAM_MODULE:
        return None
    try:
        return importlib.import_module(STREAM_MODULE)
    except Exception:
        return None


def _offset(found: Iterator, start: int) -> Iterator:
    for rec in found:
        rec.index += start
        yield rec


def parse_chunk(fmt: str, text: str, start: int = 0) -> Iterator[Record]:
    fio = stream_module()
    if fio is not None:
        return _offset(fio.iter_records(stdio.StringIO(text), fmt), start)
    if fmt == "sdf":
        return _sdf(text, start)
    if fmt in ("smiles", "cxsmiles"):
        return _smiles(text, start)
    if fmt == "inchi":
        return _inchi(text, start)
    raise ValueError(f"{fmt} is not read record by record")


def _fragment_records(frags: list[dict], expansions: dict | None = None) -> Iterator[Record]:
    for n, frag in enumerate(frags):
        try:
            conv = perceive.prepare(frag, expansions)
            mol = ids.identifier_mol(conv.mol)
            yield Record(n, mol, str(frag.get("name") or ""), dict(frag.get("data") or {}))
        except Exception as exc:
            yield Record(n, None, str(frag.get("name") or ""), {}, f"{type(exc).__name__}: {exc}")


def _document_records(path: str | Path) -> Iterator[Record]:
    from app.services import package
    doc, _media = package.read(path)
    order: list[str] = []

    def walk(ids_: list) -> None:
        for oid in ids_:
            obj = (doc.get("objects") or {}).get(oid)
            if isinstance(obj, dict) and obj.get("kind") == "fragment" and obj.get("atoms"):
                order.append(oid)
            elif isinstance(obj, dict) and obj.get("kind") == "group":
                walk(obj.get("children") or [])

    for page in doc.get("pages") or []:
        walk(page.get("order") or [])
    yield from _fragment_records([doc["objects"][oid] for oid in order], doc.get("expansions"))


def _reaction_records(path: str | Path, fmt: str) -> Iterator[Record]:
    text = read_text(path)
    if fmt == "rxn":
        try:
            rxn = rdChemReactions.ReactionFromRxnBlock(text, sanitize=False, removeHs=False, strictParsing=False)
        except Exception as exc:
            yield Record(0, None, _first_line(text[4:]), {}, f"not a readable RXN file: {exc}")
            return
        yield Record(0, None, (text.splitlines()[1].strip() if len(text.splitlines()) > 1 else ""), {}, None, rxn)
        return
    for n, line in enumerate(l for l in text.splitlines() if l.strip()):
        parts = line.strip().split(None, 1)
        try:
            rxn = rdChemReactions.ReactionFromSmarts(parts[0], useSmiles=True)
            yield Record(n, None, parts[1] if len(parts) > 1 else "", {}, None, rxn)
        except Exception as exc:
            yield Record(n, None, parts[1] if len(parts) > 1 else "", {}, f"not a valid reaction SMILES: {exc}")


def _own_records(path: str | Path, fmt: str | None = None) -> Iterator[Record]:
    kind = format_of(path, fmt)
    if kind in STREAMED:
        for start, text in chunks(path, kind, 1000):
            yield from parse_chunk(kind, text, start)
        return
    if kind == "molfile":
        text = read_text(path)
        mol = Chem.MolFromMolBlock(text, sanitize=True, removeHs=True, strictParsing=False)
        if mol is None:
            why = explain(lambda: Chem.MolFromMolBlock(text, sanitize=True, strictParsing=False))
            yield Record(0, None, _first_line(text), {}, why or _problem(Chem.MolFromMolBlock(text, sanitize=False, strictParsing=False)))
        else:
            yield Record(0, mol, mol.GetProp("_Name").strip() if mol.HasProp("_Name") else "")
        return
    if kind in REACTIONS:
        yield from _reaction_records(path, kind)
        return
    if kind == "fchem":
        yield from _document_records(path)
        return
    if kind == "rdf":
        fio = stream_module()
        if fio is None:
            raise ValueError("reading RD files needs the 0.7.0 record reader (records.STREAM_MODULE)")
        yield from fio.iter_records(Path(path), "rdf")
        return
    if kind in ("cml", "cdxml", "cdx"):
        res = io.read_file(path)
        yield from _fragment_records(res.fragments)
        return
    raise ValueError(f"FormChem cannot read {Path(str(path)).name}: unknown format")


iter_records = _own_records


def mol_text(mol: Chem.Mol, fmt: str, name: str = "", data: dict | None = None, v3000: bool = False) -> str:
    if fmt == "smiles":
        text = ids.smiles(mol)
        if not text:
            raise ValueError("no SMILES could be written")
        return f"{text} {name}\n" if name else text + "\n"
    if fmt == "cxsmiles":
        text = ids.cxsmiles(mol)
        if not text:
            raise ValueError("no CXSMILES could be written")
        return f"{text} {name}\n" if name else text + "\n"
    if fmt in ("inchi", "inchikey"):
        text, key, notes = ids.inchi(mol)
        value = text if fmt == "inchi" else key
        if not value:
            raise ValueError(notes[0]["text"] if notes else "no InChI could be written")
        return f"{value} {name}\n" if name else value + "\n"
    if fmt in ("sdf", "molfile"):
        out = Chem.Mol(mol)
        out.SetProp("_Name", name)
        block = Chem.MolToMolBlock(out, forceV3000=v3000 or out.GetNumAtoms() > 999 or out.GetNumBonds() > 999)
        if fmt == "molfile":
            return block
        lines = [block]
        for k, v in (data or {}).items():
            lines.append(f">  <{k}>\n{v}\n\n")
        return "".join(lines) + "$$$$\n"
    if fmt == "cml":
        out = Chem.Mol(mol)
        out.SetProp("_Name", name)
        return Chem.MolToCMLBlock(out)
    raise ValueError(f"{fmt} cannot be written record by record")


def reaction_text(rxn: rdChemReactions.ChemicalReaction, fmt: str, name: str = "") -> str:
    if fmt == "rsmiles":
        text = rdChemReactions.ReactionToSmiles(rxn)
        return f"{text} {name}\n" if name else text + "\n"
    if fmt == "rxn":
        block = rdChemReactions.ReactionToRxnBlock(rxn)
        lines = block.splitlines(True)
        if name and len(lines) > 1:
            lines[1] = name + "\n"
        return "".join(lines)
    raise ValueError(f"a reaction cannot be written as {NAMES.get(fmt, fmt)}; use rxn or rsmiles")


def document(records: list[Record], title: str) -> dict:
    from app import __version__
    from app.services import importers, model
    from app.services.chem import convert
    doc = model.empty_document(title or "Untitled", None, f"formchem {__version__}")
    page = doc["pages"][0]
    bond_length = float(model.resolve_style(doc).get("bond_length", 14.4))
    used = {doc["id"], page["id"]}
    frags = []
    for rec in records:
        frag = convert.from_mol(rec.mol, bond_length, (0.0, 0.0), name=rec.name or None, used=used)
        if rec.data:
            frag["data"] = {k: v if isinstance(v, (int, float, str, bool)) else str(v) for k, v in rec.data.items()}
        frags.append(frag)
    importers.place(frags, page, bond_length)
    for f in frags:
        doc["objects"][f["id"]] = f
        page["order"].append(f["id"])
    return doc


def write_document(path: str | Path, records: list[Record], title: str) -> None:
    from app.services import package
    package.write(path, document(records, title))

