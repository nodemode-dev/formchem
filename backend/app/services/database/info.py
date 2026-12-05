import json

from app.services import library
from app.services.database import fields as fieldsmod
from app.services.database import forms, store
from app.services.database.store import DatabaseError

RULE_VALUES = {"stereo": ("match", "ignore"), "salts": ("strip", "keep"), "on_duplicate": ("ask", "new", "batch", "existing")}


def count(db: store.Database) -> int:
    with store.reading(db):
        return db.conn.execute("SELECT count(*) FROM compounds").fetchone()[0]


def describe(db: store.Database) -> dict:
    form_list = forms.listing(db)
    with store.reading(db):
        conn = db.conn
        total = conn.execute("SELECT count(*) FROM compounds").fetchone()[0]
        entries = conn.execute("SELECT count(*) FROM entries").fetchone()[0]
        field_list = fieldsmod.all_fields(conn)
        title = db.meta("title") or db.path.stem
        description = db.meta("description") or ""
    return {"db": db.handle, "path": str(db.path), "title": title, "description": description, "count": total,
            "readonly": db.readonly, "readonly_reason": db.readonly_reason, "rules": db.rules(), "fields": field_list,
            "forms": form_list, "entries": entries}


def remember(db: store.Database, opened: bool = True) -> None:
    try:
        library.remember_database(db.path, db.meta("title") or db.path.stem, count(db), opened)
    except OSError:
        pass


def _ready(db: store.Database) -> store.Database:
    fieldsmod.ensure_view(db)
    remember(db)
    return db


def create_database(title: str, path: str | None = None) -> store.Database:
    return _ready(store.create(title, path))


def open_database(path: str) -> store.Database:
    if not isinstance(path, str) or not path.strip():
        raise DatabaseError("Give the path of the database to open.", 422)
    return _ready(store.open_path(path.strip()))


def close_database(handle: str) -> None:
    db = store.get(handle)
    remember(db, opened=False)
    store.close(handle)


def known() -> list[dict]:
    return library.databases()


def _rules(given: object, current: dict) -> dict:
    if not isinstance(given, dict):
        raise DatabaseError("rules must be an object.", 422)
    out = dict(current)
    for key, value in given.items():
        if key not in RULE_VALUES:
            raise DatabaseError(f"{key} is not a duplicate rule; the rules are {', '.join(RULE_VALUES)}.", 422)
        if value not in RULE_VALUES[key]:
            raise DatabaseError(f"{key} must be one of {', '.join(RULE_VALUES[key])}.", 422)
        out[key] = value
    return out


def update(db: store.Database, body: dict, actor: str = "person") -> dict:
    if not isinstance(body, dict):
        raise DatabaseError("Send the changes as an object.", 422)
    changed = {}
    with store.writing(db):
        if "title" in body:
            if not isinstance(body["title"], str) or not body["title"].strip():
                raise DatabaseError("A database needs a title.", 422)
            db.set_meta("title", body["title"].strip())
            changed["title"] = body["title"].strip()
        if "description" in body:
            if not isinstance(body["description"], str):
                raise DatabaseError("description must be text.", 422)
            db.set_meta("description", body["description"])
            changed["description"] = True
        if "rules" in body:
            rules = _rules(body["rules"], db.rules())
            db.set_meta("rules", json.dumps(rules, separators=(",", ":")))
            changed["rules"] = rules
        if changed:
            store.audit(db, actor, "database-update", None, changed)
    if "title" in changed:
        remember(db, opened=False)
    store.notify(db, "info")
    return describe(db)
