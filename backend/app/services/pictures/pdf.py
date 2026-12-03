import io
import time
import zlib

from app import __version__
from app.services.pictures.svgdraw import Drawing, Item

SOURCE_MIME = "application/x-formchem+json"
SOURCE_NAME = "drawing.fchem.json"


def _n(v: float) -> str:
    s = f"{v:.3f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


def _pdf_string(text: str) -> bytes:
    try:
        raw = text.encode("latin-1")
        return b"(" + raw.replace(b"\\", b"\\\\").replace(b"(", b"\\(").replace(b")", b"\\)").replace(b"\r", b"\\r").replace(b"\n", b"\\n") + b")"
    except UnicodeEncodeError:
        return b"<FEFF" + text.encode("utf-16-be").hex().upper().encode("ascii") + b">"


def _win_ansi(text: str) -> bytes:
    text = text.replace("\u2212", "-").replace("\u2013", "-").replace("\u2022", "\x95").replace("\u00b7", "\xb7")
    raw = text.encode("cp1252", errors="replace")
    return b"(" + raw.replace(b"\\", b"\\\\").replace(b"(", b"\\(").replace(b")", b"\\)") + b")"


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


class _Images:
    def __init__(self):
        self.list: list[tuple[str, dict, bytes, bytes | None, dict | None]] = []

    def add(self, item: Item) -> str | None:
        name = f"Im{len(self.list) + 1}"
        if item.image_mime == "image/jpeg":
            try:
                from PIL import Image
                with Image.open(io.BytesIO(item.image)) as im:
                    w, h, mode = im.width, im.height, im.mode
            except Exception:
                return None
            space = "/DeviceGray" if mode == "L" else "/DeviceCMYK" if mode == "CMYK" else "/DeviceRGB"
            self.list.append((name, {"Width": w, "Height": h, "ColorSpace": space, "BitsPerComponent": 8, "Filter": "/DCTDecode"}, item.image, None, None))
            return name
        try:
            from PIL import Image
            with Image.open(io.BytesIO(item.image)) as im:
                im = im.convert("RGBA")
                w, h = im.size
                rgb = im.convert("RGB").tobytes()
                alpha = im.getchannel("A").tobytes()
        except Exception:
            return None
        smask = None if alpha.count(b"\xff") == len(alpha) else zlib.compress(alpha)
        mask_dict = {"Width": w, "Height": h, "ColorSpace": "/DeviceGray", "BitsPerComponent": 8, "Filter": "/FlateDecode"} if smask else None
        self.list.append((name, {"Width": w, "Height": h, "ColorSpace": "/DeviceRGB", "BitsPerComponent": 8, "Filter": "/FlateDecode"}, zlib.compress(rgb), smask, mask_dict))
        return name


def _content(drawing: Drawing, background: tuple | None) -> tuple[bytes, dict, dict, _Images, list[str]]:
    ops: list[str] = []
    states: dict[tuple[float, float], str] = {}
    fonts: dict[str, str] = {}
    images = _Images()
    warnings: list[str] = []

    def gs(fill_a: float, stroke_a: float) -> None:
        if fill_a >= 0.999 and stroke_a >= 0.999:
            return
        key = (round(fill_a, 3), round(stroke_a, 3))
        if key not in states:
            states[key] = f"GS{len(states) + 1}"
        ops.append(f"/{states[key]} gs")

    if background is not None:
        ops.append(f"{_n(background[0])} {_n(background[1])} {_n(background[2])} rg 0 0 {_n(drawing.width)} {_n(drawing.height)} re f")
    for item in drawing.items:
        ops.append("q")
        if item.clip:
            ops.extend(path_ops(item.clip))
            ops.append("W n")
        if item.kind == "image":
            name = images.add(item)
            if name is None:
                if "A picture inside the drawing could not be read and was left out." not in warnings:
                    warnings.append("A picture inside the drawing could not be read and was left out.")
                ops.append("Q")
                continue
            gs(item.fill_alpha, 1.0)
            a, b, c, d, e, f = item.image_matrix
            ops.append(f"{_n(a)} {_n(b)} {_n(-c)} {_n(-d)} {_n(c + e)} {_n(d + f)} cm")
            ops.append(f"/{name} Do")
            ops.append("Q")
            continue
        if item.kind == "text":
            gs(item.fill_alpha, 1.0)
            ops.extend(path_ops(item.segs))
            ops.append(f"{_n(item.fill[0])} {_n(item.fill[1])} {_n(item.fill[2])} rg f")
            if item.font not in fonts:
                fonts[item.font] = f"F{len(fonts) + 1}"
            a, b, c, d, e, f = item.text_matrix
            ops.append(f"BT 3 Tr /{fonts[item.font]} 1 Tf {_n(a)} {_n(b)} {_n(c)} {_n(d)} {_n(e)} {_n(f)} Tm " + _win_ansi(item.text).decode("latin-1") + " Tj ET")
            ops.append("Q")
            continue
        gs(item.fill_alpha if item.fill else 1.0, item.stroke_alpha if item.stroke else 1.0)
        ops.extend(path_ops(item.segs))
        if item.fill:
            ops.append(f"{_n(item.fill[0])} {_n(item.fill[1])} {_n(item.fill[2])} rg")
        if item.stroke:
            ops.append(f"{_n(item.stroke[0])} {_n(item.stroke[1])} {_n(item.stroke[2])} RG {_n(item.width)} w {item.cap} J {item.join} j {_n(max(1.0, item.miter))} M")
            ops.append(f"[{' '.join(_n(v) for v in item.dash)}] {_n(item.dash_offset)} d")
        if item.fill and item.stroke:
            ops.append("B*" if item.even_odd else "B")
        elif item.fill:
            ops.append("f*" if item.even_odd else "f")
        else:
            ops.append("S")
        ops.append("Q")
    return "\n".join(ops).encode("latin-1"), states, fonts, images, warnings


def _date() -> bytes:
    return time.strftime("D:%Y%m%d%H%M%SZ", time.gmtime()).encode("ascii")


def write(drawing: Drawing, title: str = "", source: str | None = None, background: tuple | None = None) -> tuple[bytes, list[str]]:
    content, states, fonts, images, warnings = _content(drawing, background)
    objects: list[bytes] = []

    def add(body: bytes) -> int:
        objects.append(body)
        return len(objects)

    def stream(head: dict, data: bytes) -> bytes:
        parts = [f"/{k} {v}" for k, v in head.items()]
        return b"<< " + " ".join(parts).encode("latin-1") + f" /Length {len(data)} >>\nstream\n".encode("latin-1") + data + b"\nendstream"

    catalog = add(b"")
    pages = add(b"")
    packed = zlib.compress(content)
    contents = add(stream({"Filter": "/FlateDecode"}, packed))
    font_refs = {}
    for base, name in fonts.items():
        font_refs[name] = add(f"<< /Type /Font /Subtype /Type1 /BaseFont /{base} /Encoding /WinAnsiEncoding >>".encode("latin-1"))
    image_refs = {}
    for name, head, data, smask, mask_head in images.list:
        extra = {}
        if smask is not None and mask_head is not None:
            extra["SMask"] = f"{add(stream({'Type': '/XObject', 'Subtype': '/Image', **mask_head}, smask))} 0 R"
        image_refs[name] = add(stream({"Type": "/XObject", "Subtype": "/Image", **head, **extra}, data))
    res = []
    if font_refs:
        res.append("/Font << " + " ".join(f"/{n} {r} 0 R" for n, r in font_refs.items()) + " >>")
    if states:
        res.append("/ExtGState << " + " ".join(f"/{n} << /ca {_n(k[0])} /CA {_n(k[1])} >>" for k, n in states.items()) + " >>")
    if image_refs:
        res.append("/XObject << " + " ".join(f"/{n} {r} 0 R" for n, r in image_refs.items()) + " >>")
    page = add(f"<< /Type /Page /Parent {pages} 0 R /MediaBox [0 0 {_n(drawing.width)} {_n(drawing.height)}] /Resources << {' '.join(res)} >> /Contents {contents} 0 R >>".encode("latin-1"))
    objects[pages - 1] = f"<< /Type /Pages /Kids [{page} 0 R] /Count 1 >>".encode("latin-1")
    names = b""
    if source:
        data = source.encode("utf-8")
        embedded = add(b"<< /Type /EmbeddedFile /Subtype /application#2Fx-formchem+json " + f"/Params << /Size {len(data)} /ModDate ".encode("latin-1") + _pdf_string(_date().decode()) + f" >> /Length {len(data)} >>\nstream\n".encode("latin-1") + data + b"\nendstream")
        spec = add(b"<< /Type /Filespec /F " + _pdf_string(SOURCE_NAME) + b" /UF " + _pdf_string(SOURCE_NAME) + f" /EF << /F {embedded} 0 R /UF {embedded} 0 R >> /AFRelationship /Source /Desc ".encode("latin-1") + _pdf_string("FormChem drawing: open this PDF in FormChem to edit it") + b" >>")
        names = f" /Names << /EmbeddedFiles << /Names [".encode("latin-1") + _pdf_string(SOURCE_NAME) + f" {spec} 0 R] >> >> /AF [{spec} 0 R]".encode("latin-1")
    objects[catalog - 1] = f"<< /Type /Catalog /Pages {pages} 0 R".encode("latin-1") + names + b" >>"
    info = add(b"<< /Title " + _pdf_string(title or "FormChem drawing") + b" /Creator " + _pdf_string(f"FormChem {__version__}") + b" /Producer " + _pdf_string(f"FormChem {__version__}") + b" /CreationDate " + _pdf_string(_date().decode()) + b" >>")
    out = io.BytesIO()
    out.write(b"%PDF-1.7\n%\xe2\xe3\xcf\xd3\n")
    offsets = []
    for i, body in enumerate(objects, start=1):
        offsets.append(out.tell())
        out.write(f"{i} 0 obj\n".encode("latin-1") + body + b"\nendobj\n")
    xref = out.tell()
    out.write(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode("latin-1"))
    for off in offsets:
        out.write(f"{off:010d} 00000 n \n".encode("latin-1"))
    out.write(f"trailer\n<< /Size {len(objects) + 1} /Root {catalog} 0 R /Info {info} 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode("latin-1"))
    return out.getvalue(), drawing.warnings + warnings
