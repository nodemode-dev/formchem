import base64
import math
import re
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field

from app.services.pictures import fonts

SVG = "{http://www.w3.org/2000/svg}"
XLINK = "{http://www.w3.org/1999/xlink}"
KAPPA = 0.5522847498307936
SKIP = {"metadata", "style", "title", "desc", "defs", "clipPath", "linearGradient", "radialGradient", "mask", "pattern", "symbol", "marker", "filter"}
INHERITED = ("fill", "fill-opacity", "fill-rule", "stroke", "stroke-width", "stroke-opacity", "stroke-linecap", "stroke-linejoin",
             "stroke-miterlimit", "stroke-dasharray", "stroke-dashoffset", "font-family", "font-size", "font-weight", "font-style",
             "text-anchor", "visibility", "clip-rule")
NAMED = {
    "black": (0, 0, 0), "white": (255, 255, 255), "red": (255, 0, 0), "green": (0, 128, 0), "blue": (0, 0, 255),
    "gray": (128, 128, 128), "grey": (128, 128, 128), "silver": (192, 192, 192), "maroon": (128, 0, 0), "purple": (128, 0, 128),
    "fuchsia": (255, 0, 255), "magenta": (255, 0, 255), "lime": (0, 255, 0), "olive": (128, 128, 0), "yellow": (255, 255, 0),
    "navy": (0, 0, 128), "teal": (0, 128, 128), "aqua": (0, 255, 255), "cyan": (0, 255, 255), "orange": (255, 165, 0),
    "darkgray": (169, 169, 169), "lightgray": (211, 211, 211), "brown": (165, 42, 42), "pink": (255, 192, 203),
}
_NUM = re.compile(r"[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?")
_PATH_TOKEN = re.compile(r"[MmZzLlHhVvCcSsQqTtAa]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?")
_TRANSFORM = re.compile(r"(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)")
_URL = re.compile(r"url\(\s*['\"]?#([^)'\"]+)['\"]?\s*\)")

Matrix = tuple[float, float, float, float, float, float]
IDENTITY: Matrix = (1.0, 0.0, 0.0, 1.0, 0.0, 0.0)


def mul(m: Matrix, n: Matrix) -> Matrix:
    a, b, c, d, e, f = m
    p, q, r, s, t, u = n
    return (a * p + c * q, b * p + d * q, a * r + c * s, b * r + d * s, a * t + c * u + e, b * t + d * u + f)


def apply(m: Matrix, x: float, y: float) -> tuple[float, float]:
    return (m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5])


def scale_of(m: Matrix) -> float:
    return math.sqrt(abs(m[0] * m[3] - m[1] * m[2])) or 1.0


@dataclass
class Item:
    kind: str
    segs: list = field(default_factory=list)
    fill: tuple | None = None
    fill_alpha: float = 1.0
    even_odd: bool = False
    stroke: tuple | None = None
    stroke_alpha: float = 1.0
    width: float = 1.0
    cap: int = 0
    join: int = 0
    miter: float = 4.0
    dash: list = field(default_factory=list)
    dash_offset: float = 0.0
    clip: list | None = None
    text: str = ""
    font: str = "Helvetica"
    text_matrix: Matrix = IDENTITY
    image: bytes = b""
    image_mime: str = ""
    image_matrix: Matrix = IDENTITY


@dataclass
class Drawing:
    width: float
    height: float
    items: list[Item]
    warnings: list[str]


def _floats(text: str | None) -> list[float]:
    return [float(v) for v in _NUM.findall(text or "")]


def _length(text: str | None, default: float = 0.0, font_size: float = 10.0) -> float:
    if text is None:
        return default
    s = text.strip()
    m = _NUM.match(s)
    if not m:
        return default
    v = float(m.group(0))
    unit = s[m.end():].strip().lower()
    return {"pt": 1.0, "px": 0.75, "in": 72.0, "mm": 72 / 25.4, "cm": 72 / 2.54, "pc": 12.0, "em": font_size}.get(unit, 1.0) * v if unit else v


def colour(text: str | None, current: tuple = (0, 0, 0)) -> tuple | None:
    if text is None:
        return None
    s = text.strip().lower()
    if not s or s in ("none", "transparent"):
        return None
    if s == "currentcolor":
        return current
    if s.startswith("#"):
        h = s[1:]
        if len(h) in (3, 4):
            return tuple(int(ch * 2, 16) / 255 for ch in h[:3])
        if len(h) in (6, 8):
            return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
        return None
    if s.startswith("rgb"):
        parts = re.findall(r"[-+]?\d*\.?\d+%?", s)[:3]
        out = []
        for p in parts:
            out.append(float(p[:-1]) / 100 if p.endswith("%") else float(p) / 255)
        return tuple(max(0.0, min(1.0, v)) for v in out) if len(out) == 3 else None
    found = NAMED.get(s)
    return tuple(v / 255 for v in found) if found else (0, 0, 0)


def _alpha_of(text: str | None) -> float:
    if not text:
        return 1.0
    s = text.strip().lower()
    if s.startswith("rgba") or s.startswith("#") and len(s) in (5, 9):
        if s.startswith("#"):
            h = s[1:]
            return int(h[-1] * 2, 16) / 255 if len(h) == 4 else int(h[-2:], 16) / 255
        parts = re.findall(r"[-+]?\d*\.?\d+%?", s)
        if len(parts) >= 4:
            p = parts[3]
            return float(p[:-1]) / 100 if p.endswith("%") else float(p)
    return 1.0


def parse_transform(text: str | None) -> Matrix:
    m = IDENTITY
    for name, raw in _TRANSFORM.findall(text or ""):
        v = _floats(raw)
        if name == "matrix" and len(v) == 6:
            n = tuple(v)
        elif name == "translate":
            n = (1, 0, 0, 1, v[0] if v else 0, v[1] if len(v) > 1 else 0)
        elif name == "scale":
            sx = v[0] if v else 1
            n = (sx, 0, 0, v[1] if len(v) > 1 else sx, 0, 0)
        elif name == "rotate":
            a = math.radians(v[0] if v else 0)
            r = (math.cos(a), math.sin(a), -math.sin(a), math.cos(a), 0, 0)
            if len(v) >= 3:
                n = mul(mul((1, 0, 0, 1, v[1], v[2]), r), (1, 0, 0, 1, -v[1], -v[2]))
            else:
                n = r
        elif name == "skewX":
            n = (1, 0, math.tan(math.radians(v[0] if v else 0)), 1, 0, 0)
        else:
            n = (1, math.tan(math.radians(v[0] if v else 0)), 0, 1, 0, 0)
        m = mul(m, n)
    return m


def _arc(x1, y1, rx, ry, phi, large, sweep, x2, y2) -> list[tuple]:
    if rx == 0 or ry == 0 or (x1 == x2 and y1 == y2):
        return [("L", x2, y2)]
    rx, ry = abs(rx), abs(ry)
    cp, sp = math.cos(math.radians(phi)), math.sin(math.radians(phi))
    dx, dy = (x1 - x2) / 2, (y1 - y2) / 2
    x1p, y1p = cp * dx + sp * dy, -sp * dx + cp * dy
    lam = (x1p / rx) ** 2 + (y1p / ry) ** 2
    if lam > 1:
        rx, ry = rx * math.sqrt(lam), ry * math.sqrt(lam)
    num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p
    den = rx * rx * y1p * y1p + ry * ry * x1p * x1p
    co = math.sqrt(max(0.0, num / den)) if den else 0.0
    if large == sweep:
        co = -co
    cxp, cyp = co * rx * y1p / ry, -co * ry * x1p / rx
    cx, cy = cp * cxp - sp * cyp + (x1 + x2) / 2, sp * cxp + cp * cyp + (y1 + y2) / 2

    def ang(ux, uy, vx, vy):
        a = math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)
        return a

    t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry)
    dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry)
    if not sweep and dt > 0:
        dt -= 2 * math.pi
    elif sweep and dt < 0:
        dt += 2 * math.pi
    n = max(1, int(math.ceil(abs(dt) / (math.pi / 2) - 1e-9)))
    step = dt / n
    k = 4 / 3 * math.tan(step / 4)
    out = []

    def rot(qx: float, qy: float) -> tuple[float, float]:
        return cx + cp * qx - sp * qy, cy + sp * qx + cp * qy

    for i in range(n):
        a0, a1 = t1 + i * step, t1 + (i + 1) * step
        p0x, p0y = rx * math.cos(a0), ry * math.sin(a0)
        p1x, p1y = rx * math.cos(a1), ry * math.sin(a1)
        a = rot(p0x - k * rx * math.sin(a0), p0y + k * ry * math.cos(a0))
        b = rot(p1x + k * rx * math.sin(a1), p1y - k * ry * math.cos(a1))
        e = rot(p1x, p1y)
        out.append(("C", a[0], a[1], b[0], b[1], e[0], e[1]))
    return out


def path_segments(d: str) -> list[tuple]:
    tokens = _PATH_TOKEN.findall(d or "")
    out: list[tuple] = []
    i = 0
    cmd = ""
    x = y = sx = sy = 0.0
    last_c = last_q = None

    def nums(n):
        nonlocal i
        vals = []
        for _ in range(n):
            if i >= len(tokens) or tokens[i].isalpha():
                raise ValueError("short path")
            vals.append(float(tokens[i]))
            i += 1
        return vals

    while i < len(tokens):
        if tokens[i].isalpha():
            cmd = tokens[i]
            i += 1
            if cmd in "Zz":
                out.append(("Z",))
                x, y = sx, sy
                last_c = last_q = None
                continue
        elif not cmd:
            break
        rel = cmd.islower()
        c = cmd.upper()
        try:
            if c == "M":
                px, py = nums(2)
                x, y = (x + px, y + py) if rel else (px, py)
                sx, sy = x, y
                out.append(("M", x, y))
                cmd = "l" if rel else "L"
                last_c = last_q = None
            elif c == "L":
                px, py = nums(2)
                x, y = (x + px, y + py) if rel else (px, py)
                out.append(("L", x, y))
                last_c = last_q = None
            elif c == "H":
                (px,) = nums(1)
                x = x + px if rel else px
                out.append(("L", x, y))
                last_c = last_q = None
            elif c == "V":
                (py,) = nums(1)
                y = y + py if rel else py
                out.append(("L", x, y))
                last_c = last_q = None
            elif c in "CS":
                if c == "C":
                    x1, y1, x2, y2, px, py = nums(6)
                    if rel:
                        x1, y1, x2, y2 = x1 + x, y1 + y, x2 + x, y2 + y
                else:
                    x2, y2, px, py = nums(4)
                    if rel:
                        x2, y2 = x2 + x, y2 + y
                    x1, y1 = (2 * x - last_c[0], 2 * y - last_c[1]) if last_c else (x, y)
                ex, ey = (x + px, y + py) if rel else (px, py)
                out.append(("C", x1, y1, x2, y2, ex, ey))
                last_c, last_q = (x2, y2), None
                x, y = ex, ey
            elif c in "QT":
                if c == "Q":
                    qx, qy, px, py = nums(4)
                    if rel:
                        qx, qy = qx + x, qy + y
                else:
                    px, py = nums(2)
                    qx, qy = (2 * x - last_q[0], 2 * y - last_q[1]) if last_q else (x, y)
                ex, ey = (x + px, y + py) if rel else (px, py)
                out.append(("C", x + 2 / 3 * (qx - x), y + 2 / 3 * (qy - y), ex + 2 / 3 * (qx - ex), ey + 2 / 3 * (qy - ey), ex, ey))
                last_q, last_c = (qx, qy), None
                x, y = ex, ey
            elif c == "A":
                rx, ry, phi, large, sweep, px, py = nums(7)
                ex, ey = (x + px, y + py) if rel else (px, py)
                out.extend(_arc(x, y, rx, ry, phi, int(large), int(sweep), ex, ey))
                x, y = ex, ey
                last_c = last_q = None
            else:
                break
        except ValueError:
            break
    return out


def _ellipse(cx, cy, rx, ry) -> list[tuple]:
    kx, ky = rx * KAPPA, ry * KAPPA
    return [("M", cx + rx, cy), ("C", cx + rx, cy + ky, cx + kx, cy + ry, cx, cy + ry), ("C", cx - kx, cy + ry, cx - rx, cy + ky, cx - rx, cy),
            ("C", cx - rx, cy - ky, cx - kx, cy - ry, cx, cy - ry), ("C", cx + kx, cy - ry, cx + rx, cy - ky, cx + rx, cy), ("Z",)]


def _rect(x, y, w, h, rx=0.0, ry=0.0) -> list[tuple]:
    if w <= 0 or h <= 0:
        return []
    rx, ry = min(rx, w / 2), min(ry, h / 2)
    if rx <= 0 or ry <= 0:
        return [("M", x, y), ("L", x + w, y), ("L", x + w, y + h), ("L", x, y + h), ("Z",)]
    kx, ky = rx * KAPPA, ry * KAPPA
    return [("M", x + rx, y), ("L", x + w - rx, y), ("C", x + w - rx + kx, y, x + w, y + ry - ky, x + w, y + ry),
            ("L", x + w, y + h - ry), ("C", x + w, y + h - ry + ky, x + w - rx + kx, y + h, x + w - rx, y + h),
            ("L", x + rx, y + h), ("C", x + rx - kx, y + h, x, y + h - ry + ky, x, y + h - ry),
            ("L", x, y + ry), ("C", x, y + ry - ky, x + rx - kx, y, x + rx, y), ("Z",)]


def _points(text: str | None) -> list[tuple[float, float]]:
    v = _floats(text)
    return [(v[i], v[i + 1]) for i in range(0, len(v) - 1, 2)]


def transform_segs(segs: list[tuple], m: Matrix) -> list[tuple]:
    out = []
    for s in segs:
        if s[0] == "Z":
            out.append(s)
        elif s[0] == "C":
            a, b, c = apply(m, s[1], s[2]), apply(m, s[3], s[4]), apply(m, s[5], s[6])
            out.append(("C", *a, *b, *c))
        else:
            out.append((s[0], *apply(m, s[1], s[2])))
    return out


def _local(tag: str) -> str:
    return tag.split("}", 1)[1] if tag.startswith("{") else tag


def _style_attrs(el: ET.Element) -> dict:
    out = dict(el.attrib)
    for part in (el.get("style") or "").split(";"):
        if ":" in part:
            k, v = part.split(":", 1)
            k = k.strip()
            if k and not k.startswith("--"):
                out[k] = v.strip()
    return out


class Reader:
    def __init__(self, root: ET.Element):
        self.root = root
        self.items: list[Item] = []
        self.warnings: list[str] = []
        self.ids = {el.get("id"): el for el in root.iter() if el.get("id")}
        self.fonts_ok = fonts.available()
        self._warned: set[str] = set()

    def warn(self, text: str) -> None:
        if text not in self._warned:
            self._warned.add(text)
            self.warnings.append(text)

    def paint(self, value: str | None, current: tuple) -> tuple[tuple | None, float]:
        if value is None:
            return None, 1.0
        found = _URL.search(value)
        if found:
            grad = self.ids.get(found.group(1))
            stops = [s for s in (grad.iter() if grad is not None else []) if _local(s.tag) == "stop"]
            cols = [colour(_style_attrs(s).get("stop-color", "black")) for s in stops]
            cols = [c for c in cols if c]
            if not cols:
                return None, 1.0
            self.warn("Gradient fills are drawn as one flat colour in PDF and EPS.")
            return tuple(sum(c[i] for c in cols) / len(cols) for i in range(3)), 1.0
        return colour(value, current), _alpha_of(value)

    def clip_for(self, attrs: dict, m: Matrix) -> list | None:
        found = _URL.search(attrs.get("clip-path") or "")
        if not found:
            return None
        clip = self.ids.get(found.group(1))
        if clip is None:
            return None
        segs: list[tuple] = []
        for kid in clip:
            ka = _style_attrs(kid)
            km = mul(m, parse_transform(ka.get("transform")))
            segs.extend(transform_segs(self.shape(_local(kid.tag), ka), km))
        return segs or None

    def shape(self, tag: str, a: dict) -> list[tuple]:
        num = lambda k, d=0.0: _length(a.get(k), d)
        if tag == "path":
            return path_segments(a.get("d", ""))
        if tag == "line":
            return [("M", num("x1"), num("y1")), ("L", num("x2"), num("y2"))]
        if tag in ("polyline", "polygon"):
            pts = _points(a.get("points"))
            if not pts:
                return []
            segs = [("M", *pts[0])] + [("L", *p) for p in pts[1:]]
            return segs + [("Z",)] if tag == "polygon" else segs
        if tag == "rect":
            rx, ry = a.get("rx"), a.get("ry")
            rxv = _length(rx if rx is not None else ry, 0.0)
            ryv = _length(ry if ry is not None else rx, 0.0)
            return _rect(num("x"), num("y"), num("width"), num("height"), rxv, ryv)
        if tag == "circle":
            r = num("r")
            return _ellipse(num("cx"), num("cy"), r, r) if r > 0 else []
        if tag == "ellipse":
            rx, ry = num("rx"), num("ry")
            return _ellipse(num("cx"), num("cy"), rx, ry) if rx > 0 and ry > 0 else []
        return []

    def walk(self, el: ET.Element, m: Matrix, inherited: dict, opacity: float, clip: list | None) -> None:
        tag = _local(el.tag)
        if tag in SKIP:
            return
        own = _style_attrs(el)
        if own.get("display") == "none":
            return
        style = dict(inherited)
        for k in INHERITED:
            if k in own:
                style[k] = own[k]
        if style.get("visibility") in ("hidden", "collapse") and tag != "g":
            return
        m = mul(m, parse_transform(own.get("transform")))
        try:
            opacity *= float(own.get("opacity", 1))
        except ValueError:
            pass
        clip = self.clip_for(own, m) or clip
        if tag in ("g", "svg", "a", "switch"):
            for kid in el:
                self.walk(kid, m, style, opacity, clip)
        elif tag == "text":
            self.text(el, m, style, opacity, clip)
        elif tag == "image":
            self.image(own, m, opacity, clip)
        else:
            segs = self.shape(tag, own)
            if segs:
                self.add_path(transform_segs(segs, m), style, m, opacity, clip, tag in ("line", "polyline"))

    def add_path(self, segs: list[tuple], style: dict, m: Matrix, opacity: float, clip: list | None, open_shape: bool) -> None:
        fill, fill_a = self.paint(style.get("fill", "black"), (0, 0, 0))
        if open_shape:
            fill = None
        stroke, stroke_a = self.paint(style.get("stroke"), (0, 0, 0))
        try:
            fill_a *= float(style.get("fill-opacity", 1)) * opacity
            stroke_a *= float(style.get("stroke-opacity", 1)) * opacity
        except ValueError:
            pass
        s = scale_of(m)
        width = _length(style.get("stroke-width"), 1.0) * s
        if stroke is not None and width <= 0:
            stroke = None
        if fill is None and stroke is None:
            return
        dash_raw = style.get("stroke-dasharray")
        dash = [] if not dash_raw or dash_raw.strip() == "none" else [max(0.0, v) * s for v in _floats(dash_raw)]
        if dash and len(dash) % 2:
            dash = dash * 2
        if dash and sum(dash) <= 0:
            dash = []
        self.items.append(Item(
            kind="path", segs=segs, fill=fill, fill_alpha=max(0.0, min(1.0, fill_a)), even_odd=style.get("fill-rule") == "evenodd",
            stroke=stroke, stroke_alpha=max(0.0, min(1.0, stroke_a)), width=width,
            cap={"butt": 0, "round": 1, "square": 2}.get(style.get("stroke-linecap", "butt"), 0),
            join={"miter": 0, "round": 1, "bevel": 2}.get(style.get("stroke-linejoin", "miter"), 0),
            miter=_length(style.get("stroke-miterlimit"), 4.0), dash=dash, dash_offset=_length(style.get("stroke-dashoffset"), 0.0) * s, clip=clip,
        ))

    def image(self, a: dict, m: Matrix, opacity: float, clip: list | None) -> None:
        href = a.get("href") or a.get(f"{XLINK}href") or ""
        found = re.match(r"data:(image/(?:png|jpeg|jpg));base64,(.*)$", href.strip(), re.S)
        if not found:
            self.warn("Pictures that are not embedded PNG or JPEG data were left out.")
            return
        try:
            data = base64.b64decode(re.sub(r"\s+", "", found.group(2)))
        except ValueError:
            return
        x, y = _length(a.get("x")), _length(a.get("y"))
        w, h = _length(a.get("width")), _length(a.get("height"))
        if w <= 0 or h <= 0:
            return
        place = mul(m, (w, 0, 0, h, x, y))
        self.items.append(Item(kind="image", image=data, image_mime=found.group(1).replace("jpg", "jpeg"), image_matrix=place, fill_alpha=opacity, clip=clip))

    def text(self, el: ET.Element, m: Matrix, style: dict, opacity: float, clip: list | None) -> None:
        if not self.fonts_ok:
            self.warn("Text was left out because the engine has no font tools; install fontTools to draw labels in PDF and EPS.")
            return
        pieces: list[tuple[str, dict, dict]] = []
        if el.text:
            pieces.append((el.text, style, {}))
        for kid in el:
            if _local(kid.tag) != "tspan":
                continue
            ka = _style_attrs(kid)
            ks = dict(style)
            for k in INHERITED:
                if k in ka:
                    ks[k] = ka[k]
            pieces.append((kid.text or "", ks, ka))
            if kid.tail:
                pieces.append((kid.tail, style, {}))
        pen_x, pen_y = _length(el.get("x"), 0.0), _length(el.get("y"), 0.0)
        chunks: list[list[tuple[str, dict, float, float]]] = [[]]
        for text, st, attrs in pieces:
            if "x" in attrs:
                if chunks[-1]:
                    chunks.append([])
                pen_x = _length(attrs.get("x"), pen_x)
            if "y" in attrs:
                pen_y = _length(attrs.get("y"), pen_y)
            if not text:
                continue
            size = _length(st.get("font-size"), 10.0)
            fam, bold, italic = st.get("font-family", "Arimo"), fonts.is_bold(st.get("font-weight")), (st.get("font-style") or "").lower() in ("italic", "oblique")
            width = fonts.advance(fam, bold, italic, text, size)
            chunks[-1].append((text, st, pen_x, pen_y))
            pen_x += width
        for chunk in chunks:
            if not chunk:
                continue
            anchor = chunk[0][1].get("text-anchor", "start")
            first = chunk[0][2]
            last_text, last_st, last_x, _ = chunk[-1]
            size = _length(last_st.get("font-size"), 10.0)
            end = last_x + fonts.advance(last_st.get("font-family", "Arimo"), fonts.is_bold(last_st.get("font-weight")),
                                         (last_st.get("font-style") or "").lower() in ("italic", "oblique"), last_text, size)
            shift = -(end - first) / 2 if anchor == "middle" else -(end - first) if anchor == "end" else 0.0
            for text, st, x, y in chunk:
                size = _length(st.get("font-size"), 10.0)
                fam, bold = st.get("font-family", "Arimo"), fonts.is_bold(st.get("font-weight"))
                italic = (st.get("font-style") or "").lower() in ("italic", "oblique")
                segs, _ = fonts.outline(fam, bold, italic, text, size, x + shift, y, m)
                fill, fill_a = self.paint(st.get("fill", "black"), (0, 0, 0))
                try:
                    fill_a *= float(st.get("fill-opacity", 1)) * opacity
                except ValueError:
                    pass
                if fill is None:
                    continue
                self.items.append(Item(kind="text", segs=segs, fill=fill, fill_alpha=max(0.0, min(1.0, fill_a)), clip=clip, text=text,
                                       font=fonts.pdf_base(fam, bold, italic), text_matrix=mul(m, (size, 0, 0, -size, x + shift, y))))


def read(svg: str | bytes) -> Drawing:
    root = ET.fromstring(svg.encode("utf-8") if isinstance(svg, str) else svg)
    if _local(root.tag) != "svg":
        raise ValueError("The picture is not an SVG document.")
    vb = _floats(root.get("viewBox"))
    width = _length(root.get("width"), vb[2] if len(vb) == 4 else 0.0)
    height = _length(root.get("height"), vb[3] if len(vb) == 4 else 0.0)
    if len(vb) != 4:
        vb = [0.0, 0.0, width, height]
    if width <= 0 or height <= 0 or vb[2] <= 0 or vb[3] <= 0:
        raise ValueError("The picture has no size.")
    sx, sy = width / vb[2], height / vb[3]
    page: Matrix = (sx, 0.0, 0.0, -sy, -vb[0] * sx, height + vb[1] * sy)
    reader = Reader(root)
    reader.walk(root, page, {"fill": "black"}, 1.0, None)
    return Drawing(width, height, reader.items, reader.warnings)
