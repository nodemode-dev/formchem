import asyncio

from rdkit import Chem

from app.core.native import available
from app.services import mcp_contract
from app.services.chem import ids, mass

MAX_SMILES = 20_000
PT = Chem.GetPeriodicTable() if available("rdkit") else Chem.PeriodicTable
METHOD = "element and charge conservation solved exactly over the rationals (the null space of the element-by-species matrix), smallest whole numbers up to 50"
TOOL = mcp_contract.checked({
    "name": "balance_reaction",
    "title": "Balance a reaction",
    "description": "Balances a reaction with the same solver as the window's Balance Reaction: element and charge counts of each species, the one-dimensional null space of the "
                   "element matrix scaled to the smallest whole numbers (at most 50). Give smiles, a reaction SMILES such as CCC.O=O>>O=C=O.O, to balance text without a drawing; "
                   "or a drawing's reaction step (doc, reaction and step from perceive_reactions; left out when the drawing has one step) to check it, and apply true to write "
                   "the coefficients the solver found, or the coefficients you give as {object id: n}, into the step as one undo step (they are drawn before each structure). "
                   "When no coefficients balance the step the answer suggests co-products to add (water, HCl, CO2 and others) and nothing is written.",
    "inputSchema": {"type": "object", "properties": {
        "smiles": {"type": "string", "description": "Reaction SMILES reactants>agents>products (agents are not counted)"},
        "doc": {"type": "string", "description": "Drawing id from list_open_documents; may be left out when one drawing is open"},
        "reaction": {"type": "string", "description": "Reaction id from perceive_reactions"},
        "step": {"type": "string", "description": "Step id from perceive_reactions"},
        "coefficients": {"type": "object", "description": "Object id to whole number 1 to 999, written instead of the solver's answer (apply true)"},
        "apply": {"type": "boolean", "description": "Write the coefficients into the step as one undo step (default false: only check)"},
    }},
    "annotations": {"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False},
})
LABEL = "Balance reaction"
TOOLS = [TOOL]
NAMES = frozenset({TOOL["name"]})


def mutating(name: str, args: dict) -> bool:
    return name in NAMES and args.get("apply") is True and not args.get("smiles")


def _species(smiles: str) -> dict:
    mol = Chem.MolFromSmiles(smiles)
    if mol is None:
        raise ValueError(f"{smiles} is not a valid SMILES")
    found, labels, charge = ids.formula_counts(mol)
    if labels or any(z == 0 for z, _ in found):
        raise ValueError(f"{smiles} holds atoms without an element, which cannot be counted")
    counts: dict[str, int] = {}
    for (z, _iso), n in found.items():
        sym = PT.GetElementSymbol(z)
        counts[sym] = counts.get(sym, 0) + n
    return {"smiles": smiles, "counts": counts, "charge": charge, "formula": ids.formula(mol), "mw": round(mass.average_mass(mol), 4)}


def balance_smiles(text: str) -> dict:
    from app.services.chem import balance
    parts = text.split(">")
    if len(parts) != 3:
        raise ValueError("give a reaction SMILES with two > signs: reactants>agents>products")
    sides = []
    for part in (parts[0], parts[2]):
        names = [s for s in part.strip().split(".") if s]
        if not names:
            raise ValueError("both sides need at least one structure")
        sides.append([_species(s) for s in names])
    left, right = sides
    ints = balance.solve(left, right)
    out: dict = {"balanced_as_written": ints is not None and all(n == 1 for n in ints), "coefficients": None, "co_products": [], "method": METHOD}
    if ints is not None:
        out["coefficients"] = [{"smiles": s["smiles"], "formula": s["formula"], "side": side, "coefficient": n}
                               for (s, side), n in zip([(s, "left") for s in left] + [(s, "right") for s in right], ints)]
        out["equation"] = _equation(left, right, ints)
    else:
        for o in balance._co_products(left, right):
            extra = [{"formula": ids.formula(Chem.MolFromSmiles(a["smiles"])) or a["name"]} for a in o["add"]]
            ints = o["coefficients"] + [a["coefficient"] for a in o["add"]]
            out["co_products"].append({"add": o["add"], "coefficients": o["coefficients"], "equation": _equation(left, right + extra, ints)})
    return out


def _equation(left: list[dict], right: list[dict], ints: list[int]) -> str:
    term = lambda s, n: f"{'' if n == 1 else n}{s['formula']}"
    return " + ".join(term(s, n) for s, n in zip(left, ints)) + " -> " + " + ".join(term(s, n) for s, n in zip(right, ints[len(left):]))


def _check_text(checked: dict) -> list[str]:
    lines = [("Balanced." if checked["balanced"] else "Not balanced.") + " " + "; ".join(
        f"{s['coefficient']} x {s['formula'] or s['id']} ({s['role']})" for s in checked["species"])]
    sug = checked.get("suggestion") or {}
    if sug.get("coefficients"):
        lines.append("Solver: " + ", ".join(f"{k} {v}" for k, v in sug["coefficients"].items()))
    for o in sug.get("co_products") or []:
        lines.append("Add " + " and ".join(f"{a['coefficient']} {a['name']} ({a['smiles']})" for a in o["add"]) + " to the products, with "
                     + ", ".join(f"{k} {v}" for k, v in o["coefficients"].items()))
    lines.extend(f"Note: {w['text']}" for w in checked["warnings"][:6])
    return lines


async def call(name: str, args: dict, agent_name: str) -> dict:
    from app.routers import mcp
    from app.services.chem import balance, reactions
    if name not in NAMES:
        return mcp._fail(f"Unknown tool {name}.")
    args = args if isinstance(args, dict) else {}
    text = str(args.get("smiles") or "").strip()
    if text:
        if len(text) > MAX_SMILES:
            raise mcp.ToolError(f"smiles is limited to {MAX_SMILES:,} characters.")
        try:
            out = await asyncio.to_thread(balance_smiles, text)
        except ValueError as exc:
            raise mcp.ToolError(f"{exc}.") from None
        if out["coefficients"]:
            said = ("Already balanced: " if out["balanced_as_written"] else "Balanced: ") + out["equation"]
        elif out["co_products"]:
            said = "No coefficients balance it as written. " + " Or: ".join(
                "add " + " and ".join(a["name"] for a in o["add"]) + f" ({o['equation']})" for o in out["co_products"]) + "."
        else:
            said = "No whole-number coefficients up to 50 balance it, with or without a common co-product."
        return mcp._ok(f"{said} (method: {METHOD})", out)
    doc_id, doc = mcp._drawing(args)
    page, reaction, step = mcp._reaction_step(doc, args)
    checked = await asyncio.to_thread(balance.check, doc, step)
    if args.get("apply") is not True:
        return mcp._ok("\n".join([f"Step {step['id']} of reaction {reaction['id']}:", *_check_text(checked)]),
                       {"doc": doc_id, "reaction": reaction["id"], "step": step["id"], "check": checked, "method": METHOD})
    wanted = args.get("coefficients")
    if wanted is None:
        wanted = (checked.get("suggestion") or {}).get("coefficients")
        if wanted is None:
            raise mcp.ToolError("Nothing to write: " + ("the step is already balanced." if checked["balanced"] else
                                "no coefficients balance it as drawn; add the suggested co-products first.\n" + "\n".join(_check_text(checked))))
    elif not isinstance(wanted, dict) or not all(isinstance(k, str) and isinstance(v, int) and not isinstance(v, bool) and 1 <= v <= 999 for k, v in wanted.items()):
        raise mcp.ToolError("coefficients maps object ids of the step to whole numbers from 1 to 999.")
    ops = balance.coefficient_ops(reactions.step_path(page["id"], reaction["id"], step["id"]), step, wanted)
    done = await mcp._apply(mcp.Agent("", agent_name), doc_id, LABEL, ops)
    _, after = mcp._drawing({"doc": doc_id})
    _, _, step2 = mcp._reaction_step(after, {"reaction": reaction["id"], "step": step["id"]})
    final = await asyncio.to_thread(balance.check, after, step2)
    head = f"Wrote the coefficients of step {step['id']} as one undo step (rev {done['rev']})." if done else f"Step {step['id']} already had these coefficients."
    return mcp._ok("\n".join([head, *_check_text(final)]), {"doc": doc_id, "reaction": reaction["id"], "step": step["id"], "changed": bool(done),
                                                           "rev": done["rev"] if done else None, "coefficients": step2.get("coefficients") or {}, "check": final, "method": METHOD})
