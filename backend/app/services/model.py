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
    aromatic_circle: bool
    charge_circle: bool
    lone_pair: Literal["dots", "bar"]
    color_by_element: bool
    stereo_labels: Literal["none", "cip", "cip_enhanced"]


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
    rgroups: NotRequired[dict[str, dict[str, Any]]]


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
