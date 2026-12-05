import math
import sqlite3

TEXT_KEYS = ("name", "sample", "notes")
NUMBER_KEYS = ("mass_g", "yield_pct", "purity_pct")
LIMIT = 500


class ProductError(ValueError):
    pass


def _number(value: object, key: str, n: int) -> float | None:
    if value is None or value == "":
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or value < 0:
        raise ProductError(f"Product {n}: {key} must be a number of zero or more, or empty.")
    return float(value)


def normalise(value: object) -> list[dict]:
    if value is None:
        return []
    if not isinstance(value, list):
        raise ProductError("Products are a list.")
    if len(value) > LIMIT:
        raise ProductError(f"An entry holds at most {LIMIT} products.")
    out = []
    for n, item in enumerate(value, 1):
        if not isinstance(item, dict):
            raise ProductError(f"Product {n} is not an object.")
        compound = item.get("compound")
        if compound in ("", None):
            compound = None
        elif not isinstance(compound, str):
            raise ProductError(f"Product {n}: compound is a record uid or null.")
        row = {"compound": compound}
        for key in TEXT_KEYS:
            v = item.get(key)
            row[key] = "" if v is None else str(v)
        for key in NUMBER_KEYS:
            row[key] = _number(item.get(key), key, n)
        out.append(row)
    return out


def resolve(conn: sqlite3.Connection, products: list[dict]) -> dict[str, int]:
    uids = sorted({p["compound"] for p in products if p["compound"]})
    found: dict[str, int] = {}
    for uid in uids:
        row = conn.execute("SELECT id FROM compounds WHERE uid = ?", (uid,)).fetchone()
        if row is None:
            raise ProductError(f"No record in this database has the uid {uid}.")
        found[uid] = row[0]
    return found


def link(conn: sqlite3.Connection, entry_id: int, products: list[dict], ids: dict[str, int]) -> None:
    conn.execute("DELETE FROM entry_compounds WHERE entry = ? AND role = 'product'", (entry_id,))
    samples: dict[int, list[str]] = {}
    for p in products:
        cid = ids.get(p["compound"] or "")
        if cid is None:
            continue
        samples.setdefault(cid, [])
        if p["sample"] and p["sample"] not in samples[cid]:
            samples[cid].append(p["sample"])
    conn.executemany("INSERT INTO entry_compounds (entry, compound, role, sample) VALUES (?, ?, 'product', ?)",
                     [(entry_id, cid, ", ".join(s) or None) for cid, s in samples.items()])


def entries_for(conn: sqlite3.Connection, compound_uid: str) -> list[dict]:
    rows = conn.execute(
        "SELECT e.uid, e.number, e.title, ec.role, ec.sample FROM entry_compounds ec JOIN entries e ON e.id = ec.entry "
        "JOIN compounds c ON c.id = ec.compound WHERE c.uid = ? ORDER BY e.number", (compound_uid,)).fetchall()
    return [{"uid": r[0], "number": r[1], "title": r[2], "role": r[3], "sample": r[4]} for r in rows]
