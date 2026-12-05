import copy
import json
import re
import secrets
import string
import threading
from pathlib import Path

from app.core import config, files
from app.services import model

LIBRARY = "Library"
ITEMS = "items"
INDEX = "library.json"
FORMAT = "formai-structure-library"
OBJECT_FORMAT = "formai-structure"
FORMAT_VERSION = 1
KINDS = ("favourite", "recent", "template", "live")
RECENT_CAP = 50
ID_PATTERN = re.compile(r"s[a-z0-9]{10}")
_ALPHABET = string.ascii_lowercase + string.digits
_LOCK = threading.RLock()


class LibraryError(ValueError):
    def __init__(self, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.status = status


def folder() -> Path:
    return config.data_dir() / LIBRARY


def index_path() -> Path:
    return folder() / INDEX


def item_path(rel: str) -> Path:
    return folder() / rel


def _empty() -> dict:
    return {"format": FORMAT, "format_version": FORMAT_VERSION, "updated": model.now_iso(), "items": []}


def _valid_item(raw: object) -> bool:
    return isinstance(raw, dict) and isinstance(raw.get("id"), str) and bool(ID_PATTERN.fullmatch(raw["id"]))


def read_index() -> dict:
    try:
        found = json.loads(index_path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return _empty()
    if not isinstance(found, dict) or found.get("format") != FORMAT:
        return _empty()
    found["items"] = [it for it in found.get("items") or [] if _valid_item(it)] if isinstance(found.get("items"), list) else []
    return found


def write_file(rel: str, data: bytes) -> None:
    files.write_atomic(item_path(rel), data)


def write_index(index: dict) -> None:
    index["format"] = FORMAT
    index.setdefault("format_version", FORMAT_VERSION)
    index["updated"] = model.now_iso()
    write_file(INDEX, (json.dumps(index, indent=2, ensure_ascii=False) + "\n").encode("utf-8"))


def kinds_of(item: dict) -> list[str]:
    raw = item.get("kinds")
    return [k for k in raw if k in KINDS] if isinstance(raw, list) else []


def clean_kinds(raw: object) -> list[str]:
    if not isinstance(raw, list) or not all(isinstance(k, str) for k in raw):
        raise LibraryError(f"kinds must be a list of {', '.join(KINDS)}.", 422)
    unknown = [k for k in raw if k not in KINDS]
    if unknown:
        raise LibraryError(f"{unknown[0]} is not a library kind; use {', '.join(KINDS)}.", 422)
    return [k for k in KINDS if k in raw]


def present(item: dict) -> bool:
    rel = item.get("svg")
    return isinstance(rel, str) and item_path(rel).is_file()


def listing(kind: str | None = None) -> dict:
    if kind is not None and kind not in KINDS:
        raise LibraryError(f"{kind} is not a library kind; use {', '.join(KINDS)}.", 422)
    with _LOCK:
        index = read_index()
    out = copy.deepcopy(index)
    out["items"] = [it for it in index["items"] if present(it) and (kind is None or kind in kinds_of(it))]
    return out


def find(index: dict, item_id: str) -> dict | None:
    return next((it for it in index["items"] if it.get("id") == item_id), None)


def get_item(item_id: str) -> dict:
    with _LOCK:
        found = find(read_index(), item_id)
    if found is None or not present(found):
        raise LibraryError(f"The structure library has no item {item_id}.", 404)
    return found


def new_id(index: dict) -> str:
    taken = {it["id"] for it in index["items"]}
    while True:
        candidate = "s" + "".join(secrets.choice(_ALPHABET) for _ in range(10))
        if candidate not in taken and not any((folder() / ITEMS).glob(f"{candidate}.*")):
            return candidate


def drop_files(item: dict) -> None:
    for key in ("svg", "png", "mol"):
        rel = item.get(key)
        if isinstance(rel, str) and rel.startswith(f"{ITEMS}/"):
            files.remove_quietly(item_path(rel))


def _used(item: dict) -> str:
    stamp = item.get("used") or item.get("modified") or item.get("created")
    return stamp if isinstance(stamp, str) else ""


def prune(index: dict) -> list[dict]:
    recent = sorted((it for it in index["items"] if "recent" in kinds_of(it)), key=_used, reverse=True)
    for old in recent[RECENT_CAP:]:
        old["kinds"] = [k for k in kinds_of(old) if k != "recent"]
    gone = [it for it in index["items"] if not kinds_of(it)]
    index["items"] = [it for it in index["items"] if kinds_of(it)]
    return gone
