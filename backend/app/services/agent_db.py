import asyncio

from app.core import native
from app.services import mcp_contract

ROWS_DEFAULT = 20
ROWS_MAX = 100
WAIT_DEFAULT = 60.0
WAIT_MAX = 600.0
REPORT_LINES = 10


class ToolError(Exception):
    pass


_tool = mcp_contract.described


_S = {"type": "string"}
_DB = {"type": "string", "description": "Database handle (g plus 8 characters) from db_list, db_create or db_open; may be left out when one database is open"}
_STRUCTURE = {"type": "object", "description": "{smiles} or {molfile}; for a substructure term also {smarts}",
              "properties": {"smiles": _S, "molfile": _S, "smarts": _S}}
_VALUES = {"type": "object", "description": "Field values by field name (see the fields of db_list or db_open), for example {\"mp\": 121.5, \"supplier\": \"Acme\"}"}
_QUERY = {"type": "object", "description": "A query node of docs/DATABASE.md: a term {kind, ...} with kind exact, substructure, similarity, formula, mass, text, number, date, "
          "choice, empty or hitlist, or a group {op: and | or | not, terms: [...]}"}

TOOLS = [
    _tool("db_list", "The structure databases open in FormChem (handle, title, path, record count, read-only or not, fields) and the databases FormChem knows from earlier "
          "(path, name, count, whether the file still exists). Open one with db_open, make one with db_create.", {},
          title="List the open databases", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("db_create", "Makes a new FormChem structure database (.fcdb, one SQLite file) and opens it. Without path it goes to the Databases folder of FormChem's data folder. "
          "Answers with its handle and info.", {"title": _S, "path": {"type": "string", "description": "Absolute path of the new .fcdb file (optional)"}}, ["title"],
          title="Make a structure database", readOnlyHint=False, destructiveHint=True, idempotentHint=False, openWorldHint=False),
    _tool("db_open", "Opens a FormChem database file (.fcdb) and answers with its handle, title, record count, fields and whether it opened read-only "
          "(it does when another FormChem holds it).", {"path": {"type": "string", "description": "Absolute path of the .fcdb file"}}, ["path"],
          title="Open a structure database", readOnlyHint=False, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("db_import", "Imports structures from an SD, RD, SMILES, CSV or TSV (SMILES or InChI column) or .fchem file into a database as a job, and waits up to wait seconds "
          "(default 60) for it. Bad records never stop the import: the answer lists each failed record number and reason. dry_run counts what would be added, updated and failed "
          "without writing. mode new or append adds every good record; merge updates records that match on key (structure, or a field name) and adds the rest.",
          {"db": _DB, "path": {"type": "string", "description": "Absolute path of the file to import"}, "format": {"type": "string", "enum": ["sdf", "rdf", "smiles", "csv", "tsv", "fchem"]},
           "mode": {"type": "string", "enum": ["new", "append", "merge"]}, "key": {"type": "string", "description": "Merge key: structure (default) or a field name"},
           "mapping": {"type": "object", "description": "Source column or SD tag to field name, \"\" to skip, or \"+Label\" to make a new field; left out, the detected mapping is used"},
           "dry_run": {"type": "boolean"}, "wait": {"type": "number", "description": "Seconds to wait for the job (0 to 600, default 60); a job still running is reported with its id"}},
          ["path"], title="Import records into a database", readOnlyHint=False, destructiveHint=True, idempotentHint=False, openWorldHint=False),
    _tool("db_search", "Searches a database and answers with the hit list (id, name, count, took_ms, methods) and its first rows (uid, number, SMILES, formula, mw, field values, "
          "and score for similarity). Give smiles with mode (substructure, the default, similarity with threshold 0 to 1, or exact), or a full query node. within limits the "
          "search to an earlier hit list. Every search becomes a hit list the person sees in the window.",
          {"db": _DB, "smiles": {"type": "string", "description": "Structure to search with (or a SMARTS with mode substructure and smarts true)"},
           "smarts": {"type": "boolean", "description": "Read smiles as SMARTS (substructure only)"},
           "mode": {"type": "string", "enum": ["substructure", "similarity", "exact"]}, "threshold": {"type": "number", "description": "Similarity threshold, 0 to 1 (default 0.7)"},
           "query": _QUERY, "within": {"type": "integer", "description": "Hit list id to search within"}, "name": {"type": "string", "description": "Name for the hit list"},
           "limit": {"type": "integer", "description": "Rows to return (default 20, at most 100); the hit list holds them all"}},
          title="Search a database", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("db_get_record", "One record of a database by uid: number, batch, SMILES, InChIKey, formula, masses, molfile, field values and attachments.",
          {"db": _DB, "uid": {"type": "string", "description": "Record uid (c plus 10 characters)"}}, ["uid"],
          title="Read a database record", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("db_add_record", "Registers a structure in a database with optional field values. When the structure is already there (by the database's duplicate rules) and "
          "on_duplicate is not given, nothing is added and the answer lists the duplicates: call again with on_duplicate existing (use the existing record), batch (a new batch "
          "of it) or new (register anyway).",
          {"db": _DB, "smiles": _S, "molfile": _S, "values": _VALUES, "on_duplicate": {"type": "string", "enum": ["ask", "existing", "batch", "new"]}},
          title="Register a structure", readOnlyHint=False, destructiveHint=True, idempotentHint=False, openWorldHint=False),
    _tool("db_update_record", "Changes a record's structure, field values or both; computed fields follow the new structure.",
          {"db": _DB, "uid": {"type": "string", "description": "Record uid"}, "smiles": _S, "molfile": _S, "values": _VALUES}, ["uid"],
          title="Change a database record", readOnlyHint=False, destructiveHint=True, idempotentHint=True, openWorldHint=False),
    _tool("db_export", "Writes records to an SD file (V2000, or V3000 when asked; every scalar field as a data item), a SMILES file or CSV: a hit list, a list of uids or the "
          "whole database. Without path the file goes to FormChem's export folder and the answer gives its path.",
          {"db": _DB, "format": {"type": "string", "enum": ["sdf", "smiles", "csv"]}, "path": {"type": "string", "description": "Absolute path of the file to write (optional)"},
           "hitlist": {"type": "integer"}, "uids": {"type": "array", "items": _S}, "fields": {"type": "array", "items": _S, "description": "Field names to include (default all)"},
           "v3000": {"type": "boolean"}, "structure_as": {"type": "string", "enum": ["smiles", "inchi"], "description": "Structure column of a CSV"}}, ["format"],
          title="Export database records", readOnlyHint=False, destructiveHint=True, idempotentHint=False, openWorldHint=False),
]
NAMES = frozenset(t["name"] for t in TOOLS)
MUTATING = frozenset({"db_create", "db_open", "db_add_record", "db_update_record"})


def mutating(name: str, args: dict) -> bool:
    if name in MUTATING:
        return True
    if name == "db_import":
        return args.get("dry_run") is not True
    if name == "db_export":
        path = args.get("path")
        if not isinstance(path, str) or not path.strip():
            return False
        from app.services import agent_convert
        return not agent_convert.in_temp(path.strip())
    return False


def _ok(text: str, data: dict | None = None) -> dict:
    out = {"content": [{"type": "text", "text": text}]}
    if data is not None:
        out["structuredContent"] = data
    return out


def _fail(text: str) -> dict:
    return {"content": [{"type": "text", "text": text}], "isError": True}


def _clip(s, n: int) -> str:
    s = " ".join(str(s).split())
    return s if len(s) <= n else s[: n - 1] + "..."


def _db(args: dict):
    from app.services.database import store
    wanted = str(args.get("db") or "").strip()
    if wanted:
        for d in store.all_open():
            if d.handle == wanted or str(d.path) == wanted:
                return d
        raise ToolError(f"No open database has the handle {_clip(wanted, 40)}. db_list gives the open ones; db_open {{path}} opens a file.")
    found = store.all_open()
    if len(found) == 1:
        return found[0]
    if not found:
        raise ToolError("No database is open. db_open {path} opens one; db_create {title} makes one.")
    raise ToolError("Several databases are open; give db, a handle from db_list.")


def _structure(args: dict, required: bool = True) -> dict | None:
    if isinstance(args.get("molfile"), str) and args["molfile"].strip():
        return {"molfile": args["molfile"]}
    if isinstance(args.get("smiles"), str) and args["smiles"].strip():
        return {"smiles": args["smiles"].strip()}
    if required:
        raise ToolError("Give smiles or molfile.")
    return None


def _info_line(i: dict) -> str:
    ro = f" read-only ({i.get('readonly_reason') or 'held elsewhere'})" if i.get("readonly") else ""
    fields = ", ".join(f"{f['name']} ({f['type']})" for f in i.get("fields") or []) or "no fields"
    return f"{i['db']} \"{_clip(i.get('title') or '', 60)}\": {i.get('count', 0)} records, {fields}; {i.get('path')}{ro}"


def _row_line(r: dict) -> str:
    score = f" score {r['score']:.3f}" if isinstance(r.get("score"), (int, float)) else ""
    vals = "; ".join(f"{k} {_clip(v, 30)}" for k, v in (r.get("values") or {}).items() if v not in (None, "", []))
    return f"- {r['uid']} #{r['number']}" + (f".{r['batch']}" if (r.get("batch") or 1) > 1 else "") + f" {r.get('formula') or ''} {_clip(r.get('smiles') or '', 80)}{score}" + (f" [{vals}]" if vals else "")


def db_list(args: dict, agent: str) -> dict:
    from app.services.database import info, store
    opened = [info.describe(d) for d in store.all_open()]
    known = info.known()
    lines = [_info_line(i) for i in opened] or ["No database is open."]
    paths = {i["path"] for i in opened}
    rest = [k for k in known if k.get("path") not in paths]
    if rest:
        lines.append("Known: " + "; ".join(f"{_clip(k.get('name') or '', 40)} ({k.get('count') if k.get('count') is not None else '?'} records) {k.get('path')}"
                                           + ("" if k.get("exists", True) else " (missing)") for k in rest[:20]))
    return _ok("\n".join(lines), {"open": opened, "known": known})


def db_create(args: dict, agent: str) -> dict:
    from app.services.database import info
    title = str(args.get("title") or "").strip()
    if not title:
        raise ToolError("Give title, the database's name.")
    path = str(args.get("path") or "").strip() or None
    d = info.create_database(title, path)
    i = info.describe(d)
    return _ok(f"Created and opened {_info_line(i)}", i)


def db_open(args: dict, agent: str) -> dict:
    from app.services.database import info
    path = str(args.get("path") or "").strip()
    if not path:
        raise ToolError("Give path, the absolute path of a .fcdb file.")
    i = info.describe(info.open_database(path))
    return _ok(f"Opened {_info_line(i)}", i)


def _job_text(j: dict) -> str:
    head = (f"Import job {j['job']} {j['state']}{' (dry run)' if j.get('dry_run') else ''}: read {j.get('read', 0)}, "
            f"{'would add' if j.get('dry_run') else 'added'} {j.get('added', 0)}, updated {j.get('updated', 0)}, failed {j.get('failed', 0)}")
    if j.get("seconds") is not None:
        head += f" in {j['seconds']} s"
    lines = [head + "."]
    for item in (j.get("report") or [])[:REPORT_LINES]:
        lines.append(f"- record {item.get('record')}: {_clip(item.get('reason'), 160)}")
    more = (j.get("failed") or 0) - min(len(j.get("report") or []), REPORT_LINES)
    if more > 0:
        lines.append(f"- and {more} more in the job's report")
    notes = j.get("notes") or []
    for item in notes[:REPORT_LINES]:
        lines.append(f"- note: {'record ' + str(item['record']) + ' ' if item.get('record') else ''}{_clip(item.get('reason'), 160)}")
    if len(notes) > REPORT_LINES:
        lines.append(f"- and {len(notes) - REPORT_LINES} more notes in the job's notes")
    if j.get("error"):
        lines.append(f"Error: {_clip(j['error'], 300)}")
    if j["state"] == "running":
        lines.append("Still running; the person sees its progress in the window.")
    return "\n".join(lines)


def db_import(args: dict, agent: str) -> dict:
    from app.services.database import imports
    d = _db(args)
    path = str(args.get("path") or "").strip()
    if not path:
        raise ToolError("Give path, the absolute path of the file to import.")
    mapping = args.get("mapping")
    if mapping is not None and not isinstance(mapping, dict):
        raise ToolError("mapping is an object of source column to field name.")
    if mapping is None:
        mapping = imports.preview(d, path, args.get("format") or None).get("mapping")
    wait = args.get("wait")
    wait = WAIT_DEFAULT if not isinstance(wait, (int, float)) or isinstance(wait, bool) else max(0.0, min(WAIT_MAX, float(wait)))
    j = imports.start(d, path, args.get("format") or None, str(args.get("mode") or "new"), args.get("key") or None, mapping,
                      args.get("dry_run") is True, actor=f"agent:{agent}")
    if wait > 0:
        j = imports.wait(j["job"], wait)
    return _ok(_job_text(j), j)


def _query(args: dict) -> dict:
    q = args.get("query")
    if isinstance(q, dict):
        return q
    s = args.get("smiles")
    if not isinstance(s, str) or not s.strip():
        raise ToolError("Give smiles (with mode) or query.")
    mode = str(args.get("mode") or "substructure")
    if mode not in ("substructure", "similarity", "exact"):
        raise ToolError("mode is substructure, similarity or exact.")
    if args.get("smarts") is True:
        if mode != "substructure":
            raise ToolError("smarts works only with mode substructure.")
        return {"kind": "substructure", "structure": {"smarts": s.strip()}}
    term = {"kind": mode, "structure": {"smiles": s.strip()}}
    if mode == "similarity" and args.get("threshold") is not None:
        term["threshold"] = args["threshold"]
    return term


def db_search(args: dict, agent: str) -> dict:
    from app.services.database import records, search
    d = _db(args)
    within = args.get("within")
    if within is not None and (isinstance(within, bool) or not str(within).strip().isdigit()):
        raise ToolError("within is a hit list id.")
    limit = args.get("limit")
    limit = ROWS_DEFAULT if not isinstance(limit, int) or isinstance(limit, bool) else max(0, min(ROWS_MAX, limit))
    name = args.get("name") if isinstance(args.get("name"), str) and args.get("name").strip() else None
    result = search.run(d, _query(args), int(within) if within is not None else None, name, actor=f"agent:{agent}")
    ids, scores = search.hitlist_ids(d, result["id"])[:limit], None
    if result.get("scored") and ids:
        with d.lock:
            scores = {r[0]: r[1] for r in d.conn.execute(f"SELECT compound, score FROM hitlist_items WHERE hitlist = ? AND compound IN ({','.join('?' * len(ids))})",
                                                         [result["id"], *ids]).fetchall()}
    rows = records.rows(d, ids, scores) if ids else []
    methods = "; ".join(f"{k}: {v}" for k, v in (result.get("methods") or {}).items())
    head = (f"Hit list {result['id']} \"{_clip(result['name'], 80)}\": {result['count']} record{'' if result['count'] == 1 else 's'} in {result['took_ms']} ms"
            + (f", {result['screened']} screened" if result.get("screened") is not None else "") + "."
            + (f" Methods: {methods}." if methods else ""))
    tail = f"\nShowing {len(rows)} of {result['count']}; db_export {{hitlist: {result['id']}}} writes them all." if result["count"] > len(rows) else ""
    return _ok("\n".join([head, *[_row_line(r) for r in rows]]) + tail, {**result, "rows": rows})


def db_get_record(args: dict, agent: str) -> dict:
    from app.services.database import records
    d = _db(args)
    uid = str(args.get("uid") or "").strip()
    if not uid:
        raise ToolError("Give uid, a record uid from db_search.")
    r = records.get(d, uid)
    atts = ", ".join(f"{a.get('name')} ({a.get('size') or 0} bytes)" for a in r.get("attachments") or [])
    text = (_row_line(r)[2:] + f"\nInChIKey {r.get('inchikey') or 'none'}, MW {r.get('mw')}, exact mass {r.get('exact_mass')}"
            + (f"\nAttachments: {atts}" if atts else "") + f"\nMolfile: {len((r.get('molfile') or '').splitlines())} lines in structuredContent.")
    return _ok(text, r)


def db_add_record(args: dict, agent: str) -> dict:
    from app.services.database import records
    d = _db(args)
    values = args.get("values")
    if values is not None and not isinstance(values, dict):
        raise ToolError("values is an object of field name to value.")
    on_dup = args.get("on_duplicate") or None
    try:
        r = records.add(d, _structure(args), values, on_dup, actor=f"agent:{agent}")
    except records.DuplicateError as exc:
        found = "\n".join(_row_line(x) for x in exc.duplicates[:10])
        refused = _fail(f"This structure is already registered; nothing was added:\n{found}\nCall db_add_record again with on_duplicate existing (use that record), "
                        "batch (a new batch of it) or new (register anyway).")
        return {**refused, "structuredContent": {"detail": str(exc), "duplicates": exc.duplicates}}
    return _ok(f"Registered as {_row_line(r)[2:]}", r)


def db_update_record(args: dict, agent: str) -> dict:
    from app.services.database import records
    d = _db(args)
    uid = str(args.get("uid") or "").strip()
    if not uid:
        raise ToolError("Give uid, the record to change.")
    values = args.get("values")
    if values is not None and not isinstance(values, dict):
        raise ToolError("values is an object of field name to value.")
    structure = _structure(args, required=False)
    if structure is None and not values:
        raise ToolError("Give smiles, molfile or values to change.")
    r = records.update(d, uid, structure, values, actor=f"agent:{agent}")
    return _ok(f"Updated {_row_line(r)[2:]}", r)


def db_export(args: dict, agent: str) -> dict:
    from app.services.database import exports
    d = _db(args)
    fmt = str(args.get("format") or "").strip()
    uids = args.get("uids")
    if uids is not None and (not isinstance(uids, list) or not all(isinstance(u, str) for u in uids)):
        raise ToolError("uids is a list of record uids.")
    fields = args.get("fields")
    if fields is not None and (not isinstance(fields, list) or not all(isinstance(f, str) for f in fields)):
        raise ToolError("fields is a list of field names.")
    hitlist = args.get("hitlist")
    out = exports.export(d, fmt, str(args.get("path") or "").strip() or None, int(hitlist) if isinstance(hitlist, int) and not isinstance(hitlist, bool) else None,
                         uids, fields, args.get("v3000") is True, str(args.get("structure_as") or "smiles"), actor=f"agent:{agent}")
    out = {k: v for k, v in out.items() if k != "url"}
    skipped = f", {out.get('skipped')} skipped" if out.get("skipped") else ""
    return _ok(f"Wrote {out.get('written', 0)} records to {out.get('path')}{skipped}.", out)


HANDLERS = {"db_list": db_list, "db_create": db_create, "db_open": db_open, "db_import": db_import, "db_search": db_search,
            "db_get_record": db_get_record, "db_add_record": db_add_record, "db_update_record": db_update_record, "db_export": db_export}


async def call(name: str, args: dict, agent_name: str) -> dict:
    from app.services.database.store import DatabaseError
    fn = HANDLERS.get(name)
    if fn is None:
        return _fail(f"There is no database tool {name}.")
    try:
        return await asyncio.to_thread(fn, args if isinstance(args, dict) else {}, agent_name or "agent")
    except ToolError as exc:
        return _fail(str(exc))
    except DatabaseError as exc:
        return _fail(str(exc))
    except (ValueError, TypeError, KeyError) as exc:
        return _fail(f"{name}: bad arguments ({type(exc).__name__}: {_clip(exc, 200)}).")
    except Exception as exc:
        return _fail(f"{name} failed: {_clip(native.said(exc), 300)}")
