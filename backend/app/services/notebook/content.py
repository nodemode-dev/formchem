import hashlib
import json
import sqlite3

KEYS = ("uid", "number", "title", "author", "date", "scheme", "procedure", "observations", "products", "tags", "attachments")
HASH_METHOD = "SHA-256 (hex) of the canonical JSON (sorted keys, no spaces, UTF-8) of uid, number, title, author, date, scheme, procedure, observations, products, tags and the sorted attachment SHA-256 values"


def loads(text: str | None, fallback):
    if text is None or text == "":
        return fallback
    try:
        return json.loads(text)
    except ValueError:
        return fallback


def dumps(value) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def canonical(value) -> bytes:
    return json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")


def digest(content: dict) -> str:
    return hashlib.sha256(canonical({k: content.get(k) for k in KEYS})).hexdigest()


def attachment_hashes(conn: sqlite3.Connection, entry_id: int) -> list[str]:
    rows = conn.execute("SELECT sha256 FROM attachments WHERE entry = ?", (entry_id,)).fetchall()
    return sorted(r[0] or "" for r in rows)


def of_row(conn: sqlite3.Connection, row: sqlite3.Row) -> dict:
    return {
        "uid": row["uid"],
        "number": row["number"],
        "title": row["title"],
        "author": row["author"],
        "date": row["date"],
        "scheme": loads(row["scheme"], None),
        "procedure": row["procedure"] or "",
        "observations": row["observations"] or "",
        "products": loads(row["products"], []),
        "tags": loads(row["tags"], []),
        "attachments": attachment_hashes(conn, row["id"]),
    }
