import base64

from app.services import mcp_contract

_DOC = {"type": "string", "description": "Drawing id from list_open_documents; may be left out when one drawing is open or the window shows one"}
_FRAG = {"type": "string", "description": "Fragment id (or a 3D object bound to one); may be left out when the drawing has one structure"}
_CONF = {"type": "string", "description": "Conformer id (c...); default the shown one"}
_FF = {"type": "string", "enum": ["MMFF94", "MMFF94s", "UFF"], "description": "Force field (default MMFF94)"}
_ATOMS = {"type": "array", "items": {"type": "string"}}
WINDOW_WAIT = 60


_tool = mcp_contract.described


TOOLS = [
    _tool("compute_surface", "Surface areas (Å²) and enclosed volumes (Å³) of a structure's stored conformer, every hydrogen included: van der Waals, solvent-accessible and "
          "solvent-excluded, with a probe radius (default 1.4 Å, water) or a named solvent, at low, medium or high resolution. Areas by Shrake-Rupley dots "
          "(the SES area from grid faces), volumes from grid points, RDKit van der Waals radii. Read only.",
          {"doc": _DOC, "object": _FRAG, "conformer": _CONF, "probe": {"type": "number", "description": "Probe radius in Å, 0 to 5"},
           "solvent": {"type": "string", "enum": ["water", "methanol", "ethanol", "acetonitrile", "acetone", "thf", "dichloromethane", "dmso", "chloroform", "benzene", "toluene", "hexane"]},
           "resolution": {"type": "string", "enum": ["low", "medium", "high"]}},
          title="Compute surface areas and volumes", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("energy_terms_3d", "The force-field energy of a stored conformer split into terms (MMFF94: bond stretch, angle bend, stretch-bend, out-of-plane, torsion, van der Waals, "
          "electrostatics) with the total in kcal/mol; UFF gives the total only. Read only.", {"doc": _DOC, "object": _FRAG, "conformer": _CONF, "method": _FF},
          title="Split a conformer's energy into terms", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("rotate_bond_3d", "Turns a bond of a stored conformer as one undo step: four atoms and value set that dihedral, two atoms and angle turn by that many degrees. The smaller "
          "side moves unless side is other. Ring bonds are refused. Answers with the new dihedral and the single-point energy.",
          {"doc": _DOC, "object": _FRAG, "conformer": _CONF, "atoms": {**_ATOMS, "description": "Two bonded atom ids, or four for a dihedral (hydrogens as a1:h0)"},
           "value": {"type": "number", "description": "Dihedral to set, -180 to 180"}, "angle": {"type": "number", "description": "Degrees to turn by"},
           "side": {"type": "string", "enum": ["smaller", "other"]}, "method": _FF}, ["atoms"],
          title="Turn a bond in 3D", readOnlyHint=False, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("repair_hydrogens_3d", "Adds missing and removes extra hydrogens on a stored conformer from valence and charge without moving any heavy atom (only hydrogens are relaxed), "
          "as one undo step. Answers with the hydrogen count before and after and the heavy-atom RMSD.", {"doc": _DOC, "object": _FRAG, "conformer": _CONF, "method": _FF},
          title="Repair hydrogens in 3D", readOnlyHint=False, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("render_3d", "A PNG of a structure's 3D model, or of a 3D object opened from a PDB or mmCIF file, drawn by the FormChem window's 3D View at width x height "
          "(64 to 8192 pixels, one pass), with an optional display style, surface, atom labels and hydrogen bonds. Needs the window open and the structure built in 3D.",
          {"doc": _DOC, "object": {"type": "string", "description": "Fragment or 3D object id"}, "width": {"type": "integer"}, "height": {"type": "integer"},
           "transparent": {"type": "boolean"}, "display": {"type": "string", "enum": ["wire", "stick", "ballstick", "spacefill", "cartoon"]},
           "surface": {"type": "string", "enum": ["none", "vdw", "sas", "ses"]}, "labels": {"type": "string", "enum": ["none", "symbol", "index", "charge", "cip", "residue"]},
           "hbonds": {"type": "boolean"}},
          title="Render a 3D model", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("fetch_pdb", "Downloads an entry from RCSB PDB (files.rcsb.org) by its four-character identifier and opens it into a drawing as a 3D object, one undo step. Only the "
          "identifier leaves the computer, and only when the person agrees in the FormChem window.",
          {"doc": _DOC, "id": {"type": "string", "description": "PDB identifier such as 1CRN"}, "format": {"type": "string", "enum": ["cif", "pdb"]}}, ["id"],
          title="Download a PDB entry", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=True),
]
NAMES = frozenset(t["name"] for t in TOOLS)
MUTATING = frozenset({"rotate_bond_3d", "repair_hydrogens_3d", "fetch_pdb"})


def mutating(name: str, args: dict) -> bool:
    return name in MUTATING


def _body(args: dict, keys: tuple) -> dict:
    return {k: args[k] for k in keys if args.get(k) is not None}


async def _surface(mcp, doc_id: str, fid: str, args: dict) -> dict:
    from app.routers import three_d
    out = await mcp._three_d(None, three_d.surface_3d, doc_id, fid, args.get("conformer"), args.get("probe"), args.get("resolution") or "medium", args.get("solvent"))
    rows = [f"- {name}: {out[k]['area']} Å², {out[k]['volume']} Å³" for k, name in (("vdw", "van der Waals"), ("sas", "solvent accessible"), ("ses", "solvent excluded"))]
    head = (f"Surfaces of {fid} conformer {out['conformer']} ({out['atoms']} atoms), probe {out['probe']} Å" + (f" ({out['solvent']})" if out.get("solvent") else "")
            + f", {out['resolution']} resolution; areas by Shrake-Rupley dots (SES area from grid faces), volumes from grid points, {out['radii']}, {out['engine']}.")
    return mcp._ok("\n".join([head, *rows]), out)


async def _terms(mcp, doc_id: str, fid: str, args: dict) -> dict:
    from app.routers import three_d
    out = await mcp._three_d(None, three_d.energy_3d, doc_id, fid, args.get("conformer"), args.get("method"))
    lines = [f"{out['method']} energy of {fid} conformer {out['conformer']}: {out['total']} kcal/mol ({out['engine']})."]
    lines += [f"- {t['label']}: {t['energy']}" for t in out["terms"]]
    if out.get("sum") is not None:
        lines.append(f"Terms sum to {out['sum']} kcal/mol.")
    if out.get("note"):
        lines.append(out["note"])
    return mcp._ok("\n".join(lines), out)


async def _rotate(mcp, agent, doc_id: str, fid: str, args: dict) -> dict:
    from app.routers import three_d
    out = await mcp._three_d(agent, three_d.rotate_3d, doc_id, {"object": fid, **_body(args, ("atoms", "value", "angle", "side", "conformer", "method"))})
    r = out["report"]
    dih = f", dihedral now {r['dihedral']}°" if r.get("dihedral") is not None else ""
    return mcp._ok(f"Turned bond {'-'.join(r['bond'])} of {fid} by {r['turned']}° ({r['moved']} atoms on the {r['side']} side moved){dih}; single-point energy "
                   f"{r['energy']} kcal/mol, {r['method']}. One undo step (rev {out.get('rev')}).", {"doc": doc_id, "object": fid, **out})


async def _repair(mcp, agent, doc_id: str, fid: str, args: dict) -> dict:
    from app.routers import three_d
    out = await mcp._three_d(agent, three_d.rectify_3d, doc_id, {"object": fid, **_body(args, ("conformer", "method"))})
    r = out["report"]
    return mcp._ok(f"Hydrogens of {fid}: {r['hydrogens_before']} before, {r['hydrogens_after']} after (added {r['added']}, removed {r['removed']}); heavy-atom RMSD "
                   f"{r['heavy_rmsd']} Å; hydrogens relaxed with {r['method']}. One undo step (rev {out.get('rev')}).", {"doc": doc_id, "object": fid, **out})


async def _render(mcp, doc_id: str, args: dict) -> dict:
    from app.services import bridge
    if not bridge.window_connected():
        return mcp._fail("No FormChem window is open, so nothing can draw the 3D view; ask the person to open FormChem.")
    await bridge.window_call("show", {"doc": doc_id, "focus": True}, None, 20)
    keys = ("object", "width", "height", "transparent", "display", "surface", "labels", "hbonds")
    out = await bridge.window_call("render3d", {"doc": doc_id, **_body(args, keys)}, doc_id, WINDOW_WAIT)
    data = (out or {}).get("structuredContent") or {}
    if not out or out.get("isError") or not data.get("base64"):
        text = " ".join(c.get("text", "") for c in (out or {}).get("content") or [] if isinstance(c, dict))
        return mcp._fail(text or "The window did not draw the 3D view.")
    base64.b64decode(data["base64"], validate=True)
    text = f"3D view of {args.get('object') or 'the shown structure'} in {doc_id}, {data.get('width')} x {data.get('height')} PNG drawn by the FormChem window's 3D View (3Dmol.js)."
    if args.get("hbonds"):
        text += f" {data.get('hbonds', 0)} hydrogen bonds drawn."
    return {"content": [{"type": "text", "text": text}, {"type": "image", "data": data["base64"], "mimeType": "image/png"}],
            "structuredContent": {k: v for k, v in data.items() if k != "base64"} | {"doc": doc_id}}


async def _fetch(mcp, agent, doc_id: str, args: dict) -> dict:
    from app.routers import three_d
    out = await mcp._three_d(agent, three_d.fetch_3d, doc_id, {"id": args.get("id"), "format": args.get("format") or "cif", "consent": True})
    s = out.get("summary") or {}
    chains = ", ".join(f"{c['id']} ({c['residues']} residues)" for c in s.get("chains") or [])
    ligands = ", ".join(l["key"] for l in s.get("ligands") or [])
    return mcp._ok(f"Opened {out['source']['id']} from {out['source']['archive']} as 3D object {(out.get('object') or {}).get('id')}: chains {chains or 'none'}; "
                   f"ligands {ligands or 'none'}; {s.get('waters', 0)} waters. One undo step (rev {out.get('rev')}).", {"doc": doc_id, **{k: v for k, v in out.items() if k != 'tx'}})


async def call(name: str, args: dict, agent_name: str) -> dict:
    from app.routers import mcp

    args = args if isinstance(args, dict) else {}
    if name not in NAMES:
        return mcp._fail(f"Unknown tool {name}.")
    doc_id, _ = await mcp._doc_id(args)
    agent = mcp.Agent("", agent_name)
    if name == "fetch_pdb":
        return await _fetch(mcp, agent, doc_id, args)
    if name == "render_3d":
        return await _render(mcp, doc_id, args)
    _, doc = mcp._drawing({"doc": doc_id})
    fid = mcp._fragment_of(doc, args)
    if name == "compute_surface":
        return await _surface(mcp, doc_id, fid, args)
    if name == "energy_terms_3d":
        return await _terms(mcp, doc_id, fid, args)
    if name == "rotate_bond_3d":
        return await _rotate(mcp, agent, doc_id, fid, args)
    return await _repair(mcp, agent, doc_id, fid, args)
