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


def inchi_enhanced(mol: Chem.Mol) -> dict:
    centres = {a.GetIdx() for a in mol.GetAtoms() if a.GetChiralTag() in (Chem.ChiralType.CHI_TETRAHEDRAL_CW, Chem.ChiralType.CHI_TETRAHEDRAL_CCW)}
    groups = [(g.GetGroupType(), {a.GetIdx() for a in g.GetAtoms()}) for g in mol.GetStereoGroups()]
    relative = [atoms for kind, atoms in groups if kind != Chem.StereoGroupType.STEREO_ABSOLUTE]
    standard, key, notes = inchi(mol)
    base = {"standard": standard, "standard_key": key, "warnings": notes}
    if not relative:
        return {**base, "inchi": standard, "inchikey": key, "option": None,
                "label": "Standard InChI: the structure has no AND or OR stereo groups, so nothing more is encoded"}
    kinds = {kind for kind, atoms in groups if kind != Chem.StereoGroupType.STEREO_ABSOLUTE}
    if len(relative) != 1 or len(kinds) != 1 or relative[0] != centres:
        return {**base, "inchi": "", "inchikey": "", "option": None,
                "label": "Not expressible: InChI marks the whole structure relative or racemic, and these groups cover only part of it or mix kinds"}
    option = "-SRel" if Chem.StereoGroupType.STEREO_OR in kinds else "-SRac"
    try:
        text, code, message, _log, _aux = rdinchi.MolToInchi(mol, option)
    except Exception as exc:
        return {**base, "inchi": "", "inchikey": "", "option": option, "label": f"InChI failed: {exc}"}
    if not text or code not in (0, 1):
        return {**base, "inchi": "", "inchikey": "", "option": option, "label": f"InChI failed: {message or 'no output'}"}
    what = "relative (OR group)" if option == "-SRel" else "racemic (AND group)"
    return {**base, "inchi": text, "inchikey": Chem.InchiToInchiKey(text) or "", "option": option,
            "label": f"Non-standard InChI {inchi_version()} with {option}: stereo marked {what}; not comparable with standard InChIKeys"}


def inchi_version() -> str:
    try:
        return rdinchi.GetInchiVersion()
    except Exception:
        return ""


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


POLYMER_KINDS = ("sru", "copolymer", "alt", "ran", "blk", "mon", "mer", "multiple")


def _counts_of(mol: Chem.Mol, indices: set[int]) -> dict[tuple[int, int], int]:
    counts: dict[tuple[int, int], int] = {}
    for i in indices:
        a = mol.GetAtomWithIdx(i)
        if not a.GetAtomicNum():
            continue
        key = (a.GetAtomicNum(), a.GetIsotope())
        counts[key] = counts.get(key, 0) + 1
        if a.GetTotalNumHs():
            counts[(1, 0)] = counts.get((1, 0), 0) + a.GetTotalNumHs()
    return counts


def bracket_formulas(conv: convert.Conversion, brackets: list[dict]) -> dict | None:
    from app.services.chem import mass
    mol = conv.mol
    out = []
    taken: set[int] = set()
    rows = []
    for br in brackets:
        kind = br.get("semantic")
        members = {i for i in range(mol.GetNumAtoms()) if conv.owner[i] in set(br.get("atoms") or [])}
        if kind not in POLYMER_KINDS or not members or members & taken:
            continue
        taken |= members
        rows.append((br, kind, members))
    outside = _counts_of(mol, set(range(mol.GetNumAtoms())) - taken)
    for br, kind, members in rows:
        unit = _counts_of(mol, members)
        if kind == "multiple":
            n = br.get("repeat") or (int(br["label"]) if str(br.get("label", "")).isdigit() else None)
            if not isinstance(n, int) or n < 1:
                continue
            for k, v in unit.items():
                outside[k] = outside.get(k, 0) + v * n
            out.append({"bracket": br.get("id"), "kind": kind, "unit_formula": hill(unit), "repeat": n})
            continue
        label = str(br.get("label") or "n")
        out.append({"bracket": br.get("id"), "kind": kind, "unit_formula": hill(unit), "label": label, "formula": f"({hill(unit)}){label}",
                    "unit_mass": round(sum(mass.unit_weight(z, iso) * c for (z, iso), c in unit.items()), 4),
                    "mass_note": "per repeat unit"})
    charge = sum(a.GetFormalCharge() for a in mol.GetAtoms())
    ends = hill(outside) if outside else ""
    units = "".join(r["formula"] for r in out if "formula" in r)
    if not out:
        return None
    tail = (("" if abs(charge) == 1 else str(abs(charge))) + ("+" if charge > 0 else "-")) if charge else ""
    return {"formula": f"{ends}{units}{tail}", "end_groups": ends, "brackets": out,
            "method": "ids.bracket_formulas: repeat units in parentheses with their label, end groups outside, multiple groups counted N times"}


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
