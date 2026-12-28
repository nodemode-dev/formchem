import asyncio

from app.core import native
from app.services import mcp_contract
from app.services.chem import abbrev


_tool = mcp_contract.described


_LABEL = {"type": "string", "description": "The abbreviation as typed on an atom, for example Bnz or Lnk (a letter, then up to 15 letters, digits, ( ) * + or -)"}

TOOLS = [
    _tool("abbreviation_list", "The abbreviation library the canvas uses: every built-in and user entry (label, reversed label, SMILES with * at the attachment "
          "point, category, source), the path of the user library file and any errors in it. With label it answers for that one label, also reading it as "
          "a condensed formula such as CH2CH2OH, with the group formula.",
          {"label": _LABEL, "filter": {"type": "string", "description": "Only labels or categories containing this text"}},
          title="List the abbreviations", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("abbreviation_define", "Adds an abbreviation to the person's user library (abbreviations.json in FormChem's data folder). The canvas uses it at once. "
          "smiles has one * at the attachment atom, or [*:1], [*:2] for ordered attachment points. A label that is also an element symbol needs "
          "prefer true; an existing user label needs replace true.",
          {"label": _LABEL, "smiles": {"type": "string"}, "reversed": {"type": "string", "description": "Label shown when drawn on the left, for example TsO for OTs"},
           "category": {"type": "string", "enum": list(abbrev.USER_CATEGORIES)}, "prefer": {"type": "boolean"}, "replace": {"type": "boolean"}},
          ["label", "smiles"], title="Define an abbreviation", readOnlyHint=False, destructiveHint=True, idempotentHint=True, openWorldHint=False),
    _tool("abbreviation_remove", "Removes an abbreviation from the person's user library. Built-in entries cannot be removed.", {"label": _LABEL}, ["label"],
          title="Remove an abbreviation", readOnlyHint=False, destructiveHint=True, idempotentHint=True, openWorldHint=False),
]
NAMES = frozenset(t["name"] for t in TOOLS)


def mutating(name: str, args: dict) -> bool:
    return name in ("abbreviation_define", "abbreviation_remove")


def _ok(text: str, data: dict | None = None) -> dict:
    out = {"content": [{"type": "text", "text": text}]}
    if data is not None:
        out["structuredContent"] = data
    return out


def _fail(text: str) -> dict:
    return {"content": [{"type": "text", "text": text}], "isError": True}


def abbreviation_list(args: dict) -> dict:
    label = str(args.get("label") or "").strip()
    if label:
        found = abbrev.preview(label)
        if found is None:
            return _fail(f"{label} is not a library abbreviation and does not read as a condensed formula.")
        found = {k: v for k, v in found.items() if k != "fragment"}
        return _ok(f"{label}: {found['kind']}, {found['smiles']}, group formula {found['formula']}.", found)
    rows = abbrev.library()
    f = str(args.get("filter") or "").strip().lower()
    if f:
        rows = [r for r in rows if f in r["label"].lower() or f in r["category"].lower()]
    path = abbrev.user_path()
    data = {"abbreviations": rows, "user_file": str(path) if path else None, "user_errors": abbrev.user_errors(), "method": abbrev.METHOD}
    user = sum(1 for r in rows if r["source"] == "user")
    return _ok(f"{len(rows)} abbreviations ({user} from the user library).", data)


def abbreviation_define(args: dict) -> dict:
    out = abbrev.save_user(str(args.get("label") or ""), str(args.get("smiles") or ""), args.get("reversed") if isinstance(args.get("reversed"), str) else None,
                           args.get("category") if isinstance(args.get("category"), str) else None, args.get("prefer") is True, args.get("replace") is True)
    verb = "Replaced" if out["replaced"] else "Added"
    shadow = " It now wins over the built-in entry of the same name." if out["shadows_builtin"] else ""
    return _ok(f"{verb} {out['label']} ({out['smiles']}) in {out['path']}.{shadow}", out)


def abbreviation_remove(args: dict) -> dict:
    label = str(args.get("label") or "").strip()
    if not abbrev.remove_user(label):
        return _fail(f"{label} is not in the user abbreviation library.")
    return _ok(f"Removed {label} from the user abbreviation library.", {"removed": label})


HANDLERS = {"abbreviation_list": abbreviation_list, "abbreviation_define": abbreviation_define, "abbreviation_remove": abbreviation_remove}


async def call(name: str, args: dict, agent_name: str) -> dict:
    fn = HANDLERS.get(name)
    if fn is None:
        return _fail(f"There is no abbreviation tool {name}.")
    try:
        return await asyncio.to_thread(fn, args if isinstance(args, dict) else {})
    except ValueError as exc:
        return _fail(str(exc))
    except Exception as exc:
        return _fail(f"{name} failed: {native.said(exc)}")
