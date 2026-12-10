from fastapi import HTTPException

from app.services import mcp_contract
from app.services.xtb import CREST_LIMIT, MAX_LIMIT, OPT_LEVELS, XTB_LIMIT, solvents

_DOC = {"type": "string", "description": "Drawing id from list_open_documents; may be left out when one drawing is open or the window shows one"}
_FRAG = {"type": "string", "description": "Fragment id (or a 3D object bound to one); may be left out when the drawing has one structure"}
_METHOD = {"type": "string", "enum": ["gfn2", "gfnff"], "description": "gfn2 (GFN2-xTB, default) or gfnff (GFN-FF force field)"}
_CHARGE = {"type": "integer", "description": "Total charge; default the sum of the drawn formal charges"}
_UHF = {"type": "integer", "description": "Unpaired electrons; default the drawn radicals"}
_SOLVENT = {"type": "string", "enum": ["none", *[k for k, _ in solvents.ALPB]], "description": "Implicit solvent (ALPB); default none, the gas phase"}
_LIMIT = {"type": "number", "description": f"Time limit in seconds (default {XTB_LIMIT} for xtb, {CREST_LIMIT} for CREST, at most {MAX_LIMIT})"}
_THREADS = {"type": "integer", "description": "Threads; default the Preferences setting"}
NOT_SHIPPED = ("xtb and CREST are LGPL programs FormChem does not include or download: they run only when the person has installed them "
               "(on PATH or at the path set in Preferences > 3D); otherwise the tool says where to get them.")


_tool = mcp_contract.described


TOOLS = [
    _tool("xtb_optimise", "Optimises the shown conformer of a structure with the xtb program (GFN2-xTB or GFN-FF, optional ALPB implicit solvent), or with "
          "single_point computes the energy without moving atoms, then stores the result as the structure's conformers as one undo step. A structure "
          "without 3D coordinates is built first (ETKDGv3+MMFF94). Answers with the total energy in hartree and kcal/mol, the HOMO-LUMO gap, whether the "
          "optimisation converged, and the program, version, method and solvent. Waits until xtb finishes or the time limit stops it. " + NOT_SHIPPED,
          {"doc": _DOC, "object": _FRAG, "method": _METHOD, "charge": _CHARGE, "uhf": _UHF, "solvent": _SOLVENT,
           "single_point": {"type": "boolean", "description": "Energy only, no optimisation (default false)"},
           "scope": {"type": "string", "enum": ["shown", "all"], "description": "The shown conformer (default for optimisation) or every stored conformer (default for single_point)"},
           "level": {"type": "string", "enum": list(OPT_LEVELS), "description": "Optimisation convergence level (default normal)"},
           "conformer": {"type": "string", "description": "Conformer id (c...) to start from; default the shown one"}, "threads": _THREADS, "limit": _LIMIT},
          title="Optimise with xtb", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("crest_conformers", "Searches conformers of a structure with the CREST program (metadynamics with GFN2-xTB or GFN-FF, optional ALPB solvent) and "
          "replaces the structure's conformers with the ensemble within ewin kcal/mol, at most keep, as one undo step; the lowest becomes the shown one. "
          "Answers with relative energies and Boltzmann populations at 298.15 K, and the program, version, method and solvent. CREST can take minutes to hours; "
          "the tool waits until it finishes or the time limit stops it. " + NOT_SHIPPED,
          {"doc": _DOC, "object": _FRAG, "method": _METHOD, "charge": _CHARGE, "uhf": _UHF, "solvent": _SOLVENT,
           "ewin": {"type": "number", "description": "Energy window in kcal/mol (default 6)"}, "keep": {"type": "integer", "description": "Most conformers kept, 1 to 200 (default 20)"},
           "threads": _THREADS, "limit": _LIMIT},
          title="Search conformers with CREST", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
]
NAMES = frozenset(t["name"] for t in TOOLS)
KEYS = ("method", "charge", "uhf", "solvent", "scope", "level", "conformer", "threads", "limit", "ewin", "keep", "single_point")


def body(args: dict, fid: str) -> dict:
    return {"object": fid, **{k: args[k] for k in KEYS if args.get(k) is not None}, "wait": True}


def _energy(c: dict) -> str:
    eh, kcal = c.get("energy_eh"), c.get("energy")
    if not isinstance(eh, (int, float)):
        return "no energy"
    return f"{eh:.8f} Eh ({kcal:.2f} kcal/mol)" if isinstance(kcal, (int, float)) else f"{eh:.8f} Eh"


def _ended(job: dict) -> None:
    if job.get("state") == "done":
        return
    tail = "\n".join(job.get("tail") or [])
    raise HTTPException(422, f"{job.get('title')} {job.get('state')}: {job.get('error')}" + (f"\nLast lines:\n{tail}" if tail else ""))


def _notes(job: dict) -> str:
    return "".join(f" Note: {w.get('text')}" for w in (job.get("report") or {}).get("warnings", [])[:5] if isinstance(w, dict) and w.get("text"))


async def optimise(doc_id: str, payload: dict) -> dict:
    from app.routers import xtb as routes

    single = payload.pop("single_point", False) is True
    job = await routes.start_job(doc_id, "single" if single else "optimise", payload)
    _ended(job)
    rows = job.get("conformers") or []
    head = (f"{job['title']} of {job['object']} with {job['label']} done in {job['elapsed']} s; "
            f"{len(rows)} conformer{'' if len(rows) == 1 else 's'} stored, shown {rows[0]['id'] if rows else None}. One undo step (rev {job.get('rev')}).")
    lines = [head + _notes(job)]
    for c in rows[:20]:
        conv = "" if c.get("converged") is None else ", converged" if c.get("converged") else ", NOT converged"
        gap = f", HOMO-LUMO gap {c['gap_ev']:.3f} eV" if isinstance(c.get("gap_ev"), (int, float)) else ""
        lines.append(f"- {c['id']}: {_energy(c)}{gap}{conv}")
    return {"text": "\n".join(lines), "data": job}


async def crest(doc_id: str, payload: dict) -> dict:
    from app.routers import xtb as routes

    job = await routes.start_job(doc_id, "crest", payload)
    _ended(job)
    rows = job.get("conformers") or []
    rep = job.get("report") or {}
    lines = [f"CREST kept {len(rows)} of {rep.get('found')} conformers of {job['object']} with {job['label']} in {job['elapsed']} s; "
             f"shown: {rows[0]['id'] if rows else None}. One undo step (rev {job.get('rev')})." + _notes(job)]
    for c in rows[:20]:
        rel = c.get("relative")
        pop = c.get("population")
        lines.append(f"- {c['id']}: +{rel:.2f} kcal/mol" + (f", population {100 * pop:.1f}%" if isinstance(pop, (int, float)) else "") + f", {_energy(c)}"
                     if isinstance(rel, (int, float)) else f"- {c['id']}: {_energy(c)}")
    return {"text": "\n".join(lines), "data": job}


def mutating(name: str, args: dict) -> bool:
    return name in NAMES


async def call(name: str, args: dict, agent_name: str) -> dict:
    from app.routers import mcp

    args = args if isinstance(args, dict) else {}
    run = {"xtb_optimise": optimise, "crest_conformers": crest}.get(name)
    if run is None:
        return mcp._fail(f"Unknown tool {name}.")
    doc_id, _ = await mcp._doc_id(args)
    _, doc = mcp._drawing({"doc": doc_id})
    out = await mcp._three_d(mcp.Agent("", agent_name), run, doc_id, body(args, mcp._fragment_of(doc, args)))
    return mcp._ok(out["text"], out["data"])
