import json
import mimetypes
import os
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles

from app.core import config
from app.core.local_guard import LocalGuard
from app.core.window_key import WindowKeyGuard
from app.routers import live, system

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
    _write_discovery()
    yield
    _clear_discovery()


app = FastAPI(title=config.APP_NAME, version=config.VERSION, lifespan=lifespan)
app.add_middleware(WindowKeyGuard)
app.add_middleware(CORSMiddleware, allow_origins=config.cors_origins(), allow_methods=["*"], allow_headers=["*"])
app.add_middleware(LocalGuard, origins=config.cors_origins())
app.include_router(system.router, prefix="/api")
app.include_router(live.router)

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
