import rdkit

from app.core.native import ANDROID_NOTE, available
from app.services.database.store import Database, DatabaseError

ENGINE = f"RDKit {rdkit.__version__}" if available("rdkit") else f"RDKit ({ANDROID_NOTE})"
BUILTINS = {
    "number": ("Number", None, None),
    "batch": ("Batch", None, None),
    "mw": ("Molecular weight", "g/mol", f"average mass from IUPAC atomic weights ({ENGINE} periodic table)"),
    "exact_mass": ("Exact mass", "Da", f"monoisotopic mass from the most common isotopes ({ENGINE} periodic table)"),
    "heavy_atoms": ("Heavy atoms", None, f"heavy atom count ({ENGINE})"),
    "created": ("Created", None, None),
    "modified": ("Modified", None, None),
}
NUMERIC_TYPES = frozenset({"integer", "real", "datetime", "boolean", "computed"})
TEXT_BUILTINS = frozenset({"uid", "smiles", "formula", "inchikey", "structure"})


def _axis(db: Database, name: str) -> dict:
    if not isinstance(name, str) or not name.strip():
        raise DatabaseError("Give x, a numeric field or one of number, batch, mw, exact_mass, heavy_atoms, created, modified.", 422)
    name = name.strip()
    if name in BUILTINS:
        label, unit, method = BUILTINS[name]
        return {"name": name, "builtin": True, "label": label, "unit": unit, "method": method, "type": "datetime" if name in ("created", "modified") else "real"}
    if name in TEXT_BUILTINS:
        raise DatabaseError(f"{name} is text, which has no numbers to plot.", 422)
    with db.lock:
        r = db.conn.execute("SELECT id, name, label, type, unit, computed FROM fields WHERE name = ?", (name,)).fetchone()
    if r is None:
        raise DatabaseError(f"There is no field {name!r} to plot.", 404)
    if r[3] not in NUMERIC_TYPES:
        raise DatabaseError(f"Field {name!r} holds {r[3]}, which has no numbers to plot.", 422)
    method = f"computed descriptor {r[5]} (the analysis property service, {ENGINE})" if r[3] == "computed" and r[5] else None
    return {"name": name, "builtin": False, "id": r[0], "label": r[2] or name, "unit": r[4], "method": method, "type": r[3]}


def _values(db: Database, axis: dict) -> dict[int, float]:
    with db.lock:
        if axis["builtin"]:
            rows = db.conn.execute(f"SELECT id, {axis['name']} FROM compounds WHERE {axis['name']} IS NOT NULL").fetchall()
        else:
            rows = db.conn.execute("SELECT compound, num FROM field_values WHERE field = ? AND num IS NOT NULL", (axis["id"],)).fetchall()
    return {r[0]: float(r[1]) for r in rows if isinstance(r[1], (int, float))}


def _base(db: Database, hitlist: int | None) -> list[tuple[int, str]]:
    with db.lock:
        if hitlist is None:
            return db.conn.execute("SELECT id, uid FROM compounds ORDER BY number, batch").fetchall()
        if db.conn.execute("SELECT 1 FROM hitlists WHERE id = ?", (hitlist,)).fetchone() is None:
            raise DatabaseError(f"There is no hit list {hitlist} in this database.", 404)
        return db.conn.execute("SELECT c.id, c.uid FROM hitlist_items i JOIN compounds c ON c.id = i.compound WHERE i.hitlist = ? ORDER BY i.rank",
                               (hitlist,)).fetchall()


def _label(axis: dict) -> str:
    return f"{axis['label']} ({axis['unit']})" if axis.get("unit") else axis["label"]


def points(db: Database, x: str, y: str | None = None, hitlist: int | None = None) -> dict:
    from app.services.database import hitlists
    hitlists._scratch(db)
    ax = _axis(db, x)
    ay = _axis(db, y) if y else None
    base = _base(db, int(hitlist) if hitlist is not None else None)
    xs = _values(db, ax)
    ys = _values(db, ay) if ay else None
    out = []
    missing = 0
    for cid, uid in base:
        vx = xs.get(cid)
        if ys is None:
            if vx is None:
                missing += 1
                continue
            out.append([uid, vx])
            continue
        vy = ys.get(cid)
        if vx is None or vy is None:
            missing += 1
            continue
        out.append([uid, vx, vy])
    return {"points": out, "x_label": _label(ax), "y_label": _label(ay) if ay else None, "missing": missing,
            "x_type": ax["type"], "y_type": ay["type"] if ay else None,
            "methods": {k: v for k, v in (("x", ax["method"]), ("y", ay["method"] if ay else None)) if v}}
