from fastapi import APIRouter, Body, Depends, HTTPException, Request

from app.core import window_key
from app.services import store as storemod
from app.services.store import STORE, StoreError

router = APIRouter(prefix="/api/documents")


def _guard(request: Request) -> None:
    window_key.require(request)


GUARD = [Depends(_guard)]


def _session(doc_id: str):
    try:
        return STORE.get(doc_id)
    except KeyError:
        raise HTTPException(404, f"No open drawing has the id {doc_id}.") from None


@router.get("/{doc_id}/undo-history", dependencies=GUARD)
def history(doc_id: str) -> dict:
    s = _session(doc_id)
    with s.lock:
        steps, redo = len(s.undo), len(s.redo)
    return {"doc": doc_id, "steps": steps, "redo": redo, "bytes": storemod.history_bytes(s), "limit_steps": storemod.HISTORY_LIMIT,
            "limit_bytes": storemod.HISTORY_BYTES, "agent_steps": STORE.agent_steps(doc_id)}


@router.post("/{doc_id}/undo-agent", dependencies=GUARD)
async def undo_agent(doc_id: str, body: dict = Body(default={})) -> dict:
    _session(doc_id)
    step = body.get("step")
    if not isinstance(step, str) or not step:
        raise HTTPException(422, "Name the agent step to go back to (step, from the history).")
    client = body.get("client") if isinstance(body.get("client"), str) else None
    try:
        return await STORE.undo_agent_since(doc_id, step, client)
    except StoreError as exc:
        raise HTTPException(409, str(exc)) from None
