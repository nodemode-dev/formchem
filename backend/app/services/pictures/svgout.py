import re
import xml.etree.ElementTree as ET

from app.services.pictures import fonts
from app.services.pictures.svgdraw import IDENTITY, INHERITED, SKIP, SVG, Reader, _local, _style_attrs

KEEP = ("transform", "opacity", "clip-path", "id", "visibility")
_XMLNS = re.compile(r"xmlns:([A-Za-z_][\w.-]*)=\"([^\"]+)\"")
_FACE = re.compile(r"@font-face\s*\{[^}]*\}")


def _n(v: float) -> str:
    s = f"{v:.3f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


def path_data(segs: list[tuple]) -> str:
    out = []
    for s in segs:
        if s[0] == "Z":
            out.append("Z")
        else:
            out.append(s[0] + " ".join(_n(v) for v in s[1:]))
    return "".join(out)


def _hex(rgb: tuple) -> str:
    return "#" + "".join(f"{max(0, min(255, round(c * 255))):02x}" for c in rgb)


def _register(svg: str) -> None:
    ET.register_namespace("", SVG.strip("{}"))
    for prefix, uri in _XMLNS.findall(svg):
        ET.register_namespace(prefix, uri)


def outline_text(svg: str) -> tuple[bytes, list[str]]:
    if not fonts.available():
        raise ValueError("the engine has no font tools (fontTools), so text cannot be turned into outlines")
    _register(svg)
    root = ET.fromstring(svg.encode("utf-8"))
    if _local(root.tag) != "svg":
        raise ValueError("The picture is not an SVG document.")
    reader = Reader(root)
    count = 0

    def walk(el: ET.Element, inherited: dict) -> None:
        nonlocal count
        for i, kid in enumerate(list(el)):
            tag = _local(kid.tag)
            if tag in SKIP:
                if tag == "style" and kid.text:
                    kid.text = _FACE.sub("", kid.text)
                continue
            own = _style_attrs(kid)
            style = dict(inherited)
            for k in INHERITED:
                if k in own:
                    style[k] = own[k]
            if tag != "text":
                walk(kid, style)
                continue
            start = len(reader.items)
            reader.text(kid, IDENTITY, style, 1.0, None)
            group = ET.Element(f"{SVG}g", {k: kid.get(k) for k in KEEP if kid.get(k) is not None})
            for item in reader.items[start:]:
                if not item.segs:
                    continue
                attrs = {"d": path_data(item.segs), "fill": _hex(item.fill)}
                if item.fill_alpha < 0.999:
                    attrs["fill-opacity"] = _n(item.fill_alpha)
                ET.SubElement(group, f"{SVG}path", attrs)
            group.tail = kid.tail
            el.remove(kid)
            el.insert(i, group)
            count += 1

    walk(root, {"fill": "black"})
    body = ET.tostring(root, encoding="unicode")
    head = '<?xml version="1.0" encoding="UTF-8"?>\n'
    notes = list(reader.warnings)
    if count:
        notes.append(f"{count} text item(s) were turned into outlines; the text can no longer be edited or searched in the SVG.")
    return (head + body).encode("utf-8"), notes
