import asyncio

from app.services import helm, mcp_contract
from app.services.chem import DEFAULT_BOND_LENGTH

MAX_HELM = 100_000
TOOL = mcp_contract.checked({
    "name": "draw_from_helm",
    "title": "Draw a biopolymer from HELM",
    "description": "Draws a peptide, nucleic acid or linker written in HELM version 2 notation in a drawing, as atoms, with FormChem's scored 2D layout, placed in free space as one undo step. "
                   "Reads simple polymers such as PEPTIDE1{A.G.C}, RNA1{R(A)P.R(U)} and CHEM1{[[*:1]CCO[*:2]]}, connections such as PEPTIDE1,PEPTIDE1,1:R3-6:R3 (disulfides, cyclisation) "
                   "and empty group and annotation sections, against FormChem's own monomer data: the 20 amino acids and their D forms ([dA] and so on), [Aib], [Nle], [Orn], [Sar], [Hyp], [pE], "
                   "the caps [ac] and [am], the sugars R and [dR], phosphate P and the bases A, C, G, U and T. With no drawing open it makes one. "
                   "Returns the new ids, SMILES, InChIKey, formula, average and monoisotopic mass with their method and version, and a picture; text it cannot read is refused with the character where reading stopped.",
    "inputSchema": {"type": "object", "properties": {
        "helm": {"type": "string", "description": "HELM text, such as PEPTIDE1{C.Y.I.Q.N.C.P.L.G.[am]}$PEPTIDE1,PEPTIDE1,1:R3-6:R3$$$V2.0"},
        "doc": {"type": "string", "description": "Drawing id from list_open_documents; may be left out when one drawing is open or the window shows one"},
        "x": {"type": "number", "description": "Left edge in points; left out: free space"},
        "y": {"type": "number", "description": "Top edge in points; left out: free space"},
        "name": {"type": "string", "description": "Name given to the new structure; left out, the HELM text (shortened) is used"},
    }, "required": ["helm"]},
    "annotations": {"readOnlyHint": False, "destructiveHint": False, "idempotentHint": False, "openWorldHint": False},
})
LABEL = "Draw from HELM"
TOOLS = [TOOL]
NAMES = frozenset({TOOL["name"]})


def mutating(name: str, args: dict) -> bool:
    return name in NAMES


class HelmToolError(ValueError):
    pass


def _short(text: str, n: int = 80) -> str:
    one = " ".join(text.split())
    return one if len(one) <= n else one[: n - 3] + "..."


def prepare(args: dict) -> dict:
    text = str(args.get("helm") or "").strip()
    if not text:
        raise HelmToolError("Give helm, such as PEPTIDE1{G.G}$$$$V2.0.")
    if len(text) > MAX_HELM:
        raise HelmToolError(f"HELM text is limited to {MAX_HELM:,} characters.")
    found = helm.read(text, DEFAULT_BOND_LENGTH, (0.0, 0.0), True)
    if not found["ok"]:
        err = found["error"] or {}
        pos = int(err.get("position") or 0)
        near = text[max(0, pos - 12): pos + 12]
        raise HelmToolError(f"Could not read the HELM at character {pos + 1} (near \"{near}\"): {err.get('text', 'not HELM')} Fix it and retry.")
    return found


def summary(found: dict) -> str:
    chains = ", ".join(f"{p['id']} ({p['monomers']} monomers)" for p in found["polymers"])
    m = found["method"]
    return (f"Read {chains}" + (f" with {found['connections']} connection{'' if found['connections'] == 1 else 's'}" if found["connections"] else "")
            + f" by {m['reader']} with {m['monomers']}: {found['formula']}, average mass {found['average_mass']:.2f}, monoisotopic mass {found['exact_mass']:.4f} "
            + f"({m['mass']}), InChIKey {found['inchikey'] or 'none'}. " + "".join(f"Note: {w['text']} " for w in found["warnings"][:4]))


async def call(name: str, args: dict, agent_name: str) -> dict:
    from app.routers import mcp
    if name not in NAMES:
        return {"content": [{"type": "text", "text": f"Unknown tool {name}."}], "isError": True}
    return await t_draw_from_helm(mcp.Agent("", agent_name), args if isinstance(args, dict) else {})


async def t_draw_from_helm(a, args: dict) -> dict:
    from app.routers import mcp
    try:
        found = await asyncio.to_thread(prepare, args)
    except HelmToolError as exc:
        raise mcp.ToolError(str(exc)) from None
    name = str(args.get("name") or "").strip()[:200] or _short(str(args.get("helm")))
    out = await mcp._draw(a, {**args, "name": name}, found["molfile"], "molfile", LABEL, "biopolymer")
    if not out.get("isError"):
        out["content"][0]["text"] = summary(found) + out["content"][0]["text"]
        out.setdefault("structuredContent", {})["helm"] = {k: found.get(k) for k in ("helm", "smiles", "inchikey", "formula", "average_mass", "exact_mass",
                                                                                      "polymers", "connections", "heavy_atoms", "layout", "method", "warnings")}
    return out
