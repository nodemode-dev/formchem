import time

from rdkit import Chem

from app.services.chem import DEFAULT_BOND_LENGTH, ENGINE, convert, ids, layout, mass
from app.services.helm import monomers
from app.services.helm.assemble import assemble as build_molecule
from app.services.helm.parser import HelmError, parse
from app.services.helm.writer import WriteError, write

VERSION = "1.0"
READER = f"FormChem HELM {VERSION}"
V3000_FROM = 999


def method() -> dict:
    lib = monomers.library()
    return {"reader": READER, "monomers": f"FormChem monomer data {lib.version} ({lib.count()} monomers)", "chemistry": ENGINE,
            "mass": f"average and monoisotopic masses from the {ENGINE} periodic table", "layout": f"FormChem scored 2D layout on {ENGINE}"}


def _summary(asm) -> list[dict]:
    out: dict[str, dict] = {}
    for p in asm.placed:
        row = out.setdefault(p.polymer, {"id": p.polymer, "type": p.polymer.rstrip("0123456789"), "monomers": 0})
        row["monomers"] += 1
    return list(out.values())


def _numbers(mol: Chem.Mol) -> dict:
    _text, key, _notes = ids.inchi(mol)
    return {"smiles": ids.smiles(mol), "inchikey": key or None, "formula": ids.formula(mol),
            "average_mass": round(mass.average_mass(mol), 4), "exact_mass": round(mass.exact_mass(mol), 6)}


def molfile(mol: Chem.Mol) -> str:
    return Chem.MolToMolBlock(mol, forceV3000=mol.GetNumAtoms() > V3000_FROM)


def read(text: str, bond_length: float = DEFAULT_BOND_LENGTH, origin: tuple[float, float] = (0.0, 0.0), draw: bool = True) -> dict:
    started = time.perf_counter()
    out: dict = {"ok": False, "helm": text, "method": method(), "warnings": [], "error": None}
    try:
        helm = parse(text)
        asm = build_molecule(helm)
    except HelmError as exc:
        out["error"] = exc.as_dict()
        return out
    mol = asm.mol
    out.update(_numbers(mol))
    out.update({"ok": True, "polymers": _summary(asm), "residues": asm.residues(), "connections": len(helm.connections),
                "heavy_atoms": mol.GetNumAtoms(), "warnings": list(asm.notes)})
    if draw:
        score = layout.depict(mol)
        out["layout"] = f"scored, best candidate {score.parts.get('method')}" if score is not None else f"coordgen, unscored over {layout.CANDIDATE_LIMIT} atoms"
        out["molfile"] = molfile(mol)
        out["fragment"] = convert.from_mol(mol, bond_length, origin)
    out["seconds"] = round(time.perf_counter() - started, 3)
    return out


def _same(a: Chem.Mol, b: Chem.Mol, stereo: bool) -> bool:
    if stereo:
        ka, kb = ids.inchi(a)[1], ids.inchi(b)[1]
        if ka and kb:
            return ka == kb
    return Chem.MolToSmiles(a, isomericSmiles=stereo) == Chem.MolToSmiles(b, isomericSmiles=stereo)


def from_mol(mol: Chem.Mol) -> dict:
    out: dict = {"ok": False, "helm": None, "method": method(), "warnings": [], "reason": None}
    try:
        text, notes, residues = write(mol)
    except WriteError as exc:
        out["reason"] = str(exc)
        return out
    try:
        back = build_molecule(parse(text)).mol
    except HelmError as exc:
        out["reason"] = f"The HELM written could not be read back ({exc.text}), so it is not offered."
        return out
    guessed = any(n.get("code") == "stereo_assumed" for n in notes)
    if not _same(Chem.RemoveHs(mol), back, not guessed):
        out["reason"] = "The HELM written does not read back to the same structure, so it is not offered."
        return out
    out.update({"ok": True, "helm": text, "residues": residues, "warnings": notes, **_numbers(back)})
    return out


__all__ = ["HelmError", "WriteError", "VERSION", "READER", "method", "read", "from_mol", "molfile", "parse", "build_molecule", "write"]
