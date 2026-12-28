import math
import re
import statistics
from dataclasses import dataclass, field
from typing import Any

from rdkit import Chem
from rdkit.Geometry import Point3D

from app.services.chem import DEFAULT_BOND_LENGTH, abbrev, condensed, labels, spins, warning
from app.services.model import ELEMENTS, new_id

BT = Chem.BondType
ORDER_TO_RDKIT: dict[Any, Chem.BondType] = {
    1: BT.SINGLE, 2: BT.DOUBLE, 3: BT.TRIPLE, 4: BT.QUADRUPLE, 1.5: BT.AROMATIC,
    "dative": BT.DATIVE, "zero": BT.ZERO, "hydrogen": BT.HYDROGEN, "ionic": BT.IONIC,
}
RDKIT_TO_ORDER: dict[Chem.BondType, Any] = {v: k for k, v in ORDER_TO_RDKIT.items()}
RADICAL_ELECTRONS = {"none": 0, "doublet": 1, "singlet": 2, "triplet": 2}
MOL_BOND_LENGTH = 1.5
ID_PROP = "fc_id"
OWNER_PROP = "fc_owner"


@dataclass
class Conversion:
    mol: Chem.RWMol
    owner: list[str] = field(default_factory=list)
    drawn: list[bool] = field(default_factory=list)
    bond_ids: list[str | None] = field(default_factory=list)
    index: dict[str, int] = field(default_factory=dict)
    pos: list[tuple[float, float]] = field(default_factory=list)
    expanded: dict[str, str] = field(default_factory=dict)
    unknown: list[str] = field(default_factory=list)
    generic: list[str] = field(default_factory=list)
    warnings: list[dict] = field(default_factory=list)
    problems: list[dict] = field(default_factory=list)
    scale: float = MOL_BOND_LENGTH / DEFAULT_BOND_LENGTH
    sanitized: bool = False
    wedged: list[int] = field(default_factory=list)
    wavy: list[int] = field(default_factory=list)
    either: list[int] = field(default_factory=list)
    groups: list[tuple[str, int, list[int]]] = field(default_factory=list)
    chiral: str | None = None
    attach: dict[str, list[int]] = field(default_factory=dict)

    def atom_id(self, idx: int) -> str:
        return self.owner[idx]

    def bond_id(self, idx: int) -> str | None:
        return self.bond_ids[idx] if idx < len(self.bond_ids) else None


def median_bond_length(frag: dict) -> float:
    atoms = frag.get("atoms") or {}
    lengths = []
    for b in (frag.get("bonds") or {}).values():
        p, q = atoms.get(b.get("a")), atoms.get(b.get("b"))
        if p and q:
            d = ((p["x"] - q["x"]) ** 2 + (p["y"] - q["y"]) ** 2) ** 0.5
            if d > 1e-6:
                lengths.append(d)
    return statistics.median(lengths) if lengths else DEFAULT_BOND_LENGTH


def _order_key(order: Any) -> Any:
    if isinstance(order, float) and order.is_integer():
        return int(order)
    return order


def query_label(a: dict) -> str:
    q = a.get("query") if isinstance(a.get("query"), dict) else {}
    if q.get("list"):
        return ("not" if q.get("not") else "") + "[" + ",".join(str(s) for s in q["list"]) + "]"
    return str(q.get("generic") or "")


def _new_atom(a: dict, conv: Conversion) -> Chem.Atom:
    aid = a["id"]
    el = a.get("element", "C")
    if el == "R#":
        atom = Chem.Atom(0)
        n = int(a.get("rgroup") or 0)
        atom.SetIsotope(n)
        atom.SetIntProp("_MolFileRLabel", n)
        atom.SetProp("dummyLabel", f"R{n}")
        atom.SetProp("atomLabel", f"_R{n}")
        conv.generic.append(aid)
    elif el == "*" or el not in ELEMENTS:
        atom = Chem.Atom(0)
        asked = query_label(a)
        label = a.get("label") or a.get("generic") or asked
        if label:
            atom.SetProp("dummyLabel", label)
            atom.SetProp("atomLabel", label)
        if a.get("generic") or asked or label in ("R", "R'", "R''", "X", "Ar", "Alk", "Het", "Hal", "M", "G") or (el == "*" and label in (None, "", "*")):
            conv.generic.append(aid)
        else:
            conv.unknown.append(aid)
    else:
        atom = Chem.Atom(ELEMENTS.index(el) + 1)
    charge = a.get("charge") or 0
    if charge:
        atom.SetFormalCharge(int(charge))
    iso = a.get("isotope")
    if iso and el != "R#":
        atom.SetIsotope(int(iso))
    rad = RADICAL_ELECTRONS.get(a.get("radical") or "none", 0)
    if rad:
        atom.SetNumRadicalElectrons(rad)
    if a.get("radical") == "singlet":
        spins.mark(atom)
    if a.get("hydrogens") is not None:
        atom.SetNumExplicitHs(int(a["hydrogens"]))
        atom.SetNoImplicit(True)
    if a.get("map"):
        atom.SetAtomMapNum(int(a["map"]))
    if a.get("query"):
        conv.warnings.append(warning("query_ignored", "Atom query features are not used for chemistry yet.", [aid]))
    return atom


def _add(conv: Conversion, atom: Chem.Atom, owner: str, drawn: bool, pos: tuple[float, float]) -> int:
    atom.SetProp(OWNER_PROP, owner)
    if drawn:
        atom.SetProp(ID_PROP, owner)
    idx = conv.mol.AddAtom(atom)
    conv.owner.append(owner)
    conv.drawn.append(drawn)
    conv.pos.append(pos)
    return idx


def _merge_template(conv: Conversion, owner: str, tmpl: Chem.Mol, pos: tuple[float, float], used: int = 1,
                    caps: tuple[str, ...] = ()) -> int:
    dummies = sorted((a for a in tmpl.GetAtoms() if a.GetAtomicNum() == 0), key=lambda a: (a.GetAtomMapNum() or 0, a.GetIdx()))
    skip = {a.GetIdx() for a in dummies}
    remap: dict[int, int] = {}
    for a in tmpl.GetAtoms():
        if a.GetIdx() not in skip:
            atom = Chem.Atom(a)
            atom.SetAtomMapNum(0)
            remap[a.GetIdx()] = _add(conv, atom, owner, False, pos)
    for b in tmpl.GetBonds():
        i, j = b.GetBeginAtomIdx(), b.GetEndAtomIdx()
        if i in skip or j in skip:
            continue
        conv.mol.AddBond(remap[i], remap[j], b.GetBondType())
        nb = conv.mol.GetBondBetweenAtoms(remap[i], remap[j])
        nb.SetIsAromatic(b.GetIsAromatic())
        conv.bond_ids.append(None)
    points = [remap[d.GetNeighbors()[0].GetIdx()] for d in dummies]
    for k in range(max(1, used), len(points)):
        cap = caps[k] if k < len(caps) else ""
        if cap:
            ci = _add(conv, Chem.Atom(cap), owner, False, pos)
            conv.mol.AddBond(points[k], ci, BT.SINGLE)
            conv.bond_ids.append(None)
    conv.attach[owner] = points[: max(1, used)]
    return points[0]


def _merge_expansion(conv: Conversion, owner: str, exp: dict, pos: tuple[float, float], expansions: dict | None) -> int | None:
    attach = (exp.get("attach") or [None])[0]
    if attach not in (exp.get("atoms") or {}):
        return None
    sub = to_mol({"atoms": exp.get("atoms") or {}, "bonds": exp.get("bonds") or {}}, expansions=expansions, depth=1)
    offset = len(conv.owner)
    for i, a in enumerate(sub.mol.GetAtoms()):
        _add(conv, Chem.Atom(a), owner, False, pos)
    for b in sub.mol.GetBonds():
        conv.mol.AddBond(b.GetBeginAtomIdx() + offset, b.GetEndAtomIdx() + offset, b.GetBondType())
        conv.mol.GetBondBetweenAtoms(b.GetBeginAtomIdx() + offset, b.GetEndAtomIdx() + offset).SetIsAromatic(b.GetIsAromatic())
        conv.bond_ids.append(None)
    return sub.index[attach] + offset


def _is_text(a: dict, expand: bool) -> bool:
    label, element = a.get("label"), a.get("element", "C")
    if not label or element not in ELEMENTS or abbrev.element_like(label, element):
        return False
    return condensed.empirical(label) or expand and not is_alias(a)


def is_alias(a: dict) -> bool:
    data = a.get("data")
    return isinstance(data, dict) and data.get("alias") == a.get("label")


def take_alias(a: dict, label: str) -> None:
    a["label"] = label
    if a.get("element") in ELEMENTS and not abbrev.element_like(label, a["element"]):
        a["data"] = {**(a.get("data") or {}), "alias": label}


def to_mol(frag: dict, expansions: dict | None = None, expand: bool = True, depth: int = 0) -> Conversion:
    conv = Conversion(Chem.RWMol())
    atoms: dict = frag.get("atoms") or {}
    bonds: dict = frag.get("bonds") or {}
    conv.scale = MOL_BOND_LENGTH / median_bond_length(frag)
    neighbour_elements: dict[str, list[str]] = {aid: [] for aid in atoms}
    for b in bonds.values():
        if b.get("a") in atoms and b.get("b") in atoms:
            neighbour_elements[b["a"]].append(atoms[b["b"]].get("element", "C"))
            neighbour_elements[b["b"]].append(atoms[b["a"]].get("element", "C"))

    for aid in sorted(atoms):
        a = atoms[aid]
        pos = (float(a.get("x", 0.0)), float(a.get("y", 0.0)))
        label = a.get("label")
        idx = None
        if expand and depth < 4:
            exp = (expansions or {}).get(a.get("expansion")) if a.get("expansion") else None
            if exp:
                idx = _merge_expansion(conv, aid, exp, pos, expansions)
                if idx is None:
                    conv.warnings.append(warning("bad_expansion", f"The expansion of {label or aid} has no attachment atom.", [aid]))
            elif label:
                smiles = abbrev.resolve(label, a.get("element", "C"), neighbour_elements[aid])
                if smiles:
                    idx = _merge_template(conv, aid, abbrev.template(smiles), pos, len(neighbour_elements[aid]), abbrev.caps(label))
            if idx is not None:
                conv.expanded[aid] = label or a.get("expansion")
                points = len(conv.attach.get(aid) or [idx])
                if len(neighbour_elements[aid]) > points:
                    conv.warnings.append(warning("abbreviation_bonds", f"{label} has {points} attachment point(s) but {len(neighbour_elements[aid])} bonds.", [aid]))
        if idx is None:
            if _is_text(a, expand):
                a = {**a, "element": "*", "hydrogens": None, "isotope": None, "radical": None}
            idx = _add(conv, _new_atom(a, conv), aid, True, pos)
        conv.index[aid] = idx
    for aid in conv.unknown:
        label = atoms[aid].get("label") or "*"
        if condensed.empirical(label):
            conv.warnings.append(warning("unknown_label", f"The label {label} looks like a molecular formula with no connectivity; it is kept as text and left out of the formula and masses.", [aid]))
            continue
        conv.warnings.append(warning("unknown_label", f"The label {label} is not an element, a known abbreviation or a condensed formula; it is left out of the formula and masses.", [aid]))

    slots: dict[str, list[str]] = {}
    for bid in sorted(bonds, key=lambda k: (bonds[k].get("z") or 0, k)):
        for end in ("a", "b"):
            if len(conv.attach.get(bonds[bid].get(end), ())) > 1:
                slots.setdefault(bonds[bid][end], []).append(bid)

    def end_index(aid: str | None, bid: str) -> int | None:
        points = conv.attach.get(aid) if aid in slots else None
        if not points:
            return conv.index.get(aid)
        return points[min(slots[aid].index(bid), len(points) - 1)]

    for bid in sorted(bonds):
        b = bonds[bid]
        ia, ib = end_index(b.get("a"), bid), end_index(b.get("b"), bid)
        if ia is None or ib is None or ia == ib or conv.mol.GetBondBetweenAtoms(ia, ib) is not None:
            conv.warnings.append(warning("bad_bond", f"Bond {bid} was skipped.", bonds=[bid]))
            continue
        order = _order_key(b.get("order", 1))
        bt = ORDER_TO_RDKIT.get(order)
        if bt is None:
            conv.warnings.append(warning("unsupported_bond", f"Bond order {order} is not supported; it is read as single.", bonds=[bid]))
            bt = BT.SINGLE
        conv.mol.AddBond(ia, ib, bt)
        rb = conv.mol.GetBondBetweenAtoms(ia, ib)
        rb.SetProp(ID_PROP, bid)
        if bt == BT.AROMATIC:
            rb.SetIsAromatic(True)
            conv.mol.GetAtomWithIdx(ia).SetIsAromatic(True)
            conv.mol.GetAtomWithIdx(ib).SetIsAromatic(True)
        if b.get("query") or b.get("topology"):
            conv.warnings.append(warning("query_ignored", "Bond query features are not used for chemistry yet.", bonds=[bid]))
        _set_bond_stereo(conv, rb, bid, b.get("stereo") or "none")
        conv.bond_ids.append(bid)
    _read_groups(conv, frag)

    conf = Chem.Conformer(conv.mol.GetNumAtoms())
    for i, (x, y) in enumerate(conv.pos):
        conf.SetAtomPosition(i, Point3D(x * conv.scale, -y * conv.scale, 0.0))
    conf.Set3D(False)
    conv.mol.AddConformer(conf, assignId=True)
    return conv


WEDGE_DIRS = {"wedge": Chem.BondDir.BEGINWEDGE, "hollow": Chem.BondDir.BEGINWEDGE, "hash": Chem.BondDir.BEGINDASH}
SG = Chem.StereoGroupType
GROUP_TYPES = {"abs": SG.STEREO_ABSOLUTE, "and": SG.STEREO_AND, "or": SG.STEREO_OR}
GROUP_KINDS = {v: k for k, v in GROUP_TYPES.items()}
CHIRAL_FLAGS = ("absolute", "relative", "racemic")


def _read_groups(conv: Conversion, frag: dict) -> None:
    flag = frag.get("chiral")
    conv.chiral = flag if flag in CHIRAL_FLAGS else None
    seen: set[int] = set()
    for i, g in enumerate(frag.get("stereo_groups") or []):
        kind = g.get("kind") if isinstance(g, dict) else None
        if kind not in GROUP_TYPES:
            conv.warnings.append(warning("bad_stereo_group", f"Stereo group {i + 1} has no kind abs, and or or; it is ignored."))
            continue
        n = g.get("n") if isinstance(g.get("n"), int) and not isinstance(g.get("n"), bool) and g.get("n") > 0 else 0
        idx = []
        for aid in g.get("atoms") or []:
            j = conv.index.get(aid) if isinstance(aid, str) else None
            if j is None or not conv.drawn[j]:
                continue
            if j in seen:
                conv.warnings.append(warning("stereo_group_overlap", "This atom is in more than one stereo group; the first group wins.", [aid]))
                continue
            seen.add(j)
            idx.append(j)
        if idx:
            conv.groups.append((kind, n, idx))


def apply_groups(conv: Conversion) -> None:
    mol = conv.mol
    centres = {a.GetIdx() for a in mol.GetAtoms() if a.GetChiralTag() in (Chem.ChiralType.CHI_TETRAHEDRAL_CW, Chem.ChiralType.CHI_TETRAHEDRAL_CCW)}
    if conv.chiral == "absolute":
        mol.SetIntProp("_MolFileChiralFlag", 1)
    if not conv.groups and conv.chiral not in ("relative", "racemic"):
        return
    used = {k: {n for kind, n, _ in conv.groups if kind == k and n} for k in ("and", "or")}
    out, grouped = [], set()
    for kind, n, idx in conv.groups:
        atoms = [i for i in idx if i in centres]
        stray = [conv.owner[i] for i in idx if i not in centres]
        if stray:
            conv.warnings.append(warning("stereo_group_not_centre", "Atoms in a stereo group that are not defined stereocentres are left out of it.", stray))
        if not atoms:
            continue
        if kind != "abs" and not n:
            n = max(used[kind], default=0) + 1
            used[kind].add(n)
        grouped.update(atoms)
        out.append(Chem.CreateStereoGroup(GROUP_TYPES[kind], mol, atoms, readId=n))
    rest = sorted(centres - grouped)
    if rest and conv.chiral in ("relative", "racemic"):
        kind = "or" if conv.chiral == "relative" else "and"
        out.append(Chem.CreateStereoGroup(GROUP_TYPES[kind], mol, rest, readId=max(used[kind], default=0) + 1))
    mol.SetStereoGroups(out)


def _set_bond_stereo(conv: Conversion, rb: Chem.Bond, bid: str, stereo: str) -> None:
    if stereo == "none":
        return
    single = rb.GetBondType() == BT.SINGLE
    if stereo in WEDGE_DIRS and single:
        rb.SetBondDir(WEDGE_DIRS[stereo])
        conv.wedged.append(rb.GetIdx())
    elif stereo == "wavy" and single:
        rb.SetBondDir(Chem.BondDir.UNKNOWN)
        conv.wavy.append(rb.GetIdx())
    elif stereo == "either" and rb.GetBondType() == BT.DOUBLE:
        rb.SetBondDir(Chem.BondDir.EITHERDOUBLE)
        conv.either.append(rb.GetIdx())
    else:
        conv.warnings.append(warning("stereo_ignored", f"A {stereo} mark on a bond of order {RDKIT_TO_ORDER.get(rb.GetBondType())} carries no stereochemistry.", bonds=[bid]))


def _tag_from(mol: Chem.Mol, bond_idx: int, centre: int) -> Chem.ChiralType:
    probe = Chem.RWMol(mol)
    for b in probe.GetBonds():
        if b.GetIdx() != bond_idx and b.GetBondDir() in (Chem.BondDir.BEGINWEDGE, Chem.BondDir.BEGINDASH):
            b.SetBondDir(Chem.BondDir.NONE)
    Chem.AssignChiralTypesFromBondDirs(probe, probe.GetConformer().GetId(), True)
    return probe.GetAtomWithIdx(centre).GetChiralTag()


LINE_TOLERANCE = 15.0


def _ambiguous(conv: Conversion, centre: int, bond_idx: int) -> bool:
    atom = conv.mol.GetAtomWithIdx(centre)
    cx, cy = conv.pos[centre]
    angle: dict[int, float] = {}
    for n in atom.GetNeighbors():
        x, y = conv.pos[n.GetIdx()]
        if abs(x - cx) + abs(y - cy) < 1e-6:
            return False
        angle[n.GetIdx()] = math.degrees(math.atan2(cy - y, x - cx)) % 360
    nbrs = list(angle)
    if len(nbrs) < 2:
        return False

    def off_line(a: float, b: float) -> float:
        d = abs(a - b) % 180
        return min(d, 180 - d)

    if all(off_line(angle[n], angle[nbrs[0]]) <= LINE_TOLERANCE for n in nbrs):
        return True
    if len(nbrs) == 3:
        order = sorted(nbrs, key=angle.get)
        gaps = [(angle[order[(i + 1) % 3]] - angle[order[i]]) % 360 for i in range(3)]
        i = max(range(3), key=gaps.__getitem__)
        middle = order[(i + 2) % 3]
        wedged = conv.mol.GetBondWithIdx(bond_idx).GetOtherAtomIdx(centre)
        return gaps[i] >= 180 - LINE_TOLERANCE and wedged == middle
    return False


def assign_stereo(conv: Conversion) -> None:
    mol = conv.mol
    if not mol.GetNumConformers():
        return
    cid = mol.GetConformer().GetId()
    by_centre: dict[int, list[int]] = {}
    for bi in conv.wedged:
        by_centre.setdefault(mol.GetBondWithIdx(bi).GetBeginAtomIdx(), []).append(bi)
    try:
        Chem.AssignChiralTypesFromBondDirs(mol, cid, True)
    except Exception as exc:
        conv.problems.append({"code": "stereo_failed", "text": str(exc)})
        return
    for centre, wedges in by_centre.items():
        if any(_ambiguous(conv, centre, bi) for bi in wedges):
            conv.warnings.append(warning("ambiguous_wedge", "The bonds around this centre are too close to a line, or the wedge sits between them, so its configuration is ambiguous.",
                                         [conv.owner[centre]], [conv.bond_ids[bi] for bi in wedges]))
        if len(wedges) < 2:
            continue
        tags = {_tag_from(mol, bi, centre) for bi in wedges} - {Chem.ChiralType.CHI_UNSPECIFIED}
        if len(tags) > 1:
            conv.warnings.append(warning("conflicting_wedges", "Wedges on this centre imply opposite configurations.",
                                         [conv.owner[centre]], [conv.bond_ids[bi] for bi in wedges]))
    wavy_atoms = set()
    for bi in conv.wavy:
        b = mol.GetBondWithIdx(bi)
        wavy_atoms.update((b.GetBeginAtomIdx(), b.GetEndAtomIdx()))
    try:
        Chem.DetectBondStereochemistry(mol, cid)
        Chem.AssignStereochemistry(mol, cleanIt=True, force=True)
    except Exception as exc:
        conv.problems.append({"code": "stereo_failed", "text": str(exc)})
        return
    unknown_ez: list[int] = list(conv.either)
    for b in mol.GetBonds():
        if b.GetBondType() == BT.DOUBLE and b.GetIdx() not in unknown_ez and wavy_atoms & {b.GetBeginAtomIdx(), b.GetEndAtomIdx()}:
            unknown_ez.append(b.GetIdx())
    for bi in unknown_ez:
        b = mol.GetBondWithIdx(bi)
        b.SetStereo(Chem.BondStereo.STEREOANY)
        for nb in (b.GetBeginAtom(), b.GetEndAtom()):
            for other in nb.GetBonds():
                shared = any(x.GetStereo() > Chem.BondStereo.STEREOANY and x.GetIdx() not in unknown_ez for x in other.GetOtherAtom(nb).GetBonds())
                if other.GetBondType() == BT.SINGLE and other.GetBondDir() in (Chem.BondDir.ENDUPRIGHT, Chem.BondDir.ENDDOWNRIGHT) and not shared:
                    other.SetBondDir(Chem.BondDir.NONE)
        if conv.bond_ids[bi]:
            conv.warnings.append(warning("unknown_ez", "Double bond with unknown E/Z configuration.", bonds=[conv.bond_ids[bi]]))
    for bi in conv.wedged:
        b = mol.GetBondWithIdx(bi)
        centre = b.GetBeginAtom()
        if centre.GetChiralTag() == Chem.ChiralType.CHI_UNSPECIFIED and conv.bond_ids[bi]:
            conv.warnings.append(warning("misplaced_wedge", "The narrow end of this wedge is not at a stereocentre.",
                                         [conv.owner[centre.GetIdx()]], [conv.bond_ids[bi]]))
    try:
        apply_groups(conv)
    except Exception as exc:
        conv.problems.append({"code": "stereo_groups_failed", "text": str(exc)})


def _wedges_from_mol(mol: Chem.Mol, as_drawn: bool = True) -> dict[int, tuple[str, int]]:
    out: dict[int, tuple[str, int]] = {}
    if as_drawn and any(b.HasProp("_MolFileBondStereo") or b.HasProp("_MolFileBondCfg") for b in mol.GetBonds()):
        try:
            Chem.ReapplyMolBlockWedging(mol)
        except Exception:
            pass
    has_dirs = any(b.GetBondDir() in (Chem.BondDir.BEGINWEDGE, Chem.BondDir.BEGINDASH) for b in mol.GetBonds())
    chiral = any(a.GetChiralTag() in (Chem.ChiralType.CHI_TETRAHEDRAL_CW, Chem.ChiralType.CHI_TETRAHEDRAL_CCW) for a in mol.GetAtoms())
    if chiral and not has_dirs and mol.GetNumConformers():
        try:
            Chem.WedgeMolBonds(mol, mol.GetConformer())
        except Exception:
            pass
    for b in mol.GetBonds():
        d = b.GetBondDir()
        if d == Chem.BondDir.BEGINWEDGE:
            out[b.GetIdx()] = ("wedge", b.GetBeginAtomIdx())
        elif d == Chem.BondDir.BEGINDASH:
            out[b.GetIdx()] = ("hash", b.GetBeginAtomIdx())
        elif d == Chem.BondDir.UNKNOWN and b.GetBondType() == BT.SINGLE:
            out[b.GetIdx()] = ("wavy", b.GetBeginAtomIdx())
        elif b.GetBondType() == BT.DOUBLE and (d == Chem.BondDir.EITHERDOUBLE or b.GetStereo() == Chem.BondStereo.STEREOANY):
            out[b.GetIdx()] = ("either", b.GetBeginAtomIdx())
    return out


def _radical_name(n: int) -> str:
    return {0: "none", 1: "doublet"}.get(n, "triplet")


def _page_coords(mol: Chem.Mol, bond_length: float) -> list[tuple[float, float]]:
    conf = mol.GetConformer()
    pts = [(conf.GetAtomPosition(i).x, conf.GetAtomPosition(i).y) for i in range(mol.GetNumAtoms())]
    lengths = []
    for b in mol.GetBonds():
        p, q = pts[b.GetBeginAtomIdx()], pts[b.GetEndAtomIdx()]
        d = ((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2) ** 0.5
        if d > 1e-6:
            lengths.append(d)
    k = bond_length / (statistics.median(lengths) if lengths else MOL_BOND_LENGTH)
    return [(x * k, -y * k) for x, y in pts]


def _leave_open(mol: Chem.Mol) -> None:
    for found in Chem.FindPotentialStereo(mol):
        if found.type != Chem.StereoType.Bond_Double or found.specified != Chem.StereoSpecified.Unspecified:
            continue
        bond = mol.GetBondWithIdx(found.centeredOn)
        ends = (bond.GetBeginAtom(), bond.GetEndAtom())
        if bond.GetBondType() == BT.DOUBLE and all(a.GetDegree() > 1 and sum(b.GetBondType() == BT.DOUBLE for b in a.GetBonds()) == 1 for a in ends):
            bond.SetStereo(Chem.BondStereo.STEREOANY)


def _ensure_2d(mol: Chem.Mol) -> bool:
    if mol.GetNumConformers() and not mol.GetConformer().Is3D():
        conf = mol.GetConformer()
        if mol.GetNumAtoms() < 2 or any(abs(conf.GetAtomPosition(i).x) + abs(conf.GetAtomPosition(i).y) > 1e-4 for i in range(mol.GetNumAtoms())):
            return True
    if mol.GetNumConformers() and mol.GetConformer().Is3D():
        Chem.AssignStereochemistryFrom3D(mol)
    else:
        _leave_open(mol)
    from app.services.chem import layout
    layout.depict(mol)
    return False


def from_mol(mol: Chem.Mol, bond_length: float = DEFAULT_BOND_LENGTH, origin: tuple[float, float] = (72.0, 72.0),
             name: str | None = None, used: set[str] | None = None) -> dict:
    mol = Chem.Mol(mol)
    used = used if used is not None else set()

    def fresh(prefix: str) -> str:
        while True:
            i = new_id(prefix)
            if i not in used:
                used.add(i)
                return i

    as_drawn = _ensure_2d(mol)
    try:
        mol.UpdatePropertyCache(strict=False)
    except Exception:
        pass
    wedges = _wedges_from_mol(mol, as_drawn)
    try:
        Chem.Kekulize(mol, clearAromaticFlags=True)
    except Exception:
        pass
    pts = _page_coords(mol, bond_length)
    if pts:
        dx = origin[0] - min(p[0] for p in pts)
        dy = origin[1] - min(p[1] for p in pts)
        pts = [(round(x + dx, 3), round(y + dy, 3)) for x, y in pts]

    frag: dict = {"id": fresh("f"), "kind": "fragment", "atoms": {}, "bonds": {}}
    if name:
        frag["name"] = name
    ids: list[str] = []
    shown = labels.grouped(mol)
    for a in mol.GetAtoms():
        aid = fresh("a")
        ids.append(aid)
        x, y = pts[a.GetIdx()]
        rec: dict = {"id": aid, "element": "C", "x": x, "y": y}
        z = a.GetAtomicNum()
        if z == 0:
            cx = re.fullmatch(r"_R(\d+)", a.GetProp("atomLabel")) if a.HasProp("atomLabel") else None
            if a.HasProp("_MolFileRLabel") and a.GetIntProp("_MolFileRLabel") > 0:
                rec["element"] = "R#"
                rec["rgroup"] = max(1, min(32, a.GetIntProp("_MolFileRLabel")))
            elif cx:
                rec["element"] = "R#"
                rec["rgroup"] = max(1, min(32, int(cx.group(1))))
            else:
                rec["element"] = "*"
                label = shown.get(a.GetIdx()) or labels.text_of(a)
                if label:
                    rec["label"] = label
        else:
            rec["element"] = ELEMENTS[z - 1]
            if a.GetIsotope():
                rec["isotope"] = a.GetIsotope()
                if z == 1 and a.GetIsotope() in (2, 3):
                    rec["label"] = "D" if a.GetIsotope() == 2 else "T"
            if a.HasProp("molFileAlias") and a.GetProp("molFileAlias"):
                take_alias(rec, a.GetProp("molFileAlias"))
        if a.GetFormalCharge():
            rec["charge"] = a.GetFormalCharge()
        if a.GetNumRadicalElectrons():
            rec["radical"] = "singlet" if spins.marked(a) else _radical_name(a.GetNumRadicalElectrons())
        if a.GetAtomMapNum():
            rec["map"] = a.GetAtomMapNum()
        frag["atoms"][aid] = rec
    for b in mol.GetBonds():
        bid = fresh("b")
        i, j = b.GetBeginAtomIdx(), b.GetEndAtomIdx()
        stereo = wedges.get(b.GetIdx())
        if stereo and stereo[1] == j:
            i, j = j, i
        rec = {"id": bid, "a": ids[i], "b": ids[j], "order": RDKIT_TO_ORDER.get(b.GetBondType(), 1)}
        if b.GetBondType() not in RDKIT_TO_ORDER:
            rec["data"] = {"rdkit_bond_type": str(b.GetBondType())}
        if stereo:
            rec["stereo"] = stereo[0]
        frag["bonds"][bid] = rec
    groups = groups_from_mol(mol, ids)
    if groups:
        frag["stereo_groups"] = groups
    if mol.HasProp("_MolFileChiralFlag") and mol.GetIntProp("_MolFileChiralFlag") == 1:
        frag["chiral"] = "absolute"
    _pin_hydrogens(mol, frag, ids)
    return frag


def groups_from_mol(mol: Chem.Mol, ids: list[str]) -> list[dict]:
    out: list[dict] = []
    counters = {"and": 0, "or": 0}
    for g in mol.GetStereoGroups():
        kind = GROUP_KINDS.get(g.GetGroupType())
        atoms = [ids[a.GetIdx()] for a in g.GetAtoms() if a.GetIdx() < len(ids)]
        if kind is None or not atoms:
            continue
        rec: dict = {"kind": kind}
        if kind != "abs":
            counters[kind] += 1
            rec["n"] = g.GetReadId() or g.GetWriteId() or counters[kind]
        rec["atoms"] = atoms
        out.append(rec)
    return out


def _pin_hydrogens(mol: Chem.Mol, frag: dict, ids: list[str]) -> None:
    probe = to_mol(frag, expand=False)
    try:
        probe.mol.UpdatePropertyCache(strict=False)
    except Exception:
        return
    for a in mol.GetAtoms():
        if a.GetAtomicNum() == 0:
            continue
        want = a.GetTotalNumHs()
        got = probe.mol.GetAtomWithIdx(probe.index[ids[a.GetIdx()]]).GetTotalNumHs()
        if want != got:
            frag["atoms"][ids[a.GetIdx()]]["hydrogens"] = max(0, min(12, want))
