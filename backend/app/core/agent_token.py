import hashlib
import hmac
import os
import secrets
from pathlib import Path

from app.core import config

FILE = "agent-token"
SCHEME = "bearer"
_STATE: dict = {"digest": None, "path": None}


def path() -> Path:
    return config.data_dir() / FILE


def _digest(value: str) -> bytes:
    return hashlib.sha256(value.encode("utf-8")).digest()


def issue(data: Path | None = None) -> Path:
    folder = Path(data) if data is not None else config.data_dir()
    folder.mkdir(parents=True, exist_ok=True)
    token = secrets.token_urlsafe(32)
    target = folder / FILE
    temp = target.with_name(f".{FILE}.{secrets.token_hex(6)}")
    fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(token + "\n")
        os.replace(temp, target)
    except OSError:
        temp.unlink(missing_ok=True)
        raise
    _STATE.update(digest=_digest(token), path=target)
    return target


def ensure() -> Path:
    if _STATE["digest"] is None:
        return issue()
    return _STATE["path"]


def read(data: Path | None = None) -> str:
    target = (Path(data) / FILE) if data is not None else path()
    try:
        return target.read_text(encoding="utf-8").strip()
    except OSError:
        return ""


def withdraw() -> None:
    target, digest = _STATE["path"], _STATE["digest"]
    _STATE.update(digest=None, path=None)
    if target is None or digest is None:
        return
    try:
        held = Path(target).read_text(encoding="utf-8").strip()
        if hmac.compare_digest(_digest(held), digest):
            Path(target).unlink()
    except OSError:
        pass


def given(header: str | None) -> str:
    if not isinstance(header, str):
        return ""
    scheme, _, rest = header.strip().partition(" ")
    return rest.strip() if scheme.lower() == SCHEME else header.strip()


def valid(value: str | None) -> bool:
    digest = _STATE["digest"]
    token = given(value)
    return digest is not None and bool(token) and hmac.compare_digest(_digest(token), digest)
