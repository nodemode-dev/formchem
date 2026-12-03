import asyncio
import base64
import binascii
import copy
import dataclasses
import math

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from app.core import window_key
from app.services.spectra import READER, display, jcamp, measure, source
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
            "baseline": "auto" if sp is not got.spectrum else "none", "method": READER}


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


@router.post("/api/spectra/parse")
async def parse_spectrum(body: dict = Body(...)) -> dict:
    data = _decode(body)
    name = body.get("name") if isinstance(body.get("name"), str) else None
    n = body.get("n")
    n = max(16, min(4000, int(n))) if isinstance(n, int) and not isinstance(n, bool) else PREVIEW_N
    return await asyncio.to_thread(_parse, data, name, n)
