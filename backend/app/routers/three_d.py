import asyncio
import copy
import math
from urllib.parse import quote

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request, Response
from fastapi.responses import JSONResponse

from app.core import window_key
from app.services import ops as opsmod
from app.services.store import STORE
from app.services.three_d import (ENGINE, GRADIENT, MAX_ITERS, SEED, ThreeDError, build, conformers, export, measure, method_of,
                                  minimise, molecule, scan, stale)

router = APIRouter()


def _guard(request: Request) -> None:
    window_key.require(request)


GUARD = [Depends(_guard)]


def _failed(exc: ThreeDError) -> HTTPException:
    return HTTPException(exc.status, str(exc))


def _snapshot(doc_id: str) -> tuple[object, dict]:
    try:
        s = STORE.get(doc_id)
    except KeyError:
        raise HTTPException(404, f"No open drawing has the id {doc_id}.")
    with s.lock:
        return s, copy.deepcopy(s.doc)


def _client(body: dict) -> str | None:
    found = body.get("client")
    return found if isinstance(found, str) and found else None


def _origin(body: dict) -> str:
    return body.get("origin") if body.get("origin") in ("user", "system") else "user"


def _number(body: dict, key: str, default: float, low: float, high: float, integer: bool = False) -> float | int:
    value = body.get(key)
    if value is None:
        value = default
    if isinstance(value, str):
        try:
            value = float(value)
        except ValueError:
            value = None
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or not low <= value <= high:
        raise HTTPException(422, f"{key} must be a number from {low} to {high}")
    if integer:
        if int(value) != value:
            raise HTTPException(422, f"{key} must be a whole number")
        return int(value)
    return float(value)


def _method(body: dict) -> str:
    try:
        return method_of(body.get("method"))
    except ThreeDError as exc:
        raise _failed(exc)


def _fragment(doc: dict, oid: object) -> dict:
    try:
        return molecule.find_fragment(doc, oid)
    except ThreeDError as exc:
        raise _failed(exc)


async def _run(fn, *args):
    try:
        return await asyncio.to_thread(fn, *args)
    except ThreeDError as exc:
        raise _failed(exc)


def _unchanged(doc_id: str, fid: str, before: tuple) -> None:
    try:
        s = STORE.get(doc_id)
    except KeyError:
        raise HTTPException(404, f"The drawing {doc_id} was closed.")
    with s.lock:
        frag = (s.doc.get("objects") or {}).get(fid)
        same = isinstance(frag, dict) and stale.signature(frag) == before
    if not same:
        raise HTTPException(409, "The structure changed while 3D was being computed; run the command again.")


async def commit(doc_id: str, label: str, ops: list[dict], body: dict, rev: int, guard: tuple[str, tuple] | None = None) -> dict:
    if not ops:
        return {"changed": False, "tx": None, "rev": rev}
    if guard is not None:
        _unchanged(doc_id, *guard)
    try:
        result = await STORE.apply(doc_id, {"label": label, "ops": ops}, _origin(body), client=_client(body))
    except opsmod.OpError as exc:
        raise HTTPException(409, {"message": str(exc), "errors": exc.errors})
    except KeyError:
        raise HTTPException(404, f"The drawing {doc_id} was closed.")
    return {"changed": True, "tx": result["tx"], "rev": result["rev"]}


def _replace_ops(fid: str, records: list[dict], active: str | None) -> list[dict]:
    ops = [{"op": "set", "path": ["objects", fid, "conformers"], "value": records}]
    if active:
        ops.append({"op": "set", "path": ["objects", fid, "conformer"], "value": active})
    return ops


def _brief(rec: dict) -> dict:
    return {k: rec.get(k) for k in ("id", "energy", "method", "converged")}


@router.post("/api/documents/{doc_id}/3d/build", dependencies=GUARD)
async def build_3d(doc_id: str, body: dict = Body(...)) -> dict:
    s, doc = _snapshot(doc_id)
    frag = _fragment(doc, body.get("object"))
    method = _method(body)
    seed = _number(body, "seed", SEED, 0, 2 ** 31 - 1, True)
    max_iters = _number(body, "max_iters", MAX_ITERS, 1, 100000, True)
    gradient = _number(body, "gradient", GRADIENT, 1e-6, 10)
    out = await _run(build.build, frag, molecule.expansions_of(doc), body.get("minimise", True) is not False, method, seed, max_iters, gradient)
    rec = out["conformer"]
    done = await commit(doc_id, "Build 3D", _replace_ops(frag["id"], [rec], rec["id"]), body, s.rev, (frag["id"], stale.signature(frag)))
    return {**done, "conformer": _brief(rec), "report": out["report"]}


@router.post("/api/documents/{doc_id}/3d/conformers", dependencies=GUARD)
async def conformers_3d(doc_id: str, body: dict = Body(...)) -> dict:
    s, doc = _snapshot(doc_id)
    frag = _fragment(doc, body.get("object"))
    method = _method(body)
    args = (frag, molecule.expansions_of(doc), _number(body, "n", 50, 1, conformers.MAX_N, True), _number(body, "window", 10.0, 0, 1000),
            _number(body, "keep", 10, 1, conformers.MAX_KEEP, True), _number(body, "rmsd", 0.5, 0, 5), method,
            _number(body, "seed", SEED, 0, 2 ** 31 - 1, True), _number(body, "max_iters", MAX_ITERS, 1, 100000, True))
    out = await _run(conformers.search, *args)
    records = out["conformers"]
    active = records[0]["id"] if records else None
    done = await commit(doc_id, "Conformers", _replace_ops(frag["id"], records, active), body, s.rev, (frag["id"], stale.signature(frag)))
    return {**done, "conformers": out["table"], "active": active, "report": out["report"]}


@router.post("/api/documents/{doc_id}/3d/active", dependencies=GUARD)
async def active_3d(doc_id: str, body: dict = Body(...)) -> dict:
    s, doc = _snapshot(doc_id)
    frag = _fragment(doc, body.get("object"))
    cid = body.get("conformer")
    if not isinstance(cid, str) or not any(isinstance(c, dict) and c.get("id") == cid for c in frag.get("conformers") or []):
        raise HTTPException(404, f"{frag['id']} has no conformer {cid}.")
    if frag.get("conformer") == cid:
        return {"changed": False, "tx": None, "rev": s.rev}
    return await commit(doc_id, "Show conformer", [{"op": "set", "path": ["objects", frag["id"], "conformer"], "value": cid}], body, s.rev)


@router.post("/api/documents/{doc_id}/3d/minimise", dependencies=GUARD)
async def minimise_3d(doc_id: str, body: dict = Body(...)) -> dict:
    s, doc = _snapshot(doc_id)
    frag = _fragment(doc, body.get("object"))
    cid = body.get("conformer") if isinstance(body.get("conformer"), str) else None
    out = await _run(minimise.minimise_conformer, frag, molecule.expansions_of(doc), cid, _method(body),
                     _number(body, "max_iters", MAX_ITERS, 1, 100000, True), _number(body, "gradient", GRADIENT, 1e-6, 10))
    rec = out["conformer"]
    if out["replace"]:
        ops = [{"op": "set", "path": ["objects", frag["id"], "conformers", {"id": rec["id"]}], "value": rec}]
    else:
        ops = _replace_ops(frag["id"], [rec], rec["id"])
    done = await commit(doc_id, "Minimise", ops, body, s.rev, (frag["id"], stale.signature(frag)))
    return {**done, "conformer": _brief(rec), "report": out["report"]}


@router.post("/api/documents/{doc_id}/3d/scan", dependencies=GUARD)
async def scan_3d(doc_id: str, body: dict = Body(...)) -> dict:
    s, doc = _snapshot(doc_id)
    frag = _fragment(doc, body.get("object"))
    atoms = body.get("atoms")
    if not isinstance(atoms, list) or not all(isinstance(a, str) for a in atoms):
        raise HTTPException(422, "atoms must be a list of four atom ids")
    store = body.get("store") is True
    cid = body.get("conformer") if isinstance(body.get("conformer"), str) else None
    out = await _run(scan.run, frag, molecule.expansions_of(doc), atoms, _number(body, "start", -180.0, -360, 360),
                     _number(body, "end", 180.0, -360, 360), _number(body, "step", 10.0, 0.1, 360), _method(body), cid, store,
                     _number(body, "max_iters", scan.SCAN_ITERS, 1, 100000, True))
    records = out.pop("conformers", None)
    active = out.pop("active", None)
    if not store:
        return {**out, "changed": False, "tx": None, "rev": s.rev}
    done = await commit(doc_id, "Dihedral scan", _replace_ops(frag["id"], records or [], active), body, s.rev, (frag["id"], stale.signature(frag)))
    return {**out, **done, "active": active}


def _ids(text: str | None) -> list[str]:
    return [a.strip() for a in (text or "").split(",") if a.strip()]


@router.get("/api/documents/{doc_id}/3d/measure")
def measure_3d(doc_id: str, object: str, atoms: str, conformer: str | None = None) -> dict:
    _, doc = _snapshot(doc_id)
    frag = _fragment(doc, object)
    try:
        return measure.measure(molecule.find_conformer(frag, conformer), _ids(atoms))
    except ThreeDError as exc:
        raise _failed(exc)


@router.get("/api/documents/{doc_id}/3d/charges")
async def charges_3d(doc_id: str, object: str, kind: str = "gasteiger") -> dict:
    _, doc = _snapshot(doc_id)
    frag = _fragment(doc, object)
    return await _run(measure.charges, frag, molecule.expansions_of(doc), kind)


@router.get("/api/documents/{doc_id}/3d/molblock")
async def molblock_3d(doc_id: str, object: str, conformer: str | None = None, format: str = "mol",
                      as_: str = Query("json", alias="as")) -> Response:
    _, doc = _snapshot(doc_id)
    frag = _fragment(doc, object)
    out = await _run(export.write, frag, molecule.expansions_of(doc), format, conformer)
    if as_ == "file":
        headers = {"content-disposition": f"attachment; filename=\"{out['filename']}\"; filename*=UTF-8''{quote(out['filename'])}",
                   "x-content-type-options": "nosniff"}
        return Response(out["text"].encode("utf-8"), media_type=f"{out['mime']}; charset=utf-8", headers=headers)
    return JSONResponse({k: v for k, v in out.items() if k != "mime"} | {"engine": ENGINE})
