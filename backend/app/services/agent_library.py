import asyncio
import copy

from app.services import live_structures as lib
from app.services import mcp_contract

_KIND = {"type": "string", "enum": list(lib.KINDS)}
_tool = mcp_contract.described


def _ok(text: str, data: dict | None = None) -> dict:
    out = {"content": [{"type": "text", "text": text}]}
    if data is not None:
        out["structuredContent"] = data
    return out


def _fail(text: str) -> dict:
    return {"content": [{"type": "text", "text": text}], "isError": True}


TOOLS = [
    _tool("library_list", "The shared structure library that every Form app reads (FORMCHEM_DATA_DIR/Library): items with id, name, kinds "
          "(favourite, recent, template, live), SMILES, InChIKey, formula, average mass, rev and file paths. Filter by kind.",
          {"kind": {**_KIND, "description": "Only items of this kind"}},
          title="List the shared structure library", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("library_add", "Add a structure to the shared structure library as a favourite, template, recent or live item. Give a drawing "
          "(doc, optionally object ids) or a SMILES. Pictures are drawn by the engine with the FormChem drawing embedded. A structure already "
          "in the library gets the new kind instead of a copy (live items are always new).",
          {"doc": {"type": "string", "description": "Drawing id from list_open_documents; left out with smiles, or when one drawing is open"},
           "ids": {"type": "array", "items": {"type": "string"}, "description": "Object ids on the drawing's page to keep; default the whole first page"},
           "smiles": {"type": "string", "description": "A SMILES to add instead of a drawing"},
           "name": {"type": "string"},
           "kinds": {"type": "array", "items": _KIND, "description": "Default [\"favourite\"]"}},
          title="Add to the shared structure library", readOnlyHint=False, destructiveHint=True, idempotentHint=False, openWorldHint=False),
    _tool("live_structure_object", "The live structure object for a library item, the JSON a sibling Form app stores in its document "
          "(format formai-structure): id, rev, name, SMILES, InChIKey, the SVG picture with the FormChem drawing inside, the molfile and the size in points.",
          {"id": {"type": "string", "description": "Library item id (s and 10 letters or digits)"}}, ["id"],
          title="Read a live structure object", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
]
NAMES = frozenset(t["name"] for t in TOOLS)
MUTATING = frozenset({"library_add"})


def mutating(name: str, args: dict) -> bool:
    return name in MUTATING


def _page_doc(doc: dict, ids: list[str] | None) -> dict:
    out = copy.deepcopy(doc)
    page = out["pages"][0] if out.get("pages") else None
    if page is None:
        raise lib.LibraryError("The drawing has no page.", 422)
    out["pages"] = [page]
    if ids:
        missing = [i for i in ids if i not in (out.get("objects") or {})]
        if missing:
            raise lib.LibraryError(f"{missing[0]} is not an object of this drawing.", 422)
        page["order"] = [i for i in ids if i in page.get("order", [])] or list(ids)
        page["reactions"] = []
    return out


def _source(args: dict) -> dict:
    from app.services import model
    from app.services.store import STORE
    smiles = args.get("smiles")
    if isinstance(smiles, str) and smiles.strip():
        from rdkit import Chem
        from app.services.chem import convert
        mol = Chem.MolFromSmiles(smiles.strip())
        if mol is None or not mol.GetNumAtoms():
            raise lib.LibraryError(f"Could not read the SMILES {smiles.strip()}.", 422)
        doc = model.empty_document(str(args.get("name") or "Structure"))
        frag = convert.from_mol(mol)
        doc["objects"][frag["id"]] = frag
        doc["pages"][0]["order"].append(frag["id"])
        return doc
    doc_id = args.get("doc")
    if not doc_id:
        if len(STORE.sessions) != 1:
            raise lib.LibraryError("Name the drawing with doc (see list_open_documents) or give a SMILES.", 422)
        doc_id = next(iter(STORE.sessions))
    try:
        s = STORE.get(str(doc_id))
    except KeyError:
        raise lib.LibraryError(f"No open drawing has the id {doc_id}.", 404) from None
    with s.lock:
        snap = copy.deepcopy(s.doc)
    ids = args.get("ids") if isinstance(args.get("ids"), list) else None
    return _page_doc(snap, [str(i) for i in ids] if ids else None)


def _row(it: dict) -> dict:
    return {k: it.get(k) for k in ("id", "name", "kinds", "kind", "smiles", "inchikey", "formula", "mw", "rev", "svg", "mol", "png", "modified")}


def _line(it: dict) -> str:
    mw = f", {it['mw']:.3f} g/mol" if isinstance(it.get("mw"), (int, float)) else ""
    return f"{it['id']} {it.get('name') or ''} [{', '.join(it.get('kinds') or [])}] {it.get('formula') or it.get('smiles') or ''}{mw} rev {it.get('rev', 1)}"


async def call(name: str, args: dict, agent_name: str) -> dict:
    args = args if isinstance(args, dict) else {}
    try:
        if name == "library_list":
            found = await asyncio.to_thread(lib.listing, args.get("kind") or None)
            rows = [_row(it) for it in found["items"]]
            head = f"{len(rows)} item{'' if len(rows) == 1 else 's'} in the structure library at {lib.folder()}"
            text = head + (":\n" + "\n".join(_line(r) for r in rows[:40]) + (f"\n... and {len(rows) - 40} more" if len(rows) > 40 else "") if rows else ".")
            return _ok(text, {"folder": str(lib.folder()), "items": rows, "method": "mass: FormChem mass.average_mass with RDKit"})
        if name == "library_add":
            source = _source(args)
            kinds = args.get("kinds") if isinstance(args.get("kinds"), list) and args.get("kinds") else ["favourite"]
            item = await asyncio.to_thread(lib.add, source, args.get("name"), kinds)
            return _ok(f"Added to the structure library for {agent_name or 'the agent'}: {_line(item)}. Average mass by {item.get('method')}.", {"item": _row(item)})
        if name == "live_structure_object":
            obj = await asyncio.to_thread(lib.live_object, str(args.get("id") or ""))
            return _ok(f"Live structure object {obj['id']} rev {obj['rev']} ({obj.get('name') or obj.get('smiles')}): {len(obj['svg']):,} characters of SVG "
                       f"with the drawing inside and a {len(obj['molfile'].splitlines())}-line molfile.", obj)
    except lib.LibraryError as exc:
        return _fail(str(exc))
    return _fail(f"Unknown tool {name}.")
