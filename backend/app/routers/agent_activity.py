from fastapi import APIRouter, Body, Depends, HTTPException, Request

from app.core import agent_token, window_key
from app.services import agent_log, consent
from app.services.hub import HUB
from app.services.store import STORE

router = APIRouter(prefix="/api/agents")


def _guard(request: Request) -> None:
    window_key.require(request)


GUARD = [Depends(_guard)]


def _stopped() -> list[str]:
    return sorted(consent.STOPPED)


@router.get("/calls")
def calls(limit: int = agent_log.CAP, agent: str = "") -> dict:
    return {**agent_log.listing(limit, agent), "stopped": _stopped()}


@router.post("/calls/clear", dependencies=GUARD)
async def clear() -> dict:
    return {"cleared": await agent_log.clear()}


@router.post("/calls/{cid}/undo", dependencies=GUARD)
async def undo(cid: str) -> dict:
    entry = agent_log.find(cid)
    if entry is None or not entry.get("doc"):
        raise HTTPException(404, "That agent call changed no drawing, or the log no longer holds it.")
    doc_id = entry["doc"]
    if doc_id not in STORE.sessions:
        raise HTTPException(404, "The drawing that call changed is closed.")
    if agent_log.undoable(doc_id) != cid:
        raise HTTPException(409, "Something changed the drawing after this call, so it is no longer the latest step. Use Edit, Undo to step back to it.")
    result = await STORE.undo(doc_id)
    if result is None:
        raise HTTPException(409, "There is nothing to undo in that drawing.")
    return {"undone": cid, "doc": doc_id, "rev": result["rev"]}


async def _announce(agent: str, state: str) -> None:
    await HUB.broadcast_all({"t": "agentAccess", "agent": agent, "state": state, "stopped": _stopped()})


@router.post("/stop", dependencies=GUARD)
async def stop(body: dict = Body(...)) -> dict:
    agent = str(body.get("agent") or "").strip()
    if not agent:
        raise HTTPException(400, "Name the agent to stop.")
    consent.stop(agent)
    await _announce(agent, "stopped")
    return {"stopped": _stopped()}


@router.post("/allow", dependencies=GUARD)
async def allow(body: dict = Body(...)) -> dict:
    agent = str(body.get("agent") or "").strip()
    if not agent:
        raise HTTPException(400, "Name the agent to allow again.")
    consent.resume(agent)
    await _announce(agent, "allowed")
    return {"stopped": _stopped()}


@router.get("/token", dependencies=GUARD)
def token() -> dict:
    value = agent_token.value()
    return {"token": value, "header": "Authorization", "value": f"Bearer {value}", "file": str(agent_token.path())}
