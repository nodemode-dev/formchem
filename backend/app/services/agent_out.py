import asyncio
import base64
import copy
import re
import struct

from app.services import bridge, model
from app.services.chem import DEFAULT_BOND_LENGTH, geometry
from app.services.store import STORE

GAP_BONDS = 2.0
FIRST_BONDS = 2.0
MAX_DEPTH = 32
SCOPES = ("object", "selection", "page")
FORMATS = ("png", "svg")
MIME = {"png": "image/png", "svg": "image/svg+xml"}
WINDOW_WAIT = 25.0
ENGINE_DPI = 144
RESULT_SIZE = {"width": 640, "height": 480, "dpi": 144}
FULL_FIELDS = ("smiles", "cxsmiles", "inchi", "inchikey", "formula", "mw", "exact_mass", "mz", "elemental_analysis")


class RenderError(Exception):
    pass


def page_of(doc: dict, ids: list[str] | None = None, page_id: str | None = None) -> dict | None:
    pages = [p for p in doc.get("pages") or [] if isinstance(p, dict)]
    if page_id:
        return next((p for p in pages if p.get("id") == page_id), None)
    wanted = set(ids or [])
    if wanted:
        for p in pages:
            if wanted & set(_flat(doc, p.get("order") or [])) or wanted & set(p.get("order") or []):
                return p
    return pages[0] if pages else None


def _flat(doc: dict, ids: list, depth: int = 0) -> list[str]:
    out: list[str] = []
    objects = doc.get("objects") or {}
    for oid in ids:
        obj = objects.get(oid) if isinstance(oid, str) else None
        if not isinstance(obj, dict):
            continue
        out.append(oid)
        if obj.get("kind") == "group" and depth < MAX_DEPTH:
            out.extend(_flat(doc, obj.get("children") or [], depth + 1))
    return out


def fragments_in(doc: dict, ids: list[str]) -> list[str]:
    objects = doc.get("objects") or {}
    seen: list[str] = []
    for oid in _flat(doc, ids):
        if objects[oid].get("kind") == "fragment" and oid not in seen:
            seen.append(oid)
    return seen


def _row(doc: dict, oid: str, derived: dict | None) -> dict:
    obj = (doc.get("objects") or {}).get(oid)
    if not isinstance(obj, dict):
        return {"id": oid, "kind": None, "gone": True}
    kind = obj.get("kind")
    if kind == "group":
        return {"id": oid, "kind": "group", "fragments": fragments_in(doc, [oid])}
    if kind != "fragment":
        return {"id": oid, "kind": kind}
    found = ((derived or {}).get("fragments") or {}).get(oid) or {}
    atoms = obj.get("atoms") or {}
    out = {"id": oid, "kind": "fragment", "atoms": len(atoms), "bonds": len(obj.get("bonds") or {}),
           "smiles": found.get("smiles"), "cxsmiles": found.get("cxsmiles"), "inchikey": found.get("inchikey"),
           "formula": found.get("formula"), "mw": found.get("mw"), "warnings": list(found.get("warnings") or [])}
    if obj.get("name"):
        out["name"] = obj["name"]
    errors = found.get("valence_errors") or []
    if errors:
        out["valence_errors"] = errors
    if not found:
        out["warnings"].append({"code": "not_derived", "text": "The chemistry engine has not worked this fragment out yet."})
    return out


def structure_of(doc_id: str, ids: list[str]) -> list[dict]:
    s = STORE.get(doc_id)
    derived = STORE.derive_now(doc_id)
    with s.lock:
        doc = copy.deepcopy(s.doc)
    rows = []
    for oid in ids:
        row = _row(doc, oid, derived)
        rows.append(row)
        if row.get("kind") == "group":
            rows.extend(_row(doc, f, derived) for f in row["fragments"] if f not in ids)
    return rows


def full_structures(doc_id: str, fragment_ids: list[str]) -> list[dict]:
    from app.services.chem import writers
    s = STORE.get(doc_id)
    derived = STORE.derive_now(doc_id)
    with s.lock:
        doc = copy.deepcopy(s.doc)
    found = (derived or {}).get("fragments") or {}
    out = []
    for fid in fragment_ids:
        obj = (doc.get("objects") or {}).get(fid) or {}
        d = found.get(fid) or {}
        row = {"id": fid, "name": obj.get("name"), "atoms": len(obj.get("atoms") or {}), "bonds": len(obj.get("bonds") or {}),
               **{k: d.get(k) for k in FULL_FIELDS}, "warnings": list(d.get("warnings") or [])}
        try:
            mol = writers.export_document(doc, "molfile", "selection", None, [fid])
            row["molfile"], row["molfile_version"] = mol.text, "V3000" if mol.format == "molfile3000" else "V2000"
            row["warnings"].extend({"code": r.get("code"), "text": r.get("text")} for r in mol.report if r.get("severity") != "info")
        except writers.ExportError as exc:
            row["molfile"], row["molfile_version"] = None, None
            row["warnings"].append({"code": "molfile", "text": f"No molfile: {exc}"})
        out.append(row)
    return out


def row_line(r: dict) -> str:
    if r.get("gone"):
        return f"- {r['id']}: no longer in the drawing"
    if r.get("kind") != "fragment":
        return f"- {r['id']}: {r.get('kind')}" + (f" holding {', '.join(r['fragments'])}" if r.get("fragments") else "")
    parts = [r.get("formula") or "no formula", r.get("smiles") or "no SMILES", r.get("inchikey") or "no InChIKey", f"{r['atoms']} atom{'' if r['atoms'] == 1 else 's'}"]
    line = f"- {r['id']}" + (f" \"{r['name']}\"" if r.get("name") else "") + ": " + " · ".join(parts)
    notes = [w.get("text", "") for w in r.get("warnings") or [] if isinstance(w, dict) and w.get("text")]
    if notes:
        line += " · " + "; ".join(notes[:4]) + (f" (+{len(notes) - 4} more)" if len(notes) > 4 else "")
    return line


def _fragment_mol(frag: dict, expansions: dict | None):
    from app.services.chem import convert, perceive
    try:
        return perceive.prepare(frag, expansions).mol
    except Exception:
        return convert.to_mol(frag, expansions).mol


def engine_picture(doc: dict, ids: list[str], fmt: str, size: dict | None = None) -> dict:
    from rdkit import Chem
    from app.services.chem import depict
    size = size or {}
    objects = doc.get("objects") or {}
    frags = [f for f in fragments_in(doc, ids) if objects[f].get("atoms")]
    if not frags:
        raise RenderError("There is no structure to draw there; the engine draws structures only. Open the FormChem window to draw arrows and text, or pick fragment ids.")
    expansions = doc.get("expansions") or {}
    mol = None
    for fid in frags:
        part = _fragment_mol(objects[fid], expansions)
        mol = Chem.Mol(part) if mol is None else Chem.CombineMols(mol, part)
    w, h = size.get("width"), size.get("height")
    dpi = int(size.get("dpi") or depict.PNG_DPI)
    mime = MIME[fmt]

    def draw(box: tuple[int, int]) -> bytes:
        return depict.svg(mol, box).encode("utf-8") if fmt == "svg" else depict.png(mol, box, dpi=dpi)

    if (w or h) and not size.get("dpi"):
        data = draw((int(w or h), int(h or w)))
    else:
        data = draw((-1, -1))
        dims = _dimensions(data, mime)
        k = min(w / dims["width"] if w and dims["width"] else 1.0, h / dims["height"] if h and dims["height"] else 1.0)
        if k < 1:
            data = draw((max(16, int(dims["width"] * k)), max(16, int(dims["height"] * k))))
    left = [i for i in _flat(doc, ids) if objects[i].get("kind") not in ("fragment", "group")]
    warnings = [f"The engine draws structures only; {len(left)} other object{'' if len(left) == 1 else 's'} (arrows, plus signs, text) "
                "were left out. With the FormChem window open, render draws them too."] if left else []
    return {"bytes": data, "mime": mime, "renderer": "engine", "warnings": warnings, "ids": frags, **_dimensions(data, mime)}


def _dimensions(data: bytes, mime: str) -> dict:
    if mime == "image/png" and data[:8] == b"\x89PNG\r\n\x1a\n":
        w, h = struct.unpack(">II", data[16:24])
        return {"width": w, "height": h}
    m = re.search(rb"<svg\b[^>]*?\bwidth=['\"]([\d.]+)[a-z]*['\"][^>]*?\bheight=['\"]([\d.]+)", data[:2000])
    return {"width": round(float(m.group(1))), "height": round(float(m.group(2)))} if m else {"width": None, "height": None}


def _snapshot(doc_id: str) -> tuple[dict, dict | None]:
    try:
        s = STORE.get(doc_id)
    except KeyError:
        raise RenderError(f"No open drawing has the id {doc_id}. list_open_documents lists them.") from None
    derived = STORE.derive_now(doc_id)
    with s.lock:
        return copy.deepcopy(s.doc), derived


def _size(size: dict | None) -> dict:
    out = {}
    for key, low, high in (("width", 16, 8192), ("height", 16, 8192), ("dpi", 18, 1200)):
        v = (size or {}).get(key)
        if v is None:
            continue
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not low <= v <= high:
            raise RenderError(f"{key} must be a number from {low} to {high}.")
        out[key] = int(v)
    return out


async def selection(doc_id: str | None = None) -> dict:
    if not bridge.window_connected():
        raise RenderError("The selection lives in the FormChem window and none is open. Give object ids instead, or ask the person to open FormChem.")
    out = await bridge.window_call("selection", {}, doc_id, WINDOW_WAIT)
    if not out or out.get("isError"):
        raise RenderError(_text(out) or "No FormChem window answered with its selection. Retry, or give object ids.")
    return out.get("structuredContent") or {}


def _text(out: dict | None) -> str:
    return " ".join(c.get("text", "") for c in (out or {}).get("content") or [] if isinstance(c, dict)).strip()


async def render_image(doc_id: str, scope: str = "object", ids: list[str] | None = None, fmt: str = "png", size: dict | None = None) -> dict:
    if scope not in SCOPES:
        raise RenderError(f"scope is {', '.join(SCOPES)}.")
    if fmt not in FORMATS:
        raise RenderError(f"format is {' or '.join(FORMATS)}.")
    size = _size(size)
    doc, derived = await asyncio.to_thread(_snapshot, doc_id)
    objects = doc.get("objects") or {}
    ids = [i for i in ids or [] if isinstance(i, str)]
    if scope == "object":
        if not ids:
            raise RenderError("Give ids (object ids from get_structure or list_open_documents), or scope page or selection.")
        missing = [i for i in ids if i not in objects]
        if missing:
            raise RenderError(f"{', '.join(missing[:6])} {'is' if len(missing) == 1 else 'are'} not in the drawing {doc_id}. get_structure lists its objects.")
    page = page_of(doc, ids if scope == "object" else None)
    if page is None:
        raise RenderError(f"The drawing {doc_id} has no page.")
    if scope == "page":
        ids = [i for i in page.get("order") or [] if i in objects and not objects[i].get("hidden")]
        if not ids:
            raise RenderError("The page is empty; draw something first (draw_from_smiles).")
    if scope == "selection":
        found = await selection(doc_id)
        if found.get("doc") != doc_id or not found.get("ids"):
            raise RenderError("Nothing of this drawing is selected in the FormChem window. Ask the person to select it, or give ids.")
        ids = list(found["ids"])
    warnings: list[str] = []
    if bridge.window_connected():
        args = {"doc": doc, "derived": derived, "page": page.get("id"), "ids": None if scope == "page" else ids, "format": fmt, **size}
        out = await bridge.window_call("render", args, doc_id, WINDOW_WAIT)
        data = (out or {}).get("structuredContent") or {}
        if out and not out.get("isError") and (data.get("base64") or data.get("svg")):
            raw = data["svg"].encode("utf-8") if fmt == "svg" else base64.b64decode(data["base64"])
            return {"bytes": raw, "mime": MIME[fmt], "renderer": "window", "width": data.get("width"), "height": data.get("height"),
                    "warnings": list(data.get("warnings") or []), "ids": list(data.get("ids") or ids)}
        warnings.append(f"The window did not draw it ({_text(out) or 'no answer'}); the engine drew it instead.")
    fallback = {**size}
    if "dpi" not in fallback and "width" not in fallback and "height" not in fallback:
        fallback["dpi"] = ENGINE_DPI
    pic = await asyncio.to_thread(engine_picture, doc, ids, fmt, fallback)
    pic["warnings"] = warnings + pic["warnings"]
    return pic


async def write_result(doc_id: str, tx: dict | None, ids: list[str], text: str = "", extra: dict | None = None) -> dict:
    rows = await asyncio.to_thread(structure_of, doc_id, ids)
    live = [r["id"] for r in rows if not r.get("gone") and r["id"] in ids]
    picture, note = None, ""
    if live:
        try:
            picture = await render_image(doc_id, "object", live, "png", RESULT_SIZE)
        except RenderError as exc:
            note = f"No picture: {exc}"
    rev = tx["rev"] if tx else STORE.get(doc_id).rev
    head = text or (f"Changed {doc_id}" if tx else f"No change to {doc_id}")
    lines = [head.rstrip(". ") + (f" (rev {rev}, one undo step)." if tx else ".")]
    lines.extend(row_line(r) for r in rows)
    if picture:
        lines.append(f"Picture: {picture['width']} x {picture['height']} PNG drawn by the {picture['renderer']}." + "".join(f" {w}" for w in picture["warnings"]))
    elif note:
        lines.append(note)
    content = [{"type": "text", "text": "\n".join(lines)}]
    if picture:
        content.append({"type": "image", "data": base64.b64encode(picture["bytes"]).decode("ascii"), "mimeType": picture["mime"]})
    data = {"doc": doc_id, "rev": rev, "changed": bool(tx), "undo": "one step" if tx else None, "objects": rows,
            "image": {k: picture[k] for k in ("renderer", "mime", "width", "height", "warnings")} if picture else None, **(extra or {})}
    return {"content": content, "structuredContent": data}


def _page_size(page: dict) -> tuple[float, float] | None:
    size = page.get("size")
    if isinstance(size, dict) and isinstance(size.get("w"), (int, float)) and isinstance(size.get("h"), (int, float)):
        return float(size["w"]), float(size["h"])
    return None


def free_spot(doc: dict, page_id: str | None, w: float, h: float) -> tuple[float, float]:
    page = page_of(doc, None, page_id) or {}
    style = model.resolve_style(doc)
    bond = float(style.get("bond_length") or DEFAULT_BOND_LENGTH)
    margin = float(page.get("margins", 36) or 0)
    gap = GAP_BONDS * bond
    box = geometry.union([geometry.object_box(doc, oid, style) for oid in page.get("order") or [] if isinstance(oid, str)])
    if box is None:
        return round(margin + FIRST_BONDS * bond, 3), round(margin + FIRST_BONDS * bond, 3)
    size = _page_size(page)
    right = box[2] + gap
    objects = doc.get("objects") or {}
    arrows = any((objects.get(oid) or {}).get("kind") == "arrow" for oid in _flat(doc, page.get("order") or []))
    if not arrows and (size is None or right + w <= size[0] - margin):
        return round(right, 3), round(box[1], 3)
    return round(max(margin, box[0]), 3), round(box[3] + gap, 3)
