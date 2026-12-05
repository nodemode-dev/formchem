import copy
import json
import math
import threading
from dataclasses import dataclass, field
from pathlib import Path

from app import __version__
from app.services import model

DATA_DIR = Path(__file__).resolve().parents[1] / "data" / "demos"
MANIFEST = "demos.json"
KINDS = ("drawing", "reaction", "stereo", "3d", "spectrum")


class DemoError(Exception):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


@dataclass
class Demo:
    id: str
    file: str
    title: str
    description: str
    kind: str
    doc: dict = field(default_factory=dict)


@dataclass
class Catalogue:
    stamp: tuple = ()
    demos: list[Demo] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)


_lock = threading.Lock()
_cache = Catalogue()


def _stamp(directory: Path) -> tuple:
    try:
        return tuple(sorted((p.name, p.stat().st_mtime_ns, p.stat().st_size) for p in directory.glob("*.json")))
    except OSError:
        return ()


def _text(raw: dict, key: str) -> str:
    found = raw.get(key)
    return found.strip() if isinstance(found, str) else ""


def _read(directory: Path) -> Catalogue:
    out = Catalogue(stamp=_stamp(directory))
    try:
        listing = json.loads((directory / MANIFEST).read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        out.errors.append(f"{MANIFEST}: {exc}")
        return out
    seen: set[str] = set()
    for raw in listing.get("demos") or [] if isinstance(listing, dict) else []:
        if not isinstance(raw, dict):
            continue
        did, name = _text(raw, "id"), _text(raw, "file")
        if not did or not name or did in seen or Path(name).name != name:
            out.errors.append(f"{MANIFEST}: an entry without a usable id or file ({did or name or '?'})")
            continue
        try:
            doc = json.loads((directory / name).read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            out.errors.append(f"{name}: {exc}")
            continue
        problems = model.validate(doc)
        if problems:
            out.errors.append(f"{name}: {problems[0]}")
            continue
        seen.add(did)
        kind = _text(raw, "kind")
        out.demos.append(Demo(did, name, _text(raw, "title") or str(doc.get("title") or did), _text(raw, "description"),
                              kind if kind in KINDS else "drawing", doc))
    return out


def catalogue(directory: Path | None = None) -> Catalogue:
    global _cache
    folder = directory or DATA_DIR
    if directory is not None:
        return _read(folder)
    with _lock:
        if _cache.stamp != _stamp(folder) or not _cache.stamp:
            _cache = _read(folder)
        return _cache


def find(demo_id: str) -> Demo:
    for d in catalogue().demos:
        if d.id == demo_id:
            return d
    raise DemoError(f"There is no demo called {demo_id}.", 404)


VALENCE = {"N": 3, "O": 2, "S": 2, "P": 3, "B": 3, "F": 1, "Cl": 1, "Br": 1, "I": 1, "Se": 2}
CPK = {"C": "#8c8c8c", "H": "#e6e6e6", "O": "#e0473a", "N": "#3f63d8", "S": "#d9b100", "P": "#e08a1e", "F": "#5fbf5f", "Cl": "#3fae3f"}
FONT = 10.0
SPACING = 2.6
KNOCK = 4.6
SPECTRUM_LINES = {"s": 1, "d": 2, "t": 3, "q": 4, "quint": 5, "sext": 6, "sept": 7}


def _n(v: float) -> str:
    return f"{round(v, 2):g}"


def _esc(s: str) -> str:
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


def _num(v: object) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool)


class _Box:
    def __init__(self) -> None:
        self.x0 = self.y0 = float("inf")
        self.x1 = self.y1 = float("-inf")

    def take(self, x: float, y: float) -> None:
        self.x0, self.y0, self.x1, self.y1 = min(self.x0, x), min(self.y0, y), max(self.x1, x), max(self.y1, y)

    def ok(self) -> bool:
        return self.x0 <= self.x1 and self.y0 <= self.y1


def _bond_order(b: dict) -> float:
    o = b.get("order", 1)
    return float(o) if _num(o) else 0.0


def _label(frag: dict, aid: str) -> tuple[str, int, bool, int] | None:
    a = frag["atoms"][aid]
    el = a.get("element") or "C"
    bonds = [b for b in frag.get("bonds", {}).values() if aid in (b.get("a"), b.get("b"))]
    charge = int(a.get("charge") or 0)
    if isinstance(a.get("label"), str) and a["label"]:
        return a["label"], 0, False, charge
    if el == "C" and bonds and not charge:
        return None
    if isinstance(a.get("hydrogens"), int):
        h = a["hydrogens"]
    else:
        base = VALENCE.get(el, 4 if el == "C" else 0)
        used = sum(_bond_order(b) for b in bonds)
        h = max(0, int(round(base + (charge if el in ("N", "P") else -abs(charge)) - used)))
    others = [frag["atoms"].get(b["b"] if b.get("a") == aid else b.get("a")) for b in bonds]
    mean = sum(o["x"] for o in others if o) / max(1, len([o for o in others if o])) if others else a["x"]
    return el, h, bool(others) and mean > a["x"] + 0.1, charge


def _label_svg(frag: dict, aid: str, found: tuple[str, int, bool, int]) -> str:
    a = frag["atoms"][aid]
    text, h, before, charge = found
    small = f'font-size="{_n(FONT * 0.75)}"'
    hs = "" if not h else f"<tspan>H</tspan>" + (f'<tspan {small} dy="2.5">{h}</tspan><tspan dy="-2.5"></tspan>' if h > 1 else "")
    sign = "" if not charge else f'<tspan {small} dy="-4">{"" if abs(charge) == 1 else abs(charge)}{"+" if charge > 0 else "-"}</tspan>'
    body = f"<tspan>{_esc(text)}</tspan>"
    if before:
        return f'<text x="{_n(a["x"] + 3.4)}" y="{_n(a["y"] + 3.6)}" text-anchor="end">{hs}{body}{sign}</text>'
    return f'<text x="{_n(a["x"] - 3.4)}" y="{_n(a["y"] + 3.6)}" text-anchor="start">{body}{hs}{sign}</text>'


def _side(frag: dict, b: dict) -> float:
    pa, pb = frag["atoms"][b["a"]], frag["atoms"][b["b"]]
    want = b.get("double", "auto")
    if want == "left":
        return -1.0
    if want == "right":
        return 1.0
    if want == "centre":
        return 0.0
    dx, dy = pb["x"] - pa["x"], pb["y"] - pa["y"]
    total = 0.0
    for o in frag["bonds"].values():
        if o is b:
            continue
        for end in ("a", "b"):
            if o.get(end) in (b["a"], b["b"]):
                other = frag["atoms"].get(o["b"] if end == "a" else o["a"])
                if other:
                    cross = dx * (other["y"] - pa["y"]) - dy * (other["x"] - pa["x"])
                    total += 1 if cross > 0 else -1 if cross < 0 else 0
    return 0.0 if abs(total) < 0.5 else (1.0 if total > 0 else -1.0)


def _line(x1: float, y1: float, x2: float, y2: float, extra: str = "") -> str:
    return f'<line x1="{_n(x1)}" y1="{_n(y1)}" x2="{_n(x2)}" y2="{_n(y2)}"{extra}/>'


def _fragment_svg(frag: dict, box: _Box) -> str:
    atoms = frag.get("atoms") or {}
    labels = {aid: f for aid in atoms if (f := _label(frag, aid))}
    out: list[str] = []
    for a in atoms.values():
        box.take(a["x"], a["y"])
    for b in (frag.get("bonds") or {}).values():
        pa, pb = atoms.get(b.get("a")), atoms.get(b.get("b"))
        if not pa or not pb:
            continue
        dx, dy = pb["x"] - pa["x"], pb["y"] - pa["y"]
        length = (dx * dx + dy * dy) ** 0.5 or 1.0
        ux, uy = dx / length, dy / length
        ca, cb = (KNOCK if b["a"] in labels else 0), (KNOCK if b["b"] in labels else 0)
        x1, y1, x2, y2 = pa["x"] + ux * ca, pa["y"] + uy * ca, pb["x"] - ux * cb, pb["y"] - uy * cb
        stereo, order = b.get("stereo", "none"), b.get("order", 1)
        px, py = -uy * 1.6, ux * 1.6
        if stereo in ("wedge", "hollow"):
            fill = ' class="is-fill"' if stereo == "wedge" else ""
            out.append(f'<path{fill} d="M{_n(x1)} {_n(y1)}L{_n(x2 + px)} {_n(y2 + py)}L{_n(x2 - px)} {_n(y2 - py)}Z"/>')
        elif stereo == "hash":
            steps = max(3, round(length / 2.5))
            for i in range(1, steps + 1):
                f = i / steps
                cx, cy = x1 + (x2 - x1) * f, y1 + (y2 - y1) * f
                out.append(_line(cx + px * f, cy + py * f, cx - px * f, cy - py * f))
        elif order in (2, 1.5):
            side = _side(frag, b)
            dash = ' stroke-dasharray="1.6 1.4"' if order == 1.5 else ""
            if side == 0:
                ox, oy = -uy * SPACING / 2, ux * SPACING / 2
                out.append(_line(x1 + ox, y1 + oy, x2 + ox, y2 + oy))
                out.append(_line(x1 - ox, y1 - oy, x2 - ox, y2 - oy, dash))
            else:
                nx, ny = -uy * side, ux * side
                trim = 0 if (ca or cb) else SPACING * 0.9
                out.append(_line(x1, y1, x2, y2))
                out.append(_line(x1 + nx * SPACING + ux * trim, y1 + ny * SPACING + uy * trim,
                                 x2 + nx * SPACING - ux * trim, y2 + ny * SPACING - uy * trim, dash))
        elif order == 3:
            ox, oy = -uy * SPACING, ux * SPACING
            out += [_line(x1, y1, x2, y2), _line(x1 + ox, y1 + oy, x2 + ox, y2 + oy), _line(x1 - ox, y1 - oy, x2 - ox, y2 - oy)]
        else:
            dash = ' stroke-dasharray="2 1.5"' if b.get("dashed") or not _num(order) else ""
            out.append(_line(x1, y1, x2, y2, dash))
    text = "".join(_label_svg(frag, aid, f) for aid, f in labels.items())
    return f'<g>{"".join(out)}</g><g class="is-text">{text}</g>'


def _head(x: float, y: float, ux: float, uy: float) -> str:
    bx, by = x - ux * 5, y - uy * 5
    return f'<path class="is-fill" d="M{_n(x)} {_n(y)}L{_n(bx - uy * 2)} {_n(by + ux * 2)}L{_n(bx + uy * 2)} {_n(by - ux * 2)}Z"/>'


def _arrow_svg(o: dict, box: _Box) -> str:
    x1, y1, x2, y2 = (float(o.get(k) or 0) for k in ("x1", "y1", "x2", "y2"))
    box.take(x1, y1)
    box.take(x2, y2)
    dx, dy = x2 - x1, y2 - y1
    c = (dx * dx + dy * dy) ** 0.5
    if c < 0.5:
        return ""
    ux, uy = dx / c, dy / c
    bend = float(o.get("bend") or 0)
    if o.get("type") == "arc" and not bend:
        bend = 180.0
    if abs(bend) > 0.5:
        theta = math.radians(abs(bend))
        r = c / (2 * math.sin(theta / 2)) if abs(math.sin(theta / 2)) > 1e-6 else c
        sag = (c / 2) * math.tan(math.radians(bend) / 4)
        mx, my = (x1 + x2) / 2 + uy * sag, (y1 + y2) / 2 - ux * sag
        box.take(mx, my)
        half = math.radians(bend) / 2
        tx, ty = ux * math.cos(half) - uy * math.sin(half), uy * math.cos(half) + ux * math.sin(half)
        arc = f'<path d="M{_n(x1)} {_n(y1)}A{_n(r)} {_n(r)} 0 {1 if abs(bend) > 180 else 0} {1 if bend > 0 else 0} {_n(x2)} {_n(y2)}"/>'
        return arc + _head(x2, y2, tx, ty)
    kind = o.get("type") or "forward"
    if kind in ("equilibrium", "equilibrium_unbalanced", "reversible"):
        ox, oy = -uy * 1.6, ux * 1.6
        return (_line(x1 + ox, y1 + oy, x2 + ox, y2 + oy) + _line(x1 - ox, y1 - oy, x2 - ox, y2 - oy)
                + _head(x2 + ox, y2 + oy, ux, uy) + _head(x1 - ox, y1 - oy, -ux, -uy))
    dash = ' stroke-dasharray="3 2"' if kind == "dashed" or o.get("dashed") else ""
    out = _line(x1, y1, x2 - ux * 3, y2 - uy * 3, dash)
    if (o.get("head") or "full") != "none":
        out += _head(x2, y2, ux, uy)
    if kind == "resonance" or (o.get("tail") or "none") not in ("none",):
        out += _head(x1, y1, -ux, -uy)
    return out


def _text_svg(o: dict, box: _Box) -> str:
    if not _num(o.get("x")) or not _num(o.get("y")) or not isinstance(o.get("runs"), list):
        return ""
    lines: list[list[dict]] = [[]]
    for r in o["runs"]:
        if not isinstance(r, dict) or not isinstance(r.get("t"), str):
            continue
        parts = r["t"].split("\n")
        for i, part in enumerate(parts):
            if i:
                lines.append([])
            if part:
                lines[-1].append({**r, "t": part})
    x, y, w = float(o["x"]), float(o["y"]), o.get("w")
    align = o.get("align") or "l"
    anchor, ax = "start", x
    if _num(w) and align in ("c", "r"):
        anchor, ax = ("middle", x + w / 2) if align == "c" else ("end", x + w)
    out = []
    for i, line in enumerate(lines):
        base = y + FONT * 0.85 + i * FONT * 1.2
        spans = []
        for r in line:
            t = _esc(r["t"])
            weight = ' font-weight="700"' if r.get("b") else ""
            if r.get("sub"):
                spans.append(f'<tspan font-size="{_n(FONT * 0.75)}" dy="2.5"{weight}>{t}</tspan><tspan dy="-2.5"></tspan>')
            elif r.get("sup"):
                spans.append(f'<tspan font-size="{_n(FONT * 0.75)}" dy="-4"{weight}>{t}</tspan><tspan dy="4"></tspan>')
            else:
                spans.append(f"<tspan{weight}>{t}</tspan>")
        width = sum(len(r["t"]) for r in line) * FONT * 0.55
        left = ax - (width / 2 if anchor == "middle" else width if anchor == "end" else 0)
        box.take(left, base - FONT)
        box.take(left + width, base + 2)
        out.append(f'<text x="{_n(ax)}" y="{_n(base)}" text-anchor="{anchor}">{"".join(spans)}</text>')
    return f'<g class="is-text">{"".join(out)}</g>'


def _frame(o: dict, box: _Box) -> tuple[float, float, float, float] | None:
    if not all(_num(o.get(k)) for k in ("x", "y", "w", "h")):
        return None
    x, y, w, h = float(o["x"]), float(o["y"]), float(o["w"]), float(o["h"])
    box.take(x, y)
    box.take(x + w, y + h)
    return x, y, w, h


def _model3d_svg(o: dict, objects: dict, box: _Box) -> str:
    f = _frame(o, box)
    if f is None:
        return ""
    x, y, w, h = f
    out = [f'<rect x="{_n(x)}" y="{_n(y)}" width="{_n(w)}" height="{_n(h)}" rx="4" opacity="0.35"/>']
    frag = objects.get((o.get("source") or {}).get("fragment") or "")
    confs = frag.get("conformers") if isinstance(frag, dict) else None
    if not confs:
        return "".join(out)
    active = next((c for c in confs if c.get("id") == frag.get("conformer")), confs[0])
    pts: dict[str, tuple[float, float, float]] = {}
    for aid, p in (active.get("coords") or {}).items():
        pts[aid] = tuple(p)
    for aid, hs in (active.get("h") or {}).items():
        for i, p in enumerate(hs):
            pts[f"{aid}:h{i}"] = tuple(p)
    if not pts:
        return "".join(out)
    cx = sum(p[0] for p in pts.values()) / len(pts)
    cy = sum(p[1] for p in pts.values()) / len(pts)
    cz = sum(p[2] for p in pts.values()) / len(pts)
    ay, ax = math.radians(35), math.radians(20)
    rot = {}
    for k, (px, py, pz) in pts.items():
        px, py, pz = px - cx, py - cy, pz - cz
        px, pz = px * math.cos(ay) + pz * math.sin(ay), -px * math.sin(ay) + pz * math.cos(ay)
        py, pz = py * math.cos(ax) - pz * math.sin(ax), py * math.sin(ax) + pz * math.cos(ax)
        rot[k] = (px, -py, pz)
    span = max(max(abs(p[0]) for p in rot.values()) * 2 / (w * 0.85), max(abs(p[1]) for p in rot.values()) * 2 / (h * 0.85), 1e-6)
    proj = {k: (x + w / 2 + p[0] / span, y + h / 2 + p[1] / span, p[2]) for k, p in rot.items()}
    bonds = [(b["a"], b["b"]) for b in (frag.get("bonds") or {}).values() if b.get("a") in proj and b.get("b") in proj]
    bonds += [(k.split(":")[0], k) for k in proj if ":h" in k]
    for a, b in sorted(bonds, key=lambda ab: proj[ab[0]][2] + proj[ab[1]][2]):
        out.append(_line(proj[a][0], proj[a][1], proj[b][0], proj[b][1], ' stroke-width="1.4"'))
    atoms = frag.get("atoms") or {}
    for k in sorted(proj, key=lambda k: proj[k][2]):
        el = "H" if ":h" in k else (atoms.get(k) or {}).get("element", "C")
        r = 1.6 if el == "H" else 2.6
        out.append(f'<circle cx="{_n(proj[k][0])}" cy="{_n(proj[k][1])}" r="{_n(r)}" fill="{CPK.get(el, "#b07cd0")}" stroke-width="0.4"/>')
    return f'<g>{"".join(out)}</g>'


def _spectrum_svg(o: dict, box: _Box) -> str:
    f = _frame(o, box)
    if f is None:
        return ""
    x, y, w, h = f
    view = o.get("view") if isinstance(o.get("view"), dict) else {}
    hi = float(view.get("x_from", 220 if o.get("nucleus") == "13C" else 10))
    lo = float(view.get("x_to", 0))
    base = y + h - 12
    out = [_line(x, base, x + w, base)]
    for i in range(6):
        tx = x + w * i / 5
        out.append(_line(tx, base, tx, base + 3))
    integrals = [i for i in o.get("integrals") or [] if isinstance(i, dict) and _num(i.get("value"))]
    top = max([float(i["value"]) for i in integrals] or [1.0])
    freq = float(((o.get("source") or {}).get("predicted") or {}).get("frequency") or 400)
    sticks = []
    for m in o.get("multiplets") or []:
        if not isinstance(m, dict) or not _num(m.get("shift")) or hi == lo:
            continue
        area = next((float(i["value"]) for i in integrals if _num(i.get("from")) and _num(i.get("to"))
                     and min(i["from"], i["to"]) <= m["shift"] <= max(i["from"], i["to"])), 1.0)
        n = SPECTRUM_LINES.get(str(m.get("kind")), 1)
        j = (m.get("j") or [7.0])[0] / freq if n > 1 else 0
        weights = [math.comb(n - 1, k) for k in range(n)]
        for k, wt in enumerate(weights):
            ppm = m["shift"] + (k - (n - 1) / 2) * j
            sticks.append((ppm, area / top * wt / max(weights)))
    for ppm, frac in sticks:
        sx = x + (hi - ppm) / (hi - lo) * w
        out.append(_line(sx, base, sx, base - frac * (h - 24) * 0.75))
    return f'<g>{"".join(out)}</g>'


def _plus_svg(o: dict, box: _Box) -> str:
    if not _num(o.get("x")) or not _num(o.get("y")):
        return ""
    x, y, s = float(o["x"]), float(o["y"]), 4.0
    box.take(x - s, y - s)
    box.take(x + s, y + s)
    return _line(x - s, y, x + s, y) + _line(x, y - s, x, y + s)


def _table_svg(o: dict, box: _Box) -> str:
    cols = [c for c in o.get("cols") or [] if _num(c)]
    rows = [r for r in o.get("rows") or [] if isinstance(r, dict)]
    if not cols or not rows or not _num(o.get("x")) or not _num(o.get("y")):
        return ""
    x, y = float(o["x"]), float(o["y"])
    w, h = sum(cols), sum(float(r.get("h") or 18) for r in rows)
    box.take(x, y)
    box.take(x + w, y + h)
    return f'<rect x="{_n(x)}" y="{_n(y)}" width="{_n(w)}" height="{_n(h)}" opacity="0.5"/>'


def _object_svg(o: dict, objects: dict, box: _Box, depth: int = 0) -> str:
    kind = o.get("kind")
    if kind == "fragment":
        return _fragment_svg(o, box)
    if kind == "arrow":
        return _arrow_svg(o, box)
    if kind in ("text", "caption"):
        return _text_svg(o, box)
    if kind == "plus":
        return _plus_svg(o, box)
    if kind == "model3d":
        return _model3d_svg(o, objects, box)
    if kind == "spectrum":
        return _spectrum_svg(o, box)
    if kind == "table":
        return _table_svg(o, box)
    if kind == "line" and isinstance(o.get("points"), list):
        pts = [p for p in o["points"] if isinstance(p, list) and len(p) == 2 and all(_num(v) for v in p)]
        for p in pts:
            box.take(p[0], p[1])
        return f'<polyline points="{" ".join(f"{_n(p[0])},{_n(p[1])}" for p in pts)}"/>' if len(pts) > 1 else ""
    if kind in ("shape", "image", "tlc", "bracket"):
        f = _frame(o, box)
        return f'<rect x="{_n(f[0])}" y="{_n(f[1])}" width="{_n(f[2])}" height="{_n(f[3])}" opacity="0.5"/>' if f else ""
    if kind == "group" and depth < 8:
        return "".join(_object_svg(objects[c], objects, box, depth + 1) for c in o.get("children") or [] if isinstance(objects.get(c), dict))
    return ""


def thumbnail(doc: dict, aspect: float = 4 / 3) -> str:
    objects = doc.get("objects") or {}
    pages = doc.get("pages") or []
    order = pages[0].get("order") or [] if pages and isinstance(pages[0], dict) else []
    box = _Box()
    body = "".join(_object_svg(objects[i], objects, box) for i in order if isinstance(objects.get(i), dict))
    if not box.ok():
        return ""
    pad = 8.0
    w, h = box.x1 - box.x0 + 2 * pad, box.y1 - box.y0 + 2 * pad
    if w / h < aspect:
        w = h * aspect
    else:
        h = w / aspect
    vx, vy = (box.x0 + box.x1) / 2 - w / 2, (box.y0 + box.y1) / 2 - h / 2
    return (f'<svg xmlns="http://www.w3.org/2000/svg" class="fc-demo-th" viewBox="{_n(vx)} {_n(vy)} {_n(w)} {_n(h)}" '
            f'preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false" font-family="Arimo, Arial, sans-serif" '
            f'font-size="{_n(FONT)}" fill="none" stroke="currentColor" stroke-width="0.8" stroke-linecap="round" '
            f'stroke-linejoin="round"><style>.is-fill{{fill:currentColor}}.is-text text{{fill:currentColor;stroke:none}}</style>{body}</svg>')


_thumbs: dict[tuple, str] = {}


def thumbnail_of(d: Demo) -> str:
    key = (d.id, catalogue().stamp)
    found = _thumbs.get(key)
    if found is None:
        found = thumbnail(d.doc)
        if len(_thumbs) > 64:
            _thumbs.clear()
        _thumbs[key] = found
    return found


def summary(d: Demo) -> dict:
    objects = d.doc.get("objects") or {}
    counts: dict[str, int] = {}
    for o in objects.values():
        if isinstance(o, dict) and isinstance(o.get("kind"), str):
            counts[o["kind"]] = counts.get(o["kind"], 0) + 1
    return {"id": d.id, "title": d.title, "description": d.description, "kind": d.kind, "objects": counts, "thumbnail": thumbnail_of(d)}


def listing() -> dict:
    found = catalogue()
    return {"demos": [summary(d) for d in found.demos], "count": len(found.demos), "errors": found.errors}


def copy_of(demo_id: str) -> dict:
    d = find(demo_id)
    doc = copy.deepcopy(d.doc)
    now = model.now_iso()
    doc["id"] = model.new_id("d")
    doc["title"] = d.title
    doc["created"] = doc["modified"] = now
    meta = doc.get("meta") if isinstance(doc.get("meta"), dict) else {}
    meta = {k: v for k, v in meta.items() if k not in ("imported", "source_path")}
    meta["app"] = f"formchem {__version__}"
    doc["meta"] = meta
    return doc


async def open_copy(demo_id: str) -> dict:
    from app.services.hub import HUB
    from app.services.store import STORE
    doc = copy_of(demo_id)
    s = STORE.add(doc, dirty=False)
    await HUB.broadcast_all({"t": "opened", "doc": s.id, "info": STORE.info(s)})
    STORE.schedule_derive(s)
    return {**STORE.info(s), "demo": demo_id}
