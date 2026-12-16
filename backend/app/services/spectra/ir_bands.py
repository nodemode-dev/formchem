from rdkit import Chem

from app.core.native import available
from app.services.chem import perceive

METHOD = "FormChem IR band table"
VERSION = "0.14.0"
DESCRIPTION = ("Characteristic group frequencies keyed by functional group perception (SMARTS), written for FormChem from general "
               "textbook ranges; a list of expected bands with ranges and intensities, predicted and indicative, not a simulated spectrum.")

S, M, W, V = "strong", "medium", "weak", "variable"

GROUPS: list[tuple[str, str, list[tuple[str, int, int, str, bool]], set[str]]] = [
    ("carboxylic acid", "[CX3](=O)[OX2H1]", [("O-H stretch, hydrogen bonded", 2500, 3300, S, True), ("C=O stretch", 1700, 1725, S, False), ("C-O stretch", 1210, 1320, S, False)], set()),
    ("acid anhydride", "[CX3](=O)[OX2][CX3](=O)", [("C=O stretch, symmetric", 1800, 1830, S, False), ("C=O stretch, asymmetric", 1740, 1775, S, False), ("C-O stretch", 1000, 1300, S, False)], set()),
    ("acid chloride", "[CX3](=O)[Cl,Br]", [("C=O stretch", 1785, 1815, S, False)], set()),
    ("ester", "[#6][CX3](=O)[OX2][#6]", [("C=O stretch", 1735, 1750, S, False), ("C-O stretch", 1000, 1300, S, False)], {"acid anhydride"}),
    ("amide", "[NX3][CX3](=[OX1])", [("C=O stretch (amide I)", 1630, 1690, S, False)], set()),
    ("amide N-H", "[NX3;!H0][CX3](=[OX1])", [("N-H stretch", 3100, 3500, M, False), ("N-H bend (amide II)", 1510, 1570, M, False)], set()),
    ("aldehyde", "[CX3H1](=O)[#6,#1]", [("C=O stretch", 1720, 1740, S, False), ("C-H stretch of CHO (two bands)", 2700, 2850, W, False)], set()),
    ("ketone", "[#6][CX3](=O)[#6]", [("C=O stretch", 1705, 1725, S, False)], set()),
    ("alcohol or phenol", "[OX2H][#6;!$(C=O)]", [("O-H stretch, hydrogen bonded", 3200, 3550, S, True), ("C-O stretch", 1000, 1260, S, False)], set()),
    ("primary amine", "[NX3;H2][#6;!$(C=O)]", [("N-H stretch (two bands)", 3300, 3500, M, False), ("N-H bend", 1580, 1650, M, False)], set()),
    ("secondary amine", "[NX3;H1]([#6;!$(C=O)])[#6;!$(C=O)]", [("N-H stretch", 3310, 3350, W, False)], set()),
    ("nitrile", "[CX2]#[NX1]", [("C#N stretch", 2210, 2260, M, False)], set()),
    ("isocyanate", "[NX2]=[CX2]=[OX1]", [("N=C=O stretch", 2250, 2275, S, False)], set()),
    ("azide", "[NX2]=[NX2+]=[NX1-]", [("N=N=N stretch", 2100, 2160, S, False)], set()),
    ("terminal alkyne", "[CX2H1]#[CX2]", [("C-H stretch of C#C-H", 3260, 3330, S, False)], set()),
    ("alkyne", "[CX2]#[CX2]", [("C#C stretch", 2100, 2260, W, False)], set()),
    ("alkene", "[CX3;!$(C=O)]=[CX3;!$(C=O)]", [("C=C stretch", 1620, 1680, V, False), ("=C-H stretch", 3010, 3100, M, False)], set()),
    ("imine", "[CX3]=[NX2;!$(N=[N,O])]", [("C=N stretch", 1640, 1690, M, False)], set()),
    ("aromatic ring", "a", [("aromatic C=C stretch (several bands)", 1450, 1600, M, False), ("aromatic C-H stretch", 3000, 3100, W, False)], set()),
    ("nitro", "[NX3+](=O)[O-]", [("N-O stretch, asymmetric", 1500, 1560, S, False), ("N-O stretch, symmetric", 1300, 1370, S, False)], set()),
    ("sulfonyl", "[SX4](=O)(=O)", [("S=O stretch, asymmetric", 1300, 1350, S, False), ("S=O stretch, symmetric", 1140, 1160, S, False)], set()),
    ("dialkyl or aryl ether", "[OX2]([#6;!$(C=O)])[#6;!$(C=O)]", [("C-O stretch", 1050, 1150, S, False)], set()),
    ("sp3 C-H", "[CX4;!H0]", [("C-H stretch", 2850, 2960, S, False)], set()),
    ("C-F", "[CX4]F", [("C-F stretch", 1000, 1400, S, False)], set()),
    ("C-Cl", "[#6]Cl", [("C-Cl stretch", 600, 800, S, False)], {"acid chloride"}),
    ("C-Br", "[#6]Br", [("C-Br stretch", 500, 600, S, False)], {"acid chloride"}),
]

_PATTERNS = [(name, Chem.MolFromSmarts(smarts), bands, unless) for name, smarts, bands, unless in GROUPS] if available("rdkit") else []


def predict(frag: dict, expansions: dict | None = None) -> dict:
    conv = perceive.prepare(frag, expansions)
    mol = conv.mol
    warnings: list[dict] = []
    try:
        Chem.SanitizeMol(mol)
    except Exception as exc:
        warnings.append({"code": "not_sanitized", "text": f"The structure could not be fully perceived ({exc}); some groups may be missed."})
    owner = list(conv.owner)
    found: list[dict] = []
    seen: set[str] = set()
    for name, patt, bands, unless in _PATTERNS:
        if patt is None or not bands:
            continue
        matches = mol.GetSubstructMatches(patt)
        if not matches or unless & seen:
            continue
        seen.add(name)
        atoms = sorted({owner[i] for m in matches for i in m if i < len(owner) and owner[i]})
        for label, lo, hi, intensity, broad in bands:
            found.append({"group": name, "assignment": label, "low": lo, "high": hi, "intensity": intensity, "broad": broad,
                          "count": len(matches), "atoms": atoms})
    found.sort(key=lambda b: -b["high"])
    return {"method": METHOD, "version": VERSION, "description": DESCRIPTION, "predicted": True, "units": "cm-1",
            "bands": found, "groups": sorted(seen), "warnings": warnings}
