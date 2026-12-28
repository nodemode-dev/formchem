---
name: engine
description: "FormChem's FastAPI engine core: config and FORMCHEM_ environment, LocalGuard and the window key, settings and the keychain seal, the /api/live WebSocket hub with its HANDLERS and LEAVERS extension points, the bridge that calls window tools, the Home library routes, the document store (open documents, transactions, undo and redo, autosave, versions, crash recovery, the .fchem package, importers, the live tx messages) and the engine entry point. Use when adding a route or router, a setting key, a live message type or a window tool, when a request is refused with 403, when a save, undo, autosave or import misbehaves, or when the engine will not start."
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
| `backend/app/routers/live.py` | `/api/live`: hello (`was` drops the window's old link), ping (`n` comes back in `pong`), away, toolResult; one send queue per window with a 5 s limit; `HANDLERS[type]` and `LEAVERS` for other modules |
| `backend/app/services/hub.py` | `HUB`: clients, agents seen, `broadcast`, `broadcast_all` |
| `backend/app/services/bridge.py` | `windows()`, `window_connected()`, `window_call(name, args, doc, timeout)`; `READ_ONLY` names may be retried on another window |
| `backend/app/routers/library.py`, `services/library.py` | The Home library (recent and pinned items); `library.remember` runs on open, import and save |
| `backend/app/services/store.py` | `STORE`: one `Session` per open document (doc, rev, undo and redo stacks of 500, dirty, path, media, derived); `apply(doc_id, tx, origin, agent, client)` validates through `ops.apply_transaction`, coalesces, bumps `rev`, broadcasts, autosaves agent changes at once and schedules the derive loop; `undo`, `redo`, `save`, `save_copy`, `open`, `close`, `restore` |
| `backend/app/services/history.py` | Autosave loop (`autosaveSeconds`, else `autosaveInterval`, default 60 s, clamped 10 to 3600) to `[data dir]/Autosave/[slot].fchem` plus `.json`, where the slot is the doc id, or the id with a number when another file holds that name; recovery list; versions (20 per file) under `[data dir]/Versions/[doc id]/` on every save; `start()` and `stop()` from the lifespan |
| `backend/app/services/package.py` | `.fchem` zip: `mimetype` first and stored, `document.json`, `media/`, optional `thumbs/`; atomic write; `read` refuses a wrong mimetype, a newer `format_version` or an invalid document with one sentence (`PackageError`) |
| `backend/app/services/importers.py` | Structure files into a new unsaved drawing through `chem.io.read_file`, rescaled to the style bond length, laid out from the top-left margin, titled by the file stem |
| `backend/app/routers/documents.py` | `/api/documents`: list, `new`, `open`, `upload` (into `[data dir]/Imports/`), `recovery`, `recovery/{slot}`, `recovery/{slot}/discard`, `GET /{id}` (info, doc, current derived and `applied`, the last 64 transaction ids; an id sent twice is applied once), `/{id}/tx`, `undo`, `redo`, `save` (`path`, `name`, `copy`), `close`, `versions`, `restore`; registers `live.HANDLERS["tx"]` |
| `backend/app/core/files.py` | Safe names and `free_name` for Drawings, Imports and versions |
| `backend/formchem_engine.py` | Frozen and desktop entry point; `--selfcheck`; `MODULES` checked at start |

## Adding a router

1. `backend/app/routers/[name].py` with `router = APIRouter()`; full paths, or relative paths and `prefix="/api"` at include time.
2. In `main.py`, extend the alphabetical import line and add `app.include_router(...)` after the existing ones. Startup and shutdown work goes into `lifespan` around `yield`.
3. Live messages: register `live.HANDLERS["type"] = handler` from the new module instead of editing `handle()`.
4. A new setting key goes into `SETTINGS_KEYS` or the POST drops it.
5. A module the frozen engine must contain goes into `MODULES` in `formchem_engine.py`.

## The document store and the live socket

- The engine owns every open document. A window or agent sends a transaction; the store validates, applies, records undo, and broadcasts. Nothing else writes a document.
- Live messages: a window sends `{t: "tx", doc, tx}`; the sender gets `{t: "txAck", id, doc, rev, tx}` or `{t: "txReject", id, doc, errors}`; every hub client gets `{t: "tx", doc, rev, tx, client, dirty, canUndo, canRedo, merged?, agent?}` (the sender too, before its ack), then `{t: "derived", doc, rev, derived}` when the chemistry is ready, plus `opened`, `saved` and `closed`. Undo and redo arrive as `tx` with origin `history`.
- A window client applies with origin `user`; any other hub client with origin `agent` and its name. `history` is refused from outside.
- An empty transaction is accepted without a revision bump or broadcast. A coalesced edit broadcasts its own delta and names the undo step it joined in `merged`.
- `dirty` turns false only on a save at the same revision. Save without a path saves to `[data dir]/Drawings/[safe title].fchem`. Save and close delete the autosave the session wrote or was recovered from (`Session.slot`), never another one; quitting with unsaved work leaves it for recovery.
- Derived chemistry runs in a thread on a deep copy, repeats until it reaches the latest revision, and is imported lazily from `app.services.chem.derive` (`chemistry-engine`).

## Invariants

- Only a request from the window origin may change `agentsAllowed` or `agentsBlocked`.
- Agent credentials are never accepted on window routes; window routes need the window key.
- The engine never imports frontend code.
- One transaction is one undo step; the store never splits or silently drops one (a merge that compacts to nothing drops its step on purpose).
- `modified` is set on save, outside ops; the derived cache never enters a package.

## Gate

- [ ] `backend/venv/bin/python -m compileall -q backend/app` is clean.
- [ ] A scratch engine boots and `/api/health` answers 200.
- [ ] A cross-site Origin gets 403 on the new route; a POST without the window key gets 403 (unless the route is in `OPEN`).
- [ ] For store changes, a scratch script with `FORMCHEM_DATA_DIR` in `/tmp` creates a document, adds benzene in one transaction, saves, closes, reopens and reads the same SMILES and InChIKey; one undo of the add leaves an empty page.
