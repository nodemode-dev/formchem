import base64
import io
import math
import time

from app import __version__
from app.services.pictures.svgdraw import Drawing, Item

SOURCE_LINE = "%FormChemSource:"
LINE = 76

PROLOG = """/fcdict 16 dict def fcdict begin
/m {moveto} bind def /l {lineto} bind def /c {curveto} bind def /h {closepath} bind def
end"""


def _n(v: float) -> str:
    s = f"{v:.3f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


def _ps_text(text: str) -> str:
    return text.replace("−", "-").encode("latin-1", errors="replace").decode("latin-1").replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)").replace("\n", " ")


def path_ops(segs: list[tuple]) -> list[str]:
    out = []
    for s in segs:
        if s[0] == "M":
            out.append(f"{_n(s[1])} {_n(s[2])} m")
        elif s[0] == "L":
            out.append(f"{_n(s[1])} {_n(s[2])} l")
        elif s[0] == "C":
            out.append(" ".join(_n(v) for v in s[1:]) + " c")
        else:
            out.append("h")
    return out


def _image(item: Item, background: tuple | None) -> list[str] | None:
    try:
        from PIL import Image
        with Image.open(io.BytesIO(item.image)) as im:
            im = im.convert("RGBA")
            base = Image.new("RGBA", im.size, tuple(int(v * 255) for v in (background or (1, 1, 1))) + (255,))
            base.alpha_composite(im)
            rgb = base.convert("RGB")
            w, h = rgb.size
            data = base64.a85encode(rgb.tobytes(), wrapcol=LINE, adobe=True).decode("ascii")
    except Exception:
        return None
    a, b, c, d, e, f = item.image_matrix
    return [
        "gsave",
        f"[{_n(a)} {_n(b)} {_n(-c)} {_n(-d)} {_n(c + e)} {_n(d + f)}] concat",
        "/DeviceRGB setcolorspace",
        f"<< /ImageType 1 /Width {w} /Height {h} /BitsPerComponent 8 /Decode [0 1 0 1 0 1] /ImageMatrix [{w} 0 0 {-h} 0 {h}] /DataSource currentfile /ASCII85Decode filter >> image",
        data,
        "grestore",
    ]


def write(drawing: Drawing, title: str = "", source: str | None = None, background: tuple | None = None) -> tuple[bytes, list[str]]:
    warnings = list(drawing.warnings)
    body: list[str] = []
    if background is not None:
        body.append(f"{_n(background[0])} {_n(background[1])} {_n(background[2])} setrgbcolor 0 0 {_n(drawing.width)} {_n(drawing.height)} rectfill")
    seen_alpha = False
    for item in drawing.items:
        alpha = item.fill_alpha if item.kind != "path" or item.fill else item.stroke_alpha
        if alpha < 0.999:
            seen_alpha = True
        if alpha <= 0.001:
            continue
        body.append("gsave")
        if item.clip:
            body.extend(path_ops(item.clip))
            body.append("clip newpath")
        if item.kind == "image":
            ops = _image(item, background)
            if ops is None:
                warnings.append("A picture inside the drawing could not be read and was left out.")
            else:
                body.extend(ops)
            body.append("grestore")
            continue
        if item.kind == "text":
            body.extend(path_ops(item.segs))
            body.append(f"{_n(item.fill[0])} {_n(item.fill[1])} {_n(item.fill[2])} setrgbcolor fill")
            body.append(f"% text: ({_ps_text(item.text)})")
            body.append("grestore")
            continue
        if item.fill:
            body.extend(path_ops(item.segs))
            body.append(f"{_n(item.fill[0])} {_n(item.fill[1])} {_n(item.fill[2])} setrgbcolor {'eofill' if item.even_odd else 'fill'}")
        if item.stroke:
            body.extend(path_ops(item.segs))
            body.append(f"{_n(item.stroke[0])} {_n(item.stroke[1])} {_n(item.stroke[2])} setrgbcolor {_n(item.width)} setlinewidth {item.cap} setlinecap {item.join} setlinejoin {_n(max(1.0, item.miter))} setmiterlimit")
            body.append(f"[{' '.join(_n(v) for v in item.dash)}] {_n(item.dash_offset)} setdash stroke")
        body.append("grestore")
    if seen_alpha:
        warnings.append("EPS has no transparency, so see-through parts are drawn solid.")
    head = [
        "%!PS-Adobe-3.0 EPSF-3.0",
        f"%%BoundingBox: 0 0 {math.ceil(drawing.width)} {math.ceil(drawing.height)}",
        f"%%HiResBoundingBox: 0 0 {_n(drawing.width)} {_n(drawing.height)}",
        f"%%Title: {_ps_text(title or 'FormChem drawing')}",
        f"%%Creator: FormChem {__version__}",
        f"%%CreationDate: {time.strftime('%Y-%m-%d %H:%M:%S', time.gmtime())}",
        "%%LanguageLevel: 2",
        "%%Pages: 1",
        "%%EndComments",
    ]
    if source:
        packed = base64.b64encode(source.encode("utf-8")).decode("ascii")
        head.append("% FormChem drawing: open this file in FormChem to edit it")
        head.extend(f"{SOURCE_LINE}{packed[i:i + LINE]}" for i in range(0, len(packed), LINE))
    head += ["%%BeginProlog", PROLOG, "%%EndProlog", "%%Page: 1 1", "fcdict begin", "gsave"]
    tail = ["grestore", "end", "showpage", "%%Trailer", "%%EOF", ""]
    return "\n".join(head + body + tail).encode("latin-1"), warnings
