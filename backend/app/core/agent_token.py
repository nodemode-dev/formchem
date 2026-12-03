import hmac
import os
import secrets
from pathlib import Path

from app.core import config

FILE = "agent-token"
SCHEME = "bearer"
_cache: dict[str, object] = {}


def path() -> Path:
    return config.data_dir() / FILE


def _read(p: Path) -> str:
    try:
        return p.read_text(encoding="utf-8").strip()
    except OSError:
        return ""


def _create(p: Path) -> str:
    fresh = secrets.token_urlsafe(32)
    try:
        fd = os.open(p, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        return _read(p) or fresh
    except OSError:
        return fresh
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(fresh + "\n")
    return fresh


def value() -> str:
    p = path()
    try:
        stamp = p.stat().st_mtime_ns
    except OSError:
        stamp = None
    if stamp is not None and _cache.get("stamp") == stamp and _cache.get("value"):
        return str(_cache["value"])
    found = _read(p) if stamp is not None else ""
    if not found:
        found = _create(p)
        try:
            stamp = p.stat().st_mtime_ns
        except OSError:
            stamp = None
    _cache.update(stamp=stamp, value=found)
    return found


def given(header: str | None) -> str:
    if not isinstance(header, str):
        return ""
    scheme, _, rest = header.strip().partition(" ")
    return rest.strip() if scheme.lower() == SCHEME else ""


def valid(header: str | None) -> bool:
    token = given(header)
    return bool(token) and hmac.compare_digest(token.encode("utf-8"), value().encode("utf-8"))
