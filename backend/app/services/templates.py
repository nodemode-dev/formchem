import copy
import json
import math
import re
import sys
import threading
from dataclasses import dataclass, field
from pathlib import Path

from app.core import config
from app.services.chem import DEFAULT_BOND_LENGTH, io
from app.services.model import ELEMENTS, new_id

BUILTIN_DIR = Path(__file__).resolve().parents[1] / "data" / "templates"
MAX_FILE_BYTES = 4 * 1024 * 1024
ID_OK = set("abcdefghijklmnopqrstuvwxyz0123456789-_")
INCHIKEY = re.compile(r"[A-Z]{14}-[A-Z]{10}-[A-Z]")
_LOCK = threading.RLock()


@dataclass
class Template:
    id: str
    name: str
    category: str
    tags: list[str]
    source: dict
    origin: str
    objects: list[dict] | None = None
    order: list[str] = field(default_factory=list)
    error: str | None = None
    inchikey: str | None = None


@dataclass
class Catalogue:
    categories: list[dict]
    templates: dict[str, Template]
    stamp: tuple


_catalogues: dict[str, Catalogue] = {}


def builtin_dir() -> Path:
    if getattr(sys, "frozen", False):
        return config.resource_dir() / "templates"
    return BUILTIN_DIR


def user_dir() -> Path:
    return config.data_dir() / "templates"


def glassware_dir() -> Path:
    return builtin_dir() / "glassware"


def _files(roots: tuple[tuple[Path, str], ...] | None = None) -> list[tuple[Path, str]]:
    out: list[tuple[Path, str]] = []
    for root, origin in roots or ((builtin_dir(), "builtin"), (user_dir(), "user")):
        try:
            out.extend((p, origin) for p in sorted(root.glob("*.json")) if p.is_file())
        except OSError:
            continue
    return out


def _stamp(files: list[tuple[Path, str]]) -> tuple:
    marks = []
    for p, _ in files:
        try:
            st = p.stat()
            marks.append((str(p), st.st_mtime_ns, st.st_size))
        except OSError:
            continue
    return tuple(marks)


def _slug(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    s = value.strip().lower()
    return s if 0 < len(s) <= 64 and set(s) <= ID_OK else None


def _source(raw: dict) -> dict | None:
    if isinstance(raw.get("smiles"), str) and raw["smiles"].strip():
        return {"smiles": raw["smiles"].strip()}
    ring = raw.get("ring")
    if isinstance(ring, dict):
        els, orders = ring.get("elements"), ring.get("orders")
        if (isinstance(els, list) and 3 <= len(els) <= 12 and all(e in ELEMENTS for e in els)
                and isinstance(orders, list) and len(orders) == len(els) and all(o in (1, 2, 3, 1.5) for o in orders)):
            return {"ring": {"elements": els, "orders": orders}}
        return None
    objects = raw.get("objects")
    if isinstance(objects, list) and objects and all(isinstance(o, dict) and isinstance(o.get("id"), str) and isinstance(o.get("kind"), str) for o in objects):
        return {"objects": objects, "order": raw.get("order") if isinstance(raw.get("order"), list) else None}
    return None


def _read_file(path: Path, origin: str, cats: dict[str, dict], found: dict[str, Template]) -> None:
    try:
        if path.stat().st_size > MAX_FILE_BYTES:
            return
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return
    if not isinstance(data, dict) or not isinstance(data.get("templates"), list):
        return
    cat = _slug(data.get("category")) or _slug(path.stem) or "templates"
    name = data.get("name") if isinstance(data.get("name"), str) and data.get("name") else cat.replace("-", " ").capitalize()
    order = data.get("order") if isinstance(data.get("order"), (int, float)) else 1000
    entry = cats.setdefault(cat, {"id": cat, "name": name, "order": order, "origin": origin, "count": 0})
    for raw in data["templates"]:
        if not isinstance(raw, dict):
            continue
        tid = _slug(raw.get("id"))
        src = _source(raw)
        if not tid or not src:
            continue
        if origin == "user":
            tid = f"user-{tid}"
        if tid in found:
            continue
        tags = [t for t in raw.get("tags", []) if isinstance(t, str)] if isinstance(raw.get("tags"), list) else []
        label = raw.get("name") if isinstance(raw.get("name"), str) and raw.get("name") else tid
        key = raw.get("inchikey") if isinstance(raw.get("inchikey"), str) and INCHIKEY.fullmatch(raw["inchikey"]) else None
        found[tid] = Template(tid, label, cat, tags, src, origin, inchikey=key)
        entry["count"] += 1


def _load(kind: str, files: list[tuple[Path, str]]) -> Catalogue:
    with _LOCK:
        stamp = _stamp(files)
        have = _catalogues.get(kind)
        if have is not None and have.stamp == stamp:
            return have
        cats: dict[str, dict] = {}
        found: dict[str, Template] = {}
        for path, origin in files:
            _read_file(path, origin, cats, found)
        ordered = sorted((c for c in cats.values() if c["count"]), key=lambda c: (c["order"], c["name"].lower()))
        made = Catalogue([{k: c[k] for k in ("id", "name", "count", "origin")} for c in ordered], found, stamp)
        _catalogues[kind] = made
        return made


def catalogue() -> Catalogue:
    return _load("templates", _files())


def glassware_catalogue() -> Catalogue:
    return _load("glassware", _files(((glassware_dir(), "builtin"),)))


def _ring(spec: dict, length: float) -> list[dict]:
    els, orders = spec["elements"], spec["orders"]
    n = len(els)
    radius = length / (2 * math.sin(math.pi / n))
    start = -90.0 - 180.0 / n
    pts = []
    for k in range(n):
        phi = math.radians(start + k * 360.0 / n)
        pts.append((radius * math.cos(phi), -radius * math.sin(phi)))
    x0, y0 = min(p[0] for p in pts), min(p[1] for p in pts)
    atoms = {f"a{k + 1}": {"id": f"a{k + 1}", "element": els[k], "x": round(pts[k][0] - x0, 3), "y": round(pts[k][1] - y0, 3)} for k in range(n)}
    bonds = {f"b{k + 1}": {"id": f"b{k + 1}", "a": f"a{k + 1}", "b": f"a{(k + 1) % n + 1}", "order": orders[k]} for k in range(n)}
    return [{"id": "f1", "kind": "fragment", "atoms": atoms, "bonds": bonds}]


def _smiles(text: str) -> list[dict]:
    res = io.read_text(text, "smiles", DEFAULT_BOND_LENGTH, (0.0, 0.0))
    frags = [f for f in res.fragments if f.get("atoms")]
    if not frags:
        raise ValueError(res.warnings[0]["text"] if res.warnings else "no structure")
    return frags


def _top_level(objects: list[dict], order: list | None) -> list[str]:
    ids = [o["id"] for o in objects]
    if order and all(isinstance(i, str) and i in ids for i in order):
        return list(order)
    inside = {c for o in objects if o.get("kind") == "group" for c in o.get("children", []) if isinstance(c, str)}
    return [i for i in ids if i not in inside]


def _build(t: Template) -> None:
    if t.objects is not None or t.error:
        return
    try:
        if "smiles" in t.source:
            objs = _smiles(t.source["smiles"])
            order = None
        elif "ring" in t.source:
            objs = _ring(t.source["ring"], DEFAULT_BOND_LENGTH)
            order = None
        else:
            objs = copy.deepcopy(t.source["objects"])
            order = t.source.get("order")
        t.objects = objs
        t.order = _top_level(objs, order)
    except Exception as exc:
        t.error = str(exc) or type(exc).__name__


def _points(o: dict) -> list[tuple[float, float]]:
    kind = o.get("kind")
    num = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
    if kind == "fragment":
        return [(a["x"], a["y"]) for a in o.get("atoms", {}).values() if num(a.get("x")) and num(a.get("y"))]
    if kind == "line":
        return [(p[0], p[1]) for p in o.get("points", []) if isinstance(p, list) and len(p) >= 2 and num(p[0]) and num(p[1])]
    if kind == "arrow":
        return [(o[k1], o[k2]) for k1, k2 in (("x1", "y1"), ("x2", "y2")) if num(o.get(k1)) and num(o.get(k2))]
    if num(o.get("x")) and num(o.get("y")):
        x, y = o["x"], o["y"]
        w = o["w"] if num(o.get("w")) else 0
        h = o["h"] if num(o.get("h")) else 0
        return [(x, y), (x + w, y + h)]
    return []


def bounds(objects: list[dict]) -> dict:
    pts = [p for o in objects for p in _points(o)]
    if not pts:
        return {"x": 0, "y": 0, "w": 0, "h": 0}
    x0, y0 = min(p[0] for p in pts), min(p[1] for p in pts)
    x1, y1 = max(p[0] for p in pts), max(p[1] for p in pts)
    return {"x": round(x0, 3), "y": round(y0, 3), "w": round(x1 - x0, 3), "h": round(y1 - y0, 3)}


def _scaled(objects: list[dict], k: float) -> list[dict]:
    if abs(k - 1) < 1e-9:
        return objects
    for o in objects:
        if o.get("kind") != "fragment":
            continue
        for a in o.get("atoms", {}).values():
            a["x"] = round(a["x"] * k, 3)
            a["y"] = round(a["y"] * k, 3)
    return objects


def _fresh(objects: list[dict], order: list[str]) -> tuple[list[dict], list[str]]:
    used: set[str] = set()

    def make(prefix: str) -> str:
        while True:
            i = new_id(prefix)
            if i not in used:
                used.add(i)
                return i

    obj_ids = {o["id"]: make("f" if o.get("kind") == "fragment" else "o") for o in objects}
    out = []
    for raw in objects:
        o = copy.deepcopy(raw)
        o["id"] = obj_ids[raw["id"]]
        if o.get("kind") == "fragment":
            atom_ids = {k: make("a") for k in o.get("atoms", {})}
            o["atoms"] = {atom_ids[k]: {**a, "id": atom_ids[k]} for k, a in o.get("atoms", {}).items()}
            bonds = {}
            for b in o.get("bonds", {}).values():
                if b.get("a") in atom_ids and b.get("b") in atom_ids:
                    bid = make("b")
                    bonds[bid] = {**b, "id": bid, "a": atom_ids[b["a"]], "b": atom_ids[b["b"]]}
            o["bonds"] = bonds
        elif o.get("kind") == "group":
            o["children"] = [obj_ids[c] for c in o.get("children", []) if c in obj_ids]
        for key in ("rows", "lanes"):
            for item in o.get(key, []) if isinstance(o.get(key), list) else []:
                if isinstance(item, dict) and "id" in item:
                    item["id"] = make("l")
        out.append(o)
    return out, [obj_ids[i] for i in order if i in obj_ids]


def _summary(t: Template) -> dict:
    out = {"id": t.id, "name": t.name, "category": t.category, "tags": t.tags, "origin": t.origin}
    if t.inchikey:
        out["inchikey"] = t.inchikey
    return out


def listing(with_objects: bool = False, source: Catalogue | None = None) -> dict:
    cat = source or catalogue()
    items = []
    with _LOCK:
        for t in cat.templates.values():
            item = _summary(t)
            if with_objects:
                _build(t)
                if t.error:
                    item["error"] = t.error
                else:
                    item["objects"] = t.objects
                    item["order"] = t.order
                    item["bounds"] = bounds(t.objects or [])
            items.append(item)
    order = {c["id"]: i for i, c in enumerate(cat.categories)}
    items.sort(key=lambda i: order.get(i["category"], len(order)))
    return {"categories": cat.categories, "templates": items, "count": len(items)}


def fragment(template_id: str, bond_length: float | None = None, source: Catalogue | None = None) -> dict | None:
    cat = source or catalogue()
    t = cat.templates.get(template_id)
    if t is None:
        return None
    with _LOCK:
        _build(t)
        if t.error:
            raise ValueError(f"template {template_id} could not be built: {t.error}")
        base = copy.deepcopy(t.objects or [])
        order = list(t.order)
    k = (bond_length / DEFAULT_BOND_LENGTH) if bond_length else 1.0
    objects, top = _fresh(_scaled(base, k), order)
    return {**_summary(t), "objects": objects, "order": top, "bounds": bounds(objects)}


def glassware_listing(with_objects: bool = False) -> dict:
    return listing(with_objects, glassware_catalogue())


def glassware_item(item_id: str) -> dict | None:
    return fragment(item_id, None, glassware_catalogue())
