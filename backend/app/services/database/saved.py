import json
import time

from app.services.database import query, store
from app.services.database.store import Database, DatabaseError

NAME_LIMIT = 200
FOLDER_LIMIT = 400


def _shape(r) -> dict:
    try:
        q = json.loads(r[3])
    except (TypeError, ValueError):
        q = None
    return {"id": r[0], "name": r[1], "folder": r[2], "query": q, "created": r[4], "last_run": r[5], "last_count": r[6]}


_COLUMNS = "id, name, folder, query, created, last_run, last_count"


def all_of(db: Database) -> list[dict]:
    with db.lock:
        rows = db.conn.execute(f"SELECT {_COLUMNS} FROM queries ORDER BY folder, name COLLATE NOCASE, id").fetchall()
    return [_shape(r) for r in rows]


def get(db: Database, qid: int) -> dict:
    with db.lock:
        r = db.conn.execute(f"SELECT {_COLUMNS} FROM queries WHERE id = ?", (int(qid),)).fetchone()
    if r is None:
        raise DatabaseError(f"There is no saved query {qid} in this database.", 404)
    return _shape(r)


def _name(name) -> str:
    text = " ".join(str(name or "").split())[:NAME_LIMIT]
    if not text:
        raise DatabaseError("A saved query needs a name.", 422)
    return text


def _folder(folder) -> str:
    if folder is None:
        return ""
    if not isinstance(folder, str):
        raise DatabaseError("folder is a path of names separated by /.", 422)
    parts = [" ".join(p.split()) for p in folder.split("/")]
    text = "/".join(p for p in parts if p)
    if len(text) > FOLDER_LIMIT:
        raise DatabaseError(f"folder is longer than {FOLDER_LIMIT} characters.", 422)
    return text


def _checked(db: Database, q) -> dict:
    from app.services.database import search
    fields = search.fields_of(db)
    return query.normalise(q, {k: v[1] for k, v in fields.items()})


def create(db: Database, name, folder, q, actor: str = "person") -> dict:
    db.writable()
    label, path, node = _name(name), _folder(folder), _checked(db, q)
    with db.lock:
        db.conn.execute("BEGIN IMMEDIATE")
        try:
            cur = db.conn.execute("INSERT INTO queries (name, folder, query, created) VALUES (?, ?, ?, ?)",
                                  (label, path, json.dumps(node, separators=(",", ":")), time.time()))
            qid = cur.lastrowid
            store.audit(db, actor, "query.create", None, {"id": qid, "name": label, "folder": path})
            db.conn.execute("COMMIT")
        except Exception:
            db.conn.execute("ROLLBACK")
            raise
    store.notify(db, "queries")
    return get(db, qid)


def update(db: Database, qid: int, name=None, folder=None, q=None, actor: str = "person") -> dict:
    db.writable()
    current = get(db, qid)
    label = _name(name) if name is not None else current["name"]
    path = _folder(folder) if folder is not None else current["folder"]
    node = _checked(db, q) if q is not None else current["query"]
    with db.lock:
        db.conn.execute("BEGIN IMMEDIATE")
        try:
            db.conn.execute("UPDATE queries SET name = ?, folder = ?, query = ? WHERE id = ?",
                            (label, path, json.dumps(node, separators=(",", ":")), current["id"]))
            store.audit(db, actor, "query.update", None, {"id": current["id"], "name": label, "folder": path, "query_changed": q is not None})
            db.conn.execute("COMMIT")
        except Exception:
            db.conn.execute("ROLLBACK")
            raise
    store.notify(db, "queries")
    return get(db, current["id"])


def delete(db: Database, qid: int, actor: str = "person") -> dict:
    db.writable()
    current = get(db, qid)
    with db.lock:
        db.conn.execute("BEGIN IMMEDIATE")
        try:
            db.conn.execute("DELETE FROM queries WHERE id = ?", (current["id"],))
            store.audit(db, actor, "query.delete", None, {"id": current["id"], "name": current["name"]})
            db.conn.execute("COMMIT")
        except Exception:
            db.conn.execute("ROLLBACK")
            raise
    store.notify(db, "queries")
    return {"deleted": current["id"]}


def run(db: Database, qid: int, within: int | None = None, actor: str = "person") -> dict:
    from app.services.database import hitlists, search
    current = get(db, qid)
    if current["query"] is None:
        raise DatabaseError(f"Saved query {qid} holds no readable query.", 422)
    result = search.run(db, current["query"], within=within, name=current["name"], actor=actor)
    if not db.readonly:
        with db.lock:
            with hitlists.own_write(db):
                db.conn.execute("UPDATE queries SET last_run = ?, last_count = ? WHERE id = ?", (time.time(), result["count"], current["id"]))
        store.notify(db, "queries")
    return {**result, "saved_query": get(db, current["id"])}
