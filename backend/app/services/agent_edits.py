import copy
import math
import re
import statistics

from app.services import model
from app.services.chem import DEFAULT_BOND_LENGTH, geometry
from app.services.chem.reactions import fresh_id, used_ids
from app.services.ops import atom_path, bond_path, object_path, page_path

LIST_ATOMS = "get_atoms lists the atoms and bonds with their ids"
ORDER_NAMES = {"single": 1, "double": 2, "triple": 3, "quadruple": 4, "aromatic": 1.5}
BOND_STEREO = ("none", "wedge", "hash", "hollow", "wavy", "either")
WEDGES = ("wedge", "hash", "hollow")
CHAIN_ANGLE = 120.0
START_ANGLE = 30.0
SWEEP_STEP = 15.0
CROWDED = 0.75
LABEL_H = re.compile(r"^(?:H\d*(?=[A-Z]))?([A-Z][a-z]?)(H\d*)?$")
Point = tuple[float, float]


class EditError(ValueError):
    pass


def _num(v: object) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def _r(v: float) -> float:
    return round(float(v), 3)


def fragments(doc: dict) -> dict[str, dict]:
    return {k: o for k, o in (doc.get("objects") or {}).items() if isinstance(o, dict) and o.get("kind") == "fragment"}


def fragment(doc: dict, fid: str) -> dict:
    obj = (doc.get("objects") or {}).get(fid)
    if not isinstance(obj, dict):
        raise EditError(f"The drawing has no object {fid}; {LIST_ATOMS} and their fragments.")
    if obj.get("kind") != "fragment":
        raise EditError(f"{fid} is a {obj.get('kind')} object, not a fragment of atoms; {LIST_ATOMS} and their fragments.")
    return obj


def locate_atom(doc: dict, aid: str, fid: str | None = None) -> tuple[dict, dict]:
    aid = str(aid or "").strip()
    if not aid:
        raise EditError(f"Give an atom id; {LIST_ATOMS}.")
    if fid:
        frag = fragment(doc, fid)
        atom = (frag.get("atoms") or {}).get(aid)
        if atom is None:
            raise EditError(f"Atom {aid} is not in fragment {fid}; {LIST_ATOMS}.")
        return frag, atom
    for frag in fragments(doc).values():
        if aid in (frag.get("atoms") or {}):
            return frag, frag["atoms"][aid]
    raise EditError(f"The drawing has no atom {aid}; {LIST_ATOMS}.")


def locate_bond(doc: dict, bid: str) -> tuple[dict, dict]:
    bid = str(bid or "").strip()
    for frag in fragments(doc).values():
        if bid in (frag.get("bonds") or {}):
            return frag, frag["bonds"][bid]
    raise EditError(f"The drawing has no bond {bid}; {LIST_ATOMS}.")


def parents(doc: dict) -> dict[str, str]:
    out: dict[str, str] = {}
    for oid, o in (doc.get("objects") or {}).items():
        if isinstance(o, dict) and o.get("kind") == "group":
            for c in o.get("children") or []:
                if isinstance(c, str):
                    out[c] = oid
    return out


def page_of(doc: dict, oid: str) -> dict:
    up = parents(doc)
    seen = 0
    while oid in up and seen < 64:
        oid, seen = up[oid], seen + 1
    for p in doc.get("pages") or []:
        if isinstance(p, dict) and oid in (p.get("order") or []):
            return p
    raise EditError(f"{oid} is not on any page of the drawing; get_context lists the drawings.")


def first_page(doc: dict, page_id: str | None = None) -> dict:
    pages = [p for p in doc.get("pages") or [] if isinstance(p, dict)]
    if not pages:
        raise EditError("The drawing has no page. Open another drawing (get_context lists them).")
    if not page_id:
        return pages[0]
    for p in pages:
        if p.get("id") == page_id:
            return p
    raise EditError(f"The drawing has no page {page_id}; get_context lists the drawings, get_structure their pages.")


def bond_length(doc: dict, frag: dict | None = None) -> float:
    atoms = (frag or {}).get("atoms") or {}
    lengths = []
    for b in ((frag or {}).get("bonds") or {}).values():
        p, q = atoms.get(b.get("a")), atoms.get(b.get("b"))
        if p and q:
            d = math.hypot(p["x"] - q["x"], p["y"] - q["y"])
            if d > 1e-6:
                lengths.append(d)
    if lengths:
        return statistics.median(lengths)
    return float(model.resolve_style(doc, frag).get("bond_length") or DEFAULT_BOND_LENGTH)


def element_of(value: object) -> str:
    text = str(value or "").strip()
    if text in model.SPECIAL_ELEMENTS:
        return text
    sym = text[:1].upper() + text[1:].lower()
    if sym not in model.ELEMENTS:
        raise EditError(f"{text or 'element'} is not an element symbol; give one such as C, N, O, Cl or Br (or * for any atom).")
    return sym


def order_of(value: object) -> object:
    if value is None:
        return 1
    if isinstance(value, str):
        key = value.strip().lower()
        if key in ORDER_NAMES:
            return ORDER_NAMES[key]
        if key in model.BOND_ORDERS:
            return key
        try:
            value = float(key)
        except ValueError:
            pass
    if _num(value):
        v = int(value) if float(value).is_integer() else float(value)
        if v in model.BOND_ORDERS:
            return v
    raise EditError("order is 1, 2, 3, 4 or 1.5 (aromatic), a name (single, double, triple, aromatic), or dative, zero, hydrogen or ionic.")


def valence_of(order: object) -> int:
    return int(order) if _num(order) else 0


def stereo_of(value: object) -> str:
    text = str(value or "none").strip().lower()
    if text not in BOND_STEREO:
        raise EditError("stereo is none, wedge (solid, narrow end at atom1), hash (hashed, narrow end at atom1), hollow, wavy or either.")
    return text


def charge_of(value: object) -> int:
    if isinstance(value, str):
        text = value.strip()
        if text in ("+", "-"):
            text += "1"
        if text.endswith(("+", "-")) and text[:-1].isdigit():
            text = text[-1] + text[:-1]
        try:
            value = int(text)
        except ValueError:
            pass
    if not _num(value) or not float(value).is_integer() or not -15 <= value <= 15:
        raise EditError("charge is a whole number from -15 to 15, such as -1, 0 or 1.")
    return int(value)


def page_atoms(doc: dict, page: dict) -> list[tuple[str, Point]]:
    out = []
    up = parents(doc)
    for fid, frag in fragments(doc).items():
        top, seen = fid, 0
        while top in up and seen < 64:
            top, seen = up[top], seen + 1
        if top not in (page.get("order") or []):
            continue
        out.extend((aid, (a["x"], a["y"])) for aid, a in (frag.get("atoms") or {}).items() if _num(a.get("x")) and _num(a.get("y")))
    return out


def _angle(dx: float, dy: float) -> float:
    return math.degrees(math.atan2(-dy, dx)) % 360.0


def _at(p: Point, angle: float, length: float) -> Point:
    t = math.radians(angle)
    return (p[0] + length * math.cos(t), p[1] - length * math.sin(t))


def _linear(frag: dict, aid: str, order: object) -> bool:
    bonds = [b for b in (frag.get("bonds") or {}).values() if aid in (b.get("a"), b.get("b"))]
    if len(bonds) != 1:
        return False
    other = bonds[0].get("order", 1)
    return order == 3 or other == 3 or (order == 2 and other == 2)


def free_angle(doc: dict, frag: dict, aid: str, order: object, length: float) -> float:
    atoms = frag.get("atoms") or {}
    atom = atoms[aid]
    here = (atom["x"], atom["y"])
    nbrs = [b["b"] if b.get("a") == aid else b["a"] for b in (frag.get("bonds") or {}).values() if aid in (b.get("a"), b.get("b"))]
    angles = sorted(_angle(atoms[n]["x"] - here[0], atoms[n]["y"] - here[1]) for n in nbrs if n in atoms)
    if not angles:
        ideal = [START_ANGLE]
    elif len(angles) == 1:
        ideal = [angles[0] + 180.0] if _linear(frag, aid, order) else [angles[0] + CHAIN_ANGLE, angles[0] - CHAIN_ANGLE]
    else:
        gaps = [((angles[(i + 1) % len(angles)] - a) % 360.0 or 360.0, a) for i, a in enumerate(angles)]
        widest = max(g for g, _ in gaps)
        ideal = [a + g / 2 for g, a in gaps if g >= widest - 1e-6]
    others = [p for k, p in page_atoms(doc, page_of(doc, frag["id"])) if k != aid]

    def room(angle: float) -> tuple[float, float]:
        p = _at(here, angle, length)
        near = min((math.hypot(p[0] - q[0], p[1] - q[1]) for q in others), default=math.inf)
        return (round(min(near, 3 * length) / length, 2), round(abs(math.cos(math.radians(angle))), 3))

    best = max((a % 360.0 for a in ideal), key=room)
    if room(best)[0] >= CROWDED:
        return best
    sweep = [i * SWEEP_STEP for i in range(int(360 / SWEEP_STEP))]
    return max([best] + sweep, key=room)


def _room_ops(frag: dict, aid: str, gained: int) -> list[dict]:
    atom = frag["atoms"][aid]
    ops: list[dict] = []
    if gained <= 0:
        return ops
    h = atom.get("hydrogens")
    if isinstance(h, int) and not isinstance(h, bool):
        left = h - gained
        ops.append({"op": "set", "path": atom_path(frag["id"], aid, "hydrogens"), **({"value": left} if left > 0 else {})})
    label = atom.get("label")
    found = LABEL_H.match(label) if isinstance(label, str) else None
    if found and found.group(1) == atom.get("element") and not atom.get("expansion"):
        ops.append({"op": "set", "path": atom_path(frag["id"], aid, "label")})
    return ops


def _bond_record(bid: str, a: str, b: str, order: object, stereo: str) -> dict:
    rec = {"id": bid, "a": a, "b": b, "order": order}
    if stereo != "none":
        rec["stereo"] = stereo
    return rec


def _new_fragment_ops(doc: dict, page: dict, fid: str, atom: dict) -> list[dict]:
    frag = {"id": fid, "kind": "fragment", "atoms": {atom["id"]: atom}, "bonds": {}}
    return [{"op": "set", "path": object_path(fid), "value": frag}, {"op": "ins", "path": page_path(page["id"], "order"), "value": fid}]


def _spot(doc: dict, page: dict, frag: dict | None, length: float) -> Point:
    style = model.resolve_style(doc)
    if frag is not None:
        box = geometry.fragment_box(frag, style)
        if box is not None:
            return (box[2] + length, (box[1] + box[3]) / 2)
    from app.services.chem import scheme
    x, y = scheme.free_origin(doc, page)
    return (x + length, y + length)


def add_atom(doc: dict, args: dict) -> tuple[list[dict], dict]:
    element = element_of(args.get("element"))
    order = order_of(args.get("order"))
    fid = str(args.get("fragment") or "").strip() or None
    target = str(args.get("bond_to") or "").strip() or None
    has_xy = _num(args.get("x")) and _num(args.get("y"))
    if (args.get("x") is None) != (args.get("y") is None) or (args.get("x") is not None and not has_xy):
        raise EditError("Give both x and y in points (page coordinates, y down), or neither to let FormChem place the atom.")
    used = used_ids(doc)
    aid = fresh_id(used, "a")
    ops: list[dict] = []
    info: dict = {"atom": aid, "element": element}
    if target:
        frag, other = locate_atom(doc, target, fid)
        length = bond_length(doc, frag)
        if has_xy:
            x, y = float(args["x"]), float(args["y"])
        else:
            x, y = _at((other["x"], other["y"]), free_angle(doc, frag, target, order, length), length)
        bid = fresh_id(used, "b")
        ops.append({"op": "set", "path": atom_path(frag["id"], aid), "value": {"id": aid, "element": element, "x": _r(x), "y": _r(y)}})
        ops.append({"op": "set", "path": bond_path(frag["id"], bid), "value": _bond_record(bid, target, aid, order, "none")})
        ops.extend(_room_ops(frag, target, valence_of(order)))
        info.update({"fragment": frag["id"], "bond": bid, "bond_to": target, "order": order, "new_fragment": False})
        return ops, info
    frag = fragment(doc, fid) if fid else None
    page = page_of(doc, fid) if fid else first_page(doc, str(args.get("page") or "") or None)
    length = bond_length(doc, frag)
    x, y = (float(args["x"]), float(args["y"])) if has_xy else _spot(doc, page, frag, length)
    atom = {"id": aid, "element": element, "x": _r(x), "y": _r(y)}
    if frag is not None:
        ops.append({"op": "set", "path": atom_path(frag["id"], aid), "value": atom})
        info.update({"fragment": frag["id"], "new_fragment": False})
    else:
        fid = fresh_id(used, "f")
        ops.extend(_new_fragment_ops(doc, page, fid, atom))
        info.update({"fragment": fid, "new_fragment": True, "page": page["id"]})
    return ops, info


def _referenced(doc: dict, oid: str) -> bool:
    stack: list = [(k, v) for k, v in doc.items() if k not in ("objects", "pages")]
    for p in doc.get("pages") or []:
        if isinstance(p, dict):
            stack.extend((k, v) for k, v in p.items() if k not in ("order", "id"))
    for k, o in (doc.get("objects") or {}).items():
        if k != oid and isinstance(o, dict):
            stack.extend((kk, v) for kk, v in o.items() if not (o.get("kind") == "group" and kk == "children"))
    while stack:
        key, node = stack.pop()
        if node == oid or key == oid:
            return True
        if isinstance(node, dict):
            stack.extend(node.items())
        elif isinstance(node, list):
            stack.extend((None, v) for v in node)
    return False


def merge_ops(doc: dict, keep: dict, gone: dict) -> list[dict]:
    if gone.get("rgroups"):
        raise EditError(f"{gone['id']} holds R-group definitions, so it cannot be joined to {keep['id']}; bond atoms that are already in one fragment.")
    ops: list[dict] = []
    for aid, atom in (gone.get("atoms") or {}).items():
        ops.append({"op": "set", "path": atom_path(keep["id"], aid), "value": atom})
    for bid, bond in (gone.get("bonds") or {}).items():
        ops.append({"op": "set", "path": bond_path(keep["id"], bid), "value": bond})
    if gone.get("stereo_groups"):
        ops.append({"op": "set", "path": object_path(keep["id"], "stereo_groups"), "value": list(keep.get("stereo_groups") or []) + list(gone["stereo_groups"])})
    return ops + remove_objects_ops(doc, [gone["id"]])


def add_bond(doc: dict, args: dict) -> tuple[list[dict], dict]:
    a1 = str(args.get("atom1") or "").strip()
    a2 = str(args.get("atom2") or "").strip()
    if not a1 or not a2:
        raise EditError(f"Give atom1 and atom2, two atom ids; {LIST_ATOMS}.")
    if a1 == a2:
        raise EditError("atom1 and atom2 are the same atom; a bond joins two different atoms.")
    order = order_of(args.get("order"))
    stereo = stereo_of(args.get("stereo"))
    f1, _ = locate_atom(doc, a1)
    f2, _ = locate_atom(doc, a2)
    ops: list[dict] = []
    info: dict = {"atom1": a1, "atom2": a2, "order": order, "stereo": stereo}
    if f1["id"] == f2["id"]:
        for b in (f1.get("bonds") or {}).values():
            if {b.get("a"), b.get("b")} != {a1, a2}:
                continue
            path = lambda *k: bond_path(f1["id"], b["id"], *k)
            if stereo in WEDGES and b["a"] != a1:
                ops += [{"op": "set", "path": path("a"), "value": a1}, {"op": "set", "path": path("b"), "value": a2}]
            if b.get("order", 1) != order:
                ops.append({"op": "set", "path": path("order"), "value": order})
                ops.extend(_room_ops(f1, a1, valence_of(order) - valence_of(b.get("order", 1))))
                ops.extend(_room_ops(f1, a2, valence_of(order) - valence_of(b.get("order", 1))))
            if (b.get("stereo") or "none") != stereo:
                ops.append({"op": "set", "path": path("stereo"), **({"value": stereo} if stereo != "none" else {})})
            info.update({"fragment": f1["id"], "bond": b["id"], "existing": True})
            return ops, info
        keep = f1
    else:
        one, two = _referenced(doc, f1["id"]), _referenced(doc, f2["id"])
        if one and two:
            raise EditError(f"{a1} and {a2} sit in fragments {f1['id']} and {f2['id']}, which both take part in a scheme (a reaction step, caption or arrow names them), "
                            "so they cannot be joined; bond atoms of one fragment, or delete and redraw one side.")
        keep, gone = (f2, f1) if two and not one else (f1, f2)
        ops.extend(merge_ops(doc, keep, gone))
        info["merged"] = gone["id"]
    bid = fresh_id(used_ids(doc), "b")
    ops.append({"op": "set", "path": bond_path(keep["id"], bid), "value": _bond_record(bid, a1, a2, order, stereo)})
    for aid in (a1, a2):
        owner = f1 if aid in (f1.get("atoms") or {}) else f2
        ops.extend({**op, "path": atom_path(keep["id"], aid, *op["path"][4:])} for op in _room_ops(owner, aid, valence_of(order)))
    info.update({"fragment": keep["id"], "bond": bid, "existing": False})
    return ops, info


def _field_ops(frag: dict, atom: dict, change: dict) -> list[dict]:
    ops = []
    for key, value in change.items():
        if atom.get(key) == value or (value is None and key not in atom):
            continue
        ops.append({"op": "set", "path": atom_path(frag["id"], atom["id"], key), **({"value": value} if value is not None else {})})
    return ops


def set_charge(doc: dict, args: dict) -> tuple[list[dict], dict]:
    frag, atom = locate_atom(doc, args.get("atom"), str(args.get("fragment") or "") or None)
    charge = charge_of(args.get("charge"))
    ops = _field_ops(frag, atom, {"charge": charge or None})
    return ops, {"fragment": frag["id"], "atom": atom["id"], "charge": charge, "was": atom.get("charge", 0)}


def isotope_of(value: object) -> int | None:
    if value in (None, 0, "", "natural"):
        return None
    if not _num(value) or not float(value).is_integer() or not 1 <= value <= 300:
        raise EditError("isotope is a mass number from 1 to 300, or 0 for natural abundance.")
    return int(value)


def set_atom(doc: dict, args: dict) -> tuple[list[dict], dict]:
    frag, atom = locate_atom(doc, args.get("atom"), str(args.get("fragment") or "") or None)
    change: dict = {}
    if args.get("element") is not None:
        element = element_of(args.get("element"))
        if element == "R#":
            raise EditError("Set an R-group with the window's define-rgroup command; set_atom takes element symbols and * only.")
        if element != atom.get("element"):
            change.update({"element": element, "label": None, "hydrogens": None, "isotope": None, "expansion": None, "generic": None})
    if "isotope" in args:
        change["isotope"] = isotope_of(args.get("isotope"))
    if "label" in args:
        label = str(args.get("label") or "").strip()
        if len(label) > 40:
            raise EditError("label is short text shown for the atom, at most 40 characters, such as OH, D or CO2Me; an empty label shows the element.")
        change["label"] = label or None
    if args.get("radical") is not None:
        radical = str(args.get("radical")).strip().lower()
        if radical not in model.RADICALS:
            raise EditError("radical is none, doublet (one dot), singlet or triplet.")
        change["radical"] = None if radical == "none" else radical
    if not change:
        raise EditError("Give at least one of element, isotope, label or radical to change; set_charge changes the charge.")
    ops = _field_ops(frag, atom, change)
    return ops, {"fragment": frag["id"], "atom": atom["id"], "changed": [op["path"][-1] for op in ops]}


def id_list(value: object, name: str = "ids") -> list[str]:
    if isinstance(value, str):
        value = [value]
    if not isinstance(value, list) or not value or not all(isinstance(v, str) and v.strip() for v in value):
        raise EditError(f"{name} is a list of ids (atoms, bonds or objects); {LIST_ATOMS}, get_context the drawings.")
    return list(dict.fromkeys(v.strip() for v in value))


def sort_ids(doc: dict, ids: list[str]) -> tuple[dict[str, list[str]], dict[str, list[str]], list[str]]:
    objects = doc.get("objects") or {}
    atoms: dict[str, list[str]] = {}
    bonds: dict[str, list[str]] = {}
    whole: list[str] = []
    frags = fragments(doc)
    missing = []
    for i in ids:
        if i in objects:
            whole.append(i)
            continue
        found = next((("a", fid) for fid, f in frags.items() if i in (f.get("atoms") or {})), None) or \
            next((("b", fid) for fid, f in frags.items() if i in (f.get("bonds") or {})), None)
        if found is None:
            missing.append(i)
        elif found[0] == "a":
            atoms.setdefault(found[1], []).append(i)
        else:
            bonds.setdefault(found[1], []).append(i)
    if missing:
        raise EditError(f"The drawing has no atom, bond or object {', '.join(missing[:6])}; {LIST_ATOMS}, get_structure the objects.")
    return atoms, bonds, whole


def remove_objects_ops(doc: dict, ids: list[str]) -> list[dict]:
    objects = doc.get("objects") or {}
    up = parents(doc)
    gone: set[str] = set()

    def down(oid: str, depth: int = 0) -> None:
        if oid in gone or oid not in objects or depth > 64:
            return
        gone.add(oid)
        o = objects[oid]
        if isinstance(o, dict) and o.get("kind") == "group":
            for c in o.get("children") or []:
                down(c, depth + 1)

    for oid in ids:
        down(oid)
    grew = True
    while grew:
        grew = False
        for oid, o in objects.items():
            if oid not in gone and isinstance(o, dict) and o.get("kind") == "group" and all(c in gone for c in o.get("children") or []):
                gone.add(oid)
                grew = True
    ops: list[dict] = []
    for oid in sorted(gone):
        if oid in up:
            if up[oid] not in gone:
                ops.append({"op": "del", "path": object_path(up[oid], "children"), "id": oid})
            continue
        page = next((p for p in doc.get("pages") or [] if isinstance(p, dict) and oid in (p.get("order") or [])), None)
        if page is not None:
            ops.append({"op": "del", "path": page_path(page["id"], "order"), "id": oid})
    ops.extend({"op": "set", "path": object_path(oid)} for oid in sorted(gone))
    return ops


def delete(doc: dict, args: dict) -> tuple[list[dict], dict]:
    atoms, bonds, whole = sort_ids(doc, id_list(args.get("ids")))
    ops: list[dict] = []
    emptied: list[str] = []
    for fid in sorted(set(atoms) | set(bonds)):
        if fid in whole:
            continue
        frag = fragment(doc, fid)
        drop = [a for a in atoms.get(fid, []) if a in frag["atoms"]]
        if drop and len(drop) == len(frag["atoms"]):
            emptied.append(fid)
            continue
        gone = set(drop)
        for bid in bonds.get(fid, []):
            b = frag["bonds"][bid]
            if b["a"] not in gone and b["b"] not in gone:
                ops.append({"op": "set", "path": bond_path(fid, bid)})
        ops.extend({"op": "set", "path": bond_path(fid, b["id"])} for b in frag["bonds"].values() if b["a"] in gone or b["b"] in gone)
        ops.extend({"op": "set", "path": atom_path(fid, a)} for a in drop)
    ops.extend(remove_objects_ops(doc, whole + emptied))
    touched = sorted((set(atoms) | set(bonds)) - set(whole) - set(emptied))
    return ops, {"atoms": sum(len(v) for v in atoms.values()), "bonds": sum(len(v) for v in bonds.values()), "objects": whole + emptied, "fragments": touched}


class Target:
    def __init__(self, doc: dict, ids: list[str]):
        atoms, bonds, whole = sort_ids(doc, ids)
        for fid, bids in bonds.items():
            frag = fragment(doc, fid)
            for bid in bids:
                atoms.setdefault(fid, []).extend((frag["bonds"][bid]["a"], frag["bonds"][bid]["b"]))
        self.doc = doc
        self.objects = [o for o in whole]
        self.atoms = {fid: list(dict.fromkeys(a)) for fid, a in atoms.items() if fid not in whole}
        self.style = model.resolve_style(doc)

    def box(self) -> geometry.Box | None:
        boxes = [geometry.object_box(self.doc, oid, self.style) for oid in self.objects]
        for fid, aids in self.atoms.items():
            pts = [(fragment(self.doc, fid)["atoms"][a]["x"], fragment(self.doc, fid)["atoms"][a]["y"]) for a in aids]
            boxes.append((min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts)))
        return geometry.union(boxes)

    def fragment_ids(self) -> list[str]:
        out = list(self.atoms)

        def walk(oid: str, depth: int = 0) -> None:
            o = (self.doc.get("objects") or {}).get(oid)
            if not isinstance(o, dict) or depth > 64:
                return
            if o.get("kind") == "fragment":
                out.append(oid)
            elif o.get("kind") == "group":
                for c in o.get("children") or []:
                    walk(c, depth + 1)

        for oid in self.objects:
            walk(oid)
        return list(dict.fromkeys(out))

    def median_bond(self) -> float | None:
        lengths = []
        for fid in self.fragment_ids():
            frag = fragment(self.doc, fid)
            chosen = set(self.atoms.get(fid) or frag["atoms"])
            for b in frag["bonds"].values():
                if b["a"] in chosen and b["b"] in chosen:
                    p, q = frag["atoms"][b["a"]], frag["atoms"][b["b"]]
                    lengths.append(math.hypot(p["x"] - q["x"], p["y"] - q["y"]))
        return statistics.median(lengths) if lengths else None


LABEL_KEYS = ("line_width", "bold_width", "hash_spacing", "margin_width", "bond_spacing_abs")


def _restyle(doc: dict, obj: dict, k: float, labels: bool) -> list[dict]:
    own = model.resolve_style(doc, obj)
    plain = model.resolve_style(doc)
    keys = (["bond_length"] if obj.get("kind") == "fragment" else []) + (list(LABEL_KEYS) if labels and obj.get("kind") == "fragment" else [])
    font = "label_font" if obj.get("kind") == "fragment" else "caption_font" if obj.get("kind") in ("text", "caption") else None
    nxt = dict(obj.get("style") or {})
    for key in keys:
        if not _num(own.get(key)):
            continue
        v = round(own[key] * k, 2)
        if _num(plain.get(key)) and abs(v - plain[key]) < 0.006:
            nxt.pop(key, None)
        else:
            nxt[key] = v
    if labels and font and isinstance(own.get(font), dict):
        size = round(float(own[font].get("size") or 10) * k, 2)
        if abs(size - float((plain.get(font) or {}).get("size") or 10)) < 0.006 and own[font].get("family") == (plain.get(font) or {}).get("family"):
            nxt.pop(font, None)
        else:
            nxt[font] = {**own[font], "size": size}
    if nxt == (obj.get("style") or {}):
        return []
    return [{"op": "set", "path": object_path(obj["id"], "style"), **({"value": nxt} if nxt else {})}]


def _object_ops(doc: dict, oid: str, f, k: float, labels: bool, ops: list[dict], depth: int = 0) -> None:
    obj = (doc.get("objects") or {}).get(oid)
    if not isinstance(obj, dict) or depth > 64:
        return
    kind = obj.get("kind")
    put = lambda key, value: ops.append({"op": "set", "path": object_path(oid, key), "value": value})
    if kind == "fragment":
        for aid, a in (obj.get("atoms") or {}).items():
            x, y = f((a["x"], a["y"]))
            ops += [{"op": "set", "path": atom_path(oid, aid, "x"), "value": _r(x)}, {"op": "set", "path": atom_path(oid, aid, "y"), "value": _r(y)}]
    elif kind == "group":
        for c in obj.get("children") or []:
            _object_ops(doc, c, f, k, labels, ops, depth + 1)
        return
    elif kind == "arrow" and geometry.arrow_points(obj):
        for xk, yk in (("x1", "y1"), ("x2", "y2")):
            x, y = f((obj[xk], obj[yk]))
            put(xk, _r(x))
            put(yk, _r(y))
        if labels and k != 1:
            for key in ("head_length", "head_width", "line_width"):
                if _num(obj.get(key)):
                    put(key, round(obj[key] * k, 2))
    elif kind in ("plus", "orbital") and _num(obj.get("x")) and _num(obj.get("y")):
        x, y = f((obj["x"], obj["y"]))
        put("x", _r(x))
        put("y", _r(y))
        if k != 1:
            size = obj.get("size") if _num(obj.get("size")) else 0.6 * float(model.resolve_style(doc, obj).get("bond_length") or DEFAULT_BOND_LENGTH)
            put("size", round(size * k, 2))
    elif kind == "line":
        put("points", [[_r(v) for v in f((p[0], p[1]))] for p in obj.get("points") or [] if isinstance(p, list) and len(p) == 2])
    elif kind in ("shape", "image", "bracket", "tlc") and all(_num(obj.get(key)) for key in ("x", "y", "w", "h")):
        cx, cy = obj["x"] + obj["w"] / 2, obj["y"] + obj["h"] / 2
        nx, ny = f((cx, cy))
        w, h = obj["w"] * k, obj["h"] * k
        put("x", _r(nx - w / 2))
        put("y", _r(ny - h / 2))
        if k != 1:
            put("w", _r(w))
            put("h", _r(h))
    elif _num(obj.get("x")) and _num(obj.get("y")):
        box = geometry.object_box(doc, oid, model.resolve_style(doc, obj))
        c = geometry.centre(box) if box else (obj["x"], obj["y"])
        n = f(c)
        grow = k if labels and kind in ("text", "caption") else 1.0
        put("x", _r(n[0] + (obj["x"] - c[0]) * grow))
        put("y", _r(n[1] + (obj["y"] - c[1]) * grow))
        if grow != 1:
            if _num(obj.get("w")):
                put("w", _r(obj["w"] * grow))
            if any(isinstance(r, dict) and _num(r.get("size")) for r in obj.get("runs") or []):
                put("runs", [{**r, "size": round(r["size"] * grow, 2)} if isinstance(r, dict) and _num(r.get("size")) else r for r in obj["runs"]])
    if k != 1:
        ops.extend(_restyle(doc, obj, k, labels))


def _captions(before: dict, after: dict, mapped: set[str], f) -> list[dict]:
    ops: list[dict] = []
    style = model.resolve_style(before)
    for oid, c in (before.get("objects") or {}).items():
        if not isinstance(c, dict) or c.get("kind") != "caption" or not c.get("target") or not isinstance(c.get("offset"), list) or len(c["offset"]) != 2:
            continue
        target = c["target"]
        was = geometry.object_box(before, target, style)
        now = geometry.object_box(after, target, style)
        own = geometry.object_box(after, oid, style)
        if was is None or now is None or own is None or (oid not in mapped and was == now):
            continue
        top = (was[0] + was[2]) / 2 + c["offset"][0], was[3] + c["offset"][1]
        if oid in mapped:
            top = f(top)
        else:
            top = ((now[0] + now[2]) / 2 + c["offset"][0], now[3] + c["offset"][1])
        width = own[2] - own[0]
        anchor = 0.0 if c.get("align") == "c" and not _num(c.get("w")) else width / 2 if c.get("align") == "r" and not _num(c.get("w")) else -width / 2
        ops += [{"op": "set", "path": object_path(oid, "offset"), "value": [_r(top[0] - (now[0] + now[2]) / 2), _r(top[1] - now[3])]},
                {"op": "set", "path": object_path(oid, "x"), "value": _r(top[0] + anchor)},
                {"op": "set", "path": object_path(oid, "y"), "value": _r(top[1])}]
    return ops


def map_ops(doc: dict, target: Target, f, k: float = 1.0, labels: bool = False) -> list[dict]:
    from app.services import ops as opsmod
    ops: list[dict] = []
    mapped: set[str] = set()
    for fid, aids in target.atoms.items():
        frag = fragment(doc, fid)
        for aid in aids:
            x, y = f((frag["atoms"][aid]["x"], frag["atoms"][aid]["y"]))
            ops += [{"op": "set", "path": atom_path(fid, aid, "x"), "value": _r(x)}, {"op": "set", "path": atom_path(fid, aid, "y"), "value": _r(y)}]
        if k != 1 and len(aids) == len(frag["atoms"]):
            ops.extend(_restyle(doc, frag, k, labels))
    for oid in target.objects:
        obj = (doc.get("objects") or {}).get(oid)
        if isinstance(obj, dict) and obj.get("kind") == "caption" and obj.get("target") and obj.get("offset"):
            mapped.add(oid)
            continue
        _object_ops(doc, oid, f, k, labels, ops)
    after = copy.deepcopy(doc)
    opsmod.apply_ops(after, copy.deepcopy(ops))
    return ops + _captions(doc, after, mapped, f)


def _clean(ops: list[dict], doc: dict) -> list[dict]:
    from app.services import ops as opsmod
    out = []
    for op in ops:
        try:
            current = opsmod.resolve(doc, op["path"])
        except Exception:
            out.append(op)
            continue
        if "value" in op and opsmod.same_value(current, op["value"]):
            continue
        out.append(op)
    return out


def move(doc: dict, args: dict) -> tuple[list[dict], dict]:
    if not _num(args.get("dx", 0)) or not _num(args.get("dy", 0)):
        raise EditError("dx and dy are numbers of points (x right, y down), such as dx 50, dy 0.")
    dx, dy = float(args.get("dx") or 0), float(args.get("dy") or 0)
    target = Target(doc, id_list(args.get("ids")))
    ops = _clean(map_ops(doc, target, lambda p: (p[0] + dx, p[1] + dy)), doc)
    return ops, {"moved": target.objects + [a for v in target.atoms.values() for a in v], "dx": dx, "dy": dy, "fragments": target.fragment_ids()}


SCALE_MIN, SCALE_MAX = 0.05, 20.0


def _structures(doc: dict) -> list[str]:
    out = []
    for p in doc.get("pages") or []:
        for oid in (p.get("order") or []) if isinstance(p, dict) else []:
            o = (doc.get("objects") or {}).get(oid)
            if isinstance(o, dict) and not o.get("locked") and not o.get("hidden") and geometry.has_fragment(doc, oid):
                out.append(oid)
    return out


def scale(doc: dict, args: dict) -> tuple[list[dict], dict]:
    percent, wanted = args.get("percent"), args.get("bond_length")
    if (percent is None) == (wanted is None):
        raise EditError("Give percent (100 keeps the size, 150 makes it half again as large) or bond_length (the wanted median bond length in points), not both.")
    if percent is not None and (not _num(percent) or not 5 <= percent <= 2000):
        raise EditError("percent is a number from 5 to 2000.")
    if wanted is not None and (not _num(wanted) or not 1 <= wanted <= 500):
        raise EditError("bond_length is a number of points from 1 to 500, such as 14.4 (the journal style) or 20.")
    labels = args.get("labels") is True
    given = args.get("ids")
    groups = [Target(doc, id_list(given))] if given else [Target(doc, [oid]) for oid in _structures(doc)]
    if not groups:
        raise EditError("The drawing has no structures to scale; draw one first (draw_from_smiles or add_atom).")
    was = Target(doc, [i for t in groups for i in t.objects + [a for v in t.atoms.values() for a in v]]).median_bond()
    if wanted is not None and not was:
        raise EditError("The chosen objects have no bonds to measure; scale them by percent instead.")
    k = float(percent) / 100 if percent is not None else float(wanted) / was
    k = min(SCALE_MAX, max(SCALE_MIN, k))
    ops: list[dict] = []
    for t in groups:
        box = t.box()
        if box is None:
            continue
        c = geometry.centre(box)
        ops.extend(map_ops(doc, t, lambda p, c=c: (c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k), k, labels))
    frags = [fid for t in groups for fid in t.fragment_ids()]
    return _clean(ops, doc), {"k": round(k, 4), "percent": round(k * 100, 2), "bond_length": round(was * k, 3) if was else None, "fragments": list(dict.fromkeys(frags)),
                              "targets": len(groups)}


ALIGN_MODES = {"left": "left", "centre": "centre", "center": "centre", "right": "right", "top": "top", "middle": "middle", "bottom": "bottom",
               "distribute_h": "distribute_h", "distribute-h": "distribute_h", "distribute_v": "distribute_v", "distribute-v": "distribute_v"}


def align(doc: dict, args: dict) -> tuple[list[dict], dict]:
    how = ALIGN_MODES.get(str(args.get("mode") or "").strip().lower())
    if how is None:
        raise EditError("mode is left, centre, right, top, middle or bottom (edges or centres line up), or distribute_h or distribute_v (even spacing of three or more).")
    whole = Target(doc, id_list(args.get("ids")))
    units = [Target(doc, [oid]) for oid in whole.objects] + [Target(doc, aids) for aids in whole.atoms.values()]
    boxed = [(u, u.box()) for u in units]
    boxed = [(u, b) for u, b in boxed if b is not None]
    need = 3 if how.startswith("distribute") else 2
    if len(boxed) < need:
        raise EditError(f"{how.replace('_', ' ')} needs {need} or more objects (or groups of atoms of different fragments); give more ids.")
    allx = geometry.union([b for _, b in boxed])
    ops: list[dict] = []
    if how.startswith("distribute"):
        i = 0 if how == "distribute_h" else 1
        ranked = sorted(boxed, key=lambda ub: geometry.centre(ub[1])[i])
        first, last = geometry.centre(ranked[0][1])[i], geometry.centre(ranked[-1][1])[i]
        step = (last - first) / (len(ranked) - 1)
        moves = [(u, (first + step * n - geometry.centre(b)[i]) * (i == 0), (first + step * n - geometry.centre(b)[i]) * (i == 1)) for n, (u, b) in enumerate(ranked)]
    else:
        moves = []
        for u, b in boxed:
            c = geometry.centre(b)
            dx = {"left": allx[0] - b[0], "right": allx[2] - b[2], "centre": (allx[0] + allx[2]) / 2 - c[0]}.get(how, 0.0)
            dy = {"top": allx[1] - b[1], "bottom": allx[3] - b[3], "middle": (allx[1] + allx[3]) / 2 - c[1]}.get(how, 0.0)
            moves.append((u, dx, dy))
    for u, dx, dy in moves:
        if abs(dx) > 1e-6 or abs(dy) > 1e-6:
            ops.extend(map_ops(doc, u, lambda p, dx=dx, dy=dy: (p[0] + dx, p[1] + dy)))
    return _clean(ops, doc), {"mode": how, "units": len(boxed), "fragments": whole.fragment_ids()}


def clean_layout(doc: dict, args: dict) -> tuple[list[dict], dict]:
    from app.services.chem import layout
    how = str(args.get("mode") or "clean").strip().lower()
    if how not in ("clean", "layout"):
        raise EditError("mode is clean (tidy bond lengths and angles, keeping the structure's place and shape) or layout (fresh 2D coordinates).")
    given = args.get("objects")
    if given:
        target = Target(doc, id_list(given, "objects"))
        jobs = {fid: (target.atoms.get(fid) if how == "clean" else None) for fid in target.fragment_ids()}
    else:
        jobs = {fid: None for oid in _structures(doc) for fid in Target(doc, [oid]).fragment_ids()}
    jobs = {fid: ids for fid, ids in jobs.items() if fragment(doc, fid).get("atoms")}
    if not jobs:
        raise EditError("There is no structure to lay out; give fragment or atom ids (get_atoms lists them) or draw one first.")
    ops: list[dict] = []
    notes: list[str] = []
    scores: dict[str, dict] = {}
    for fid, ids in jobs.items():
        frag = fragment(doc, fid)
        length = float(model.resolve_style(doc, frag).get("bond_length") or DEFAULT_BOND_LENGTH)
        try:
            coords = layout.clean(frag, ids, length) if how == "clean" else layout.compute_coords(frag, None, length)
        except Exception as exc:
            raise EditError(f"{fid} could not be laid out ({exc}); check_structure shows what is wrong with it.") from None
        flips, warnings = layout.restereo(frag, coords)
        for aid, (x, y) in coords.items():
            atom = frag["atoms"][aid]
            if abs(atom["x"] - x) > 1e-3:
                ops.append({"op": "set", "path": atom_path(fid, aid, "x"), "value": x})
            if abs(atom["y"] - y) > 1e-3:
                ops.append({"op": "set", "path": atom_path(fid, aid, "y"), "value": y})
        ops.extend({"op": "set", "path": bond_path(fid, bid, "stereo"), "value": s} for bid, s in flips.items() if bid in frag["bonds"])
        notes.extend(w["text"] for w in warnings if w.get("text"))
        before, after = layout.score_fragment(frag), layout.score_fragment(frag, coords)
        if before and after:
            scores[fid] = {"before": round(before.get("total", 0.0), 3), "after": round(after.get("total", 0.0), 3)}
    return ops, {"mode": how, "fragments": list(jobs), "scores": scores, "notes": notes}


STEREO_NEXT = "the stereo tool lists the stereocentres and stereogenic double bonds with their labels"


def _side(frag: dict, start: str, cut: tuple[str, str]) -> set[str]:
    adj: dict[str, list[str]] = {}
    for b in (frag.get("bonds") or {}).values():
        if {b["a"], b["b"]} == set(cut):
            continue
        adj.setdefault(b["a"], []).append(b["b"])
        adj.setdefault(b["b"], []).append(b["a"])
    seen, stack = {start}, [start]
    while stack:
        for n in adj.get(stack.pop(), []):
            if n not in seen:
                seen.add(n)
                stack.append(n)
    return seen


def _reflect(p: Point, a: Point, b: Point) -> Point:
    dx, dy = b[0] - a[0], b[1] - a[1]
    n = dx * dx + dy * dy or 1.0
    t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / n
    fx, fy = a[0] + t * dx, a[1] + t * dy
    return (2 * fx - p[0], 2 * fy - p[1])


def _centre_stereo(doc: dict, aid: str, label: str) -> tuple[list[dict], dict]:
    from app.services.chem import stereo
    frag, _ = locate_atom(doc, aid)
    try:
        out = stereo.rewedge(frag, doc.get("expansions"), centres=[aid], cip={aid: label})
    except ValueError as exc:
        raise EditError(f"Wedges for {aid} could not be placed ({exc}); clean_layout the structure, then retry.") from None
    if out["cip"].get(aid) != label:
        codes = {w["code"] for w in out["warnings"]}
        why = "it is not a stereocentre, or its label depends on another undefined centre" if "cip_unreachable" in codes else "the wedges could not express it"
        raise EditError(f"{aid} cannot be set to {label}: {why}; {STEREO_NEXT}, so set the other centres first.")
    return out["tx"]["ops"], {"fragment": frag["id"], "atom": aid, "label": label, "wedges": out["changed"], "cip": out["cip"]}


def _bond_stereo(doc: dict, bid: str, label: str) -> tuple[list[dict], dict]:
    from app.services.chem import perceive
    frag, bond = locate_bond(doc, bid)
    if bond.get("order", 1) != 2:
        raise EditError(f"{bid} is not a double bond, so it has no E or Z; {STEREO_NEXT}.")
    expansions = doc.get("expansions")
    now = perceive.perceive(frag, expansions).cip.get(bid)
    info = {"fragment": frag["id"], "bond": bid, "label": label, "was": now}
    either = (bond.get("stereo") or "none") == "either"
    ops: list[dict] = [{"op": "set", "path": bond_path(frag["id"], bid, "stereo")}] if either else []
    if now == label and not either:
        return [], {**info, "moved": []}
    a, b = bond["a"], bond["b"]
    side_b, side_a = _side(frag, b, (a, b)), _side(frag, a, (a, b))
    if a in side_b:
        raise EditError(f"{bid} lies in a ring, so its geometry cannot be flipped to {label}; redraw the ring (draw_from_smiles with / and \\ bonds) instead.")
    moving = (side_b - {b}) if len(side_b) <= len(side_a) else (side_a - {a})
    atoms = frag["atoms"]
    pa, pb = (atoms[a]["x"], atoms[a]["y"]), (atoms[b]["x"], atoms[b]["y"])
    moved = {k: dict(v) for k, v in atoms.items()}
    bonds = {k: dict(v) for k, v in (frag.get("bonds") or {}).items()}
    if either:
        bonds[bid].pop("stereo", None)
    trial = {**frag, "atoms": moved, "bonds": bonds}
    if perceive.perceive(trial, expansions).cip.get(bid) != label:
        for k in moving:
            moved[k]["x"], moved[k]["y"] = (_r(v) for v in _reflect((atoms[k]["x"], atoms[k]["y"]), pa, pb))
        for k, rec in bonds.items():
            if rec["a"] in moving and rec["b"] in moving and rec.get("stereo") in ("wedge", "hash"):
                rec["stereo"] = "hash" if rec["stereo"] == "wedge" else "wedge"
    else:
        moving = set()
    got = perceive.perceive(trial, expansions).cip.get(bid)
    if got != label:
        raise EditError(f"{bid} cannot be made {label}: one end carries two equal groups (not stereogenic) or a substituent lies on the bond's line; "
                        f"clean_layout the structure, then retry ({STEREO_NEXT}).")
    for k in sorted(moving):
        ops += [{"op": "set", "path": atom_path(frag["id"], k, "x"), "value": moved[k]["x"]}, {"op": "set", "path": atom_path(frag["id"], k, "y"), "value": moved[k]["y"]}]
    for k, rec in bonds.items():
        if (rec.get("stereo") or "none") != ((frag["bonds"][k].get("stereo") or "none") if k != bid or not either else "none"):
            ops.append({"op": "set", "path": bond_path(frag["id"], k, "stereo"), "value": rec["stereo"]})
    return ops, {**info, "moved": sorted(moving)}


def set_stereo(doc: dict, args: dict) -> tuple[list[dict], dict]:
    label = str(args.get("label") or "").strip()
    aid, bid = str(args.get("atom") or "").strip(), str(args.get("bond") or "").strip()
    if bool(aid) == bool(bid):
        raise EditError(f"Give atom (a stereocentre, with label R or S) or bond (a double bond, with label E or Z), not both; {STEREO_NEXT}.")
    if aid:
        if label.upper() not in ("R", "S"):
            raise EditError("A stereocentre takes label R or S.")
        return _centre_stereo(doc, aid, label.upper())
    if label.upper() not in ("E", "Z"):
        raise EditError("A double bond takes label E or Z.")
    return _bond_stereo(doc, bid, label.upper())


MAX_MATCHES = 1000


def fragment_diff_ops(old: dict, new: dict) -> list[dict]:
    fid = old["id"]
    ops: list[dict] = []
    for kind, path in (("bonds", bond_path), ("atoms", atom_path)):
        before, after = old.get(kind) or {}, new.get(kind) or {}
        ops.extend({"op": "set", "path": path(fid, k)} for k in before if k not in after)
    for kind, path in (("atoms", atom_path), ("bonds", bond_path)):
        before, after = old.get(kind) or {}, new.get(kind) or {}
        ops.extend({"op": "set", "path": path(fid, k), "value": v} for k, v in after.items() if before.get(k) != v)
    return ops


def _replacement(text: str):
    from rdkit import Chem
    from app.services.chem import convert
    rm = Chem.MolFromSmiles(text)
    if rm is None or not rm.GetNumAtoms():
        raise EditError(f"replacement {text} is not valid SMILES; give the group to put in, such as O, OC, C(=O)O or *N(C)C (a * marks the atom that takes the bond).")
    stubs = [a for a in rm.GetAtoms() if a.GetAtomicNum() == 0 and a.GetDegree() == 1 and not a.GetIsotope()]
    if len(stubs) > 1:
        raise EditError("replacement has more than one * attachment; give one * (or none, and the first atom takes the bond).")
    stub = stubs[0].GetIdx() if stubs else None
    connect = stubs[0].GetNeighbors()[0].GetIdx() if stubs else 0
    return rm, stub, connect, convert


def _apply_match(work: dict, match_ids: list[str], rm, stub, connect, convert, used: set[str], length: float) -> tuple[list[str], str, list[str]]:
    rf = convert.from_mol(rm, length, (0.0, 0.0), used=used)
    ids = list(rf["atoms"])
    if stub is not None:
        sid = ids[stub]
        rf["bonds"] = {k: b for k, b in rf["bonds"].items() if sid not in (b["a"], b["b"])}
        del rf["atoms"][sid]
    cid = ids[connect]
    gone = set(match_ids)
    external = [b for b in work["bonds"].values() if (b["a"] in gone) != (b["b"] in gone)]
    first = next((a for a in match_ids if any(a in (b["a"], b["b"]) for b in external)), match_ids[0])
    anchor = (work["atoms"][first]["x"], work["atoms"][first]["y"])
    centre = (statistics.fmean(work["atoms"][a]["x"] for a in match_ids), statistics.fmean(work["atoms"][a]["y"] for a in match_ids))
    work["bonds"] = {k: b for k, b in work["bonds"].items() if b["a"] not in gone and b["b"] not in gone}
    for a in match_ids:
        del work["atoms"][a]
    rx = statistics.fmean(a["x"] for a in rf["atoms"].values())
    ry = statistics.fmean(a["y"] for a in rf["atoms"].values())
    shift = (anchor[0] - rf["atoms"][cid]["x"], anchor[1] - rf["atoms"][cid]["y"]) if external else (centre[0] - rx, centre[1] - ry)
    for a in rf["atoms"].values():
        a["x"], a["y"] = _r(a["x"] + shift[0]), _r(a["y"] + shift[1])
    work["atoms"].update(rf["atoms"])
    work["bonds"].update(rf["bonds"])
    joined: set[str] = set()
    gained = 0
    for b in external:
        out = b["b"] if b["a"] in gone else b["a"]
        if out in joined:
            continue
        joined.add(out)
        bid = fresh_id(used, "b")
        keep = b.get("stereo") if b.get("stereo") in WEDGES and b["a"] == out else None
        rec = {"id": bid, "a": out, "b": cid, "order": b.get("order", 1)}
        if keep:
            rec["stereo"] = keep
        work["bonds"][bid] = rec
        gained += valence_of(b.get("order", 1))
    h = work["atoms"][cid].get("hydrogens")
    if stub is None and isinstance(h, int) and gained:
        if h - gained > 0:
            work["atoms"][cid]["hydrogens"] = h - gained
        else:
            work["atoms"][cid].pop("hydrogens", None)
    free = [a for a in rf["atoms"] if a != cid] if external else []
    return list(rf["atoms"]), cid, free


def _cross_check(frag: dict, expansions: dict | None, qm, rm, stub, connect, every: bool) -> str | None:
    from rdkit import Chem
    from app.services.chem import ids as chem_ids, perceive
    try:
        repl = Chem.RWMol(rm)
        if stub is not None:
            repl.RemoveAtom(stub)
            connect -= 1 if stub < connect else 0
        base = perceive.prepare(frag, expansions).mol
        out = Chem.ReplaceSubstructs(base, qm, repl.GetMol(), replaceAll=every, replacementConnectionPoint=connect)[0]
        Chem.SanitizeMol(out)
        return chem_ids.smiles(out)
    except Exception:
        return None


def replace_substructure(doc: dict, args: dict) -> tuple[list[dict], dict]:
    from app.services.chem import ids as chem_ids, layout, perceive, search
    smarts = str(args.get("smarts") or "").strip()
    text = str(args.get("replacement") or "").strip()
    if not smarts or not text:
        raise EditError("Give smarts (what to find, such as Cl or [OH]) and replacement (SMILES of what to put in, such as O).")
    try:
        qm, _, _ = search.query_from(None, smarts)
    except ValueError:
        raise EditError(f"{smarts} is not valid SMARTS; give a pattern such as Cl, [OH], C(=O)O or c1ccccc1.") from None
    rm, stub, connect, convert = _replacement(text)
    every = args.get("all") is True
    given = str(args.get("object") or "").strip()
    targets = Target(doc, [given]).fragment_ids() if given else [fid for oid in _structures(doc) for fid in Target(doc, [oid]).fragment_ids()]
    if not targets:
        raise EditError(f"{given} holds no structure; get_atoms lists the fragments." if given else "The drawing has no structures to search; draw one first.")
    expansions = doc.get("expansions")
    used = used_ids(doc)
    ops: list[dict] = []
    done: dict[str, dict] = {}
    skipped = count = 0
    for fid in targets:
        frag = fragment(doc, fid)
        if not frag.get("atoms"):
            continue
        conv = perceive.prepare(frag, expansions)
        matches = conv.mol.GetSubstructMatches(qm, uniquify=True, maxMatches=MAX_MATCHES)
        work = copy.deepcopy(frag)
        taken: set[str] = set()
        added: list[str] = []
        free: list[str] = []
        removed: list[str] = []
        for m in matches:
            if any(not conv.drawn[i] for i in m):
                skipped += 1
                continue
            ids = list(dict.fromkeys(conv.owner[i] for i in m))
            if taken & set(ids):
                continue
            taken |= set(ids)
            new, _, loose = _apply_match(work, ids, rm, stub, connect, convert, used, bond_length(doc, frag))
            added += new
            free += loose
            removed += ids
            count += 1
            if not every:
                break
        if not removed:
            continue
        if free:
            coords = layout.compute_coords(work, free, bond_length(doc, frag))
            for aid, (x, y) in coords.items():
                work["atoms"][aid]["x"], work["atoms"][aid]["y"] = x, y
        ops.extend(fragment_diff_ops(frag, work))
        try:
            got = chem_ids.smiles(perceive.prepare(work, expansions).mol)
        except Exception:
            got = None
        rd = _cross_check(frag, expansions, qm, rm, stub, connect, every)
        done[fid] = {"removed": removed, "added": added, "smiles": got, **({"rdkit": rd} if rd and got and rd != got else {})}
        if not every:
            break
    if not done:
        why = f" ({skipped} hit(s) fall inside abbreviations; expand them first with run_command expand-abbreviation)" if skipped else ""
        raise EditError(f"Nothing in {given or 'the drawing'} matches {smarts}{why}; the substructure tool shows what a pattern finds.")
    return ops, {"smarts": smarts, "replacement": text, "replaced": count, "fragments": list(done), "detail": done}


ARROW_TYPES = ("forward", "equilibrium", "equilibrium_unbalanced", "reversible", "resonance", "retro", "nogo_cross", "nogo_slash", "dashed",
               "curved", "fishhook", "arc", "plain", "fragmentation", "dissociation")
ARROW_HEADS = ("full", "half_left", "half_right", "open", "hollow", "none")
CURVED = ("curved", "fishhook")
CURVED_BEND = 90.0
ANCHOR_GAP = 0.15
END_GAP = 0.5
ARROW_BONDS = 4.0


def _end(doc: dict, value: object, name: str) -> tuple[Point | None, geometry.Box | None, dict | None]:
    if isinstance(value, (list, tuple)) and len(value) == 2 and all(_num(v) for v in value):
        return (float(value[0]), float(value[1])), None, None
    ref = str(value or "").strip()
    if not ref:
        return None, None, None
    objects = doc.get("objects") or {}
    if ref in objects:
        box = geometry.object_box(doc, ref, model.resolve_style(doc))
        if box is None:
            raise EditError(f"{name} {ref} has no extent on the page to point at; give [x, y] instead.")
        return None, box, None
    for fid, frag in fragments(doc).items():
        if ref in (frag.get("atoms") or {}):
            a = frag["atoms"][ref]
            return (a["x"], a["y"]), None, {"object": fid, "atom": ref}
        if ref in (frag.get("bonds") or {}):
            b = frag["bonds"][ref]
            p, q = frag["atoms"][b["a"]], frag["atoms"][b["b"]]
            return ((p["x"] + q["x"]) / 2, (p["y"] + q["y"]) / 2), None, {"object": fid, "bond": ref}
    raise EditError(f"{name} is [x, y] in points, or the id of an object, atom or bond; {ref} is none of these ({LIST_ATOMS}).")


def _exit(box: geometry.Box, towards: Point, gap: float) -> Point:
    c = geometry.centre(box)
    dx, dy = towards[0] - c[0], towards[1] - c[1]
    n = math.hypot(dx, dy)
    if n < 1e-9:
        return c
    ux, uy = dx / n, dy / n
    hw, hh = (box[2] - box[0]) / 2, (box[3] - box[1]) / 2
    t = min(hw / abs(ux) if abs(ux) > 1e-9 else math.inf, hh / abs(uy) if abs(uy) > 1e-9 else math.inf)
    return (c[0] + ux * (t + gap), c[1] + uy * (t + gap))


def add_arrow(doc: dict, args: dict) -> tuple[list[dict], dict]:
    kind = str(args.get("kind") or args.get("type") or "forward").strip().lower()
    if kind not in ARROW_TYPES:
        raise EditError(f"kind is one of {', '.join(ARROW_TYPES)}.")
    length = float(model.resolve_style(doc).get("bond_length") or DEFAULT_BOND_LENGTH)
    tail, tail_box, tail_anchor = _end(doc, args.get("from"), "from")
    head, head_box, head_anchor = _end(doc, args.get("to"), "to")
    if tail is None and tail_box is None:
        raise EditError("Give from: [x, y] in points, or the id of the object, atom or bond the arrow starts at.")
    if head is None and head_box is None:
        if tail is None:
            tail = (tail_box[2] + END_GAP * length, geometry.centre(tail_box)[1])
        head = (tail[0] + ARROW_BONDS * length, tail[1])
    if tail is None:
        tail = _exit(tail_box, head if head is not None else geometry.centre(head_box), END_GAP * length)
    if head is None:
        head = _exit(head_box, tail, END_GAP * length)
    if tail_anchor or head_anchor:
        span = math.hypot(head[0] - tail[0], head[1] - tail[1])
        k = ANCHOR_GAP * length / span if span > 3 * ANCHOR_GAP * length else 0.0
        t0, h0 = tail, head
        if tail_anchor:
            tail = (t0[0] + (h0[0] - t0[0]) * k, t0[1] + (h0[1] - t0[1]) * k)
        if head_anchor:
            head = (h0[0] + (t0[0] - h0[0]) * k, h0[1] + (t0[1] - h0[1]) * k)
    if math.hypot(head[0] - tail[0], head[1] - tail[1]) < 1.0:
        raise EditError("from and to are at the same place; give two different points or objects.")
    obj: dict = {"id": fresh_id(used_ids(doc), "o"), "kind": "arrow", "type": kind, "x1": _r(tail[0]), "y1": _r(tail[1]), "x2": _r(head[0]), "y2": _r(head[1])}
    bend = args.get("bend")
    if bend is not None and (not _num(bend) or not -345 <= bend <= 345):
        raise EditError("bend is the arc sweep in degrees from -345 to 345 (0 is straight; positive bulges to the left of tail to head).")
    if bend is None and kind in CURVED:
        bend = CURVED_BEND
    if bend:
        obj["bend"] = float(bend)
    for key in ("head", "tail"):
        if args.get(key) is not None:
            if args[key] not in ARROW_HEADS:
                raise EditError(f"{key} is one of {', '.join(ARROW_HEADS)}.")
            obj[key] = args[key]
    if tail_anchor or head_anchor:
        obj["anchors"] = {k: v for k, v in (("tail", tail_anchor), ("head", head_anchor)) if v}
    page = first_page(doc, str(args.get("page") or "") or None)
    for ref in (args.get("from"), args.get("to")):
        if isinstance(ref, str) and ref.strip() in (doc.get("objects") or {}):
            page = page_of(doc, ref.strip())
            break
    if tail_anchor:
        page = page_of(doc, tail_anchor["object"])
    ops = [{"op": "set", "path": object_path(obj["id"]), "value": obj}, {"op": "ins", "path": page_path(page["id"], "order"), "value": obj["id"]}]
    return ops, {"object": obj["id"], "kind": kind, "tail": [obj["x1"], obj["y1"]], "head": [obj["x2"], obj["y2"]], "page": page["id"]}


TEXT_STYLES = ("plain", "formula", "bold", "italic")


def add_text(doc: dict, args: dict) -> tuple[list[dict], dict]:
    text = str(args.get("text") or "")
    if not text.strip():
        raise EditError("Give text, the words to place (\\n breaks a line).")
    if len(text) > 4000:
        raise EditError("text is at most 4000 characters.")
    style = str(args.get("style") or "plain").strip().lower()
    if style not in TEXT_STYLES:
        raise EditError("style is plain, formula (chemical subscripts such as H2SO4 written automatically), bold or italic.")
    align = str(args.get("align") or "l").strip().lower()[:1]
    if align not in ("l", "c", "r"):
        raise EditError("align is left, centre or right.")
    size = args.get("size")
    if size is not None and (not _num(size) or not 4 <= size <= 72):
        raise EditError("size is the font size in points, from 4 to 72.")
    run: dict = {"t": text}
    if style == "bold":
        run["b"] = True
    if style == "italic":
        run["i"] = True
    if size is not None:
        run["size"] = float(size)
    used = used_ids(doc)
    obj: dict = {"id": fresh_id(used, "o"), "kind": "text", "x": 0.0, "y": 0.0, "runs": [run]}
    if align != "l":
        obj["align"] = align
    if style == "formula":
        obj["formula"] = True
    target = str(args.get("below") or "").strip()
    has_xy = _num(args.get("x")) and _num(args.get("y"))
    length = float(model.resolve_style(doc).get("bond_length") or DEFAULT_BOND_LENGTH)
    if target:
        box = geometry.object_box(doc, target, model.resolve_style(doc)) if target in (doc.get("objects") or {}) else None
        if box is None:
            raise EditError(f"below is the id of an object on the page to caption, such as a fragment; {target} is not one ({LIST_ATOMS}).")
        page = page_of(doc, target)
        obj.update({"kind": "caption", "target": target, "offset": [0.0, _r(END_GAP * length)], "align": "c"})
        obj["x"], obj["y"] = _r((box[0] + box[2]) / 2), _r(box[3] + END_GAP * length)
    else:
        page = first_page(doc, str(args.get("page") or "") or None)
        if has_xy:
            obj["x"], obj["y"] = _r(args["x"]), _r(args["y"])
        else:
            from app.services.chem import scheme
            obj["x"], obj["y"] = scheme.free_origin(doc, page)
    ops = [{"op": "set", "path": object_path(obj["id"]), "value": obj}, {"op": "ins", "path": page_path(page["id"], "order"), "value": obj["id"]}]
    return ops, {"object": obj["id"], "kind": obj["kind"], "x": obj["x"], "y": obj["y"], "page": page["id"]}


def add_reaction(doc: dict, args: dict) -> tuple[list[dict], dict]:
    text = str(args.get("reaction_smiles") or "").strip()
    if not text:
        raise EditError("Give reaction_smiles, such as CCO.CC(=O)O>[H+]>CC(=O)OCC.O (reactants>agents>products).")
    if text.split()[0].count(">") != 2:
        raise EditError(f"{text} is not reaction SMILES: it needs reactants>agents>products, such as CCO.CC(=O)O>>CC(=O)OCC.O; draw_from_smiles draws one structure.")
    x, y = args.get("x"), args.get("y")
    if (x is not None and not _num(x)) or (y is not None and not _num(y)):
        raise EditError("x and y are the top-left of the scheme in points; leave them out to place it in free space.")
    page_id = str(args.get("page") or "").strip() or None
    first_page(doc, page_id)
    try:
        from app.services import agent_draw
    except ImportError:
        agent_draw = None
    if agent_draw is not None:
        try:
            ops, objects, reaction, notes = agent_draw.reaction_ops(doc, text, "smiles", page_id, x, y)
        except agent_draw.DrawError as exc:
            raise EditError(f"{exc} Check the reaction SMILES (reactants>agents>products).") from None
    else:
        from app.services.chem import scheme
        from app.services.chem.reactions import ReactionError
        page = first_page(doc, page_id)
        try:
            ops, found = scheme.insert_ops(doc, page, text, "smiles", (float(x), float(y)) if x is not None and y is not None else None)
        except ReactionError as exc:
            raise EditError(f"{exc} Check the reaction SMILES (reactants>agents>products).") from None
        objects, reaction, notes = [o["id"] for o in found["objects"]], found["reaction"], found.get("warnings") or []
    frags = [o for o in objects if (doc.get("objects") or {}).get(o) is None and any(op.get("value", {}).get("kind") == "fragment" for op in ops
                                                                                     if isinstance(op.get("value"), dict) and op["value"].get("id") == o)]
    return ops, {"objects": objects, "fragments": frags, "reaction": reaction, "notes": [n.get("text") for n in notes if isinstance(n, dict) and n.get("text")]}


ATOM_KEYS = ("charge", "isotope", "label", "radical", "map", "hydrogens", "expansion", "generic", "rgroup")


def listing(doc: dict, derived: dict | None, oid: str | None = None) -> list[dict]:
    if oid:
        if oid not in (doc.get("objects") or {}):
            raise EditError(f"The drawing has no object {oid}; get_atoms without object lists every fragment.")
        chosen = Target(doc, [oid]).fragment_ids()
        if not chosen:
            raise EditError(f"{oid} is a {(doc['objects'][oid] or {}).get('kind')} object and holds no atoms; get_atoms without object lists every fragment.")
    else:
        chosen = [fid for p in doc.get("pages") or [] if isinstance(p, dict) for top in p.get("order") or [] for fid in Target(doc, [top]).fragment_ids()]
    found = (derived or {}).get("fragments") or {}
    out = []
    for fid in chosen:
        frag = fragment(doc, fid)
        d = found.get(fid) if isinstance(found.get(fid), dict) else {}
        cip = d.get("cip") or {}
        hs = d.get("implicit_h") or {}
        atoms = []
        for aid, a in (frag.get("atoms") or {}).items():
            row = {"id": aid, "element": a.get("element"), "x": a.get("x"), "y": a.get("y"), "charge": a.get("charge", 0)}
            row.update({k: a[k] for k in ATOM_KEYS[1:] if a.get(k) not in (None, "none")})
            if aid in hs:
                row["h"] = hs[aid]
            if aid in cip:
                row["cip"] = cip[aid]
            row["bonds"] = [b["id"] for b in (frag.get("bonds") or {}).values() if aid in (b.get("a"), b.get("b"))]
            atoms.append(row)
        bonds = []
        for bid, b in (frag.get("bonds") or {}).items():
            row = {"id": bid, "a": b.get("a"), "b": b.get("b"), "order": b.get("order", 1)}
            if (b.get("stereo") or "none") != "none":
                row["stereo"] = b["stereo"]
            if bid in cip:
                row["cip"] = cip[bid]
            bonds.append(row)
        out.append({"id": fid, "page": page_of(doc, fid)["id"], "formula": d.get("formula"), "smiles": d.get("smiles"), "inchikey": d.get("inchikey"),
                    "atoms": atoms, "bonds": bonds})
    return out
