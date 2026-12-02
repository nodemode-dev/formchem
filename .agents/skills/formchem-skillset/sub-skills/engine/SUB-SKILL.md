---
name: engine
description: "FormChem's FastAPI engine core: config and FORMCHEM_ environment, LocalGuard and the window key, settings and the keychain seal, the /api/live WebSocket hub with its HANDLERS and LEAVERS extension points, the bridge that calls window tools, the Home library routes and the engine entry point. Use when adding a route or router, a setting key, a live message type or a window tool, when a request is refused with 403, or when the engine will not start."
---

# Engine

## Purpose

Keep the engine small, local and guarded: it answers only this computer, only the window may change settings, and every window-only ability reaches agents as a window tool.

## File map

| Path | Role |
| --- | --- |
| `backend/app/main.py` | App, lifespan (`_write_discovery` to `engine.json`, `_clear_discovery`), middleware order (WindowKeyGuard, CORS, LocalGuard outermost), router includes, `FORMCHEM_DIST` serving with the ui-settings seed |
| `backend/app/core/config.py` | `APP_NAME`, `VERSION`, ports (5220, 5221, 8220, 8221), `env()` (FORMCHEM_ prefix), `data_dir()` (`~/formchem` or `FORMCHEM_DATA_DIR`), `read_settings`, `write_settings` |
| `backend/app/core/local_guard.py` | Refuses non-loopback Host, cross-site Origin and `Sec-Fetch-Site: cross-site` |
| `backend/app/core/window_key.py` | `x-formchem-window-key`; every non-read request except `OPEN` (`/mcp`, `/api/window/key`) needs it; one-time stream tickets |
| `backend/app/core/seal.py` | HMAC seal of `agentsAllowed` and `agentsBlocked` with a key in the OS keychain (service FormChem) |
| `backend/app/routers/system.py` | window key and ticket, health, version, notices, capabilities, settings; `SETTINGS_KEYS` |
| `backend/app/routers/live.py` | `/api/live`: hello, ping, away, toolResult; `HANDLERS[type]` and `LEAVERS` for other modules |
| `backend/app/services/hub.py` | `HUB`: clients, agents seen, `broadcast`, `broadcast_all` |
| `backend/app/services/bridge.py` | `windows()`, `window_connected()`, `window_call(name, args, doc, timeout)`; `READ_ONLY` names may be retried on another window |
| `backend/app/routers/library.py`, `services/library.py` | The Home library (recent and pinned items) |
| `backend/formchem_engine.py` | Frozen and desktop entry point; `--selfcheck`; `MODULES` checked at start |

## Adding a router

1. `backend/app/routers/[name].py` with `router = APIRouter()`; full paths, or relative paths and `prefix="/api"` at include time.
2. In `main.py`, extend the alphabetical import line and add `app.include_router(...)` after the existing ones. Startup and shutdown work goes into `lifespan` around `yield`.
3. Live messages: register `live.HANDLERS["type"] = handler` from the new module instead of editing `handle()`.
4. A new setting key goes into `SETTINGS_KEYS` or the POST drops it.
5. A module the frozen engine must contain goes into `MODULES` in `formchem_engine.py`.

## Invariants

- Only a request from the window origin may change `agentsAllowed` or `agentsBlocked`.
- Agent credentials are never accepted on window routes; window routes need the window key.
- The engine never imports frontend code.

## Gate

- [ ] `backend/venv/bin/python -m compileall -q backend/app` is clean.
- [ ] A scratch engine boots and `/api/health` answers 200.
- [ ] A cross-site Origin gets 403 on the new route; a POST without the window key gets 403 (unless the route is in `OPEN`).
