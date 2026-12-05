import os
import time
from pathlib import Path
from typing import BinaryIO

from app.core import files
from app.services.database import schema, store
from app.services.database.store import DatabaseError

FOLDER = ".uploads"
LIMIT = 1024 * 1024 * 1024
KEEP_SECONDS = 24 * 3600
CHUNK = 1024 * 1024


def uploads_dir() -> Path:
    target = store.databases_dir() / FOLDER
    target.mkdir(parents=True, exist_ok=True)
    return target


def sweep() -> int:
    now, gone = time.time(), 0
    for p in uploads_dir().iterdir():
        try:
            if p.is_file() and now - p.stat().st_mtime > KEEP_SECONDS:
                p.unlink()
                gone += 1
        except OSError:
            pass
    return gone


def adopt(path: str) -> Path:
    if not isinstance(path, str) or not path.strip():
        raise DatabaseError("Give the path of the uploaded database.", 422)
    source = Path(path.strip()).resolve()
    if source.parent != uploads_dir().resolve() or not source.is_file():
        raise DatabaseError("Only a database uploaded by this window can be kept.", 422)
    if source.suffix.lower() != schema.EXTENSION:
        raise DatabaseError(f"{source.name} is not a FormChem database ({schema.EXTENSION}).", 422)
    target = files.free_name(store.databases_dir(), source.name)
    os.replace(source, target)
    return target


def save(name: str, source: BinaryIO) -> Path:
    sweep()
    safe = files.safe_name(Path(name or "").name, "upload")
    target = files.free_name(uploads_dir(), safe)
    tmp = target.with_name(f".{target.name}.{os.getpid()}.part")
    size = 0
    try:
        with open(tmp, "wb") as out:
            while chunk := source.read(CHUNK):
                size += len(chunk)
                if size > LIMIT:
                    raise DatabaseError(f"{safe} is larger than {LIMIT // (1024 * 1024)} MB.", 413)
                out.write(chunk)
        os.replace(tmp, target)
    finally:
        tmp.unlink(missing_ok=True)
    return target
