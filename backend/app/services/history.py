import asyncio
import copy
import json
import logging
import os
import re
import threading
import time
from pathlib import Path

from app.core import config, files
from app.services import file_watch, model, package

AUTOSAVE_DIR = "Autosave"
VERSIONS_DIR = "Versions"
VERSION_LIMIT = 20
VERSION_OWNER = "file.json"
SLOT_STEM = 56
VERSION_NAME = re.compile(r"^\d{8}T\d{9}Z(-\d{1,4})?$")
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


def _own_slot(s) -> str:
    if s.slot is None:
        name, n = _safe_id(s.id), 1
        while autosave_path(name).exists():
            n += 1
            name = f"{s.id[:SLOT_STEM]}-{n}"
        s.slot = name
    return s.slot


def write_autosave(s) -> bool:
    with _WRITE:
        with s.lock:
            if s.closed or s.rev == s.autosaved_rev:
                return False
            rev = s.rev
            doc = copy.deepcopy(s.doc)
            media = dict(s.media)
            path = str(s.path) if s.path else None
            disk = s.disk
            slot = _own_slot(s)
        files.write_atomic(autosave_path(slot), package.pack(doc, media))
        info = {"id": doc["id"], "title": doc.get("title") or "Untitled", "path": path, "disk": disk, "rev": rev, "at": model.now_iso(), "saved": time.time()}
        files.write_atomic(autosave_info_path(slot), json.dumps(info).encode("utf-8"))
        with s.lock:
            s.autosaved_rev = max(s.autosaved_rev, rev)
            s.autosaved_at = time.monotonic()
    return True


def clear_autosave(doc_id: str) -> None:
    files.remove_quietly(autosave_path(doc_id))
    files.remove_quietly(autosave_info_path(doc_id))


def mark_saved(s, rev: int) -> None:
    with _WRITE:
        with s.lock:
            if s.autosaved_rev > rev:
                return
            s.autosaved_rev = rev
            s.autosaved_at = time.monotonic()
            slot, s.slot = s.slot, None
        if slot is not None:
            clear_autosave(slot)


def forget(s) -> None:
    with _WRITE:
        with s.lock:
            s.closed = True
            slot, s.slot = s.slot, None
        if slot is not None:
            clear_autosave(slot)


async def autosave_due() -> int:
    from app.services.store import STORE

    enabled, seconds = autosave_settings()
    if not enabled:
        return 0
    now = time.monotonic()
    written = 0
    for s in list(STORE.sessions.values()):
        if s.dirty and s.rev != s.autosaved_rev and (s.slot is None or now - s.autosaved_at >= seconds):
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


async def autosave_all() -> None:
    from app.services.store import STORE

    for s in list(STORE.sessions.values()):
        if s.dirty:
            await autosave_now(s)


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


def _autosave_info(doc_id: str) -> dict:
    try:
        found = json.loads(autosave_info_path(doc_id).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return found if isinstance(found, dict) else {}


def list_recovery(held: set[str] | None = None) -> list[dict]:
    out = []
    for p in autosave_dir().glob(f"*{package.EXT}"):
        slot = p.stem
        if not model.ID_PATTERN.fullmatch(slot) or slot in (held or set()):
            continue
        try:
            st = p.stat()
        except OSError:
            continue
        info = _autosave_info(slot)
        original = info.get("path") if isinstance(info.get("path"), str) else None
        out.append({
            "id": slot,
            "title": info.get("title") if isinstance(info.get("title"), str) else (_title_of(p) or "Untitled"),
            "path": original,
            "autosave": str(p),
            "at": info.get("at") if isinstance(info.get("at"), str) else None,
            "modified": st.st_mtime,
            "bytes": st.st_size,
        })
    return sorted(out, key=lambda x: -x["modified"])


def newer_copy(path: Path, read: Path, held: set[str]) -> dict | None:
    try:
        written = read.stat().st_mtime
    except OSError:
        return None
    return next((r for r in list_recovery(held) if r["path"] and r["modified"] > written and same_file(r["path"], path)), None)


def load_recovery(doc_id: str) -> tuple[dict, dict[str, bytes], str | None, str | None]:
    path = autosave_path(doc_id)
    if not path.is_file():
        raise FileNotFoundError(f"no autosave for {doc_id}")
    doc, media = package.read(path)
    info = _autosave_info(doc_id)
    original = info.get("path") if isinstance(info.get("path"), str) and info["path"] else None
    disk = info.get("disk") if isinstance(info.get("disk"), str) else None
    now = file_watch.stamp(Path(original)) if original else None
    if disk is None and now is not None and now[0] <= path.stat().st_mtime_ns:
        disk = file_watch.disk_modified(Path(original))
    return doc, media, original, disk


def is_autosave(path: Path) -> str | None:
    try:
        if path.resolve().parent == autosave_dir().resolve() and path.suffix.lower() == package.EXT and model.ID_PATTERN.fullmatch(path.stem):
            return path.stem
    except OSError:
        return None
    return None


def versions_dir(doc_id: str, create: bool = True) -> Path:
    d = config.data_dir() / VERSIONS_DIR / _safe_id(doc_id)
    if create:
        d.mkdir(parents=True, exist_ok=True)
    return d


def same_file(a: str | Path, b: str | Path) -> bool:
    if os.path.normcase(str(a)) == os.path.normcase(str(b)):
        return True
    try:
        return os.path.samefile(a, b)
    except OSError:
        return False


def _version_owner(folder: Path) -> str | None:
    try:
        found = json.loads((folder / VERSION_OWNER).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    path = found.get("path") if isinstance(found, dict) else None
    return path if isinstance(path, str) and path else None


def versions_slot(doc_id: str, path: Path | None) -> str:
    name, n, free = _safe_id(doc_id), 1, None
    while versions_dir(name, create=False).is_dir():
        owner = _version_owner(versions_dir(name, create=False))
        if path is None or (owner is not None and same_file(owner, path)):
            return name
        if free is None and (owner is None or not os.path.exists(owner)):
            free = name
        n += 1
        name = f"{doc_id[:SLOT_STEM]}-{n}"
    return free or name


def _version_files(doc_id: str) -> list[Path]:
    folder = versions_dir(doc_id, create=False)
    if not folder.is_dir():
        return []
    return sorted((p for p in folder.glob(f"*{package.EXT}") if VERSION_NAME.fullmatch(p.stem)), key=lambda p: p.stem)


def record_version(doc_id: str, data: bytes, path: Path | None = None) -> str:
    slot = versions_slot(doc_id, path)
    folder = versions_dir(slot)
    if path is not None and _version_owner(folder) != str(path):
        files.write_atomic(folder / VERSION_OWNER, json.dumps({"path": str(path)}).encode("utf-8"))
    stamp = time.strftime("%Y%m%dT%H%M%S", time.gmtime()) + f"{int(time.time() * 1000) % 1000:03d}Z"
    name, n = stamp, 1
    while (folder / f"{name}{package.EXT}").exists():
        n += 1
        name = f"{stamp}-{n}"
    files.write_atomic(folder / f"{name}{package.EXT}", data)
    for old in _version_files(slot)[:-VERSION_LIMIT]:
        files.remove_quietly(old)
    return name


def _version_at(stem: str) -> str:
    s = stem.split("-", 1)[0]
    return f"{s[0:4]}-{s[4:6]}-{s[6:8]}T{s[9:11]}:{s[11:13]}:{s[13:15]}.{s[15:18]}Z"


def _title_of(path: Path) -> str | None:
    try:
        doc, _ = package.read(path)
    except package.PackageError:
        return None
    return doc.get("title") if isinstance(doc.get("title"), str) else None


def list_versions(doc_id: str, path: Path | None = None) -> list[dict]:
    out = []
    for p in reversed(_version_files(versions_slot(doc_id, path))):
        try:
            size = p.stat().st_size
        except OSError:
            continue
        out.append({"version": p.stem, "at": _version_at(p.stem), "bytes": size, "title": _title_of(p)})
    return out


def load_version(doc_id: str, version: str, path: Path | None = None) -> tuple[dict, dict[str, bytes]]:
    if not isinstance(version, str) or not VERSION_NAME.fullmatch(version):
        raise ValueError(f"bad version {version!r}")
    kept = versions_dir(versions_slot(doc_id, path), create=False) / f"{version}{package.EXT}"
    if not kept.is_file():
        raise FileNotFoundError(f"version {version} of {doc_id} is not kept")
    return package.read(kept)


def after_change(s, origin: str) -> None:
    start()
    if origin == "agent":
        try:
            asyncio.get_running_loop().create_task(autosave_now(s))
        except RuntimeError:
            pass
