import json
import time
from contextlib import contextmanager

from app.services.database import store
from app.services.database.store import Database, DatabaseError

KEEP_UNSAVED = 20
NAME_LIMIT = 200
_SCRATCH = (
    "CREATE TEMP TABLE IF NOT EXISTS hitlists (id INTEGER PRIMARY KEY, name TEXT NOT NULL, query TEXT, created REAL NOT NULL, saved INTEGER NOT NULL DEFAULT 0)",
    "CREATE TEMP TABLE IF NOT EXISTS hitlist_items (hitlist INTEGER NOT NULL, compound INTEGER NOT NULL, rank INTEGER NOT NULL, score REAL, PRIMARY KEY (hitlist, compound))",
)
_scratched: set[str] = set()


def _scratch(db: Database) -> None:
    if not db.readonly or db.handle in _scratched:
        return
    with db.lock:
        for statement in _SCRATCH:
            db.conn.execute(statement)
        db.conn.execute("INSERT OR IGNORE INTO temp.hitlists SELECT id, name, query, created, saved FROM main.hitlists")
        db.conn.execute("INSERT OR IGNORE INTO temp.hitlist_items SELECT hitlist, compound, rank, score FROM main.hitlist_items")
    _scratched.add(db.handle)


@contextmanager
def own_write(db: Database):
    from app.services.database import search
    with db.lock:
        before = search.audit_head(db)
        db.conn.execute("BEGIN IMMEDIATE")
        try:
            yield
            db.conn.execute("COMMIT")
        except BaseException:
            db.conn.execute("ROLLBACK")
            raise
        search.advance(db, before, search.audit_head(db))


def _row(db: Database, hid: int) -> dict | None:
    r = db.conn.execute("SELECT h.id, h.name, h.query, h.created, h.saved, count(i.compound), count(i.score) FROM hitlists h "
                        "LEFT JOIN hitlist_items i ON i.hitlist = h.id WHERE h.id = ? GROUP BY h.id", (hid,)).fetchone()
    return _shape(r) if r else None


def _shape(r) -> dict:
    try:
        q = json.loads(r[2]) if r[2] else None
    except ValueError:
        q = None
    return {"id": r[0], "name": r[1], "count": r[5], "query": q, "created": r[3], "saved": bool(r[4]), "scored": r[6] > 0}


def get(db: Database, hid: int) -> dict:
    _scratch(db)
    with db.lock:
        found = _row(db, int(hid))
    if found is None:
        raise DatabaseError(f"There is no hit list {hid} in this database.", 404)
    return found


def all_of(db: Database) -> list[dict]:
    _scratch(db)
    with db.lock:
        rows = db.conn.execute("SELECT h.id, h.name, h.query, h.created, h.saved, count(i.compound), count(i.score) FROM hitlists h "
                               "LEFT JOIN hitlist_items i ON i.hitlist = h.id GROUP BY h.id ORDER BY h.created DESC, h.id DESC").fetchall()
    return [_shape(r) for r in rows]


def _clean_name(name: str | None, fallback: str) -> str:
    text = " ".join(str(name or "").split())[:NAME_LIMIT]
    return text or fallback


def _prune(db: Database) -> list[int]:
    gone = [r[0] for r in db.conn.execute("SELECT id FROM hitlists WHERE saved = 0 ORDER BY created DESC, id DESC LIMIT -1 OFFSET ?", (KEEP_UNSAVED,)).fetchall()]
    if gone:
        marks = ",".join("?" * len(gone))
        db.conn.execute(f"DELETE FROM hitlist_items WHERE hitlist IN ({marks})", gone)
        db.conn.execute(f"DELETE FROM hitlists WHERE id IN ({marks})", gone)
    return gone


def create(db: Database, name: str | None, ids: list[int], scores: dict[int, float] | None = None, query: dict | None = None,
           actor: str = "person", saved: bool = False) -> dict:
    _scratch(db)
    label = _clean_name(name, "Hit list")
    now = time.time()
    seen: set[int] = set()
    items = []
    for cid in ids:
        if cid in seen:
            continue
        seen.add(cid)
        items.append((cid, len(items) + 1, None if scores is None else scores.get(cid)))
    with db.lock:
        with own_write(db):
            cur = db.conn.execute("INSERT INTO hitlists (name, query, created, saved) VALUES (?, ?, ?, ?)",
                                  (label, json.dumps(query, separators=(",", ":")) if query is not None else None, now, 1 if saved else 0))
            hid = cur.lastrowid
            db.conn.executemany("INSERT INTO hitlist_items (hitlist, compound, rank, score) VALUES (?, ?, ?, ?)", [(hid, c, r, s) for c, r, s in items])
            pruned = _prune(db)
            store.audit(db, actor, "hitlist.create", None, {"id": hid, "name": label, "count": len(items), "pruned": pruned or None})
        out = _row(db, hid)
    store.notify(db, "hitlists")
    return out


COMBINE_OPS = ("union", "intersect", "difference")
_COMBINE_WORDS = {"union": "or", "intersect": "and", "difference": "minus"}


def update(db: Database, hid: int, name: str | None = None, saved: bool | None = None, actor: str = "person") -> dict:
    db.writable()
    current = get(db, hid)
    label = _clean_name(name, current["name"]) if name is not None else current["name"]
    keep = current["saved"] if saved is None else bool(saved)
    with db.lock:
        with own_write(db):
            db.conn.execute("UPDATE hitlists SET name = ?, saved = ? WHERE id = ?", (label, 1 if keep else 0, current["id"]))
            pruned = _prune(db) if not keep else []
            store.audit(db, actor, "hitlist.update", None, {"id": current["id"], "name": label, "saved": keep, "pruned": pruned or None})
        out = _row(db, current["id"])
    store.notify(db, "hitlists")
    return out


def delete(db: Database, hid: int, actor: str = "person") -> dict:
    db.writable()
    current = get(db, hid)
    with db.lock:
        with own_write(db):
            db.conn.execute("DELETE FROM hitlist_items WHERE hitlist = ?", (current["id"],))
            db.conn.execute("DELETE FROM hitlists WHERE id = ?", (current["id"],))
            store.audit(db, actor, "hitlist.delete", None, {"id": current["id"], "name": current["name"]})
    store.notify(db, "hitlists")
    return {"deleted": current["id"]}


def _members(db: Database, hid: int) -> list[int]:
    with db.lock:
        return [r[0] for r in db.conn.execute("SELECT compound FROM hitlist_items WHERE hitlist = ? ORDER BY rank", (hid,)).fetchall()]


def combine(db: Database, a: int, b: int, op: str, name: str | None = None, actor: str = "person") -> dict:
    if op not in COMBINE_OPS:
        raise DatabaseError(f"op is one of {', '.join(COMBINE_OPS)}.", 422)
    first, second = get(db, a), get(db, b)
    left, right = _members(db, first["id"]), set(_members(db, second["id"]))
    if op == "union":
        seen = set(left)
        ids = left + [c for c in _members(db, second["id"]) if c not in seen]
    elif op == "intersect":
        ids = [c for c in left if c in right]
    else:
        ids = [c for c in left if c not in right]
    terms = [{"kind": "hitlist", "id": first["id"]}, {"kind": "hitlist", "id": second["id"]}]
    if op == "union":
        q = {"op": "or", "terms": terms}
    elif op == "intersect":
        q = {"op": "and", "terms": terms}
    else:
        q = {"op": "and", "terms": [terms[0], {"op": "not", "terms": [terms[1]]}]}
    label = name or f"{first['name']} {_COMBINE_WORDS[op]} {second['name']}"
    return create(db, label, ids, None, q, actor)


def from_selection(db: Database, uids: list[str], name: str | None = None, actor: str = "person") -> dict:
    if not isinstance(uids, list) or not all(isinstance(u, str) for u in uids):
        raise DatabaseError("uids is a list of record uids.", 422)
    wanted = list(dict.fromkeys(uids))
    found: dict[str, int] = {}
    with db.lock:
        for start in range(0, len(wanted), 500):
            part = wanted[start:start + 500]
            marks = ",".join("?" * len(part))
            found.update({r[1]: r[0] for r in db.conn.execute(f"SELECT id, uid FROM compounds WHERE uid IN ({marks})", part).fetchall()})
    if wanted and not found:
        raise DatabaseError("None of those records is in this database.", 404)
    ids = [found[u] for u in wanted if u in found]
    return create(db, name or f"Selection of {len(ids)} records", ids, None, None, actor)
