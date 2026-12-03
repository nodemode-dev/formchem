import math

from fastapi import APIRouter, HTTPException

from app.services.chem import DEFAULT_BOND_LENGTH, ENGINE, derive, io, layout, mass, perceive

router = APIRouter()

MAX_TEXT = 20 * 1024 * 1024
MAX_ATOMS = 5000
TARGETS = ("smiles", "cxsmiles", "molfile", "molfile3000", "inchi", "inchikey")


def _num(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def _fragment(body: dict) -> dict:
    frag = body.get("fragment")
    if not isinstance(frag, dict) or not isinstance(frag.get("atoms", {}), dict) or not isinstance(frag.get("bonds", {}), dict):
        raise HTTPException(422, "fragment must be an object with atoms and bonds maps")
    atoms, bonds = frag.get("atoms") or {}, frag.get("bonds") or {}
    if len(atoms) > MAX_ATOMS:
        raise HTTPException(422, f"fragment has more than {MAX_ATOMS} atoms")
    for key, a in atoms.items():
        if not isinstance(a, dict) or a.get("id") != key or not isinstance(a.get("element"), str) or not _num(a.get("x")) or not _num(a.get("y")):
            raise HTTPException(422, f"atom {key} needs id, element, x and y")
    for key, b in bonds.items():
        if not isinstance(b, dict) or b.get("id") != key or b.get("a") not in atoms or b.get("b") not in atoms or b.get("a") == b.get("b"):
            raise HTTPException(422, f"bond {key} must join two different atoms of the fragment")
    return {"id": frag.get("id", "f"), "kind": "fragment", **frag, "atoms": atoms, "bonds": bonds}


def _expansions(body: dict) -> dict | None:
    exp = body.get("expansions")
    return exp if isinstance(exp, dict) else None


def _bond_length(body: dict) -> float:
    value = body.get("bond_length")
    if value is None:
        return DEFAULT_BOND_LENGTH
    if not _num(value) or not 1 <= value <= 500:
        raise HTTPException(422, "bond_length must be a number of points from 1 to 500")
    return float(value)


def _ids(body: dict, key: str) -> list[str] | None:
    value = body.get(key)
    if value is None:
        return None
    if not isinstance(value, list) or not all(isinstance(i, str) for i in value):
        raise HTTPException(422, f"{key} must be a list of atom ids")
    return value


@router.post("/api/chem/parse")
def parse(body: dict) -> dict:
    text = body.get("text")
    if not isinstance(text, str) or not text.strip():
        raise HTTPException(422, "text is required")
    if len(text) > MAX_TEXT:
        raise HTTPException(413, "text is too large")
    fmt = body.get("format")
    if fmt is not None and fmt not in io.FORMATS and fmt != "mol":
        raise HTTPException(422, f"format must be one of {', '.join(io.FORMATS)}")
    if fmt == "cdx":
        raise HTTPException(422, "cdx is binary; open it as a file")
    origin = body.get("origin")
    if not (isinstance(origin, list) and len(origin) == 2 and all(_num(v) for v in origin)):
        origin = [72.0, 72.0]
    try:
        res = io.read_text(text, fmt, _bond_length(body), (float(origin[0]), float(origin[1])))
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    return res.as_dict()


@router.post("/api/chem/derive")
def derive_fragment(body: dict) -> dict:
    frag = _fragment(body)
    rev = body.get("rev", 0)
    return derive.derive_fragment(frag, _expansions(body), rev if isinstance(rev, int) and not isinstance(rev, bool) else 0)


@router.post("/api/chem/layout")
def layout_fragment(body: dict) -> dict:
    frag = _fragment(body)
    length = _bond_length(body)
    ids = _ids(body, "ids")
    if body.get("clean"):
        coords = layout.clean(frag, ids, length)
    else:
        coords = layout.compute_coords(frag, ids, length, _ids(body, "fixed"))
    stereo, warnings = layout.restereo(frag, coords)
    return {"coords": {k: [x, y] for k, (x, y) in coords.items()}, "stereo": stereo, "warnings": warnings,
            "score": layout.score_fragment(frag, coords)}


@router.post("/api/chem/convert")
def convert_fragment(body: dict) -> dict:
    frag = _fragment(body)
    to = body.get("to")
    if to not in TARGETS:
        raise HTTPException(422, f"to must be one of {', '.join(TARGETS)}")
    text, warnings = io.export(frag, to, _expansions(body))
    return {"to": to, "text": text, "warnings": warnings, "engine": ENGINE}


@router.post("/api/chem/properties")
def properties(body: dict) -> dict:
    frag = _fragment(body)
    if not frag["atoms"]:
        raise HTTPException(422, "fragment has no atoms")
    conv = perceive.prepare(frag, _expansions(body))
    out = mass.properties(conv)
    out["warnings"] = list(conv.warnings)
    if out["excluded"]:
        out["warnings"].append({"code": "incomplete", "atoms": out["excluded"], "text": f"{len(out['excluded'])} label(s) are not counted."})
    out["engine"] = ENGINE
    return out
