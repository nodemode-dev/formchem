import base64
import json
import os
import statistics
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Iterator
from xml.sax.saxutils import escape

from rdkit import Chem

from app.services.chem import DEFAULT_BOND_LENGTH, convert, formats, geometry, labels, query, report, spins, warning
from app.services.chem.reactions import fresh_id
from app.services.model import ELEMENTS

CDXML_UNIT = 30.0
PX_PER_PT = 1.5
ASCENT = 0.8
ARROW_TO_KET = {
    "forward": "filled-triangle", "dashed": "dashed-open-angle", "equilibrium": "equilibrium-filled-half-bow",
    "equilibrium_unbalanced": "unbalanced-equilibrium-filled-half-bow", "reversible": "equilibrium-filled-triangle",
    "resonance": "both-ends-filled-triangle", "retro": "retrosynthetic", "nogo_cross": "failed", "nogo_slash": "failed",
    "curved": "elliptical-arc-arrow-filled-triangle", "arc": "elliptical-arc-arrow-filled-triangle",
    "fishhook": "elliptical-arc-arrow-open-half-angle",
}
KET_TO_ARROW = {
    "open-angle": ("forward", "full"), "filled-triangle": ("forward", "full"), "filled-bow": ("forward", "full"),
    "dashed-open-angle": ("dashed", "open"), "failed": ("nogo_cross", "full"), "retrosynthetic": ("retro", "open"),
    "both-ends-filled-triangle": ("resonance", "full"), "equilibrium-filled-half-bow": ("equilibrium", "half_left"),
    "equilibrium-filled-triangle": ("reversible", "full"), "equilibrium-open-angle": ("equilibrium", "half_left"),
    "unbalanced-equilibrium-filled-half-bow": ("equilibrium_unbalanced", "half_left"),
    "unbalanced-equilibrium-open-half-angle": ("equilibrium_unbalanced", "half_left"),
    "unbalanced-equilibrium-large-filled-half-bow": ("equilibrium_unbalanced", "half_left"),
    "unbalanced-equilibrium-filled-half-triangle": ("equilibrium_unbalanced", "half_left"),
    "elliptical-arc-arrow-filled-bow": ("curved", "full"), "elliptical-arc-arrow-filled-triangle": ("curved", "full"),
    "elliptical-arc-arrow-open-angle": ("curved", "open"), "elliptical-arc-arrow-open-half-angle": ("fishhook", "half_left"),
}
TEXT_KINDS = ("text", "caption")
STYLE_FLAGS = (("b", "BOLD"), ("i", "ITALIC"), ("u", "UNDERLINE"), ("sub", "SUBSCRIPT"), ("sup", "SUPERSCRIPT"))
FACE_BITS = (("b", 1), ("i", 2), ("u", 4), ("sub", 32), ("sup", 64))
FONT_SIZE = "CUSTOM_FONT_SIZE_"


def indigo():
    from indigo import Indigo
    ind = Indigo()
    ind.setOption("ignore-stereochemistry-errors", True)
    ind.setOption("ignore-noncritical-query-features", True)
    ind.setOption("molfile-saving-mode", "3000")
    return ind


def available() -> bool:
    try:
        indigo()
        return True
    except Exception:
        return False


def _load(ind, source: str | bytes, is_path: bool):
    tmp = None
    if isinstance(source, bytes) and not is_path:
        fd, tmp = tempfile.mkstemp(suffix=".cdx")
        with os.fdopen(fd, "wb") as fh:
            fh.write(source)
        source, is_path = tmp, True
    try:
        last = None
        for name in ("loadMolecule", "loadReaction", "loadQueryMolecule", "loadQueryReaction"):
            fn = getattr(ind, name + ("FromFile" if is_path else ""))
            try:
                return fn(source)
            except Exception as exc:
                last = exc
        raise ValueError(str(last))
    finally:
        if tmp:
            os.unlink(tmp)


def _xy(p) -> tuple[float, float]:
    if isinstance(p, dict):
        return float(p.get("x", 0.0)), float(p.get("y", 0.0))
    return float(p[0]), float(p[1])


def _runs(content: str) -> list[dict]:
    try:
        doc = json.loads(content)
    except (TypeError, ValueError):
        return [{"t": str(content or "")}]
    runs: list[dict] = []
    for n, block in enumerate(doc.get("blocks") or []):
        text = str(block.get("text") or "")
        if n:
            runs.append({"t": "\n"})
        marks: list[dict] = [{} for _ in text]
        for r in block.get("inlineStyleRanges") or []:
            style, start, length = str(r.get("style") or ""), int(r.get("offset") or 0), int(r.get("length") or 0)
            for i in range(max(0, start), min(len(text), start + length)):
                if style.startswith(FONT_SIZE):
                    digits = style[len(FONT_SIZE):].rstrip("px")
                    try:
                        size = round(float(digits) / PX_PER_PT, 2)
                        if abs(size - geometry.DEFAULT_FONT) > 0.05:
                            marks[i]["size"] = size
                    except ValueError:
                        pass
                else:
                    for key, name in STYLE_FLAGS:
                        if style == name:
                            marks[i][key] = True
        for ch, mark in zip(text, marks):
            if runs and runs[-1]["t"] != "\n" and {k: v for k, v in runs[-1].items() if k != "t"} == mark:
                runs[-1]["t"] += ch
            else:
                runs.append({"t": ch, **mark})
    return [r for r in runs if r["t"]] or [{"t": ""}]


def _content(runs: list[dict], base: float) -> str:
    blocks: list[dict] = [{"text": "", "inlineStyleRanges": [], "entityRanges": []}]
    for run in runs:
        if not isinstance(run, dict):
            continue
        for n, part in enumerate(str(run.get("t") or "").split("\n")):
            if n:
                blocks.append({"text": "", "inlineStyleRanges": [], "entityRanges": []})
            if not part:
                continue
            block = blocks[-1]
            start = len(block["text"])
            block["text"] += part
            for key, name in STYLE_FLAGS:
                if run.get(key):
                    block["inlineStyleRanges"].append({"offset": start, "length": len(part), "style": name})
            size = run.get("size") if isinstance(run.get("size"), (int, float)) else base
            block["inlineStyleRanges"].append({"offset": start, "length": len(part), "style": f"{FONT_SIZE}{round(size * PX_PER_PT)}px"})
    return json.dumps({"blocks": blocks, "entityMap": {}})


def _plain(runs: list[dict]) -> str:
    return "".join(str(r.get("t") or "") for r in runs if isinstance(r, dict))


def _rgb(colour: object) -> tuple[float, float, float] | None:
    text = str(colour or "").strip().lstrip("#")
    if len(text) == 3:
        text = "".join(c * 2 for c in text)
    if len(text) != 6:
        return None
    try:
        return tuple(round(int(text[i:i + 2], 16) / 255, 4) for i in (0, 2, 4))
    except ValueError:
        return None


def _hex(rgb: tuple[float, float, float]) -> str:
    return "#" + "".join(f"{max(0, min(255, round(v * 255))):02x}" for v in rgb)


def _num(v: object, default: float) -> float:
    try:
        return float(str(v))
    except (TypeError, ValueError):
        return default


def _tables(root: ET.Element) -> tuple[list[tuple[float, float, float]], dict[str, str]]:
    colours = [(0.0, 0.0, 0.0), (1.0, 1.0, 1.0)]
    for table in root.iter("colortable"):
        colours.extend((_num(c.get("r"), 0), _num(c.get("g"), 0), _num(c.get("b"), 0)) for c in table.iter("color"))
    fonts = {f.get("id"): f.get("name") or "" for table in root.iter("fonttable") for f in table.iter("font") if f.get("id")}
    return colours, fonts


def _free_texts(root: ET.Element) -> list[ET.Element]:
    out: list[ET.Element] = []

    def walk(el: ET.Element) -> None:
        for kid in el:
            if kid.tag in ("n", "fragment", "colortable", "fonttable"):
                continue
            if kid.tag == "t":
                out.append(kid)
            else:
                walk(kid)
    walk(root)
    return out


def _top_fragments(root: ET.Element) -> list[ET.Element]:
    out: list[ET.Element] = []

    def walk(el: ET.Element) -> None:
        for kid in el:
            if kid.tag == "fragment":
                out.append(kid)
            elif kid.tag not in ("n", "t", "colortable", "fonttable"):
                walk(kid)
    walk(root)
    return out


def _nodes(fragment: ET.Element) -> list[ET.Element]:
    return [n for n in fragment.findall("n") if (n.get("NodeType") or "Element") in ("Element", "")]


def _same_elements(nodes: list[ET.Element], atoms: list[dict]) -> bool:
    return len(nodes) == len(atoms) and all(ELEMENTS.index(a.get("element", "C")) + 1 == int(_num(n.get("Element"), 6)) if a.get("element", "C") in ELEMENTS else False
                                            for n, a in zip(nodes, atoms))


def _bond_index(frag: dict) -> dict[frozenset, str]:
    return {frozenset((b["a"], b["b"])): k for k, b in (frag.get("bonds") or {}).items()}


def read_colours(xml: str, fragments: list[dict]) -> int:
    root = ET.fromstring(xml.encode("utf-8"))
    colours, _ = _tables(root)
    tops = _top_fragments(root)
    if len(tops) != len(fragments):
        return 0
    count = 0

    def colour_of(el: ET.Element) -> str | None:
        raw = el.get("color")
        if raw is None:
            return None
        i = int(_num(raw, 0))
        rgb = colours[i] if 0 <= i < len(colours) else None
        return _hex(rgb) if rgb and rgb != (0.0, 0.0, 0.0) else None

    for top, frag in zip(tops, fragments):
        atoms = list((frag.get("atoms") or {}).values())
        nodes = _nodes(top)
        if not _same_elements(nodes, atoms):
            continue
        by_node = {n.get("id"): a["id"] for n, a in zip(nodes, atoms)}
        for n, a in zip(nodes, atoms):
            c = colour_of(n)
            if c:
                a["color"] = c
                count += 1
        pairs = _bond_index(frag)
        for b in top.findall("b"):
            key = frozenset((by_node.get(b.get("B")), by_node.get(b.get("E"))))
            c = colour_of(b)
            if c and key in pairs:
                frag["bonds"][pairs[key]]["color"] = c
                count += 1
    return count


def write_order(frag: dict, expansions: dict | None) -> list[dict]:
    from app.services.chem import perceive
    conv = perceive.prepare(frag, expansions)
    if len(conv.owner) != len(frag.get("atoms") or {}) or not all(conv.drawn):
        return []
    return [frag["atoms"][o] for o in conv.owner]


def write_colours(root: ET.Element, fragments: list[dict], colour_index, orders: list[list[dict]]) -> int:
    tops = _top_fragments(root)
    if len(tops) != len(fragments):
        return 0
    count = 0
    for top, frag, atoms in zip(tops, fragments, orders):
        nodes = _nodes(top)
        if not _same_elements(nodes, atoms):
            continue
        by_node = {n.get("id"): a["id"] for n, a in zip(nodes, atoms)}
        for n, a in zip(nodes, atoms):
            rgb = _rgb(a.get("color"))
            if rgb is not None and rgb != (0.0, 0.0, 0.0):
                n.set("color", colour_index(rgb))
                count += 1
        pairs = _bond_index(frag)
        for b in top.findall("b"):
            bid = pairs.get(frozenset((by_node.get(b.get("B")), by_node.get(b.get("E")))))
            rgb = _rgb((frag["bonds"].get(bid) or {}).get("color")) if bid else None
            if rgb is not None and rgb != (0.0, 0.0, 0.0):
                b.set("color", colour_index(rgb))
                count += 1
    return count


def read_text_runs(xml: str) -> tuple[list[tuple[list[dict], bool]], float]:
    root = ET.fromstring(xml.encode("utf-8"))
    colours, fonts = _tables(root)
    caption = _num(root.get("CaptionSize"), geometry.DEFAULT_FONT)
    out: list[tuple[list[dict], bool]] = []
    for t in _free_texts(root):
        runs: list[dict] = []
        formula = False
        for s in t.iter("s"):
            text = s.text or ""
            if not text:
                continue
            run: dict = {"t": text}
            face = int(_num(s.get("face"), 0))
            if face & 96 == 96:
                formula = True
            else:
                for key, bit in FACE_BITS:
                    if face & bit:
                        run[key] = True
            name = fonts.get(s.get("font") or "")
            if name:
                run["font"] = name
            if s.get("size"):
                run["size"] = round(_num(s.get("size"), caption), 2)
            index = s.get("color")
            if index is not None:
                i = int(_num(index, 0))
                if 0 < i < len(colours) or (i == 0 and colours):
                    rgb = colours[i] if i < len(colours) else colours[0]
                    if rgb != (0.0, 0.0, 0.0):
                        run["color"] = _hex(rgb)
            runs.append(run)
        out.append((runs, formula))
    return out, caption


def _restyle(xml: str, texts: list[list[dict]], style: dict, fragments: list[dict], orders: list[list[dict]]) -> tuple[str, int]:
    head, sep, body = xml.partition("<CDXML")
    if not sep:
        return xml, 0
    root = ET.fromstring((sep + body).encode("utf-8"))
    used_ids = [int(v) for el in root.iter() for v in [el.get("id")] if v and v.isdigit()]
    next_id = max(used_ids, default=0) + 1
    fonttable = root.find("fonttable")
    if fonttable is None:
        fonttable = ET.Element("fonttable", {"id": str(next_id)})
        next_id += 1
        root.insert(0, fonttable)
    colortable = root.find("colortable")
    if colortable is None:
        colortable = ET.Element("colortable")
        root.insert(1, colortable)
    font_ids = {(f.get("name") or "").lower(): f.get("id") for f in fonttable.iter("font")}

    def font_id(name: str) -> str:
        nonlocal next_id
        key = name.lower()
        if key not in font_ids:
            ET.SubElement(fonttable, "font", {"id": str(next_id), "charset": "utf-8", "name": name})
            font_ids[key] = str(next_id)
            next_id += 1
        return font_ids[key]

    def colour_index(rgb: tuple[float, float, float]) -> str:
        table = [(_num(c.get("r"), 0), _num(c.get("g"), 0), _num(c.get("b"), 0)) for c in colortable.iter("color")]
        for i, c in enumerate(table):
            if all(abs(a - b) < 0.002 for a, b in zip(c, rgb)):
                return str(i + 2)
        ET.SubElement(colortable, "color", {"r": f"{rgb[0]:g}", "g": f"{rgb[1]:g}", "b": f"{rgb[2]:g}"})
        return str(len(table) + 2)

    caption = style.get("caption_font") or {}
    label = style.get("label_font") or {}
    base = float(caption.get("size") or geometry.DEFAULT_FONT)
    root.set("CaptionFont", font_id(str(caption.get("family") or "Arial")))
    root.set("CaptionSize", f"{base:g}")
    label_id = font_id(str(label.get("family") or "Arial"))
    label_size = f"{float(label.get('size') or geometry.DEFAULT_FONT):g}"
    root.set("LabelFont", label_id)
    root.set("LabelSize", label_size)
    for node in root.iter("n"):
        for t in node.findall("t"):
            for s in t.iter("s"):
                s.set("font", label_id)
                s.set("size", label_size)
    family = str(caption.get("family") or "Arial")
    for t, runs in zip(_free_texts(root), texts):
        for s in list(t):
            if s.tag == "s":
                t.remove(s)
        for run in runs:
            text = str(run.get("t") or "")
            if not text:
                continue
            face = sum(bit for key, bit in FACE_BITS if run.get(key))
            attrs = {"font": font_id(str(run.get("font") or family)), "size": f"{float(run['size']) if isinstance(run.get('size'), (int, float)) else base:g}", "face": str(face)}
            rgb = _rgb(run.get("color"))
            if rgb is not None and rgb != (0.0, 0.0, 0.0):
                attrs["color"] = colour_index(rgb)
            s = ET.SubElement(t, "s", attrs)
            s.text = text
    coloured = write_colours(root, fragments, colour_index, orders)
    return head + ET.tostring(root, encoding="unicode") + "\n", coloured


class _Frame:
    def __init__(self, points: list[tuple[float, float]], bond_lengths: list[float], bond_length: float, origin: tuple[float, float]):
        median = statistics.median(bond_lengths) if bond_lengths else bond_length / CDXML_UNIT
        self.k = bond_length / median if median > 1e-6 else CDXML_UNIT
        self.min_x = min((p[0] for p in points), default=0.0)
        self.max_y = max((p[1] for p in points), default=0.0)
        self.origin = origin

    def page(self, x: float, y: float) -> tuple[float, float]:
        return (round((x - self.min_x) * self.k + self.origin[0], 3), round((self.max_y - y) * self.k + self.origin[1], 3))


def _ket_bonds(mol: dict) -> list[float]:
    atoms = mol.get("atoms") or []
    out = []
    for b in mol.get("bonds") or []:
        i, j = (b.get("atoms") or [0, 0])[:2]
        if i < len(atoms) and j < len(atoms):
            (x1, y1), (x2, y2) = _xy(atoms[i]["location"]), _xy(atoms[j]["location"])
            d = ((x1 - x2) ** 2 + (y1 - y2) ** 2) ** 0.5
            if d > 1e-6:
                out.append(d)
    return out


def read(source: str | bytes, is_path: bool, fmt: str, bond_length: float = DEFAULT_BOND_LENGTH,
         origin: tuple[float, float] = (72.0, 72.0), used: set[str] | None = None) -> tuple[list[dict], list[dict], list[dict]]:
    from app.services.chem import io
    used = used if used is not None else set()
    ind = indigo()
    held: dict[str, str] = {}
    try:
        text = None
        if fmt == "cdxml":
            text, held = _hold_labels(Path(source).read_text(encoding="utf-8", errors="replace") if is_path else source.decode("utf-8", "replace") if isinstance(source, bytes) else source)
        obj = _load(ind, source, is_path) if text is None else _load(ind, text, False)
        ket = json.loads(obj.json())
    except Exception as exc:
        return [], [], [warning("parse_failed", f"{fmt.upper()}: {exc}")]
    notes: list[dict] = []
    nodes = (ket.get("root") or {}).get("nodes") or []
    mols: list[dict] = []
    skipped: dict[str, int] = {}
    for node in nodes:
        ref = node.get("$ref")
        if ref:
            body = ket.get(ref) or {}
            if body.get("type") == "molecule":
                mols.append(body)
            elif str(ref).startswith("rg"):
                skipped["R-group definition"] = skipped.get("R-group definition", 0) + 1
            else:
                skipped[str(body.get("type") or ref)] = skipped.get(str(body.get("type") or ref), 0) + 1
    points: list[tuple[float, float]] = []
    lengths: list[float] = []
    for m in mols:
        points.extend(_xy(a["location"]) for a in m.get("atoms") or [] if "location" in a)
        lengths.extend(_ket_bonds(m))
    for node in nodes:
        if node.get("type") == "plus":
            points.append(_xy(node.get("location") or [0, 0]))
        elif node.get("type") in ("arrow", "text"):
            points.extend(_xy(p) for p in (node.get("data") or {}).get("pos") or [] if p)
            if (node.get("data") or {}).get("position"):
                points.append(_xy(node["data"]["position"]))
    frame = _Frame(points, lengths, bond_length, origin)
    fragments: list[dict] = []
    for m in mols:
        for a in _ket_atoms(m):
            label = a.get("label")
            if isinstance(label, str) and label not in held and not labels.WORD.fullmatch(label):
                a["label"] = f"{labels.HELD}{len(held)}X"
                held[a["label"]] = label
        part = json.dumps({"root": {"nodes": [{"$ref": "mol0"}]}, "mol0": m})
        is_query = False
        try:
            single = ind.loadMolecule(part)
        except Exception:
            try:
                single = ind.loadQueryMolecule(part)
                is_query = True
            except Exception as exc:
                notes.append(warning("parse_failed", f"{fmt.upper()}: a structure could not be read ({exc})."))
                continue
        block = single.molfile()
        if is_query:
            from app.services.chem import v3000
            try:
                frags, more = v3000.read(block, bond_length, (0.0, 0.0))
            except ValueError as exc:
                notes.append(warning("parse_failed", f"{fmt.upper()}: a query structure could not be read ({exc})."))
                continue
            frag = frags[0]
            notes.extend(more)
        else:
            found: list[dict] = []
            mol = io._molblock_mol(block, fmt.upper(), found)
            notes.extend(found)
            if mol is None:
                continue
            frag = convert.from_mol(mol, bond_length, (0.0, 0.0), used=used)
        for a in frag["atoms"].values():
            if a.get("label") in held:
                a["label"] = held[a["label"]]
            listed = str(a.get("label") or "").split(",")
            if a.get("element") == "*" and len(listed) > 1 and all(s in ELEMENTS for s in listed):
                a.pop("label")
                a.pop("hydrogens", None)
                a["query"] = {"list": listed}
        groups = frag.get("stereo_groups") or []
        if groups and all(g.get("kind") == "abs" for g in groups):
            frag.pop("stereo_groups")
            frag["chiral"] = "absolute"
        xs = [_xy(a["location"]) for a in m.get("atoms") or [] if "location" in a]
        if xs:
            left, top = frame.page(min(p[0] for p in xs), max(p[1] for p in xs))
            ax = min(a["x"] for a in frag["atoms"].values())
            ay = min(a["y"] for a in frag["atoms"].values())
            for a in frag["atoms"].values():
                a["x"] = round(a["x"] - ax + left, 3)
                a["y"] = round(a["y"] - ay + top, 3)
        fragments.append(frag)
    objects: list[dict] = []
    for node in nodes:
        kind = node.get("type")
        data = node.get("data") or {}
        if kind == "plus":
            x, y = frame.page(*_xy(node.get("location") or [0, 0]))
            objects.append({"id": fresh_id(used, "o"), "kind": "plus", "x": x, "y": y, "symbol": "plus"})
        elif kind == "arrow":
            pos = data.get("pos") or []
            if len(pos) < 2:
                continue
            (x1, y1), (x2, y2) = frame.page(*_xy(pos[0])), frame.page(*_xy(pos[1]))
            arrow_type, head = KET_TO_ARROW.get(str(data.get("mode") or ""), ("forward", "full"))
            rec = {"id": fresh_id(used, "o"), "kind": "arrow", "type": arrow_type, "x1": x1, "y1": y1, "x2": x2, "y2": y2,
                   "head": head, "tail": "full" if arrow_type == "resonance" else "none"}
            if arrow_type in ("curved", "fishhook"):
                rec["bend"] = 60
            objects.append(rec)
        elif kind == "text":
            runs = _runs(data.get("content") or "")
            size = next((r["size"] for r in runs if isinstance(r.get("size"), (int, float))), geometry.DEFAULT_FONT)
            px, py = frame.page(*_xy(data.get("position") or (data.get("pos") or [{"x": 0, "y": 0}])[0]))
            objects.append({"id": fresh_id(used, "o"), "kind": "text", "x": px, "y": round(py - ASCENT * size, 3), "align": "l", "runs": runs})
        elif kind and not node.get("$ref"):
            name = {"simpleObject": "shape", "image": "picture", "multi-tailed-arrow": "multi-tailed arrow"}.get(kind, kind)
            skipped[name] = skipped.get(name, 0) + 1
    for name, n in sorted(skipped.items()):
        notes.append(report.item("unsupported_object", n, f"{n} {name}{'s' if n > 1 else ''} could not be read and {'were' if n > 1 else 'was'} left out."))
    texts = [o for o in objects if o["kind"] == "text"]
    styled = False
    xml = None
    if fmt == "cdxml":
        try:
            xml = Path(source).read_text(encoding="utf-8", errors="replace") if is_path else (source.decode("utf-8", "replace") if isinstance(source, bytes) else str(source))
            read_colours(xml, fragments)
        except (OSError, ET.ParseError, ValueError):
            xml = None
    if texts and xml is not None:
        try:
            found, _ = read_text_runs(xml)
        except (ET.ParseError, ValueError):
            found = []
        if len(found) == len(texts) and all(runs for runs, _ in found):
            for obj, (runs, formula) in zip(texts, found):
                obj["runs"] = runs
                if formula:
                    obj["formula"] = True
            styled = True
    if texts and not styled:
        notes.append(report.item("styles_dropped", 1, "Fonts, colours and line breaks of text are approximated."))
    if abs(frame.k - CDXML_UNIT) > 0.5 and lengths:
        notes.append(report.item("rescaled", 1, "The drawing was scaled to the document bond length."))
    return fragments, objects, notes


def _mol_node(ind, frag: dict, expansions: dict | None, members: dict | None, bl: float, notes: list[dict], held: dict[str, str]) -> list[dict]:
    from app.services.chem import io, v3000
    asks_query = query.has_query(frag) or bool(frag.get("rgroups"))
    if asks_query:
        block, more = v3000.write(frag, expansions, members, held)
        notes.extend(more)
        loaders = ("loadQueryMolecule",)
    else:
        mol, more = io._writable(frag, expansions, labels.TYPE, held)
        notes.extend(more)
        if frag.get("chiral") not in ("relative", "racemic"):
            mol.SetIntProp("_MolFileChiralFlag", 1)
        block = spins.write(mol, Chem.MolToV3KMolBlock(mol, includeStereo=True, kekulize=True))
        loaders = ("loadMolecule", "loadQueryMolecule")
    block = _rescale(block, frag)
    last = None
    for name in loaders:
        try:
            ket = json.loads(getattr(ind, name)(block).json())
        except Exception as exc:
            last = exc
            continue
        mols = [ket[n["$ref"]] for n in ket["root"]["nodes"] if (ket.get(n.get("$ref")) or {}).get("type") == "molecule"]
        return _joined(mols) + [{"$rg": ket[k]} for k in ket if k.startswith("rg")]
    notes.append(warning("structure_dropped", f"A structure could not be converted ({last})."))
    return []


def _ket_atoms(node: object) -> Iterator[dict]:
    if isinstance(node, dict):
        yield from (a for a in node.get("atoms") or [] if isinstance(a, dict))
        node = [v for k, v in node.items() if k != "atoms"]
    if isinstance(node, list):
        for v in node:
            yield from _ket_atoms(v)


def _show_labels(xml: str, held: dict[str, str]) -> str:
    for key, label in held.items():
        xml = xml.replace(f'NodeType="GenericNickname" GenericNickname="{key}"', 'NodeType="Unspecified"').replace(f">{key}<", f">{escape(label)}<")
    return xml


def _hold_labels(xml: str) -> tuple[str | None, dict[str, str]]:
    try:
        root = ET.fromstring(xml.lstrip("\ufeff").encode("utf-8"))
    except ET.ParseError:
        return None, {}
    held: dict[str, str] = {}
    for n in root.iter("n"):
        kind, runs = n.get("NodeType"), [s for s in n.iter("s") if s.text]
        label = " ".join("".join(s.text for s in runs).split())
        if not (kind == "Unspecified" and label in labels.TAKEN | {"R"} or kind == "GenericNickname" and label in ELEMENTS):
            continue
        key = f"{labels.HELD}{len(held)}X"
        held[key] = label
        for s in runs:
            s.text = ""
        runs[0].text = key
        if n.get("GenericNickname"):
            n.set("GenericNickname", key)
    return ET.tostring(root, encoding="unicode") if held else None, held


def _joined(mols: list[dict]) -> list[dict]:
    if len(mols) < 2 or any(set(m) - {"type", "atoms", "bonds", "stereoFlagPosition"} for m in mols):
        return mols
    out: dict = {"type": "molecule", "atoms": [], "bonds": []}
    for m in mols:
        base = len(out["atoms"])
        out["atoms"].extend(m.get("atoms") or [])
        for b in m.get("bonds") or []:
            out["bonds"].append({**b, "atoms": [i + base for i in b.get("atoms") or []]})
    if mols[0].get("stereoFlagPosition"):
        out["stereoFlagPosition"] = mols[0]["stereoFlagPosition"]
    return [out]


def _rescale(block: str, frag: dict) -> str:
    from app.services.chem import v3000
    f = convert.median_bond_length(frag) / (convert.MOL_BOND_LENGTH * CDXML_UNIT)
    out = []
    section = False
    for line in v3000._unwrap(block):
        body = line[len(v3000.PREFIX):].split() if line.startswith(v3000.PREFIX) else []
        if body[:2] == ["BEGIN", "ATOM"]:
            section = True
        elif body[:2] == ["END", "ATOM"]:
            section = False
        elif section and len(body) >= 5:
            try:
                body[2], body[3] = f"{float(body[2]) * f:.4f}", f"{float(body[3]) * f:.4f}"
                line = v3000.PREFIX + " ".join(body)
            except ValueError:
                pass
        out.append(line)
    return "\n".join(out)


def _ket_point(x: float, y: float) -> dict:
    return {"x": round(x / CDXML_UNIT, 4), "y": round(-y / CDXML_UNIT, 4), "z": 0.0}


def write(fragments: list[dict], objects: list[dict], style: dict, expansions: dict | None = None,
          members: dict | None = None, binary: bool = False) -> tuple[str | bytes, list[dict]]:
    ind = indigo()
    bl = float(style.get("bond_length") or DEFAULT_BOND_LENGTH)
    notes: list[dict] = []
    ket: dict = {"root": {"nodes": []}}
    n = unread = 0
    held: dict[str, str] = {}
    rgroups: dict[str, dict] = {}
    for frag in fragments:
        for node in _mol_node(ind, frag, expansions, members, bl, notes, held):
            for a in _ket_atoms(node):
                text = held.get(str(a.get("label")))
                if text is None or (text in labels.TAKEN or text == "R") and not binary:
                    continue
                a["label"] = text if text not in labels.TAKEN or text in query.GENERIC_SMARTS else "R"
                unread += text in labels.TAKEN or text == "R"
            if "$rg" in node:
                body = node["$rg"]
                key = f"rg{(body.get('rlogic') or {}).get('number', len(rgroups) + 1)}"
                rgroups[key] = body
                continue
            key = f"mol{n}"
            n += 1
            ket[key] = node
            ket["root"]["nodes"].append({"$ref": key})
    for key, body in rgroups.items():
        ket[key] = body
        ket["root"]["nodes"].append({"$ref": key})
    from app.services.chem import io
    split = sum(1 for f in fragments if len(io.split_components(dict(f))) > 1)
    if split:
        notes.append(report.item("components_split", split, f"{split} structure{'s have' if split > 1 else ' has'} disconnected parts (a salt or a mixture); reading the file back gives one structure per part.", severity="info"))
    has_arrow = False
    written: list[list[dict]] = []
    lost: dict[str, list[str]] = {}
    bent: list[str] = []
    base = float((style.get("caption_font") or {}).get("size") or geometry.DEFAULT_FONT)
    for obj in objects:
        kind = obj.get("kind")
        if kind == "plus":
            ket["root"]["nodes"].append({"type": "plus", "location": [round(obj["x"] / CDXML_UNIT, 4), round(-obj["y"] / CDXML_UNIT, 4), 0.0]})
        elif kind == "arrow":
            pts = geometry.arrow_points(obj)
            if pts is None:
                continue
            mode = ARROW_TO_KET.get(obj.get("type") or "forward")
            if mode is None:
                mode = "open-angle"
                lost.setdefault("arrow style", []).append(obj["id"])
            elif obj.get("type") == "forward" and obj.get("head") == "open":
                mode = "open-angle"
            ket["root"]["nodes"].append({"type": "arrow", "data": {"mode": mode, "pos": [_ket_point(*pts[0]), _ket_point(*pts[1])]}})
            has_arrow = True
            if obj.get("bend") or obj.get("type") in ("curved", "arc", "fishhook"):
                bent.append(obj["id"])
        elif kind in TEXT_KINDS:
            runs = [r for r in obj.get("runs") or [] if isinstance(r, dict)]
            if not _plain(runs).strip():
                continue
            box = geometry.text_box(obj, style) or (obj.get("x", 0.0), obj.get("y", 0.0), 0, 0)
            size = next((float(r["size"]) for r in runs if isinstance(r.get("size"), (int, float))), base)
            pos = _ket_point(box[0], box[1] + ASCENT * size)
            ket["root"]["nodes"].append({"type": "text", "data": {"content": _content(runs, base), "position": pos, "pos": [pos, pos, pos, pos]}})
            written.append(runs)
            if binary and "\n" in _plain(runs):
                lost.setdefault("line break", []).append(obj["id"])
            if binary and any(r.get("font") or r.get("color") for r in runs):
                lost.setdefault("text font or colour", []).append(obj["id"])
        elif kind not in ("fragment", "group"):
            lost.setdefault(str(kind), []).append(obj["id"])
    if bent:
        notes.append(report.item("arrow_straightened", len(bent), f"{len(bent)} curved arrow{'s are' if len(bent) > 1 else ' is'} written straight; reading the file back can see {'them' if len(bent) > 1 else 'it'} as a reaction arrow.", objects=bent))
    for name, ids_ in sorted(lost.items()):
        notes.append(report.item("graphics_dropped", len(ids_), f"{len(ids_)} {name}{'s' if len(ids_) > 1 else ''} not written: the format bridge cannot store {'it' if len(ids_) == 1 else 'them'}.", objects=ids_))
    if any(f.get("data") for f in fragments):
        notes.append(report.item("data_dropped", sum(1 for f in fragments if f.get("data")), "Structure data fields are not written to this format."))
    if not ket["root"]["nodes"]:
        raise ValueError(next((n["text"] for n in notes if n.get("code") == "structure_dropped"), "there is nothing to write"))
    text = json.dumps(ket)
    if has_arrow:
        doc = None
        for name in ("loadReaction", "loadQueryReaction"):
            try:
                doc = getattr(ind, name)(text)
                break
            except Exception:
                continue
        if doc is None:
            raise ValueError("the reaction could not be converted")
    else:
        doc = None
        for name in ("loadMolecule", "loadQueryMolecule"):
            try:
                doc = getattr(ind, name)(text)
                break
            except Exception:
                continue
        if doc is None:
            raise ValueError("the drawing could not be converted")
    try:
        out = base64.b64decode(doc.b64cdx()) if binary else _show_labels(doc.cdxml(), held)
    except Exception as exc:
        raise ValueError(f"Indigo cannot write this drawing ({exc})") from exc
    if unread:
        notes.append(formats.labels_lost(unread, "CDX drawing"))
    if binary:
        notes.append(report.item("styles_dropped", 1, "Colours, fonts, bond styles and the page setup are not written; Indigo writes its own defaults."))
        return out, notes
    wanted = sum(1 for f in fragments for part in ("atoms", "bonds") for x in (f.get(part) or {}).values() if x.get("color"))
    try:
        orders = [write_order(f, expansions) if wanted else [] for f in fragments]
        out, coloured = _restyle(out, written, style, fragments, orders)
    except ET.ParseError:
        coloured = 0
        notes.append(report.item("styles_dropped", 1, "Text fonts and colours could not be added to the file."))
    lost = "Bond styles and the page setup are not written" + ("" if coloured >= wanted else "; atom and bond colours of structures with abbreviations are not written either")
    notes.append(report.item("styles_dropped", 1, f"{lost}; text keeps its fonts, sizes and colours."))
    return out, notes
