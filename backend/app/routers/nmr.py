import asyncio
import copy

from fastapi import APIRouter, Body, Depends, HTTPException, Request

from app.core import window_key
from app.routers.analysis import source as fragment_source
from app.routers.chem import _num
from app.services import ops as opsmod
from app.services.chem import DEFAULT_BOND_LENGTH, io
from app.services.nmr import DESCRIPTION, METHOD, REGISTRY, VERSION, document, predict, simulate
from app.services.nmr import source as predicted_source
from app.services.store import STORE

router = APIRouter()
NUCLEUS_CHOICES = ("1H", "13C", "both")
predicted_source.register()


def _guard(request: Request) -> None:
    window_key.require(request)


GUARD = [Depends(_guard)]


def _client(body: dict) -> str | None:
    found = body.get("client")
    return found if isinstance(found, str) and found else None


def _origin(body: dict) -> str:
    return body.get("origin") if body.get("origin") in ("user", "system") else "user"


def _number(body: dict, key: str, lo: float, hi: float) -> float | None:
    value = body.get(key)
    if value is None:
        return None
    if not _num(value) or not lo <= value <= hi:
        raise HTTPException(422, f"{key} must be a number from {lo:g} to {hi:g}")
    return float(value)


def _nucleus(body: dict, allow_both: bool = True) -> str:
    value = body.get("nucleus", "1H")
    choices = NUCLEUS_CHOICES if allow_both else NUCLEUS_CHOICES[:2]
    if value not in choices:
        raise HTTPException(422, f"nucleus must be {', '.join(choices)}")
    return value


def _structure(body: dict) -> tuple[dict, dict | None]:
    smiles = body.get("smiles")
    if isinstance(smiles, str) and smiles.strip():
        try:
            parsed = io.read_text(smiles.strip(), "smiles", DEFAULT_BOND_LENGTH, (0.0, 0.0))
        except ValueError as exc:
            raise HTTPException(422, f"smiles: {exc}") from None
        frags = [f for f in parsed.fragments if f.get("atoms")]
        if not frags:
            raise HTTPException(422, "smiles holds no structure")
        return frags[0], None
    src = fragment_source(body, single=True)
    return src.one, src.expansions


def _with_spectrum(result: dict, body: dict) -> dict:
    if body.get("spectrum") is not True:
        return result
    lw = _number(body, "linewidth", 0.05, 100.0)
    n = body.get("n")
    if n is not None and (not isinstance(n, int) or isinstance(n, bool) or not 16 <= n <= simulate.MAX_POINTS):
        raise HTTPException(422, f"n must be a whole number from 16 to {simulate.MAX_POINTS}")
    sp = simulate.spectrum(result, lw, _number(body, "from", -1000, 1000), _number(body, "to", -1000, 1000), n)
    fid = result.get("fragment") or "f"
    return {**result, "spectrum": {k: sp[k] for k in ("x", "y", "range", "full", "linewidth_hz")}, "multiplets": simulate.multiplets(result, fid, lw)}


def _run(frag: dict, expansions: dict | None, body: dict) -> dict:
    nucleus = _nucleus(body)
    frequency = _number(body, "frequency", 10, 1500)
    only = body.get("predictor") if isinstance(body.get("predictor"), str) else None
    try:
        if nucleus == "both":
            both = predict.predict_both(frag, frequency, expansions)
            return {"method": METHOD, "version": VERSION, "1H": _with_spectrum(both["1H"], body), "13C": _with_spectrum(both["13C"], body)}
        return _with_spectrum(predict.predict(frag, nucleus, frequency, expansions, only), body)
    except predict.PredictError as exc:
        raise HTTPException(422, str(exc)) from None


@router.get("/api/nmr/predictors")
def predictors() -> dict:
    return {"method": METHOD, "version": VERSION, "description": DESCRIPTION, "predictors": REGISTRY.listing(),
            "frequency": predict.DEFAULT_FREQUENCY, "nuclei": ["1H", "13C"]}


@router.post("/api/nmr/predict")
async def predict_route(body: dict = Body(default={})) -> dict:
    frag, expansions = _structure(body)
    return await asyncio.to_thread(_run, frag, expansions, body)


def _snapshot(doc_id: str) -> tuple[object, dict]:
    try:
        s = STORE.get(doc_id)
    except KeyError:
        raise HTTPException(404, f"No open drawing has the id {doc_id}.") from None
    with s.lock:
        return s, copy.deepcopy(s.doc)


async def _commit(doc_id: str, label: str, ops: list[dict], body: dict, rev: int) -> dict:
    if not ops:
        return {"changed": False, "tx": None, "rev": rev}
    try:
        result = await STORE.apply(doc_id, {"label": label, "ops": ops}, _origin(body), client=_client(body))
    except opsmod.OpError as exc:
        raise HTTPException(409, {"message": str(exc), "errors": exc.errors}) from None
    except KeyError:
        raise HTTPException(404, f"The drawing {doc_id} was closed.") from None
    return {"changed": True, "tx": result["tx"], "rev": result["rev"]}


def _failed(exc: document.DocumentError) -> HTTPException:
    return HTTPException(exc.status, str(exc))


def _summary(result: dict) -> dict:
    keep = ("nucleus", "frequency", "method", "version", "signals", "atoms", "journal", "warnings")
    return {k: result[k] for k in keep}


@router.post("/api/documents/{doc_id}/nmr/predict-spectrum", dependencies=GUARD)
async def predict_spectrum(doc_id: str, body: dict = Body(default={})) -> dict:
    s, doc = _snapshot(doc_id)
    fid = body.get("object")
    if not isinstance(fid, str) or not fid:
        raise HTTPException(422, "object must be the id of a structure in the drawing")
    nucleus = _nucleus(body, allow_both=False)
    frequency = _number(body, "frequency", 10, 1500)
    place = {k: _number(body, k, -1e6, 1e6) for k in ("x", "y")}
    size = {k: _number(body, k, 20, 5000) for k in ("w", "h")}
    name = body.get("name") if isinstance(body.get("name"), str) and body.get("name") else None
    try:
        ops, obj, result = await asyncio.to_thread(document.spectrum_ops, doc, fid, nucleus, frequency, place["x"], place["y"],
                                                   size["w"], size["h"], name)
    except document.DocumentError as exc:
        raise _failed(exc) from None
    out = await _commit(doc_id, f"Predict {nucleus} NMR Spectrum", ops, body, s.rev)
    return {**out, "id": obj["id"], "object": obj, "prediction": _summary(result),
            "data": f"/api/documents/{doc_id}/spectra/{obj['id']}/data"}


@router.post("/api/documents/{doc_id}/nmr/refresh", dependencies=GUARD)
async def refresh_spectrum(doc_id: str, body: dict = Body(default={})) -> dict:
    s, doc = _snapshot(doc_id)
    oid = body.get("object")
    if not isinstance(oid, str) or not oid:
        raise HTTPException(422, "object must be the id of a predicted spectrum")
    try:
        ops, fresh, result = await asyncio.to_thread(document.refresh_ops, doc, oid)
    except document.DocumentError as exc:
        raise _failed(exc) from None
    out = await _commit(doc_id, "Refresh Predicted Spectrum", ops, body, s.rev)
    return {**out, "id": oid, **fresh, "prediction": _summary(result)}
