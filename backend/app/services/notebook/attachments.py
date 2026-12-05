import hashlib
import mimetypes
import sqlite3
import time
from pathlib import Path

from app.core import files
from app.services.database import store
from app.services.database.store import Database, DatabaseError
from app.services.notebook import content, entries

STORED_LIMIT = 50 * 1024 * 1024
CHUNK = 1024 * 1024


def _mime(name: str, given: str | None) -> str:
    if given and given != "application/octet-stream":
        return given
    return mimetypes.guess_type(name)[0] or "application/octet-stream"


def _file_hash(path: Path) -> tuple[str, int]:
    h = hashlib.sha256()
    size = 0
    with path.open("rb") as fh:
        while chunk := fh.read(CHUNK):
            h.update(chunk)
            size += len(chunk)
    return h.hexdigest(), size


def _insert(db: Database, uid: str, name: str, mime: str, size: int, sha: str, data: bytes | None, path: str | None, actor: str) -> dict:
    def run(conn: sqlite3.Connection) -> int:
        r = entries._row(conn, uid)
        before = content.of_row(conn, r)
        now = time.time()
        cur = conn.execute("INSERT INTO attachments (compound, entry, name, mime, size, sha256, data, path, created) VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?)",
                           (r["id"], name, mime, size, sha, data, path, now))
        entries.after_change(conn, r, before, now)
        store.audit(db, actor, "entry.attach", uid, {"name": name, "size": size, "sha256": sha, "linked": path is not None})
        return cur.lastrowid

    new_id = entries._write(db, run)
    store.notify(db, "entries", [uid])
    with db.lock:
        return next(a for a in entries.attachments_of(db.conn, entries._row(db.conn, uid)["id"]) if a["id"] == new_id)


def add_bytes(db: Database, uid: str, name: str, data: bytes, mime: str | None = None, actor: str = "person") -> dict:
    if len(data) > STORED_LIMIT:
        raise DatabaseError(f"{name} is larger than {STORED_LIMIT // (1024 * 1024)} MB; link it by its path instead.", 413)
    clean = files.safe_name(Path(name or "").name, "Attachment")
    return _insert(db, uid, clean, _mime(clean, mime), len(data), hashlib.sha256(data).hexdigest(), data, None, actor)


def add_link(db: Database, uid: str, path: str, actor: str = "person") -> dict:
    if not isinstance(path, str) or not path.strip():
        raise DatabaseError("Give the absolute path of the file to link.", 400)
    p = Path(path.strip()).expanduser()
    if not p.is_absolute():
        raise DatabaseError("Give the absolute path of the file to link.", 400)
    if not p.is_file():
        raise DatabaseError(f"{p} does not exist.", 404)
    try:
        sha, size = _file_hash(p)
    except OSError as exc:
        raise DatabaseError(f"Could not read {p.name}: {exc.strerror or exc}.", 400)
    return _insert(db, uid, p.name, _mime(p.name, None), size, sha, None, str(p.resolve()), actor)


def read(db: Database, attachment_id: int) -> tuple[str, str, bytes]:
    with db.lock:
        row = db.conn.execute("SELECT name, mime, data, path FROM attachments WHERE id = ?", (attachment_id,)).fetchone()
    if row is None:
        raise DatabaseError(f"There is no attachment {attachment_id}.", 404)
    if row["data"] is not None:
        return row["name"], row["mime"] or "application/octet-stream", bytes(row["data"])
    try:
        return row["name"], row["mime"] or "application/octet-stream", Path(row["path"]).read_bytes()
    except OSError as exc:
        raise DatabaseError(f"The linked file {row['path']} could not be read: {exc.strerror or exc}.", 404)
