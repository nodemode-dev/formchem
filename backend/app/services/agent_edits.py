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
LABEL_H = re.compile(r"^([A-Z][a-z]?)(H\d*)?$")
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
