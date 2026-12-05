import json
import math
import sqlite3
import time

from app.services.database import store
from app.services.database.store import Database, DatabaseError
from app.services.notebook import content, products, scheme, templates

TITLE_LIMIT = 500
TAG_LIMIT = 100
TEXT_LIMIT = 5 * 1024 * 1024
PAGE_LIMIT = 500
CONTENT_FIELDS = ("title", "author", "date", "scheme", "procedure", "observations", "products", "tags")
EDITABLE = CONTENT_FIELDS + ("template",)
ROW_COLUMNS = "id, uid, number, title, author, date, status, tags, modified"


def _write(db: Database, fn):
    with db.lock:
        db.writable()
        conn = db.conn
        conn.execute("BEGIN IMMEDIATE")
        try:
            out = fn(conn)
            conn.execute("COMMIT")
        except BaseException:
            conn.execute("ROLLBACK")
            raise
    return out


def _bad(exc: Exception) -> DatabaseError:
    return DatabaseError(str(exc), 400)


def _row(conn: sqlite3.Connection, uid: str) -> sqlite3.Row:
    row = conn.execute("SELECT * FROM entries WHERE uid = ?", (uid,)).fetchone()
    if row is None:
        raise DatabaseError(f"No notebook entry has the uid {uid}.", 404)
    return row


def _title(value: object) -> str:
    if not isinstance(value, str) or not value.strip():
        raise DatabaseError("An entry needs a title.", 400)
    text = " ".join(value.split())
    if len(text) > TITLE_LIMIT:
        raise DatabaseError(f"A title is at most {TITLE_LIMIT} characters.", 400)
    return text


def _text(value: object, name: str) -> str:
    if value is None:
        return ""
    if not isinstance(value, str):
        raise DatabaseError(f"{name} is text.", 400)
    if len(value) > TEXT_LIMIT:
        raise DatabaseError(f"{name} is longer than FormChem keeps in one entry.", 400)
    return value.replace("\r\n", "\n")


def _author(value: object) -> str | None:
    if value is None:
        return None
    if not isinstance(value, str):
        raise DatabaseError("The author is a name.", 400)
    return " ".join(value.split()) or None


def _date(value: object) -> float | None:
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise DatabaseError("The date is seconds since the Unix epoch.", 400)
    return float(value)


def _tags(value: object) -> list[str]:
    if value is None:
        return []
    if not isinstance(value, list) or not all(isinstance(t, str) for t in value):
        raise DatabaseError("Tags are a list of words.", 400)
    out: list[str] = []
    for t in value:
        t = " ".join(t.split())
        if t and t not in out:
            out.append(t)
    if len(out) > TAG_LIMIT:
        raise DatabaseError(f"An entry has at most {TAG_LIMIT} tags.", 400)
    return out


def row_of(r: sqlite3.Row) -> dict:
    return {"uid": r["uid"], "number": r["number"], "title": r["title"], "author": r["author"], "date": r["date"],
            "status": r["status"], "tags": content.loads(r["tags"], []), "modified": r["modified"]}


def attachments_of(conn: sqlite3.Connection, entry_id: int) -> list[dict]:
    rows = conn.execute("SELECT id, name, mime, size, sha256, path, created FROM attachments WHERE entry = ? ORDER BY id", (entry_id,)).fetchall()
    return [{"id": r["id"], "name": r["name"], "mime": r["mime"], "size": r["size"], "sha256": r["sha256"], "linked": r["path"] is not None,
             "created": r["created"]} for r in rows]


def versions_of(conn: sqlite3.Connection, entry_id: int) -> list[dict]:
    rows = conn.execute("SELECT id, at, reason FROM entry_versions WHERE entry = ? ORDER BY id", (entry_id,)).fetchall()
    return [{"id": r["id"], "at": r["at"], "reason": r["reason"]} for r in rows]


def _snapshot(db: Database, uid: str) -> tuple[dict, dict | None]:
    with db.lock:
        r = _row(db.conn, uid)
        now = content.of_row(db.conn, r)
        out = {**row_of(r), "template": r["template"], "scheme": now["scheme"], "procedure": now["procedure"],
               "observations": now["observations"], "products": now["products"], "signed_at": r["signed_at"],
               "signed_by": r["signed_by"], "signed_hash": r["signed_hash"], "hash": content.digest(now), "created": r["created"],
               "attachments": attachments_of(db.conn, r["id"]), "versions": versions_of(db.conn, r["id"])}
    return out, now["scheme"]


def get(db: Database, uid: str, stoichiometry: bool = True) -> dict:
    out, doc = _snapshot(db, uid)
    out["hash_method"] = content.HASH_METHOD
    out["stoichiometry"] = scheme.stoichiometry(doc) if stoichiometry else None
    return out


def create(db: Database, title: str, template: object = None, author: object = None, date: object = None, actor: str = "person") -> dict:
    name = _title(title)
    try:
        tmpl = templates.pick(template)
    except templates.TemplateError as exc:
        raise _bad(exc)
    start = templates.starting(tmpl)
    who, when = _author(author), _date(date)
    uid = store.new_id("n")

    def run(conn: sqlite3.Connection) -> None:
        now = time.time()
        number = (conn.execute("SELECT COALESCE(MAX(number), 0) FROM entries").fetchone()[0] or 0) + 1
        conn.execute("INSERT INTO entries (uid, number, title, author, date, template, scheme, procedure, observations, products, tags, status, created, modified) "
                     "VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, '[]', '[]', 'open', ?, ?)",
                     (uid, number, name, who, when if when is not None else now, tmpl, start["procedure"], start["observations"], now, now))
        store.audit(db, actor, "entry.create", uid, {"number": number, "title": name, "template": tmpl})

    _write(db, run)
    store.notify(db, "entries", [uid])
    store.notify(db, "info")
    return get(db, uid)


def _value(field: str, raw: object):
    try:
        if field == "title":
            return _title(raw)
        if field == "author":
            return _author(raw)
        if field == "date":
            return _date(raw)
        if field in ("procedure", "observations"):
            return _text(raw, field.capitalize())
        if field == "tags":
            return json.dumps(_tags(raw), ensure_ascii=False, separators=(",", ":"))
        if field == "scheme":
            doc = scheme.checked(raw)
            return None if doc is None else content.dumps(doc)
        if field == "template":
            return templates.pick(raw)
    except (scheme.SchemeError, templates.TemplateError) as exc:
        raise _bad(exc)
    raise DatabaseError(f"{field} cannot be changed.", 400)


def after_change(conn: sqlite3.Connection, r: sqlite3.Row, before: dict, now: float) -> bool:
    fresh = _row(conn, r["uid"])
    after = content.of_row(conn, fresh)
    if content.digest(after) == content.digest(before):
        return False
    conn.execute("UPDATE entries SET modified = ? WHERE id = ?", (now, r["id"]))
    if r["status"] == "signed":
        signed = conn.execute("SELECT content, hash FROM entry_versions WHERE entry = ? AND reason = 'signed' ORDER BY id DESC LIMIT 1", (r["id"],)).fetchone()
        kept, kept_hash = (signed["content"], signed["hash"]) if signed else (content.dumps(before), content.digest(before))
        conn.execute("INSERT INTO entry_versions (entry, at, reason, content, hash) VALUES (?, ?, 'edited-after-signing', ?, ?)", (r["id"], now, kept, kept_hash))
        conn.execute("UPDATE entries SET status = 'modified' WHERE id = ?", (r["id"],))
    return True


def update(db: Database, uid: str, body: dict, actor: str = "person") -> dict:
    if not isinstance(body, dict):
        raise DatabaseError("Send the changed fields as an object.", 400)
    unknown = sorted(k for k in body if k not in EDITABLE)
    if unknown:
        raise DatabaseError(f"These fields cannot be changed: {', '.join(unknown)}.", 400)
    values = {k: _value(k, v) for k, v in body.items() if k != "products"}
    try:
        prods = products.normalise(body["products"]) if "products" in body else None
    except products.ProductError as exc:
        raise _bad(exc)

    def run(conn: sqlite3.Connection) -> bool:
        r = _row(conn, uid)
        before = content.of_row(conn, r)
        cols = dict(values)
        if prods is not None:
            try:
                ids = products.resolve(conn, prods)
            except products.ProductError as exc:
                raise DatabaseError(str(exc), 404)
            cols["products"] = content.dumps(prods)
            products.link(conn, r["id"], prods, ids)
        if cols:
            conn.execute(f"UPDATE entries SET {', '.join(f'{k} = ?' for k in cols)} WHERE id = ?", (*cols.values(), r["id"]))
        changed = after_change(conn, r, before, time.time())
        if changed:
            store.audit(db, actor, "entry.update", uid, {"fields": sorted(body)})
        return changed

    if _write(db, run):
        store.notify(db, "entries", [uid])
    return get(db, uid)


def sign(db: Database, uid: str, by: object, actor: str = "person") -> dict:
    name = _author(by)
    if not name:
        raise DatabaseError("Give the name of the person signing.", 400)

    def run(conn: sqlite3.Connection) -> str:
        r = _row(conn, uid)
        now = time.time()
        snap = content.of_row(conn, r)
        digest = content.digest(snap)
        conn.execute("UPDATE entries SET status = 'signed', signed_at = ?, signed_by = ?, signed_hash = ?, modified = ? WHERE id = ?",
                     (now, name, digest, now, r["id"]))
        conn.execute("INSERT INTO entry_versions (entry, at, reason, content, hash) VALUES (?, ?, 'signed', ?, ?)", (r["id"], now, content.dumps(snap), digest))
        store.audit(db, actor, "entry.sign", uid, {"by": name, "hash": digest})
        return digest

    _write(db, run)
    store.notify(db, "entries", [uid])
    return get(db, uid)


def version(db: Database, uid: str, version_id: int) -> dict:
    with db.lock:
        r = _row(db.conn, uid)
        v = db.conn.execute("SELECT at, reason, content, hash FROM entry_versions WHERE id = ? AND entry = ?", (version_id, r["id"])).fetchone()
    if v is None:
        raise DatabaseError(f"Entry {r['number']} has no version {version_id}.", 404)
    return {"content": content.loads(v["content"], {}), "hash": v["hash"], "at": v["at"], "reason": v["reason"]}


def _words(q: str) -> list[str]:
    return [w.casefold() for w in q.split() if w]


def _haystack(r: sqlite3.Row) -> str:
    samples = [str(p.get("sample") or "") for p in content.loads(r["products"], []) if isinstance(p, dict)]
    parts = [r["title"] or "", r["procedure"] or "", r["observations"] or "", " ".join(content.loads(r["tags"], [])), " ".join(samples)]
    return "\n".join(parts).casefold()


def listing(db: Database, q: str | None = None, substructure: str | None = None, offset: int = 0, limit: int = 100) -> dict:
    offset = max(0, int(offset or 0))
    limit = max(1, min(int(limit or 100), PAGE_LIMIT))
    words = _words(q or "")
    try:
        query = scheme.query(substructure) if substructure and substructure.strip() else None
    except scheme.SchemeError as exc:
        raise _bad(exc)
    with db.lock:
        rows = db.conn.execute(f"SELECT {ROW_COLUMNS}, procedure, observations, products, scheme IS NOT NULL AS has_scheme FROM entries ORDER BY number DESC").fetchall()
    hits = []
    for r in rows:
        if words:
            text = _haystack(r)
            if not all(w in text for w in words):
                continue
        if query is not None:
            if not r["has_scheme"]:
                continue
            mols = scheme.cached_molecules((str(db.path), r["id"], r["modified"]), lambda rid=r["id"]: _scheme_text(db, rid))
            if not scheme.contains(mols, query):
                continue
        hits.append(r)
    out = {"total": len(hits), "rows": [row_of(r) for r in hits[offset:offset + limit]]}
    if query is not None:
        out["method"] = scheme.MATCH_METHOD
    return out


def _scheme_text(db: Database, entry_id: int) -> str | None:
    with db.lock:
        row = db.conn.execute("SELECT scheme FROM entries WHERE id = ?", (entry_id,)).fetchone()
    return row[0] if row else None


def count(db: Database) -> int:
    with db.lock:
        return db.conn.execute("SELECT count(*) FROM entries").fetchone()[0]
