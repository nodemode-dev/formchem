import asyncio
import copy

from fastapi import APIRouter, Body, Depends, HTTPException, Request

from app.core import window_key
from app.services import ops as opsmod
from app.services.chem import reactions
from app.services.store import STORE

router = APIRouter()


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
