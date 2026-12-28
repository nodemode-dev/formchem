import json
import re
import sqlite3
from datetime import datetime, timezone

from app.services.database import computed, schema, store
from app.services.database.store import DatabaseError

NAME_RE = re.compile(r"^[a-z][a-z0-9_]{0,63}$")
TEXT_TYPES = frozenset({"text", "richtext", "choice", "multichoice", "structure", "reaction", "link"})
VIEW_BUILTINS = ("uid", "number", "batch", "smiles", "formula", "mw")
EDITABLE = ("label", "unit", "digits", "choices", "position", "width", "hidden", "type", "computed")
_TRUE = {"true", "yes", "y", "1", "t", "on"}
_FALSE = {"false", "no", "n", "0", "f", "off"}
CODE = re.compile(r"[+-]?(0\d+|\d{16,})")
GROUPED = re.compile(r"[+-]?[1-9]\d{0,2}(,\d{3})+(\.\d+)?")
COMMA_NUMBER = re.compile(r"[+-]?\d+,\d+([eE][+-]?\d+)?")


def stores_text(ftype: str) -> bool:
    return ftype in TEXT_TYPES


def as_dict(row: sqlite3.Row) -> dict:
    out = {
        "id": row["id"],
        "name": row["name"],
        "label": row["label"],
        "type": row["type"],
        "unit": row["unit"],
        "digits": row["digits"],
        "choices": json.loads(row["choices"]) if row["choices"] else None,
        "computed": row["computed"],
        "position": row["position"],
        "width": row["width"],
        "hidden": bool(row["hidden"]),
    }
    if row["type"] == "computed" and row["computed"] in computed.DESCRIPTORS:
        out["method"] = computed.method(row["computed"])
    return out


def all_fields(conn: sqlite3.Connection) -> list[dict]:
    return [as_dict(r) for r in conn.execute("SELECT * FROM fields ORDER BY position, id")]


def find(conn: sqlite3.Connection, name: str) -> dict:
    row = conn.execute("SELECT * FROM fields WHERE name = ?", (name,)).fetchone()
    if row is None:
        raise DatabaseError(f"This database has no field named {name}.", 404)
    return as_dict(row)


def slug(label: str, taken: set[str]) -> str:
    base = re.sub(r"[^a-z0-9]+", "_", label.lower()).strip("_")
    if not base or not base[0].isalpha():
        base = f"f_{base}" if base else "field"
    base = base[:56]
    name, n = base, 2
    while name in taken or name in schema.RESERVED:
        name = f"{base}_{n}"
        n += 1
    return name


def _choices(value: object) -> list[str] | None:
    if value is None:
        return None
    if not isinstance(value, list) or not all(isinstance(c, str) for c in value):
        raise DatabaseError("choices must be a list of text values.", 422)
    seen = list(dict.fromkeys(c.strip() for c in value if c.strip()))
    return seen or None


def _check_spec(spec: dict, ftype: str) -> None:
    if ftype not in schema.FIELD_TYPES:
        raise DatabaseError(f"type must be one of {', '.join(schema.FIELD_TYPES)}.", 422)
    if ftype == "computed" and spec.get("computed") not in computed.DESCRIPTORS:
        raise DatabaseError(f"A computed field names its descriptor: one of {', '.join(computed.DESCRIPTORS)}.", 422)
    if ftype in ("choice", "multichoice") and not spec.get("choices"):
        raise DatabaseError("A choice field needs its list of choices.", 422)
    digits = spec.get("digits")
    if digits is not None and (not isinstance(digits, int) or isinstance(digits, bool) or not 1 <= digits <= 15):
        raise DatabaseError("digits must be a whole number from 1 to 15.", 422)
    width = spec.get("width")
    if width is not None and (not isinstance(width, (int, float)) or isinstance(width, bool) or not 16 <= width <= 2000):
        raise DatabaseError("width must be a number of pixels from 16 to 2000.", 422)


def renumber(conn: sqlite3.Connection, moved: int | None = None, to: int | None = None) -> None:
    ids = [r[0] for r in conn.execute("SELECT id FROM fields ORDER BY position, id")]
    if moved is not None and moved in ids:
        ids.remove(moved)
        ids.insert(max(0, min(len(ids), to if to is not None else len(ids))), moved)
    for pos, fid in enumerate(ids):
        conn.execute("UPDATE fields SET position = ? WHERE id = ?", (pos, fid))


def _quoted(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def rebuild_view(conn: sqlite3.Connection) -> None:
    used = {b.lower() for b in VIEW_BUILTINS}
    cols = [f"c.{b} AS {b}" for b in VIEW_BUILTINS]
    for f in conn.execute("SELECT id, name, label, type FROM fields ORDER BY position, id").fetchall():
        label = (f["label"] or f["name"]).strip() or f["name"]
        if label.lower() in used:
            label = f"{label} ({f['name']})"
        used.add(label.lower())
        col = "v.txt" if stores_text(f["type"]) else "v.num"
        if f["type"] == "datetime":
            col = "datetime(v.num, 'unixepoch')"
        elif f["type"] in ("integer", "boolean", "image", "file"):
            col = "CAST(v.num AS INTEGER)"
        cols.append(f"(SELECT {col} FROM field_values v WHERE v.compound = c.id AND v.field = {int(f['id'])}) AS {_quoted(label)}")
    conn.execute("DROP VIEW IF EXISTS records")
    conn.execute(f"CREATE VIEW records AS SELECT {', '.join(cols)} FROM compounds c ORDER BY c.number, c.batch")


def ensure_view(db: store.Database) -> None:
    if db.readonly:
        return
    with store.writing(db) as conn:
        rebuild_view(conn)


def create(conn: sqlite3.Connection, spec: dict) -> dict:
    label = spec.get("label") if isinstance(spec.get("label"), str) else ""
    name = spec.get("name") if isinstance(spec.get("name"), str) else ""
    taken = {r[0] for r in conn.execute("SELECT name FROM fields")}
    if not name and not label.strip() and spec.get("type") == "computed" and spec.get("computed") in computed.DESCRIPTORS:
        label = computed.label(spec["computed"])
    if not name:
        if not label.strip():
            raise DatabaseError("A new field needs a label or a name.", 422)
        name = slug(label, taken)
    if not NAME_RE.match(name):
        raise DatabaseError("A field name starts with a lower-case letter and has only a-z, 0-9 and _ (64 at most).", 422)
    if name in schema.RESERVED:
        raise DatabaseError(f"{name} is a built-in column, so it cannot be a field name.", 422)
    if name in taken:
        raise DatabaseError(f"There is already a field named {name}.", 409)
    ftype = spec.get("type") or "text"
    spec = {**spec, "choices": _choices(spec.get("choices"))}
    _check_spec(spec, ftype)
    unit = spec.get("unit")
    if ftype == "computed" and not unit:
        unit = computed.unit(spec["computed"]) or None
    if not label.strip():
        label = computed.label(spec["computed"]) if ftype == "computed" else name
    count = conn.execute("SELECT count(*) FROM fields").fetchone()[0]
    position = spec.get("position")
    cur = conn.execute(
        "INSERT INTO fields (name, label, type, unit, digits, choices, computed, position, width, hidden) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (name, label.strip(), ftype, unit if isinstance(unit, str) and unit else None, spec.get("digits"),
         json.dumps(spec["choices"]) if spec["choices"] else None, spec.get("computed") if ftype == "computed" else None,
         count, spec.get("width"), 1 if spec.get("hidden") else 0))
    fid = cur.lastrowid
    if isinstance(position, int) and not isinstance(position, bool):
        renumber(conn, fid, position)
    return as_dict(conn.execute("SELECT * FROM fields WHERE id = ?", (fid,)).fetchone())


def add(db: store.Database, spec: dict, actor: str = "person") -> dict:
    if not isinstance(spec, dict):
        raise DatabaseError("Send the field as an object.", 422)
    with store.writing(db) as conn:
        made = create(conn, spec)
        rebuild_view(conn)
        _relayout(db, conn)
        store.audit(db, actor, "field-add", None, {"field": made["name"], "type": made["type"]})
    if made["type"] == "computed":
        computed.fill(db, [made["id"]])
    store.notify(db, "fields")
    store.notify(db, "forms")
    return made


def _relayout(db: store.Database, conn: sqlite3.Connection) -> None:
    from app.services.database import forms
    forms.refresh(conn, db.meta("title") or "")


def _convert_values(conn: sqlite3.Connection, fid: int, old: str, new: str) -> None:
    if stores_text(old) == stores_text(new):
        return
    if stores_text(new):
        conn.execute("UPDATE field_values SET txt = CASE WHEN num = CAST(num AS INTEGER) THEN CAST(CAST(num AS INTEGER) AS TEXT) ELSE CAST(num AS TEXT) END, num = NULL WHERE field = ?", (fid,))
        return
    for row in conn.execute("SELECT compound, txt FROM field_values WHERE field = ?", (fid,)).fetchall():
        try:
            num, _ = coerce({"type": new, "name": "", "label": "", "choices": None}, row["txt"], text=True)
        except DatabaseError:
            num = None
        if num is None:
            conn.execute("DELETE FROM field_values WHERE compound = ? AND field = ?", (row["compound"], fid))
        else:
            conn.execute("UPDATE field_values SET num = ?, txt = NULL WHERE compound = ? AND field = ?", (num, row["compound"], fid))


def change(db: store.Database, name: str, patch: dict, actor: str = "person") -> dict:
    if not isinstance(patch, dict):
        raise DatabaseError("Send the changes as an object.", 422)
    unknown = [k for k in patch if k not in EDITABLE and k not in ("id", "name")]
    if unknown:
        raise DatabaseError(f"{unknown[0]} cannot be changed; a field's name never changes.", 422)
    refill = False
    with store.writing(db) as conn:
        old = find(conn, name)
        merged = {**old, **{k: v for k, v in patch.items() if k in EDITABLE}}
        if "choices" in patch:
            merged["choices"] = _choices(patch["choices"])
        _check_spec(merged, merged["type"])
        label = merged["label"].strip() if isinstance(merged["label"], str) and merged["label"].strip() else old["label"]
        if merged["type"] != old["type"]:
            if old["type"] == "computed" or merged["type"] == "computed":
                conn.execute("DELETE FROM field_values WHERE field = ?", (old["id"],))
            else:
                _convert_values(conn, old["id"], old["type"], merged["type"])
        refill = merged["type"] == "computed" and (old["type"] != "computed" or merged["computed"] != old["computed"])
        conn.execute(
            "UPDATE fields SET label = ?, type = ?, unit = ?, digits = ?, choices = ?, computed = ?, width = ?, hidden = ? WHERE id = ?",
            (label, merged["type"], merged["unit"] or None, merged["digits"], json.dumps(merged["choices"]) if merged["choices"] else None,
             merged["computed"] if merged["type"] == "computed" else None, merged["width"], 1 if merged["hidden"] else 0, old["id"]))
        if "position" in patch and isinstance(patch["position"], int) and not isinstance(patch["position"], bool):
            renumber(conn, old["id"], patch["position"])
        rebuild_view(conn)
        relaid = bool(set(patch) & {"label", "position", "hidden", "type"})
        if relaid:
            _relayout(db, conn)
        store.audit(db, actor, "field-change", None, {"field": name, "changed": sorted(k for k in patch if k in EDITABLE)})
        made = find(conn, name)
    if refill:
        computed.fill(db, [made["id"]])
    store.notify(db, "fields")
    if relaid:
        store.notify(db, "forms")
    return made


def delete(db: store.Database, name: str, actor: str = "person") -> str:
    from app.services.database import forms
    with store.writing(db) as conn:
        old = find(conn, name)
        conn.execute("DELETE FROM fields WHERE id = ?", (old["id"],))
        renumber(conn)
        forms.drop_field(conn, name)
        rebuild_view(conn)
        _relayout(db, conn)
        store.audit(db, actor, "field-delete", None, {"field": name})
    store.notify(db, "fields")
    store.notify(db, "forms")
    return name


def _number(value: object, text: bool) -> float:
    if isinstance(value, bool):
        return 1.0 if value else 0.0
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str) and value.strip():
        s = value.strip()
        if text and "," in s:
            if GROUPED.fullmatch(s):
                s = s.replace(",", "")
            elif COMMA_NUMBER.fullmatch(s):
                s = s.replace(",", ".")
            else:
                raise ValueError("not a number")
        return float(s)
    raise ValueError("not a number")


def _when(value: object) -> float:
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return float(value)
    if isinstance(value, str) and value.strip():
        s = value.strip()
        try:
            return float(s)
        except ValueError:
            pass
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.timestamp()
    raise ValueError("not a date")


def coerce(field: dict, value: object, text: bool = False) -> tuple[float | None, str | None]:
    ftype, label = field["type"], field.get("label") or field.get("name")
    if value is None or (isinstance(value, str) and not value.strip() and ftype not in ("text", "richtext")):
        return None, None
    try:
        if ftype == "integer":
            n = _number(value, text)
            if n != int(n):
                raise ValueError("not whole")
            return float(int(n)), None
        if ftype in ("real", "computed"):
            if ftype == "computed" and not text:
                raise DatabaseError(f"{label} is computed from the structure, so it cannot be written.", 422)
            return _number(value, text), None
        if ftype == "datetime":
            return _when(value), None
        if ftype == "boolean":
            if isinstance(value, str):
                s = value.strip().lower()
                if s in _TRUE:
                    return 1.0, None
                if s in _FALSE:
                    return 0.0, None
                raise ValueError("not yes or no")
            return (1.0 if bool(value) else 0.0), None
        if ftype in ("image", "file"):
            n = _number(value, text)
            if n != int(n):
                raise ValueError("not an attachment id")
            return float(int(n)), None
        if ftype == "choice":
            s = str(value).strip()
            if field.get("choices") and s not in field["choices"]:
                raise ValueError(f"not one of {', '.join(field['choices'])}")
            return None, s
        if ftype == "multichoice":
            items = value
            if isinstance(value, str):
                s = value.strip()
                items = json.loads(s) if s.startswith("[") else [p.strip() for p in re.split(r"[;,\n]", s) if p.strip()]
            if not isinstance(items, list) or not all(isinstance(i, str) for i in items):
                raise ValueError("not a list of choices")
            bad = [i for i in items if field.get("choices") and i not in field["choices"]]
            if bad:
                raise ValueError(f"{bad[0]} is not one of {', '.join(field['choices'])}")
            return None, json.dumps(list(dict.fromkeys(items)), separators=(",", ":"))
        if isinstance(value, (dict, list)):
            raise ValueError("not text")
        return None, str(value)
    except DatabaseError:
        raise
    except (ValueError, TypeError, OverflowError) as exc:
        raise DatabaseError(f"{label}: {value!r} is {exc}." if str(exc).startswith("not") else f"{label}: {value!r} is not a valid {ftype} value.", 422)


def present(ftype: str, num: float | None, txt: str | None):
    if ftype in TEXT_TYPES:
        if txt is None:
            return None
        if ftype == "multichoice":
            try:
                return json.loads(txt)
            except ValueError:
                return [txt]
        return txt
    if num is None:
        return None
    if ftype in ("integer", "image", "file"):
        return int(num)
    if ftype == "boolean":
        return bool(num)
    return num


def detect(samples: list[str]) -> str:
    vals = [s.strip() for s in samples if isinstance(s, str) and s.strip()]
    if not vals:
        return "text"
    if any("\n" in v for v in vals):
        return "richtext"
    if any(CODE.fullmatch(v) for v in vals):
        return "text"

    def all_of(test) -> bool:
        for v in vals:
            try:
                if not test(v):
                    return False
            except (ValueError, OverflowError):
                return False
        return True

    if all_of(lambda v: re.fullmatch(r"[+-]?\d+", v) is not None and abs(int(v)) < 2 ** 53):
        return "integer"
    if all_of(lambda v: re.fullmatch(r"[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?", v) is not None):
        return "real"
    if all_of(lambda v: v.lower() in _TRUE | _FALSE and not v.isdigit()):
        return "boolean"
    if all_of(lambda v: re.fullmatch(r"\d{4}-\d\d-\d\d([T ]\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:?\d\d)?)?", v) is not None and _when(v) is not None):
        return "datetime"
    return "text"
