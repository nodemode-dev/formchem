import math

Box = tuple[float, float, float, float]

TEXT_ADVANCE = 0.55
LINE_HEIGHT = 1.2
LABEL_PAD = 0.4
DEFAULT_FONT = 10.0
HYDRIDE_FIRST = {"O", "S", "Se", "Te", "F", "Cl", "Br", "I"}


def _num(v: object) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def union(boxes: list[Box]) -> Box | None:
    found = [b for b in boxes if b is not None]
    if not found:
        return None
    return (min(b[0] for b in found), min(b[1] for b in found), max(b[2] for b in found), max(b[3] for b in found))


def centre(box: Box) -> tuple[float, float]:
    return ((box[0] + box[2]) / 2, (box[1] + box[3]) / 2)


def _rect(obj: dict) -> Box | None:
    x, y, w, h = obj.get("x"), obj.get("y"), obj.get("w"), obj.get("h")
    if not all(_num(v) for v in (x, y, w, h)):
        return None
    rot = obj.get("rot")
    if not _num(rot) or not rot:
        return (x, y, x + w, y + h)
    cx, cy = x + w / 2, y + h / 2
    t = math.radians(rot)
    c, s = math.cos(t), math.sin(t)
    pts = [(cx + dx * c + dy * s, cy - dx * s + dy * c) for dx in (-w / 2, w / 2) for dy in (-h / 2, h / 2)]
    return (min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts))


def fragment_box(frag: dict, style: dict) -> Box | None:
    atoms = [a for a in (frag.get("atoms") or {}).values() if isinstance(a, dict) and _num(a.get("x")) and _num(a.get("y"))]
    if not atoms:
        return None
    size = float((style.get("label_font") or {}).get("size") or DEFAULT_FONT)
    boxes = []
    for a in atoms:
        if a.get("element") != "C" or a.get("label") or a.get("show_carbon") == "always" or len(atoms) == 1:
            shown = str(a.get("label") or a.get("element") or "")
            half = max(1, len(shown)) * size * TEXT_ADVANCE / 2 + LABEL_PAD
            left = right = half
            if len(atoms) == 1 and not a.get("label") and a.get("element") not in ("H", "*", "R#"):
                if a.get("element") in HYDRIDE_FIRST:
                    left += 2 * size * TEXT_ADVANCE
                else:
                    right += 2 * size * TEXT_ADVANCE
            boxes.append((a["x"] - left, a["y"] - size * 0.6, a["x"] + right, a["y"] + size * 0.6))
        else:
            boxes.append((a["x"], a["y"], a["x"], a["y"]))
    return union(boxes)


def _run_size(run: dict, style: dict) -> float:
    if _num(run.get("size")):
        return float(run["size"])
    return float((style.get("caption_font") or {}).get("size") or DEFAULT_FONT)


def text_box(obj: dict, style: dict) -> Box | None:
    x, y = obj.get("x"), obj.get("y")
    if not _num(x) or not _num(y):
        return None
    lines: list[float] = [0.0]
    heights: list[float] = [0.0]
    for run in obj.get("runs") or []:
        if not isinstance(run, dict):
            continue
        size = _run_size(run, style) * (0.75 if run.get("sub") or run.get("sup") else 1.0)
        parts = str(run.get("t") or "").split("\n")
        for n, part in enumerate(parts):
            if n:
                lines.append(0.0)
                heights.append(0.0)
            lines[-1] += len(part) * size * TEXT_ADVANCE
            heights[-1] = max(heights[-1], size)
    base = float((style.get("caption_font") or {}).get("size") or DEFAULT_FONT)
    width = float(obj["w"]) if _num(obj.get("w")) and obj["w"] > 0 else max(lines)
    height = sum((h or base) * LINE_HEIGHT for h in heights)
    align = obj.get("align") or "l"
    left = x
    if not _num(obj.get("w")):
        left = x - width / 2 if align == "c" else x - width if align == "r" else x
    return _rect({"x": left, "y": y, "w": width, "h": height, "rot": obj.get("rot")})


def arrow_points(obj: dict) -> tuple[tuple[float, float], tuple[float, float]] | None:
    vals = [obj.get(k) for k in ("x1", "y1", "x2", "y2")]
    if not all(_num(v) for v in vals):
        return None
    return (float(vals[0]), float(vals[1])), (float(vals[2]), float(vals[3]))


def arrow_box(obj: dict) -> Box | None:
    ends = arrow_points(obj)
    if ends is None:
        return None
    (x1, y1), (x2, y2) = ends
    pts = [(x1, y1), (x2, y2)]
    bend = obj.get("bend")
    if _num(bend) and bend:
        mx, my = (x1 + x2) / 2, (y1 + y2) / 2
        dx, dy = x2 - x1, y2 - y1
        sag = math.tan(math.radians(bend) / 4) * math.hypot(dx, dy) / 2
        length = math.hypot(dx, dy) or 1.0
        pts.append((mx + dy / length * sag, my - dx / length * sag))
    return (min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts))


def plus_box(obj: dict, style: dict) -> Box | None:
    x, y = obj.get("x"), obj.get("y")
    if not _num(x) or not _num(y):
        return None
    size = float(obj["size"]) if _num(obj.get("size")) else 0.6 * float(style.get("bond_length") or 14.4)
    return (x - size / 2, y - size / 2, x + size / 2, y + size / 2)


def table_box(obj: dict) -> Box | None:
    x, y = obj.get("x"), obj.get("y")
    if not _num(x) or not _num(y):
        return None
    w = sum(float(c) for c in obj.get("cols") or [] if _num(c))
    h = sum(float(r.get("h") or 0) for r in obj.get("rows") or [] if isinstance(r, dict) and _num(r.get("h") or 0))
    return (x, y, x + w, y + h)


def object_box(doc: dict, oid: str, style: dict, depth: int = 0) -> Box | None:
    obj = (doc.get("objects") or {}).get(oid)
    if not isinstance(obj, dict) or depth > 32:
        return None
    kind = obj.get("kind")
    if kind == "fragment":
        return fragment_box(obj, style)
    if kind in ("text", "caption"):
        return text_box(obj, style)
    if kind == "arrow":
        return arrow_box(obj)
    if kind == "plus":
        return plus_box(obj, style)
    if kind == "group":
        return union([object_box(doc, c, style, depth + 1) for c in obj.get("children") or [] if isinstance(c, str)])
    if kind == "table":
        return table_box(obj)
    if kind == "line":
        pts = [p for p in obj.get("points") or [] if isinstance(p, list) and len(p) == 2 and all(_num(v) for v in p)]
        return (min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts)) if pts else None
    if kind == "orbital":
        x, y, size = obj.get("x"), obj.get("y"), obj.get("size")
        if all(_num(v) for v in (x, y, size)):
            return (x - size, y - size, x + size, y + size)
        return None
    return _rect(obj)


def has_fragment(doc: dict, oid: str, depth: int = 0) -> bool:
    obj = (doc.get("objects") or {}).get(oid)
    if not isinstance(obj, dict) or depth > 32:
        return False
    if obj.get("kind") == "fragment":
        return bool(obj.get("atoms"))
    if obj.get("kind") == "group":
        return any(has_fragment(doc, c, depth + 1) for c in obj.get("children") or [] if isinstance(c, str))
    return False


class Frame:
    def __init__(self, tail: tuple[float, float], head: tuple[float, float]):
        self.tail = tail
        dx, dy = head[0] - tail[0], head[1] - tail[1]
        self.length = math.hypot(dx, dy)
        k = self.length or 1.0
        self.ux, self.uy = dx / k, dy / k

    def along(self, p: tuple[float, float]) -> float:
        return (p[0] - self.tail[0]) * self.ux + (p[1] - self.tail[1]) * self.uy

    def across(self, p: tuple[float, float]) -> float:
        return (p[0] - self.tail[0]) * self.uy - (p[1] - self.tail[1]) * self.ux

    def project(self, box: Box) -> tuple[float, float, float, float]:
        corners = [(box[0], box[1]), (box[2], box[1]), (box[0], box[3]), (box[2], box[3])]
        s = [self.along(c) for c in corners]
        t = [self.across(c) for c in corners]
        return min(s), max(s), min(t), max(t)
