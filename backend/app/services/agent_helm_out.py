import asyncio

from rdkit import Chem

from app.services import helm, mcp_contract
from app.services.chem import ids, perceive

MAX_TEXT = 200_000
MAX_ATOMS = 5000
TOOL = mcp_contract.checked({
    "name": "export_helm",
    "title": "Write a biopolymer as HELM",
    "description": "Writes a peptide, nucleic acid or linker as HELM version 2 text, as Copy as HELM does: the structure is cut at amide and phosphodiester bonds, every piece is matched "
                   "to FormChem's own monomer data (the 20 amino acids and D forms, [Aib], [Nle], [Orn], [Sar], [Hyp], [pE], caps [ac] and [am], sugars R and [dR], phosphate P, "
                   "bases A, C, G, U and T), and the HELM written is read back and compared by InChIKey; only a HELM that reads back to the same structure is offered. "
                   "Give smiles, a molfile, or a drawing's structure (doc and object). When a piece has no monomer the answer says which and no HELM is given. Changes nothing.",
    "inputSchema": {"type": "object", "properties": {
        "smiles": {"type": "string", "description": "SMILES of the biopolymer"},
        "molfile": {"type": "string", "description": "MDL molfile of the biopolymer"},
        "doc": {"type": "string", "description": "Drawing id from list_open_documents; may be left out when one drawing is open"},
        "object": {"type": "string", "description": "Fragment id; may be left out when the drawing has one structure"},
    }},
    "annotations": {"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False},
})
TOOLS = [TOOL]
NAMES = frozenset({TOOL["name"]})


def mutating(name: str, args: dict) -> bool:
    return False


def _from_fragment(frag: dict, expansions: dict | None) -> Chem.Mol:
    if len(frag.get("atoms") or {}) > MAX_ATOMS:
        raise ValueError(f"structures over {MAX_ATOMS} atoms are not written as HELM")
    conv = perceive.prepare(frag, expansions)
    if any(a.GetAtomicNum() == 0 for a in conv.mol.GetAtoms()):
        raise ValueError("the structure holds labels, R-groups or any-atoms, which have no HELM monomer")
    text = ids.smiles(ids.identifier_mol(conv.mol))
    mol = Chem.MolFromSmiles(text) if text else None
    if mol is None:
        raise ValueError("the structure could not be read as a molecule (check valences)")
    return mol


def write(mol: Chem.Mol) -> dict:
    return helm.from_mol(mol)


def describe(out: dict) -> str:
    m = out["method"]
    if not out["ok"]:
        return f"No HELM: {out['reason']} ({m['reader']}, {m['monomers']})"
    notes = "".join(f" Note: {w['text']}" for w in out["warnings"][:4])
    return f"{out['helm']}\nRead back to the same structure by {m['reader']} ({m['monomers']}); formula {out.get('formula')}, average mass {out.get('average_mass'):.2f} ({m['mass']}).{notes}"


async def call(name: str, args: dict, agent_name: str) -> dict:
    from app.routers import mcp
    if name not in NAMES:
        return mcp._fail(f"Unknown tool {name}.")
    args = args if isinstance(args, dict) else {}
    mol = None
    for key, reader in (("smiles", Chem.MolFromSmiles), ("molfile", Chem.MolFromMolBlock)):
        text = args.get(key)
        if isinstance(text, str) and text.strip():
            if len(text) > MAX_TEXT:
                raise mcp.ToolError(f"{key} is limited to {MAX_TEXT:,} characters.")
            mol = reader(text.strip() if key == "smiles" else text)
            if mol is None:
                raise mcp.ToolError(f"{key} could not be read as a molecule.")
            break
    data: dict = {}
    if mol is None:
        src, _ = mcp._analysis_source(args)
        if len(src.fragments) != 1:
            raise mcp.ToolError("Give object, the fragment to write." if src.fragments else "This drawing has no structures yet.")
        try:
            mol = await asyncio.to_thread(_from_fragment, src.one, src.expansions)
        except ValueError as exc:
            raise mcp.ToolError(f"{exc}.") from None
        data = {"doc": src.doc, "object": next(iter(src.fragments))}
    out = await asyncio.to_thread(write, mol)
    return mcp._ok(describe(out), {**data, **out})
