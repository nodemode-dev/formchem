from rdkit import Chem

from app.services.chem import convert, ids, perceive
from app.services.ops import object_path

ST = Chem.StereoType
SPEC = Chem.StereoSpecified
STEREO_CODES = {"undefined_stereocentre", "stereo_unknown", "undefined_double_bond", "unknown_ez", "misplaced_wedge", "ambiguous_wedge",
                "conflicting_wedges", "wedge_between_centres", "ring_double_bond_stereo", "stereo_ignored", "cip_failed", "bad_stereo_group",
                "stereo_group_overlap", "stereo_group_not_centre"}
SPECIFIED = {SPEC.Specified: "defined", SPEC.Unspecified: "undefined", SPEC.Unknown: "unknown"}
KINDS = ("abs", "and", "or")


def group_labels(conv: convert.Conversion) -> dict[int, str]:
    out: dict[int, str] = {}
    counters = {"and": 0, "or": 0}
    for g in conv.mol.GetStereoGroups():
        kind = convert.GROUP_KINDS.get(g.GetGroupType())
        if kind is None:
            continue
        if kind == "abs":
            label = "abs"
        else:
            counters[kind] += 1
            label = f"{kind}{g.GetReadId() or counters[kind]}"
        for a in g.GetAtoms():
            out[a.GetIdx()] = label
    return out


def report(frag: dict, expansions: dict | None = None) -> dict:
    conv = perceive.prepare(frag, expansions)
    p = perceive.perceive(frag, expansions, conv)
    mol = conv.mol
    groups = group_labels(conv)
    try:
        found = list(Chem.FindPotentialStereo(mol))
    except Exception:
        found = []
    centres, double_bonds, axes = [], [], []
    for si in found:
        if si.type == ST.Atom_Tetrahedral:
            i = si.centeredOn
            if not conv.drawn[i]:
                continue
            aid = conv.owner[i]
            row = {"atom": aid, "label": p.cip.get(aid), "state": SPECIFIED.get(si.specified, "undefined")}
            if row["state"] == "defined":
                row["group"] = groups.get(i, "abs")
            centres.append(row)
        elif si.type in (ST.Bond_Double, ST.Bond_Atropisomer, ST.Bond_Cumulene_Even):
            bid = conv.bond_id(si.centeredOn)
            if not bid:
                continue
            row = {"bond": bid, "label": p.cip.get(bid), "state": SPECIFIED.get(si.specified, "undefined")}
            (axes if si.type == ST.Bond_Atropisomer else double_bonds).append(row)
    atoms = {k: v for k, v in p.cip.items() if k in (frag.get("atoms") or {})}
    bonds = {k: v for k, v in p.cip.items() if k in (frag.get("bonds") or {})}
    id_mol = ids.identifier_mol(mol)
    return {
        "atoms": atoms,
        "bonds": bonds,
        "centres": centres,
        "double_bonds": double_bonds,
        "axes": axes,
        "chiral": frag.get("chiral"),
        "stereo_groups": convert.groups_from_mol(mol, conv.owner),
        "smiles": ids.smiles(id_mol),
        "cxsmiles": ids.cxsmiles(id_mol),
        "warnings": [w for w in p.warnings if w.get("code") in STEREO_CODES],
    }


def _clean_groups(groups: list) -> list[dict]:
    out = []
    for g in groups or []:
        if isinstance(g, dict) and g.get("kind") in KINDS:
            out.append({k: v for k, v in g.items() if k != "atoms"} | {"atoms": [a for a in g.get("atoms") or [] if isinstance(a, str)]})
    return out


def regroup(frag: dict, kind: str, atoms: list[str], n: int | None = None) -> list[dict]:
    if kind not in KINDS:
        raise ValueError("kind must be abs, and or or")
    moving = [a for a in dict.fromkeys(atoms) if a in (frag.get("atoms") or {})]
    groups = _clean_groups(frag.get("stereo_groups") or [])
    for g in groups:
        g["atoms"] = [a for a in g["atoms"] if a not in moving]
    groups = [g for g in groups if g["atoms"]]
    if not moving:
        return groups
    if kind == "abs":
        target = next((g for g in groups if g["kind"] == "abs"), None)
    else:
        taken = {g.get("n") for g in groups if g["kind"] == kind}
        if n is None:
            n = next(i for i in range(1, len(taken) + 2) if i not in taken)
        target = next((g for g in groups if g["kind"] == kind and g.get("n") == n), None)
    if target is None:
        target = {"kind": kind, **({"n": n} if kind != "abs" else {}), "atoms": []}
        groups.append(target)
    target["atoms"].extend(moving)
    return groups


def groups_tx(frag: dict, groups: list[dict] | None, chiral: str | None, set_chiral: bool) -> dict:
    fid = frag["id"]
    ops = []
    old = frag.get("stereo_groups")
    if groups is not None and groups != old:
        ops.append({"op": "set", "path": object_path(fid, "stereo_groups"), **({"value": groups} if groups else {})})
    if set_chiral and chiral != frag.get("chiral"):
        ops.append({"op": "set", "path": object_path(fid, "chiral"), **({"value": chiral} if chiral else {})})
    label = "Set stereo group" if groups is not None else "Set chiral flag"
    return {"label": label, "ops": ops}


def preview(frag: dict, groups: list[dict] | None, chiral: str | None, set_chiral: bool, expansions: dict | None = None) -> dict:
    trial = dict(frag)
    if groups is not None:
        trial["stereo_groups"] = groups
    if set_chiral:
        trial["chiral"] = chiral
    conv = perceive.prepare(trial, expansions)
    id_mol = ids.identifier_mol(conv.mol)
    return {
        "groups": convert.groups_from_mol(conv.mol, conv.owner),
        "chiral": trial.get("chiral"),
        "cxsmiles": ids.cxsmiles(id_mol),
        "warnings": [w for w in conv.warnings if w.get("code") in STEREO_CODES],
    }
