import asyncio
import copy
import json
import logging
import threading
import time
from pathlib import Path

from app.core import config, files
from app.services import model, package

AUTOSAVE_DIR = "Autosave"
DEFAULT_SECONDS = 60
MIN_SECONDS = 10
MAX_SECONDS = 3600
TICK_SECONDS = 5
log = logging.getLogger("formchem.history")
_WRITE = threading.Lock()
_TASKS: dict[int, asyncio.Task] = {}


def _safe_id(doc_id: str) -> str:
    if not isinstance(doc_id, str) or not model.ID_PATTERN.fullmatch(doc_id):
        raise ValueError(f"bad document id {doc_id!r}")
    return doc_id


def autosave_dir() -> Path:
    d = config.data_dir() / AUTOSAVE_DIR
    d.mkdir(parents=True, exist_ok=True)
    return d


def autosave_path(doc_id: str) -> Path:
    return autosave_dir() / f"{_safe_id(doc_id)}{package.EXT}"


def autosave_info_path(doc_id: str) -> Path:
    return autosave_dir() / f"{_safe_id(doc_id)}.json"


def autosave_settings() -> tuple[bool, int]:
    found = config.read_settings()
    enabled = found.get("autosave", True) is not False
    raw = found.get("autosaveSeconds", found.get("autosaveInterval", DEFAULT_SECONDS))
    try:
        seconds = int(raw)
    except (TypeError, ValueError):
        seconds = DEFAULT_SECONDS
    return enabled, max(MIN_SECONDS, min(MAX_SECONDS, seconds))


def write_autosave(s) -> bool:
    with _WRITE:
        with s.lock:
            if s.rev == s.autosaved_rev:
                return False
            rev = s.rev
            doc = copy.deepcopy(s.doc)
            media = dict(s.media)
            path = str(s.path) if s.path else None
        files.write_atomic(autosave_path(doc["id"]), package.pack(doc, media))
        info = {"id": doc["id"], "title": doc.get("title") or "Untitled", "path": path, "rev": rev, "at": model.now_iso(), "saved": time.time()}
        files.write_atomic(autosave_info_path(doc["id"]), json.dumps(info).encode("utf-8"))
        with s.lock:
            s.autosaved_rev = max(s.autosaved_rev, rev)
            s.autosaved_at = time.monotonic()
    return True


def clear_autosave(doc_id: str) -> None:
    files.remove_quietly(autosave_path(doc_id))
    files.remove_quietly(autosave_info_path(doc_id))


def mark_saved(s) -> None:
    with s.lock:
        s.autosaved_rev = s.rev
        s.autosaved_at = time.monotonic()
    clear_autosave(s.id)


async def autosave_due() -> int:
    from app.services.store import STORE

    enabled, seconds = autosave_settings()
    if not enabled:
        return 0
    now = time.monotonic()
    written = 0
    for s in list(STORE.sessions.values()):
        if s.dirty and s.rev != s.autosaved_rev and now - s.autosaved_at >= seconds:
            try:
                written += int(await asyncio.to_thread(write_autosave, s))
            except Exception:
                log.exception("autosave failed for %s", s.id)
    return written


async def autosave_now(s) -> bool:
    if not autosave_settings()[0]:
        return False
    try:
        return await asyncio.to_thread(write_autosave, s)
    except Exception:
        log.exception("autosave failed for %s", s.id)
        return False


async def _run() -> None:
    while True:
        await asyncio.sleep(TICK_SECONDS)
        try:
            await autosave_due()
        except Exception:
            log.exception("autosave pass failed")


def start() -> None:
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return
    task = _TASKS.get(id(loop))
    if task is None or task.done():
        _TASKS[id(loop)] = loop.create_task(_run())


async def stop() -> None:
    for key, task in list(_TASKS.items()):
        task.cancel()
        _TASKS.pop(key, None)


def after_change(s, origin: str) -> None:
    start()
    if origin == "agent":
        try:
            asyncio.get_running_loop().create_task(autosave_now(s))
        except RuntimeError:
            pass
