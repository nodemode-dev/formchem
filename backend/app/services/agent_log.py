import asyncio
import contextvars
import json
import logging
import os
import re
import threading
import time
from collections import deque
from pathlib import Path

from app.core import config, ids
from app.services import mcp_contract
from app.services.hub import HUB
from app.services.store import AFTER_CHANGE, STORE

CAP = 400
FOLDER = "Agent log"
FILE_LIMIT = 1_000_000
ROTATIONS = 3
SESSIONS_KEPT = 20
SUMMARY_LIMIT = 240
VALUE_LIMIT = 48
NOTE_LIMIT = 200
OBJECT_LIMIT = 60
SETTLE_SECONDS = 1.5
WINDOW_TOOLS = ("run_command", "extension_command")
SECRET = re.compile(r"token|secret|passw|api[_-]?key|authori[sz]ation|cookie|credential", re.I)
log = logging.getLogger("formchem.agent_log")

_calls: deque = deque(maxlen=CAP)
_running: dict[str, dict] = {}
_settling: dict[str, dict] = {}
_owners: dict[tuple[str, str], str] = {}
_undoable: dict[str, str | None] = {}
_current: contextvars.ContextVar = contextvars.ContextVar("formchem_agent_call", default=None)
_write = threading.Lock()
_file: dict[str, Path | None] = {"path": None}


def _clip(text: str, n: int) -> str:
    text = " ".join(str(text).split())
    return text if len(text) <= n else text[: n - 1] + "…"


def _value(key: str, v, top: bool) -> str:
    if SECRET.search(str(key)) or mcp_contract.secret_name(key) or "key" in mcp_contract.words_of(key):
        return "(hidden)"
    if isinstance(v, str):
        if "\n" in v.strip():
            return f"({v.strip().count(chr(10)) + 1} lines)"
        flat = " ".join(v.split())
        return json.dumps(flat if len(flat) <= VALUE_LIMIT else flat[: VALUE_LIMIT - 1] + "…", ensure_ascii=False) + ("" if len(flat) <= VALUE_LIMIT else f" ({len(flat)} chars)")
    if v is None or isinstance(v, (bool, int, float)):
        return json.dumps(v)
    if isinstance(v, (list, tuple)):
        if len(v) <= 4 and all(isinstance(x, (str, int, float, bool)) and len(str(x)) <= 24 for x in v):
            return "[" + ", ".join(_value(key, x, False) for x in v) + "]"
        return f"[{len(v)} items]"
    if isinstance(v, dict):
        if not top:
            return f"{{{len(v)} keys}}"
        return "{" + ", ".join(f"{k}={_value(str(k), x, False)}" for k, x in v.items()) + "}"
    return type(v).__name__


def summary(args: dict) -> str:
    if not isinstance(args, dict) or not args:
        return ""
    return _clip(" ".join(f"{k}={_value(str(k), v, True)}" for k, v in args.items()), SUMMARY_LIMIT)


def _first_line(result: dict) -> str:
    for block in result.get("content") or []:
        if isinstance(block, dict) and block.get("type") == "text" and block.get("text"):
            return _clip(str(block["text"]).strip().splitlines()[0], NOTE_LIMIT)
    return ""


def _public(entry: dict) -> dict:
    return {k: v for k, v in entry.items() if not k.startswith("_")}


async def _send(entry: dict) -> None:
    await HUB.broadcast_all({"t": "agentCall", "call": _public(entry)})


def _folder() -> Path:
    path = config.data_dir() / FOLDER
    path.mkdir(parents=True, exist_ok=True)
    return path


def _session_file() -> Path:
    if _file["path"] is None:
        folder = _folder()
        _file["path"] = folder / f"{time.strftime('%Y%m%d-%H%M%S')}-{os.getpid()}.jsonl"
        stems = sorted({p.name.split(".", 1)[0] for p in folder.glob("*.jsonl")})
        for old in stems[: max(0, len(stems) - SESSIONS_KEPT + 1)]:
            for p in folder.glob(f"{old}*.jsonl"):
                try:
                    p.unlink()
                except OSError:
                    pass
    return _file["path"]


def _rotate(path: Path) -> None:
    stem = path.name[: -len(".jsonl")]
    for n in range(ROTATIONS - 1, 0, -1):
        older = path.with_name(f"{stem}.{n}.jsonl")
        if older.exists():
            older.replace(path.with_name(f"{stem}.{n + 1}.jsonl"))
    path.replace(path.with_name(f"{stem}.1.jsonl"))


def _persist(entry: dict) -> None:
    line = json.dumps(_public(entry), ensure_ascii=False) + "\n"
    try:
        with _write:
            path = _session_file()
            if path.exists() and path.stat().st_size + len(line) > FILE_LIMIT:
                _rotate(path)
            with open(path, "a", encoding="utf-8") as f:
                f.write(line)
    except OSError as exc:
        log.warning("could not write the agent call log: %s", exc)


def log_path() -> str | None:
    return str(_file["path"]) if _file["path"] is not None else None


async def begin(agent: str, inapp: bool, tool: str, args: dict, writes: bool) -> dict:
    doc = args.get("doc") if isinstance(args, dict) and isinstance(args.get("doc"), str) else None
    entry = {"id": ids.short("k", 10), "agent": agent or "agent", "inapp": bool(inapp), "tool": tool, "args": summary(args), "started": int(time.time() * 1000), "ms": None,
             "status": "running", "writes": bool(writes), "doc": doc, "tx": None, "txs": 0, "rev": None, "objects": [], "note": "", "undone": False, "_t0": time.monotonic()}
    _calls.append(entry)
    _running[entry["id"]] = entry
    entry["_token"] = _current.set(entry)
    await _send(entry)
    return entry


async def end(entry: dict, result: dict, refused: bool = False) -> None:
    token = entry.pop("_token", None)
    if token is not None:
        try:
            _current.reset(token)
        except ValueError:
            pass
    entry["ms"] = int((time.monotonic() - entry.pop("_t0", time.monotonic())) * 1000)
    entry["status"] = "refused" if refused else "error" if result.get("isError") else "ok"
    entry["note"] = _first_line(result)
    _running.pop(entry["id"], None)
    await _send(entry)
    if entry["status"] == "ok" and entry["writes"] and entry["tool"] in WINDOW_TOOLS and not entry["txs"]:
        _settling[entry["id"]] = entry
        asyncio.get_running_loop().call_later(SETTLE_SECONDS, _settled, entry["id"])
    else:
        await asyncio.to_thread(_persist, entry)


def _settled(cid: str) -> None:
    entry = _settling.pop(cid, None)
    if entry is not None:
        threading.Thread(target=_persist, args=(entry,), daemon=True).start()


def _touched(ops: list) -> list[str]:
    out: list[str] = []
    for op in ops or []:
        if not isinstance(op, dict):
            continue
        path = op.get("path") or []
        found = None
        if len(path) >= 2 and path[0] == "objects" and isinstance(path[1], str):
            found = path[1]
        elif op.get("op") in ("ins", "del") and len(path) >= 3 and path[0] == "pages" and path[-1] == "order" and isinstance(op.get("value"), str):
            found = op["value"]
        if found and found not in out:
            out.append(found)
    return out


def _owner(tx: dict) -> dict | None:
    current = _current.get()
    if isinstance(current, dict) and current.get("status") == "running":
        return current
    if tx.get("origin") == "history":
        return None
    waiting = [e for e in list(_running.values()) + list(_settling.values()) if e["writes"] and e["tool"] in WINDOW_TOOLS]
    return waiting[-1] if len(waiting) == 1 else None


def _stacks(doc_id: str) -> tuple[str | None, set[str], set[str]]:
    s = STORE.sessions.get(doc_id)
    if s is None:
        return None, set(), set()
    with s.lock:
        return (s.undo[-1].get("id") if s.undo else None), {e.get("id") for e in s.redo}, {e.get("id") for e in s.undo}


async def after_change(doc_id: str, result: dict) -> None:
    tx = result.get("tx") or {}
    entry = _owner(tx)
    if entry is not None:
        key = result.get("merged") or tx.get("id")
        entry["doc"] = doc_id
        entry["tx"] = key
        entry["txs"] += 1
        entry["rev"] = result.get("rev")
        entry["undone"] = False
        entry["objects"] = (entry["objects"] + [o for o in _touched(tx.get("ops")) if o not in entry["objects"]])[:OBJECT_LIMIT]
        if key:
            if len(_owners) > CAP * 4:
                _owners.pop(next(iter(_owners)))
            _owners[(doc_id, key)] = entry["id"]
        await _send(entry)
        if entry["id"] in _settling:
            _settled(entry["id"])
    top, redo, done = _stacks(doc_id)
    if tx.get("origin") == "history":
        for e in list(_calls):
            now = e["tx"] in redo or (e["undone"] and e["tx"] not in done)
            if e["doc"] == doc_id and e["tx"] and e["undone"] != now:
                e["undone"] = now
                await _send(e)
    owner = _owners.get((doc_id, top)) if top else None
    if _undoable.get(doc_id) != owner:
        _undoable[doc_id] = owner
        await HUB.broadcast_all({"t": "agentUndoable", "doc": doc_id, "call": owner})


def find(cid: str) -> dict | None:
    return next((e for e in _calls if e["id"] == cid), None)


def undoable(doc_id: str) -> str | None:
    top, _, _ = _stacks(doc_id)
    return _owners.get((doc_id, top)) if top else None


def listing(limit: int = CAP, agent: str = "") -> dict:
    rows = [_public(e) for e in reversed(_calls) if not agent or e["agent"] == agent][: max(1, min(CAP, limit))]
    docs = {e["doc"] for e in _calls if e["doc"]}
    return {"calls": rows, "undoable": {d: undoable(d) for d in docs if undoable(d)}, "agents": sorted({e["agent"] for e in _calls}), "cap": CAP, "file": log_path()}


async def clear() -> int:
    gone = [e for e in _calls if e["status"] != "running"]
    keep = [e for e in _calls if e["status"] == "running"]
    _calls.clear()
    _calls.extend(keep)
    await HUB.broadcast_all({"t": "agentCallsCleared", "kept": [e["id"] for e in keep]})
    return len(gone)


AFTER_CHANGE.append(after_change)
