import re
import secrets
import shutil
import time
from pathlib import Path

from app.core import config, files

FOLDER = "Outbox"
LIMIT = config.MAX_UPLOAD_BYTES
NAME_BYTES = 200
KEEP_SECONDS = 24 * 3600
BATCH = re.compile(r"[a-z0-9]{8,32}")


def root() -> Path:
    return config.data_dir() / FOLDER


def clear() -> None:
    shutil.rmtree(root(), ignore_errors=True)


def _sweep() -> None:
    old = time.time() - KEEP_SECONDS
    for entry in root().iterdir() if root().is_dir() else ():
        try:
            if entry.stat().st_mtime < old:
                shutil.rmtree(entry, ignore_errors=True)
        except OSError:
            pass


def holds(path: Path) -> bool:
    return config.is_android() and path.resolve().is_relative_to(root().resolve())


def _cut(raw: str, fallback: str, room: int = NAME_BYTES) -> str:
    return files.safe_name(raw, fallback).encode("utf-8")[:room].decode("utf-8", "ignore").rstrip(" .") or fallback


def _file_name(raw: str) -> str:
    given = Path(raw)
    suffix = re.sub(r"[^A-Za-z0-9.]", "", given.suffix)[:16]
    return _cut(given.stem, "Untitled", NAME_BYTES - len(suffix)) + suffix


def place(name: str, batch: str | None = None, folder: str | None = None) -> Path:
    if batch is not None and not BATCH.fullmatch(batch):
        raise ValueError("The batch is not a valid name.")
    _sweep()
    home = root() / (batch or secrets.token_hex(8))
    if folder:
        home = home / _cut(folder, "Files")
    home.mkdir(parents=True, exist_ok=True)
    return files.free_name(home, _file_name(name))
