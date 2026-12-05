import json
import sqlite3

from app.services.database import fields as fieldsmod
from app.services.database import store
from app.services.database.store import DatabaseError

WIDTH = 600.0
MARGIN = 20.0
GAP = 8.0
LABEL_W = 130.0
ROW_H = 24.0
STYLES = ("single", "double", "card", "custom")
KINDS = ("structure", "field", "label", "frame", "picture", "check", "button", "subform")
NAMES = {"single": "Single column", "double": "Two columns", "card": "Card"}
BUILTINS = (("number", "Number"), ("formula", "Formula"), ("mw", "Molecular weight"))
TALL = {"richtext": 72.0, "structure": 120.0, "reaction": 120.0, "image": 120.0, "multichoice": 48.0}


def _height(ftype: str) -> float:
    return TALL.get(ftype, ROW_H)


def _item(kind: str, x: float, y: float, w: float, h: float, **extra) -> dict:
    return {"kind": kind, **extra, "x": round(x, 1), "y": round(y, 1), "w": round(w, 1), "h": round(h, 1)}


def _entries(field_list: list[dict]) -> list[tuple[str, str, str]]:
    out = [(name, label, "builtin") for name, label in BUILTINS]
    for f in field_list:
        if f["hidden"]:
            continue
        kind = "check" if f["type"] == "boolean" else "subform" if f["type"] == "link" else "field"
        out.append((f["name"], f["label"], f["type"] if kind == "field" else kind))
    return out


def _column(entries: list[tuple[str, str, str]], x: float, y: float, w: float) -> tuple[list[dict], float]:
    items = []
    for name, label, ftype in entries:
        h = _height(ftype)
        if ftype == "check":
            items.append(_item("check", x + LABEL_W, y, w - LABEL_W, ROW_H, field=name, label=label))
        else:
            kind = "subform" if ftype == "subform" else "field"
            items.append(_item(kind, x + LABEL_W, y, w - LABEL_W, h, field=name, label=label))
        items.append(_item("label", x, y, LABEL_W - GAP, ROW_H, field=name, label=label))
        y += max(h, ROW_H) + GAP
    return items, y


def layout(style: str, field_list: list[dict], title: str = "") -> list[dict]:
    entries = _entries(field_list)
    inner = WIDTH - 2 * MARGIN
    items = [_item("label", MARGIN, MARGIN, inner, 28.0, label=title or "Record")]
    top = MARGIN + 28.0 + GAP * 2
    if style == "card":
        side = 220.0
        items.append(_item("structure", MARGIN, top, side, side))
        right_x = MARGIN + side + GAP * 2
        right_w = WIDTH - MARGIN - right_x
        fit, y = [], top
        rest = list(entries)
        while rest and y + max(_height(rest[0][2]), ROW_H) <= top + side:
            fit.append(rest.pop(0))
            y += max(_height(fit[-1][2]), ROW_H) + GAP
        placed, _ = _column(fit, right_x, top, right_w)
        items += placed
        y = top + side + GAP * 2
        half = (inner - GAP * 2) / 2
        left, right = rest[0::2], rest[1::2]
        a, _ = _column(left, MARGIN, y, half)
        b, _ = _column(right, MARGIN + half + GAP * 2, y, half)
        items += a + b
        return items
    items.append(_item("structure", MARGIN, top, inner if style == "single" else 300.0, 200.0))
    y = top + 200.0 + GAP * 2
    if style == "single":
        placed, _ = _column(entries, MARGIN, y, inner)
        return items + placed
    half = (inner - GAP * 2) / 2
    split = (len(entries) + 1) // 2
    a, _ = _column(entries[:split], MARGIN, y, half)
    b, _ = _column(entries[split:], MARGIN + half + GAP * 2, y, half)
    return items + a + b


def overlaps(items: list[dict]) -> list[tuple[int, int]]:
    out = []
    for i, p in enumerate(items):
        for j in range(i + 1, len(items)):
            q = items[j]
            if p["x"] < q["x"] + q["w"] and q["x"] < p["x"] + p["w"] and p["y"] < q["y"] + q["h"] and q["y"] < p["y"] + p["h"]:
                out.append((i, j))
    return out


def as_dict(row: sqlite3.Row) -> dict:
    try:
        items = json.loads(row["layout"])
    except ValueError:
        items = []
    return {"id": row["id"], "name": row["name"], "style": row["style"], "is_default": bool(row["is_default"]), "items": items if isinstance(items, list) else []}


def all_forms(conn: sqlite3.Connection) -> list[dict]:
    return [as_dict(r) for r in conn.execute("SELECT * FROM forms ORDER BY is_default DESC, id")]


def _insert(conn: sqlite3.Connection, style: str, name: str | None, title: str) -> dict:
    items = layout(style, fieldsmod.all_fields(conn), title)
    conn.execute("UPDATE forms SET is_default = 0")
    cur = conn.execute("INSERT INTO forms (name, style, layout, is_default) VALUES (?, ?, ?, 1)",
                       ((name or "").strip() or NAMES[style], style, json.dumps(items, separators=(",", ":"))))
    return as_dict(conn.execute("SELECT * FROM forms WHERE id = ?", (cur.lastrowid,)).fetchone())


def listing(db: store.Database) -> list[dict]:
    with store.reading(db):
        found = all_forms(db.conn)
    if found or db.readonly:
        return found
    with store.writing(db) as conn:
        if not conn.execute("SELECT 1 FROM forms LIMIT 1").fetchone():
            _insert(conn, "single", None, db.meta("title") or "")
        found = all_forms(conn)
    return found


def generate(db: store.Database, style: str, name: str | None = None, actor: str = "person") -> dict:
    if style not in NAMES:
        raise DatabaseError("style must be single, double or card.", 422)
    with store.writing(db) as conn:
        made = _insert(conn, style, name, db.meta("title") or "")
        store.audit(db, actor, "form-generate", None, {"form": made["id"], "style": style})
    store.notify(db, "forms")
    return made


def _clean_items(raw: object) -> list[dict]:
    if not isinstance(raw, list):
        raise DatabaseError("items must be a list.", 422)
    out = []
    for n, it in enumerate(raw):
        if not isinstance(it, dict) or it.get("kind") not in KINDS:
            raise DatabaseError(f"Item {n + 1} needs a kind: one of {', '.join(KINDS)}.", 422)
        geo = {}
        for k in ("x", "y", "w", "h"):
            v = it.get(k)
            if not isinstance(v, (int, float)) or isinstance(v, bool) or v != v or abs(v) > 1e6:
                raise DatabaseError(f"Item {n + 1} needs a number for {k}.", 422)
            geo[k] = float(v)
        if geo["w"] < 0 or geo["h"] < 0:
            raise DatabaseError(f"Item {n + 1} has a negative size.", 422)
        item = {"kind": it["kind"], **{k: str(it[k]) for k in ("field", "label", "action") if isinstance(it.get(k), str)}, **geo}
        if it["kind"] in ("field", "check", "subform") and not item.get("field"):
            raise DatabaseError(f"Item {n + 1} ({it['kind']}) names its field.", 422)
        out.append(item)
    return out


def put(db: store.Database, form_id: int, form: dict, actor: str = "person") -> dict:
    if not isinstance(form, dict):
        raise DatabaseError("Send the form as an object.", 422)
    style = form.get("style", "custom")
    if style not in STYLES:
        raise DatabaseError(f"style must be one of {', '.join(STYLES)}.", 422)
    items = _clean_items(form.get("items", []))
    with store.writing(db) as conn:
        row = conn.execute("SELECT * FROM forms WHERE id = ?", (form_id,)).fetchone()
        if row is None:
            raise DatabaseError(f"There is no form {form_id}.", 404)
        name = form.get("name") if isinstance(form.get("name"), str) and form.get("name").strip() else row["name"]
        if form.get("is_default") is True:
            conn.execute("UPDATE forms SET is_default = 0")
        default = 1 if form.get("is_default") is True else row["is_default"]
        conn.execute("UPDATE forms SET name = ?, style = ?, layout = ?, is_default = ? WHERE id = ?",
                     (name.strip(), style, json.dumps(items, separators=(",", ":")), default, form_id))
        store.audit(db, actor, "form-save", None, {"form": form_id})
        made = as_dict(conn.execute("SELECT * FROM forms WHERE id = ?", (form_id,)).fetchone())
    store.notify(db, "forms")
    return made


def refresh(conn: sqlite3.Connection, title: str) -> int:
    field_list = fieldsmod.all_fields(conn)
    found = conn.execute("SELECT id, style FROM forms WHERE style IN ('single', 'double', 'card')").fetchall()
    for row in found:
        conn.execute("UPDATE forms SET layout = ? WHERE id = ?", (json.dumps(layout(row["style"], field_list, title), separators=(",", ":")), row["id"]))
    return len(found)


def drop_field(conn: sqlite3.Connection, name: str) -> None:
    for row in conn.execute("SELECT id, layout FROM forms").fetchall():
        try:
            items = json.loads(row["layout"])
        except ValueError:
            continue
        kept = [it for it in items if not (isinstance(it, dict) and it.get("field") == name)]
        if len(kept) != len(items):
            conn.execute("UPDATE forms SET layout = ? WHERE id = ?", (json.dumps(kept, separators=(",", ":")), row["id"]))
