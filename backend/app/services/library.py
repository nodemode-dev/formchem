import hashlib
import json
import os
import threading
import time
from pathlib import Path

from app.core import config

LISTS = ("recent", "templates", "databases", "trash")
RECENT_CAP = 50
_LOCK = threading.RLock()


def library_path() -> Path:
    return config.data_dir() / "library.json"


def item_id(path: str) -> str:
    return hashlib.sha1(path.encode("utf-8")).hexdigest()[:12]


def _read() -> dict:
    try:
        found = json.loads(library_path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return found if isinstance(found, dict) else {}


def _write(data: dict) -> None:
    target = library_path()
    tmp = target.with_name(f".{target.name}.{os.getpid()}.{threading.get_ident()}.tmp")
    try:
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(data, fh, indent=2)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp, target)
    finally:
        tmp.unlink(missing_ok=True)


def _number(value: object) -> float | None:
    return float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) else None


def _recent_item(raw: object) -> dict | None:
    if isinstance(raw, str):
        raw = {"path": raw}
    if not isinstance(raw, dict):
        return None
    path = raw.get("path")
    if not isinstance(path, str) or not path.strip():
        return None
    p = Path(path).expanduser()
    name = raw.get("name") if isinstance(raw.get("name"), str) and raw.get("name") else p.name
    item = {
        "id": item_id(str(p)),
        "path": str(p),
        "name": name,
        "modified": _number(raw.get("modified")),
        "size": _number(raw.get("size")),
        "opened": _number(raw.get("opened")),
        "exists": False,
    }
    try:
        st = p.stat()
    except OSError:
        return item
    item.update(exists=p.is_file(), modified=st.st_mtime, size=st.st_size)
    return item


def _plain_item(raw: object, kind: str) -> dict | None:
    if not isinstance(raw, dict):
        return None
    ident = raw.get("id") or raw.get("path") or raw.get("name")
    if not isinstance(ident, str) or not ident:
        return None
    item = {k: v for k, v in raw.items() if isinstance(k, str)}
    item["id"] = str(raw.get("id") or item_id(f"{kind}:{ident}"))
    item["name"] = str(raw.get("name") or Path(str(raw.get("path") or ident)).name)
    return item


def _lists(data: dict) -> dict:
    out: dict = {}
    seen: set[str] = set()
    recent = []
    for raw in data.get("recent") if isinstance(data.get("recent"), list) else []:
        item = _recent_item(raw)
        if item and item["id"] not in seen:
            seen.add(item["id"])
            recent.append(item)
    out["recent"] = recent
    for kind in LISTS[1:]:
        found = data.get(kind) if isinstance(data.get(kind), list) else []
        out[kind] = [x for x in (_plain_item(raw, kind) for raw in found) if x]
    return out


def summary() -> dict:
    with _LOCK:
        lists = _lists(_read())
    return {**lists, "counts": {k: len(lists[k]) for k in LISTS}}


def recent() -> list[dict]:
    with _LOCK:
        return _lists(_read())["recent"]


def remember(path: str | Path, name: str | None = None) -> dict:
    p = Path(path).expanduser().resolve()
    entry = {"path": str(p), "name": name or p.name, "opened": time.time()}
    with _LOCK:
        data = _read()
        stored = data.get("recent") if isinstance(data.get("recent"), list) else []
        key = item_id(str(p))
        rest = [raw for raw in stored if (it := _recent_item(raw)) and it["id"] != key]
        data["recent"] = [entry, *rest][:RECENT_CAP]
        data["updated"] = time.time()
        _write(data)
    return _recent_item(entry) or entry


def forget(ids: list[str] | None = None, paths: list[str] | None = None, everything: bool = False) -> dict:
    drop_ids = {str(x) for x in ids or []}
    drop_ids |= {item_id(str(Path(p).expanduser())) for p in paths or [] if isinstance(p, str) and p}
    with _LOCK:
        data = _read()
        stored = data.get("recent") if isinstance(data.get("recent"), list) else []
        kept = [] if everything else [raw for raw in stored if (it := _recent_item(raw)) and it["id"] not in drop_ids]
        if len(kept) != len(stored):
            data["recent"] = kept
            data["updated"] = time.time()
            _write(data)
    return summary()
