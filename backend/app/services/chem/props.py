from rdkit import Chem
from rdkit.Chem import Crippen, rdMolDescriptors

from app.services.chem import ENGINE, ids, mass, perceive, warning

ROWS = (
    ("formula", "Formula", "", "ids.formula (Hill order)", "Hill order with charge"),
    ("mw", "Molecular weight", "g/mol", f"mass.average_mass ({mass.weight_method()})", "standard atomic weights, two decimals"),
    ("exact_mass", "Exact mass", "Da", "mass.exact_mass (most abundant isotopes)", "monoisotopic, electron mass removed per charge"),
    ("clogp", "cLogP", "", "Crippen.MolLogP", "Wildman and Crippen 1999 atom contributions; typical error 0.5 to 0.7 log units"),
    ("mr", "Molar refractivity", "cm3/mol", "Crippen.MolMR", "Wildman and Crippen 1999 atom contributions"),
    ("tpsa", "TPSA", "A2", "rdMolDescriptors.CalcTPSA", "Ertl 2000 fragment contributions, N and O only"),
    ("tpsa_sp", "TPSA with S and P", "A2", "rdMolDescriptors.CalcTPSA(includeSandP=True)", "Ertl 2000 with S and P contributions"),
    ("hbd", "H-bond donors", "", "rdMolDescriptors.CalcNumLipinskiHBD", "Lipinski: N-H and O-H"),
    ("hba", "H-bond acceptors", "", "rdMolDescriptors.CalcNumLipinskiHBA", "Lipinski: every N and O"),
    ("hbd_refined", "H-bond donors (refined)", "", "rdMolDescriptors.CalcNumHBD", "pattern rules"),
    ("hba_refined", "H-bond acceptors (refined)", "", "rdMolDescriptors.CalcNumHBA", "pattern rules, no amide N or nitro O"),
    ("rotatable_bonds", "Rotatable bonds", "", "rdMolDescriptors.CalcNumRotatableBonds", "strict: no amide C-N, no bonds to triple-bonded atoms"),
    ("heavy_atoms", "Heavy atoms", "", "Mol.GetNumHeavyAtoms", "atoms other than hydrogen"),
    ("rings", "Rings", "", "rdMolDescriptors.CalcNumRings", "smallest set of smallest rings"),
    ("aromatic_rings", "Aromatic rings", "", "perceive.aromatic_rings", "RDKit default aromaticity model; rings of a fused aromatic system such as azulene count"),
    ("fraction_csp3", "Fraction Csp3", "", "rdMolDescriptors.CalcFractionCSP3", "sp3 carbons over all carbons"),
    ("formal_charge", "Formal charge", "", "Chem.GetFormalCharge", "sum of formal charges"),
    ("stereocentres", "Stereocentres", "", "Chem.FindPotentialStereo", "tetrahedral centres, defined and undefined"),
    ("undefined_stereocentres", "Undefined stereocentres", "", "Chem.FindPotentialStereo", "centres without a configuration"),
    ("pieces", "Pieces", "", "Chem.GetMolFrags", "disconnected components"),
)
LIPINSKI = (("mw", 500.0), ("clogp", 5.0), ("hbd", 5), ("hba", 10))
VEBER = (("rotatable_bonds", 10), ("tpsa", 140.0))
GHOSE = (("mw", 160.0, 480.0), ("clogp", -0.4, 5.6), ("mr", 40.0, 130.0), ("total_atoms", 20, 70))
GHOSE_METHOD = ("Ghose 1999 qualifying range: MW 160 to 480, cLogP -0.4 to 5.6, molar refractivity 40 to 130, 20 to 70 atoms counting hydrogens; "
                "cLogP and MR by Wildman and Crippen 1999, which stands in for the paper's own ALOGP")


def _range_rule(values: dict, rules: tuple, name: str, method: str) -> dict:
    rows = [{"key": k, "value": values.get(k), "min": lo, "max": hi, "ok": values.get(k) is not None and lo <= values[k] <= hi} for k, lo, hi in rules]
    bad = sum(1 for r in rows if not r["ok"])
    return {"name": name, "method": method, "rules": rows, "violations": bad, "pass": bad == 0}
ROUND = {"mw": 2, "exact_mass": 4, "clogp": 2, "mr": 2, "tpsa": 2, "tpsa_sp": 2, "fraction_csp3": 3}


def _rule(values: dict, rules: tuple, name: str, method: str) -> dict:
    rows = [{"key": k, "value": values.get(k), "limit": limit, "ok": values.get(k) is not None and values[k] <= limit} for k, limit in rules]
    bad = sum(1 for r in rows if not r["ok"])
    return {"name": name, "method": method, "rules": rows, "violations": bad, "pass": bad <= (1 if name == "Lipinski" else 0)}


def _stereo_counts(mol: Chem.Mol, conv) -> tuple[int, int]:
    try:
        found = [si for si in Chem.FindPotentialStereo(mol) if si.type == Chem.StereoType.Atom_Tetrahedral]
    except Exception:
        return 0, 0
    return len(found), sum(1 for si in found if si.specified != Chem.StereoSpecified.Specified)


def measure(whole: Chem.Mol, conv=None) -> tuple[dict, list[dict]]:
    mol = ids.identifier_mol(whole)
    Chem.SanitizeMol(mol, Chem.SanitizeFlags.SANITIZE_ALL ^ Chem.SanitizeFlags.SANITIZE_PROPERTIES, catchErrors=True)
    mol.UpdatePropertyCache(strict=False)
    Chem.GetSymmSSSR(mol)
    notes: list[dict] = []
    values: dict = {
        "formula": ids.formula(whole),
        "mw": mass.average_mass(whole),
        "exact_mass": mass.exact_mass(whole),
        "formal_charge": Chem.GetFormalCharge(mol),
        "heavy_atoms": mol.GetNumHeavyAtoms(),
        "total_atoms": mol.GetNumHeavyAtoms() + sum(a.GetTotalNumHs() for a in mol.GetAtoms()) + sum(1 for a in mol.GetAtoms() if a.GetAtomicNum() == 1),
        "pieces": len(Chem.GetMolFrags(mol, sanitizeFrags=False)),
    }
    calls = {
        "clogp": lambda: Crippen.MolLogP(mol),
        "mr": lambda: Crippen.MolMR(mol),
        "tpsa": lambda: rdMolDescriptors.CalcTPSA(mol),
        "tpsa_sp": lambda: rdMolDescriptors.CalcTPSA(mol, includeSandP=True),
        "hbd": lambda: rdMolDescriptors.CalcNumLipinskiHBD(mol),
        "hba": lambda: rdMolDescriptors.CalcNumLipinskiHBA(mol),
        "hbd_refined": lambda: rdMolDescriptors.CalcNumHBD(mol),
        "hba_refined": lambda: rdMolDescriptors.CalcNumHBA(mol),
        "rotatable_bonds": lambda: rdMolDescriptors.CalcNumRotatableBonds(mol, rdMolDescriptors.NumRotatableBondsOptions.Strict),
        "rings": lambda: rdMolDescriptors.CalcNumRings(mol),
        "aromatic_rings": lambda: len(perceive.aromatic_rings(mol)),
        "fraction_csp3": lambda: rdMolDescriptors.CalcFractionCSP3(mol),
    }
    for key, fn in calls.items():
        try:
            values[key] = fn()
        except Exception as exc:
            values[key] = None
            notes.append(warning("property_failed", f"{key} could not be computed: {exc}"))
    values["stereocentres"], values["undefined_stereocentres"] = _stereo_counts(whole, conv)
    for key, digits in ROUND.items():
        if isinstance(values.get(key), float):
            values[key] = round(values[key], digits)
    return values, notes


def compute(frag: dict, expansions: dict | None = None) -> dict:
    conv = perceive.prepare(frag, expansions)
    notes = [w for w in conv.warnings if w.get("code") in ("unknown_label", "abbreviation_bonds", "bad_expansion")]
    excluded = sorted({conv.owner[a.GetIdx()] for a in conv.mol.GetAtoms() if a.GetAtomicNum() == 0})
    if excluded:
        notes.append(warning("incomplete", f"{len(excluded)} label(s) or R-group(s) are not counted; descriptors treat them as dummy atoms.", excluded))
    values, failed = measure(conv.mol, conv)
    notes.extend(failed)
    rows =[{"key": k, "label": label, "value": values.get(k), "unit": unit, "method": method, "note": note} for k, label, unit, method, note in ROWS]
    return {
        "rows": rows,
        "values": values,
        "lipinski": _rule(values, LIPINSKI, "Lipinski", "Lipinski rule of five: MW <= 500, cLogP <= 5, HBD <= 5, HBA <= 10; one violation allowed"),
        "veber": _rule(values, VEBER, "Veber", "Veber: rotatable bonds <= 10, TPSA <= 140"),
        "ghose": _range_rule(values, GHOSE, "Ghose", GHOSE_METHOD),
        "elemental_analysis": mass.elemental_analysis(conv.mol),
        "excluded": excluded,
        "engine": ENGINE,
        "warnings": notes,
    }
