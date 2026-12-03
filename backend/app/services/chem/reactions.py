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
        (agents if i.role == "structure" else conditions).append(i)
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


def role_ids(step: dict) -> set[str]:
    return {i for key in ("reactants", "products", "agents") for i in step.get(key) or [] if isinstance(i, str)}


def _keep_extras(step: dict, old: dict) -> dict:
    roles = role_ids(step)
    out = dict(step, id=old["id"])
    for key, value in old.items():
        if key in ("id", "arrow", "explicit") or key in ROLE_KEYS:
            continue
        if key == "coefficients" and isinstance(value, dict):
            kept = {k: v for k, v in value.items() if k in roles}
            if kept:
                out[key] = kept
        elif key == "stoich" and isinstance(value, dict):
            st = copy.deepcopy(value)
            comps = st.get("components") if isinstance(st.get("components"), dict) else {}
            st["components"] = {k: v for k, v in comps.items() if k in roles}
            for ref in ("limiting", "product"):
                if ref in st and st[ref] not in roles:
                    st.pop(ref)
            out[key] = st
        else:
            out[key] = copy.deepcopy(value)
    return out


def _arrow_key(doc: dict, step: dict) -> tuple[float, float]:
    arrow = (doc.get("objects") or {}).get(step.get("arrow"))
    ends = geometry.arrow_points(arrow) if isinstance(arrow, dict) else None
    if ends is None:
        return (float("inf"), float("inf"))
    (x1, y1), (x2, y2) = ends
    return (round(min(y1, y2), 1), min(x1, x2))


def _chains(doc: dict, steps: list[dict]) -> list[list[dict]]:
    n = len(steps)
    parent = list(range(n))

    def find(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    feeds = [[j for j in range(n) if j != i and set(steps[i].get("products") or []) & set(steps[j].get("reactants") or [])] for i in range(n)]
    for i in range(n):
        for j in feeds[i]:
            parent[find(i)] = find(j)
    depth = [0] * n
    for _ in range(n):
        moved = False
        for i in range(n):
            for j in feeds[i]:
                if depth[j] < depth[i] + 1 and depth[i] < n:
                    depth[j] = depth[i] + 1
                    moved = True
        if not moved:
            break
    groups: dict[int, list[int]] = {}
    for i in range(n):
        groups.setdefault(find(i), []).append(i)
    ordered = [sorted(g, key=lambda i: (depth[i], _arrow_key(doc, steps[i]))) for g in groups.values()]
    ordered.sort(key=lambda g: _arrow_key(doc, steps[g[0]]))
    return [[steps[i] for i in g] for g in ordered]


def perceive_page(doc: dict, page: dict, used: set[str] | None = None) -> tuple[list[dict], dict]:
    used = used if used is not None else used_ids(doc)
    objects = doc.get("objects") or {}
    old = [r for r in page.get("reactions") or [] if isinstance(r, dict) and isinstance(r.get("id"), str)]
    owner: dict[str, dict] = {}
    previous: dict[str, dict] = {}
    explicit: list[dict] = []
    for r in old:
        for s in r.get("steps") or []:
            if not isinstance(s, dict) or not isinstance(s.get("id"), str):
                continue
            owner[s["id"]] = r
            if s.get("explicit"):
                explicit.append(copy.deepcopy(s))
            elif isinstance(s.get("arrow"), str):
                previous.setdefault(s["arrow"], s)
    covered = {s.get("arrow") for s in explicit}
    steps = list(explicit)
    for oid in page.get("order") or []:
        if oid in covered:
            continue
        step = infer_step(doc, page, oid, used)
        if step is not None:
            steps.append(_keep_extras(step, previous[oid]) if oid in previous else step)
    found: list[dict] = []
    claimed: set[str] = set()
    for group in _chains(doc, steps):
        rec = None
        for s in group:
            r = owner.get(s["id"])
            if r is not None and r["id"] not in claimed:
                rec = {k: copy.deepcopy(v) for k, v in r.items() if k != "steps"}
                break
        if rec is None:
            rec = {"id": fresh_id(used, "r")}
        claimed.add(rec["id"])
        rec["steps"] = group
        found.append(rec)
    summary = {
        "page": page.get("id"),
        "reactions": len(found),
        "steps": sum(len(r["steps"]) for r in found),
        "explicit": len(explicit),
        "stale": [s["id"] for s in explicit if s.get("arrow") not in objects],
        "changed": found != (page.get("reactions") or []),
    }
    return found, summary


def _pages(doc: dict, page_ids: list[str] | None) -> list[dict]:
    if page_ids:
        return [page_of(doc, p) for p in page_ids]
    return [p for p in doc.get("pages") or [] if isinstance(p, dict)]


def preview(doc: dict, page_ids: list[str] | None = None) -> list[dict]:
    used = used_ids(doc)
    out = []
    for page in _pages(doc, page_ids):
        found, summary = perceive_page(doc, page, used)
        out.append({**summary, "list": found})
    return out


def perceive_ops(doc: dict, page_ids: list[str] | None = None) -> tuple[list[dict], list[dict]]:
    used = used_ids(doc)
    ops: list[dict] = []
    summaries: list[dict] = []
    for page in _pages(doc, page_ids):
        found, summary = perceive_page(doc, page, used)
        summaries.append(summary)
        if not summary["changed"]:
            continue
        op: dict = {"op": "set", "path": ["pages", {"id": page["id"]}, "reactions"]}
        if found:
            op["value"] = found
        elif "reactions" not in page:
            continue
        ops.append(op)
    return ops, summaries


def step_path(page_id: str, reaction_id: str, step_id: str) -> list:
    return ["pages", {"id": page_id}, "reactions", {"id": reaction_id}, "steps", {"id": step_id}]


def find_step(doc: dict, reaction_id: str | None = None, step_id: str | None = None, page_id: str | None = None) -> tuple[dict, dict, dict]:
    pages = [page_of(doc, page_id)] if page_id else [p for p in doc.get("pages") or [] if isinstance(p, dict)]
    any_steps = False
    for page in pages:
        for r in page.get("reactions") or []:
            if not isinstance(r, dict):
                continue
            for s in r.get("steps") or []:
                if not isinstance(s, dict):
                    continue
                any_steps = True
                if (reaction_id is None or r.get("id") == reaction_id) and (step_id is None or s.get("id") == step_id):
                    return page, r, s
    if not any_steps:
        raise NotFound("The drawing has no reaction steps yet: draw an arrow between structures and perceive reactions first.")
    if step_id is not None:
        raise NotFound(f"No reaction step {step_id}" + (f" in reaction {reaction_id}." if reaction_id else "."))
    raise NotFound(f"No reaction {reaction_id}.")


def roles_of(step: dict) -> list[tuple[str, str]]:
    out = []
    for key, role in (("reactants", "reactant"), ("agents", "agent"), ("products", "product")):
        for oid in step.get(key) or []:
            if isinstance(oid, str):
                out.append((oid, role))
    return out


def coefficient(step: dict, oid: str) -> float:
    found = (step.get("coefficients") or {}).get(oid)
    return float(found) if isinstance(found, (int, float)) and not isinstance(found, bool) and found > 0 else 1.0
