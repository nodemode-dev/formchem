from rdkit import Chem
from rdkit.Chem import rdForceFieldHelpers as ffh

from app.services.three_d import ENGINE, ThreeDError, forcefield, molecule, rounded

UNIT = "kcal/mol"
MMFF_TERMS = (
    ("bond", "Bond stretch", "SetMMFFBondTerm"),
    ("angle", "Angle bend", "SetMMFFAngleTerm"),
    ("stretch_bend", "Stretch-bend", "SetMMFFStretchBendTerm"),
    ("oop", "Out-of-plane", "SetMMFFOopTerm"),
    ("torsion", "Torsion", "SetMMFFTorsionTerm"),
    ("vdw", "Van der Waals", "SetMMFFVdWTerm"),
    ("ele", "Electrostatics", "SetMMFFEleTerm"),
)


def _mmff_term(mol: Chem.Mol, variant: str, conf_id: int, only: str | None) -> float:
    props = forcefield.mmff_properties(mol, variant)
    if props is None:
        raise ThreeDError(f"{variant} has no parameters for this structure.")
    for key, _, setter in MMFF_TERMS:
        getattr(props, setter)(only is None or key == only)
    ff = ffh.MMFFGetMoleculeForceField(mol, props, confId=conf_id, ignoreInterfragInteractions=False)
    if ff is None:
        raise ThreeDError(f"{variant} could not be set up for this structure.")
    ff.Initialize()
    return float(ff.CalcEnergy())


def breakdown(mol: Chem.Mol, conf_id: int, method: str) -> dict:
    field = forcefield.setup(mol, method, conf_id)
    if field.method == "UFF":
        total = forcefield.energy(field)
        return {"method": "UFF", "engine": ENGINE, "unit": UNIT, "total": rounded(total), "terms": [], "sum": None,
                "note": "RDKit does not expose the universal force field's terms one by one; only the total is shown."}
    total = _mmff_term(mol, field.method, conf_id, None)
    terms = [{"key": key, "label": label, "energy": rounded(_mmff_term(mol, field.method, conf_id, key))} for key, label, _ in MMFF_TERMS]
    part_sum = sum(t["energy"] for t in terms)
    return {"method": field.method, "engine": ENGINE, "unit": UNIT, "total": rounded(total), "terms": terms, "sum": rounded(part_sum),
            "note": None, "fallback": field.reason if field.fallback else None}


def conformer_terms(frag: dict, expansions: dict | None, cid: str | None, method: str) -> dict:
    conformer = molecule.find_conformer(frag, cid)
    model = molecule.prepare(frag, expansions)
    conf_id = molecule.load(model, conformer)
    out = breakdown(model.mol, conf_id, method)
    return {**out, "conformer": conformer.get("id"), "object": frag.get("id")}
