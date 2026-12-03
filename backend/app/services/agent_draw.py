import math

from app.services import model
from app.services.agent_out import free_spot, page_of
from app.services.chem import DEFAULT_BOND_LENGTH, geometry, io, scheme
from app.services.chem.reactions import ReactionError, used_ids

STRUCTURE_FORMATS = ("smiles", "cxsmiles", "molfile", "sdf")
QUIET = ("coordinates_generated",)


class DrawError(ValueError):
    pass


def bond_length(doc: dict) -> float:
    return float(model.resolve_style(doc).get("bond_length") or DEFAULT_BOND_LENGTH)


def is_reaction(text: str) -> bool:
    words = text.strip().split()
    return bool(words) and words[0].count(">") == 2


def _box(objects: list[dict], style: dict) -> geometry.Box | None:
    tmp = {"objects": {o["id"]: o for o in objects}}
    return geometry.union([geometry.object_box(tmp, o["id"], style) for o in objects])


def _overlaps(doc: dict, page: dict, box: geometry.Box, style: dict) -> bool:
    for oid in page.get("order") or []:
        b = geometry.object_box(doc, oid, style) if isinstance(oid, str) else None
        if b and b[0] < box[2] and box[0] < b[2] and b[1] < box[3] and box[1] < b[3]:
            return True
    return False


def _where(doc: dict, page: dict, box: geometry.Box, x: float | None, y: float | None, notes: list[dict], style: dict) -> tuple[float, float]:
    w, h = box[2] - box[0], box[3] - box[1]
    if x is None or y is None:
        fx, fy = free_spot(doc, page.get("id"), w, h)
        x, y = (fx if x is None else x), (fy if y is None else y)
    placed = (x, y, x + w, y + h)
    if _overlaps(doc, page, placed, style):
        notes.append({"code": "overlap", "text": "The drawing overlaps objects already on the page at the x and y given; leave them out to let FormChem find free space."})
    return x, y


def structure_ops(doc: dict, text: str, fmt: str | None, page_id: str | None = None, x: float | None = None, y: float | None = None,
                  name: str | None = None) -> tuple[list[dict], list[str], list[dict]]:
    page = page_of(doc, None, page_id)
    if page is None:
        raise DrawError("The drawing has no page to draw on.")
    try:
        parsed = io.read_text(text, fmt, bond_length(doc), (0.0, 0.0))
    except ValueError as exc:
        raise DrawError(str(exc)) from None
    if parsed.format not in STRUCTURE_FORMATS:
        raise DrawError(f"The text reads as {parsed.format}, not as {fmt or 'a structure'}.")
    frags = [f for f in parsed.fragments if f.get("atoms")]
    notes = [w for w in parsed.warnings if isinstance(w, dict) and w.get("code") not in QUIET]
    if not frags:
        first = next((w.get("text") for w in notes if w.get("text")), "")
        raise DrawError(f"It holds no structure{': ' + first if first else ''}.")
    used = used_ids(doc)
    frags = [scheme._claim(f, used) for f in frags]
    if name:
        for n, f in enumerate(frags):
            f["name"] = name if len(frags) == 1 else f"{name} {n + 1}"
    style = model.resolve_style(doc)
    box = _box(frags, style)
    if box is None or not all(math.isfinite(v) for v in box):
        raise DrawError("The structure has no usable coordinates.")
    left, top = _where(doc, page, box, x, y, notes, style)
    dx, dy = left - box[0], top - box[1]
    ops: list[dict] = []
    order = ["pages", {"id": page["id"]}, "order"]
    for f in frags:
        for a in f["atoms"].values():
            a["x"], a["y"] = round(a["x"] + dx, 3), round(a["y"] + dy, 3)
        ops.append({"op": "set", "path": ["objects", f["id"]], "value": f})
        ops.append({"op": "ins", "path": order, "value": f["id"]})
    return ops, [f["id"] for f in frags], notes


def reaction_ops(doc: dict, text: str, fmt: str | None = "smiles", page_id: str | None = None, x: float | None = None,
                 y: float | None = None) -> tuple[list[dict], list[str], dict, list[dict]]:
    page = page_of(doc, None, page_id)
    if page is None:
        raise DrawError("The drawing has no page to draw on.")
    style = model.resolve_style(doc)
    bl = bond_length(doc)
    try:
        trial = scheme.parse(text, fmt, bl, (0.0, 0.0), used_ids(doc))
        box = _box(trial["objects"], style)
        if box is None:
            raise DrawError("The reaction has nothing to draw.")
        notes: list[dict] = []
        left, top = _where(doc, page, box, x, y, notes, style)
        ops, found = scheme.insert_ops(doc, page, text, fmt, (round(left - box[0], 3), round(top - box[1], 3)))
    except ReactionError as exc:
        raise DrawError(str(exc)) from None
    notes.extend(w for w in found.get("warnings") or [] if isinstance(w, dict) and w.get("code") not in QUIET)
    return ops, [o["id"] for o in found["objects"]], found["reaction"], notes
