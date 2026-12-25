import asyncio
import json

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse

from app.core import window_key
from app.routers.live import local_origin
from app.services import claude_code, keys
from app.services import providers as pv
from app.services.chat import convo as cv
from app.services.chat import engine
from app.services.chat.providers import ProviderError

PING = 15


def _local(request: Request) -> None:
    if not local_origin(request.headers.get("origin")):
        raise HTTPException(403, "Origin not allowed")


router = APIRouter(prefix="/chat", dependencies=[Depends(_local)])


def _convo(cid: str) -> cv.Convo:
    if not cv.valid(cid):
        raise HTTPException(404, "There is no such conversation.")
    return cv.get(cid)


def _head(c: cv.Convo) -> dict:
    return {**c.snapshot(), "provider": engine.active_label(), "mode": engine.settings()["provider"]}


@router.get("/config")
def get_config(request: Request, look: bool = False) -> dict:
    if look:
        window_key.require(request)
        keys.look()
    return engine.public()


@router.put("/providers")
def put_providers(body: dict, request: Request) -> dict:
    window_key.require(request)
    try:
        pv.save(body.get("providers"))
    except pv.ProviderError as err:
        raise HTTPException(400, str(err)) from None
    return engine.public()


@router.put("/key")
def put_key(body: dict, request: Request) -> dict:
    window_key.require(request)
    pid = str(body.get("provider") or "")
    try:
        if str(body.get("key") or "").strip():
            pv.key_set(pid, str(body.get("key")))
        else:
            pv.key_clear(pid)
    except pv.ProviderError as err:
        raise HTTPException(409, str(err)) from None
    return {"keys": pv.key_views(pv.load()), "where": pv.where_kept()}


@router.post("/test")
async def test(body: dict) -> dict:
    name = str(body.get("provider") or "")
    if name == "claudecode":
        found = claude_code.info(fresh=True)
        return {"ok": found["installed"], "message": f"Claude Code {found['version'] or ''} at {found['path']}".strip() if found["installed"] else found["said"], "models": ["sonnet", "opus", "haiku"]}
    if name != "providers":
        return {"ok": True, "message": "The connected agent needs no setup.", "models": []}
    p = pv.find(pv.load(), str(body.get("id") or "") or None)
    if p is None:
        return {"ok": False, "message": "There is no such provider.", "models": []}
    try:
        found = [m["id"] for m in await pv.models(p)]
    except pv.ProviderError as exc:
        return {"ok": False, "message": keys.redact(str(exc)), "models": []}
    return {"ok": True, "message": f"Connected. {len(found)} model{'s' if len(found) != 1 else ''} available." if found else "Connected.", "models": found}


@router.get("/claude/sessions")
def claude_sessions(request: Request) -> dict:
    window_key.require(request)
    return {"sessions": claude_code.sessions(), "folder": str(claude_code.workdir())}


@router.post("/{cid}/adopt")
async def adopt(cid: str, body: dict) -> dict:
    c = _convo(cid)
    try:
        count = engine.adopt(c, str(body.get("session") or "").strip())
    except ProviderError as exc:
        raise HTTPException(409, str(exc)) from None
    except LookupError as exc:
        raise HTTPException(404, str(exc)) from None
    return {"session": c.claude_session, "messages": count}


@router.get("/{cid}")
def snapshot(cid: str) -> dict:
    c = _convo(cid)
    return {**_head(c), "claudeSession": c.claude_session or ""}


@router.get("/{cid}/events")
async def events(cid: str, request: Request) -> StreamingResponse:
    c = _convo(cid)
    q: asyncio.Queue = asyncio.Queue()
    first = json.dumps(_head(c), ensure_ascii=False)
    c.subs.add(q)

    async def stream():
        try:
            yield f"data: {first}\n\n"
            while True:
                try:
                    event = await asyncio.wait_for(q.get(), PING)
                except asyncio.TimeoutError:
                    if await request.is_disconnected():
                        return
                    yield 'data: {"t":"ping"}\n\n'
                    continue
                yield f"data: {event}\n\n"
        finally:
            c.subs.discard(q)

    return StreamingResponse(stream(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@router.post("/{cid}/send")
async def send(cid: str, body: dict) -> dict:
    c = _convo(cid)
    text = str(body.get("text") or "").strip()
    if not text:
        raise HTTPException(400, "Write a message first.")
    try:
        msg = await engine.send(c, text, None if cid == cv.GENERAL else cid)
    except ProviderError as exc:
        raise HTTPException(409, str(exc)) from None
    return {"id": msg["id"]}


@router.post("/{cid}/stop")
async def stop(cid: str) -> dict:
    await engine.stop(_convo(cid))
    return {"ok": True}


@router.delete("/{cid}")
async def clear(cid: str) -> dict:
    c = _convo(cid)
    await engine.stop(c)
    c.clear()
    return {"ok": True}
