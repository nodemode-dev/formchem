import json
from collections import Counter

from rdkit import Chem, DataStructs, RDLogger
from rdkit.Chem import rdMolDescriptors, rdFingerprintGenerator
from rdkit.Chem.MolStandardize import rdMolStandardize

from app.core.native import available
from app.services.chem import mass

if available("rdkit"):
    RDLogger.DisableLog("rdApp.*")

FP_BITS = 2048
FP_METHOD = "Morgan radius 2, 2048 bits (RDKit)"
SCREEN_METHOD = "RDKit pattern fingerprint, 2048 bits"
_MORGAN = rdFingerprintGenerator.GetMorganGenerator(radius=2, fpSize=FP_BITS) if available("rdkit") else None
_PARENT_STEPS = ("cleanup", "salts", "largest", "neutralise")


class StructureError(ValueError):
    pass


def mol_from(structure: dict | str) -> Chem.Mol:
    if isinstance(structure, str):
        structure = {"molfile": structure} if "\n" in structure else {"smiles": structure}
    if not isinstance(structure, dict):
        raise StructureError("A structure is a SMILES string or a molfile.")
    mol = None
    if isinstance(structure.get("molfile"), str):
        mol = Chem.MolFromMolBlock(structure["molfile"], sanitize=True, removeHs=False)
    elif isinstance(structure.get("smiles"), str):
        mol = Chem.MolFromSmiles(structure["smiles"].strip())
    else:
        raise StructureError("Give the structure as smiles or molfile.")
    if mol is None or mol.GetNumAtoms() == 0:
        raise StructureError("RDKit could not read this structure (check valences and the molfile).")
    return mol


def query_from(structure: dict) -> Chem.Mol:
    if isinstance(structure.get("smarts"), str):
        q = Chem.MolFromSmarts(structure["smarts"].strip())
        if q is None:
            raise StructureError("RDKit could not read this SMARTS.")
        return q
    return mol_from(structure)


def to_bytes(bv: DataStructs.ExplicitBitVect) -> bytes:
    out = bytearray(FP_BITS // 8)
    for i in bv.GetOnBits():
        out[i >> 3] |= 1 << (i & 7)
    return bytes(out)


def from_bytes(raw: bytes) -> DataStructs.ExplicitBitVect:
    bv = DataStructs.ExplicitBitVect(FP_BITS)
    on = [i * 8 + b for i, byte in enumerate(raw) if byte for b in range(8) if byte >> b & 1]
    bv.SetBitsFromList(on)
    return bv


def similarity_fp(mol: Chem.Mol) -> DataStructs.ExplicitBitVect:
    return _MORGAN.GetFingerprint(mol)


def screen_fp(mol: Chem.Mol) -> DataStructs.ExplicitBitVect:
    return Chem.PatternFingerprint(mol, fpSize=FP_BITS)


def screen_passes(query_raw: bytes, target_raw: bytes) -> bool:
    return all((q & t) == q for q, t in zip(query_raw, target_raw))


def parent(mol: Chem.Mol) -> Chem.Mol:
    out = Chem.Mol(mol)
    try:
        out = rdMolStandardize.Cleanup(out)
        out = rdMolStandardize.FragmentParent(out)
        out = rdMolStandardize.Uncharger().uncharge(out)
    except Exception:
        return Chem.Mol(mol)
    return out


def _key(mol: Chem.Mol) -> str:
    try:
        return Chem.MolToInchiKey(mol) or ""
    except Exception:
        return ""


def element_counts(mol: Chem.Mol) -> dict[str, int]:
    withh = Chem.AddHs(mol)
    found = Counter(a.GetSymbol() for a in withh.GetAtoms())
    return dict(sorted(found.items()))


def molblock(mol: Chem.Mol) -> str:
    v3000 = mol.GetNumAtoms() > 999 or mol.GetNumBonds() > 999 or bool(mol.GetStereoGroups())
    return Chem.MolToV3KMolBlock(mol) if v3000 else Chem.MolToMolBlock(mol)


def register_values(structure: dict | str) -> dict:
    mol = mol_from(structure)
    if isinstance(structure, dict) and isinstance(structure.get("molfile"), str):
        block = structure["molfile"]
    else:
        from rdkit.Chem import rdDepictor
        drawn = Chem.Mol(mol)
        rdDepictor.Compute2DCoords(drawn)
        block = molblock(drawn)
    plain = Chem.RemoveHs(mol)
    try:
        inchi = Chem.MolToInchi(mol) or ""
    except Exception:
        inchi = ""
    key = _key(mol)
    par = parent(mol)
    return {
        "molfile": block,
        "smiles": Chem.MolToSmiles(plain),
        "inchi": inchi,
        "inchikey": key,
        "skeleton": key.split("-")[0] if key else "",
        "parent_key": _key(par) or key,
        "formula": rdMolDescriptors.CalcMolFormula(mol),
        "mw": round(mass.average_mass(mol), 4),
        "exact_mass": round(mass.exact_mass(mol), 6),
        "heavy_atoms": mol.GetNumHeavyAtoms(),
        "fp": to_bytes(similarity_fp(plain)),
        "sfp": to_bytes(screen_fp(plain)),
        "counts": json.dumps(element_counts(mol), separators=(",", ":")),
    }
