import hashlib
import mimetypes
import sqlite3
import time
from pathlib import Path

from app.services.database import store
from app.services.database.store import DatabaseError

LIMIT = 50 * 1024 * 1024
CHUNK = 1024 * 1024


def as_dict(row: sqlite3.Row) -> dict:
    return {"id": row["id"], "name": row["name"], "mime": row["mime"], "size": row["size"], "sha256": row["sha256"],
            "linked": row["path"] is not None, "path": row["path"], "created": row["created"]}


def listing(conn: sqlite3.Connection, compound: int | None = None, entry: int | None = None) -> list[dict]:
    if compound is not None:
        rows = conn.execute("SELECT id, name, mime, size, sha256, path, created FROM attachments WHERE compound = ? ORDER BY id", (compound,))
    else:
        rows = conn.execute("SELECT id, name, mime, size, sha256, path, created FROM attachments WHERE entry = ? ORDER BY id", (entry,))
    return [as_dict(r) for r in rows]


def _owner(conn: sqlite3.Connection, uid: str) -> tuple[str, int]:
    table, column = ("compounds", "compound") if uid.startswith("c") else ("entries", "entry")
    row = conn.execute(f"SELECT id FROM {table} WHERE uid = ?", (uid,)).fetchone()
    if row is None:
        raise DatabaseError(f"There is no record {uid}." if column == "compound" else f"There is no entry {uid}.", 404)
    return column, row["id"]


def _mime(name: str, given: str | None) -> str:
    if given and given != "application/octet-stream":
        return given
    return mimetypes.guess_type(name)[0] or "application/octet-stream"


def store_bytes(db: store.Database, uid: str, name: str, data: bytes, mime: str | None = None, actor: str = "person") -> dict:
    if len(data) > LIMIT:
        raise DatabaseError(f"{name} is larger than {LIMIT // (1024 * 1024)} MB; link it by its path instead.", 413)
    name = Path(name or "attachment").name or "attachment"
    digest = hashlib.sha256(data).hexdigest()
    with store.writing(db) as conn:
        column, owner = _owner(conn, uid)
        cur = conn.execute(f"INSERT INTO attachments ({column}, name, mime, size, sha256, data, created) VALUES (?, ?, ?, ?, ?, ?, ?)",
                           (owner, name, _mime(name, mime), len(data), digest, sqlite3.Binary(data), time.time()))
        if column == "compound":
            conn.execute("UPDATE compounds SET modified = ? WHERE id = ?", (time.time(), owner))
        store.audit(db, actor, "attachment-add", uid, {"name": name, "size": len(data), "sha256": digest})
        made = as_dict(conn.execute("SELECT id, name, mime, size, sha256, path, created FROM attachments WHERE id = ?", (cur.lastrowid,)).fetchone())
    store.notify(db, "records" if column == "compound" else "entries", [uid])
    return made


def _hash_file(path: Path) -> tuple[str, int]:
    h = hashlib.sha256()
    size = 0
    with open(path, "rb") as fh:
        while chunk := fh.read(CHUNK):
            h.update(chunk)
            size += len(chunk)
    return h.hexdigest(), size


def link(db: store.Database, uid: str, path: str, actor: str = "person") -> dict:
    if not isinstance(path, str) or not path.strip():
        raise DatabaseError("Give the absolute path of the file to link.", 422)
    target = Path(path.strip()).expanduser()
    if not target.is_absolute():
        raise DatabaseError("Give the absolute path of the file to link.", 422)
    if not target.is_file():
        raise DatabaseError(f"No file at {target}.", 404)
    try:
        digest, size = _hash_file(target)
    except OSError as exc:
        raise DatabaseError(f"{target.name} could not be read: {exc.strerror or exc}", 400)
    with store.writing(db) as conn:
        column, owner = _owner(conn, uid)
        cur = conn.execute(f"INSERT INTO attachments ({column}, name, mime, size, sha256, path, created) VALUES (?, ?, ?, ?, ?, ?, ?)",
                           (owner, target.name, _mime(target.name, None), size, digest, str(target), time.time()))
        if column == "compound":
            conn.execute("UPDATE compounds SET modified = ? WHERE id = ?", (time.time(), owner))
        store.audit(db, actor, "attachment-link", uid, {"path": str(target), "sha256": digest})
        made = as_dict(conn.execute("SELECT id, name, mime, size, sha256, path, created FROM attachments WHERE id = ?", (cur.lastrowid,)).fetchone())
    store.notify(db, "records" if column == "compound" else "entries", [uid])
    return made


def read(db: store.Database, attachment_id: int) -> tuple[dict, bytes | Path]:
    with store.reading(db):
        row = db.conn.execute("SELECT * FROM attachments WHERE id = ?", (attachment_id,)).fetchone()
    if row is None:
        raise DatabaseError(f"There is no attachment {attachment_id}.", 404)
    info = as_dict(row)
    if row["path"] is not None:
        target = Path(row["path"])
        if not target.is_file():
            raise DatabaseError(f"The linked file {target} is missing.", 410)
        return info, target
    return info, bytes(row["data"] or b"")
