from rdkit import Chem
from rdkit.Chem import rdCIPLabeler
from rdkit.Geometry import Point3D

from app.services.chem import convert, ids, perceive, warning
from app.services.ops import bond_path, object_path

ST = Chem.StereoType
SPEC = Chem.StereoSpecified
STEREO_CODES = {"undefined_stereocentre", "stereo_unknown", "undefined_double_bond", "unknown_ez", "misplaced_wedge", "ambiguous_wedge",
                "conflicting_wedges", "wedge_between_centres", "ring_double_bond_stereo", "stereo_ignored", "cip_failed", "bad_stereo_group",
                "stereo_group_overlap", "stereo_group_not_centre", "axial_stereo"}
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
    cumulated = perceive.not_ez_bonds(mol)
    for si in found:
        if si.type == ST.Bond_Double and si.centeredOn in cumulated:
            continue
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
    listed = {row["bond"] for row in axes}
    for ax in perceive.axes(conv, frag):
        if ax["bond"] and ax["bond"] not in listed:
            axes.append({"bond": ax["bond"], "label": ax["label"], "state": "defined", "kind": ax["kind"], "atoms": ax["atoms"]})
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


CT = Chem.ChiralType
TETRA = (CT.CHI_TETRAHEDRAL_CW, CT.CHI_TETRAHEDRAL_CCW)
BD = Chem.BondDir
WEDGES = ("wedge", "hash", "hollow")


def _cip_labels(mol: Chem.Mol) -> dict[int, str]:
    probe = Chem.Mol(mol)
    try:
        rdCIPLabeler.AssignCIPLabels(probe, maxRecursiveIterations=perceive.CIP_MAX_ITERATIONS)
    except Exception:
        return {}
    return {a.GetIdx(): a.GetProp("_CIPCode") for a in probe.GetAtoms() if a.HasProp("_CIPCode")}


def _from_3d(conv: convert.Conversion, mol: Chem.RWMol, coords3d: dict) -> None:
    if conv.expanded:
        raise ValueError("expand the abbreviations before reading 3D coordinates")
    missing = [a for a in conv.index if a not in coords3d]
    if missing:
        raise ValueError(f"coords3d has no position for {len(missing)} atom(s), such as {missing[0]}")
    conf = Chem.Conformer(mol.GetNumAtoms())
    for aid, i in conv.index.items():
        x, y, z = (float(v) for v in coords3d[aid])
        conf.SetAtomPosition(i, Point3D(x, y, z))
    conf.Set3D(True)
    cid = mol.AddConformer(conf, assignId=True)
    for a in mol.GetAtoms():
        a.SetChiralTag(CT.CHI_UNSPECIFIED)
    Chem.AssignStereochemistryFrom3D(mol, confId=cid, replaceExistingTags=True)
    mol.RemoveConformer(cid)


def _aim(conv: convert.Conversion, mol: Chem.RWMol, wanted: dict[str, str], notes: list[dict]) -> None:
    targets = {conv.index[a]: v for a, v in wanted.items() if a in conv.index and conv.drawn[conv.index[a]]}
    for _ in range(4):
        labels = _cip_labels(mol)
        wrong = [i for i, v in targets.items() if labels.get(i) != v]
        if not wrong:
            return
        for i in wrong:
            atom = mol.GetAtomWithIdx(i)
            atom.SetChiralTag(CT.CHI_TETRAHEDRAL_CCW if atom.GetChiralTag() == CT.CHI_TETRAHEDRAL_CW else CT.CHI_TETRAHEDRAL_CW)
    labels = _cip_labels(mol)
    left = [conv.owner[i] for i, v in targets.items() if labels.get(i) != v]
    for i in [i for i, v in targets.items() if labels.get(i) != v]:
        mol.GetAtomWithIdx(i).SetChiralTag(conv.mol.GetAtomWithIdx(i).GetChiralTag())
    if left:
        notes.append(warning("cip_unreachable", "These atoms cannot take the asked label (not a stereocentre, or the label depends on another centre).", left))


def rewedge(frag: dict, expansions: dict | None = None, centres: list[str] | None = None, cip: dict[str, str] | None = None,
            coords3d: dict | None = None) -> dict:
    conv = perceive.prepare(frag, expansions)
    mol = Chem.RWMol(conv.mol)
    notes: list[dict] = []
    if coords3d:
        _from_3d(conv, mol, coords3d)
    if cip:
        _aim(conv, mol, {k: v for k, v in cip.items() if v in ("R", "S")}, notes)
    chiral = {i for i in range(mol.GetNumAtoms()) if conv.drawn[i] and mol.GetAtomWithIdx(i).GetChiralTag() in TETRA}
    chosen = {conv.owner[i] for i in chiral} if centres is None else {a for a in centres if a in conv.index} & {conv.owner[i] for i in chiral}
    for b in mol.GetBonds():
        if b.GetBondDir() in (BD.BEGINWEDGE, BD.BEGINDASH):
            b.SetBondDir(BD.NONE)
    try:
        Chem.WedgeMolBonds(mol, mol.GetConformer())
    except Exception as exc:
        raise ValueError(f"wedges could not be placed: {exc}") from exc
    bonds = frag.get("bonds") or {}
    fid = frag["id"]
    ops: list[dict] = []
    changed: list[str] = []
    after = {k: dict(v) for k, v in bonds.items()}
    for b in mol.GetBonds():
        bid = conv.bond_id(b.GetIdx())
        if not bid or bid not in bonds:
            continue
        rec = bonds[bid]
        old = rec.get("stereo") or "none"
        if old in ("wavy", "either"):
            continue
        d = b.GetBondDir()
        new = "wedge" if d == BD.BEGINWEDGE else "hash" if d == BD.BEGINDASH else "none"
        begin = conv.owner[b.GetBeginAtomIdx()]
        if new != "none" and begin not in chosen:
            continue
        if new == "none" and not (old in WEDGES and rec["a"] in chosen):
            continue
        if new != "none" and old in WEDGES and rec["a"] not in chosen:
            continue
        if new == "wedge" and old == "hollow":
            new = "hollow"
        flip = new != "none" and rec["a"] != begin
        if new == old and not flip:
            continue
        if flip:
            ops.append({"op": "set", "path": bond_path(fid, bid, "a"), "value": rec["b"]})
            ops.append({"op": "set", "path": bond_path(fid, bid, "b"), "value": rec["a"]})
            after[bid]["a"], after[bid]["b"] = rec["b"], rec["a"]
        ops.append({"op": "set", "path": bond_path(fid, bid, "stereo"), **({"value": new} if new != "none" else {})})
        after[bid]["stereo"] = new
        changed.append(bid)
    check = perceive.prepare({**frag, "bonds": after}, expansions)
    off = [conv.owner[i] for i in chiral if conv.owner[i] in chosen and check.mol.GetAtomWithIdx(i).GetChiralTag() != mol.GetAtomWithIdx(i).GetChiralTag()]
    if off:
        notes.append(warning("wedge_mismatch", "The new wedges do not express the wanted configuration at these centres.", off))
    labels = _cip_labels(check.mol)
    return {
        "tx": {"label": "Assign wedges", "ops": ops},
        "changed": changed,
        "cip": {conv.owner[i]: v for i, v in labels.items() if conv.drawn[i]},
        "warnings": notes,
    }
