from dataclasses import dataclass, field

from app.services.model import ELEMENTS
from app.services.three_d import ThreeDError

PROTEIN = {
    "ALA": "A", "ARG": "R", "ASN": "N", "ASP": "D", "CYS": "C", "GLN": "Q", "GLU": "E", "GLY": "G", "HIS": "H", "ILE": "I",
    "LEU": "L", "LYS": "K", "MET": "M", "PHE": "F", "PRO": "P", "SER": "S", "THR": "T", "TRP": "W", "TYR": "Y", "VAL": "V",
    "MSE": "M", "SEC": "U", "PYL": "O", "HID": "H", "HIE": "H", "HIP": "H", "HSD": "H", "HSE": "H", "HSP": "H", "CYX": "C",
    "ASH": "D", "GLH": "E", "LYN": "K", "SEP": "S", "TPO": "T", "PTR": "Y",
}
NUCLEIC = {"A": "A", "C": "C", "G": "G", "U": "U", "I": "I", "DA": "A", "DC": "C", "DG": "G", "DT": "T", "DI": "I", "DU": "U"}
WATER = {"HOH", "WAT", "DOD", "H2O", "TIP", "TIP3", "SOL"}
ADDITIVES = {"GOL", "EDO", "SO4", "PO4", "PEG", "PGE", "PG4", "1PE", "P6G", "ACT", "ACY", "DMS", "FMT", "MPD", "EPE", "MES", "TRS",
             "CIT", "BME", "IMD", "NO3", "SCN", "IOD", "BR", "CL", "NA", "K", "MG", "CA", "ZN", "MN", "NI", "CO", "CU", "FE", "CD", "HG"}
FORMATS = ("pdb", "cif", "sdf", "mol")
EXTENSIONS = {".pdb": "pdb", ".ent": "pdb", ".cif": "cif", ".mmcif": "cif", ".sdf": "sdf", ".sd": "sdf", ".mol": "mol"}
MIMES = {"pdb": "chemical/x-pdb", "cif": "chemical/x-mmcif", "sdf": "chemical/x-mdl-sdfile", "mol": "chemical/x-mdl-molfile"}
SYMBOLS = {e.upper(): e for e in ELEMENTS}


@dataclass
class Atom:
    serial: int
    name: str
    resname: str
    chain: str
    resseq: int
    x: float
    y: float
    z: float
    element: str
    het: bool = False
    altloc: str = ""
    icode: str = ""
    occupancy: float = 1.0
    bfactor: float = 0.0
    model: int = 1
    charge: int = 0


@dataclass
class Structure:
    format: str
    atoms: list[Atom] = field(default_factory=list)
    title: str = ""
    id_code: str = ""
    conect: dict[int, set[int]] = field(default_factory=dict)
    helices: int = 0
    sheets: int = 0
    het_names: dict[str, str] = field(default_factory=dict)
    models: int = 1
    warnings: list[dict] = field(default_factory=list)


def element_of(raw: str, atom_name: str = "") -> str:
    text = (raw or "").strip()
    if text:
        found = SYMBOLS.get(text.upper())
        if found:
            return found
    name = atom_name.rstrip()
    if not name:
        return "C"
    if len(name) == 4 and name[0].isalpha() and name[:2].upper() in SYMBOLS and name[0] not in "CHNOS":
        return SYMBOLS[name[:2].upper()]
    letters = "".join(ch for ch in name if ch.isalpha())
    if not letters:
        return "C"
    if name[0] == " " or name[0].isdigit():
        return SYMBOLS.get(letters[0].upper(), "C")
    if len(letters) >= 2 and letters[:2].upper() in SYMBOLS and letters[0].upper() not in "CHNOS":
        return SYMBOLS[letters[:2].upper()]
    return SYMBOLS.get(letters[0].upper(), "C")


def detect(data: bytes, name: str | None = None, given: str | None = None) -> str:
    if given:
        fmt = given.lower().lstrip(".")
        fmt = {"mmcif": "cif", "ent": "pdb", "sd": "sdf"}.get(fmt, fmt)
        if fmt not in FORMATS:
            raise ThreeDError(f"format must be one of {', '.join(FORMATS)}")
        return fmt
    head = data[:65536].decode("utf-8", "replace")
    stripped = head.lstrip("﻿ \t\r\n")
    lines = [line for line in head.splitlines()[:400]]
    if stripped.startswith("data_") or ("_atom_site." in head and "loop_" in head) or "_atom_site_fract_x" in head:
        return "cif"
    if any(line[:6] in ("ATOM  ", "HETATM", "HEADER", "CRYST1", "COMPND") for line in lines):
        return "pdb"
    if "$$$$" in head:
        return "sdf"
    if "V2000" in head or "V3000" in head or "M  END" in head:
        return "mol"
    if name:
        for ext, fmt in EXTENSIONS.items():
            if name.lower().endswith(ext):
                return fmt
    raise ThreeDError("The file is not a PDB, mmCIF, SDF or MOL file that FormChem can read.", 415)


def decode(data: bytes) -> str:
    for codec in ("utf-8-sig", "latin-1"):
        try:
            return data.decode(codec)
        except UnicodeDecodeError:
            continue
    return data.decode("utf-8", "replace")


def residue_id(a: Atom) -> tuple[str, int, str, str]:
    return (a.chain, a.resseq, a.icode, a.resname)


def ligand_key(chain: str, resname: str, resseq: int, icode: str = "") -> str:
    return f"{chain}:{resname}:{resseq}{icode}"


def primary(st: Structure) -> list[Atom]:
    first = min((a.model for a in st.atoms), default=1)
    seen: set[tuple] = set()
    out = []
    for a in st.atoms:
        if a.model != first:
            continue
        key = (residue_id(a), a.name)
        if key in seen:
            continue
        seen.add(key)
        out.append(a)
    return out


def residues(atoms: list[Atom]) -> dict[tuple, list[Atom]]:
    out: dict[tuple, list[Atom]] = {}
    for a in atoms:
        out.setdefault(residue_id(a), []).append(a)
    return out


def is_polymer(resname: str) -> bool:
    return resname in PROTEIN or resname in NUCLEIC


def summary(st: Structure) -> dict:
    atoms = primary(st)
    groups = residues(atoms)
    chains: dict[str, dict] = {}
    ligands, waters = [], 0
    for (chain, resseq, icode, resname), members in groups.items():
        if resname in WATER:
            waters += 1
            continue
        if is_polymer(resname) and not (len(members) == 1 and resname in NUCLEIC and members[0].het):
            c = chains.setdefault(chain, {"id": chain, "residues": 0, "protein": 0, "nucleic": 0, "sequence": "", "first": resseq, "last": resseq})
            c["residues"] += 1
            kind = "protein" if resname in PROTEIN else "nucleic"
            c[kind] += 1
            c["sequence"] += PROTEIN.get(resname) or NUCLEIC.get(resname) or "X"
            c["first"], c["last"] = min(c["first"], resseq), max(c["last"], resseq)
            continue
        heavy = [m for m in members if m.element not in ("H", "D")]
        ion = len(heavy) == 1 and heavy[0].element not in ("C", "N", "O", "S", "P")
        ligands.append({"het": resname, "chain": chain, "resseq": resseq, "icode": icode, "atoms": len(members), "heavy": len(heavy),
                        "name": st.het_names.get(resname, ""), "key": ligand_key(chain, resname, resseq, icode), "ion": ion,
                        "additive": resname in ADDITIVES})
    chain_list = []
    for c in chains.values():
        polymer = "protein" if c["protein"] >= c["nucleic"] else "nucleic acid"
        chain_list.append({"id": c["id"], "residues": c["residues"], "polymer": polymer, "sequence": c["sequence"], "first": c["first"], "last": c["last"]})
    choice = [g for g in ligands if not g["ion"] and not g["additive"]]
    main = max(choice, key=lambda g: g["heavy"])["key"] if choice else None
    altlocs = sorted({a.altloc for a in st.atoms if a.altloc})
    return {"models": st.models, "atoms": len(atoms), "chains": chain_list, "residues": sum(c["residues"] for c in chain_list),
            "ligands": ligands, "primary_ligand": main, "waters": waters, "altlocs": altlocs, "helices": st.helices, "sheets": st.sheets,
            "warnings": list(st.warnings)}


def find_ligand(st: Structure, want: str) -> tuple[dict, list[Atom]]:
    info = summary(st)
    want = (want or "").strip()
    if not want:
        want = info["primary_ligand"] or ""
    hits = [g for g in info["ligands"] if g["key"] == want] or [g for g in info["ligands"] if g["het"] == want.upper()]
    if not hits:
        known = ", ".join(g["key"] for g in info["ligands"][:12]) or "none"
        raise ThreeDError(f"No ligand {want or '(none named)'} in the structure; ligands: {known}.", 404)
    chosen = hits[0]
    atoms = [a for a in primary(st) if ligand_key(a.chain, a.resname, a.resseq, a.icode) == chosen["key"]]
    return chosen, atoms
