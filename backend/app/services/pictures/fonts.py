import io
import logging
import threading
from functools import lru_cache
from pathlib import Path

from app.core import config

FAMILY_MAP = {
    "arial": "Arimo",
    "helvetica": "Arimo",
    "helvetica neue": "Arimo",
    "arimo": "Arimo",
    "sans-serif": "Arimo",
    "times": "Tinos",
    "times new roman": "Tinos",
    "tinos": "Tinos",
    "serif": "Tinos",
}
FILES = {
    ("Arimo", False): ("Arimo-VariableFont_wght.ttf", True),
    ("Arimo", True): ("Arimo-Italic-VariableFont_wght.ttf", True),
    ("Tinos", False): ("Tinos-Regular.ttf", False),
    ("Tinos", True): ("Tinos-Italic.ttf", False),
}
TINOS_BOLD = {False: "Tinos-Bold.ttf", True: "Tinos-BoldItalic.ttf"}
PDF_BASE = {
    ("Arimo", False, False): "Helvetica",
    ("Arimo", True, False): "Helvetica-Bold",
    ("Arimo", False, True): "Helvetica-Oblique",
    ("Arimo", True, True): "Helvetica-BoldOblique",
    ("Tinos", False, False): "Times-Roman",
    ("Tinos", True, False): "Times-Bold",
    ("Tinos", False, True): "Times-Italic",
    ("Tinos", True, True): "Times-BoldItalic",
}
_LOCK = threading.Lock()
logging.getLogger("fontTools").setLevel(logging.ERROR)


class FontsMissing(RuntimeError):
    pass


def available() -> bool:
    try:
        import fontTools  # noqa: F401
    except ImportError:
        return False
    return fonts_dir() is not None


def fonts_dir() -> Path | None:
    places = []
    dist = config.dist_dir()
    if dist is not None:
        places.append(dist / "fonts")
    places.append(Path(__file__).resolve().parents[4] / "frontend" / "public" / "fonts")
    for place in places:
        if (place / "Arimo-VariableFont_wght.ttf").is_file():
            return place
    return None


def bundled(family_list: str) -> str:
    for raw in (family_list or "").split(","):
        name = raw.strip().strip("'\"").lower()
        if name in FAMILY_MAP:
            return FAMILY_MAP[name]
    return "Arimo"


def is_bold(weight: str | None) -> bool:
    if not weight:
        return False
    w = weight.strip().lower()
    if w in ("bold", "bolder"):
        return True
    try:
        return int(w) >= 600
    except ValueError:
        return False


def pdf_base(family: str, bold: bool, italic: bool) -> str:
    return PDF_BASE[(bundled(family), bold, italic)]


@lru_cache(maxsize=8)
def face_bytes(family: str, bold: bool, italic: bool) -> bytes:
    try:
        from fontTools.ttLib import TTFont
        from fontTools.varLib import instancer
    except ImportError as exc:
        raise FontsMissing("fontTools is not installed in the engine") from exc
    folder = fonts_dir()
    if folder is None:
        raise FontsMissing("the bundled label fonts were not found")
    fam = bundled(family)
    if fam == "Tinos" and bold:
        return (folder / TINOS_BOLD[italic]).read_bytes()
    name, variable = FILES[(fam, italic)]
    if not variable:
        return (folder / name).read_bytes()
    with _LOCK:
        font = TTFont(str(folder / name))
        static = instancer.instantiateVariableFont(font, {"wght": 700 if bold else 400}, inplace=False, updateFontNames=False)
        static.recalcTimestamp = False
        buf = io.BytesIO()
        static.save(buf)
    return buf.getvalue()


@lru_cache(maxsize=8)
def face(family: str, bold: bool, italic: bool):
    from fontTools.ttLib import TTFont
    return TTFont(io.BytesIO(face_bytes(bundled(family), bold, italic)), lazy=False)


def subset_woff(family: str, bold: bool, italic: bool, text: str) -> bytes:
    from fontTools import subset
    from fontTools.ttLib import TTFont
    font = TTFont(io.BytesIO(face_bytes(bundled(family), bold, italic)), recalcTimestamp=False)
    opts = subset.Options()
    opts.flavor = "woff"
    opts.layout_features = ["kern", "liga", "clig", "calt", "locl", "mark", "mkmk"]
    opts.name_IDs = ["*"]
    opts.name_languages = ["*"]
    opts.notdef_outline = True
    opts.drop_tables += ["DSIG"]
    sub = subset.Subsetter(opts)
    sub.populate(text=text or " ")
    sub.subset(font)
    buf = io.BytesIO()
    font.flavor = "woff"
    font.save(buf)
    return buf.getvalue()


class _Recorder:
    def __init__(self, glyphset, matrix):
        from fontTools.pens.basePen import BasePen
        from fontTools.pens.transformPen import TransformPen

        out = self.out = []

        class Pen(BasePen):
            def _moveTo(self, p):
                out.append(("M", p[0], p[1]))

            def _lineTo(self, p):
                out.append(("L", p[0], p[1]))

            def _curveToOne(self, p1, p2, p3):
                out.append(("C", p1[0], p1[1], p2[0], p2[1], p3[0], p3[1]))

            def _closePath(self):
                out.append(("Z",))

            def _endPath(self):
                pass

        self.pen = TransformPen(Pen(glyphset), matrix)


def outline(family: str, bold: bool, italic: bool, text: str, size: float, x: float, y: float, matrix=(1, 0, 0, 1, 0, 0)) -> tuple[list[tuple], float]:
    font = face(family, bold, italic)
    upm = font["head"].unitsPerEm
    cmap = font.getBestCmap() or {}
    glyphs = font.getGlyphSet()
    hmtx = font["hmtx"]
    k = size / upm
    a, b, c, d, e, f = matrix
    segs: list[tuple] = []
    pen_x = x
    for ch in text:
        name = cmap.get(ord(ch)) or ".notdef"
        if name not in glyphs:
            name = ".notdef"
        gx = (k, 0, 0, -k, pen_x, y)
        full = (a * gx[0] + c * gx[1], b * gx[0] + d * gx[1], a * gx[2] + c * gx[3], b * gx[2] + d * gx[3],
                a * gx[4] + c * gx[5] + e, b * gx[4] + d * gx[5] + f)
        rec = _Recorder(glyphs, full)
        glyphs[name].draw(rec.pen)
        segs.extend(rec.out)
        pen_x += hmtx[name][0] * k
    return segs, pen_x - x


def advance(family: str, bold: bool, italic: bool, text: str, size: float) -> float:
    font = face(family, bold, italic)
    upm = font["head"].unitsPerEm
    cmap = font.getBestCmap() or {}
    hmtx = font["hmtx"]
    return sum(hmtx[cmap.get(ord(ch)) or ".notdef"][0] for ch in text) * size / upm
