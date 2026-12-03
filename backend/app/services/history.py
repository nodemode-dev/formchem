import asyncio
import copy
import json
import logging
import re
import threading
import time
from pathlib import Path

from app.core import config, files
from app.services import model, package

AUTOSAVE_DIR = "Autosave"
VERSIONS_DIR = "Versions"
VERSION_LIMIT = 20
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


def _autosave_info(doc_id: str) -> dict:
    try:
        found = json.loads(autosave_info_path(doc_id).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return found if isinstance(found, dict) else {}


def list_recovery(open_ids: set[str] | None = None) -> list[dict]:
    out = []
    for p in autosave_dir().glob(f"*{package.EXT}"):
        doc_id = p.stem
        if not model.ID_PATTERN.fullmatch(doc_id) or doc_id in (open_ids or set()):
            continue
        try:
            st = p.stat()
        except OSError:
            continue
        info = _autosave_info(doc_id)
        original = info.get("path") if isinstance(info.get("path"), str) else None
        out.append({
            "id": doc_id,
            "title": info.get("title") if isinstance(info.get("title"), str) else (_title_of(p) or "Untitled"),
            "path": original,
            "autosave": str(p),
            "at": info.get("at") if isinstance(info.get("at"), str) else None,
            "modified": st.st_mtime,
            "bytes": st.st_size,
        })
    return sorted(out, key=lambda x: -x["modified"])


def load_recovery(doc_id: str) -> tuple[dict, dict[str, bytes], str | None]:
    path = autosave_path(doc_id)
    if not path.is_file():
        raise FileNotFoundError(f"no autosave for {doc_id}")
    doc, media = package.read(path)
    original = _autosave_info(doc_id).get("path")
    return doc, media, original if isinstance(original, str) and original else None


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


def _version_files(doc_id: str) -> list[Path]:
    folder = versions_dir(doc_id, create=False)
    if not folder.is_dir():
        return []
    return sorted((p for p in folder.glob(f"*{package.EXT}") if VERSION_NAME.fullmatch(p.stem)), key=lambda p: p.stem)


def record_version(doc_id: str, data: bytes) -> str:
    folder = versions_dir(doc_id)
    stamp = time.strftime("%Y%m%dT%H%M%S", time.gmtime()) + f"{int(time.time() * 1000) % 1000:03d}Z"
    name, n = stamp, 1
    while (folder / f"{name}{package.EXT}").exists():
        n += 1
        name = f"{stamp}-{n}"
    files.write_atomic(folder / f"{name}{package.EXT}", data)
    for old in _version_files(doc_id)[:-VERSION_LIMIT]:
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


def list_versions(doc_id: str) -> list[dict]:
    out = []
    for p in reversed(_version_files(doc_id)):
        try:
            size = p.stat().st_size
        except OSError:
            continue
        out.append({"version": p.stem, "at": _version_at(p.stem), "bytes": size, "title": _title_of(p)})
    return out


def load_version(doc_id: str, version: str) -> tuple[dict, dict[str, bytes]]:
    if not isinstance(version, str) or not VERSION_NAME.fullmatch(version):
        raise ValueError(f"bad version {version!r}")
    path = versions_dir(doc_id, create=False) / f"{version}{package.EXT}"
    if not path.is_file():
        raise FileNotFoundError(f"version {version} of {doc_id} is not kept")
    return package.read(path)


def after_change(s, origin: str) -> None:
    start()
    if origin == "agent":
        try:
            asyncio.get_running_loop().create_task(autosave_now(s))
        except RuntimeError:
            pass
