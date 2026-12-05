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


def _session(doc_id: str):
    from app.services.store import STORE
    try:
        s = STORE.get(doc_id)
    except KeyError:
        raise WatchError(f"The drawing {doc_id} is not open.", 404) from None
    if s.path is None:
        raise WatchError("This drawing has no file on disk.", 409)
    return s


async def reload(doc_id: str) -> dict:
    from app.services import package
    from app.services import ops as opsmod
    from app.services.hub import HUB
    from app.services.store import STORE
    s = _session(doc_id)
    path = s.path
    try:
        doc, media = await asyncio.to_thread(package.read, path)
    except package.PackageError as exc:
        raise WatchError(str(exc), 422) from None
    with s.lock:
        ops: list[dict] = []
        for key in sorted((set(s.doc) | set(doc)) - set(opsmod.PROTECTED_ROOTS)):
            if key not in doc:
                ops.append({"op": "set", "path": [key]})
            elif key not in s.doc or not opsmod.same_value(s.doc[key], doc[key]):
                ops.append({"op": "set", "path": [key], "value": doc[key]})
        for mid, raw in media.items():
            s.media.setdefault(mid, raw)
    if ops:
        await STORE.apply(doc_id, {"label": "Reload from Disk", "ops": ops}, "user")
    with s.lock:
        if isinstance(doc.get("modified"), str):
            s.doc["modified"] = doc["modified"]
        s.saved_rev = s.rev
        s.dirty = False
        rev = s.rev
    _STATE[doc_id] = {"path": str(path), "stamp": stamp(path), "pending": False}
    await HUB.broadcast_all({"t": "saved", "doc": doc_id, "rev": rev, "path": str(path), "modified": s.doc.get("modified"), "dirty": False})
    await HUB.broadcast_all({"t": "file-resolved", "doc": doc_id, "choice": "reload"})
    return {"doc": doc_id, "choice": "reload", "rev": rev, "changed": len(ops)}


async def keep(doc_id: str) -> dict:
    from app.services.hub import HUB
    s = _session(doc_id)
    with s.lock:
        s.dirty = True
        rev = s.rev
    state = _STATE.get(doc_id)
    if state is not None:
        state["pending"] = False
    await HUB.broadcast_all({"t": "saved", "doc": doc_id, "rev": rev, "path": str(s.path), "modified": s.doc.get("modified"), "dirty": True})
    await HUB.broadcast_all({"t": "file-resolved", "doc": doc_id, "choice": "keep"})
    return {"doc": doc_id, "choice": "keep", "rev": rev}


def pending() -> list[dict]:
    return [{"doc": d, "path": st["path"], "missing": st["stamp"] is None} for d, st in _STATE.items() if st.get("pending")]
