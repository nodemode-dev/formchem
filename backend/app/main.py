import asyncio
import json
import mimetypes
import os
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles

from app.core import agent_token, config
from app.core.local_guard import LocalGuard
from app.core import window_key
from app.core.window_key import WindowKeyGuard
from app.routers import analysis, chat, chem, commands, documents, extensions, library, live, mcp, nmr, reactions, spectra, system, templates, terminal, three_d
from app.services import claude_code, consent, history, keys
from app.services import terminal as terminals
from app.services.chat import engine as chat_engine
from app.routers import files as file_writes
from app.routers import pictures
from app.routers import agent_activity
from app.routers import names
from app.routers import outbox as outbox_routes
from app.routers import databases as database_routes
from app.routers import db_search
from app.routers import notebook as notebook_routes
from app.services.database import store as database_store
from app.routers import structures
from app.routers import describe as describe_routes
from app.routers import helm as helm_routes
from app.routers import xtb as xtb_routes
from app.routers import demos as demo_routes
from app.routers import undo_history
from app.routers import window_store as window_store_routes
from app.services import file_watch, outbox

mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("text/css", ".css")


def _write_discovery() -> None:
    info = {"port": config.port(), "pid": os.getpid(), "version": config.VERSION, "desktop": config.is_desktop(), "started": time.time()}
    try:
        config.discovery_path().write_text(json.dumps(info), encoding="utf-8")
    except OSError:
        pass


def _clear_discovery() -> None:
    try:
        info = json.loads(config.discovery_path().read_text(encoding="utf-8"))
        if info.get("pid") == os.getpid():
            config.discovery_path().unlink()
    except (OSError, ValueError):
        pass


@asynccontextmanager
async def lifespan(this: FastAPI):
    if not keys.started() and not config.is_android():
        try:
            keys.start()
        except keys.SecretsError as err:
            print(f"[formchem] keys: {err}", flush=True)
    _write_discovery()
    agent_token.issue(config.data_dir())
    window_key.restore(config.data_dir())
    window_key.announce(config.env("WINDOW_URL") or f"http://127.0.0.1:{config.port()}")
    claude_code.sweep()
    if config.is_android():
        outbox.clear()
    terminals.bind(asyncio.get_running_loop())
    database_store.bind(asyncio.get_running_loop())
    history.start()
    file_watch.ensure_started()
    yield
    await history.autosave_all()
    file_watch.stop()
    await chat_engine.stop_all()
    terminals.close_all()
    database_store.close_all()
    claude_code.revoke_all()
    await history.stop()
    agent_token.withdraw()
    _clear_discovery()


app = FastAPI(title=config.APP_NAME, version=config.VERSION, lifespan=lifespan)
app.add_middleware(WindowKeyGuard, tab_token=claude_code.tab_token)
app.add_middleware(CORSMiddleware, allow_origins=config.cors_origins(), allow_methods=["*"], allow_headers=["*"])
app.add_middleware(LocalGuard, origins=config.cors_origins())
app.include_router(system.router, prefix="/api")
app.include_router(chat.router, prefix="/api")
app.include_router(library.router)
app.include_router(undo_history.router)
app.include_router(documents.router)
app.include_router(chem.router)
app.include_router(reactions.router)
app.include_router(analysis.router)
app.include_router(spectra.router)
app.include_router(nmr.router)
app.include_router(templates.router)
app.include_router(commands.router)
app.include_router(extensions.router)
app.include_router(terminal.router)
app.include_router(live.router)
app.include_router(mcp.router)
app.include_router(agent_activity.router)
app.include_router(file_writes.router)
app.include_router(outbox_routes.router)
app.include_router(pictures.router)
app.include_router(names.router)
app.include_router(three_d.router)
app.include_router(database_routes.router)
app.include_router(db_search.router)
app.include_router(notebook_routes.router)
app.include_router(structures.router)
app.include_router(describe_routes.router)
app.include_router(helm_routes.router)
app.include_router(xtb_routes.router)
app.include_router(demo_routes.router)
app.include_router(window_store_routes.router)

_dist = config.dist_dir()
if _dist is not None:
    @app.get("/", include_in_schema=False)
    @app.get("/index.html", include_in_schema=False)
    def _index(request: Request) -> HTMLResponse:
        html = (_dist / "index.html").read_text(encoding="utf-8")
        ui = config.read_settings().get("ui")
        if request.client and request.client.host in ("127.0.0.1", "::1") and isinstance(ui, dict) and ui:
            seed = json.dumps({k: v for k, v in ui.items() if isinstance(v, str)}).replace("</", "<\\/")
            html = html.replace("<head>", f"<head><script>try{{var u={seed};for(var k in u)if(localStorage.getItem(k)===null)localStorage.setItem(k,u[k]);}}catch(e){{}}</script>", 1)
        return HTMLResponse(html, headers={"cache-control": "no-store"})

    app.mount("/", StaticFiles(directory=str(_dist), html=True), name="frontend")
