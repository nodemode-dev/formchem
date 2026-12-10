import asyncio
import re

from rdkit import Chem

from app.services import mcp_contract
from app.services.chem import ENGINE, ids, isotopes

MAX_TEXT = 20_000
MAX_PEAKS_SAID = 12
SPACED_CHARGE = re.compile(r"^(.*\S)\s+(\d*)([+-])$")
TOOL = mcp_contract.checked({
    "name": "isotope_pattern",
    "title": "Read an isotope pattern",
    "description": "The isotope pattern of a molecule, as the Analysis panel's mass spectrum shows it: every peak's neutral mass, m/z and abundance relative to the base peak "
                   "(peaks within 0.01 Da merged, peaks under threshold percent dropped), the monoisotopic and average mass and the common adduct ions. "
                   "Give a formula (C13H18O2, C6H5Br, SO4 2-), a SMILES, or a drawing's structures (doc with optional objects; isotopes drawn on atoms are kept). "
                   "Labels and R-groups that have no element are left out and said so. Changes nothing.",
    "inputSchema": {"type": "object", "properties": {
        "formula": {"type": "string", "description": "Molecular formula with an optional charge at the end, such as C8H10N4O2 or C6H5NH3+"},
        "smiles": {"type": "string", "description": "SMILES of one structure (dots allowed)"},
        "doc": {"type": "string", "description": "Drawing id from list_open_documents; may be left out when one drawing is open"},
        "objects": {"type": "array", "items": {"type": "string"}, "description": "Fragment ids; default every structure of the drawing"},
        "threshold": {"type": "number", "description": "Smallest peak kept, in percent of the base peak (0 to 100, default 0.1)"},
    }},
    "annotations": {"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False},
})
TOOLS = [TOOL]
NAMES = frozenset({TOOL["name"]})


def mutating(name: str, args: dict) -> bool:
    return False


def _threshold(args: dict) -> float:
    from app.routers.mcp import ToolError
    value = args.get("threshold")
    if value is None:
        return isotopes.THRESHOLD
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 <= value <= 100:
        raise ToolError("threshold is a percent of the base peak from 0 to 100.")
    return float(value)


def of_formula(text: str, level: float) -> dict:
    spaced = SPACED_CHARGE.match(text.strip())
    if spaced:
        counts, _ = isotopes.parse_formula(spaced.group(1))
        n = int(spaced.group(2) or 1)
        charge = n if spaced.group(3) == "+" else -n
    else:
        counts, charge = isotopes.parse_formula(text)
    return {**isotopes.from_counts(counts, charge, level), "warnings": [], "engine": ENGINE}


def of_smiles(text: str, level: float) -> dict:
    mol = Chem.MolFromSmiles(text)
    if mol is None:
        raise ValueError("smiles is not a valid SMILES")
    counts, labels, charge = ids.formula_counts(mol)
    if not counts:
        raise ValueError("the structure has no atoms with an element")
    out = isotopes.from_counts(counts, charge, level)
    out["warnings"] = [{"code": "incomplete", "text": f"{len(labels)} label(s) are not counted in the isotope pattern."}] if labels else []
    out["engine"] = ENGINE
    return out


def describe(r: dict) -> str:
    peaks = r["peaks"]
    shown = sorted(peaks, key=lambda p: -p["abundance"])[:MAX_PEAKS_SAID]
    shown.sort(key=lambda p: p["mass"])
    z = abs(r["charge"]) or 1
    head = f"{r['formula']}: monoisotopic {r['monoisotopic']:.4f}, average {r['average']:.4f}"
    peak_text = ", ".join(f"{p['mz'] if z > 1 else p['mass']:.4f} ({p['abundance']:.2f} %)" for p in shown)
    more = f" and {len(peaks) - len(shown)} smaller" if len(peaks) > len(shown) else ""
    adducts = "; ".join(f"{a['ion']} {a['mz']:.4f}" for a in r["adducts"])
    notes = "".join(f" Note: {w['text']}" for w in r.get("warnings") or [])
    return f"{head}. Peaks{' (m/z)' if z > 1 else ''}: {peak_text}{more}. Ions: {adducts}. Method: {r['method']} ({r.get('engine', ENGINE)}).{notes}"


async def call(name: str, args: dict, agent_name: str) -> dict:
    from app.routers import mcp
    if name not in NAMES:
        return mcp._fail(f"Unknown tool {name}.")
    args = args if isinstance(args, dict) else {}
    level = _threshold(args)
    for key, fn in (("formula", of_formula), ("smiles", of_smiles)):
        text = str(args.get(key) or "").strip()
        if not text:
            continue
        if len(text) > MAX_TEXT:
            raise mcp.ToolError(f"{key} is limited to {MAX_TEXT:,} characters.")
        try:
            out = await asyncio.to_thread(fn, text, level)
        except ValueError as exc:
            raise mcp.ToolError(f"{exc}.") from None
        return mcp._ok(describe(out), out)
    src, _ = mcp._analysis_source(args, keep=("objects",))
    if not src.fragments:
        raise mcp.ToolError("This drawing has no structures yet. Give formula or smiles instead.")
    from app.routers import analysis
    out = await asyncio.to_thread(analysis._each, src, lambda f: {**isotopes.pattern(f, src.expansions, level), "engine": ENGINE})
    lines = [f"{fid}: {r['error']}" if "error" in r else f"{fid}: {describe(r)}" for fid, r in out["fragments"].items()]
    return mcp._ok("\n".join(lines), {"doc": src.doc, **out})
