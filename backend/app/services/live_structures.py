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


def png_bytes(raw: object) -> bytes | None:
    if raw is None or raw == "":
        return None
    try:
        data = base64.b64decode(str(raw), validate=True)
    except (ValueError, TypeError):
        raise LibraryError("png must be base64 PNG bytes.", 422) from None
    if not data.startswith(embedded_source.PNG_SIGNATURE):
        raise LibraryError("png must be base64 PNG bytes.", 422)
    return data


def _number(value: object) -> float | None:
    return round(float(value), 1) if isinstance(value, (int, float)) and not isinstance(value, bool) and value > 0 else None


def store_files(item_id: str, doc: dict, chem: dict, svg: str | None, png: bytes | None, width: object = None, height: object = None) -> dict:
    if isinstance(svg, str) and svg.strip():
        svg = source_svg(svg, doc)
        png = source_png(png, doc) if png else None
    else:
        svg, png = engine_pictures(doc, chem)
        width = height = None
    w, h = svg_size(svg)
    out = {"svg": f"{ITEMS}/{item_id}.svg", "width": _number(width) or w, "height": _number(height) or h}
    if chem.get("molfile"):
        out["mol"] = f"{ITEMS}/{item_id}.{'rxn' if chem['kind'] == 'reaction' else 'mol'}"
        write_file(out["mol"], chem["molfile"].encode("utf-8"))
    if png:
        out["png"] = f"{ITEMS}/{item_id}.png"
        write_file(out["png"], png)
    write_file(out["svg"], svg.encode("utf-8"))
    return out


def _title(doc: dict, chem: dict) -> str:
    objects = doc.get("objects") or {}
    for oid in ((doc.get("pages") or [{}])[0].get("order") or []):
        name = (objects.get(oid) or {}).get("name")
        if isinstance(name, str) and name.strip():
            return name.strip()
    embedded = (doc.get("meta") or {}).get("embedded") if isinstance(doc.get("meta"), dict) else None
    title = "" if isinstance(embedded, dict) and embedded.get("scope") == "selection" else str(doc.get("title") or "").strip()
    return title if title and title != "Untitled" else chem.get("formula") or chem.get("smiles") or "Structure"


def chem_fields(chem: dict) -> dict:
    return {k: chem[k] for k in ("kind", "smiles", "inchikey", "formula", "mw", "method")}


def add(source: object, name: str | None = None, kinds: object = ("favourite",), svg: str | None = None, png: object = None,
        width: object = None, height: object = None, tags: object = None) -> dict:
    doc = source_document(source)
    wanted = clean_kinds(list(kinds) if isinstance(kinds, (list, tuple)) else kinds)
    if not wanted:
        raise LibraryError("Give at least one kind for the item.", 422)
    picture = png_bytes(png)
    chem = describe(doc)
    now = model.now_iso()
    with _LOCK:
        index = read_index()
        same = None
        if "live" not in wanted and chem["smiles"]:
            same = next((it for it in index["items"] if present(it) and "live" not in kinds_of(it) and it.get("kind") == chem["kind"]
                         and it.get("smiles") == chem["smiles"]), None)
        if same is not None:
            same["kinds"] = [k for k in KINDS if k in kinds_of(same) or k in wanted]
            same["used"] = now
            if isinstance(name, str) and name.strip():
                same["name"] = name.strip()
            item = same
        else:
            item_id = new_id(index)
            item = {"id": item_id, "name": name.strip() if isinstance(name, str) and name.strip() else _title(doc, chem), "kinds": wanted,
                    **chem_fields(chem), "rev": 1, **store_files(item_id, doc, chem, svg, picture, width, height),
                    "created": now, "modified": now, "used": now,
                    "tags": [str(t) for t in tags if isinstance(t, str)] if isinstance(tags, list) else []}
            index["items"].insert(0, item)
        gone = prune(index)
        write_index(index)
    for old in gone:
        drop_files(old)
    return copy.deepcopy(item)


def update(item_id: str, name: object = None, kinds: object = None, tags: object = None, used: bool = False) -> dict:
    with _LOCK:
        index = read_index()
        item = find(index, item_id)
        if item is None:
            raise LibraryError(f"The structure library has no item {item_id}.", 404)
        if name is not None:
            if not isinstance(name, str) or not name.strip():
                raise LibraryError("name must be some text.", 422)
            item["name"] = name.strip()[:200]
        if kinds is not None:
            item["kinds"] = clean_kinds(kinds)
        if tags is not None:
            if not isinstance(tags, list):
                raise LibraryError("tags must be a list of text.", 422)
            item["tags"] = [str(t).strip() for t in tags if isinstance(t, str) and t.strip()]
        if used:
            item["kinds"] = [k for k in KINDS if k in kinds_of(item) or k == "recent"]
            item["used"] = model.now_iso()
        gone = prune(index)
        write_index(index)
    for old in gone:
        drop_files(old)
    if any(old.get("id") == item_id for old in gone):
        return {"deleted": item_id, "id": item_id, "kinds": []}
    return copy.deepcopy(item)


def delete(item_id: str) -> dict:
    with _LOCK:
        index = read_index()
        item = find(index, item_id)
        if item is None:
            raise LibraryError(f"The structure library has no item {item_id}.", 404)
        index["items"] = [it for it in index["items"] if it is not item]
        write_index(index)
    drop_files(item)
    return {"deleted": item_id}


def live_object(item_id: str) -> dict:
    item = get_item(item_id)
    mol = item.get("mol")
    try:
        molfile = item_path(mol).read_text(encoding="utf-8") if isinstance(mol, str) else ""
    except OSError:
        molfile = ""
    return {"format": OBJECT_FORMAT, "format_version": FORMAT_VERSION, "id": item["id"], "rev": item.get("rev", 1), "app": "formchem",
            "name": item.get("name", ""), "kind": item.get("kind", "structure"), "smiles": item.get("smiles", ""), "inchikey": item.get("inchikey", ""),
            "svg": item_path(item["svg"]).read_text(encoding="utf-8"), "molfile": molfile, "width": item.get("width"), "height": item.get("height")}


def _rev(value: object) -> int:
    return value if isinstance(value, int) and not isinstance(value, bool) and value >= 1 else 1


def object_source(obj: object) -> tuple[dict, dict]:
    if not isinstance(obj, dict) or obj.get("format") != OBJECT_FORMAT:
        raise LibraryError(f"object must be a live structure object (format {OBJECT_FORMAT}).", 422)
    if not isinstance(obj.get("id"), str) or not ID_PATTERN.fullmatch(obj["id"]):
        raise LibraryError("The object's id is not a library id (s and 10 letters or digits).", 422)
    svg = obj.get("svg")
    found = embedded_source.from_svg(svg.encode("utf-8")) if isinstance(svg, str) else None
    if found is None:
        raise LibraryError("The object's picture has no FormChem drawing inside.", 422)
    return obj, source_document(found)


def adopt(obj: object) -> dict:
    obj, doc = object_source(obj)
    rev = _rev(obj.get("rev"))
    with _LOCK:
        index = read_index()
        have = find(index, obj["id"])
        if have is not None and present(have) and _rev(have.get("rev")) >= rev:
            return copy.deepcopy(have)
    chem = describe(doc)
    try:
        _, png = engine_pictures(doc, chem)
    except LibraryError:
        png = None
    now = model.now_iso()
    with _LOCK:
        index = read_index()
        have = find(index, obj["id"])
        paths = store_files(obj["id"], doc, chem, obj["svg"], png, obj.get("width"), obj.get("height"))
        if have is None:
            have = {"id": obj["id"], "created": now, "tags": []}
            index["items"].insert(0, have)
        have.update(name=str(obj.get("name") or have.get("name") or _title(doc, chem)), **chem_fields(chem), **paths, rev=rev, modified=now, used=now)
        have["kinds"] = [k for k in KINDS if k in kinds_of(have) or k == "live"]
        gone = prune(index)
        write_index(index)
    for old in gone:
        drop_files(old)
    return copy.deepcopy(have)


def rewrite(item_id: str, doc: dict, svg: str | None, png: bytes | None, width: object, height: object) -> dict:
    chem = describe(doc)
    now = model.now_iso()
    with _LOCK:
        index = read_index()
        item = find(index, item_id)
        if item is None:
            item = {"id": item_id, "name": _title(doc, chem), "kinds": ["live"], "rev": 0, "created": now, "tags": []}
            index["items"].insert(0, item)
        before = {k: item.get(k) for k in ("svg", "png", "mol")}
        paths = store_files(item_id, doc, chem, svg, png, width, height)
        if "png" not in paths:
            item.pop("png", None)
        item.update(**chem_fields(chem), **paths, rev=_rev(item.get("rev")) + 1 if item.get("rev") else 1, modified=now)
        item["kinds"] = [k for k in KINDS if k in kinds_of(item) or k == "live"]
        write_index(index)
    for key, rel in before.items():
        if isinstance(rel, str) and rel != item.get(key) and rel.startswith(f"{ITEMS}/"):
            files.remove_quietly(item_path(rel))
    return copy.deepcopy(item)


LINKS: dict[str, dict] = {}
_SIBLING = re.compile(r"[^\w .-]+")


def sibling_name(raw: object) -> str:
    return _SIBLING.sub("", raw).strip()[:40] if isinstance(raw, str) else ""


def links() -> list[dict]:
    from app.services.store import STORE
    for doc_id in [d for d in LINKS if d not in STORE.sessions]:
        LINKS.pop(doc_id, None)
    return [{"doc": d, **link} for d, link in LINKS.items()]


def _drawing(src: dict, title: str) -> dict:
    from app import __version__
    doc = copy.deepcopy(src)
    doc["id"] = model.new_id("d")
    doc["title"] = title or "Live structure"
    now = model.now_iso()
    doc["created"] = now
    doc["modified"] = now
    doc["meta"] = {**(doc.get("meta") if isinstance(doc.get("meta"), dict) else {}), "app": f"formchem {__version__}"}
    doc["meta"].pop("embedded", None)
    errors = model.validate(doc)
    if errors:
        raise LibraryError(f"The drawing inside the live structure is not valid: {errors[0]}", 422)
    return doc


async def open_live(item_id: str | None = None, obj: object = None, sibling: object = None) -> dict:
    import asyncio
    from app.services.hub import HUB
    from app.services.store import STORE
    if obj is not None:
        item = await asyncio.to_thread(adopt, obj)
        sibling = sibling or (obj.get("from") if isinstance(obj, dict) else None)
    elif isinstance(item_id, str) and item_id:
        item = get_item(item_id)
    else:
        raise LibraryError("Send the id of a library item or a live structure object.", 422)
    for link in links():
        if link["id"] == item["id"]:
            await HUB.broadcast_all({"t": "live-open", **link})
            return link
    src = embedded_source.from_svg(await asyncio.to_thread(item_path(item["svg"]).read_bytes))
    if src is None:
        raise LibraryError(f"The picture of {item.get('name') or item['id']} has no FormChem drawing inside.", 422)
    s = STORE.add(_drawing(src, str(item.get("name") or "")), dirty=False)
    LINKS[s.id] = {"id": item["id"], "rev": _rev(item.get("rev")), "from": sibling_name(sibling), "name": str(item.get("name") or "")}
    await HUB.broadcast_all({"t": "opened", "doc": s.id, "info": STORE.info(s)})
    STORE.schedule_derive(s)
    await HUB.broadcast_all({"t": "live-open", "doc": s.id, **LINKS[s.id]})
    return {"doc": s.id, **LINKS[s.id]}


async def save_live(doc_id: str, svg: object = None, png: object = None, width: object = None, height: object = None) -> dict:
    import asyncio
    from app.services import history
    from app.services.hub import HUB
    from app.services.store import STORE
    link = LINKS.get(doc_id)
    if link is None:
        raise LibraryError("This drawing is not a live structure; save it as a file instead.", 409)
    try:
        s = STORE.get(doc_id)
    except KeyError:
        LINKS.pop(doc_id, None)
        raise LibraryError(f"The drawing {doc_id} is not open.", 404) from None
    with s.lock:
        rev = s.rev
        snap = copy.deepcopy(s.doc)
    doc = source_document(snap)
    item = await asyncio.to_thread(rewrite, link["id"], doc, svg if isinstance(svg, str) else None, png_bytes(png), width, height)
    link["rev"] = item["rev"]
    with s.lock:
        s.saved_rev = rev
        s.dirty = s.rev != rev
        dirty = s.dirty
    await asyncio.to_thread(history.mark_saved, s, rev)
    await HUB.broadcast_all({"t": "saved", "doc": doc_id, "rev": rev, "path": None, "modified": item["modified"], "dirty": dirty})
    await HUB.broadcast_all({"t": "live-structure", "id": item["id"], "rev": item["rev"]})
    return item


def open_request(id_or_file: str, sibling: str | None = None) -> dict:
    arg = str(id_or_file or "").strip()
    body: dict = {"from": sibling} if sibling else {}
    if ID_PATTERN.fullmatch(arg):
        return {**body, "id": arg}
    p = Path(arg).expanduser()
    if p.suffix.lower() == ".svg" and p.stem and ID_PATTERN.fullmatch(p.stem) and p.parent.name == ITEMS:
        return {**body, "id": p.stem}
    try:
        obj = json.loads(p.read_text(encoding="utf-8"))
    except OSError as exc:
        raise LibraryError(f"Could not read {p}: {exc.strerror or exc}.") from None
    except ValueError:
        raise LibraryError(f"{p.name} is not a live structure object (JSON).") from None
    return {**body, "object": obj}


def edit_live(id_or_file: str, sibling: str | None = None) -> int:
    import urllib.error
    import urllib.request
    from app.core import agent_token
    try:
        body = open_request(id_or_file, sibling)
    except LibraryError as exc:
        print(str(exc))
        return 2
    try:
        port = int(json.loads(config.discovery_path().read_text(encoding="utf-8"))["port"])
    except (OSError, ValueError, KeyError, TypeError):
        print("FormChem is not running. Start it with ./formchem, then run edit-live again.")
        return 1
    req = urllib.request.Request(f"http://127.0.0.1:{port}/api/structures/open", data=json.dumps(body).encode("utf-8"), method="POST",
                                 headers={"content-type": "application/json", "authorization": f"Bearer {agent_token.read()}"})
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            found = json.loads(res.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        try:
            detail = json.loads(exc.read().decode("utf-8")).get("detail")
        except (ValueError, AttributeError):
            detail = None
        print(f"FormChem refused: {detail or exc.reason}")
        return 1
    except (urllib.error.URLError, OSError) as exc:
        print(f"Could not reach FormChem on port {port}: {exc}")
        return 1
    print(f"Opened {found.get('name') or found.get('id')} for editing in FormChem (live structure {found.get('id')}, rev {found.get('rev')}).")
    return 0


def prune(index: dict) -> list[dict]:
    recent = sorted((it for it in index["items"] if "recent" in kinds_of(it)), key=_used, reverse=True)
    for old in recent[RECENT_CAP:]:
        old["kinds"] = [k for k in kinds_of(old) if k != "recent"]
    gone = [it for it in index["items"] if not kinds_of(it)]
    index["items"] = [it for it in index["items"] if kinds_of(it)]
    return gone
