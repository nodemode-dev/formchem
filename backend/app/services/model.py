import math
import re
from datetime import datetime, timezone
from typing import Any, Literal, NotRequired, TypedDict

from app.core.ids import short

FORMAT = "formchem"
FORMAT_VERSION = 1

Radical = Literal["none", "doublet", "singlet", "triplet"]
LabelSide = Literal["auto", "left", "right", "centre", "above", "below"]
ShowCarbon = Literal["auto", "always"]
BondStereo = Literal["none", "wedge", "hash", "hollow", "wavy", "either"]
DoublePosition = Literal["auto", "left", "right", "centre"]
BondQuery = Literal["any", "single_or_double", "single_or_aromatic", "double_or_aromatic"]
BondTopology = Literal["ring", "chain"]
Origin = Literal["user", "agent", "history", "system"]


class Font(TypedDict):
    family: str
    size: float
    bold: NotRequired[bool]
    italic: NotRequired[bool]


class Grid(TypedDict, total=False):
    type: Literal["lines", "dots", "crosses", "isometric", "isometric-dots", "hex", "hex-dots"]
    spacing: float | Literal["bond"]
    major: int
    strength: Literal["faint", "normal", "strong"]


class Style(TypedDict, total=False):
    preset: str
    chain_angle: float
    bond_length: float
    line_width: float
    bold_width: float
    bond_spacing: float
    bond_spacing_abs: float
    hash_spacing: float
    margin_width: float
    label_font: Font
    caption_font: Font
    foreground: str
    background: str
    units: Literal["pt", "mm", "cm", "in"]
    show_hetero_h: bool
    terminal_carbon: Literal["line", "ch3", "me"]
    allene_dot: bool
    vertical_labels: bool
    aromatic_circle: bool
    charge_circle: bool
    lone_pair: Literal["dots", "bar"]
    color_by_element: bool
    stereo_labels: Literal["none", "cip", "cip_enhanced"]
    grid: Grid


class Atom(TypedDict):
    id: str
    element: str
    x: float
    y: float
    charge: NotRequired[int]
    isotope: NotRequired[int]
    radical: NotRequired[Radical]
    hydrogens: NotRequired[int]
    label: NotRequired[str]
    expansion: NotRequired[str]
    generic: NotRequired[str]
    rgroup: NotRequired[int]
    label_side: NotRequired[LabelSide]
    show_carbon: NotRequired[ShowCarbon]
    map: NotRequired[int]
    lone_pairs: NotRequired[int]
    charge_angle: NotRequired[float]
    query: NotRequired[dict[str, Any]]
    note: NotRequired[str]
    ignore_warnings: NotRequired[bool]
    show_number: NotRequired[bool]
    number: NotRequired[str]
    color: NotRequired[str]
    data: NotRequired[dict[str, Any]]


class Bond(TypedDict):
    id: str
    a: str
    b: str
    order: NotRequired[int | float | str]
    stereo: NotRequired[BondStereo]
    double: NotRequired[DoublePosition]
    bold: NotRequired[bool]
    dashed: NotRequired[bool]
    hashed: NotRequired[bool]
    query: NotRequired[BondQuery]
    topology: NotRequired[BondTopology]
    reacting: NotRequired[str]
    z: NotRequired[float]
    color: NotRequired[str]
    data: NotRequired[dict[str, Any]]


class RGroupDef(TypedDict):
    members: list[str]
    occurrence: NotRequired[str]
    rest_h: NotRequired[bool]
    if_then: NotRequired[int]
    attach: NotRequired[dict[str, list[str]]]


class ScanPoint(TypedDict):
    atoms: list[str]
    angle: float


class ConformerProgram(TypedDict):
    name: Literal["xtb", "CREST"]
    version: str
    method: Literal["GFN2-xTB", "GFN-FF"]
    solvent: str
    charge: int
    uhf: int
    energy_eh: float | None
    gap_ev: NotRequired[float]


class Conformer(TypedDict):
    id: str
    coords: dict[str, list[float]]
    h: NotRequired[dict[str, list[list[float]]]]
    expanded: NotRequired[dict[str, list[list[float]]]]
    energy: NotRequired[float]
    method: NotRequired[str]
    converged: NotRequired[bool]
    scan: NotRequired[ScanPoint]
    program: NotRequired[ConformerProgram]


class Fragment(TypedDict):
    id: str
    kind: Literal["fragment"]
    atoms: dict[str, Atom]
    bonds: dict[str, Bond]
    name: NotRequired[str]
    hidden: NotRequired[bool]
    locked: NotRequired[bool]
    color: NotRequired[str]
    style: NotRequired[Style]
    data: NotRequired[dict[str, Any]]
    chiral: NotRequired[Literal["absolute", "relative", "racemic"]]
    stereo_groups: NotRequired[list[dict[str, Any]]]
    rgroups: NotRequired[dict[str, RGroupDef]]
    conformers: NotRequired[list[Conformer]]
    conformer: NotRequired[str]


class Page(TypedDict):
    id: str
    size: dict[str, float] | Literal["auto"]
    order: list[str]
    name: NotRequired[str]
    margins: NotRequired[float]
    background: NotRequired[str | None]
    header: NotRequired[str]
    footer: NotRequired[str]
    reactions: NotRequired[list[dict[str, Any]]]


class Document(TypedDict):
    format: Literal["formchem"]
    format_version: int
    id: str
    title: str
    created: str
    modified: str
    style: Style
    pages: list[Page]
    objects: dict[str, dict[str, Any]]
    meta: dict[str, Any]
    presets: NotRequired[dict[str, dict[str, Any]]]
    expansions: NotRequired[dict[str, dict[str, Any]]]
    media: NotRequired[dict[str, dict[str, Any]]]


class Transaction(TypedDict):
    id: str
    label: str
    origin: Origin
    ops: list[dict[str, Any]]
    inverse: list[dict[str, Any]]
    at: str
    coalesce: NotRequired[str]


ELEMENTS: tuple[str, ...] = (
    "H", "He", "Li", "Be", "B", "C", "N", "O", "F", "Ne", "Na", "Mg", "Al", "Si", "P", "S", "Cl", "Ar", "K", "Ca",
    "Sc", "Ti", "V", "Cr", "Mn", "Fe", "Co", "Ni", "Cu", "Zn", "Ga", "Ge", "As", "Se", "Br", "Kr", "Rb", "Sr", "Y", "Zr",
    "Nb", "Mo", "Tc", "Ru", "Rh", "Pd", "Ag", "Cd", "In", "Sn", "Sb", "Te", "I", "Xe", "Cs", "Ba", "La", "Ce", "Pr", "Nd",
    "Pm", "Sm", "Eu", "Gd", "Tb", "Dy", "Ho", "Er", "Tm", "Yb", "Lu", "Hf", "Ta", "W", "Re", "Os", "Ir", "Pt", "Au", "Hg",
    "Tl", "Pb", "Bi", "Po", "At", "Rn", "Fr", "Ra", "Ac", "Th", "Pa", "U", "Np", "Pu", "Am", "Cm", "Bk", "Cf", "Es", "Fm",
    "Md", "No", "Lr", "Rf", "Db", "Sg", "Bh", "Hs", "Mt", "Ds", "Rg", "Cn", "Nh", "Fl", "Mc", "Lv", "Ts", "Og",
)
SPECIAL_ELEMENTS: tuple[str, ...] = ("*", "R#")
ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def atomic_number(symbol: str) -> int:
    return ELEMENTS.index(symbol) + 1 if symbol in ELEMENTS else 0


def new_id(prefix: str, length: int = 8) -> str:
    return short(prefix, length)


def now_iso() -> str:
    now = datetime.now(timezone.utc)
    return now.strftime("%Y-%m-%dT%H:%M:%S.") + f"{now.microsecond // 1000:03d}Z"


def parse_iso(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def _font(family: str, size: float) -> Font:
    return {"family": family, "size": size, "bold": False, "italic": False}


def default_style() -> Style:
    return {
        "preset": "journal-1996",
        "chain_angle": 120,
        "bond_length": 14.4,
        "line_width": 0.6,
        "bold_width": 2.0,
        "bond_spacing": 18,
        "hash_spacing": 2.5,
        "margin_width": 1.6,
        "label_font": _font("Arimo", 10),
        "caption_font": _font("Arimo", 10),
        "foreground": "#000000",
        "background": "#ffffff",
        "units": "pt",
        "show_hetero_h": True,
        "terminal_carbon": "line",
        "allene_dot": False,
        "vertical_labels": False,
        "aromatic_circle": False,
        "charge_circle": False,
        "lone_pair": "dots",
        "color_by_element": False,
        "stereo_labels": "none",
    }


def _preset(id_: str, name: str, bond: float, line: float, bold: float, margin: float, hash_: float, spacing: float, label: Font, caption: Font) -> dict:
    return {"id": id_, "name": name, "bond_length": bond, "line_width": line, "bold_width": bold, "margin_width": margin,
            "hash_spacing": hash_, "bond_spacing": spacing, "label_font": label, "caption_font": caption}


STYLE_PRESETS: dict[str, dict] = {
    "journal-1996": _preset("journal-1996", "Journal standard (1996)", 14.4, 0.6, 2.0, 1.6, 2.5, 18, _font("Arimo", 10), _font("Arimo", 10)),
    "journal-1996-serif": _preset("journal-1996-serif", "Journal standard (1996), serif", 14.4, 0.6, 2.0, 1.6, 2.5, 18, _font("Tinos", 10), _font("Tinos", 10)),
    "large-screen": _preset("large-screen", "Large screen", 30, 1.6, 4.0, 2.0, 2.7, 15, _font("Arimo", 12), _font("Arimo", 16)),
    "new-document": _preset("new-document", "New document", 30, 1.0, 2.0, 2.0, 2.7, 12, _font("Arimo", 10), _font("Arimo", 12)),
    "journal-a": _preset("journal-a", "Journal variant A", 17, 1.0, 2.0, 1.6, 2.5, 18, _font("Arimo", 10), _font("Tinos", 12)),
    "journal-b": _preset("journal-b", "Journal variant B", 17, 0.54, 2.9, 2.0, 2.0, 14, _font("Arimo", 10), _font("Arimo", 12)),
    "journal-c": _preset("journal-c", "Journal variant C", 18, 1.0, 2.5, 2.0, 2.5, 20, _font("Arimo", 12), _font("Arimo", 12)),
    "journal-d": _preset("journal-d", "Journal variant D", 20, 1.0, 1.33, 1.25, 3.0, 8, _font("Arimo", 12), _font("Arimo", 12)),
    "journal-e": _preset("journal-e", "Journal variant E", 17, 0.8, 2.0, 1.3, 2.5, 18, _font("Arimo", 10), _font("Arimo", 10)),
}

_STYLE_FIELDS = frozenset(default_style()) | {"bond_spacing_abs"}


def _overlay(base: dict, over: dict | None) -> dict:
    out = dict(base)
    for key, value in (over or {}).items():
        if key in _STYLE_FIELDS:
            out[key] = value
    return out


def preset_style(id_: str, doc: dict | None = None) -> Style:
    user = ((doc or {}).get("presets") or {}).get(id_)
    found = user or STYLE_PRESETS.get(id_)
    out = _overlay(default_style(), found or STYLE_PRESETS["journal-1996"])
    out["preset"] = id_ if found else "journal-1996"
    return out  # type: ignore[return-value]


def resolve_style(doc: dict, obj: dict | None = None) -> Style:
    style = doc.get("style") or {}
    base = preset_style(style.get("preset", "journal-1996"), doc)
    return _overlay(_overlay(base, style), (obj or {}).get("style"))  # type: ignore[return-value]


def bond_spacing(style: dict) -> float:
    if style.get("bond_spacing_abs") is not None:
        return style["bond_spacing_abs"]
    return style["bond_spacing"] / 100 * style["bond_length"]


LETTER = {"w": 612, "h": 792}
A4 = {"w": 595.28, "h": 841.89}


def page_size_for(locale: str | None = None) -> dict:
    return dict(LETTER if locale == "en-US" else A4)


def empty_page(locale: str | None = None) -> Page:
    return {"id": new_id("p"), "size": page_size_for(locale), "margins": 36, "order": []}


def empty_document(title: str = "Untitled", locale: str | None = None, app: str | None = None, preset: str = "journal-1996") -> Document:
    at = now_iso()
    meta: dict[str, Any] = {}
    if app:
        meta["app"] = app
    if locale:
        meta["locale"] = locale
    return {
        "format": FORMAT,
        "format_version": FORMAT_VERSION,
        "id": new_id("d"),
        "title": title,
        "created": at,
        "modified": at,
        "style": preset_style(preset),
        "pages": [empty_page(locale)],
        "objects": {},
        "meta": meta,
    }


def empty_fragment(id_: str | None = None) -> Fragment:
    return {"id": id_ or new_id("f"), "kind": "fragment", "atoms": {}, "bonds": {}}


def get_object(doc: dict, id_: str) -> dict | None:
    return (doc.get("objects") or {}).get(id_)


def get_fragment(doc: dict, id_: str) -> Fragment | None:
    obj = get_object(doc, id_)
    return obj if isinstance(obj, dict) and obj.get("kind") == "fragment" else None  # type: ignore[return-value]


def get_atom(frag: dict, id_: str) -> Atom | None:
    return frag["atoms"].get(id_)


def get_bond(frag: dict, id_: str) -> Bond | None:
    return frag["bonds"].get(id_)


def bonds_of(frag: dict, atom: str) -> list[Bond]:
    return [b for b in frag["bonds"].values() if b["a"] == atom or b["b"] == atom]


def neighbours(frag: dict, atom: str) -> list[str]:
    return [b["b"] if b["a"] == atom else b["a"] for b in bonds_of(frag, atom)]


def bond_between(frag: dict, a: str, b: str) -> Bond | None:
    for bond in frag["bonds"].values():
        if {bond["a"], bond["b"]} == {a, b}:
            return bond
    return None


def fragment_bounds(frag: dict) -> dict | None:
    atoms = list(frag["atoms"].values())
    if not atoms:
        return None
    xs = [a["x"] for a in atoms]
    ys = [a["y"] for a in atoms]
    return {"x": min(xs), "y": min(ys), "w": max(xs) - min(xs), "h": max(ys) - min(ys)}


RADICALS = ("none", "doublet", "singlet", "triplet")
LABEL_SIDES = ("auto", "left", "right", "centre", "above", "below")
SHOW_CARBON = ("auto", "always")
BOND_ORDERS = (1, 2, 3, 4, 1.5, "dative", "zero", "hydrogen", "ionic")
BOND_STEREO = ("none", "wedge", "hash", "hollow", "wavy", "either")
DOUBLE_POSITIONS = ("auto", "left", "right", "centre")
BOND_QUERIES = ("any", "single_or_double", "single_or_aromatic", "double_or_aromatic")
BOND_TOPOLOGIES = ("ring", "chain")
_MAX_SAFE_INT = 2**53 - 1


def _is_num(v: Any) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def _is_int(v: Any) -> bool:
    if isinstance(v, bool):
        return False
    return isinstance(v, int) or (isinstance(v, float) and math.isfinite(v) and v.is_integer())


def _int_in(v: Any, lo: int, hi: int) -> bool:
    return _is_int(v) and lo <= v <= hi


def _one_of(v: Any, options: tuple) -> bool:
    return not isinstance(v, bool) and v in options


def _check_atom(id_: str, a: dict, errors: list[str]) -> None:
    el = a.get("element")
    if not isinstance(el, str) or not (el in ELEMENTS or el in SPECIAL_ELEMENTS):
        errors.append(f"atom {id_}: bad element")
    if not _is_num(a.get("x")) or not _is_num(a.get("y")):
        errors.append(f"atom {id_}: bad position")
    if "charge" in a and not _int_in(a["charge"], -15, 15):
        errors.append(f"atom {id_}: bad charge")
    if "isotope" in a and not _int_in(a["isotope"], 1, 300):
        errors.append(f"atom {id_}: bad isotope")
    if "hydrogens" in a and not _int_in(a["hydrogens"], 0, 12):
        errors.append(f"atom {id_}: bad hydrogens")
    if "lone_pairs" in a and not _int_in(a["lone_pairs"], 0, 4):
        errors.append(f"atom {id_}: bad lone_pairs")
    if "map" in a and not _int_in(a["map"], 1, _MAX_SAFE_INT):
        errors.append(f"atom {id_}: bad map")
    if (not _int_in(a.get("rgroup"), 1, 32)) if el == "R#" else ("rgroup" in a):
        errors.append(f"atom {id_}: bad rgroup")
    if "radical" in a and not _one_of(a["radical"], RADICALS):
        errors.append(f"atom {id_}: bad radical")
    if "label_side" in a and not _one_of(a["label_side"], LABEL_SIDES):
        errors.append(f"atom {id_}: bad label_side")
    if "show_carbon" in a and not _one_of(a["show_carbon"], SHOW_CARBON):
        errors.append(f"atom {id_}: bad show_carbon")
    if "show_number" in a and not isinstance(a["show_number"], bool):
        errors.append(f"atom {id_}: bad show_number")
    if "number" in a and not (isinstance(a["number"], str) and 1 <= len(a["number"]) <= 8):
        errors.append(f"atom {id_}: bad number")


def _check_bond(id_: str, b: dict, atoms: dict, pairs: dict[str, str], errors: list[str]) -> None:
    ea, eb = b.get("a"), b.get("b")
    for end in (ea, eb):
        if not isinstance(end, str) or end not in atoms:
            errors.append(f"bond {id_}: missing atom {_js_str(end)}")
    if ea == eb:
        errors.append(f"bond {id_}: joins an atom to itself")
    elif isinstance(ea, str) and isinstance(eb, str):
        key = f"{ea}|{eb}" if ea < eb else f"{eb}|{ea}"
        if key in pairs:
            errors.append(f"bond {id_}: duplicates {pairs[key]}")
        else:
            pairs[key] = id_
    for field, options in (("order", BOND_ORDERS), ("stereo", BOND_STEREO), ("double", DOUBLE_POSITIONS),
                           ("query", BOND_QUERIES), ("topology", BOND_TOPOLOGIES)):
        if field in b and not _one_of(b[field], options):
            errors.append(f"bond {id_}: bad {field}")


def _js_str(v: Any) -> str:
    if v is None:
        return "undefined"
    if isinstance(v, bool):
        return "true" if v else "false"
    return str(v)


def validate(doc: Any) -> list[str]:
    errors: list[str] = []
    if not isinstance(doc, dict):
        return ["document must be an object"]
    if doc.get("format") != FORMAT:
        errors.append("format must be formchem")
    fv = doc.get("format_version")
    if isinstance(fv, bool) or fv != FORMAT_VERSION:
        errors.append("format_version must be 1")
    if not isinstance(doc.get("id"), str):
        errors.append("id must be a string")
    if not isinstance(doc.get("style"), dict):
        errors.append("style must be an object")
    if not isinstance(doc.get("objects"), dict):
        errors.append("objects must be a map")
    if not isinstance(doc.get("pages"), list) or not doc["pages"]:
        errors.append("pages must be a non-empty list")
    if errors:
        return errors
    objects: dict = doc["objects"]
    pages: list = doc["pages"]

    seen: set[str] = set()

    def claim(id_: Any) -> None:
        if not isinstance(id_, str) or not ID_PATTERN.fullmatch(id_):
            errors.append(f"bad id {_js_str(id_)}")
        elif id_ in seen:
            errors.append(f"duplicate id {id_}")
        else:
            seen.add(id_)

    def keyed(key: str, rec: Any) -> bool:
        if not isinstance(rec, dict):
            errors.append(f"record {key} must be an object")
            return False
        if rec.get("id") != key:
            errors.append(f"key {key} does not match id {_js_str(rec.get('id'))}")
        return True

    for page in pages:
        if not isinstance(page, dict):
            errors.append("page must be an object")
            continue
        claim(page.get("id"))
        if not isinstance(page.get("order"), list):
            errors.append(f"page {_js_str(page.get('id'))}: order must be a list")
    for key, obj in objects.items():
        claim(key)
        if not keyed(key, obj):
            continue
        if not isinstance(obj.get("kind"), str):
            errors.append(f"object {key}: kind must be a string")
        if obj.get("kind") == "fragment":
            atoms, bonds = obj.get("atoms"), obj.get("bonds")
            if not isinstance(atoms, dict) or not isinstance(bonds, dict):
                errors.append(f"fragment {key}: atoms and bonds must be maps")
                continue
            for aid, atom in atoms.items():
                claim(aid)
                if keyed(aid, atom):
                    _check_atom(aid, atom, errors)
            pairs: dict[str, str] = {}
            for bid, bond in bonds.items():
                claim(bid)
                if keyed(bid, bond):
                    _check_bond(bid, bond, atoms, pairs, errors)
        elif obj.get("kind") == "group":
            if not isinstance(obj.get("children"), list) or not obj["children"]:
                errors.append(f"group {key} is empty")

    count: dict[str, int] = {}
    containers: list[tuple[str, list]] = []
    for page in pages:
        if isinstance(page, dict) and isinstance(page.get("order"), list):
            containers.append((f"page {_js_str(page.get('id'))}", page["order"]))
    for key, obj in objects.items():
        if isinstance(obj, dict) and obj.get("kind") == "group" and isinstance(obj.get("children"), list):
            containers.append((f"group {key}", obj["children"]))
    for where, items in containers:
        for id_ in items:
            if not isinstance(id_, str) or id_ not in objects:
                errors.append(f"{where}: unknown object {_js_str(id_)}")
            else:
                count[id_] = count.get(id_, 0) + 1
    for key in objects:
        n = count.get(key, 0)
        if n != 1:
            errors.append(f"object {key} appears {n} times")
    reached: set[str] = set()
    stack: list[str] = []
    for page in pages:
        if isinstance(page, dict) and isinstance(page.get("order"), list):
            stack.extend(i for i in page["order"] if isinstance(i, str))
    while stack:
        id_ = stack.pop()
        if id_ in reached or id_ not in objects:
            continue
        reached.add(id_)
        obj = objects[id_]
        if isinstance(obj, dict) and obj.get("kind") == "group" and isinstance(obj.get("children"), list):
            stack.extend(c for c in obj["children"] if isinstance(c, str))
    for key in objects:
        if count.get(key, 0) == 1 and key not in reached:
            errors.append(f"object {key} is not on any page")
    return errors


def page_of(doc: dict, object_id: str) -> Page | None:
    parent: dict[str, str] = {}
    for obj in doc["objects"].values():
        if obj.get("kind") == "group":
            for child in obj.get("children", []):
                parent[child] = obj["id"]
    top, seen = object_id, set()
    while top in parent and top not in seen:
        seen.add(top)
        top = parent[top]
    for page in doc["pages"]:
        if top in page["order"]:
            return page
    return None
