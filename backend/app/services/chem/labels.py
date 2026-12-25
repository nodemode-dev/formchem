import re
from typing import Collection

from rdkit import Chem

from app.services.chem import spins
from app.services.model import ELEMENTS

ALIAS, TYPE = "alias", "type"
HELD = "FCLABEL"
PROPS = ("molFileAlias", "dummyLabel", "atomLabel")
GENERIC = re.compile(r"_?R\d{0,2}")
WORD = re.compile(r"[A-Za-z0-9][A-Za-z0-9'+-]*")
TAKEN = frozenset({*ELEMENTS, "D", "T", "A", "Q", "X", "M", "AH", "QH", "XH", "MH", "L", "LP", "NOT", "Xa", "Xb", "Xc", "Xd", "Xe", "Xf"})


def text_of(atom: Chem.Atom) -> str:
    found = next((atom.GetProp(p) for p in PROPS if atom.HasProp(p) and atom.GetProp(p) not in ("", "*")), "")
    return " ".join(found.split())


def readable(label: str) -> bool:
    return bool(WORD.fullmatch(label)) and label not in TAKEN and label != "R"


def _group(mol: Chem.Mol, atom: Chem.Atom, label: str) -> None:
    group = Chem.CreateMolSubstanceGroup(mol, "SUP")
    group.AddAtomWithIdx(atom.GetIdx())
    for b in atom.GetBonds():
        group.AddBondWithIdx(b.GetIdx())
        group.AddAttachPoint(atom.GetIdx(), b.GetOtherAtomIdx(atom.GetIdx()), "1 ")
    group.SetProp("LABEL", label)


def carry(mol: Chem.Mol, how: str, asked: Collection[int] = (), held: dict[str, str] | None = None) -> Chem.Mol:
    for a in mol.GetAtoms():
        if a.GetAtomicNum() or a.HasProp("_MolFileRLabel") or a.HasQuery() and not a.HasProp("molFileAlias"):
            continue
        label = text_of(a)
        if a.GetIdx() in asked:
            if how == ALIAS and len(label) > 3:
                a.ClearProp("dummyLabel")
            continue
        if not label or GENERIC.fullmatch(label) and not (held is not None and label == "R"):
            continue
        if held is not None and readable(label):
            a.SetProp("dummyLabel", label)
            continue
        if a.HasProp("dummyLabel"):
            a.ClearProp("dummyLabel")
        if how == ALIAS:
            a.SetProp("molFileAlias", label)
        elif held is None:
            _group(mol, a, label)
        else:
            key = f"{HELD}{len(held)}X"
            held[key] = label
            a.SetProp("dummyLabel", key)
    return mol


def molblock(mol: Chem.Mol, v3000: bool = False) -> str:
    v3000 = v3000 or mol.GetNumAtoms() > 999 or mol.GetNumBonds() > 999
    return spins.write(mol, Chem.MolToMolBlock(carry(Chem.Mol(mol), TYPE if v3000 else ALIAS), forceV3000=v3000))


def grouped(mol: Chem.Mol) -> dict[int, str]:
    out: dict[int, str] = {}
    try:
        groups = Chem.GetMolSubstanceGroups(mol)
    except Exception:
        return out
    for g in groups:
        atoms = list(g.GetAtoms())
        if len(atoms) == 1 and g.HasProp("TYPE") and g.GetProp("TYPE") == "SUP" and g.HasProp("LABEL") \
                and g.GetProp("LABEL").strip() and mol.GetAtomWithIdx(atoms[0]).GetAtomicNum() == 0:
            out[atoms[0]] = g.GetProp("LABEL").strip()
    return out
