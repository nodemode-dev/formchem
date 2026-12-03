from itertools import combinations

import numpy as np
from rdkit import Chem
from rdkit.Chem import AllChem, rdDetermineBonds

from app.services.chem import DEFAULT_BOND_LENGTH, ENGINE, convert
from app.services.three_d import ThreeDError, molecule, warning
from app.services.three_d.structure import Atom, Structure, find_ligand

TEMPLATES = {
    "ATP": "Nc1ncnc2c1ncn2C1OC(COP(=O)(O)OP(=O)(O)OP(=O)(O)O)C(O)C1O",
    "ADP": "Nc1ncnc2c1ncn2C1OC(COP(=O)(O)OP(=O)(O)O)C(O)C1O",
    "AMP": "Nc1ncnc2c1ncn2C1OC(COP(=O)(O)O)C(O)C1O",
    "ANP": "Nc1ncnc2c1ncn2C1OC(COP(=O)(O)OP(=O)(O)NP(=O)(O)O)C(O)C1O",
    "GTP": "Nc1nc2n(C3OC(COP(=O)(O)OP(=O)(O)OP(=O)(O)O)C(O)C3O)cnc2c(=O)[nH]1",
    "GDP": "Nc1nc2n(C3OC(COP(=O)(O)OP(=O)(O)O)C(O)C3O)cnc2c(=O)[nH]1",
    "SAM": "C[S+](CCC(N)C(=O)O)CC1OC(n2cnc3c(N)ncnc32)C(O)C1O",
    "SAH": "NC(CCSCC1OC(n2cnc3c(N)ncnc32)C(O)C1O)C(=O)O",
    "PLP": "Cc1ncc(COP(=O)(O)O)c(C=O)c1O",
    "FOL": "Nc1nc2ncc(CNc3ccc(C(=O)NC(CCC(=O)O)C(=O)O)cc3)nc2c(=O)[nH]1",
    "MTX": "CN(Cc1cnc2nc(N)nc(N)c2n1)c1ccc(C(=O)NC(CCC(=O)O)C(=O)O)cc1",
    "BEN": "NC(=N)c1ccccc1",
    "STI": "Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1",
    "NAG": "CC(=O)NC1C(O)OC(CO)C(O)C1O",
    "GLC": "OCC1OC(O)C(O)C(O)C1O",
    "MAN": "OCC1OC(O)C(O)C(O)C1O",
    "GAL": "OCC1OC(O)C(O)C(O)C1O",
    "GOL": "OCC(O)CO",
    "EDO": "OCCO",
    "ACT": "CC(=O)[O-]",
    "ACY": "CC(=O)O",
    "FMT": "OC=O",
    "DMS": "CS(C)=O",
    "SO4": "[O-]S(=O)(=O)[O-]",
    "PO4": "[O-]P(=O)([O-])[O-]",
    "TRS": "[NH3+]C(CO)(CO)CO",
    "CIT": "OC(=O)CC(O)(CC(=O)O)C(=O)O",
    "MES": "OS(=O)(=O)CCN1CCOCC1",
    "EPE": "OCCN1CCN(CCS(=O)(=O)O)CC1",
    "IMD": "c1c[nH]cn1",
}
MAX_VALENCE = {"C": 4, "N": 3, "O": 2, "S": 6, "P": 5, "B": 3, "F": 1, "Cl": 1, "Br": 1, "I": 1, "Se": 2}
LENGTH_RULES = {
    frozenset(("C", "O")): ((1.28, 2),), frozenset(("C", "N")): ((1.20, 3), (1.31, 2)), frozenset(("C",)): ((1.25, 3), (1.37, 2)),
    frozenset(("N", "O")): ((1.26, 2),), frozenset(("S", "O")): ((1.55, 2),), frozenset(("P", "O")): ((1.55, 2),),
    frozenset(("C", "S")): ((1.68, 2),), frozenset(("N",)): ((1.28, 2),),
}
BT = Chem.BondType
ORDER = {1: BT.SINGLE, 2: BT.DOUBLE, 3: BT.TRIPLE}
RING_LENGTHS = (1.22, 1.55)
RING_MEAN = 1.44
PLANAR_RMS = 0.12
CARBONYL_MAX = 1.40
MAX_TAUTOMER_TRIES = 512


def _block(atoms: list[Atom], conect: dict[int, set[int]]) -> str:
    lines, serials = [], {}
    for k, a in enumerate(atoms, start=1):
        serials[a.serial] = k
        name = a.name if len(a.name) >= 4 or len(a.element) == 2 else f" {a.name}"
        lines.append(f"HETATM{k:5d} {name[:4]:<4} {a.resname[:3]:>3} {(a.chain or 'A')[:1]}{a.resseq % 10000:4d}    "
                     f"{a.x:8.3f}{a.y:8.3f}{a.z:8.3f}{1.0:6.2f}{0.0:6.2f}          {a.element.upper():>2}")
    for a in atoms:
        partners = sorted(serials[p] for p in conect.get(a.serial, ()) if p in serials)
        for start in range(0, len(partners), 4):
            lines.append(f"CONECT{serials[a.serial]:5d}" + "".join(f"{p:5d}" for p in partners[start:start + 4]))
    return "\n".join(lines) + "\nEND\n"


def _planar(pos: np.ndarray) -> bool:
    centred = pos - pos.mean(axis=0)
    return float(np.linalg.svd(centred, compute_uv=False)[-1]) / np.sqrt(len(pos)) < PLANAR_RMS


def _protonate(mol: Chem.RWMol) -> bool:
    def lactam(a: Chem.Atom) -> bool:
        return any(b.GetBondType() == BT.DOUBLE and b.GetOtherAtom(n).GetSymbol() == "O" for n in a.GetNeighbors() for b in n.GetBonds())

    found = [a for a in mol.GetAtoms() if a.GetIsAromatic() and a.GetSymbol() == "N" and a.GetDegree() == 2 and not a.GetNumExplicitHs()]
    sites = [a.GetIdx() for a in sorted(found, key=lambda a: (not lactam(a), a.GetIdx()))]
    tried = 0
    for k in range(len(sites) + 1):
        for chosen in combinations(sites, k):
            tried += 1
            if tried > MAX_TAUTOMER_TRIES:
                return False
            work = Chem.RWMol(mol)
            for i in chosen:
                work.GetAtomWithIdx(i).SetNumExplicitHs(1)
            try:
                Chem.SanitizeMol(work)
            except Exception:
                continue
            for i in chosen:
                mol.GetAtomWithIdx(i).SetNumExplicitHs(1)
            Chem.SanitizeMol(mol)
            return True
    return False


def _from_lengths(mol: Chem.RWMol) -> None:
    conf = mol.GetConformer()
    pos = np.asarray(conf.GetPositions())
    aromatic: set[int] = set()
    for cycle in Chem.GetSymmSSSR(mol):
        order = list(cycle)
        ring = [mol.GetBondBetweenAtoms(p, q).GetIdx() for p, q in zip(order, order[1:] + order[:1])]
        atoms = set(order)
        if len(ring) not in (5, 6) or any(mol.GetAtomWithIdx(i).GetSymbol() not in ("C", "N", "O", "S") for i in atoms):
            continue
        lengths = [float(np.linalg.norm(pos[mol.GetBondWithIdx(b).GetBeginAtomIdx()] - pos[mol.GetBondWithIdx(b).GetEndAtomIdx()])) for b in ring]
        if _planar(pos[sorted(atoms)]) and all(RING_LENGTHS[0] <= d <= RING_LENGTHS[1] for d in lengths) and sum(lengths) / len(lengths) <= RING_MEAN:
            aromatic.update(ring)
    for k in aromatic:
        b = mol.GetBondWithIdx(k)
        b.SetBondType(BT.AROMATIC)
        b.SetIsAromatic(True)
        b.GetBeginAtom().SetIsAromatic(True)
        b.GetEndAtom().SetIsAromatic(True)
    for b in mol.GetBonds():
        if b.GetIdx() in aromatic:
            continue
        i, j = b.GetBeginAtomIdx(), b.GetEndAtomIdx()
        ai, aj = mol.GetAtomWithIdx(i), mol.GetAtomWithIdx(j)
        pair = frozenset((ai.GetSymbol(), aj.GetSymbol()))
        if ai.GetIsAromatic() or aj.GetIsAromatic():
            other = aj if ai.GetIsAromatic() else ai
            if other.GetSymbol() not in ("O", "S") or other.GetDegree() != 1:
                continue
        d = float(np.linalg.norm(pos[i] - pos[j]))
        for limit, order in LENGTH_RULES.get(pair, ()):
            if d <= limit:
                b.SetBondType(ORDER[order])
                break
    for a in mol.GetAtoms():
        if a.GetSymbol() != "C" or a.GetIsAromatic() or a.GetDegree() != 3 or any(b.GetBondType() != BT.SINGLE for b in a.GetBonds()):
            continue
        ends = [b for b in a.GetBonds() if b.GetOtherAtom(a).GetSymbol() == "O" and b.GetOtherAtom(a).GetDegree() == 1]
        near = [(float(np.linalg.norm(pos[a.GetIdx()] - pos[b.GetOtherAtomIdx(a.GetIdx())])), b) for b in ends]
        near = [(d, b) for d, b in near if d <= CARBONYL_MAX and not any(x.GetBondType() != BT.SINGLE for x in b.GetOtherAtom(a).GetBonds())]
        if near:
            min(near, key=lambda t: t[0])[1].SetBondType(BT.DOUBLE)
    for a in mol.GetAtoms():
        top = MAX_VALENCE.get(a.GetSymbol())
        if top is None or a.GetIsAromatic():
            continue
        while sum(b.GetBondTypeAsDouble() for b in a.GetBonds()) > top + 1e-6:
            multiple = [b for b in a.GetBonds() if b.GetBondType() in (BT.DOUBLE, BT.TRIPLE)]
            if not multiple:
                break
            worst = max(multiple, key=lambda b: float(np.linalg.norm(pos[b.GetBeginAtomIdx()] - pos[b.GetEndAtomIdx()])))
            worst.SetBondType(BT.SINGLE if worst.GetBondType() == BT.DOUBLE else BT.DOUBLE)
    if _protonate(mol):
        return
    for b in mol.GetBonds():
        if b.GetBondType() == BT.AROMATIC:
            b.SetBondType(BT.SINGLE)
            b.SetIsAromatic(False)
    for a in mol.GetAtoms():
        a.SetIsAromatic(False)
    Chem.SanitizeMol(mol, catchErrors=True)


def bond_orders(mol: Chem.Mol, het: str) -> tuple[Chem.Mol, str, list[dict]]:
    notes: list[dict] = []
    heavy = Chem.RemoveHs(mol, sanitize=False)
    smiles = TEMPLATES.get(het)
    if smiles:
        try:
            done = AllChem.AssignBondOrdersFromTemplate(Chem.MolFromSmiles(smiles), heavy)
            Chem.SanitizeMol(done)
            return done, "template", notes
        except Exception:
            notes.append(warning("template_mismatch", f"The bundled template for {het} does not match the atoms in the file (missing or extra atoms)."))
    has_h = any(a.GetAtomicNum() == 1 for a in mol.GetAtoms())
    if has_h:
        for charge in (0, -1, 1, -2, 2):
            work = Chem.RWMol(mol)
            try:
                rdDetermineBonds.DetermineBondOrders(work, charge=charge)
                Chem.SanitizeMol(work)
                out = Chem.RemoveHs(work)
                notes.append(warning("bond_orders_inferred", f"Bond orders inferred from the hydrogens and geometry (total charge {charge}); check them."))
                return out, "perceived", notes
            except Exception:
                continue
    work = Chem.RWMol(heavy)
    _from_lengths(work)
    notes.append(warning("bond_orders_inferred", "Bond orders inferred from bond lengths (the file has no hydrogens); check them."))
    return work.GetMol(), "perceived", notes


def extract(st: Structure, want: str, bond_length: float = DEFAULT_BOND_LENGTH, origin: tuple[float, float] = (72.0, 72.0),
            used: set[str] | None = None) -> dict:
    info, atoms = find_ligand(st, want)
    if info["ion"] or len([a for a in atoms if a.element not in ("H", "D")]) < 1:
        raise ThreeDError(f"{info['key']} is a single ion; there is no structure to extract.")
    keep = [a for a in atoms if a.element != "D"]
    conect = {k: v for k, v in st.conect.items()}
    block = _block(keep, conect)
    has_conect = any(conect.get(a.serial) for a in keep)
    mol = Chem.MolFromPDBBlock(block, sanitize=False, removeHs=False, proximityBonding=not has_conect)
    if mol is None or not mol.GetNumAtoms():
        raise ThreeDError(f"The atoms of {info['key']} could not be read.")
    notes = [] if has_conect else [warning("proximity_bonds", "Connectivity perceived from interatomic distances (the file has no CONECT records for this ligand).")]
    heavy, source, more = bond_orders(mol, info["het"])
    notes += more
    heavy = Chem.Mol(heavy)
    try:
        Chem.AssignStereochemistryFrom3D(heavy)
    except Exception:
        notes.append(warning("stereo_from_3d_failed", "Stereo could not be read from the coordinates."))
    if len(Chem.GetMolFrags(heavy)) > 1:
        notes.append(warning("disconnected", "The ligand's atoms form more than one piece; check for missing atoms."))
    frag = convert.from_mol(heavy, bond_length, origin, name=info["name"] or info["het"], used=used)
    ids = list(frag["atoms"])
    pos = heavy.GetConformer().GetPositions()
    coords = {aid: [float(v) for v in pos[k]] for k, aid in enumerate(ids)}
    model = molecule.prepare(frag, None, heavy_coords=coords)
    conformer = molecule.record(model, model.mol.GetConformer().GetId(), "file")
    frag["conformers"] = [conformer]
    frag["conformer"] = conformer["id"]
    frag["data"] = {"pdb_ligand": info["key"], "pdb_id": st.id_code} if st.id_code else {"pdb_ligand": info["key"]}
    return {"fragment": frag, "ligand": info, "bonds": source, "smiles": Chem.MolToSmiles(heavy), "warnings": notes, "engine": ENGINE}
