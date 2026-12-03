import asyncio
import base64
import binascii
import copy
import dataclasses
import json
import math
from urllib.parse import quote

import numpy as np
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request, Response

from app.core import files, window_key
from app.services import model
from app.services import ops as opsmod
from app.services.spectra import MIME, READER, display, export, jcamp, measure, source
from app.services.spectra import technique as tech
from app.services.store import STORE

router = APIRouter()
MAX_TEXT = 20 * 1024 * 1024
PREVIEW_N = 400


def _guard(request: Request) -> None:
    window_key.require(request)


GUARD = [Depends(_guard)]


@dataclasses.dataclass
class Loaded:
    session: object
    rev: int
    obj: dict
    spectrum: jcamp.Spectrum
    file: jcamp.JcampFile | None


def _num(value: object, what: str) -> float | None:
    if value is None or value == "":
        return None
    if isinstance(value, bool):
        raise HTTPException(422, f"{what} must be a number.")
    try:
        found = float(value)
    except (TypeError, ValueError):
        raise HTTPException(422, f"{what} must be a number.")
    if not math.isfinite(found):
        raise HTTPException(422, f"{what} must be a finite number.")
    return found


def _resolve(doc_id: str, obj_id: str) -> Loaded:
    try:
        s = STORE.get(doc_id)
    except KeyError:
        raise HTTPException(404, f"No open drawing has the id {doc_id}.")
    with s.lock:
        raw = s.doc.get("objects", {}).get(obj_id)
        obj = copy.deepcopy(raw) if isinstance(raw, dict) else None
        rev = s.rev
        src = obj.get("source") if obj else None
        doc = copy.deepcopy(s.doc) if isinstance(src, dict) and "predicted" in src else {}
        media = dict(s.media)
    if obj is None or obj.get("kind") != "spectrum":
        raise HTTPException(404, f"The drawing has no spectrum {obj_id}.")
    try:
        found, f = source.resolve(doc, obj, media.get)
    except source.SourceError as exc:
        raise HTTPException(exc.status, str(exc))
    return Loaded(s, rev, obj, found, f)


async def _load(doc_id: str, obj_id: str) -> Loaded:
    return await asyncio.to_thread(_resolve, doc_id, obj_id)


def _y_mode(obj: dict, wanted: str | None) -> str | None:
    if wanted not in (None, "", tech.TRANSMITTANCE, tech.ABSORBANCE):
        raise HTTPException(422, "y_mode must be transmittance or absorbance.")
    view = obj.get("view") if isinstance(obj.get("view"), dict) else {}
    return wanted or view.get("y_mode")


def _with_baseline(sp: jcamp.Spectrum, how: str | None) -> jcamp.Spectrum:
    if how in (None, "", "none"):
        return sp
    if how != "auto":
        raise HTTPException(422, "baseline must be none or auto.")
    if sp.kind != tech.CONTINUOUS:
        return sp
    return dataclasses.replace(sp, y=measure.corrected(sp, measure.baseline(sp)))


def _method(sp: jcamp.Spectrum, file: jcamp.JcampFile | None) -> str:
    named = sp.metadata.get("METHOD") if file is None else None
    return named if isinstance(named, str) and named else READER


def _data(doc_id: str, obj_id: str, lo: float | None, hi: float | None, n: int | None, y_mode: str | None, imag: bool, baseline: str | None) -> dict:
    got = _resolve(doc_id, obj_id)
    sp = _with_baseline(got.spectrum, baseline)
    mode = _y_mode(got.obj, y_mode)
    view = display.merged_view(sp, got.obj.get("view"), mode)
    if lo is None and hi is None:
        lo, hi = view["x_from"], view["x_to"]
    out = display.points(sp, lo, hi, display.clamp_n(n), mode, imag)
    if out["y_mode"] and isinstance(got.obj.get("view"), dict) and mode != got.obj["view"].get("y_mode"):
        auto = display.auto_view(sp, mode)
        view["y_from"], view["y_to"] = auto["y_from"], auto["y_to"]
    return {"doc": doc_id, "object": obj_id, "rev": got.rev, "block": sp.index, "blocks": len(got.file.spectra) if got.file else 1,
            "technique": sp.technique, "nucleus": sp.nucleus, "kind": sp.kind, "title": sp.title, "frequency": sp.frequency,
            **out, "view": view, "metadata": sp.metadata, "comments": sp.comments,
            "report": (got.file.issues.as_list() if got.file else []) + sp.report(),
            "baseline": "auto" if sp is not got.spectrum else "none", "method": _method(sp, got.file), "predicted": got.file is None}


@router.get("/api/documents/{doc_id}/spectra/{obj_id}/data")
async def spectrum_data(doc_id: str, obj_id: str, lo: str | None = Query(None, alias="from"), hi: str | None = Query(None, alias="to"),
                        n: int | None = None, y_mode: str | None = None, imag: bool = False, baseline: str | None = None) -> dict:
    return await asyncio.to_thread(_data, doc_id, obj_id, _num(lo, "from"), _num(hi, "to"), n, y_mode, imag, baseline)


def _decode(body: dict) -> bytes:
    text = body.get("text")
    packed = body.get("base64")
    if isinstance(packed, str) and packed:
        if len(packed) > MAX_TEXT * 4 // 3 + 4:
            raise HTTPException(413, "The data is too large.")
        try:
            return base64.b64decode(packed, validate=True)
        except (ValueError, binascii.Error):
            raise HTTPException(422, "base64 is not valid base64.")
    if not isinstance(text, str) or not text.strip():
        raise HTTPException(422, "Send the JCAMP-DX file as text or as base64.")
    if len(text) > MAX_TEXT:
        raise HTTPException(413, "The text is too large.")
    return text.encode("utf-8")


def _parse(data: bytes, name: str | None, n: int) -> dict:
    try:
        f = source.parsed(data)
    except jcamp.JcampError as exc:
        raise HTTPException(422, str(exc))
    out = jcamp.describe(f, name)
    for block, sp in zip(out["blocks"], f.spectra):
        pts = display.points(sp, None, None, n)
        block["preview"] = {"x": pts["x"], "y": pts["y"]}
    return out


def _client(body: dict) -> str | None:
    found = body.get("client")
    return found if isinstance(found, str) and found else None


def _origin(body: dict) -> str:
    return body.get("origin") if body.get("origin") in ("user", "system") else "user"


def _used_ids(doc: dict) -> set[str]:
    used = {doc.get("id")} | {p.get("id") for p in doc.get("pages") or [] if isinstance(p, dict)}
    for oid, obj in (doc.get("objects") or {}).items():
        used.add(oid)
        if isinstance(obj, dict) and obj.get("kind") == "spectrum":
            for key in ("peaks", "integrals", "multiplets"):
                used.update(i.get("id") for i in obj.get(key) or [] if isinstance(i, dict))
    return {u for u in used if isinstance(u, str)}


def _fresh(used: set[str], prefix: str) -> str:
    found = model.new_id(prefix)
    while found in used:
        found = model.new_id(prefix)
    used.add(found)
    return found


async def _commit(doc_id: str, label: str, ops: list[dict], body: dict, rev: int) -> dict:
    if not ops or body.get("dry_run") is True:
        return {"changed": False, "tx": None, "rev": rev}
    try:
        result = await STORE.apply(doc_id, {"label": label, "ops": ops}, _origin(body), client=_client(body))
    except opsmod.OpError as exc:
        raise HTTPException(409, {"message": str(exc), "errors": exc.errors})
    except KeyError:
        raise HTTPException(404, f"The drawing {doc_id} was closed.")
    return {"changed": True, "tx": result["tx"], "rev": result["rev"]}


def _list_ops(obj_id: str, key: str, current: object, items: list[dict], replace: bool) -> list[dict]:
    if replace or not isinstance(current, list):
        return [{"op": "set", "path": ["objects", obj_id, key], "value": (items if replace or not isinstance(current, list) else current + items)}]
    return [{"op": "ins", "path": ["objects", obj_id, key], "value": item} for item in items]


def _spacing(sp: jcamp.Spectrum) -> float:
    if sp.kind == tech.STICKS or sp.x.size < 2:
        return 0.25
    return 0.5 * float(np.median(np.abs(np.diff(sp.x))))


async def peak_ops(got: Loaded, obj_id: str, body: dict) -> tuple[list[dict], list[dict], int, str | None]:
    sp = got.spectrum
    limit = body.get("max", 50)
    if isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= measure.MAX_PEAKS:
        raise HTTPException(422, f"max must be a whole number from 1 to {measure.MAX_PEAKS}.")
    mode = _y_mode(got.obj, body.get("y_mode"))
    found = await asyncio.to_thread(measure.peaks, sp, _num(body.get("from"), "from"), _num(body.get("to"), "to"), mode, limit,
                                    _num(body.get("prominence"), "prominence"), _num(body.get("threshold"), "threshold"))
    replace = body.get("replace") is True
    current = got.obj.get("peaks")
    existing = [p for p in current or [] if isinstance(p, dict)] if not replace else []
    tol = _spacing(sp)
    with got.session.lock:
        used = _used_ids(got.session.doc)
    added, skipped = [], 0
    for p in found:
        if any(isinstance(e.get("x"), (int, float)) and abs(float(e["x"]) - p["x"]) <= tol for e in existing + added):
            skipped += 1
            continue
        added.append({"id": _fresh(used, "k"), **p})
    ops = _list_ops(obj_id, "peaks", current, added, replace) if added or replace else []
    return ops, added, skipped, display.mode(sp, mode) if sp.y_modes() else None


@router.post("/api/documents/{doc_id}/spectra/{obj_id}/peaks", dependencies=GUARD)
async def pick_peaks(doc_id: str, obj_id: str, body: dict = Body(default={})) -> dict:
    got = await _load(doc_id, obj_id)
    ops, added, skipped, mode = await peak_ops(got, obj_id, body)
    out = await _commit(doc_id, "Pick Peaks", ops, body, got.rev)
    return {**out, "peaks": added, "skipped": skipped, "y_mode": mode, "method": READER}


def _range(pair: object, what: str) -> tuple[float, float]:
    if not isinstance(pair, (list, tuple)) or len(pair) != 2:
        raise HTTPException(422, f"{what} must be a pair of x values.")
    a, b = _num(pair[0], what), _num(pair[1], what)
    if a is None or b is None or a == b:
        raise HTTPException(422, f"{what} must be two different x values.")
    return a, b


async def integral_ops(got: Loaded, obj_id: str, body: dict) -> tuple[list[dict], list[dict], float]:
    sp = got.spectrum
    if sp.kind == tech.STICKS:
        raise HTTPException(422, "Stick spectra have no areas to integrate.")
    value = _num(body.get("value"), "value")
    if value is not None and value <= 0:
        raise HTTPException(422, "value must be greater than zero.")
    current = got.obj.get("integrals")
    existing = [dict(i) for i in current or [] if isinstance(i, dict) and isinstance(i.get("id"), str)]
    ref = body.get("id") if isinstance(body.get("id"), str) else None
    pairs: list[tuple[float, float]] = []
    if ref is not None:
        if not any(i["id"] == ref for i in existing):
            raise HTTPException(404, f"The spectrum has no integral {ref}.")
        if value is None:
            raise HTTPException(422, "Give the value the integral should read.")
    elif isinstance(body.get("ranges"), list):
        pairs = [_range(p, "ranges") for p in body["ranges"]]
    else:
        pairs = [_range([body.get("from"), body.get("to")], "from and to")]
    if len(pairs) > 200:
        raise HTTPException(422, "Send at most 200 ranges at once.")
    decreasing = sp.direction == tech.DECREASING
    with got.session.lock:
        used = _used_ids(got.session.doc)
    new = [{"id": _fresh(used, "k"), "from": max(a, b) if decreasing else min(a, b), "to": min(a, b) if decreasing else max(a, b)} for a, b in pairs]
    if new and value is not None:
        ref = new[0]["id"]
    rows, scale = await asyncio.to_thread(measure.integrals, sp, existing + new, ref, value, body.get("baseline") is not False)
    ops: list[dict] = []
    before = {i["id"]: i.get("value") for i in existing}
    for row in rows[:len(existing)]:
        if row["value"] is not None and before.get(row["id"]) != row["value"]:
            ops.append({"op": "set", "path": ["objects", obj_id, "integrals", {"id": row["id"]}, "value"], "value": row["value"]})
    fresh = [{k: v for k, v in row.items() if k != "area" and v is not None} for row in rows[len(existing):]]
    if fresh:
        ops += _list_ops(obj_id, "integrals", current, fresh, False)
    return ops, rows, scale


@router.post("/api/documents/{doc_id}/spectra/{obj_id}/integrals", dependencies=GUARD)
async def integrate(doc_id: str, obj_id: str, body: dict = Body(default={})) -> dict:
    got = await _load(doc_id, obj_id)
    ops, rows, scale = await integral_ops(got, obj_id, body)
    out = await _commit(doc_id, "Integrate", ops, body, got.rev)
    return {**out, "integrals": rows, "scale": scale, "method": READER}


def _download(body: bytes, filename: str, mime: str, fmt: str, notes: list[str]) -> Response:
    plain = filename.encode("ascii", "replace").decode("ascii").replace('"', "")
    headers = {
        "content-disposition": f"attachment; filename=\"{plain}\"; filename*=UTF-8''{quote(filename)}",
        "x-formchem-filename": quote(filename),
        "x-formchem-format": fmt,
        "x-formchem-report": quote(json.dumps([{"code": "note", "severity": "info", "count": 1, "text": t} for t in notes], separators=(",", ":"))),
        "access-control-expose-headers": "x-formchem-filename, x-formchem-format, x-formchem-report, content-disposition",
        "x-content-type-options": "nosniff",
    }
    return Response(body, media_type=mime, headers=headers)


def _export(doc_id: str, obj_id: str, fmt: str, original: bool, lo: float | None, hi: float | None, y_mode: str | None) -> Response:
    got = _resolve(doc_id, obj_id)
    sp = got.spectrum
    base = files.safe_name(sp.title, "Spectrum")
    mode = _y_mode(got.obj, y_mode)
    if fmt == "csv":
        return _download(export.csv(sp, mode, lo, hi).encode("utf-8"), f"{base}.csv", "text/csv; charset=utf-8", "csv", [])
    if original:
        src = got.obj.get("source") or {}
        with got.session.lock:
            data = got.session.media.get(src.get("media")) if isinstance(src.get("media"), str) else None
            entry = (got.session.doc.get("media") or {}).get(src.get("media")) or {}
        if data is None:
            raise HTTPException(409, "This spectrum has no original file; export it without original=1.")
        name = entry.get("name") if isinstance(entry.get("name"), str) and entry.get("name") else f"{base}.jdx"
        return _download(data, files.safe_name(name, f"{base}.jdx"), MIME, "jdx", [])
    peaks = [p for p in got.obj.get("peaks") or [] if isinstance(p, dict)]
    try:
        text, notes = export.jdx(sp, peaks, mode, lo, hi)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    return _download(text.encode("ascii", "replace"), f"{base}.jdx", MIME, "jdx", notes)


@router.get("/api/documents/{doc_id}/spectra/{obj_id}/export")
async def export_spectrum(doc_id: str, obj_id: str, format: str = "jdx", original: bool = False, lo: str | None = Query(None, alias="from"),
                          hi: str | None = Query(None, alias="to"), y_mode: str | None = None) -> Response:
    if format not in ("jdx", "csv"):
        raise HTTPException(422, "format must be jdx or csv.")
    return await asyncio.to_thread(_export, doc_id, obj_id, format, original, _num(lo, "from"), _num(hi, "to"), y_mode)


@router.post("/api/spectra/parse")
async def parse_spectrum(body: dict = Body(...)) -> dict:
    data = _decode(body)
    name = body.get("name") if isinstance(body.get("name"), str) else None
    n = body.get("n")
    n = max(16, min(4000, int(n))) if isinstance(n, int) and not isinstance(n, bool) else PREVIEW_N
    return await asyncio.to_thread(_parse, data, name, n)
