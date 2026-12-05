import asyncio
import json
import logging
import os
import zipfile
from pathlib import Path

POLL_SECONDS = 1.0
log = logging.getLogger("formchem.file_watch")
_STATE: dict[str, dict] = {}
_TASK: dict = {"task": None}


class WatchError(ValueError):
    def __init__(self, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.status = status


def stamp(path: Path) -> tuple[int, int] | None:
    try:
        st = os.stat(path)
    except OSError:
        return None
    return st.st_mtime_ns, st.st_size


def disk_modified(path: Path) -> str | None:
    try:
        with zipfile.ZipFile(path) as z:
            doc = json.loads(z.read("document.json"))
    except (OSError, KeyError, ValueError, zipfile.BadZipFile):
        return None
    found = doc.get("modified") if isinstance(doc, dict) else None
    return found if isinstance(found, str) else None


def ensure_started() -> None:
    task = _TASK["task"]
    if task is not None and not task.done():
        return
    _TASK["task"] = asyncio.get_running_loop().create_task(_loop())


def stop() -> None:
    task = _TASK["task"]
    if task is not None:
        task.cancel()
    _TASK["task"] = None


async def _loop() -> None:
    while True:
        try:
            await check()
        except asyncio.CancelledError:
            raise
        except Exception:
            log.exception("the file watch failed a round")
        await asyncio.sleep(POLL_SECONDS)


async def check() -> list[str]:
    from app.services.hub import HUB
    from app.services.store import STORE
    changed: list[str] = []
    seen: set[str] = set()
    for s in list(STORE.sessions.values()):
        if s.path is None:
            continue
        seen.add(s.id)
        path = str(s.path)
        now = stamp(s.path)
        state = _STATE.get(s.id)
        if state is None or state["path"] != path:
            _STATE[s.id] = {"path": path, "stamp": now, "pending": False}
            continue
        if now == state["stamp"]:
            continue
        state["stamp"] = now
        if now is not None:
            on_disk = await asyncio.to_thread(disk_modified, s.path)
            with s.lock:
                mine = s.doc.get("modified")
            if on_disk is not None and on_disk == mine:
                continue
        state["pending"] = True
        changed.append(s.id)
        await HUB.broadcast_all({"t": "file-changed", "doc": s.id, "path": path, "missing": now is None})
    for gone in set(_STATE) - seen:
        _STATE.pop(gone, None)
    return changed


def pending() -> list[dict]:
    return [{"doc": d, "path": st["path"], "missing": st["stamp"] is None} for d, st in _STATE.items() if st.get("pending")]
