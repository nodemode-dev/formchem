import base64
import copy
import statistics
from pathlib import Path

from app import __version__
from app.core import config
from app.services import embedded_source, model, package

FORMATS = {
    ".mol": "MDL molfile",
    ".mdl": "MDL molfile",
    ".sdf": "SD file",
    ".sd": "SD file",
    ".rxn": "MDL reaction file",
    ".rdf": "RD file",
    ".rd": "RD file",
    ".sma": "SMARTS",
    ".smarts": "SMARTS",
    ".smi": "SMILES",
    ".smiles": "SMILES",
    ".cxsmi": "CXSMILES",
    ".cxsmiles": "CXSMILES",
    ".inchi": "InChI",
    ".cml": "Chemical Markup Language",
    ".cdxml": "CDXML",
    ".cdx": "ChemDraw binary",
}
GAP_BONDS = 2.0
PAD_BONDS = 0.5
FRAGMENT_KEYS = ("id", "kind", "atoms", "bonds")
INSERT_LIMIT = 50
INSERT_MAX = 1000
MEDIA_LIMIT = 16 * 1024 * 1024
PICTURES = {".svg": "SVG picture", ".png": "PNG picture", ".pdf": "PDF picture", ".eps": "EPS picture"}
SPECTRA = {".jdx": "JCAMP-DX", ".dx": "JCAMP-DX", ".jcamp": "JCAMP-DX"}
MODELS_3D = {".pdb": "PDB", ".ent": "PDB", ".cif": "mmCIF", ".mmcif": "mmCIF"}


class ImportFailed(ValueError):
    pass


def is_spectrum(path: str | Path) -> bool:
    return Path(path).suffix.lower() in SPECTRA


def is_model3d(path: str | Path) -> bool:
    return Path(path).suffix.lower() in MODELS_3D


def can_import(path: str | Path) -> bool:
    return Path(path).suffix.lower() in FORMATS or is_spectrum(path) or is_model3d(path)


def can_insert(path: str | Path) -> bool:
    suffix = Path(path).suffix.lower()
    return suffix in FORMATS or suffix == package.EXT or embedded_source.can_open(path) or is_spectrum(path) or is_model3d(path)


def import_model3d(path: str | Path) -> tuple[dict, dict[str, bytes], list[str]]:
    from app.services.three_d import document
    try:
        doc, media, items = document.open_file(path)
    except document.StructureFileError as exc:
        raise ImportFailed(str(exc)) from exc
    return doc, media, [i["text"] for i in items if i.get("severity") != "info"]


def import_spectrum(path: str | Path) -> tuple[dict, dict[str, bytes], list[str]]:
    from app.services.spectra import document
    try:
        doc, media, items = document.open_file(path)
    except document.SpectrumFileError as exc:
        raise ImportFailed(str(exc)) from exc
    return doc, media, [i["text"] for i in items if i.get("severity") != "info"]


def import_with_media(path: str | Path) -> tuple[dict, dict[str, bytes], list[str]]:
    if is_spectrum(path):
        return import_spectrum(path)
    if is_model3d(path):
        return import_model3d(path)
    doc, warnings = import_file(path)
    return doc, {}, warnings


def _with_conformers(p: Path, bond_length: float, used: set[str]):
    from app.services.three_d import document
    if p.suffix.lower() not in document.MDL_SUFFIXES:
        return None
    try:
        return document.mdl_with_conformers(p, bond_length, used)
    except Exception:
        return None


def _parser():
    try:
        from app.services.chem.io import read_file
    except Exception as exc:
        raise ImportFailed(f"The chemistry service is not available, so FormChem cannot read this file yet ({exc}).") from exc
    return read_file


def _locale() -> str | None:
    found = config.read_settings().get("locale")
    return found if isinstance(found, str) and found else None


def _records(raw: object) -> list[dict]:
    if isinstance(raw, dict):
        return [dict(v, id=v.get("id", k)) for k, v in raw.items() if isinstance(v, dict)]
    if isinstance(raw, list):
        return [dict(v) for v in raw if isinstance(v, dict)]
    return []


class _Ids:
    def __init__(self, used: set[str]):
        self.used = used

    def claim(self, wanted: object, prefix: str) -> str:
        if isinstance(wanted, str) and model.ID_PATTERN.fullmatch(wanted) and wanted not in self.used:
            self.used.add(wanted)
            return wanted
        fresh = model.new_id(prefix)
        while fresh in self.used:
            fresh = model.new_id(prefix)
        self.used.add(fresh)
        return fresh


def _finite(v: object) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and abs(v) != float("inf")


def normalise_fragment(raw: dict, ids: _Ids, warnings: list[str]) -> dict | None:
    frag: dict = {k: copy.deepcopy(v) for k, v in raw.items() if k not in FRAGMENT_KEYS}
    frag["id"] = ids.claim(raw.get("id"), "f")
    frag["kind"] = "fragment"
    atoms: dict = {}
    renamed: dict[str, str] = {}
    for a in _records(raw.get("atoms")):
        if not _finite(a.get("x")) or not _finite(a.get("y")) or not isinstance(a.get("element"), str):
            warnings.append(f"skipped an atom without an element or a position ({a.get('id')})")
            continue
        aid = ids.claim(a.get("id"), "a")
        renamed[str(a.get("id"))] = aid
        atoms[aid] = {**a, "id": aid, "x": float(a["x"]), "y": float(a["y"])}
    if not atoms:
        return None
    bonds: dict = {}
    pairs: set[frozenset] = set()
    for b in _records(raw.get("bonds")):
        a1, a2 = renamed.get(str(b.get("a"))), renamed.get(str(b.get("b")))
        pair = frozenset((a1, a2))
        if a1 is None or a2 is None or a1 == a2 or pair in pairs:
            warnings.append(f"skipped a bond that joins missing or repeated atoms ({b.get('id')})")
            continue
        pairs.add(pair)
        bid = ids.claim(b.get("id"), "b")
        bonds[bid] = {**b, "id": bid, "a": a1, "b": a2}
    frag["atoms"] = atoms
    frag["bonds"] = bonds
    return frag


def _bond_lengths(frags: list[dict]) -> list[float]:
    out = []
    for f in frags:
        for b in f["bonds"].values():
            p, q = f["atoms"][b["a"]], f["atoms"][b["b"]]
            d = ((p["x"] - q["x"]) ** 2 + (p["y"] - q["y"]) ** 2) ** 0.5
            if d > 0:
                out.append(d)
    return out


def _scale(frags: list[dict], bond_length: float) -> None:
    lengths = _bond_lengths(frags)
    if not lengths:
        return
    median = statistics.median(lengths)
    if 0.8 * bond_length <= median <= 1.25 * bond_length:
        return
    k = bond_length / median
    for f in frags:
        for a in f["atoms"].values():
            a["x"] *= k
            a["y"] *= k


def _shift(frag: dict, dx: float, dy: float) -> None:
    for a in frag["atoms"].values():
        a["x"] += dx
        a["y"] += dy


def place(frags: list[dict], page: dict, bond_length: float) -> None:
    _scale(frags, bond_length)
    size = page.get("size") if isinstance(page.get("size"), dict) else model.page_size_for(None)
    margin = float(page.get("margins", 36))
    pad = PAD_BONDS * bond_length
    gap = GAP_BONDS * bond_length
    usable = max(size["w"] - 2 * margin, bond_length)
    rows: list[list[tuple[dict, dict]]] = [[]]
    x = 0.0
    for f in frags:
        b = model.fragment_bounds(f) or {"x": 0, "y": 0, "w": 0, "h": 0}
        w = b["w"] + 2 * pad
        if rows[-1] and x + w > usable:
            rows.append([])
            x = 0.0
        rows[-1].append((f, b))
        x += w + gap
    top = margin
    for row in rows:
        height = max(b["h"] for _, b in row) + 2 * pad
        centre = top + height / 2
        x = margin
        for f, b in row:
            _shift(f, x + pad - b["x"], centre - (b["y"] + b["h"] / 2))
            x += b["w"] + 2 * pad + gap
        top += height + gap


def grid(frags: list[dict], page: dict, bond_length: float) -> None:
    _scale(frags, bond_length)
    size = page.get("size") if isinstance(page.get("size"), dict) else model.page_size_for(None)
    margin = float(page.get("margins", 36))
    pad = PAD_BONDS * bond_length
    gap = GAP_BONDS * bond_length
    boxes = [model.fragment_bounds(f) or {"x": 0, "y": 0, "w": 0, "h": 0} for f in frags]
    n = len(boxes)
    if not n:
        return
    usable = size["w"] - 2 * margin

    def widths(cols: int) -> list[float]:
        return [max(boxes[i]["w"] for i in range(c, n, cols)) + 2 * pad for c in range(cols)]

    cols = n
    while cols > 1 and sum(widths(cols)) + gap * (cols - 1) > usable:
        cols -= 1
    ws = widths(cols)
    hs = [max(b["h"] for b in boxes[r:r + cols]) + 2 * pad for r in range(0, n, cols)]
    xs = [margin + sum(ws[:c]) + gap * c for c in range(cols)]
    ys = [margin + sum(hs[:r]) + gap * r for r in range(len(hs))]
    for i, (f, b) in enumerate(zip(frags, boxes)):
        row, col = divmod(i, cols)
        _shift(f, xs[col] + ws[col] / 2 - (b["x"] + b["w"] / 2), ys[row] + hs[row] / 2 - (b["y"] + b["h"] / 2))


def _left_out(warnings: list, kept: int, cut: int, exact: bool) -> list:
    rest = [w for w in warnings if not (isinstance(w, dict) and w.get("code") == "truncated")]
    skipped = [w for w in warnings if isinstance(w, dict) and w.get("code") == "truncated"]
    left = cut + sum(int(w.get("count") or 1) for w in skipped)
    if not left:
        return warnings
    if exact:
        text = f"Inserted {kept} of {kept + left} structures; {left} {'was' if left == 1 else 'were'} left out."
    else:
        text = f"Inserted the first {kept} structures; the rest of the file was left out."
    rest.append({"code": "left_out", "count": left, "severity": "warn",
                 "text": f"{text} Use File > Open to open the whole file as a drawing of its own."})
    return rest


def _reaction(doc: dict, page: dict, result: object, bond_length: float, ids: _Ids, warnings: list, source: Path) -> bool:
    margin = float(page.get("margins", 36))
    reactions = getattr(result, "reactions", None) or [result.reaction]
    try:
        from app.services.chem import reactions as rx, scheme
        if len(reactions) > 1:
            found = scheme.layout_steps(result, bond_length, (margin, margin), ids.used)
            steps = found["steps"]
        else:
            comment = str(reactions[0].get("conditions") or "")
            if not comment and source.suffix.lower() == ".rxn":
                comment = scheme.rxn_comment(source.read_text(encoding="utf-8", errors="replace"))
            found = scheme.layout(result, bond_length, (margin, margin), ids.used, comment)
            steps = found["reaction"]["steps"]
    except Exception as exc:
        warnings.append({"code": "reaction_layout", "text": f"The reaction could not be laid out, so its structures are placed in rows ({exc})."})
        return False
    for obj in found["objects"]:
        doc["objects"][obj["id"]] = obj
        page["order"].append(obj["id"])
    page["reactions"] = [{"id": rx.fresh_id(ids.used, "r"), "steps": steps}]
    grouped, _ = rx.perceive_page(doc, page, ids.used)
    if grouped:
        page["reactions"] = grouped
    warnings[:] = list(found["warnings"])
    return True


def _drawing(doc: dict, page: dict, result: object, ids: _Ids, warnings: list) -> bool:
    texts: list[str] = []
    frags = [f for f in (normalise_fragment(raw, ids, texts) for raw in result.fragments if isinstance(raw, dict)) if f is not None]
    warnings.extend({"code": "bad_bond", "text": t} for t in texts)
    for f in frags:
        doc["objects"][f["id"]] = f
        page["order"].append(f["id"])
    for obj in getattr(result, "objects", None) or []:
        if not isinstance(obj, dict):
            continue
        rec = copy.deepcopy(obj)
        rec["id"] = ids.claim(obj.get("id"), "o")
        doc["objects"][rec["id"]] = rec
        page["order"].append(rec["id"])
    if not page["order"]:
        return False
    try:
        from app.services.chem import reactions as rx
        found, _ = rx.perceive_page(doc, page, ids.used)
    except Exception:
        found = []
    if found:
        page["reactions"] = found
    return True


def import_file(path: str | Path, bond_length: float | None = None, limit: int | None = None) -> tuple[dict, list[str]]:
    p = Path(path).expanduser()
    if not can_import(p) or is_spectrum(p) or is_model3d(p):
        raise ImportFailed(f"FormChem cannot import {p.suffix or 'this kind of'} files as structures.")
    read_file = _parser()
    doc = model.empty_document(p.stem or "Untitled", _locale(), f"formchem {__version__}")
    if bond_length:
        doc["style"]["bond_length"] = float(bond_length)
    bond_length = float(model.resolve_style(doc).get("bond_length", 14.4))
    try:
        result = _with_conformers(p, bond_length, {doc["id"], doc["pages"][0]["id"]}) or read_file(str(p), bond_length=bond_length, **({"max_records": limit} if limit else {}))
    except ImportFailed:
        raise
    except Exception as exc:
        raise ImportFailed(f"Could not read {p.name} as {FORMATS[p.suffix.lower()]}: {exc}") from exc
    parsed = getattr(result, "fragments", None)
    if not isinstance(parsed, list):
        raise ImportFailed(f"Could not read {p.name}: the chemistry service returned no structures.")
    page = doc["pages"][0]
    ids = _Ids({doc["id"], page["id"]})
    warnings: list = list(getattr(result, "warnings", None) or [])
    if getattr(result, "objects", None):
        if not _drawing(doc, page, result, ids, warnings):
            raise ImportFailed(f"{p.name} holds nothing FormChem can draw.")
    elif not (getattr(result, "reaction", None) and _reaction(doc, page, result, bond_length, ids, warnings, p)):
        texts: list[str] = []
        frags = [f for f in (normalise_fragment(raw, ids, texts) for raw in parsed if isinstance(raw, dict)) if f is not None]
        warnings.extend({"code": "bad_bond", "text": t} for t in texts)
        if not frags:
            raise ImportFailed(f"{p.name} holds no structures FormChem can draw.")
        if limit:
            cut = max(0, len(frags) - limit)
            frags = frags[:limit]
            warnings = _left_out(warnings, len(frags), cut, p.suffix.lower() not in (".rdf", ".rd"))
            grid(frags, page, bond_length)
        else:
            place(frags, page, bond_length)
        for f in frags:
            doc["objects"][f["id"]] = f
            page["order"].append(f["id"])
    from app.services.chem import report
    items = report.collect(w if isinstance(w, dict) else {"code": "note", "text": str(w)} for w in warnings)
    doc["meta"]["imported"] = {"name": p.name, "format": FORMATS[p.suffix.lower()], "report": items}
    errors = model.validate(doc)
    if errors:
        raise ImportFailed(f"{p.name} could not be turned into a FormChem drawing: {errors[0]}.")
    return doc, report.lines(items)


def _reachable(doc: dict, order: list) -> list[dict]:
    seen: set[str] = set()
    out: list[dict] = []
    todo = list(order)
    while todo:
        oid = todo.pop()
        obj = doc.get("objects", {}).get(oid)
        if oid in seen or not isinstance(obj, dict):
            continue
        seen.add(oid)
        out.append(obj)
        if obj.get("kind") == "group" and isinstance(obj.get("children"), list):
            todo.extend(obj["children"])
    return out


def _carried_media(doc: dict, blobs: dict[str, bytes]) -> dict[str, str]:
    listed = doc.get("media") if isinstance(doc.get("media"), dict) else {}
    out: dict[str, str] = {}
    total = 0
    for mid, data in blobs.items():
        total += len(data)
        if total > MEDIA_LIMIT:
            break
        mime = (listed.get(mid) or {}).get("mime") or "application/octet-stream"
        out[mid] = f"data:{mime};base64,{base64.b64encode(data).decode('ascii')}"
    return out


def read_for_insert(path: str | Path, bond_length: float | None = None, limit: int = INSERT_LIMIT) -> dict:
    p = Path(path).expanduser()
    suffix = p.suffix.lower()
    media: dict[str, str] = {}
    if is_spectrum(p):
        from app.services.spectra import document
        try:
            return document.for_insert(p)
        except document.SpectrumFileError as exc:
            raise ImportFailed(str(exc)) from exc
    if is_model3d(p):
        from app.services.three_d import document as document3d
        try:
            return document3d.for_insert(p)
        except document3d.StructureFileError as exc:
            raise ImportFailed(str(exc)) from exc
    if suffix in FORMATS:
        doc, _ = import_file(p, bond_length, max(1, min(int(limit), INSERT_MAX)))
        items = list(doc["meta"]["imported"].get("report") or [])
        fmt, keep_style = FORMATS[suffix], False
    elif suffix == package.EXT:
        doc, blobs = package.read(p)
        media = _carried_media(doc, blobs)
        items, fmt, keep_style = [], "FormChem drawing", True
    elif embedded_source.can_open(p):
        doc, _ = embedded_source.open_picture(p)
        items, fmt, keep_style = [], PICTURES.get(suffix, "picture"), True
    else:
        raise ImportFailed(f"FormChem cannot import {suffix or 'this kind of'} files.")
    pages = [pg for pg in doc.get("pages") or [] if pg.get("order")]
    if not pages:
        raise ImportFailed(f"{p.name} holds nothing FormChem can draw.")
    if len(pages) > 1:
        n = len(pages) - 1
        items.append({"code": "pages_left_out", "count": n, "severity": "warn",
                      "text": f"Only the first page with content was inserted; {n} other {'page was' if n == 1 else 'pages were'} left out."})
    lost = [o for o in _reachable(doc, pages[0]["order"]) if o.get("kind") == "image" and o.get("media") not in media]
    if lost:
        items.append({"code": "pictures_left_out", "count": len(lost), "severity": "warn",
                      "text": f"{len(lost)} {'picture' if len(lost) == 1 else 'pictures'} inside the drawing could not be carried over.", "objects": [o["id"] for o in lost if isinstance(o.get("id"), str)]})
    from app.services.chem import report
    items = report.collect(items)
    structures = sum(1 for o in _reachable(doc, pages[0]["order"]) if o.get("kind") == "fragment")
    return {"name": p.name, "format": fmt, "document": doc, "media": media, "keep_style": keep_style,
            "structures": structures, "report": items, "warnings": report.lines(items)}
