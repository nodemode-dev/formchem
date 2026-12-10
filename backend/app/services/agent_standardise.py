import asyncio

from rdkit import Chem

from app.services import mcp_contract
from app.services.chem import ENGINE, standardise

MAX_SMILES = 50_000
_STEP_NAMES = list(standardise.ORDER)
TOOL = mcp_contract.checked({
    "name": "standardise",
    "title": "Standardise structures",
    "description": "Standardises structures with the same steps as the window's Structure > Standardise: " + "; ".join(f"{k} ({label})" for k, label, _ in standardise.STEPS)
                   + f". Without steps the default set runs ({', '.join(standardise.DEFAULT)}); a step can be added or dropped with + or - (\"default -strip_h +tautomer\"). "
                   "Give smiles to standardise text without a drawing (nothing changes anywhere), or doc with optional objects to standardise structures of a drawing: "
                   "apply true writes the result as one undo step (atom ids kept where the atom survives), apply false (the default) only reports. "
                   "Answers with the SMILES before and after, each step that changed something with what it did, and the method of every step.",
    "inputSchema": {"type": "object", "properties": {
        "smiles": {"type": "string", "description": "SMILES to standardise without a drawing"},
        "doc": {"type": "string", "description": "Drawing id from list_open_documents; may be left out when one drawing is open"},
        "objects": {"type": "array", "items": {"type": "string"}, "description": "Fragment ids to standardise; default every structure of the drawing"},
        "steps": {"description": f"Step names ({', '.join(_STEP_NAMES)}), default, all, with + or - before a name; a list or one string",
                  "anyOf": [{"type": "string"}, {"type": "array", "items": {"type": "string", "enum": _STEP_NAMES}}]},
        "apply": {"type": "boolean", "description": "Write the standardised structures into the drawing as one undo step (default false)"},
    }},
    "annotations": {"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False},
})
LABEL = "Standardise"
TOOLS = [TOOL]
NAMES = frozenset({TOOL["name"]})


def mutating(name: str, args: dict) -> bool:
    return name in NAMES and args.get("apply") is True and not args.get("smiles")


def _steps(args: dict) -> list[str]:
    from app.routers.mcp import ToolError
    try:
        steps = standardise.parse_steps(args.get("steps"))
    except ValueError as exc:
        raise ToolError(f"{exc}. Steps are {', '.join(_STEP_NAMES)}.") from None
    if not steps:
        raise ToolError("Choose at least one step.")
    return steps


def _report_lines(report: list[dict]) -> list[str]:
    lines = []
    for row in report:
        if row.get("error"):
            lines.append(f"- {row['label']}: failed ({row['error']})")
        elif row.get("changed"):
            lines.append(f"- {row['label']}: {row.get('detail') or 'changed'}")
    return lines or ["- no step changed anything"]


def _methods(steps: list[str]) -> dict:
    return {s: standardise.METHODS[s] for s in standardise.ORDER if s in steps}


def standardise_smiles(text: str, steps: list[str]) -> dict:
    mol = Chem.MolFromSmiles(text)
    if mol is None:
        raise ValueError("smiles is not a valid SMILES")
    final, report = standardise.run(mol, steps)
    return {"before": standardise.smiles(mol), "after": standardise.smiles(final), "steps": report, "methods": _methods(steps), "engine": ENGINE}


async def call(name: str, args: dict, agent_name: str) -> dict:
    from app.routers import mcp
    if name not in NAMES:
        return mcp._fail(f"Unknown tool {name}.")
    args = args if isinstance(args, dict) else {}
    steps = _steps(args)
    text = str(args.get("smiles") or "").strip()
    if text:
        if len(text) > MAX_SMILES:
            raise mcp.ToolError(f"smiles is limited to {MAX_SMILES:,} characters.")
        try:
            out = await asyncio.to_thread(standardise_smiles, text, steps)
        except ValueError as exc:
            raise mcp.ToolError(f"{exc}.") from None
        lines = [f"{out['before']} -> {out['after']} ({ENGINE}, rdMolStandardize)", *_report_lines(out["steps"])]
        return mcp._ok("\n".join(lines), out)
    src, _ = mcp._analysis_source(args, keep=("objects",))
    if not src.fragments:
        raise mcp.ToolError("This drawing has no structures yet.")
    doc_id, doc = mcp._drawing({"doc": src.doc})
    try:
        out = await asyncio.to_thread(standardise.standardise_fragments, src.fragments, steps, src.expansions, doc)
    except ValueError as exc:
        raise mcp.ToolError(f"Could not standardise: {exc}.") from None
    tx = out.pop("tx")
    done = None
    if args.get("apply") is True and tx:
        done = await mcp._apply(mcp.Agent("", agent_name), doc_id, LABEL, tx["ops"])
    if done:
        head = f"Standardised {len(src.fragments)} structure(s) of {doc_id} as one undo step (rev {done['rev']})."
    elif args.get("apply") is True:
        head = f"Standardising {doc_id} changes nothing."
    else:
        head = f"Preview for {doc_id} (nothing written; call again with apply true to write it)" + ("." if out["changed"] else ": no change.")
    lines = [head, f"{out['before']} -> {out['after']} ({ENGINE}, rdMolStandardize)", *_report_lines(out["steps"])]
    lines.extend(f"Note: {w['text']}" for w in out["warnings"][:6])
    data = {**out, "doc": doc_id, "applied": bool(done), "rev": done["rev"] if done else None, "methods": _methods(steps)}
    return mcp._ok("\n".join(lines), data)
