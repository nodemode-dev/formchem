import copy

from app.services import model
from app.services.chem import geometry

REACTION_ARROWS = ("forward", "equilibrium", "equilibrium_unbalanced", "reversible", "retro", "nogo_cross", "nogo_slash", "dashed")
ROLE_KEYS = ("reactants", "products", "agents", "conditions")
BAND_BONDS = 1.5
ROW_BONDS = 2.5
JOIN_BONDS = 1.0
END_BONDS = 0.5


class ReactionError(ValueError):
    status = 422


class NotFound(ReactionError):
    status = 404


def bond_length(doc: dict) -> float:
    return float(model.resolve_style(doc).get("bond_length") or 14.4)


def page_of(doc: dict, page_id: str | None = None) -> dict:
    pages = [p for p in doc.get("pages") or [] if isinstance(p, dict)]
    if not pages:
        raise NotFound("The drawing has no pages.")
    if page_id is None:
        return pages[0]
    for p in pages:
        if p.get("id") == page_id:
            return p
    raise NotFound(f"The drawing has no page {page_id}.")


def used_ids(doc: dict) -> set[str]:
    out: set[str] = set()
    stack: list = [doc]
    while stack:
        node = stack.pop()
        if isinstance(node, dict):
            if isinstance(node.get("id"), str):
                out.add(node["id"])
            stack.extend(node.values())
        elif isinstance(node, list):
            stack.extend(node)
    return out


def fresh_id(used: set[str], prefix: str) -> str:
    while True:
        found = model.new_id(prefix)
        if found not in used:
            used.add(found)
            return found


def is_reaction_arrow(obj: object) -> bool:
    return isinstance(obj, dict) and obj.get("kind") == "arrow" and (obj.get("type") or "forward") in REACTION_ARROWS and geometry.arrow_points(obj) is not None


def direction(obj: dict) -> tuple[tuple[float, float], tuple[float, float]]:
    tail, head = geometry.arrow_points(obj)
    if obj.get("head") == "none" and obj.get("tail") not in (None, "none"):
        return head, tail
    return tail, head


def _role_kind(doc: dict, oid: str) -> str | None:
    obj = (doc.get("objects") or {}).get(oid)
    if not isinstance(obj, dict):
        return None
    kind = obj.get("kind")
    if kind == "fragment" and obj.get("atoms"):
        return "structure"
    if kind == "group" and geometry.has_fragment(doc, oid):
        return "structure"
    if kind == "text":
        return "formula" if obj.get("formula") else "text"
    return None


class _Item:
    def __init__(self, oid: str, role: str | None, plus: bool, span: tuple[float, float, float, float]):
        self.oid = oid
        self.role = role
        self.plus = plus
        self.s0, self.s1, self.t0, self.t1 = span

    @property
    def s(self) -> float:
        return (self.s0 + self.s1) / 2

    def gap(self) -> float:
        return 0.0 if self.t0 <= 0 <= self.t1 else min(abs(self.t0), abs(self.t1))


def _items(doc: dict, page: dict, arrow_id: str, frame: geometry.Frame, style: dict) -> list[_Item]:
    out = []
    for oid in page.get("order") or []:
        if oid == arrow_id or not isinstance(oid, str):
            continue
        obj = (doc.get("objects") or {}).get(oid)
        if not isinstance(obj, dict) or obj.get("hidden"):
            continue
        box = geometry.object_box(doc, oid, style)
        if box is None:
            continue
        out.append(_Item(oid, _role_kind(doc, oid), obj.get("kind") == "plus", frame.project(box)))
    return out


def _walk(items: list[_Item], forward: bool, bl: float) -> list[str]:
    pluses = [i for i in items if i.plus]
    chosen: list[_Item] = []
    candidates = sorted((i for i in items if i.role in ("structure", "formula")), key=lambda i: i.s0 if forward else -i.s1)
    for item in candidates:
        if not chosen:
            chosen.append(item)
            continue
        last = chosen[-1]
        lo, hi = (last.s1, item.s0) if forward else (item.s1, last.s0)
        joined = hi - lo <= JOIN_BONDS * bl or any(lo - END_BONDS * bl <= p.s <= hi + END_BONDS * bl for p in pluses)
        if not joined:
            break
        chosen.append(item)
    if not forward:
        chosen.reverse()
    return [i.oid for i in chosen]


def infer_step(doc: dict, page: dict, arrow_id: str, used: set[str] | None = None) -> dict | None:
    arrow = (doc.get("objects") or {}).get(arrow_id)
    if not is_reaction_arrow(arrow):
        return None
    style = model.resolve_style(doc)
    bl = bond_length(doc)
    tail, head = direction(arrow)
    frame = geometry.Frame(tail, head)
    if frame.length <= 0:
        return None
    items = _items(doc, page, arrow_id, frame, style)
    agents, conditions = [], []
    for i in items:
        if i.role is None or not 0 <= i.s <= frame.length or i.gap() > BAND_BONDS * bl:
            continue
        (conditions if i.role == "text" else agents).append(i)
    taken = {i.oid for i in agents + conditions}
    row = [i for i in items if i.oid not in taken and i.t1 >= -ROW_BONDS * bl and i.t0 <= ROW_BONDS * bl]
    tol = END_BONDS * bl
    before = _walk([i for i in row if i.s1 <= tol or i.plus], False, bl)
    after = _walk([i for i in row if i.s0 >= frame.length - tol or i.plus], True, bl)
    if not before and not after:
        return None
    if arrow.get("type") == "retro":
        before, after = after, before
    order = lambda i: (i.t0, i.s0)
    return {
        "id": fresh_id(used if used is not None else used_ids(doc), "r"),
        "arrow": arrow_id,
        "reactants": before,
        "products": after,
        "agents": [i.oid for i in sorted(agents, key=order)],
        "conditions": [i.oid for i in sorted(conditions, key=order)],
        "explicit": False,
    }
