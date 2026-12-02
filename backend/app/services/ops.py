import copy
from typing import Any

from app.services.model import new_id, now_iso, parse_iso, validate

ORIGINS = ("user", "agent", "history", "system")
PROTECTED_ROOTS = ("format", "format_version", "id", "created", "modified", "derived")


class OpError(ValueError):
    def __init__(self, message: str, errors: list[str] | None = None):
        super().__init__(message)
        self.errors = errors if errors is not None else [message]


def _is_index(v: Any) -> bool:
    return isinstance(v, int) and not isinstance(v, bool)


def _is_id_step(k: Any) -> bool:
    return isinstance(k, dict) and isinstance(k.get("id"), str)


def _matches_id(item: Any, id_: str) -> bool:
    return (isinstance(item, dict) and item.get("id") == id_) or (isinstance(item, str) and item == id_)


def _find_index_by_id(lst: list, id_: str) -> int:
    for i, item in enumerate(lst):
        if _matches_id(item, id_):
            return i
    raise OpError(f"no item with id {id_}")


def _locate(node: Any, key: Any) -> Any:
    if isinstance(node, list):
        if _is_id_step(key):
            return _find_index_by_id(node, key["id"])
        if not _is_index(key) or not 0 <= key < len(node):
            raise OpError(f"index {key} out of range")
        return key
    if isinstance(node, dict):
        if not isinstance(key, str):
            raise OpError("only a string key steps into an object")
        if key not in node:
            raise OpError(f"no key {key}")
        return key
    raise OpError("cannot step into a value")


def resolve(doc: Any, path: list) -> Any:
    node = doc
    for key in path:
        node = node[_locate(node, key)]
    return node


def _check_path(path: Any) -> list:
    if not isinstance(path, list):
        raise OpError("path must be a list")
    for key in path:
        if not (isinstance(key, str) or _is_index(key) or _is_id_step(key)):
            raise OpError("bad path key")
    if path and isinstance(path[0], str) and path[0] in PROTECTED_ROOTS:
        raise OpError(f"{path[0]} cannot be changed by an op")
    return path


def apply(doc: Any, op: dict) -> dict:
    if not isinstance(op, dict):
        raise OpError("an op must be an object")
    kind = op.get("op")
    path = _check_path([] if op.get("path") is None else op["path"])
    if kind == "set":
        if not path:
            raise OpError("set needs a path")
        parent = resolve(doc, path[:-1])
        key = path[-1]
        has_value = "value" in op
        value = op.get("value")
        if isinstance(parent, list):
            if not has_value:
                raise OpError("cannot unset a list item, use del")
            idx = _locate(parent, key)
            if _is_id_step(key) and not _matches_id(value, key["id"]):
                raise OpError("a set through an id step must keep the id")
            old = parent[idx]
            parent[idx] = copy.deepcopy(value)
            return {"op": "set", "path": path, "value": value, "old": old}
        if not isinstance(parent, dict):
            raise OpError("set on a non-container")
        if not isinstance(key, str):
            raise OpError("only a string key sets into an object")
        if key == "id":
            raise OpError("ids cannot be changed")
        had = key in parent
        old = parent.get(key)
        if has_value:
            parent[key] = copy.deepcopy(value)
        else:
            parent.pop(key, None)
        norm: dict = {"op": "set", "path": path}
        if has_value:
            norm["value"] = value
        if had:
            norm["old"] = old
        return norm
    if kind == "ins":
        lst = resolve(doc, path)
        if not isinstance(lst, list):
            raise OpError("ins into a non-list")
        if "value" not in op:
            raise OpError("ins needs a value")
        idx = op.get("index")
        if idx is None:
            idx = len(lst)
        if not _is_index(idx) or not 0 <= idx <= len(lst):
            raise OpError(f"index {idx} out of range")
        lst.insert(idx, copy.deepcopy(op["value"]))
        return {"op": "ins", "path": path, "index": idx, "value": op["value"]}
    if kind == "del":
        lst = resolve(doc, path)
        if not isinstance(lst, list):
            raise OpError("del from a non-list")
        if isinstance(op.get("id"), str):
            idx = _find_index_by_id(lst, op["id"])
        else:
            idx = op.get("index")
            if not _is_index(idx) or not 0 <= idx < len(lst):
                raise OpError(f"index {idx} out of range")
        removed = lst.pop(idx)
        return {"op": "del", "path": path, "index": idx, "value": removed}
    if kind == "move":
        lst = resolve(doc, path)
        if not isinstance(lst, list):
            raise OpError("move in a non-list")
        if isinstance(op.get("id"), str):
            src = _find_index_by_id(lst, op["id"])
        else:
            src = op.get("from")
            if not _is_index(src) or not 0 <= src < len(lst):
                raise OpError(f"index {src} out of range")
        dst = op.get("to")
        if not _is_index(dst) or not 0 <= dst < len(lst):
            raise OpError(f"index {dst} out of range")
        lst.insert(dst, lst.pop(src))
        return {"op": "move", "path": path, "from": src, "to": dst}
    raise OpError(f"unknown op {kind}")


def invert(op: dict) -> dict:
    kind = op.get("op")
    if kind == "set":
        inv: dict = {"op": "set", "path": op["path"]}
        if "old" in op:
            inv["value"] = op["old"]
        if "value" in op:
            inv["old"] = op["value"]
        return inv
    if kind == "ins":
        if not _is_index(op.get("index")):
            raise OpError("ins is not normalised")
        return {"op": "del", "path": op["path"], "index": op["index"], "value": op["value"]}
    if kind == "del":
        if not _is_index(op.get("index")) or "value" not in op:
            raise OpError("del is not normalised")
        return {"op": "ins", "path": op["path"], "index": op["index"], "value": op["value"]}
    if kind == "move":
        if not _is_index(op.get("from")):
            raise OpError("move is not normalised")
        return {"op": "move", "path": op["path"], "from": op["to"], "to": op["from"]}
    raise OpError("unknown op")


def inverse_of(ops: list[dict]) -> list[dict]:
    return [invert(op) for op in reversed(ops)]


def apply_ops(doc: Any, ops: list[dict]) -> list[dict]:
    if not isinstance(ops, list):
        raise OpError("ops must be a list")
    done: list[dict] = []
    try:
        for op in ops:
            done.append(apply(doc, op))
    except Exception:
        for norm in reversed(done):
            apply(doc, invert(norm))
        raise
    return done


def make_transaction(doc: dict, label: str, ops: list[dict], origin: str = "user", coalesce: str | None = None,
                     id_: str | None = None, at: str | None = None) -> dict:
    norm = apply_ops(doc, ops)
    for inv in inverse_of(norm):
        apply(doc, inv)
    tx = {"id": id_ or new_id("x"), "label": label, "origin": origin, "ops": norm, "inverse": inverse_of(norm), "at": at or now_iso()}
    if coalesce:
        tx["coalesce"] = coalesce
    return tx


def apply_transaction(doc: dict, tx: dict, check: bool = True) -> dict:
    if not isinstance(tx, dict):
        raise OpError("a transaction must be an object")
    if tx.get("origin") not in ORIGINS:
        raise OpError(f"unknown origin {tx.get('origin')}")
    norm = apply_ops(doc, tx.get("ops"))
    if check:
        errors = validate(doc)
        if errors:
            for inv in inverse_of(norm):
                apply(doc, inv)
            raise OpError(f"invalid document: {errors[0]}", errors)
    return {**tx, "ops": norm, "inverse": inverse_of(norm)}


def undo_of(tx: dict, at: str | None = None) -> dict:
    return {"id": new_id("x"), "label": f"Undo {tx['label']}", "origin": "history", "ops": tx["inverse"], "inverse": tx["ops"], "at": at or now_iso()}


def redo_of(tx: dict, at: str | None = None) -> dict:
    return {"id": new_id("x"), "label": f"Redo {tx['label']}", "origin": "history", "ops": tx["ops"], "inverse": tx["inverse"], "at": at or now_iso()}


COALESCE_WINDOW_MS = 1000


def _key_equal(a: Any, b: Any) -> bool:
    if _is_id_step(a) and _is_id_step(b):
        return a["id"] == b["id"]
    if _is_id_step(a) or _is_id_step(b) or isinstance(a, bool) or isinstance(b, bool):
        return False
    return type(a) is type(b) and a == b


def _list_key(k: Any) -> bool:
    return _is_index(k) or _is_id_step(k)


def path_equal(p: list, q: list) -> bool:
    return len(p) == len(q) and all(_key_equal(a, b) for a, b in zip(p, q))


def may_overlap(p: list, q: list) -> bool:
    for a, b in zip(p, q):
        if _key_equal(a, b):
            continue
        if _list_key(a) and _list_key(b):
            continue
        return False
    return True


def same_value(a: Any, b: Any) -> bool:
    if isinstance(a, bool) or isinstance(b, bool):
        return isinstance(a, bool) and isinstance(b, bool) and a == b
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return a == b
    if isinstance(a, list):
        return isinstance(b, list) and len(a) == len(b) and all(same_value(x, y) for x, y in zip(a, b))
    if isinstance(a, dict):
        return isinstance(b, dict) and len(a) == len(b) and all(k in b and same_value(v, b[k]) for k, v in a.items())
    return type(a) is type(b) and a == b


def compact_ops(ops: list[dict]) -> list[dict]:
    out: list[dict] = []
    for op in ops:
        if op.get("op") == "set":
            for j in range(len(out) - 1, -1, -1):
                prev = out[j]
                if prev.get("op") == "set" and path_equal(prev["path"], op["path"]):
                    merged: dict = {"op": "set", "path": op["path"]}
                    if "value" in op:
                        merged["value"] = op["value"]
                    if "old" in prev:
                        merged["old"] = prev["old"]
                    del out[j]
                    op = merged
                    break
                if may_overlap(prev["path"], op["path"]):
                    break
            if "value" not in op:
                if "old" not in op:
                    continue
            elif "old" in op and same_value(op["value"], op["old"]):
                continue
        out.append(op)
    return out


def can_coalesce(prev: dict, nxt: dict) -> bool:
    key = prev.get("coalesce")
    if not key or key != nxt.get("coalesce"):
        return False
    if prev.get("origin") != nxt.get("origin") or prev.get("origin") == "history":
        return False
    try:
        dt = (parse_iso(nxt["at"]) - parse_iso(prev["at"])).total_seconds() * 1000
    except (KeyError, TypeError, ValueError):
        return False
    return 0 <= dt <= COALESCE_WINDOW_MS


def coalesce(prev: dict, nxt: dict) -> dict | None:
    if not can_coalesce(prev, nxt):
        return None
    ops = compact_ops(list(prev["ops"]) + list(nxt["ops"]))
    return {"id": prev["id"], "label": prev["label"], "origin": prev["origin"], "ops": ops, "inverse": inverse_of(ops),
            "at": nxt["at"], "coalesce": prev["coalesce"]}


def object_path(oid: str, *rest: Any) -> list:
    return ["objects", oid, *rest]


def atom_path(fid: str, aid: str, *rest: Any) -> list:
    return ["objects", fid, "atoms", aid, *rest]


def bond_path(fid: str, bid: str, *rest: Any) -> list:
    return ["objects", fid, "bonds", bid, *rest]


def page_path(pid: str, *rest: Any) -> list:
    return ["pages", {"id": pid}, *rest]


def delete_atoms_ops(frag: dict, atoms: list[str]) -> list[dict]:
    gone = set(atoms)
    ops = [{"op": "set", "path": bond_path(frag["id"], b["id"])} for b in frag["bonds"].values() if b["a"] in gone or b["b"] in gone]
    ops.extend({"op": "set", "path": atom_path(frag["id"], a)} for a in atoms if a in frag["atoms"])
    return ops
