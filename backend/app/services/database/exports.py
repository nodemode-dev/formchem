import csv
import os
import re
import secrets
import time
from datetime import datetime, timezone
from pathlib import Path

from rdkit import Chem

from app.services.database import fields as fieldsmod
from app.services.database import store
from app.services.database.store import DatabaseError

FORMATS = {"sdf": ".sdf", "smiles": ".smi", "csv": ".csv"}
NON_SCALAR = frozenset({"structure", "reaction", "image", "file"})
BUILTIN_COLUMNS = ("number", "batch", "uid", "formula", "mw", "exact_mass", "inchikey", "smiles", "inchi", "created", "modified")
CHUNK = 500
EXPORTS = ".exports"
KEEP_SECONDS = 24 * 3600


def exports_dir() -> Path:
    target = store.databases_dir() / EXPORTS
    target.mkdir(parents=True, exist_ok=True)
    return target


def sweep() -> None:
    now = time.time()
    for p in exports_dir().iterdir():
        try:
            if p.is_file() and now - p.stat().st_mtime > KEEP_SECONDS:
                p.unlink()
        except OSError:
            pass


def text_of(ftype: str, value) -> str:
    if value is None:
        return ""
    if ftype == "boolean":
        return "true" if value else "false"
    if ftype == "datetime" and isinstance(value, (int, float)):
        return datetime.fromtimestamp(value, timezone.utc).isoformat()
    if ftype == "multichoice" and isinstance(value, list):
        return "; ".join(value)
    if isinstance(value, float):
        return str(int(value)) if ftype == "integer" else format(value, ".15g")
    return str(value)


def _selection(conn, hitlist: int | None, uids: list[str] | None) -> list[int]:
    if uids is not None:
        if not isinstance(uids, list) or not all(isinstance(u, str) for u in uids):
            raise DatabaseError("uids must be a list of record ids.", 422)
        out = []
        for k in range(0, len(uids), CHUNK):
            part = uids[k:k + CHUNK]
            marks = ",".join("?" * len(part))
            found = {r["uid"]: r["id"] for r in conn.execute(f"SELECT id, uid FROM compounds WHERE uid IN ({marks})", part)}
            out.extend(found[u] for u in part if u in found)
        return out
    if hitlist is not None:
        if conn.execute("SELECT 1 FROM hitlists WHERE id = ?", (hitlist,)).fetchone() is None:
            raise DatabaseError(f"There is no hit list {hitlist}.", 404)
        return [r[0] for r in conn.execute("SELECT compound FROM hitlist_items WHERE hitlist = ? ORDER BY rank", (hitlist,))]
    return [r[0] for r in conn.execute("SELECT id FROM compounds ORDER BY number, batch")]


def _columns(conn, wanted: list[str] | None, fmt: str) -> list[dict]:
    all_fields = fieldsmod.all_fields(conn)
    if wanted is None:
        return [f for f in all_fields if f["type"] not in NON_SCALAR]
    if not isinstance(wanted, list) or not all(isinstance(w, str) for w in wanted):
        raise DatabaseError("fields must be a list of field names.", 422)
    by_name = {f["name"]: f for f in all_fields}
    out = []
    for name in wanted:
        if name in by_name:
            out.append(by_name[name])
        elif name in BUILTIN_COLUMNS and fmt == "csv":
            out.append({"name": name, "label": name, "type": "builtin", "id": None})
        elif name not in BUILTIN_COLUMNS:
            raise DatabaseError(f"This database has no field named {name}.", 404)
    return out


def _tag(label: str) -> str:
    return re.sub(r"[<>\r\n]", " ", label).strip() or "field"


def _sd_record(row, values: dict, columns: list[dict], v3000: bool) -> str:
    stored = row["molfile"]
    if not v3000 and "V3000" not in stored.split("M  END")[0][:400]:
        block = stored if stored.endswith("\n") else stored + "\n"
        lines = block.split("\n")
        lines[0] = ""
        block = "\n".join(lines)
    else:
        mol = Chem.MolFromMolBlock(stored, sanitize=False, removeHs=False, strictParsing=False)
        if mol is None:
            raise ValueError("the stored structure could not be read")
        mol.SetProp("_Name", "")
        big = mol.GetNumAtoms() > 999 or mol.GetNumBonds() > 999
        block = Chem.MolToV3KMolBlock(mol) if v3000 or big else Chem.MolToMolBlock(mol)
    items = []
    for f in columns:
        value = values.get(f["name"])
        if value is None or value == "" or value == []:
            continue
        text = text_of(f["type"], value).replace("\r\n", "\n").strip("\n")
        text = "\n".join(line if line.strip() else " " for line in text.split("\n"))
        items.append(f">  <{_tag(f['label'])}>\n{text}\n\n")
    return block + "".join(items) + "$$$$\n"


def _write(fh, conn, fmt: str, ids: list[int], columns: list[dict], v3000: bool, structure_as: str, counts: dict, db: store.Database) -> None:
    from app.services.database import records
    writer = csv.writer(fh, lineterminator="\n") if fmt == "csv" else None
    if writer is not None:
        writer.writerow(["InChI" if structure_as == "inchi" else "SMILES", "number", *[f["label"] for f in columns]])
    for k in range(0, len(ids), CHUNK):
        part = ids[k:k + CHUNK]
        with store.reading(db):
            marks = ",".join("?" * len(part))
            raw = {r["id"]: r for r in conn.execute(f"SELECT id, uid, number, batch, molfile, smiles, inchi, inchikey, formula, mw, exact_mass, created, modified "
                                                   f"FROM compounds WHERE id IN ({marks})", part)}
            rows = {r["uid"]: r for r in records.rows_in(conn, part)}
        for cid in part:
            r = raw.get(cid)
            if r is None:
                continue
            values = rows[r["uid"]]["values"]
            try:
                if fmt == "sdf":
                    fh.write(_sd_record(r, values, columns, v3000))
                elif fmt == "smiles":
                    if not r["smiles"]:
                        raise ValueError("no SMILES")
                    fh.write(f"{r['smiles']}\t{r['number']}\n")
                else:
                    structure = r["inchi"] if structure_as == "inchi" else r["smiles"]
                    if not structure:
                        raise ValueError("no structure text")
                    cells = []
                    for f in columns:
                        if f["type"] == "builtin":
                            v = r[f["name"]]
                            cells.append("" if v is None else format(v, ".15g") if isinstance(v, float) else str(v))
                        else:
                            cells.append(text_of(f["type"], values.get(f["name"])))
                    writer.writerow([structure, r["number"], *cells])
                counts["written"] += 1
            except ValueError:
                counts["skipped"] += 1


def export(db: store.Database, fmt: str, path: str | None = None, hitlist: int | None = None, uids: list[str] | None = None,
           fields: list[str] | None = None, v3000: bool = False, structure_as: str = "smiles", actor: str = "person") -> dict:
    if fmt not in FORMATS:
        raise DatabaseError(f"format must be one of {', '.join(FORMATS)}.", 422)
    if structure_as not in ("smiles", "inchi"):
        raise DatabaseError("structure_as must be smiles or inchi.", 422)
    with store.reading(db):
        ids = _selection(db.conn, hitlist, uids)
        columns = _columns(db.conn, fields, fmt)
        title = db.meta("title") or db.path.stem
    url = None
    if path:
        target = Path(path).expanduser()
        if not target.is_absolute():
            raise DatabaseError("Give the absolute path to export to.", 422)
        if not target.parent.is_dir():
            raise DatabaseError(f"The folder {target.parent} does not exist.", 404)
    else:
        sweep()
        safe = re.sub(r"[^A-Za-z0-9_-]+", "_", title).strip("_") or "Database"
        name = f"{safe}-{secrets.token_hex(4)}{FORMATS[fmt]}"
        target = exports_dir() / name
        url = f"/api/databases/downloads/{name}"
    tmp = target.with_name(f".{target.name}.{os.getpid()}.tmp")
    counts = {"written": 0, "skipped": 0}
    try:
        with open(tmp, "w", encoding="utf-8", newline="") as fh:
            _write(fh, db.conn, fmt, ids, columns, bool(v3000), structure_as, counts, db)
        os.replace(tmp, target)
    except OSError as exc:
        raise DatabaseError(f"Could not write {target.name}: {exc.strerror or exc}", 400)
    finally:
        tmp.unlink(missing_ok=True)
    if not db.readonly:
        with store.writing(db):
            store.audit(db, actor, "export", None, {"format": fmt, "path": str(target) if path else None, **counts})
    return {"path": str(target), "written": counts["written"], "skipped": counts["skipped"], "url": url, "format": fmt}


def download(name: str) -> Path:
    if not re.fullmatch(r"[A-Za-z0-9_.-]+", name or "") or name.startswith("."):
        raise DatabaseError("There is no such download.", 404)
    target = exports_dir() / name
    if not target.is_file():
        raise DatabaseError("That download was already taken or has expired.", 404)
    return target
