import asyncio

from fastapi import APIRouter, Body, Depends, HTTPException, Request

from app.core import window_key
from app.services.database import hitlists, plot, saved, search, store
from app.services.database.store import DatabaseError

router = APIRouter()
BASE = "/api/databases/{db}"


def _guard(request: Request) -> None:
    window_key.require(request)


GUARD = [Depends(_guard)]


async def _call(fn, *args, **kwargs):
    try:
        return await asyncio.to_thread(fn, *args, **kwargs)
    except DatabaseError as exc:
        raise HTTPException(exc.status, str(exc))


def _db(handle: str):
    try:
        return store.get(handle)
    except DatabaseError as exc:
        raise HTTPException(exc.status, str(exc))


def _int(v, what: str, required: bool = False) -> int | None:
    if v is None or v == "":
        if required:
            raise HTTPException(422, f"{what} is required")
        return None
    if isinstance(v, bool) or not str(v).strip().lstrip("-").isdigit():
        raise HTTPException(422, f"{what} must be a whole number")
    return int(v)


def _object(body) -> dict:
    if not isinstance(body, dict):
        raise HTTPException(422, "The body must be a JSON object")
    return body


@router.post(f"{BASE}/search", dependencies=GUARD)
async def run_search(db: str, body: dict = Body(...)) -> dict:
    body = _object(body)
    if not isinstance(body.get("query"), dict):
        raise HTTPException(422, "query is required: a group {op, terms} or a term {kind, ...}")
    name = body.get("name") if isinstance(body.get("name"), str) and body.get("name").strip() else None
    return await _call(search.run, _db(db), body["query"], _int(body.get("within"), "within"), name)


@router.get(f"{BASE}/hitlists", dependencies=GUARD)
async def list_hitlists(db: str) -> list[dict]:
    return await _call(hitlists.all_of, _db(db))


@router.post(f"{BASE}/hitlists/combine", dependencies=GUARD)
async def combine_hitlists(db: str, body: dict = Body(...)) -> dict:
    body = _object(body)
    return await _call(hitlists.combine, _db(db), _int(body.get("a"), "a", True), _int(body.get("b"), "b", True), str(body.get("op") or ""),
                       body.get("name") if isinstance(body.get("name"), str) else None)


@router.post(f"{BASE}/hitlists/from-selection", dependencies=GUARD)
async def hitlist_from_selection(db: str, body: dict = Body(...)) -> dict:
    body = _object(body)
    return await _call(hitlists.from_selection, _db(db), body.get("uids"), body.get("name") if isinstance(body.get("name"), str) else None)


@router.patch(f"{BASE}/hitlists/{{hid}}", dependencies=GUARD)
async def update_hitlist(db: str, hid: int, body: dict = Body(...)) -> dict:
    body = _object(body)
    name = body.get("name")
    if name is not None and not isinstance(name, str):
        raise HTTPException(422, "name must be text")
    keep = body.get("saved")
    if keep is not None and not isinstance(keep, bool):
        raise HTTPException(422, "saved must be true or false")
    return await _call(hitlists.update, _db(db), hid, name, keep)


@router.delete(f"{BASE}/hitlists/{{hid}}", dependencies=GUARD)
async def delete_hitlist(db: str, hid: int) -> dict:
    return await _call(hitlists.delete, _db(db), hid)


@router.get(f"{BASE}/queries", dependencies=GUARD)
async def list_queries(db: str) -> list[dict]:
    return await _call(saved.all_of, _db(db))


@router.post(f"{BASE}/queries", dependencies=GUARD)
async def save_query(db: str, body: dict = Body(...)) -> dict:
    body = _object(body)
    if not isinstance(body.get("query"), dict):
        raise HTTPException(422, "query is required")
    return await _call(saved.create, _db(db), body.get("name"), body.get("folder") or "", body["query"])


@router.patch(f"{BASE}/queries/{{qid}}", dependencies=GUARD)
async def update_query(db: str, qid: int, body: dict = Body(...)) -> dict:
    body = _object(body)
    if body.get("query") is not None and not isinstance(body.get("query"), dict):
        raise HTTPException(422, "query must be a query object")
    return await _call(saved.update, _db(db), qid, body.get("name"), body.get("folder"), body.get("query"))


@router.delete(f"{BASE}/queries/{{qid}}", dependencies=GUARD)
async def delete_query(db: str, qid: int) -> dict:
    return await _call(saved.delete, _db(db), qid)


@router.post(f"{BASE}/queries/{{qid}}/run", dependencies=GUARD)
async def run_query(db: str, qid: int, body: dict | None = Body(None)) -> dict:
    body = _object(body or {})
    return await _call(saved.run, _db(db), qid, _int(body.get("within"), "within"))


@router.get(f"{BASE}/plot", dependencies=GUARD)
async def plot_points(db: str, x: str, y: str | None = None, hitlist: str | None = None) -> dict:
    return await _call(plot.points, _db(db), x, y or None, _int(hitlist, "hitlist"))
