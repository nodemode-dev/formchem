import copy
import statistics
from pathlib import Path

from app import __version__
from app.core import config
from app.services import model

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


class ImportFailed(ValueError):
    pass


def can_import(path: str | Path) -> bool:
    return Path(path).suffix.lower() in FORMATS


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


def import_file(path: str | Path) -> tuple[dict, list[str]]:
    p = Path(path).expanduser()
    if not can_import(p):
        raise ImportFailed(f"FormChem cannot import {p.suffix or 'this kind of'} files.")
    read_file = _parser()
    doc = model.empty_document(p.stem or "Untitled", _locale(), f"formchem {__version__}")
    bond_length = float(model.resolve_style(doc).get("bond_length", 14.4))
    try:
        result = read_file(str(p), bond_length=bond_length)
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
