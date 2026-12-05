from rdkit import rdBase

from app.services.chem import props
from app.services.database import store
from app.services.database.chem import mol_from

DESCRIPTORS = {
    "clogp": "clogp",
    "tpsa": "tpsa",
    "hbd": "hbd",
    "hba": "hba",
    "rotatable": "rotatable_bonds",
    "rings": "rings",
    "aromatic_rings": "aromatic_rings",
    "fsp3": "fraction_csp3",
    "mr": "mr",
    "charge": "formal_charge",
}
_ROWS = {row[0]: row for row in props.ROWS}
BATCH = 300


def label(key: str) -> str:
    return _ROWS[DESCRIPTORS[key]][1]


def unit(key: str) -> str:
    return _ROWS[DESCRIPTORS[key]][2]


def method(key: str) -> str:
    row = _ROWS[DESCRIPTORS[key]]
    return f"{row[3]}, {row[4]} (RDKit {rdBase.rdkitVersion})"


def catalogue() -> list[dict]:
    return [{"key": k, "label": label(k), "unit": unit(k), "method": method(k)} for k in DESCRIPTORS]


def values(molfile: str, keys: list[str]) -> dict[str, float | None]:
    wanted = [k for k in keys if k in DESCRIPTORS]
    if not wanted:
        return {}
    try:
        measured, _notes = props.measure(mol_from({"molfile": molfile}))
    except Exception:
        return {k: None for k in wanted}
    out: dict[str, float | None] = {}
    for k in wanted:
        v = measured.get(DESCRIPTORS[k])
        out[k] = float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None
    return out


def computed_fields(conn) -> list[tuple[int, str]]:
    return [(r["id"], r["computed"]) for r in conn.execute("SELECT id, computed FROM fields WHERE type = 'computed' AND computed IS NOT NULL")]


def write(conn, compound: int, molfile: str, fields: list[tuple[int, str]]) -> None:
    if not fields:
        return
    found = values(molfile, [key for _, key in fields])
    for fid, key in fields:
        v = found.get(key)
        if v is None:
            conn.execute("DELETE FROM field_values WHERE compound = ? AND field = ?", (compound, fid))
        else:
            conn.execute("INSERT OR REPLACE INTO field_values (compound, field, num, txt) VALUES (?, ?, ?, NULL)", (compound, fid, v))


def fill(db: store.Database, field_ids: list[int] | None = None) -> int:
    with store.reading(db):
        fields = [f for f in computed_fields(db.conn) if field_ids is None or f[0] in field_ids]
    if not fields:
        return 0
    last, done = 0, 0
    while True:
        with store.reading(db):
            rows = db.conn.execute("SELECT id, molfile FROM compounds WHERE id > ? ORDER BY id LIMIT ?", (last, BATCH)).fetchall()
        if not rows:
            break
        found = [(r["id"], values(r["molfile"], [key for _, key in fields])) for r in rows]
        with store.writing(db) as conn:
            for cid, vals in found:
                for fid, key in fields:
                    v = vals.get(key)
                    if v is None:
                        conn.execute("DELETE FROM field_values WHERE compound = ? AND field = ?", (cid, fid))
                    else:
                        conn.execute("INSERT OR REPLACE INTO field_values (compound, field, num, txt) VALUES (?, ?, ?, NULL)", (cid, fid, v))
        done += len(rows)
        last = rows[-1]["id"]
    if done:
        store.notify(db, "records")
    return done
