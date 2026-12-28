import asyncio
import json
import os
import secrets
import socket
import sqlite3
import string
import threading
import time
from contextlib import contextmanager
from dataclasses import dataclass, field
from pathlib import Path
from typing import Iterator

from app import __version__
from app.core import config, startup
from app.services.database import schema

_ALPHABET = string.ascii_lowercase + string.digits
_LOCK = threading.RLock()
_OPEN: dict[str, "Database"] = {}
_loop: asyncio.AbstractEventLoop | None = None


class DatabaseError(Exception):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


@dataclass
class Database:
    handle: str
    path: Path
    conn: sqlite3.Connection
    readonly: bool
    readonly_reason: str | None
    lock: threading.RLock = field(default_factory=threading.RLock)
    owns_lockfile: bool = False

    def meta(self, key: str, default: str | None = None) -> str | None:
        with self.lock:
            row = self.conn.execute("SELECT value FROM meta WHERE key = ?", (key,)).fetchone()
        return row[0] if row else default

    def set_meta(self, key: str, value: str) -> None:
        self.writable()
        with self.lock:
            self.conn.execute("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", (key, value))

    def rules(self) -> dict:
        try:
            found = json.loads(self.meta("rules") or "{}")
        except ValueError:
            found = {}
        return {**schema.DEFAULT_RULES, **{k: v for k, v in found.items() if k in schema.DEFAULT_RULES}}

    def writable(self) -> None:
        if self.readonly:
            raise DatabaseError(self.readonly_reason or "This database is open read-only.", 423)


def new_id(prefix: str, n: int = 10) -> str:
    return prefix + "".join(secrets.choice(_ALPHABET) for _ in range(n))


def databases_dir() -> Path:
    target = config.data_dir() / "Databases"
    target.mkdir(parents=True, exist_ok=True)
    return target


def bind(loop: asyncio.AbstractEventLoop) -> None:
    global _loop
    _loop = loop


def notify(db: "Database | str", change: str, uids: list[str] | None = None) -> None:
    from app.services.hub import HUB
    handle = db.handle if isinstance(db, Database) else db
    message = {"t": "database", "db": handle, "change": change}
    if uids is not None:
        message["uids"] = uids
    loop = _loop
    if loop is None or loop.is_closed():
        return
    try:
        running = asyncio.get_running_loop()
    except RuntimeError:
        running = None
    if running is loop:
        loop.create_task(HUB.broadcast_all(message))
    else:
        asyncio.run_coroutine_threadsafe(HUB.broadcast_all(message), loop)


def _lockfile(path: Path) -> Path:
    return path.with_name(path.name + ".lock")


def _holds(pid: int, opened: object) -> bool:
    since = startup.moment(opened)
    return startup.alive(pid) and (not since or startup.created(pid) <= since + startup.SLACK)


def _take_lock(path: Path) -> str | None:
    lf = _lockfile(path)
    mine = {"pid": os.getpid(), "host": socket.gethostname(), "app": "formchem", "opened": time.time()}
    for _ in range(2):
        try:
            fd = os.open(lf, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o644)
        except FileExistsError:
            try:
                held = json.loads(lf.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                held = {}
            pid, host = held.get("pid"), held.get("host")
            left = host == mine["host"] and isinstance(pid, int) and not _holds(pid, held.get("opened"))
            if left or (config.is_android() and host in (None, mine["host"])):
                lf.unlink(missing_ok=True)
                continue
            if host == mine["host"] and pid == mine["pid"]:
                return "This database is already open in this FormChem."
            who = held.get("host") or "another computer"
            return f"This database is open in another FormChem ({who}), so it opened read-only."
        except OSError as exc:
            return f"No lock could be made beside the database ({exc.strerror}), so it opened read-only."
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(mine, fh)
        return None
    return "The database's lock could not be taken, so it opened read-only."


def _by_path(path: Path) -> "Database | None":
    for d in _OPEN.values():
        if d.path == path:
            return d
    return None


def _open_file(path: Path, create_title: str | None = None) -> Database:
    path = path.expanduser().resolve()
    with _LOCK:
        found = _by_path(path)
        if found:
            return found
        if create_title is None and not path.is_file():
            raise DatabaseError(f"No database at {path}.", 404)
        if create_title is not None and path.exists():
            raise DatabaseError(f"{path.name} already exists.", 409)
        path.parent.mkdir(parents=True, exist_ok=True)
        reason = _take_lock(path)
        readonly = reason is not None
        owned = not readonly
        if create_title is not None and readonly:
            raise DatabaseError(reason or "The database could not be created.", 423)
        try:
            conn = schema.connect(path, readonly=readonly)
            conn.execute("PRAGMA busy_timeout = 5000")
            if create_title is not None:
                schema.create(conn, create_title, __version__)
            elif not schema.check(conn):
                readonly, reason = True, "This database was made by a newer FormChem, so it opened read-only."
                conn.close()
                conn = schema.connect(path, readonly=True)
            elif not readonly:
                schema.migrate(conn)
        except (sqlite3.DatabaseError, schema.SchemaError) as exc:
            if owned:
                _lockfile(path).unlink(missing_ok=True)
            raise DatabaseError(str(exc) if isinstance(exc, schema.SchemaError) else f"{path.name} is not a readable database: {exc}", 422)
        db = Database(new_id("g", 8), path, conn, readonly, reason, owns_lockfile=owned)
        _OPEN[db.handle] = db
        return db


def create(title: str, path: str | None = None) -> Database:
    title = (title or "").strip() or "Untitled database"
    if path:
        target = Path(path).expanduser()
        if target.suffix.lower() != schema.EXTENSION:
            target = target.with_name(target.name + schema.EXTENSION)
    else:
        safe = "".join(c if c.isalnum() or c in " -_" else "_" for c in title).strip() or "Database"
        target = databases_dir() / f"{safe}{schema.EXTENSION}"
        n = 2
        while target.exists():
            target = databases_dir() / f"{safe} {n}{schema.EXTENSION}"
            n += 1
    return _open_file(target, create_title=title)


def open_path(path: str) -> Database:
    return _open_file(Path(path))


def get(handle: str) -> Database:
    with _LOCK:
        db = _OPEN.get(handle)
    if db is None:
        raise DatabaseError("That database is not open.", 404)
    return db


def all_open() -> list[Database]:
    with _LOCK:
        return list(_OPEN.values())


def close(handle: str) -> None:
    with _LOCK:
        db = _OPEN.pop(handle, None)
    if db is None:
        return
    with db.lock:
        try:
            db.conn.close()
        finally:
            if db.owns_lockfile:
                _lockfile(db.path).unlink(missing_ok=True)


def close_all() -> None:
    for db in all_open():
        close(db.handle)


@contextmanager
def writing(db: Database) -> Iterator[sqlite3.Connection]:
    db.writable()
    with db.lock:
        db.conn.execute("BEGIN IMMEDIATE")
        try:
            yield db.conn
        except BaseException:
            db.conn.execute("ROLLBACK")
            raise
        db.conn.execute("COMMIT")


@contextmanager
def reading(db: Database) -> Iterator[sqlite3.Connection]:
    with db.lock:
        yield db.conn


def next_number(db: Database) -> int:
    row = db.conn.execute("SELECT max(number) FROM compounds").fetchone()
    try:
        last = int(db.meta("last_number") or 0)
    except ValueError:
        last = 0
    n = max(last, row[0] or 0) + 1
    db.set_meta("last_number", str(n))
    return n


def audit(db: Database, actor: str, action: str, target: str | None = None, detail: dict | None = None) -> None:
    if db.readonly:
        return
    db.conn.execute("INSERT INTO audit (at, actor, action, target, detail) VALUES (?, ?, ?, ?, ?)",
                    (time.time(), actor, action, target, json.dumps(detail, separators=(",", ":")) if detail else None))
