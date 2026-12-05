def _tool(name: str, description: str, props: dict, required: list[str] | None = None, read: bool = False, destructive: bool = False) -> dict:
    return {"name": name, "description": description, "inputSchema": {"type": "object", "properties": props, "required": required or []},
            "annotations": {"readOnlyHint": read, "destructiveHint": destructive, "openWorldHint": False}}


_S = {"type": "string"}
_DB = {"type": "string", "description": "Database handle (g plus 8 characters) from db_list, db_create or db_open; may be left out when one database is open"}
_STRUCTURE = {"type": "object", "description": "{smiles} or {molfile}; for a substructure term also {smarts}",
              "properties": {"smiles": _S, "molfile": _S, "smarts": _S}}
_VALUES = {"type": "object", "description": "Field values by field name (see the fields of db_list or db_open), for example {\"mp\": 121.5, \"supplier\": \"Acme\"}"}
_QUERY = {"type": "object", "description": "A query node of docs/DATABASE.md: a term {kind, ...} with kind exact, substructure, similarity, formula, mass, text, number, date, "
          "choice, empty or hitlist, or a group {op: and | or | not, terms: [...]}"}

TOOLS = [
    _tool("db_list", "The structure databases open in FormChem (handle, title, path, record count, read-only or not, fields) and the databases FormChem knows from earlier "
          "(path, name, count, whether the file still exists). Open one with db_open, make one with db_create.", {}, read=True),
    _tool("db_create", "Makes a new FormChem structure database (.fcdb, one SQLite file) and opens it. Without path it goes to the Databases folder of FormChem's data folder. "
          "Answers with its handle and info.", {"title": _S, "path": {"type": "string", "description": "Absolute path of the new .fcdb file (optional)"}}, ["title"]),
    _tool("db_open", "Opens a FormChem database file (.fcdb) and answers with its handle, title, record count, fields and whether it opened read-only "
          "(it does when another FormChem holds it).", {"path": {"type": "string", "description": "Absolute path of the .fcdb file"}}, ["path"]),
    _tool("db_import", "Imports structures from an SD, RD, SMILES, CSV or TSV (SMILES or InChI column) or .fchem file into a database as a job, and waits up to wait seconds "
          "(default 60) for it. Bad records never stop the import: the answer lists each failed record number and reason. dry_run counts what would be added, updated and failed "
          "without writing. mode new or append adds every good record; merge updates records that match on key (structure, or a field name) and adds the rest.",
          {"db": _DB, "path": {"type": "string", "description": "Absolute path of the file to import"}, "format": {"type": "string", "enum": ["sdf", "rdf", "smiles", "csv", "tsv", "fchem"]},
           "mode": {"type": "string", "enum": ["new", "append", "merge"]}, "key": {"type": "string", "description": "Merge key: structure (default) or a field name"},
           "mapping": {"type": "object", "description": "Source column or SD tag to field name, \"\" to skip, or \"+Label\" to make a new field; left out, the detected mapping is used"},
           "dry_run": {"type": "boolean"}, "wait": {"type": "number", "description": "Seconds to wait for the job (0 to 600, default 60); a job still running is reported with its id"}},
          ["path"]),
    _tool("db_search", "Searches a database and answers with the hit list (id, name, count, took_ms, methods) and its first rows (uid, number, SMILES, formula, mw, field values, "
          "and score for similarity). Give smiles with mode (substructure, the default, similarity with threshold 0 to 1, or exact), or a full query node. within limits the "
          "search to an earlier hit list. Every search becomes a hit list the person sees in the window.",
          {"db": _DB, "smiles": {"type": "string", "description": "Structure to search with (or a SMARTS with mode substructure and smarts true)"},
           "smarts": {"type": "boolean", "description": "Read smiles as SMARTS (substructure only)"},
           "mode": {"type": "string", "enum": ["substructure", "similarity", "exact"]}, "threshold": {"type": "number", "description": "Similarity threshold, 0 to 1 (default 0.7)"},
           "query": _QUERY, "within": {"type": "integer", "description": "Hit list id to search within"}, "name": {"type": "string", "description": "Name for the hit list"},
           "limit": {"type": "integer", "description": "Rows to return (default 20, at most 100); the hit list holds them all"}}, read=True),
    _tool("db_get_record", "One record of a database by uid: number, batch, SMILES, InChIKey, formula, masses, molfile, field values and attachments.",
          {"db": _DB, "uid": {"type": "string", "description": "Record uid (c plus 10 characters)"}}, ["uid"], read=True),
    _tool("db_add_record", "Registers a structure in a database with optional field values. When the structure is already there (by the database's duplicate rules) and "
          "on_duplicate is not given, nothing is added and the answer lists the duplicates: call again with on_duplicate existing (use the existing record), batch (a new batch "
          "of it) or new (register anyway).",
          {"db": _DB, "smiles": _S, "molfile": _S, "values": _VALUES, "on_duplicate": {"type": "string", "enum": ["ask", "existing", "batch", "new"]}}),
    _tool("db_update_record", "Changes a record's structure, field values or both; computed fields follow the new structure.",
          {"db": _DB, "uid": {"type": "string", "description": "Record uid"}, "smiles": _S, "molfile": _S, "values": _VALUES}, ["uid"]),
    _tool("db_export", "Writes records to an SD file (V2000, or V3000 when asked; every scalar field as a data item), a SMILES file or CSV: a hit list, a list of uids or the "
          "whole database. Without path the file goes to FormChem's export folder and the answer gives its path.",
          {"db": _DB, "format": {"type": "string", "enum": ["sdf", "smiles", "csv"]}, "path": {"type": "string", "description": "Absolute path of the file to write (optional)"},
           "hitlist": {"type": "integer"}, "uids": {"type": "array", "items": _S}, "fields": {"type": "array", "items": _S, "description": "Field names to include (default all)"},
           "v3000": {"type": "boolean"}, "structure_as": {"type": "string", "enum": ["smiles", "inchi"], "description": "Structure column of a CSV"}}, ["format"]),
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
