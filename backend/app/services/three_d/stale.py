import json

from app.services import ops as opsmod

ATOM_FIELDS = ("element", "charge", "isotope", "radical", "hydrogens", "label", "expansion", "generic", "rgroup", "query")
BOND_FIELDS = ("order", "stereo", "query", "topology")
DEFAULTS = {"charge": 0, "radical": "none", "order": 1, "stereo": "none"}
DIRECTED = ("wedge", "hash", "hollow")
OWN = ("conformers", "conformer")


def _norm(field: str, value: object) -> object:
    if value is None:
        value = DEFAULTS.get(field)
    if isinstance(value, (dict, list)):
        return json.dumps(value, sort_keys=True)
    if isinstance(value, bool) or value is None:
        return value
    if isinstance(value, (int, float)):
        return float(value)
    return value


def signature(frag: dict) -> tuple:
    atoms = frag.get("atoms") if isinstance(frag.get("atoms"), dict) else {}
    bonds = frag.get("bonds") if isinstance(frag.get("bonds"), dict) else {}
    a_sig = tuple(sorted((aid, tuple(_norm(f, a.get(f)) for f in ATOM_FIELDS)) for aid, a in atoms.items() if isinstance(a, dict)))
    b_sig = []
    for bid, b in bonds.items():
        if not isinstance(b, dict):
            continue
        ends = (str(b.get("a")), str(b.get("b")))
        if b.get("stereo") not in DIRECTED:
            ends = tuple(sorted(ends))
        b_sig.append((bid, ends, tuple(_norm(f, b.get(f)) for f in BOND_FIELDS)))
    return a_sig, tuple(sorted(b_sig))


def _touched(ops: list) -> tuple[set[str] | None, set[str]]:
    hit: set[str] = set()
    own: set[str] = set()
    for op in ops if isinstance(ops, list) else []:
        path = op.get("path") if isinstance(op, dict) else None
        if not isinstance(path, list) or not path:
            return None, own
        if path[0] != "objects":
            continue
        if len(path) < 2 or not isinstance(path[1], str):
            return None, own
        fid = path[1]
        if len(path) == 2:
            hit.add(fid)
            continue
        part = path[2]
        if part in OWN:
            own.add(fid)
            continue
        if part not in ("atoms", "bonds") or len(path) == 3 or len(path) == 4:
            if part in ("atoms", "bonds"):
                hit.add(fid)
            continue
        fields = ATOM_FIELDS if part == "atoms" else BOND_FIELDS + ("a", "b")
        if path[4] in fields:
            hit.add(fid)
    return hit, own


def watch(doc: dict, ops: list) -> dict:
    objects = doc.get("objects") if isinstance(doc.get("objects"), dict) else {}
    hit, own = _touched(ops)
    ids = objects.keys() if hit is None else hit
    out = {}
    for fid in ids:
        if fid in own:
            continue
        frag = objects.get(fid)
        if isinstance(frag, dict) and frag.get("kind") == "fragment" and frag.get("conformers"):
            out[fid] = signature(frag)
    return out


def settle(doc: dict, done: dict, watched: dict) -> dict:
    if not watched:
        return done
    objects = doc.get("objects") if isinstance(doc.get("objects"), dict) else {}
    extra: list[dict] = []
    for fid, before in watched.items():
        frag = objects.get(fid)
        if not isinstance(frag, dict) or frag.get("kind") != "fragment" or not frag.get("conformers"):
            continue
        if signature(frag) == before:
            continue
        extra.append({"op": "set", "path": ["objects", fid, "conformers"]})
        if "conformer" in frag:
            extra.append({"op": "set", "path": ["objects", fid, "conformer"]})
    if not extra:
        return done
    applied = opsmod.apply_ops(doc, extra)
    ops = list(done["ops"]) + applied
    return {**done, "ops": ops, "inverse": opsmod.inverse_of(ops)}
