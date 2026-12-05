import asyncio
import copy
from datetime import datetime, timezone

SHOWN = 20
_S = {"type": "string"}
_DB = {"type": "string", "description": "Database handle (g plus 8 characters) from db_list, db_create or db_open"}


def _tool(name: str, description: str, props: dict, required: list[str] | None = None, read: bool = False, destructive: bool = False) -> dict:
    return {"name": name, "description": description, "inputSchema": {"type": "object", "properties": props, "required": required or []},
            "annotations": {"readOnlyHint": read, "destructiveHint": destructive, "openWorldHint": False}}


_PRODUCT = {"type": "object", "properties": {
    "compound": {"type": "string", "description": "uid of the product's record in the database (c plus 10 characters), or leave out"},
    "name": _S, "sample": {"type": "string", "description": "Sample or batch id, for example AB-012-3"},
    "mass_g": {"type": "number"}, "yield_pct": {"type": "number"}, "purity_pct": {"type": "number"}, "notes": _S}}

TOOLS = [
    _tool("nb_add_entry", "Add a lab notebook entry to an open FormChem database. Give a title and, as known, the template (blank, reaction, analysis, purification), "
          "the experiment date (YYYY-MM-DD), author, procedure and observations in the notebook's plain markup (paragraphs separated by blank lines, '- ' bullets, "
          "**bold**, *italic*), tags, products, and the scheme as reaction SMILES or RXN text (reaction) or an open drawing id (doc). "
          "Answers the new entry's number and uid, its content hash and the stoichiometry computed from the scheme. The entry is open (not signed): only a person signs.",
          {"db": _DB, "title": _S, "template": {"type": "string", "enum": ["blank", "reaction", "analysis", "purification"]},
           "date": {"type": "string", "description": "Experiment date YYYY-MM-DD (default today)"}, "author": _S,
           "procedure": {"type": "string", "description": "Replaces the template's headings when given"}, "observations": _S,
           "tags": {"type": "array", "items": _S}, "products": {"type": "array", "items": _PRODUCT},
           "reaction": {"type": "string", "description": "Reaction SMILES (A.B>>C) or RXN text for the scheme"},
           "doc": {"type": "string", "description": "Open drawing id whose first page becomes the scheme, instead of reaction"}},
          ["db", "title"]),
    _tool("nb_search", "Search the lab notebook entries of an open FormChem database by text (title, procedure, observations, tags, sample ids; every word must appear) "
          "and by substructure (SMILES or SMARTS matched by RDKit against every structure in each entry's scheme). Give either or both; with neither, lists the newest entries. "
          f"Answers the total and up to {SHOWN} rows (number, uid, title, date, status, tags), newest first.",
          {"db": _DB, "query": {"type": "string", "description": "Words to find"}, "substructure": {"type": "string", "description": "SMILES or SMARTS"},
           "limit": {"type": "integer", "minimum": 1, "maximum": 200, "description": f"Rows to return (default {SHOWN})"}},
          ["db"], read=True),
]
MUTATING = frozenset({"nb_add_entry"})
NAMES = frozenset(t["name"] for t in TOOLS)


def mutating(name: str, args: dict) -> bool:
    return name in MUTATING


def _ok(text: str, data: dict | None = None) -> dict:
    out = {"content": [{"type": "text", "text": text}]}
    if data is not None:
        out["structuredContent"] = data
    return out


def _fail(text: str) -> dict:
    return {"content": [{"type": "text", "text": text}], "isError": True}


class _Refused(Exception):
    pass


def _date(value: object) -> float | None:
    if value in (None, ""):
        return None
    if not isinstance(value, str):
        raise _Refused("date is YYYY-MM-DD.")
    try:
        d = datetime.strptime(value.strip()[:10], "%Y-%m-%d").replace(tzinfo=timezone.utc)
    except ValueError:
        raise _Refused(f"date {value!r} is not YYYY-MM-DD.") from None
    return d.timestamp()


def _day(t: float | None) -> str:
    return datetime.fromtimestamp(t, timezone.utc).strftime("%Y-%m-%d") if t else "no date"


def _scheme(args: dict, title: str) -> dict | None:
    from app.services.notebook import scheme
    reaction, doc_id = args.get("reaction"), args.get("doc")
    if reaction and doc_id:
        raise _Refused("Give the scheme as reaction or as doc, not both.")
    try:
        if isinstance(reaction, str) and reaction.strip():
            return scheme.from_reaction(reaction.strip(), title)
        if isinstance(doc_id, str) and doc_id.strip():
            from app.services.store import STORE
            try:
                snap = STORE.snapshot(doc_id.strip())
            except KeyError:
                raise _Refused(f"No open drawing has the id {doc_id}; list_open_documents names them.") from None
            return scheme.one_page(copy.deepcopy(snap["doc"]))
    except scheme.SchemeError as exc:
        raise _Refused(str(exc)) from None
    return None


def _add(args: dict, actor: str) -> dict:
    from app.services.database import store
    from app.services.notebook import entries
    from app.services.notebook import products
    db = store.get(str(args.get("db") or ""))
    title = str(args.get("title") or "")
    try:
        prods = products.normalise(args.get("products"))
        with db.lock:
            products.resolve(db.conn, prods)
    except products.ProductError as exc:
        raise _Refused(str(exc)) from None
    doc = _scheme(args, title or "Scheme")
    entry = entries.create(db, title, args.get("template"), args.get("author"), _date(args.get("date")), actor=actor)
    patch = {k: args[k] for k in ("procedure", "observations", "tags", "products") if args.get(k) is not None}
    if doc is not None:
        patch["scheme"] = doc
    if patch:
        entry = entries.update(db, entry["uid"], patch, actor=actor)
    return entry


def _stoich_lines(st: dict | None) -> list[str]:
    lines = []
    for step in (st or {}).get("steps") or []:
        for r in step.get("rows") or []:
            role = {"agent": "reagent"}.get(r.get("role"), r.get("role"))
            mw = f"MW {r['mw']:g}" if r.get("mw") else "no MW"
            label = r.get("label") or "?"
            formula = r.get("formula")
            name = label if not formula or formula == label else f"{label} ({formula})"
            lines.append(f"  {name}, {role}, {mw}{', limiting' if r.get('limiting') else ''}")
    if lines:
        lines.append(f"  [{st['method']}]")
    return lines


async def _nb_add_entry(args: dict, agent_name: str) -> dict:
    entry = await asyncio.to_thread(_add, args, f"agent:{agent_name}")
    head = f"Added notebook entry {entry['number']} ({entry['uid']}): {entry['title']}, {_day(entry['date'])}, status open, hash {entry['hash'][:12]}."
    lines = [head]
    st = entry.get("stoichiometry")
    if st and st.get("steps"):
        lines.append("Stoichiometry from the scheme:")
        lines += _stoich_lines(st)
    elif entry.get("scheme") is None:
        lines.append("No scheme was given.")
    data = {k: entry[k] for k in ("uid", "number", "title", "author", "date", "status", "tags", "hash", "template", "products")}
    data["stoichiometry"] = st
    return _ok("\n".join(lines), data)


async def _nb_search(args: dict, agent_name: str) -> dict:
    from app.services.database import store
    from app.services.notebook import entries
    db = store.get(str(args.get("db") or ""))
    limit = args.get("limit") if isinstance(args.get("limit"), int) and not isinstance(args.get("limit"), bool) else SHOWN
    limit = max(1, min(limit, 200))
    q = args.get("query") if isinstance(args.get("query"), str) else None
    sub = args.get("substructure") if isinstance(args.get("substructure"), str) else None
    found = await asyncio.to_thread(entries.listing, db, q, sub, 0, limit)
    what = " and ".join(x for x in ((f"text {q!r}" if q and q.strip() else ""), (f"substructure {sub}" if sub and sub.strip() else "")) if x) or "all entries"
    lines = [f"{found['total']} notebook entr{'y matches' if found['total'] == 1 else 'ies match'} {what}" + (f"; showing {len(found['rows'])}." if found["total"] > len(found["rows"]) else ".")]
    for r in found["rows"]:
        tags = f" [{', '.join(r['tags'])}]" if r["tags"] else ""
        lines.append(f"  {r['number']}. {r['title']} ({r['uid']}), {_day(r['date'])}, {r['status']}{tags}")
    if found.get("method"):
        lines.append(f"[{found['method']}]")
    return _ok("\n".join(lines), found)


async def call(name: str, args: dict, agent_name: str) -> dict:
    from app.services.database.store import DatabaseError
    if name not in NAMES:
        return _fail(f"There is no notebook tool named {name}.")
    args = args if isinstance(args, dict) else {}
    try:
        if name == "nb_add_entry":
            return await _nb_add_entry(args, agent_name)
        return await _nb_search(args, agent_name)
    except DatabaseError as exc:
        return _fail(str(exc))
    except _Refused as exc:
        return _fail(str(exc))
