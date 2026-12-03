from rdkit import Chem
from rdkit.Chem import rdCIPLabeler

from app.services.names.base import note
from app.services.names.parser import Stereo

CW = Chem.ChiralType.CHI_TETRAHEDRAL_CW
CCW = Chem.ChiralType.CHI_TETRAHEDRAL_CCW


class StereoError(ValueError):
    pass


def potential(mol: Chem.Mol) -> tuple[list[int], list[int]]:
    found = Chem.FindPotentialStereo(Chem.Mol(mol))
    atoms = [s.centeredOn for s in found if s.type == Chem.StereoType.Atom_Tetrahedral]
    bonds = [s.centeredOn for s in found if s.type == Chem.StereoType.Bond_Double]
    return atoms, bonds


def labels(mol: Chem.Mol) -> tuple[dict[int, str], dict[int, str]]:
    m = Chem.Mol(mol)
    rdCIPLabeler.AssignCIPLabels(m)
    atoms = {a.GetIdx(): a.GetProp("_CIPCode") for a in m.GetAtoms() if a.HasProp("_CIPCode")}
    bonds = {b.GetIdx(): b.GetProp("_CIPCode") for b in m.GetBonds() if b.HasProp("_CIPCode")}
    return atoms, bonds


def _ends(mol: Chem.Mol, bond: Chem.Bond) -> tuple[int, int]:
    a, b = bond.GetBeginAtom(), bond.GetEndAtom()
    na = [n.GetIdx() for n in a.GetNeighbors() if n.GetIdx() != b.GetIdx()]
    nb = [n.GetIdx() for n in b.GetNeighbors() if n.GetIdx() != a.GetIdx()]
    if not na or not nb:
        raise StereoError("that double bond cannot be E or Z")
    return na[0], nb[0]


def _where(locs: dict[str, int], idx: int) -> str:
    for k, v in locs.items():
        if v == idx:
            return k
    return "?"


def _bond_at(mol: Chem.Mol, locs: dict[str, int], loc: str, bonds: list[int]) -> int:
    if loc not in locs:
        raise StereoError(f"the descriptor locant {loc} is not a position of the parent")
    a = locs[loc]
    nxt = locs.get(str(int(loc) + 1)) if loc.isdigit() else None
    options = [b for b in bonds if a in (mol.GetBondWithIdx(b).GetBeginAtomIdx(), mol.GetBondWithIdx(b).GetEndAtomIdx())]
    if nxt is not None:
        exact = [b for b in options if nxt in (mol.GetBondWithIdx(b).GetBeginAtomIdx(), mol.GetBondWithIdx(b).GetEndAtomIdx())]
        options = exact or options
    if len(options) != 1:
        raise StereoError(f"position {loc} does not start a double bond that can be E or Z")
    return options[0]


def apply(mol: Chem.Mol, spec: Stereo, locs: dict[str, int]) -> tuple[Chem.Mol, list[dict]]:
    notes: list[dict] = []
    if spec.dropped:
        notes.append(note("no_configuration", f"{spec.dropped} does not say which configuration is meant, so the structure is drawn without stereo."))
    if not spec.items and not spec.cis_trans:
        return mol, notes
    mol = Chem.Mol(mol)
    Chem.AssignStereochemistry(mol, cleanIt=True, force=True)
    atoms, bonds = potential(mol)
    want_atoms: dict[int, str] = {}
    want_bonds: dict[int, str] = {}
    if spec.cis_trans:
        if len(bonds) != 1:
            raise StereoError(f"{spec.cis_trans} needs exactly one double bond that can be cis or trans; this structure has {len(bonds)}")
        bond = mol.GetBondWithIdx(bonds[0])
        for end in (bond.GetBeginAtom(), bond.GetEndAtom()):
            heavy = [n for n in end.GetNeighbors() if n.GetIdx() not in (bond.GetBeginAtomIdx(), bond.GetEndAtomIdx())]
            if len(heavy) != 1:
                raise StereoError(f"{spec.cis_trans} is unclear for this double bond; give E or Z instead")
        x, y = _ends(mol, bond)
        bond.SetStereoAtoms(x, y)
        bond.SetStereo(Chem.BondStereo.STEREOCIS if spec.cis_trans == "cis" else Chem.BondStereo.STEREOTRANS)
    for loc, d in spec.items:
        if d in ("r", "s"):
            if loc is None:
                if len(atoms) != 1:
                    raise StereoError(f"({d.upper()}) needs a locant: the structure has {len(atoms)} stereocentres")
                idx = atoms[0]
            else:
                if loc not in locs:
                    raise StereoError(f"the descriptor locant {loc} is not a position of the parent")
                idx = locs[loc]
                if idx not in atoms:
                    raise StereoError(f"position {loc} is not a stereocentre, so ({loc}{d.upper()}) cannot apply")
            want_atoms[idx] = d.upper()
            mol.GetAtomWithIdx(idx).SetChiralTag(CW)
        else:
            if loc is None:
                if len(bonds) != 1:
                    raise StereoError(f"({d.upper()}) needs a locant: the structure has {len(bonds)} double bonds that can be E or Z")
                b = bonds[0]
            else:
                b = _bond_at(mol, locs, loc, bonds)
            want_bonds[b] = d.upper()
            bond = mol.GetBondWithIdx(b)
            x, y = _ends(mol, bond)
            bond.SetStereoAtoms(x, y)
            bond.SetStereo(Chem.BondStereo.STEREOTRANS)
    for _ in range(4):
        got_atoms, got_bonds = labels(mol)
        wrong = False
        for idx, d in want_atoms.items():
            if got_atoms.get(idx) != d:
                a = mol.GetAtomWithIdx(idx)
                a.SetChiralTag(CCW if a.GetChiralTag() == CW else CW)
                wrong = True
        for b, d in want_bonds.items():
            if got_bonds.get(b) != d:
                bond = mol.GetBondWithIdx(b)
                bond.SetStereo(Chem.BondStereo.STEREOCIS if bond.GetStereo() == Chem.BondStereo.STEREOTRANS else Chem.BondStereo.STEREOTRANS)
                wrong = True
        if not wrong:
            break
    got_atoms, got_bonds = labels(mol)
    for idx, d in want_atoms.items():
        if got_atoms.get(idx) != d:
            raise StereoError(f"position {_where(locs, idx)} cannot be given {d}")
    for b, d in want_bonds.items():
        if got_bonds.get(b) != d:
            raise StereoError(f"that double bond cannot be given {d}")
    return Chem.MolFromSmiles(Chem.MolToSmiles(mol)), notes
