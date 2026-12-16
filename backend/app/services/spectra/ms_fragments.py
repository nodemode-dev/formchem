import re

from rdkit import Chem
from rdkit.Chem import rdMolDescriptors

from app.core.native import available
from app.services.chem import perceive

METHOD = "FormChem EI fragment rules"
VERSION = "0.14.0"
DESCRIPTION = ("Rule-based electron-ionisation fragments written for FormChem: single-bond cleavage alpha to a heteroatom, at C-X bonds, "
               "benzylic and allylic positions, McLafferty rearrangement of carbonyls with a gamma hydrogen, and neutral losses of "
               "H2O, CO, CO2, NH3, HCl and CH3 from the molecular ion. Monoisotopic m/z for singly charged ions; indicative only.")

ELECTRON = 0.000548579909
H_MASS = 1.00782503223
MAX_HEAVY = 120

LOSSES = [
    ("H2O", 18.0105646863, "[OX2H]"),
    ("CO", 27.9949146221, "[CX3]=[OX1]"),
    ("CO2", 43.9898292442, "[CX3](=O)[OX2]"),
    ("NH3", 17.0265491015, "[NX3;H2]"),
    ("HCl", 35.9766777, "[Cl]"),
    ("CH3", 15.0234751950, "[CH3]"),
]
_LOSS_PATTERNS = [(name, mass, Chem.MolFromSmarts(s)) for name, mass, s in LOSSES] if available("rdkit") else []
_MCLAFFERTY = Chem.MolFromSmarts("[CX3](=[OX1])[CX4,c][CX4][CX4,CX3;!H0]") if available("rdkit") else None


def _formula(counts: dict[str, int]) -> str:
    order = (["C", "H"] if "C" in counts else []) + sorted(k for k in counts if k not in ("C", "H") or "C" not in counts)
    return "".join(f"{el}{counts[el] if counts[el] != 1 else ''}" for el in order if counts.get(el))


def _counts(formula: str) -> dict[str, int]:
    out: dict[str, int] = {}
    for el, n in re.findall(r"([A-Z][a-z]?)(\d*)", formula):
        out[el] = out.get(el, 0) + (int(n) if n else 1)
    return out


def _piece(mol: Chem.Mol, atoms: set[int], extra_h: int = 0) -> tuple[str, float]:
    counts: dict[str, int] = {}
    mass = 0.0
    table = Chem.GetPeriodicTable()
    for i in atoms:
        a = mol.GetAtomWithIdx(i)
        sym = a.GetSymbol()
        iso = a.GetIsotope()
        counts[sym] = counts.get(sym, 0) + 1
        mass += table.GetMassForIsotope(a.GetAtomicNum(), iso) if iso else table.GetMostCommonIsotopeMass(a.GetAtomicNum())
        h = a.GetTotalNumHs()
        counts["H"] = counts.get("H", 0) + h
        mass += h * H_MASS
    counts["H"] = counts.get("H", 0) + extra_h
    mass += extra_h * H_MASS
    if not counts.get("H"):
        counts.pop("H", None)
    return _formula(counts), mass - ELECTRON


def _side(mol: Chem.Mol, start: int, cut: tuple[int, int]) -> set[int]:
    seen = {start}
    stack = [start]
    while stack:
        i = stack.pop()
        for n in mol.GetAtomWithIdx(i).GetNeighbors():
            j = n.GetIdx()
            if {i, j} == set(cut) or j in seen:
                continue
            seen.add(j)
            stack.append(j)
    return seen


def _hetero(a: Chem.Atom) -> bool:
    return a.GetAtomicNum() not in (1, 6)


def _why(mol: Chem.Mol, bond: Chem.Bond) -> str | None:
    a, b = bond.GetBeginAtom(), bond.GetEndAtom()
    if _hetero(a) or _hetero(b):
        return "C-X cleavage" if a.GetAtomicNum() == 6 or b.GetAtomicNum() == 6 else "heteroatom bond cleavage"
    for x, y in ((a, b), (b, a)):
        if any(_hetero(n) for n in x.GetNeighbors() if n.GetIdx() != y.GetIdx()):
            return "alpha cleavage next to a heteroatom"
        if not x.GetIsAromatic() and any(n.GetIsAromatic() for n in x.GetNeighbors() if n.GetIdx() != y.GetIdx()) and not y.GetIsAromatic():
            return "benzylic cleavage"
        if x.GetHybridization() == Chem.HybridizationType.SP3 and any(
                nb.GetBondType() == Chem.BondType.DOUBLE and nb.GetBeginAtom().GetAtomicNum() == 6 and nb.GetEndAtom().GetAtomicNum() == 6
                for n in x.GetNeighbors() if n.GetIdx() != y.GetIdx() for nb in n.GetBonds()):
            return "allylic cleavage"
    return None


def predict(frag: dict, expansions: dict | None = None) -> dict:
    conv = perceive.prepare(frag, expansions)
    mol = Chem.Mol(conv.mol)
    warnings: list[dict] = []
    try:
        Chem.SanitizeMol(mol)
    except Exception as exc:
        return {"method": METHOD, "version": VERSION, "description": DESCRIPTION, "predicted": True, "ions": [],
                "warnings": [{"code": "not_sanitized", "text": f"The structure could not be perceived for fragment rules ({exc})."}]}
    if mol.GetNumAtoms() > MAX_HEAVY:
        return {"method": METHOD, "version": VERSION, "description": DESCRIPTION, "predicted": True, "ions": [],
                "warnings": [{"code": "too_large", "text": f"Fragment rules run on structures up to {MAX_HEAVY} atoms."}]}
    owner = list(conv.owner)
    ids = lambda atoms: sorted({owner[i] for i in atoms if i < len(owner) and owner[i]})
    everything = set(range(mol.GetNumAtoms()))
    m_formula, m_mass = _piece(mol, everything)
    ions: dict[str, dict] = {}

    def add(kind: str, why: str, formula: str, mz: float, atoms: set[int], loss: str = "") -> None:
        key = f"{formula}"
        if key in ions or mz < 14.5:
            return
        ions[key] = {"mz": round(mz, 4), "formula": formula, "kind": kind, "rule": why, "loss": loss, "atoms": ids(atoms)}

    add("molecular ion", "M+.", m_formula, m_mass, everything)
    m_counts = _counts(m_formula)
    for name, mass, patt in _LOSS_PATTERNS:
        if patt is None or not mol.HasSubstructMatch(patt) or m_mass - mass <= 14.5:
            continue
        left = dict(m_counts)
        for el, n in _counts(name).items():
            left[el] = left.get(el, 0) - n
        if any(v < 0 for v in left.values()):
            continue
        add("neutral loss", f"M - {name}", _formula({k: v for k, v in left.items() if v}), m_mass - mass, everything, name)
    for bond in mol.GetBonds():
        if bond.IsInRing() or bond.GetBondType() != Chem.BondType.SINGLE:
            continue
        why = _why(mol, bond)
        if not why:
            continue
        cut = (bond.GetBeginAtomIdx(), bond.GetEndAtomIdx())
        for start in cut:
            side = _side(mol, start, cut)
            if 0 < len(side) < mol.GetNumAtoms():
                formula, mz = _piece(mol, side)
                add("fragment ion", why, formula, mz, side, _piece(mol, everything - side)[0])
    for match in mol.GetSubstructMatches(_MCLAFFERTY):
        c, o, alpha, beta, gamma = match
        side = _side(mol, alpha, (alpha, beta))
        if gamma in side:
            continue
        formula, mz = _piece(mol, side, extra_h=1)
        add("rearrangement ion", "McLafferty rearrangement", formula, mz, side, _piece(mol, everything - side, extra_h=-1)[0])
    out = sorted(ions.values(), key=lambda i: -i["mz"])
    return {"method": METHOD, "version": VERSION, "description": DESCRIPTION, "predicted": True, "ionisation": "EI, singly charged",
            "molecular_ion": {"formula": rdMolDescriptors.CalcMolFormula(mol), "mz": round(m_mass, 4)}, "ions": out, "warnings": warnings}
