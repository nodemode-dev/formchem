import asyncio
import copy
import math

from fastapi import APIRouter, Body, Depends, HTTPException, Request

from app.core import window_key
from app.services import ops as opsmod
from app.services.chem import DEFAULT_BOND_LENGTH, ENGINE, mapping, reactions, rxnio, scheme
from app.services.store import STORE

router = APIRouter()
MAX_TEXT = 20 * 1024 * 1024


def _guard(request: Request) -> None:
    window_key.require(request)


GUARD = [Depends(_guard)]


def _snapshot(doc_id: str) -> tuple[object, dict]:
    try:
        s = STORE.get(doc_id)
    except KeyError:
        raise HTTPException(404, f"No open drawing has the id {doc_id}.")
    with s.lock:
        return s, copy.deepcopy(s.doc)


def _failed(exc: reactions.ReactionError) -> HTTPException:
    return HTTPException(exc.status, str(exc))


def _client(body: dict) -> str | None:
    found = body.get("client")
    return found if isinstance(found, str) and found else None


def _origin(body: dict) -> str:
    return body.get("origin") if body.get("origin") in ("user", "system") else "user"


def _page_ids(value: object) -> list[str] | None:
    if value is None:
        return None
    if isinstance(value, str) and value:
        return [value]
    raise HTTPException(422, "page must be a page id")


async def _commit(doc_id: str, label: str, ops: list[dict], body: dict, rev: int) -> dict:
    if not ops:
        return {"changed": False, "tx": None, "rev": rev}
    try:
        result = await STORE.apply(doc_id, {"label": label, "ops": ops}, _origin(body), client=_client(body))
    except opsmod.OpError as exc:
        raise HTTPException(409, {"message": str(exc), "errors": exc.errors})
    except KeyError:
        raise HTTPException(404, f"The drawing {doc_id} was closed.")
    return {"changed": True, "tx": result["tx"], "rev": result["rev"]}


def _listing(doc: dict) -> list[dict]:
    return [{"page": p.get("id"), "reactions": p.get("reactions") or []} for p in doc.get("pages") or [] if isinstance(p, dict)]


@router.get("/api/documents/{doc_id}/reactions")
def list_reactions(doc_id: str) -> dict:
    s, doc = _snapshot(doc_id)
    return {"rev": s.rev, "pages": _listing(doc)}


@router.get("/api/documents/{doc_id}/reactions/preview")
def preview_reactions(doc_id: str, page: str | None = None) -> dict:
    s, doc = _snapshot(doc_id)
    try:
        found = reactions.preview(doc, _page_ids(page))
    except reactions.ReactionError as exc:
        raise _failed(exc)
    return {"rev": s.rev, "pages": [{**{k: v for k, v in p.items() if k != "list"}, "reactions": p["list"]} for p in found]}


@router.post("/api/documents/{doc_id}/reactions/perceive", dependencies=GUARD)
async def perceive_reactions(doc_id: str, body: dict = Body(default={})) -> dict:
    s, doc = _snapshot(doc_id)
    try:
        ops, summaries = await asyncio.to_thread(reactions.perceive_ops, doc, _page_ids(body.get("page")))
    except reactions.ReactionError as exc:
        raise _failed(exc)
    out = await _commit(doc_id, "Perceive reactions", ops, body, s.rev)
    _, after = _snapshot(doc_id)
    return {**out, "summary": summaries, "pages": _listing(after)}


def _step(doc: dict, reaction_id: str, step_id: str) -> tuple[dict, dict, dict]:
    try:
        return reactions.find_step(doc, reaction_id, step_id)
    except reactions.ReactionError as exc:
        raise _failed(exc)


STEP = "/api/documents/{doc_id}/reactions/{reaction_id}/steps/{step_id}"


@router.post(STEP + "/map", dependencies=GUARD)
async def map_step(doc_id: str, reaction_id: str, step_id: str, body: dict = Body(default={})) -> dict:
    s, doc = _snapshot(doc_id)
    _, _, step = _step(doc, reaction_id, step_id)
    mode = body.get("mode", "discard")
    if mode not in ("discard", "keep", "alter"):
        raise HTTPException(422, "mode must be discard, keep or alter")
    try:
        ops, info = await asyncio.to_thread(mapping.map_ops, doc, step, mode, body.get("centres", True) is not False)
    except reactions.ReactionError as exc:
        raise _failed(exc)
    return {**await _commit(doc_id, "Map atoms", ops, body, s.rev), "mapping": info}


@router.delete(STEP + "/map", dependencies=GUARD)
async def clear_map(doc_id: str, reaction_id: str, step_id: str, centres: bool = True, client: str | None = None) -> dict:
    s, doc = _snapshot(doc_id)
    _, _, step = _step(doc, reaction_id, step_id)
    ops, info = mapping.clear_ops(doc, step, centres)
    return {**await _commit(doc_id, "Clear mapping", ops, {"client": client}, s.rev), "mapping": info}


@router.get(STEP + "/export")
def export_step(doc_id: str, reaction_id: str, step_id: str, format: str = "rxn") -> dict:
    _, doc = _snapshot(doc_id)
    _, reaction, step = _step(doc, reaction_id, step_id)
    title = reaction.get("name") or step.get("name") or doc.get("title") or ""
    try:
        text, warnings = rxnio.export_step(doc, step, format, str(title))
    except reactions.ReactionError as exc:
        raise _failed(exc)
    return {"format": format, "text": text, "warnings": warnings, "engine": ENGINE}


def _text(body: dict) -> str:
    text = body.get("text")
    if not isinstance(text, str) or not text.strip():
        raise HTTPException(422, "text is required")
    if len(text) > MAX_TEXT:
        raise HTTPException(413, "text is too large")
    return text


def _point(value: object) -> tuple[float, float] | None:
    if isinstance(value, list) and len(value) == 2 and all(isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) for v in value):
        return (float(value[0]), float(value[1]))
    return None


@router.post("/api/chem/reactions/import")
def import_reaction(body: dict = Body(...)) -> dict:
    text = _text(body)
    length = body.get("bond_length", DEFAULT_BOND_LENGTH)
    if isinstance(length, bool) or not isinstance(length, (int, float)) or not 1 <= length <= 500:
        raise HTTPException(422, "bond_length must be a number of points from 1 to 500")
    try:
        return scheme.parse(text, body.get("format"), float(length), _point(body.get("origin")) or (72.0, 72.0))
    except reactions.ReactionError as exc:
        raise _failed(exc)


@router.post("/api/documents/{doc_id}/reactions/import", dependencies=GUARD)
async def insert_reaction(doc_id: str, body: dict = Body(...)) -> dict:
    text = _text(body)
    s, doc = _snapshot(doc_id)
    try:
        page = reactions.page_of(doc, body.get("page") if isinstance(body.get("page"), str) else None)
        ops, found = await asyncio.to_thread(scheme.insert_ops, doc, page, text, body.get("format"), _point(body.get("origin")))
    except reactions.ReactionError as exc:
        raise _failed(exc)
    out = await _commit(doc_id, "Insert reaction", ops, body, s.rev)
    return {**out, "page": page["id"], "format": found["format"], "objects": [o["id"] for o in found["objects"]],
            "reaction": found["reaction"], "warnings": found["warnings"]}
