import copy
import re
import struct

from app.services import model
from app.services.chem import DEFAULT_BOND_LENGTH, geometry
from app.services.store import STORE

GAP_BONDS = 2.0
FIRST_BONDS = 2.0
MAX_DEPTH = 32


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


def row_line(r: dict) -> str:
    if r.get("gone"):
        return f"- {r['id']}: no longer in the drawing"
    if r.get("kind") != "fragment":
        return f"- {r['id']}: {r.get('kind')}" + (f" holding {', '.join(r['fragments'])}" if r.get("fragments") else "")
    parts = [r.get("formula") or "no formula", r.get("smiles") or "no SMILES", r.get("inchikey") or "no InChIKey", f"{r['atoms']} atoms"]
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
    box = (int(w or h), int(h or w)) if w or h else (-1, -1)
    dpi = int(size.get("dpi") or depict.PNG_DPI)
    if fmt == "svg":
        data = depict.svg(mol, box).encode("utf-8")
        mime = "image/svg+xml"
    else:
        data = depict.png(mol, box, dpi=dpi)
        mime = "image/png"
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
    if size is None or right + w <= size[0] - margin:
        return round(right, 3), round(box[1], 3)
    return round(max(margin, box[0]), 3), round(box[3] + gap, 3)
