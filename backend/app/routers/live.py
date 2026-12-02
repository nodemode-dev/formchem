import asyncio
import json
import urllib.parse
from collections.abc import Awaitable, Callable

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.core import config, ids, window_key
from app.services.hub import HUB, Client

router = APIRouter()
TOOL_RESULTS: dict[str, asyncio.Future] = {}
WINDOW_GONE: dict = {"windowGone": True}
HANDLERS: dict[str, Callable[[Client, dict], Awaitable[None]]] = {}
LEAVERS: list[Callable[[Client], Awaitable[None]]] = []


def local_origin(origin: str | None) -> bool:
    if not origin:
        return True
    host = urllib.parse.urlparse(origin).hostname or ""
    return host in ("localhost", "127.0.0.1", "::1", "tauri.localhost") or origin.startswith("tauri://")


@router.websocket("/api/live")
async def live(ws: WebSocket) -> None:
    if not local_origin(ws.headers.get("origin")) or not window_key.spend(ws.query_params.get("ticket", "")):
        await ws.close(code=4403)
        return
    await ws.accept()
    lock = asyncio.Lock()

    async def send(message: dict) -> None:
        async with lock:
            await ws.send_text(json.dumps(message, separators=(",", ":")))

    client = Client(ids.short("c", 8), send, "window")
    HUB.clients[client.id] = client
    await send({"t": "hello", "client": client.id, "version": config.VERSION, "agents": HUB.agent_names()})
    try:
        while True:
            raw = await ws.receive_text()
            try:
                msg = json.loads(raw)
            except ValueError:
                continue
            if isinstance(msg, dict):
                await handle(client, msg)
    except WebSocketDisconnect:
        pass
    finally:
        HUB.clients.pop(client.id, None)
        for rid in list(client.pending):
            fut = TOOL_RESULTS.get(rid)
            if fut and not fut.done():
                fut.set_result(WINDOW_GONE)
        for leaver in LEAVERS:
            try:
                await leaver(client)
            except Exception:
                pass


async def handle(client: Client, msg: dict) -> None:
    t = msg.get("t")
    if t == "away":
        client.active = None
        client.away = True
        return
    if t == "hello":
        client.kind = msg.get("kind") or client.kind
        client.name = msg.get("name") or client.name
        client.agents = bool(msg.get("agents"))
        client.away = False
        return
    if t == "ping":
        await client.send({"t": "pong"})
        return
    if t == "toolResult":
        fut = TOOL_RESULTS.get(str(msg.get("id")))
        if fut and not fut.done():
            fut.set_result(msg.get("result") or {})
        return
    extra = HANDLERS.get(str(t))
    if extra is not None:
        await extra(client, msg)
