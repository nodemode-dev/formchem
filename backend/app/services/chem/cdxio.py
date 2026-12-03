import base64
import json
import os
import statistics
import tempfile

from rdkit import Chem

from app.services.chem import DEFAULT_BOND_LENGTH, convert, geometry, query, report, warning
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
    try:
        obj = _load(ind, source, is_path)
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
    if objects and any(o["kind"] == "text" for o in objects):
        notes.append(report.item("styles_dropped", 1, "Fonts, colours and line breaks of text are approximated."))
    if abs(frame.k - CDXML_UNIT) > 0.5 and lengths:
        notes.append(report.item("rescaled", 1, "The drawing was scaled to the document bond length."))
    return fragments, objects, notes


def _mol_node(ind, frag: dict, expansions: dict | None, members: dict | None, bl: float, notes: list[dict]) -> list[dict]:
    from app.services.chem import io, v3000
    asks_query = query.has_query(frag) or bool(frag.get("rgroups"))
    if asks_query:
        block, more = v3000.write(frag, expansions, members)
        notes.extend(more)
        loaders = ("loadQueryMolecule",)
    else:
        mol, more = io._writable(frag, expansions)
        notes.extend(more)
        if frag.get("chiral") not in ("relative", "racemic"):
            mol.SetIntProp("_MolFileChiralFlag", 1)
        block = Chem.MolToV3KMolBlock(mol, includeStereo=True, kekulize=True)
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
    n = 0
    rgroups: dict[str, dict] = {}
    for frag in fragments:
        for node in _mol_node(ind, frag, expansions, members, bl, notes):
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
            if "\n" in _plain(runs):
                lost.setdefault("line break", []).append(obj["id"])
            if any(r.get("font") or r.get("color") for r in runs):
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
        raise ValueError("there is nothing to write")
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
    notes.append(report.item("styles_dropped", 1, "Colours, fonts, bond styles and the page setup are not written; Indigo writes its own defaults."))
    try:
        out = base64.b64decode(doc.b64cdx()) if binary else doc.cdxml()
    except Exception as exc:
        raise ValueError(f"Indigo cannot write this drawing ({exc})") from exc
    return out, notes
