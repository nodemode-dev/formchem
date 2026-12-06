import copy
import math
import re

from app.services import model
from app.services.chem import DEFAULT_BOND_LENGTH, geometry, ids, io, perceive, warning
from app.services.chem.reactions import ReactionError, direction, fresh_id, is_reaction_arrow, used_ids

GAP_BONDS = 1.0
END_BONDS = 0.5
ARROW_BONDS = 4.0
ROW_GAP_BONDS = 2.0
PLUS_BONDS = 0.6
CONDITION_PAD = 7.2
ALIASES = {"smiles": "rsmiles", "rsmiles": "rsmiles", "rxn": "rxn", "rxnv3000": "rxn", "cml": "cml", "cdxml": "cdxml"}


def _claim(frag: dict, used: set[str]) -> dict:
    if frag["id"] in used:
        frag["id"] = fresh_id(used, "f")
    else:
        used.add(frag["id"])
    renamed: dict[str, str] = {}
    atoms: dict = {}
    for aid, atom in frag["atoms"].items():
        new = fresh_id(used, "a") if aid in used else aid
        used.add(new)
        renamed[aid] = new
        atoms[new] = {**atom, "id": new}
    bonds: dict = {}
    for bid, bond in frag["bonds"].items():
        new = fresh_id(used, "b") if bid in used else bid
        used.add(new)
        bonds[new] = {**bond, "id": new, "a": renamed[bond["a"]], "b": renamed[bond["b"]]}
    frag["atoms"], frag["bonds"] = atoms, bonds
    return frag


def _repair(frag: dict, bond_length: float) -> bool:
    atoms = list(frag["atoms"].values())
    if all(math.isfinite(a["x"]) and math.isfinite(a["y"]) for a in atoms):
        return False
    for n, a in enumerate(atoms):
        a["x"], a["y"] = round(n * bond_length, 3), 0.0
    return True


def _move(frag: dict, dx: float, dy: float) -> None:
    for a in frag["atoms"].values():
        a["x"] = round(a["x"] + dx, 3)
        a["y"] = round(a["y"] + dy, 3)


class _Placer:
    def __init__(self, bond_length: float):
        self.bl = bond_length
        self.style = {"bond_length": bond_length, "label_font": {"size": 10}}

    def box(self, frag: dict) -> geometry.Box:
        return geometry.fragment_box(frag, self.style) or (0.0, 0.0, 0.0, 0.0)

    def put(self, frag: dict, left: float, cy: float) -> float:
        b = self.box(frag)
        _move(frag, left - b[0], cy - (b[1] + b[3]) / 2)
        return left + b[2] - b[0]


def rxn_comment(text: str) -> str:
    lines = text.replace("\r\n", "\n").lstrip("﻿").split("\n")
    return lines[3].strip() if len(lines) > 3 and lines[0].startswith("$RXN") else ""


def layout(parsed: io.ParseResult, bond_length: float = DEFAULT_BOND_LENGTH, origin: tuple[float, float] = (72.0, 72.0),
           used: set[str] | None = None, conditions: str = "") -> dict:
    used = used if used is not None else set()
    roles = parsed.reaction or {}
    frags = {f["id"]: f for f in parsed.fragments}
    repaired = [f["id"] for f in parsed.fragments if _repair(f, bond_length)]
    pick = lambda key: [frags[i] for i in roles.get(key) or [] if i in frags]
    reactants, products, agents = pick("reactants"), pick("products"), pick("agents")
    if not reactants and not products:
        raise ReactionError("The text holds no reactants or products.")
    placed = {id(f) for f in reactants + products + agents}
    others = [f for f in parsed.fragments if id(f) not in placed]
    p = _Placer(bond_length)
    bl = bond_length
    height = max((p.box(f)[3] - p.box(f)[1] for f in reactants + products), default=bl)
    agent_h = max((p.box(f)[3] - p.box(f)[1] for f in agents), default=0.0)
    x0, y0 = origin
    cy = y0 + max(height / 2, agent_h + END_BONDS * bl if agents else 0.0)
    plus_size = PLUS_BONDS * bl
    objects: list[dict] = []
    x = x0

    def side(items: list[dict], x: float) -> float:
        for n, f in enumerate(items):
            if n:
                x += GAP_BONDS * bl
                objects.append({"id": fresh_id(used, "o"), "kind": "plus", "x": round(x + plus_size / 2, 3), "y": round(cy, 3), "symbol": "plus"})
                x += plus_size + GAP_BONDS * bl
            x = p.put(f, x, cy)
            objects.append(f)
        return x

    x = side(reactants, x)
    tail = x + END_BONDS * bl if reactants else x
    widths = [p.box(f)[2] - p.box(f)[0] for f in agents]
    span = sum(widths) + GAP_BONDS * bl * max(0, len(agents) - 1)
    note = {"id": fresh_id(used, "o"), "kind": "text", "x": 0.0, "y": round(cy + END_BONDS * bl, 3), "align": "c", "runs": [{"t": conditions}]} if conditions else None
    note_w = geometry.text_box(note, p.style)[2] - geometry.text_box(note, p.style)[0] if note else 0.0
    length = max(ARROW_BONDS * bl, span + 2 * CONDITION_PAD, note_w + 2 * CONDITION_PAD)
    ax = tail + (length - span) / 2
    for f, w in zip(agents, widths):
        b = p.box(f)
        _move(f, ax - b[0], cy - END_BONDS * bl - b[3])
        objects.append(f)
        ax += w + GAP_BONDS * bl
    head = tail + length
    arrow = {"id": fresh_id(used, "o"), "kind": "arrow", "type": "forward", "x1": round(tail, 3), "y1": round(cy, 3),
             "x2": round(head, 3), "y2": round(cy, 3), "head": "full", "tail": "none"}
    objects.append(arrow)
    if note:
        note["x"] = round(tail, 3)
        note["w"] = round(head - tail, 3)
        objects.append(note)
    side(products, head + END_BONDS * bl)
    bottom = max((p.box(f)[3] for f in reactants + products), default=cy) + ROW_GAP_BONDS * bl
    x = x0
    for f in others:
        b = p.box(f)
        _move(f, x - b[0], bottom - b[1])
        x += b[2] - b[0] + ROW_GAP_BONDS * bl
        objects.append(f)
    for f in parsed.fragments:
        _claim(f, used)
    step = {"id": fresh_id(used, "r"), "arrow": arrow["id"], "reactants": [f["id"] for f in reactants], "products": [f["id"] for f in products],
            "agents": [f["id"] for f in agents], "conditions": [note["id"]] if note else [], "explicit": True}
    notes = [w for w in parsed.warnings if w.get("code") != "reaction_arrow"]
    if repaired:
        notes.append(warning("no_coordinates", f"{len(repaired)} structure{'s' if len(repaired) != 1 else ''} got no 2D layout and {'were' if len(repaired) != 1 else 'was'} drawn as a row of atoms; clean them up."))
    return {"objects": objects, "reaction": {"id": fresh_id(used, "r"), "steps": [step]}, "warnings": notes}


def _same_key(frag: dict) -> str | None:
    try:
        return ids.smiles(ids.identifier_mol(perceive.prepare(frag).mol)) or None
    except Exception:
        return None


def _joined_steps(steps: list[dict], frags: dict[str, dict]) -> tuple[list[dict], set[str]]:
    out = [dict(s) for s in steps]
    dropped: set[str] = set()
    for k in range(1, len(out)):
        made = {}
        for i in out[k - 1].get("products") or []:
            key = _same_key(frags[i]) if i in frags else None
            if key:
                made.setdefault(key, i)
        joined = []
        for i in out[k].get("reactants") or []:
            key = _same_key(frags[i]) if i in frags and made else None
            if key in made and made[key] != i:
                dropped.add(i)
                joined.append(made.pop(key))
            else:
                joined.append(i)
        out[k]["reactants"] = joined
    return out, dropped


def layout_steps(parsed: io.ParseResult, bond_length: float = DEFAULT_BOND_LENGTH, origin: tuple[float, float] = (72.0, 72.0),
                 used: set[str] | None = None) -> dict:
    used = used if used is not None else set()
    frags = {f["id"]: f for f in parsed.fragments}
    for f in parsed.fragments:
        _repair(f, bond_length)
    p = _Placer(bond_length)
    bl = bond_length
    objects: list[dict] = []
    steps: list[dict] = []
    placed: set[str] = set()
    x0, top = origin
    x, cy, row_bottom = x0, 0.0, top
    previous: list[str] = []
    reactions, dropped = _joined_steps(parsed.reactions, frags)
    for roles in reactions:
        reactants = [frags[i] for i in roles.get("reactants") or [] if i in frags]
        products = [frags[i] for i in roles.get("products") or [] if i in frags]
        agents = [frags[i] for i in roles.get("agents") or [] if i in frags]
        if not reactants and not products:
            continue
        chained = bool(previous) and {f["id"] for f in reactants} <= set(previous) and all(f["id"] in placed for f in reactants)
        if not chained:
            row = [f for f in reactants + products if f["id"] not in placed]
            height = max((p.box(f)[3] - p.box(f)[1] for f in row), default=bl)
            agent_h = max((p.box(f)[3] - p.box(f)[1] for f in agents), default=0.0)
            cy = row_bottom + max(height / 2, agent_h + END_BONDS * bl if agents else 0.0)
            x = x0
            in_row = 0
            for f in reactants:
                if f["id"] in placed:
                    continue
                if in_row:
                    x += GAP_BONDS * bl
                    objects.append({"id": fresh_id(used, "o"), "kind": "plus", "x": round(x + PLUS_BONDS * bl / 2, 3), "y": round(cy, 3), "symbol": "plus"})
                    x += PLUS_BONDS * bl + GAP_BONDS * bl
                x = p.put(f, x, cy)
                objects.append(f)
                placed.add(f["id"])
                in_row += 1
        tail = x + END_BONDS * bl
        widths = [p.box(f)[2] - p.box(f)[0] for f in agents]
        span = sum(widths) + GAP_BONDS * bl * max(0, len(agents) - 1)
        text = str(roles.get("conditions") or "")
        note = {"id": fresh_id(used, "o"), "kind": "text", "x": 0.0, "y": round(cy + END_BONDS * bl, 3), "align": "c", "runs": [{"t": text}]} if text else None
        note_w = (geometry.text_box(note, p.style)[2] - geometry.text_box(note, p.style)[0]) if note else 0.0
        length = max(ARROW_BONDS * bl, span + 2 * CONDITION_PAD, note_w + 2 * CONDITION_PAD)
        ax = tail + (length - span) / 2
        for f, w in zip(agents, widths):
            if f["id"] in placed:
                continue
            b = p.box(f)
            _move(f, ax - b[0], cy - END_BONDS * bl - b[3])
            objects.append(f)
            placed.add(f["id"])
            ax += w + GAP_BONDS * bl
        head = tail + length
        arrow = {"id": fresh_id(used, "o"), "kind": "arrow", "type": "forward", "x1": round(tail, 3), "y1": round(cy, 3),
                 "x2": round(head, 3), "y2": round(cy, 3), "head": "full", "tail": "none"}
        objects.append(arrow)
        if note:
            note["x"] = round(tail, 3)
            note["w"] = round(head - tail, 3)
            objects.append(note)
        x = head + END_BONDS * bl
        after = 0
        for f in products:
            if f["id"] in placed:
                continue
            if after:
                x += GAP_BONDS * bl
                objects.append({"id": fresh_id(used, "o"), "kind": "plus", "x": round(x + PLUS_BONDS * bl / 2, 3), "y": round(cy, 3), "symbol": "plus"})
                x += PLUS_BONDS * bl + GAP_BONDS * bl
            x = p.put(f, x, cy)
            objects.append(f)
            placed.add(f["id"])
            after += 1
        row_bottom = max([row_bottom] + [p.box(f)[3] for f in reactants + products + agents] + ([geometry.text_box(note, p.style)[3]] if note else [])) + ROW_GAP_BONDS * bl
        steps.append({"id": fresh_id(used, "r"), "arrow": arrow["id"], "reactants": [f["id"] for f in reactants], "products": [f["id"] for f in products],
                      "agents": [f["id"] for f in agents], "conditions": [note["id"]] if note else [], "explicit": True})
        previous = [f["id"] for f in products]
    x = x0
    for f in parsed.fragments:
        if f["id"] in placed or f["id"] in dropped:
            continue
        b = p.box(f)
        _move(f, x - b[0], row_bottom - b[1])
        x += b[2] - b[0] + ROW_GAP_BONDS * bl
        objects.append(f)
    renamed = {}
    for f in parsed.fragments:
        if f["id"] in dropped:
            continue
        old = f["id"]
        _claim(f, used)
        renamed[old] = f["id"]
    for s in steps:
        for key in ("reactants", "products", "agents"):
            s[key] = [renamed.get(i, i) for i in s[key]]
    notes = [w for w in parsed.warnings if w.get("code") != "reaction_arrow"]
    return {"objects": objects, "steps": steps, "warnings": notes}


def parse(text: str, fmt: str | None = None, bond_length: float = DEFAULT_BOND_LENGTH, origin: tuple[float, float] = (72.0, 72.0),
          used: set[str] | None = None) -> dict:
    kind = ALIASES.get(fmt) if fmt else None
    if fmt and kind is None:
        raise ReactionError(f"format must be one of {', '.join(ALIASES)}")
    try:
        parsed = io.read_text(text, kind, bond_length, origin)
    except ValueError as exc:
        raise ReactionError(str(exc)) from exc
    if parsed.reaction is None:
        raise ReactionError(f"The text reads as {parsed.format}, not as a reaction.")
    comment = rxn_comment(text) if parsed.format == "rxn" else ""
    return {"format": parsed.format, **layout(parsed, bond_length, origin, used, comment)}


class _Spacer:
    def __init__(self, doc: dict, boxes: dict[str, geometry.Box] | None):
        self.doc = doc
        self.objects = doc.get("objects") or {}
        self.style = model.resolve_style(doc)
        self.bl = float(self.style.get("bond_length") or DEFAULT_BOND_LENGTH)
        self.boxes = dict(boxes or {})
        self.ops: list[dict] = []
        self.shift: dict[str, tuple[float, float]] = {}
        self.head_ext: dict[str, tuple[float, float]] = {}

    def box(self, oid: str) -> geometry.Box | None:
        found = self.boxes.get(oid) or geometry.object_box(self.doc, oid, self.style)
        if found is None:
            return None
        dx, dy = self.shift.get(oid, (0.0, 0.0))
        return (found[0] + dx, found[1] + dy, found[2] + dx, found[3] + dy)

    def _move_ops(self, oid: str, dx: float, dy: float, depth: int = 0) -> None:
        obj = self.objects.get(oid)
        if not isinstance(obj, dict) or depth > 32:
            return
        kind = obj.get("kind")
        if kind == "fragment":
            for aid, a in (obj.get("atoms") or {}).items():
                self.ops.append({"op": "set", "path": ["objects", oid, "atoms", aid, "x"], "value": round(a["x"] + dx, 3)})
                self.ops.append({"op": "set", "path": ["objects", oid, "atoms", aid, "y"], "value": round(a["y"] + dy, 3)})
        elif kind == "group":
            for c in obj.get("children") or []:
                if isinstance(c, str):
                    self._move_ops(c, dx, dy, depth + 1)
        elif kind == "arrow":
            for k, d in (("x1", dx), ("y1", dy), ("x2", dx), ("y2", dy)):
                self.ops.append({"op": "set", "path": ["objects", oid, k], "value": round(obj[k] + d, 3)})
        elif kind == "line":
            pts = [[round(p[0] + dx, 3), round(p[1] + dy, 3)] for p in obj.get("points") or []]
            self.ops.append({"op": "set", "path": ["objects", oid, "points"], "value": pts})
        elif geometry._num(obj.get("x")) and geometry._num(obj.get("y")):
            self.ops.append({"op": "set", "path": ["objects", oid, "x"], "value": round(obj["x"] + dx, 3)})
            self.ops.append({"op": "set", "path": ["objects", oid, "y"], "value": round(obj["y"] + dy, 3)})

    def move(self, oid: str, dx: float, dy: float) -> None:
        if abs(dx) < 1e-6 and abs(dy) < 1e-6:
            return
        was = self.shift.get(oid, (0.0, 0.0))
        self.shift[oid] = (was[0] + dx, was[1] + dy)

    def arrow_ends(self, arrow: dict) -> tuple[tuple[float, float], tuple[float, float]]:
        (tx, ty), (hx, hy) = direction(arrow)
        dx, dy = self.shift.get(arrow["id"], (0.0, 0.0))
        ex, ey = self.head_ext.get(arrow["id"], (0.0, 0.0))
        return (tx + dx, ty + dy), (hx + dx + ex, hy + dy + ey)

    def flush(self) -> list[dict]:
        for oid, (dx, dy) in self.shift.items():
            if oid in self.head_ext:
                continue
            if abs(dx) >= 1e-6 or abs(dy) >= 1e-6:
                self._move_ops(oid, dx, dy)
        for oid in self.head_ext:
            arrow = self.objects[oid]
            tail, head = self.arrow_ends(arrow)
            swapped = direction(arrow)[0] != (float(arrow["x1"]), float(arrow["y1"]))
            ends = {"x1": head[0], "y1": head[1], "x2": tail[0], "y2": tail[1]} if swapped else {"x1": tail[0], "y1": tail[1], "x2": head[0], "y2": head[1]}
            for k, v in ends.items():
                if abs(float(arrow[k]) - v) > 1e-6:
                    self.ops.append({"op": "set", "path": ["objects", oid, k], "value": round(v, 3)})
        return self.ops


def _chain_tokens(steps: list[dict]) -> list[tuple[str, object]]:
    tokens: list[tuple[str, object]] = []
    placed: set[str] = set()
    for step in steps:
        before = [i for i in step.get("reactants") or [] if isinstance(i, str)]
        after = [i for i in step.get("products") or [] if isinstance(i, str)]
        if step.get("_retro"):
            before, after = after, before
        for i in before:
            if i not in placed:
                tokens.append(("species", i))
                placed.add(i)
        tokens.append(("arrow", step))
        for i in after:
            if i not in placed:
                tokens.append(("species", i))
                placed.add(i)
    return tokens


def _pluses_between(sp: _Spacer, page: dict, left: geometry.Box, right: geometry.Box, used: set[str]) -> str | None:
    cy = (left[1] + left[3] + right[1] + right[3]) / 4
    for oid in page.get("order") or []:
        obj = sp.objects.get(oid)
        if oid in used or not isinstance(obj, dict) or obj.get("kind") != "plus":
            continue
        b = sp.box(oid)
        if b is None:
            continue
        x, y = geometry.centre(b)
        if left[2] - sp.bl * END_BONDS <= x <= right[0] + sp.bl * END_BONDS and abs(y - cy) <= 2.5 * sp.bl:
            return oid
    return None


def _followers(sp: _Spacer, step: dict, arrow_mid_y: float, taken: set[str]) -> tuple[list[str], list[str]]:
    above, below = [], []
    for oid in [*(step.get("agents") or []), *(step.get("conditions") or [])]:
        if not isinstance(oid, str) or oid in taken or sp.box(oid) is None:
            continue
        taken.add(oid)
        b = sp.box(oid)
        (above if (b[1] + b[3]) / 2 < arrow_mid_y else below).append(oid)
    return above, below


def stretch_length(sp: _Spacer, step: dict, current: float) -> float:
    widths = [sp.box(o)[2] - sp.box(o)[0] for o in [*(step.get("agents") or []), *(step.get("conditions") or [])]
              if isinstance(o, str) and sp.box(o) is not None]
    return max(current, max(widths, default=0.0) + 2 * CONDITION_PAD)


def _place_arrow(sp: _Spacer, step: dict, tail_x: float, cy: float, stretch: bool, taken: set[str]) -> float:
    arrow = sp.objects.get(step.get("arrow"))
    (tx, ty), (hx, hy) = direction(arrow)
    length = math.hypot(hx - tx, hy - ty)
    if stretch:
        length = stretch_length(sp, step, length)
    mid_old = ((tx + hx) / 2, (ty + hy) / 2)
    head_x = tail_x + length
    reversed_ends = (tx, ty) != (float(arrow["x1"]), float(arrow["y1"]))
    ends = {"x1": head_x, "y1": cy, "x2": tail_x, "y2": cy} if reversed_ends else {"x1": tail_x, "y1": cy, "x2": head_x, "y2": cy}
    for k, v in ends.items():
        if abs(float(arrow[k]) - v) > 1e-6:
            sp.ops.append({"op": "set", "path": ["objects", arrow["id"], k], "value": round(v, 3)})
    mid_new = ((tail_x + head_x) / 2, cy)
    above, below = _followers(sp, step, mid_old[1], taken)
    for group in (above, below):
        union = geometry.union([sp.box(o) for o in group])
        if union is None:
            continue
        dx = mid_new[0] - (union[0] + union[2]) / 2
        dy = mid_new[1] - mid_old[1]
        for o in group:
            sp.move(o, dx, dy)
    return head_x


def space_reaction(doc: dict, page: dict, reaction: dict, used: set[str], boxes: dict[str, geometry.Box] | None = None,
                   stretch: bool = True, wrap: float | None = None, wrap_mode: str = "dogleg") -> tuple[list[dict], dict]:
    sp = _Spacer(doc, boxes)
    bl = sp.bl
    steps = []
    for s in reaction.get("steps") or []:
        if not isinstance(s, dict) or not is_reaction_arrow(sp.objects.get(s.get("arrow"))):
            continue
        steps.append({**s, "_retro": sp.objects[s["arrow"]].get("type") == "retro"})
    if not steps:
        raise ReactionError("The reaction has no arrow to space around.")
    tokens = [t for t in _chain_tokens(steps) if t[0] == "arrow" or sp.box(t[1]) is not None]
    first_arrow = sp.objects[steps[0]["arrow"]]
    cy = (float(first_arrow["y1"]) + float(first_arrow["y2"])) / 2
    if tokens[0][0] == "species":
        x = sp.box(tokens[0][1])[0]
    else:
        x = min(float(first_arrow["x1"]), float(first_arrow["x2"])) - END_BONDS * bl
    taken: set[str] = {t[1] for t in tokens if t[0] == "species"}
    plus_used: set[str] = set()
    new_pluses: list[dict] = []
    plus_size = PLUS_BONDS * bl
    prev: tuple[str, object] | None = None
    prev_box: geometry.Box | None = None
    x_start = x
    species_h = max((sp.box(t[1])[3] - sp.box(t[1])[1] for t in tokens if t[0] == "species"), default=bl)
    follow_h = max((sp.box(o)[3] - sp.box(o)[1] for s in steps for o in [*(s.get("agents") or []), *(s.get("conditions") or [])]
                    if isinstance(o, str) and sp.box(o) is not None), default=0.0)
    pitch = species_h + 2 * follow_h + ROW_GAP_BONDS * bl
    rows = 1
    wrapped: list[dict] = []
    extra: list[dict] = []
    renamed: dict[str, dict[str, str]] = {}
    for n, (kind, item) in enumerate(tokens):
        if kind == "arrow":
            arrow = sp.objects[item["arrow"]]
            (tx, ty), (hx, hy) = direction(arrow)
            length = stretch_length(sp, item, math.hypot(hx - tx, hy - ty)) if stretch else math.hypot(hx - tx, hy - ty)
            ahead = next((t for t in tokens[n + 1:] if t[0] == "species"), None)
            ahead_w = (sp.box(ahead[1])[2] - sp.box(ahead[1])[0]) if ahead else 0.0
            if wrap and prev is not None and prev[0] == "species" and x + 2 * END_BONDS * bl + length + ahead_w > x_start + wrap:
                last = str(prev[1])
                lb = sp.box(last)
                cy += pitch
                rows += 1
                x = x_start
                obj = sp.objects.get(last)
                if wrap_mode == "repeat" and isinstance(obj, dict) and obj.get("kind") == "fragment":
                    clone = _claim(copy.deepcopy(obj), used)
                    ob = sp.boxes.get(last) or geometry.object_box(doc, last, sp.style)
                    _move(clone, x - ob[0], cy - (ob[1] + ob[3]) / 2)
                    extra.append(clone)
                    renamed.setdefault(item["id"], {})[last] = clone["id"]
                    x += ob[2] - ob[0]
                else:
                    lcx = (lb[0] + lb[2]) / 2
                    top_new = cy - species_h / 2 - follow_h
                    mid_y = (lb[3] + top_new) / 2
                    x -= END_BONDS * bl
                    pts = [[lcx, lb[3] + 0.3 * bl], [lcx, mid_y], [x, mid_y], [x, cy]]
                    extra.append({"id": fresh_id(used, "o"), "kind": "line", "points": [[round(p[0], 3), round(p[1], 3)] for p in pts]})
                wrapped.append(item)
            by_line = bool(extra) and extra[-1].get("kind") == "line" and bool(wrapped) and wrapped[-1] is item
            tail = x + (END_BONDS * bl if prev is not None and not by_line else 0.0)
            x = _place_arrow(sp, item, tail, cy, stretch, taken)
            prev, prev_box = (kind, item), None
            continue
        oid = str(item)
        b = sp.box(oid)
        if prev is not None and prev[0] == "species":
            plus = _pluses_between(sp, page, prev_box, b, plus_used)
            if plus is not None:
                plus_used.add(plus)
                pb = sp.box(plus)
                pw = pb[2] - pb[0]
                px, py = geometry.centre(pb)
                sp.move(plus, x + GAP_BONDS * bl + pw / 2 - px, cy - py)
                x += 2 * GAP_BONDS * bl + pw
            else:
                obj = {"id": fresh_id(used, "o"), "kind": "plus", "x": round(x + GAP_BONDS * bl + plus_size / 2, 3), "y": round(cy, 3), "symbol": "plus"}
                new_pluses.append(obj)
                x += 2 * GAP_BONDS * bl + plus_size
        elif prev is not None:
            x += END_BONDS * bl
        sp.move(oid, x - b[0], cy - (b[1] + b[3]) / 2)
        prev_box = b
        x = sp.box(oid)[2]
        prev = (kind, item)
    ops = sp.flush()
    order = ["pages", {"id": page["id"]}, "order"]
    for obj in new_pluses + extra:
        ops.append({"op": "set", "path": ["objects", obj["id"]], "value": obj})
        ops.append({"op": "ins", "path": order, "value": obj["id"]})
    for st in wrapped:
        path = ["pages", {"id": page["id"]}, "reactions", {"id": reaction["id"]}, "steps", {"id": st["id"]}]
        names = renamed.get(st["id"], {})
        for key in ("reactants", "products"):
            ids = [names.get(i, i) for i in st.get(key) or []]
            if ids != (st.get(key) or []):
                ops.append({"op": "set", "path": [*path, key], "value": ids})
        if not st.get("explicit"):
            ops.append({"op": "set", "path": [*path, "explicit"], "value": True})
    placed = {t[1] for t in tokens if t[0] == "species"}
    return ops, {"reaction": reaction.get("id"), "centre_y": round(cy, 3), "rows": rows, "wrapped": [s["id"] for s in wrapped],
                 "species": len(placed), "arrows": len(steps),
                 "pluses_added": [o["id"] for o in new_pluses], "pluses_moved": sorted(plus_used),
                 "gap": round(GAP_BONDS * bl, 3), "arrow_gap": round(END_BONDS * bl, 3)}


def stretch_ops(doc: dict, page: dict, steps: list[dict], boxes: dict[str, geometry.Box] | None = None) -> tuple[list[dict], list[dict]]:
    sp = _Spacer(doc, boxes)
    done: list[dict] = []
    for step in steps:
        arrow = sp.objects.get(step.get("arrow"))
        if not is_reaction_arrow(arrow) or arrow.get("bend"):
            continue
        (tx, ty), (hx, hy) = sp.arrow_ends(arrow)
        length = math.hypot(hx - tx, hy - ty)
        want = stretch_length(sp, step, length)
        if length <= 0 or want - length < 0.05:
            continue
        grow = want - length
        ux, uy = (hx - tx) / length, (hy - ty) / length
        frame = geometry.Frame((tx, ty), (hx, hy))
        followers = {o for o in [*(step.get("agents") or []), *(step.get("conditions") or [])] if isinstance(o, str)}
        for oid in page.get("order") or []:
            if oid == arrow["id"] or oid in followers or not isinstance(oid, str):
                continue
            b = sp.box(oid)
            if b is None:
                continue
            s0, _, t0, t1 = frame.project(b)
            if s0 >= length - END_BONDS * sp.bl and t1 >= -2.5 * sp.bl and t0 <= 2.5 * sp.bl:
                sp.move(oid, ux * grow, uy * grow)
                if oid in sp.head_ext or (sp.objects.get(oid) or {}).get("kind") == "arrow":
                    sp.head_ext.setdefault(oid, (0.0, 0.0))
        ex, ey = sp.head_ext.get(arrow["id"], (0.0, 0.0))
        sp.head_ext[arrow["id"]] = (ex + ux * grow, ey + uy * grow)
        for oid in followers:
            if sp.box(oid) is not None:
                sp.move(oid, ux * grow / 2, uy * grow / 2)
        done.append({"step": step.get("id"), "arrow": arrow["id"], "from": round(length, 3), "to": round(want, 3)})
    return sp.flush(), done


STEP_LABEL = re.compile(r"^\(([a-z]{1,2})\)$")


def _letter(n: int) -> str:
    return chr(97 + n) if n < 26 else chr(96 + n // 26) + chr(97 + n % 26)


def _plain(obj: dict) -> str:
    return "".join(str(r.get("t") or "") for r in obj.get("runs") or [] if isinstance(r, dict)).strip()


def footnote_ops(doc: dict, page: dict, reaction: dict, used: set[str]) -> tuple[list[dict], dict]:
    objects = doc.get("objects") or {}
    style = model.resolve_style(doc)
    bl = float(style.get("bond_length") or DEFAULT_BOND_LENGTH)
    steps = [(n, s) for n, s in enumerate(reaction.get("steps") or []) if isinstance(s, dict) and is_reaction_arrow(objects.get(s.get("arrow")))]
    if not steps:
        raise ReactionError("The reaction has no arrow to number.")
    order = ["pages", {"id": page["id"]}, "order"]
    ops: list[dict] = []
    lines: list[list[dict]] = []
    ids = [i for _, s in steps for k in ("reactants", "products", "agents", "conditions") for i in s.get(k) or [] if isinstance(i, str)]
    ids += [s["arrow"] for _, s in steps]
    scheme_box = geometry.union([geometry.object_box(doc, i, style) for i in ids])
    labels: list[str] = []
    for k, (n, step) in enumerate(steps):
        letter = _letter(k)
        texts = [objects[i] for i in step.get("conditions") or [] if isinstance(objects.get(i), dict) and objects[i].get("kind") == "text"]
        old_label = next((t for t in texts if STEP_LABEL.match(_plain(t))), None)
        notes = [t for t in texts if t is not old_label]
        runs: list[dict] = [{"t": f"({letter}) "}]
        for m, t in enumerate(notes):
            if m:
                runs.append({"t": ", "})
            runs += [dict(r) for r in t.get("runs") or [] if isinstance(r, dict) and str(r.get("t") or "").strip("\n")]
        if notes:
            lines.append(runs)
        arrow = objects[step["arrow"]]
        (tx, ty), (hx, hy) = direction(arrow)
        mid = ((tx + hx) / 2, (ty + hy) / 2)
        above = [geometry.object_box(doc, a, style) for a in step.get("agents") or [] if isinstance(a, str)]
        above = [b for b in above if b is not None and (b[1] + b[3]) / 2 < mid[1]]
        top = min([b[1] for b in above] + [mid[1]]) - 0.3 * bl
        size = float((style.get("caption_font") or {}).get("size") or 10)
        label_y = round(top - size * 1.2, 3)
        path = ["pages", {"id": page["id"]}, "reactions", {"id": reaction["id"]}, "steps", {"id": step["id"]}, "conditions"]
        if old_label is not None:
            label_id = old_label["id"]
            if _plain(old_label) != f"({letter})":
                ops.append({"op": "set", "path": ["objects", label_id, "runs"], "value": [{"t": f"({letter})"}]})
        else:
            label_id = fresh_id(used, "o")
            ops.append({"op": "set", "path": ["objects", label_id], "value": {"id": label_id, "kind": "text", "x": round(min(tx, hx), 3), "y": label_y, "w": round(max(abs(hx - tx), bl), 3), "align": "c", "runs": [{"t": f"({letter})"}]}})
            ops.append({"op": "ins", "path": order, "value": label_id})
        for t in notes:
            ops.append({"op": "set", "path": ["objects", t["id"]]})
            ops.append({"op": "del", "path": order, "id": t["id"]})
        if [label_id] != (step.get("conditions") or []):
            ops.append({"op": "set", "path": path, "value": [label_id]})
        labels.append(label_id)
    note_id = None
    if lines:
        runs: list[dict] = []
        for m, line in enumerate(lines):
            if m:
                runs.append({"t": "\n"})
            runs += line
        arrow_y = max(max(direction(objects[s["arrow"]])[0][1], direction(objects[s["arrow"]])[1][1]) for _, s in steps)
        y = max(scheme_box[3] + bl, arrow_y + 2 * bl) if scheme_box else arrow_y + 2 * bl
        x = scheme_box[0] if scheme_box else float(page.get("margins", 36))
        note_id = fresh_id(used, "o")
        ops.append({"op": "set", "path": ["objects", note_id], "value": {"id": note_id, "kind": "text", "x": round(x, 3), "y": round(y, 3), "runs": runs}})
        ops.append({"op": "ins", "path": order, "value": note_id})
    return ops, {"reaction": reaction.get("id"), "steps": len(steps), "labels": labels, "footnote": note_id, "moved": sum(1 for _ in lines)}


def free_origin(doc: dict, page: dict) -> tuple[float, float]:
    style = model.resolve_style(doc)
    margin = float(page.get("margins", 36))
    box = geometry.union([geometry.object_box(doc, oid, style) for oid in page.get("order") or [] if isinstance(oid, str)])
    if box is None:
        return (margin, margin)
    return (margin, round(box[3] + ROW_GAP_BONDS * float(style.get("bond_length") or DEFAULT_BOND_LENGTH), 3))


def insert_ops(doc: dict, page: dict, text: str, fmt: str | None = None, origin: tuple[float, float] | None = None) -> tuple[list[dict], dict]:
    bl = float(model.resolve_style(doc).get("bond_length") or DEFAULT_BOND_LENGTH)
    found = parse(text, fmt, bl, origin or free_origin(doc, page), used_ids(doc))
    ops: list[dict] = []
    order = ["pages", {"id": page["id"]}, "order"]
    for obj in found["objects"]:
        ops.append({"op": "set", "path": ["objects", obj["id"]], "value": obj})
        ops.append({"op": "ins", "path": order, "value": obj["id"]})
    if isinstance(page.get("reactions"), list):
        ops.append({"op": "ins", "path": ["pages", {"id": page["id"]}, "reactions"], "value": found["reaction"]})
    else:
        ops.append({"op": "set", "path": ["pages", {"id": page["id"]}, "reactions"], "value": [found["reaction"]]})
    return ops, found
