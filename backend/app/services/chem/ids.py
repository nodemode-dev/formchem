from rdkit import Chem
from rdkit.Chem import rdinchi

from app.services.chem import ENGINE, convert, warning

CANONICAL_FORM = ENGINE
CX_FLAGS = int(Chem.CXSmilesFields.CX_ALL_BUT_COORDS) ^ int(Chem.CXSmilesFields.CX_ATOM_PROPS)
PRIVATE_PROPS = (convert.ID_PROP, convert.OWNER_PROP)
H_ISOTOPES = {2: "D", 3: "T"}
INCHI_BONDS = (Chem.BondType.SINGLE, Chem.BondType.DOUBLE, Chem.BondType.TRIPLE, Chem.BondType.AROMATIC)
INCHI_ROUTINE = {"Proton(s) added/removed", "Charges were rearranged", "Salt was disconnected", "Metal was disconnected"}


def identifier_mol(mol: Chem.Mol) -> Chem.Mol:
    out = Chem.Mol(mol)
    for a in out.GetAtoms():
        for prop in PRIVATE_PROPS:
            if a.HasProp(prop):
                a.ClearProp(prop)
    for b in out.GetBonds():
        if b.HasProp(convert.ID_PROP):
            b.ClearProp(convert.ID_PROP)
    try:
        out = Chem.RemoveHs(out, sanitize=False)
    except Exception:
        pass
    return out


def smiles(mol: Chem.Mol) -> str:
    try:
        return Chem.MolToSmiles(mol)
    except Exception:
        return ""


def cxsmiles(mol: Chem.Mol) -> str:
    try:
        return Chem.MolToCXSmiles(mol, Chem.SmilesWriteParams(), CX_FLAGS)
    except Exception:
        return ""


def inchi(mol: Chem.Mol) -> tuple[str, str, list[dict]]:
    if any(a.GetAtomicNum() == 0 for a in mol.GetAtoms()):
        return "", "", [warning("inchi_unavailable", "InChI cannot express labels, R-groups or any-atoms.")]
    unusual = [b for b in mol.GetBonds() if b.GetBondType() not in INCHI_BONDS]
    if unusual:
        plain = Chem.RWMol(mol)
        for b in unusual:
            plain.RemoveBond(b.GetBeginAtomIdx(), b.GetEndAtomIdx())
        mol = plain.GetMol()
        try:
            mol.UpdatePropertyCache(strict=False)
        except Exception:
            pass
    try:
        text, code, message, _log, _aux = rdinchi.MolToInchi(mol, "")
    except Exception as exc:
        return "", "", [warning("inchi_failed", f"InChI failed: {exc}")]
    if not text or code not in (0, 1):
        return "", "", [warning("inchi_failed", f"InChI failed: {message or 'no output'}")]
    notes = []
    remarks = [m.strip() for m in (message or "").split(";") if m.strip() and m.strip() not in INCHI_ROUTINE]
    if code == 1 and remarks:
        notes.append(warning("inchi_warning", f"InChI: {'; '.join(remarks)}"))
    try:
        key = Chem.InchiToInchiKey(text) or ""
    except Exception:
        key = ""
    return text, key, notes


def _symbol(z: int, iso: int) -> str:
    sym = Chem.GetPeriodicTable().GetElementSymbol(z)
    if not iso:
        return sym
    if z == 1 and iso in H_ISOTOPES:
        return H_ISOTOPES[iso]
    return f"[{iso}{sym}]"


def formula_counts(mol: Chem.Mol) -> tuple[dict[tuple[int, int], int], list[str], int]:
    counts: dict[tuple[int, int], int] = {}
    labels: list[str] = []
    charge = 0
    for a in mol.GetAtoms():
        charge += a.GetFormalCharge()
        z = a.GetAtomicNum()
        if z == 0:
            if a.HasProp("dummyLabel"):
                labels.append(a.GetProp("dummyLabel"))
            continue
        key = (z, a.GetIsotope())
        counts[key] = counts.get(key, 0) + 1
        h = a.GetTotalNumHs()
        if h:
            counts[(1, 0)] = counts.get((1, 0), 0) + h
    return counts, labels, charge


def hill(counts: dict[tuple[int, int], int], labels: list[str] = (), charge: int = 0) -> str:
    pt = Chem.GetPeriodicTable()

    def rank(key: tuple[int, int]) -> tuple:
        z, iso = key
        sym = pt.GetElementSymbol(z)
        has_c = any(k[0] == 6 for k in counts)
        if has_c and z == 6:
            return (0, "", iso)
        if has_c and z == 1:
            return (1, "", iso)
        return (2, sym, iso)

    text = ""
    for key in sorted(counts, key=rank):
        n = counts[key]
        text += _symbol(*key) + (str(n) if n > 1 else "")
    for label in sorted(labels):
        text += label
    if charge:
        text += ("" if abs(charge) == 1 else str(abs(charge))) + ("+" if charge > 0 else "-")
    return text


def formula(mol: Chem.Mol, generics: bool = True) -> str:
    counts, labels, charge = formula_counts(mol)
    return hill(counts, labels if generics else [], charge)


def component_formulas(mol: Chem.Mol) -> list[str]:
    try:
        pieces = Chem.GetMolFrags(mol, asMols=True, sanitizeFrags=False)
    except Exception:
        return [formula(mol)]
    return [formula(p) for p in pieces]


def query_refusal(conv: convert.Conversion) -> dict | None:
    found = [w for w in conv.warnings if w.get("code") == "query_ignored"]
    if not found:
        return None
    atoms = {a for w in found for a in w.get("atoms", [])}
    bonds = {b for w in found for b in w.get("bonds", [])}
    text = (f"Plain SMILES cannot hold query features ({len(atoms)} query atom(s), {len(bonds)} query bond(s)), so no SMILES is written; "
            "export as SMARTS or a V3000 molfile instead.")
    return warning("query_smiles_refused", text, atoms, bonds)


def identifiers(conv: convert.Conversion) -> dict:
    mol = conv.mol
    generic_labels = set(conv.generic)
    id_mol = identifier_mol(mol)
    text, key, notes = inchi(id_mol)
    shown = Chem.RWMol(mol)
    for a in shown.GetAtoms():
        if a.GetAtomicNum() == 0 and conv.owner[a.GetIdx()] not in generic_labels and a.HasProp("dummyLabel"):
            a.ClearProp("dummyLabel")
    refused = query_refusal(conv)
    if refused:
        notes.append(refused)
    return {
        "smiles": "" if refused else smiles(id_mol),
        "cxsmiles": "" if refused else cxsmiles(id_mol),
        "inchi": text,
        "inchikey": key,
        "formula": formula(shown),
        "warnings": notes,
    }
