import math

from app.services import model
from app.services.chem import DEFAULT_BOND_LENGTH, geometry, ids, io, perceive, warning
from app.services.chem.reactions import ReactionError, fresh_id, used_ids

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
        note["x"] = round((tail + head) / 2, 3)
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
            for n, f in enumerate(reactants):
                if n:
                    x += GAP_BONDS * bl
                    objects.append({"id": fresh_id(used, "o"), "kind": "plus", "x": round(x + PLUS_BONDS * bl / 2, 3), "y": round(cy, 3), "symbol": "plus"})
                    x += PLUS_BONDS * bl + GAP_BONDS * bl
                if f["id"] not in placed:
                    x = p.put(f, x, cy)
                    objects.append(f)
                    placed.add(f["id"])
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
            note["x"] = round((tail + head) / 2, 3)
            objects.append(note)
        x = head + END_BONDS * bl
        for n, f in enumerate(products):
            if n:
                x += GAP_BONDS * bl
                objects.append({"id": fresh_id(used, "o"), "kind": "plus", "x": round(x + PLUS_BONDS * bl / 2, 3), "y": round(cy, 3), "symbol": "plus"})
                x += PLUS_BONDS * bl + GAP_BONDS * bl
            if f["id"] not in placed:
                x = p.put(f, x, cy)
                objects.append(f)
                placed.add(f["id"])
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
