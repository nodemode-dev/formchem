import json
import os
import re
from functools import lru_cache
from pathlib import Path

from rdkit import Chem

from app.services.chem import abbrev_data, condensed
from app.services.model import ELEMENTS

ABBREVIATIONS: dict[str, tuple[str, str]] = {
    "Me": ("*C", "Me"),
    "Et": ("*CC", "Et"),
    "Pr": ("*CCC", "Pr"),
    "nPr": ("*CCC", "nPr"),
    "iPr": ("*C(C)C", "iPr"),
    "Bu": ("*CCCC", "Bu"),
    "nBu": ("*CCCC", "nBu"),
    "iBu": ("*CC(C)C", "iBu"),
    "sBu": ("*C(C)CC", "sBu"),
    "tBu": ("*C(C)(C)C", "tBu"),
    "Np": ("*CC(C)(C)C", "Np"),
    "Cy": ("*C1CCCCC1", "Cy"),
    "Ph": ("*c1ccccc1", "Ph"),
    "Bn": ("*Cc1ccccc1", "Bn"),
    "Bz": ("*C(=O)c1ccccc1", "Bz"),
    "Ac": ("*C(C)=O", "Ac"),
    "Piv": ("*C(=O)C(C)(C)C", "Piv"),
    "Tr": ("*C(c1ccccc1)(c1ccccc1)c1ccccc1", "Tr"),
    "PMB": ("*Cc1ccc(OC)cc1", "PMB"),
    "MOM": ("*COC", "MOM"),
    "THP": ("*C1CCCCO1", "THP"),
    "Boc": ("*C(=O)OC(C)(C)C", "Boc"),
    "Cbz": ("*C(=O)OCc1ccccc1", "Cbz"),
    "Fmoc": ("*C(=O)OCC1c2ccccc2-c2ccccc21", "Fmoc"),
    "Ts": ("*S(=O)(=O)c1ccc(C)cc1", "Ts"),
    "Ms": ("*S(C)(=O)=O", "Ms"),
    "Tf": ("*S(=O)(=O)C(F)(F)F", "Tf"),
    "TMS": ("*[Si](C)(C)C", "TMS"),
    "TES": ("*[Si](CC)(CC)CC", "TES"),
    "TBS": ("*[Si](C)(C)C(C)(C)C", "TBS"),
    "TBDMS": ("*[Si](C)(C)C(C)(C)C", "TBDMS"),
    "TIPS": ("*[Si](C(C)C)(C(C)C)C(C)C", "TIPS"),
    "TBDPS": ("*[Si](c1ccccc1)(c1ccccc1)C(C)(C)C", "TBDPS"),
    "OMe": ("*OC", "MeO"),
    "OEt": ("*OCC", "EtO"),
    "OPh": ("*Oc1ccccc1", "PhO"),
    "OBn": ("*OCc1ccccc1", "BnO"),
    "OAc": ("*OC(C)=O", "AcO"),
    "OBz": ("*OC(=O)c1ccccc1", "BzO"),
    "OBoc": ("*OC(=O)OC(C)(C)C", "BocO"),
    "OTs": ("*OS(=O)(=O)c1ccc(C)cc1", "TsO"),
    "OMs": ("*OS(C)(=O)=O", "MsO"),
    "OTf": ("*OS(=O)(=O)C(F)(F)F", "TfO"),
    "OTMS": ("*O[Si](C)(C)C", "TMSO"),
    "OTBS": ("*O[Si](C)(C)C(C)(C)C", "TBSO"),
    "OTIPS": ("*O[Si](C(C)C)(C(C)C)C(C)C", "TIPSO"),
    "OTBDPS": ("*O[Si](c1ccccc1)(c1ccccc1)C(C)(C)C", "TBDPSO"),
    "OMOM": ("*OCOC", "MOMO"),
    "OTHP": ("*OC1CCCCO1", "THPO"),
    "OPMB": ("*OCc1ccc(OC)cc1", "PMBO"),
    "SMe": ("*SC", "MeS"),
    "SPh": ("*Sc1ccccc1", "PhS"),
    "NMe2": ("*N(C)C", "Me2N"),
    "NEt2": ("*N(CC)CC", "Et2N"),
    "NHMe": ("*NC", "MeHN"),
    "NHAc": ("*NC(C)=O", "AcHN"),
    "NHBoc": ("*NC(=O)OC(C)(C)C", "BocHN"),
    "NHCbz": ("*NC(=O)OCc1ccccc1", "CbzHN"),
    "NHFmoc": ("*NC(=O)OCC1c2ccccc2-c2ccccc21", "FmocHN"),
    "NHTs": ("*NS(=O)(=O)c1ccc(C)cc1", "TsHN"),
    "NO2": ("*[N+](=O)[O-]", "O2N"),
    "CN": ("*C#N", "NC"),
    "CF3": ("*C(F)(F)F", "F3C"),
    "CCl3": ("*C(Cl)(Cl)Cl", "Cl3C"),
    "CHO": ("*C=O", "OHC"),
    "COOH": ("*C(=O)O", "HOOC"),
    "CO2H": ("*C(=O)O", "HO2C"),
    "CO2Me": ("*C(=O)OC", "MeO2C"),
    "CO2Et": ("*C(=O)OCC", "EtO2C"),
    "CO2tBu": ("*C(=O)OC(C)(C)C", "tBuO2C"),
    "COMe": ("*C(C)=O", "MeOC"),
    "CONH2": ("*C(N)=O", "H2NOC"),
    "SO2Cl": ("*S(=O)(=O)Cl", "ClO2S"),
    "SO3H": ("*S(=O)(=O)O", "HO3S"),
    "N3": ("*N=[N+]=[N-]", "N3"),
    "Hex": ("*CCCCCC", "Hex"),
    "Vin": ("*C=C", "Vin"),
    "All": ("*CC=C", "All"),
    "Mes": ("*c1c(C)cc(C)cc1C", "Mes"),
    "Tol": ("*c1ccc(C)cc1", "Tol"),
    "PMP": ("*c1ccc(OC)cc1", "PMP"),
    "C6F5": ("*c1c(F)c(F)c(F)c(F)c1F", "F5C6"),
    "Py": ("*c1ccccn1", "Py"),
    "DMB": ("*Cc1ccc(OC)cc1OC", "DMB"),
    "SEM": ("*COCC[Si](C)(C)C", "SEM"),
    "MEM": ("*COCCOC", "MEM"),
    "BOM": ("*COCc1ccccc1", "BOM"),
    "Troc": ("*C(=O)OCC(Cl)(Cl)Cl", "Troc"),
    "Alloc": ("*C(=O)OCC=C", "Alloc"),
    "Teoc": ("*C(=O)OCC[Si](C)(C)C", "Teoc"),
    "Ns": ("*S(=O)(=O)c1ccc([N+](=O)[O-])cc1", "Ns"),
    "Bs": ("*S(=O)(=O)c1ccc(Br)cc1", "Bs"),
    "Nf": ("*S(=O)(=O)C(F)(F)C(F)(F)C(F)(F)C(F)(F)F", "Nf"),
    "Bpin": ("*B1OC(C)(C)C(C)(C)O1", "pinB"),
    "SO2Me": ("*S(C)(=O)=O", "MeO2S"),
    "SO2Ph": ("*S(=O)(=O)c1ccccc1", "PhO2S"),
    "OCF3": ("*OC(F)(F)F", "F3CO"),
    "SCF3": ("*SC(F)(F)F", "F3CS"),
    "NHPh": ("*Nc1ccccc1", "PhHN"),
    "NPh2": ("*N(c1ccccc1)c1ccccc1", "Ph2N"),
    "NMeBoc": ("*N(C)C(=O)OC(C)(C)C", "BocMeN"),
    "CONMe2": ("*C(=O)N(C)C", "Me2NOC"),
    "CONHMe": ("*C(=O)NC", "MeHNOC"),
    "CO2Bn": ("*C(=O)OCc1ccccc1", "BnO2C"),
    "CO2Ph": ("*C(=O)Oc1ccccc1", "PhO2C"),
    "OCOCF3": ("*OC(=O)C(F)(F)F", "F3COCO"),
}

CATEGORIES: dict[str, tuple[str, ...]] = {
    "alkyl": ("Me", "Et", "Pr", "nPr", "iPr", "Bu", "nBu", "iBu", "sBu", "tBu", "Np", "Cy", "Hex", "Vin", "All", "CF3", "CCl3"),
    "aryl": ("Ph", "Bn", "Mes", "Tol", "PMP", "C6F5", "Py"),
    "protecting group": ("Ac", "Bz", "Piv", "Tr", "PMB", "DMB", "MOM", "MEM", "SEM", "BOM", "THP", "Boc", "Cbz", "Fmoc", "Troc", "Alloc", "Teoc",
                         "OAc", "OBz", "OBoc", "OMOM", "OTHP", "OPMB", "OBn", "NHAc", "NHBoc", "NHCbz", "NHFmoc", "NMeBoc", "OCOCF3"),
    "silyl": ("TMS", "TES", "TBS", "TBDMS", "TIPS", "TBDPS", "OTMS", "OTBS", "OTIPS", "OTBDPS"),
    "sulfonyl": ("Ts", "Ms", "Tf", "Ns", "Bs", "Nf", "OTs", "OMs", "OTf", "NHTs", "SO2Cl", "SO3H", "SO2Me", "SO2Ph"),
}
ABBREVIATIONS.update({label: (smi, rev) for label, (smi, rev, _) in abbrev_data.EXTRA.items()})
EXTRA_CATEGORY = {label: cat for label, (_, _, cat) in abbrev_data.EXTRA.items()}
PREFERRED = ("Pr", "Bu", "Ac", "TBS", "CO2H", "Ms")
CAPS: dict[str, tuple[str, ...]] = dict(abbrev_data.CAPS)
USER_FILE = "abbreviations.json"
_user: dict = {"key": None, "entries": {}, "errors": []}
_tokens: dict = {"key": None, "map": None, "reversed": {}}

ELEMENT_COLLISIONS = {"Ac", "Pr", "Np", "Ts"}

_ELEMENT_LIKE = re.compile(r"^\d*(H\d*)?([A-Z][a-z]?)(H\d*)?(\d*[+-]+\d*)?$")


def element_like(label: str, element: str) -> bool:
    if element == "H" and label in ("D", "T"):
        return True
    m = _ELEMENT_LIKE.match(label)
    return bool(m) and m.group(2) == element


def user_path() -> Path | None:
    try:
        from app.core import config
        return config.data_dir() / USER_FILE
    except Exception:
        return None


def _attachment_ok(smiles: str) -> bool:
    mol = Chem.MolFromSmiles(smiles)
    if mol is None:
        return False
    stars = [a for a in mol.GetAtoms() if a.GetAtomicNum() == 0]
    if not stars or len(stars) > 4 or mol.GetNumAtoms() <= len(stars) or any(s.GetDegree() != 1 for s in stars):
        return False
    if len(stars) == 1:
        return True
    return sorted(s.GetAtomMapNum() for s in stars) == list(range(1, len(stars) + 1))


def _read_user(path: Path) -> tuple[dict, list[str]]:
    raw = json.loads(path.read_text(encoding="utf-8"))
    rows = raw.get("abbreviations", raw) if isinstance(raw, dict) else raw
    if isinstance(rows, dict):
        rows = [{"label": k, **v} if isinstance(v, dict) else {"label": k, "smiles": v} for k, v in rows.items()]
    if not isinstance(rows, list):
        return {}, ["the file must hold a list of {label, smiles, reversed?, category?, prefer?} entries"]
    out, errors = {}, []
    for row in rows:
        label = row.get("label") if isinstance(row, dict) else None
        smiles = row.get("smiles") if isinstance(row, dict) else None
        if not isinstance(label, str) or not label.strip() or not isinstance(smiles, str):
            errors.append(f"entry {row!r:.60} needs a label and a smiles")
            continue
        if not _attachment_ok(smiles):
            errors.append(f"{label}: the smiles needs one * as its attachment point, or [*:1], [*:2] and so on for ordered points")
            continue
        rev = row.get("reversed")
        out[label.strip()] = {"smiles": smiles, "reversed": rev if isinstance(rev, str) and rev else label.strip(),
                              "category": str(row.get("category") or "user"), "prefer": row.get("prefer") == "abbreviation"}
    return out, errors


def user_entries() -> dict:
    path = user_path()
    try:
        key = (str(path), path.stat().st_mtime_ns) if path is not None else None
    except OSError:
        key = None
    if key != _user["key"]:
        entries, errors = {}, []
        if key is not None:
            try:
                entries, errors = _read_user(path)
            except (OSError, ValueError) as exc:
                errors = [f"{USER_FILE} cannot be read: {exc}"]
        _user.update(key=key, entries=entries, errors=errors)
    return _user["entries"]


def user_errors() -> list[str]:
    user_entries()
    return list(_user["errors"])


LABEL_RE = re.compile(r"^[A-Za-z][A-Za-z0-9()*+-]{0,15}$")
USER_CATEGORIES = ("user", "alkyl", "aryl", "protecting group", "silyl", "sulfonyl", "functional", "amino acid residue", "nucleobase", "ligand")


def _user_rows(path: Path) -> list[dict]:
    if not path.exists():
        return []
    entries, errors = _read_user(path)
    if errors and not entries:
        raise ValueError(f"{USER_FILE} has errors ({errors[0]}); fix or move it before saving new abbreviations")
    raw = json.loads(path.read_text(encoding="utf-8"))
    rows = raw.get("abbreviations", raw) if isinstance(raw, dict) else raw
    if isinstance(rows, dict):
        rows = [{"label": k, **v} if isinstance(v, dict) else {"label": k, "smiles": v} for k, v in rows.items()]
    return [r for r in rows if isinstance(r, dict)]


def _write_user(path: Path, rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps({"abbreviations": rows}, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(tmp, path)
    _user["key"] = None
    _tokens["key"] = None


def save_user(label: str, smiles: str, reversed_text: str | None = None, cat: str | None = None, prefer: bool = False, replace: bool = False) -> dict:
    label = (label or "").strip()
    if not LABEL_RE.match(label):
        raise ValueError("the label must start with a letter and be at most 16 letters, digits, ( ) * + or -")
    if not isinstance(smiles, str) or not _attachment_ok(smiles):
        raise ValueError("the structure needs one attachment bond (*), or [*:1], [*:2] for ordered points")
    if label in ELEMENTS and not prefer:
        raise ValueError(f"{label} is also an element symbol; tick 'prefer the abbreviation' to use it as an abbreviation")
    path = user_path()
    if path is None:
        raise ValueError("there is no data folder to keep the user library in")
    rows = _user_rows(path)
    exists = any(r.get("label") == label for r in rows)
    if exists and not replace:
        raise ValueError(f"{label} is already in your library; choose replace to overwrite it")
    rev = (reversed_text or "").strip() or label
    row = {"label": label, "smiles": canonical(smiles) or smiles, "reversed": rev, "category": cat if cat in USER_CATEGORIES else "user"}
    if prefer:
        row["prefer"] = "abbreviation"
    rows = [r for r in rows if r.get("label") != label] + [row]
    _write_user(path, rows)
    return {"label": label, "smiles": row["smiles"], "reversed": rev, "category": row["category"], "source": "user",
            "replaced": exists, "shadows_builtin": label in ABBREVIATIONS, "path": str(path)}


def remove_user(label: str) -> bool:
    path = user_path()
    if path is None or not path.exists():
        return False
    rows = _user_rows(path)
    kept = [r for r in rows if r.get("label") != label]
    if len(kept) == len(rows):
        return False
    _write_user(path, kept)
    return True


def entry(label: str) -> tuple[str, str] | None:
    found = user_entries().get(label)
    if found:
        return found["smiles"], found["reversed"]
    return ABBREVIATIONS.get(label)


def category(label: str) -> str:
    found = user_entries().get(label)
    if found:
        return found["category"]
    if label in EXTRA_CATEGORY:
        return EXTRA_CATEGORY[label]
    return next((k for k, labels in CATEGORIES.items() if label in labels), "functional")


@lru_cache(maxsize=1024)
def _shape(smiles: str) -> tuple[bool, int]:
    mol = Chem.MolFromSmiles(smiles)
    if mol is None:
        return False, 0
    stars = [a for a in mol.GetAtoms() if a.GetAtomicNum() == 0]
    return any(s.GetNeighbors()[0].GetIsAromatic() for s in stars if s.GetDegree()), len(stars)


def library() -> list[dict]:
    rows = {label: {"label": label, "reversed": rev, "smiles": smi, "category": category(label), "source": "builtin"}
            for label, (smi, rev) in ABBREVIATIONS.items()}
    for label, e in user_entries().items():
        rows[label] = {"label": label, "reversed": e["reversed"], "smiles": e["smiles"], "category": e["category"], "source": "user"}
    for r in rows.values():
        r["aromatic_unit"], r["attachments"] = _shape(r["smiles"])
    return sorted(rows.values(), key=lambda r: (r["category"], r["label"].lower()))


def _single_attachment() -> dict[str, str]:
    key = _user["key"]
    if _tokens["key"] != key or _tokens["map"] is None:
        rows = {label: smi for label, (smi, _) in ABBREVIATIONS.items() if smi.count("*") == 1}
        turned = {rev: smi for label, (smi, rev) in ABBREVIATIONS.items() if label in rows}
        mine = {label: e for label, e in user_entries().items() if e["smiles"].count("*") == 1}
        rows.update({label: e["smiles"] for label, e in mine.items()})
        turned.update({e["reversed"]: e["smiles"] for e in mine.values()})
        _tokens.update(key=key, map=rows, reversed=turned)
        _condensed.cache_clear()
    return _tokens["map"]


@lru_cache(maxsize=1024)
def _condensed(label: str, bonds: int) -> str | None:
    found = condensed.parse(label, bonds, _single_attachment())
    return found.smiles if found else _tokens["reversed"].get(label)


def condensed_smiles(label: str | None, element: str, bonds: int) -> str | None:
    if not label or label in ELEMENTS or (element != "*" and element_like(label, element)):
        return None
    user_entries()
    _single_attachment()
    return _condensed(label, max(1, bonds))


def kind(label: str | None, element: str, neighbour_elements: list[str]) -> str:
    if not label:
        return "none"
    if element_like(label, element):
        return "element"
    if entry(label):
        return "library" if resolve(label, element, neighbour_elements) else "element"
    if condensed_smiles(label, element, len(neighbour_elements)):
        return "condensed"
    return "empirical" if condensed.empirical(label) else "unknown"


def resolve(label: str | None, element: str, neighbour_elements: list[str]) -> str | None:
    found = entry(label) if label else None
    if not found:
        return condensed_smiles(label, element, len(neighbour_elements))
    if label == element and label in ELEMENTS:
        mine = user_entries().get(label)
        if label not in ELEMENT_COLLISIONS and not (mine and mine["prefer"]):
            return None
        if label == "Np" and not mine and neighbour_elements != ["C"]:
            return None
    elif element != "*" and element_like(label, element):
        return None
    return found[0]


METHOD = f"FormChem abbreviation library ({len(ABBREVIATIONS)} built-in entries) and {condensed.METHOD}"


def group_formula(mol: Chem.Mol) -> str:
    counts: dict[str, int] = {}
    for a in mol.GetAtoms():
        if a.GetAtomicNum() == 0:
            continue
        counts[a.GetSymbol()] = counts.get(a.GetSymbol(), 0) + 1
        if a.GetTotalNumHs():
            counts["H"] = counts.get("H", 0) + a.GetTotalNumHs()
    order = (["C", "H"] if "C" in counts else []) + sorted(k for k in counts if k not in (("C", "H") if "C" in counts else ()))
    charge = Chem.GetFormalCharge(mol)
    sign = "" if not charge else (f"{abs(charge) if abs(charge) > 1 else ''}{'+' if charge > 0 else '-'}")
    return "".join(f"{k}{counts[k] if counts[k] > 1 else ''}" for k in order) + sign


def preview(label: str, smiles: str = "", bonds: int = 1) -> dict | None:
    from app.services.chem import convert
    kind = "smiles"
    if not smiles and label:
        found = entry(label)
        if found:
            smiles, kind = found[0], "library"
        else:
            smiles = condensed_smiles(label, "*", bonds) or ""
            kind = "condensed"
    mol = Chem.MolFromSmiles(smiles) if smiles else None
    if mol is None:
        return None
    frag = convert.from_mol(Chem.Mol(mol))
    points = sorted((a.GetAtomMapNum() or 1, a.GetIdx()) for a in mol.GetAtoms() if a.GetAtomicNum() == 0)
    return {"label": label, "smiles": Chem.MolToSmiles(mol), "kind": kind, "formula": group_formula(mol), "attachments": len(points),
            "reversed": reversed_label(label) if kind == "library" else label, "category": category(label) if kind == "library" else kind,
            "fragment": frag, "method": METHOD}


def caps(label: str | None) -> tuple[str, ...]:
    if not label or label in user_entries():
        return ()
    return CAPS.get(label, ())


def reversed_label(label: str) -> str:
    found = entry(label)
    return found[1] if found else label


def canonical(smiles: str) -> str | None:
    mol = Chem.MolFromSmiles(smiles)
    return Chem.MolToSmiles(mol) if mol is not None else None


def match(smiles: str) -> str | None:
    key = canonical(smiles)
    if key is None:
        return None
    for label, e in user_entries().items():
        if canonical(e["smiles"]) == key:
            return label
    hits = [label for label, (smi, _) in ABBREVIATIONS.items() if _canonical_builtin(smi) == key]
    return next((h for h in hits if h in PREFERRED), hits[0] if hits else None)


@lru_cache(maxsize=512)
def _canonical_builtin(smiles: str) -> str | None:
    return canonical(smiles)


@lru_cache(maxsize=256)
def template(smiles: str) -> Chem.Mol:
    mol = Chem.MolFromSmiles(smiles)
    if mol is None:
        raise ValueError(f"bad abbreviation template {smiles}")
    return mol
