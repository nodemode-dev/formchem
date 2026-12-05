import base64
import copy
import json
import re
import secrets
import string
import struct
import threading
import zlib
from pathlib import Path

from app.core import config, files
from app.services import embedded_source, model

LIBRARY = "Library"
ITEMS = "items"
INDEX = "library.json"
FORMAT = "formai-structure-library"
OBJECT_FORMAT = "formai-structure"
FORMAT_VERSION = 1
KINDS = ("favourite", "recent", "template", "live")
RECENT_CAP = 50
PNG_WIDTH = 512
ID_PATTERN = re.compile(r"s[a-z0-9]{10}")
_ALPHABET = string.ascii_lowercase + string.digits
_LOCK = threading.RLock()


class LibraryError(ValueError):
    def __init__(self, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.status = status


def folder() -> Path:
    return config.data_dir() / LIBRARY


def index_path() -> Path:
    return folder() / INDEX


def item_path(rel: str) -> Path:
    return folder() / rel


def _empty() -> dict:
    return {"format": FORMAT, "format_version": FORMAT_VERSION, "updated": model.now_iso(), "items": []}


def _valid_item(raw: object) -> bool:
    return isinstance(raw, dict) and isinstance(raw.get("id"), str) and bool(ID_PATTERN.fullmatch(raw["id"]))


def read_index() -> dict:
    try:
        found = json.loads(index_path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return _empty()
    if not isinstance(found, dict) or found.get("format") != FORMAT:
        return _empty()
    found["items"] = [it for it in found.get("items") or [] if _valid_item(it)] if isinstance(found.get("items"), list) else []
    return found


def write_file(rel: str, data: bytes) -> None:
    files.write_atomic(item_path(rel), data)


def write_index(index: dict) -> None:
    index["format"] = FORMAT
    index.setdefault("format_version", FORMAT_VERSION)
    index["updated"] = model.now_iso()
    write_file(INDEX, (json.dumps(index, indent=2, ensure_ascii=False) + "\n").encode("utf-8"))


def kinds_of(item: dict) -> list[str]:
    raw = item.get("kinds")
    return [k for k in raw if k in KINDS] if isinstance(raw, list) else []


def clean_kinds(raw: object) -> list[str]:
    if not isinstance(raw, list) or not all(isinstance(k, str) for k in raw):
        raise LibraryError(f"kinds must be a list of {', '.join(KINDS)}.", 422)
    unknown = [k for k in raw if k not in KINDS]
    if unknown:
        raise LibraryError(f"{unknown[0]} is not a library kind; use {', '.join(KINDS)}.", 422)
    return [k for k in KINDS if k in raw]


def present(item: dict) -> bool:
    rel = item.get("svg")
    return isinstance(rel, str) and item_path(rel).is_file()


def listing(kind: str | None = None) -> dict:
    if kind is not None and kind not in KINDS:
        raise LibraryError(f"{kind} is not a library kind; use {', '.join(KINDS)}.", 422)
    with _LOCK:
        index = read_index()
    out = copy.deepcopy(index)
    out["items"] = [it for it in index["items"] if present(it) and (kind is None or kind in kinds_of(it))]
    return out


def find(index: dict, item_id: str) -> dict | None:
    return next((it for it in index["items"] if it.get("id") == item_id), None)


def get_item(item_id: str) -> dict:
    with _LOCK:
        found = find(read_index(), item_id)
    if found is None or not present(found):
        raise LibraryError(f"The structure library has no item {item_id}.", 404)
    return found


def new_id(index: dict) -> str:
    taken = {it["id"] for it in index["items"]}
    while True:
        candidate = "s" + "".join(secrets.choice(_ALPHABET) for _ in range(10))
        if candidate not in taken and not any((folder() / ITEMS).glob(f"{candidate}.*")):
            return candidate


def drop_files(item: dict) -> None:
    for key in ("svg", "png", "mol"):
        rel = item.get(key)
        if isinstance(rel, str) and rel.startswith(f"{ITEMS}/"):
            files.remove_quietly(item_path(rel))


def _used(item: dict) -> str:
    stamp = item.get("used") or item.get("modified") or item.get("created")
    return stamp if isinstance(stamp, str) else ""


def source_document(raw: object) -> dict:
    if isinstance(raw, str):
        raw = embedded_source.read_text(raw.encode("utf-8"))
    if not isinstance(raw, dict) or raw.get("format") != "formchem":
        raise LibraryError("source must be a FormChem document (document.json).", 422)
    doc = copy.deepcopy(raw)
    doc.pop("derived", None)
    doc.pop("media", None)
    doc["objects"] = {k: o for k, o in (doc.get("objects") or {}).items() if not (isinstance(o, dict) and o.get("kind") == "image")}
    for page in doc.get("pages") or []:
        if isinstance(page, dict) and isinstance(page.get("order"), list):
            page["order"] = [i for i in page["order"] if i in doc["objects"]]
    errors = model.validate(doc)
    if errors:
        raise LibraryError(f"The drawing is not valid: {errors[0]}", 422)
    return doc


def _steps(doc: dict) -> list[dict]:
    page = (doc.get("pages") or [{}])[0]
    return [s for r in page.get("reactions") or [] if isinstance(r, dict) for s in r.get("steps") or [] if isinstance(s, dict)]


def _text_of(doc: dict, fmt: str) -> str:
    from app.services.chem import writers
    try:
        return writers.export_document(doc, fmt).text or ""
    except writers.ExportError:
        return ""


def describe(doc: dict) -> dict:
    from rdkit import Chem, rdBase
    from app.services.chem import ids, mass, perceive
    method = f"FormChem perceive and mass.average_mass with RDKit {rdBase.rdkitVersion}"
    if _steps(doc):
        rxn = _text_of(doc, "rxn")
        if rxn:
            return {"kind": "reaction", "smiles": _text_of(doc, "rsmiles").strip(), "inchikey": "", "formula": "", "mw": None, "molfile": rxn, "method": method}
    page = (doc.get("pages") or [{}])[0]
    objects = doc.get("objects") or {}
    expansions = doc.get("expansions") or {}
    mol = None
    stack = list(page.get("order") or [])
    while stack:
        obj = objects.get(stack.pop(0)) or {}
        if obj.get("kind") == "group":
            stack.extend(obj.get("children") or [])
        elif obj.get("kind") == "fragment" and obj.get("atoms"):
            try:
                part = perceive.prepare(obj, expansions).mol
            except Exception:
                continue
            mol = Chem.Mol(part) if mol is None else Chem.CombineMols(mol, part)
    if mol is None:
        raise LibraryError("There is no structure to keep in the library: draw or select a structure first.", 422)
    clean = ids.identifier_mol(mol)
    _, key, _ = ids.inchi(clean)
    weight = mass.average_mass(clean)
    return {"kind": "structure", "smiles": ids.smiles(clean), "inchikey": key, "formula": ids.formula(clean),
            "mw": round(weight, 3) if weight else None, "molfile": _text_of(doc, "molfile"), "method": method}


def source_svg(svg: str, doc: dict) -> str:
    if embedded_source.from_svg(svg.encode("utf-8")) is not None:
        return svg
    payload = base64.b64encode(json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode("utf-8")).decode("ascii")
    block = (f'<metadata id="formchem-source"><fc:source xmlns:fc="{embedded_source.SVG_NS}" type="{embedded_source.MIME}" '
             f'encoding="base64">{payload}</fc:source></metadata>')
    head = re.search(r"<svg\b[^>]*>", svg)
    if head is None:
        raise LibraryError("The picture is not an SVG.", 422)
    return svg[:head.end()] + block + svg[head.end():]


def source_png(png: bytes, doc: dict) -> bytes:
    if not png.startswith(embedded_source.PNG_SIGNATURE) or embedded_source.from_png(png) is not None:
        return png
    text = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    body = b"iTXt" + embedded_source.PNG_KEYWORD + b"\0\0\0\0\0" + text
    chunk = struct.pack(">I", len(body) - 4) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)
    end = png.rfind(b"IEND") - 4
    return png[:end] + chunk + png[end:]


def svg_size(svg: str) -> tuple[float, float]:
    head = re.search(r"<svg\b[^>]*>", svg)
    found = {}
    for key in ("width", "height"):
        m = re.search(rf'\b{key}=["\']([\d.]+)(pt|px)?["\']', head.group(0)) if head else None
        if m:
            found[key] = float(m.group(1)) * (0.75 if m.group(2) != "pt" else 1.0)
    return round(found.get("width", 0.0), 1), round(found.get("height", 0.0), 1)


def engine_pictures(doc: dict, chem: dict) -> tuple[str, bytes | None]:
    from rdkit import Chem
    from rdkit.Chem import rdChemReactions
    from app.services.chem import depict
    if chem["kind"] == "reaction":
        item = rdChemReactions.ReactionFromRxnBlock(chem["molfile"])
    else:
        item = Chem.MolFromMolBlock(chem["molfile"], sanitize=False) if chem["molfile"] else Chem.MolFromSmiles(chem["smiles"])
        if item is not None:
            item.UpdatePropertyCache(strict=False)
    if item is None:
        raise LibraryError("The engine could not draw this structure; save it from the FormChem window instead.", 422)
    svg = source_svg(depict.svg(item, transparent=True), doc)
    w, h = svg_size(svg)
    png = None
    try:
        png = source_png(depict.png(item, (PNG_WIDTH, max(16, round(PNG_WIDTH * h / w))) if w and h else (-1, -1), transparent=True), doc)
    except Exception:
        png = None
    return svg, png


def prune(index: dict) -> list[dict]:
    recent = sorted((it for it in index["items"] if "recent" in kinds_of(it)), key=_used, reverse=True)
    for old in recent[RECENT_CAP:]:
        old["kinds"] = [k for k in kinds_of(old) if k != "recent"]
    gone = [it for it in index["items"] if not kinds_of(it)]
    index["items"] = [it for it in index["items"] if kinds_of(it)]
    return gone
