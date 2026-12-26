import asyncio
import json
import logging
import urllib.parse
from collections.abc import Awaitable, Callable

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.core import config, ids, window_key
from app.services.hub import HUB, Client

router = APIRouter()
log = logging.getLogger("formchem.live")
MAX_WAITING = 4096
SEND_SECONDS = 5.0
CLOSE_SECONDS = 1.0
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
    waiting: asyncio.Queue = asyncio.Queue(MAX_WAITING)
    lost = asyncio.Event()
    handling = asyncio.Lock()

    async def send(message: dict) -> None:
        if lost.is_set():
            raise ConnectionError("the window's link is gone")
        try:
            waiting.put_nowait(json.dumps(message, separators=(",", ":")))
        except asyncio.QueueFull:
            lost.set()
            raise ConnectionError("the window stopped reading") from None

    async def write() -> None:
        while True:
            text = await waiting.get()
            await asyncio.wait_for(ws.send_text(text), SEND_SECONDS)

    async def read() -> None:
        while True:
            raw = await ws.receive_text()
            try:
                msg = json.loads(raw)
            except ValueError:
                continue
            if isinstance(msg, dict):
                async with handling:
                    await handle(client, msg)

    client = Client(ids.short("c", 8), send, "window")
    client.drop = lost.set
    HUB.clients[client.id] = client
    await send({"t": "hello", "client": client.id, "version": config.VERSION, "agents": HUB.agent_names()})
    parts = [asyncio.ensure_future(work) for work in (read(), write(), lost.wait())]
    try:
        await asyncio.wait(parts, return_when=asyncio.FIRST_COMPLETED)
    finally:
        lost.set()
        HUB.clients.pop(client.id, None)
        async with handling:
            for part in parts:
                part.cancel()
        ends = await asyncio.gather(*parts, return_exceptions=True)
        if not any(isinstance(end, WebSocketDisconnect) for end in ends):
            for end in ends:
                if isinstance(end, Exception) and not isinstance(end, OSError):
                    log.error("a window's link ended on an error", exc_info=end)
        for rid in list(client.pending):
            fut = TOOL_RESULTS.get(rid)
            if fut and not fut.done():
                fut.set_result(WINDOW_GONE)
        for leaver in LEAVERS:
            try:
                await leaver(client)
            except Exception:
                pass
    try:
        await asyncio.wait_for(ws.close(), CLOSE_SECONDS)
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
        before = HUB.clients.get(str(msg.get("was") or ""))
        if before is not None and before is not client:
            before.drop()
        return
    if t == "ping":
        await client.send({"t": "pong", "n": msg.get("n")})
        return
    if t == "toolResult":
        fut = TOOL_RESULTS.get(str(msg.get("id")))
        if fut and not fut.done():
            fut.set_result(msg.get("result") or {})
        return
    extra = HANDLERS.get(str(t))
    if extra is not None:
        await extra(client, msg)
