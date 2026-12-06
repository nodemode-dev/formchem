import asyncio
import base64
import binascii
import json
import math

from fastapi import APIRouter, HTTPException

from app.services.chem import DEFAULT_BOND_LENGTH, ENGINE, derive, formats, io, layout, mass, perceive, writers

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
    packed = body.get("base64")
    fmt = body.get("format")
    if fmt is not None and fmt not in io.FORMATS and fmt != "mol":
        raise HTTPException(422, f"format must be one of {', '.join(io.FORMATS)}")
    origin = body.get("origin")
    if not (isinstance(origin, list) and len(origin) == 2 and all(_num(v) for v in origin)):
        origin = [72.0, 72.0]
    at = (float(origin[0]), float(origin[1]))
    if isinstance(packed, str) and packed:
        if len(packed) > MAX_TEXT:
            raise HTTPException(413, "the data is too large")
        try:
            data = base64.b64decode(packed, validate=True)
        except (ValueError, binascii.Error):
            raise HTTPException(422, "base64 is not valid base64")
        try:
            return io.read_bytes(data, fmt, _bond_length(body), at).as_dict()
        except ValueError as exc:
            raise HTTPException(422, str(exc))
    if not isinstance(text, str) or not text.strip():
        raise HTTPException(422, "text is required (or base64 for binary data)")
    if len(text) > MAX_TEXT:
        raise HTTPException(413, "text is too large")
    if fmt == "cdx":
        raise HTTPException(422, "cdx is binary; send it as base64 or open it as a file")
    try:
        res = io.read_text(text, fmt, _bond_length(body), at)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    return res.as_dict()


@router.get("/api/formats")
def list_formats() -> dict:
    out = formats.describe()
    out["engine"] = ENGINE
    return out


def export_options(value: object) -> dict:
    if value is None:
        return {}
    if isinstance(value, str):
        try:
            value = json.loads(value) if value.strip() else {}
        except ValueError:
            raise HTTPException(422, "options must be a JSON object")
    if not isinstance(value, dict):
        raise HTTPException(422, "options must be a JSON object")
    return value


def export_failed(exc: writers.ExportError) -> HTTPException:
    return HTTPException(422, {"message": str(exc), "report": exc.report})


@router.post("/api/chem/export")
async def export_fragments(body: dict) -> dict:
    fmt = body.get("format")
    spec = formats.get(fmt) if isinstance(fmt, str) else None
    if spec is None or not spec["write"]:
        raise HTTPException(422, f"format must be one of {', '.join(f['id'] for f in formats.TABLE if f['write'])}")
    given = body.get("fragments")
    if isinstance(given, dict):
        given = list(given.values())
    if not isinstance(given, list):
        raise HTTPException(422, "fragments must be a list of fragment objects")
    frags = [_fragment({"fragment": f}) for f in given]
    objects = body.get("objects")
    if objects is not None and not isinstance(objects, (dict, list)):
        raise HTTPException(422, "objects must be a map or a list of document objects")
    reactions = body.get("reactions")
    if reactions is not None and not isinstance(reactions, list):
        raise HTTPException(422, "reactions must be a list of page reaction records")
    name = body.get("name") if isinstance(body.get("name"), str) else None
    try:
        out = await asyncio.to_thread(writers.export_fragments, frags, spec["id"], export_options(body.get("options")), objects, reactions,
                                      _expansions(body), name)
    except writers.ExportError as exc:
        raise export_failed(exc)
    return out.as_json()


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
    try:
        text, warnings = io.export(frag, to, _expansions(body))
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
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
