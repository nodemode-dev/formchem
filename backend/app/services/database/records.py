import sqlite3
import time

from app.services.database import attachments, computed, fields as fieldsmod, store
from app.services.database.chem import StructureError, register_values
from app.services.database.store import DatabaseError

MAX_LIMIT = 500
CHUNK = 500
ROW_COLUMNS = "c.id, c.uid, c.number, c.batch, c.parent, c.smiles, c.formula, c.mw, c.exact_mass, c.inchikey, c.created, c.modified"
SORTS = {
    "number": "c.number{d}, c.batch{d}", "batch": "c.batch{d}, c.number", "uid": "c.uid{d}", "structure": "c.smiles{d}",
    "smiles": "c.smiles{d}", "formula": "c.formula{d}", "mw": "c.mw IS NULL, c.mw{d}", "exact_mass": "c.exact_mass IS NULL, c.exact_mass{d}",
    "inchikey": "c.inchikey{d}", "created": "c.created{d}", "modified": "c.modified{d}", "heavy_atoms": "c.heavy_atoms{d}",
}
ON_DUPLICATE = ("ask", "new", "batch", "existing")
REG_COLUMNS = ("molfile", "smiles", "inchi", "inchikey", "skeleton", "parent_key", "formula", "mw", "exact_mass", "heavy_atoms", "fp", "sfp", "counts")


class DuplicateError(DatabaseError):
    def __init__(self, duplicates: list[dict]):
        super().__init__("This structure is already registered.", 409)
        self.duplicates = duplicates


def _field_map(conn: sqlite3.Connection) -> dict[int, dict]:
    return {f["id"]: f for f in fieldsmod.all_fields(conn)}


def _values(conn: sqlite3.Connection, ids: list[int], fmap: dict[int, dict]) -> dict[int, dict]:
    out: dict[int, dict] = {i: {} for i in ids}
    for k in range(0, len(ids), CHUNK):
        part = ids[k:k + CHUNK]
        marks = ",".join("?" * len(part))
        for r in conn.execute(f"SELECT compound, field, num, txt FROM field_values WHERE compound IN ({marks})", part):
            f = fmap.get(r["field"])
            if f is not None:
                out[r["compound"]][f["name"]] = fieldsmod.present(f["type"], r["num"], r["txt"])
    return out


def _row(r: sqlite3.Row, values: dict, score: float | None = None, scored: bool = False) -> dict:
    out = {"uid": r["uid"], "number": r["number"], "batch": r["batch"], "smiles": r["smiles"] or "", "formula": r["formula"] or "",
           "mw": r["mw"], "exact_mass": r["exact_mass"], "inchikey": r["inchikey"] or "", "created": r["created"], "modified": r["modified"],
           "values": values}
    if scored:
        out["score"] = score
    return out


def rows_in(conn: sqlite3.Connection, ids: list[int], scores: dict[int, float] | None = None) -> list[dict]:
    if not ids:
        return []
    fmap = _field_map(conn)
    found: dict[int, sqlite3.Row] = {}
    for k in range(0, len(ids), CHUNK):
        part = ids[k:k + CHUNK]
        marks = ",".join("?" * len(part))
        for r in conn.execute(f"SELECT {ROW_COLUMNS} FROM compounds c WHERE c.id IN ({marks})", part):
            found[r["id"]] = r
    present = [i for i in ids if i in found]
    vals = _values(conn, present, fmap)
    return [_row(found[i], vals[i], (scores or {}).get(i), scores is not None) for i in present]


def rows(db: store.Database, ids: list[int], scores: dict[int, float] | None = None) -> list[dict]:
    with store.reading(db):
        return rows_in(db.conn, list(ids), scores)


def ids_for(db: store.Database, uids: list[str]) -> list[int]:
    out: list[int] = []
    with store.reading(db):
        for k in range(0, len(uids), CHUNK):
            part = [u for u in uids[k:k + CHUNK] if isinstance(u, str)]
            if not part:
                continue
            marks = ",".join("?" * len(part))
            found = {r["uid"]: r["id"] for r in db.conn.execute(f"SELECT id, uid FROM compounds WHERE uid IN ({marks})", part)}
            out.extend(found[u] for u in part if u in found)
    return out


def _id_of(conn: sqlite3.Connection, uid: str) -> sqlite3.Row:
    row = conn.execute("SELECT * FROM compounds WHERE uid = ?", (uid,)).fetchone()
    if row is None:
        raise DatabaseError(f"There is no record {uid}.", 404)
    return row


def record_in(conn: sqlite3.Connection, uid: str) -> dict:
    row = _id_of(conn, uid)
    out = rows_in(conn, [row["id"]])[0]
    out.update(molfile=row["molfile"], parent=row["parent"], attachments=attachments.listing(conn, compound=row["id"]))
    return out


def get(db: store.Database, uid: str) -> dict:
    with store.reading(db):
        return record_in(db.conn, uid)


def _order(conn: sqlite3.Connection, sort: str | None, desc: bool, ranked: bool) -> tuple[str, str, list]:
    d = " DESC" if desc else ""
    if not sort:
        return ("", "h.rank" + d + ", c.number, c.batch", []) if ranked else ("", f"c.number{d}, c.batch{d}", [])
    if sort == "score" and ranked:
        return "", f"h.score IS NULL, h.score{' ASC' if desc else ' DESC'}, h.rank", []
    if sort == "rank" and ranked:
        return "", "h.rank" + d, []
    if sort in SORTS:
        return "", SORTS[sort].format(d=d) + ", c.number, c.batch", []
    f = conn.execute("SELECT id, type FROM fields WHERE name = ?", (sort,)).fetchone()
    if f is None:
        raise DatabaseError(f"Cannot sort by {sort}: there is no such column.", 422)
    col = "txt" if fieldsmod.stores_text(f["type"]) else "num"
    join = "LEFT JOIN field_values s ON s.compound = c.id AND s.field = ?"
    return join, f"s.{col} IS NULL, s.{col}{' COLLATE NOCASE' if col == 'txt' else ''}{d}, c.number, c.batch", [f["id"]]


def page(db: store.Database, hitlist: int | None = None, offset: int = 0, limit: int = 100, sort: str | None = None, desc: bool = False) -> dict:
    offset = max(0, int(offset or 0))
    limit = max(1, min(MAX_LIMIT, int(limit or 100)))
    with store.reading(db):
        conn = db.conn
        ranked = hitlist is not None
        join, order, params = _order(conn, sort, desc, ranked)
        if ranked:
            if conn.execute("SELECT 1 FROM hitlists WHERE id = ?", (hitlist,)).fetchone() is None:
                raise DatabaseError(f"There is no hit list {hitlist}.", 404)
            total = conn.execute("SELECT count(*) FROM hitlist_items WHERE hitlist = ?", (hitlist,)).fetchone()[0]
            scored = conn.execute("SELECT 1 FROM hitlist_items WHERE hitlist = ? AND score IS NOT NULL LIMIT 1", (hitlist,)).fetchone() is not None
            found = conn.execute(f"SELECT c.id, h.score FROM hitlist_items h JOIN compounds c ON c.id = h.compound {join} WHERE h.hitlist = ? "
                                 f"ORDER BY {order} LIMIT ? OFFSET ?", (*params, hitlist, limit, offset)).fetchall()
            ids = [r["id"] for r in found]
            out = rows_in(conn, ids, {r["id"]: r["score"] for r in found} if scored else None)
        else:
            total = conn.execute("SELECT count(*) FROM compounds").fetchone()[0]
            ids = [r[0] for r in conn.execute(f"SELECT c.id FROM compounds c {join} ORDER BY {order} LIMIT ? OFFSET ?", (*params, limit, offset))]
            out = rows_in(conn, ids)
    return {"total": total, "offset": offset, "rows": out}


def _structure(structure: object) -> dict:
    if isinstance(structure, str) and structure.strip():
        return {"molfile": structure} if "\n" in structure else {"smiles": structure.strip()}
    if isinstance(structure, dict) and (isinstance(structure.get("molfile"), str) or isinstance(structure.get("smiles"), str)):
        return structure
    raise DatabaseError("Give the structure as {smiles} or {molfile}.", 422)


def register(structure: object) -> dict:
    try:
        return register_values(_structure(structure))
    except StructureError as exc:
        raise DatabaseError(str(exc), 422)
    except DatabaseError:
        raise
    except Exception as exc:
        raise DatabaseError(f"RDKit could not register this structure: {exc}", 422)


def duplicate_ids(conn: sqlite3.Connection, reg: dict, rules: dict, exclude: int | None = None) -> list[int]:
    strip = rules.get("salts") == "strip"
    key = reg["parent_key"] if strip else reg["inchikey"]
    if not key:
        return []
    if rules.get("stereo") == "ignore":
        block = key.split("-")[0]
        if strip:
            sql, params = "parent_key >= ? AND parent_key < ?", [block + "-", block + "."]
        else:
            sql, params = "skeleton = ?", [block]
    else:
        sql, params = ("parent_key = ?" if strip else "inchikey = ?"), [key]
    if exclude is not None:
        sql += " AND id != ?"
        params.append(exclude)
    return [r[0] for r in conn.execute(f"SELECT id FROM compounds WHERE {sql} ORDER BY number, batch", params)]


def prepare_values(conn: sqlite3.Connection, values: object, allow_computed: bool = False) -> list[tuple[dict, float | None, str | None]]:
    if values is None:
        return []
    if not isinstance(values, dict):
        raise DatabaseError("values must be an object of field name to value.", 422)
    by_name = {f["name"]: f for f in fieldsmod.all_fields(conn)}
    out = []
    for name, value in values.items():
        f = by_name.get(name)
        if f is None:
            raise DatabaseError(f"This database has no field named {name}.", 404)
        if f["type"] == "computed" and not allow_computed:
            raise DatabaseError(f"{f['label']} is computed from the structure, so it cannot be written.", 422)
        num, txt = fieldsmod.coerce(f, value)
        if f["type"] == "link" and txt and conn.execute("SELECT 1 FROM compounds WHERE uid = ?", (txt,)).fetchone() is None:
            raise DatabaseError(f"{f['label']}: there is no record {txt} to link to.", 422)
        if f["type"] in ("image", "file") and num is not None and conn.execute("SELECT 1 FROM attachments WHERE id = ?", (int(num),)).fetchone() is None:
            raise DatabaseError(f"{f['label']}: there is no attachment {int(num)}.", 422)
        out.append((f, num, txt))
    return out


def write_values(conn: sqlite3.Connection, cid: int, prepared: list[tuple[dict, float | None, str | None]]) -> None:
    for f, num, txt in prepared:
        if num is None and txt is None:
            conn.execute("DELETE FROM field_values WHERE compound = ? AND field = ?", (cid, f["id"]))
        else:
            conn.execute("INSERT OR REPLACE INTO field_values (compound, field, num, txt) VALUES (?, ?, ?, ?)", (cid, f["id"], num, txt))


def insert(db: store.Database, conn: sqlite3.Connection, reg: dict, prepared: list, batch_of: int | None = None, now: float | None = None) -> tuple[int, str]:
    now = now or time.time()
    if batch_of is not None:
        base = conn.execute("SELECT uid, number, parent FROM compounds WHERE id = ?", (batch_of,)).fetchone()
        number = base["number"]
        batch = conn.execute("SELECT max(batch) FROM compounds WHERE number = ?", (number,)).fetchone()[0] + 1
        parent = base["parent"] or base["uid"]
    else:
        number, batch, parent = store.next_number(db), 1, None
    uid = store.new_id("c")
    while conn.execute("SELECT 1 FROM compounds WHERE uid = ?", (uid,)).fetchone():
        uid = store.new_id("c")
    cur = conn.execute(
        f"INSERT INTO compounds (uid, number, batch, parent, {', '.join(REG_COLUMNS)}, created, modified) "
        f"VALUES (?, ?, ?, ?, {', '.join('?' * len(REG_COLUMNS))}, ?, ?)",
        (uid, number, batch, parent, *[reg[k] for k in REG_COLUMNS], now, now))
    cid = cur.lastrowid
    write_values(conn, cid, prepared)
    computed.write(conn, cid, reg["molfile"], computed.computed_fields(conn))
    return cid, uid


def add(db: store.Database, structure: object, values: dict | None = None, on_duplicate: str | None = None, actor: str = "person") -> dict:
    db.writable()
    if on_duplicate is not None and on_duplicate not in ON_DUPLICATE:
        raise DatabaseError(f"on_duplicate must be one of {', '.join(ON_DUPLICATE)}.", 422)
    reg = register(structure)
    rules = db.rules()
    choice = on_duplicate or rules["on_duplicate"]
    with store.writing(db) as conn:
        prepared = prepare_values(conn, values)
        dups = duplicate_ids(conn, reg, rules)
        if dups and choice == "ask":
            raise DuplicateError(rows_in(conn, dups))
        if dups and choice == "existing":
            found = record_in(conn, conn.execute("SELECT uid FROM compounds WHERE id = ?", (dups[0],)).fetchone()[0])
            return {**found, "existing": True}
        cid, uid = insert(db, conn, reg, prepared, dups[0] if dups and choice == "batch" else None)
        store.audit(db, actor, "record-add", uid, {"smiles": reg["smiles"], "duplicate": choice if dups else None})
        made = record_in(conn, uid)
    store.notify(db, "records", [uid])
    return made


def update(db: store.Database, uid: str, structure: object = None, values: dict | None = None, actor: str = "person") -> dict:
    db.writable()
    reg = register(structure) if structure is not None else None
    with store.writing(db) as conn:
        row = _id_of(conn, uid)
        prepared = prepare_values(conn, values)
        now = time.time()
        if reg is not None:
            conn.execute(f"UPDATE compounds SET {', '.join(f'{k} = ?' for k in REG_COLUMNS)}, modified = ? WHERE id = ?",
                         (*[reg[k] for k in REG_COLUMNS], now, row["id"]))
            conn.execute("DELETE FROM thumbs WHERE compound = ?", (row["id"],))
            computed.write(conn, row["id"], reg["molfile"], computed.computed_fields(conn))
        if prepared:
            write_values(conn, row["id"], prepared)
            conn.execute("UPDATE compounds SET modified = ? WHERE id = ?", (now, row["id"]))
        detail = {"structure": reg["smiles"] if reg else None, "fields": [f["name"] for f, _, _ in prepared]}
        store.audit(db, actor, "record-update", uid, detail)
        made = record_in(conn, uid)
    store.notify(db, "records", [uid])
    return made


def delete(db: store.Database, uids: list[str], actor: str = "person") -> int:
    if not isinstance(uids, list) or not all(isinstance(u, str) for u in uids):
        raise DatabaseError("uids must be a list of record ids.", 422)
    gone: list[str] = []
    with store.writing(db) as conn:
        for k in range(0, len(uids), CHUNK):
            part = uids[k:k + CHUNK]
            marks = ",".join("?" * len(part))
            found = [r[0] for r in conn.execute(f"SELECT uid FROM compounds WHERE uid IN ({marks})", part)]
            conn.execute(f"DELETE FROM compounds WHERE uid IN ({marks})", part)
            gone.extend(found)
        if gone:
            store.audit(db, actor, "record-delete", gone[0] if len(gone) == 1 else None, {"count": len(gone), "uids": gone[:100]})
    if gone:
        store.notify(db, "records", gone)
    return len(gone)
