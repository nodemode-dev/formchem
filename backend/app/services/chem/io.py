import re
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from pathlib import Path

from rdkit import Chem
from rdkit.Chem import rdChemReactions
from rdkit.Geometry import Point3D

from app.services.chem import DEFAULT_BOND_LENGTH, convert, ids, perceive, warning

FORMATS = ("smiles", "cxsmiles", "rsmiles", "molfile", "sdf", "rxn", "cml", "cdxml", "cdx", "inchi")
EXTENSIONS = {
    ".smi": "smiles", ".smiles": "smiles", ".cxsmi": "cxsmiles", ".cxsmiles": "cxsmiles", ".txt": None,
    ".mol": "molfile", ".mdl": "molfile", ".sdf": "sdf", ".sd": "sdf", ".rxn": "rxn", ".cml": "cml",
    ".cdxml": "cdxml", ".cdx": "cdx", ".inchi": "inchi",
}
MAX_RECORDS = 1000
ROLE_TAGS = {"reactant": "reactants", "product": "products", "spectator": "agents", "substance": "agents", "agent": "agents"}


@dataclass
class ParseResult:
    format: str
    fragments: list[dict] = field(default_factory=list)
    warnings: list[dict] = field(default_factory=list)
    reaction: dict | None = None

    def as_dict(self) -> dict:
        out = {"format": self.format, "fragments": self.fragments, "warnings": self.warnings}
        if self.reaction:
            out["reaction"] = self.reaction
        return out


class _Row:
    def __init__(self, bond_length: float, origin: tuple[float, float]):
        self.bond_length = bond_length
        self.x, self.y = origin
        self.used: set[str] = set()

    def place(self, mol: Chem.Mol, name: str | None = None) -> dict:
        frag = convert.from_mol(mol, self.bond_length, (self.x, self.y), name=name, used=self.used)
        xs = [a["x"] for a in frag["atoms"].values()] or [self.x]
        self.x = max(xs) + 2 * self.bond_length
        return frag

    def gap(self, width: float) -> tuple[float, float]:
        start = self.x
        self.x += width
        return start, self.x


def detect(text: str) -> str:
    head = text.lstrip()[:4096]
    if head.startswith("$RXN"):
        return "rxn"
    if "$$$$" in text or text.count("M  END") > 1:
        return "sdf"
    if "M  END" in text or "V2000" in head or "V3000" in head:
        return "molfile"
    if head.startswith("<"):
        low = head.lower()
        return "cdxml" if "<cdxml" in low else "cml"
    if head.startswith("InChI="):
        return "inchi"
    first = head.split()[0] if head.split() else ""
    if ">" in first.replace("->", "").replace("<-", ""):
        return "rsmiles"
    return "cxsmiles" if re.search(r"\s\|.*\|", head.splitlines()[0] if head else "") else "smiles"


def _soft(mol: Chem.Mol | None, where: str, warnings: list[dict]) -> Chem.Mol | None:
    if mol is None:
        return None
    try:
        problems = Chem.DetectChemistryProblems(mol)
    except Exception:
        problems = []
    for p in problems:
        warnings.append(warning("structure_problem", f"{where}: {p.Message()}"))
    Chem.SanitizeMol(mol, Chem.SanitizeFlags.SANITIZE_ALL ^ Chem.SanitizeFlags.SANITIZE_PROPERTIES ^ Chem.SanitizeFlags.SANITIZE_KEKULIZE
                     if problems else Chem.SanitizeFlags.SANITIZE_ALL, catchErrors=True)
    try:
        mol.UpdatePropertyCache(strict=False)
    except Exception:
        pass
    return mol


def _smiles_params(sanitize: bool) -> Chem.SmilesParserParams:
    params = Chem.SmilesParserParams()
    params.sanitize = sanitize
    params.removeHs = True
    params.allowCXSMILES = True
    params.strictCXSMILES = False
    params.parseName = True
    return params


def _smiles_mol(text: str, where: str, warnings: list[dict]) -> Chem.Mol | None:
    mol = Chem.MolFromSmiles(text, _smiles_params(True))
    if mol is not None:
        return mol
    mol = Chem.MolFromSmiles(text, _smiles_params(False))
    if mol is None:
        warnings.append(warning("parse_failed", f"{where}: not a valid SMILES."))
        return None
    return _soft(mol, where, warnings)


def _molblock_mol(block: str, where: str, warnings: list[dict]) -> Chem.Mol | None:
    mol = Chem.MolFromMolBlock(block, sanitize=True, removeHs=False, strictParsing=False)
    if mol is not None:
        return mol
    mol = Chem.MolFromMolBlock(block, sanitize=False, removeHs=False, strictParsing=False)
    if mol is None:
        warnings.append(warning("parse_failed", f"{where}: not a readable molfile."))
        return None
    return _soft(mol, where, warnings)


def _name(mol: Chem.Mol) -> str | None:
    return mol.GetProp("_Name").strip() or None if mol.HasProp("_Name") else None


def _data(mol: Chem.Mol) -> dict:
    try:
        props = mol.GetPropsAsDict(includePrivate=False, includeComputed=False)
    except Exception:
        return {}
    return {k: v if isinstance(v, (int, float, str, bool)) else str(v) for k, v in props.items()}


def _read_smiles(text: str, res: ParseResult, row: _Row) -> None:
    for n, line in enumerate(l.strip() for l in text.splitlines() if l.strip()):
        mol = _smiles_mol(line, f"line {n + 1}", res.warnings)
        if mol is not None:
            res.fragments.append(row.place(mol, _name(mol)))


def _read_molfile(text: str, res: ParseResult, row: _Row) -> None:
    mol = _molblock_mol(text, "molfile", res.warnings)
    if mol is not None:
        frag = row.place(mol, _name(mol))
        res.fragments.append(frag)


def _sdf_records(supplier: Chem.SDMolSupplier, res: ParseResult, row: _Row, max_records: int) -> None:
    total = len(supplier)
    for i in range(min(total, max_records)):
        mol = supplier[i]
        if mol is None:
            mol = _molblock_mol(supplier.GetItemText(i), f"record {i + 1}", res.warnings)
            if mol is None:
                continue
        frag = row.place(mol, _name(mol))
        data = _data(mol)
        if data:
            frag["data"] = data
        res.fragments.append(frag)
    if total > max_records:
        res.warnings.append(warning("truncated", f"Read the first {max_records} of {total} records."))


def _read_sdf(text: str, res: ParseResult, row: _Row, max_records: int) -> None:
    supplier = Chem.SDMolSupplier()
    supplier.SetData(text, sanitize=True, removeHs=False, strictParsing=False)
    _sdf_records(supplier, res, row, max_records)


def _reaction(rxn: rdChemReactions.ChemicalReaction, res: ParseResult, row: _Row) -> None:
    roles = {"reactants": [], "products": [], "agents": []}
    centres: list[float] = []

    def add(role: str, template: Chem.Mol, n: int) -> None:
        mol = _soft(Chem.Mol(template), f"{role} {n + 1}", res.warnings)
        if mol is None or not mol.GetNumAtoms():
            return
        frag = row.place(mol, _name(mol))
        res.fragments.append(frag)
        roles[role].append(frag["id"])
        ys = [a["y"] for a in frag["atoms"].values()]
        if ys:
            centres.append((min(ys) + max(ys)) / 2)

    for n, t in enumerate(rxn.GetReactants()):
        add("reactants", t, n)
    tail, head = row.gap(4 * row.bond_length)
    arrow_left = row.x
    for n, t in enumerate(rxn.GetProducts()):
        add("products", t, n)
    end_x = row.x
    row.x = tail
    for n, t in enumerate(rxn.GetAgents()):
        add("agents", t, n)
    row.x = end_x
    y = sum(centres) / len(centres) if centres else row.y
    lift = 3 * row.bond_length
    for fid in roles["agents"]:
        frag = next(f for f in res.fragments if f["id"] == fid)
        for a in frag["atoms"].values():
            a["y"] = round(a["y"] - lift, 3)
    res.reaction = {"reactants": roles["reactants"], "products": roles["products"], "agents": roles["agents"],
                    "arrow": {"x1": round(tail - row.bond_length, 3), "y1": round(y, 3), "x2": round(arrow_left - row.bond_length, 3), "y2": round(y, 3)}}
    res.warnings.append(warning("reaction_arrow", "The reaction arrow and plus signs are left for the window to draw."))


def _read_rxn(text: str, res: ParseResult, row: _Row) -> None:
    try:
        rxn = rdChemReactions.ReactionFromRxnBlock(text, sanitize=False, removeHs=False, strictParsing=False)
    except Exception as exc:
        res.warnings.append(warning("parse_failed", f"RXN: {exc}"))
        return
    _reaction(rxn, res, row)


def _read_rsmiles(text: str, res: ParseResult, row: _Row) -> None:
    try:
        rxn = rdChemReactions.ReactionFromSmarts(text.split()[0], useSmiles=True)
    except Exception as exc:
        res.warnings.append(warning("parse_failed", f"reaction SMILES: {exc}"))
        return
    _reaction(rxn, res, row)


def _read_inchi(text: str, res: ParseResult, row: _Row) -> None:
    for n, line in enumerate(l.strip() for l in text.splitlines() if l.strip()):
        mol = Chem.MolFromInchi(line, sanitize=True, removeHs=True)
        if mol is None:
            res.warnings.append(warning("parse_failed", f"line {n + 1}: not a readable InChI."))
            continue
        res.fragments.append(row.place(mol))
    if res.fragments:
        res.warnings.append(warning("inchi_normalised", "InChI may normalise tautomers and charges; the structure can differ from the original drawing."))


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _cml_list(el: ET.Element, key: str) -> list[str] | None:
    value = el.get(key)
    return value.split() if value is not None else None


def _cml_atoms(el: ET.Element) -> list[dict]:
    out: list[dict] = []
    for arr in (c for c in el if _local(c.tag) == "atomArray"):
        atoms = [c for c in arr if _local(c.tag) == "atom"]
        if atoms:
            for a in atoms:
                rec = dict(a.attrib)
                for child in a:
                    if _local(child.tag) in ("scalar", "string", "integer", "float") and child.get("builtin"):
                        rec[child.get("builtin")] = (child.text or "").strip()
                out.append(rec)
        else:
            idl = _cml_list(arr, "atomID") or []
            for i, aid in enumerate(idl):
                rec = {"id": aid}
                for key in ("elementType", "x2", "y2", "x3", "y3", "z3", "formalCharge", "hydrogenCount", "isotopeNumber"):
                    values = _cml_list(arr, key)
                    if values and i < len(values):
                        rec[key] = values[i]
                out.append(rec)
    return out


def _cml_bonds(el: ET.Element) -> list[dict]:
    out: list[dict] = []
    for arr in (c for c in el if _local(c.tag) == "bondArray"):
        bonds = [c for c in arr if _local(c.tag) == "bond"]
        if bonds:
            for b in bonds:
                rec = dict(b.attrib)
                for child in b:
                    if _local(child.tag) == "bondStereo":
                        rec["stereo"] = (child.text or "").strip()
                out.append(rec)
        else:
            r1, r2, orders = _cml_list(arr, "atomRef1") or [], _cml_list(arr, "atomRef2") or [], _cml_list(arr, "order") or []
            for i in range(min(len(r1), len(r2))):
                out.append({"atomRefs2": f"{r1[i]} {r2[i]}", "order": orders[i] if i < len(orders) else "1"})
    return out


CML_ORDERS = {"1": Chem.BondType.SINGLE, "S": Chem.BondType.SINGLE, "2": Chem.BondType.DOUBLE, "D": Chem.BondType.DOUBLE,
              "3": Chem.BondType.TRIPLE, "T": Chem.BondType.TRIPLE, "A": Chem.BondType.AROMATIC, "1.5": Chem.BondType.AROMATIC}


def _num(v: str | None, default: float = 0.0) -> float:
    try:
        return float(v) if v is not None else default
    except ValueError:
        return default


def _cml_mol(el: ET.Element, warnings: list[dict]) -> Chem.Mol | None:
    atoms = _cml_atoms(el)
    if not atoms:
        return None
    rw = Chem.RWMol()
    index: dict[str, int] = {}
    coords: list[tuple[float, float]] = []
    has_2d = all("x2" in a and "y2" in a for a in atoms)
    has_3d = not has_2d and all("x3" in a for a in atoms)
    hcount: dict[int, int] = {}
    for a in atoms:
        sym = a.get("elementType", "C")
        z = Chem.GetPeriodicTable().GetAtomicNumber(sym) if sym not in ("R", "*", "Du", "Xx") else 0
        atom = Chem.Atom(z)
        if a.get("formalCharge"):
            atom.SetFormalCharge(int(_num(a["formalCharge"])))
        if a.get("isotopeNumber") or a.get("isotope"):
            atom.SetIsotope(int(_num(a.get("isotopeNumber") or a.get("isotope"))))
        spin = int(_num(a.get("spinMultiplicity"), 1))
        if spin > 1:
            atom.SetNumRadicalElectrons(spin - 1)
        idx = rw.AddAtom(atom)
        index[a.get("id", f"a{idx}")] = idx
        if a.get("hydrogenCount") is not None:
            hcount[idx] = int(_num(a["hydrogenCount"]))
        coords.append((_num(a.get("x2") if has_2d else a.get("x3")), _num(a.get("y2") if has_2d else a.get("y3"))))
    wedge = {"W": Chem.BondDir.BEGINWEDGE, "H": Chem.BondDir.BEGINDASH}
    for b in _cml_bonds(el):
        refs = (b.get("atomRefs2") or "").split()
        if len(refs) != 2 or refs[0] not in index or refs[1] not in index or refs[0] == refs[1]:
            warnings.append(warning("cml_bond_skipped", f"CML bond {b.get('id', '?')} names unknown atoms."))
            continue
        i, j = index[refs[0]], index[refs[1]]
        if rw.GetBondBetweenAtoms(i, j) is not None:
            continue
        bt = CML_ORDERS.get(b.get("order", "1"), Chem.BondType.SINGLE)
        rw.AddBond(i, j, bt)
        bond = rw.GetBondBetweenAtoms(i, j)
        if bt == Chem.BondType.AROMATIC:
            bond.SetIsAromatic(True)
            rw.GetAtomWithIdx(i).SetIsAromatic(True)
            rw.GetAtomWithIdx(j).SetIsAromatic(True)
        if b.get("stereo") in wedge and bt == Chem.BondType.SINGLE:
            bond.SetBondDir(wedge[b["stereo"]])
    for idx, n in hcount.items():
        atom = rw.GetAtomWithIdx(idx)
        drawn = sum(1 for nb in atom.GetNeighbors() if nb.GetAtomicNum() == 1)
        atom.SetNumExplicitHs(max(0, n - drawn))
        atom.SetNoImplicit(True)
    mol = rw.GetMol()
    if has_2d or has_3d:
        conf = Chem.Conformer(mol.GetNumAtoms())
        for i, (x, y) in enumerate(coords):
            z = _num(atoms[i].get("z3")) if has_3d else 0.0
            conf.SetAtomPosition(i, Point3D(x, y, z))
        conf.Set3D(has_3d)
        mol.AddConformer(conf, assignId=True)
    mol = _soft(mol, "CML molecule", warnings)
    if has_2d:
        try:
            Chem.AssignChiralTypesFromBondDirs(mol)
            Chem.DetectBondStereochemistry(mol)
            Chem.AssignStereochemistry(mol, cleanIt=True, force=True)
        except Exception:
            pass
        for b in mol.GetBonds():
            if b.GetBondDir() in (Chem.BondDir.ENDUPRIGHT, Chem.BondDir.ENDDOWNRIGHT):
                b.SetBondDir(Chem.BondDir.NONE)
    if el.get("title") or el.get("name"):
        mol.SetProp("_Name", el.get("title") or el.get("name"))
    for child in el:
        if _local(child.tag) == "name" and child.text and not mol.HasProp("_Name"):
            mol.SetProp("_Name", child.text.strip())
    return mol


def _read_cml(text: str, res: ParseResult, row: _Row) -> None:
    try:
        root = ET.fromstring(text)
    except ET.ParseError as exc:
        res.warnings.append(warning("parse_failed", f"CML: {exc}"))
        return
    parent = {c: p for p in root.iter() for c in p}
    roles = {"reactants": [], "products": [], "agents": []}
    found_reaction = any(_local(e.tag) == "reaction" for e in root.iter())
    for el in root.iter():
        if _local(el.tag) != "molecule":
            continue
        up, role, nested = parent.get(el), None, False
        while up is not None:
            name = _local(up.tag)
            if name == "molecule":
                nested = True
                break
            role = role or ROLE_TAGS.get(name)
            up = parent.get(up)
        if nested:
            continue
        mol = _cml_mol(el, res.warnings)
        if mol is None:
            continue
        frag = row.place(mol, _name(mol))
        res.fragments.append(frag)
        if role:
            roles[role].append(frag["id"])
    if found_reaction:
        res.reaction = {k: v for k, v in roles.items()}
        res.warnings.append(warning("reaction_arrow", "The reaction arrow and plus signs are left for the window to draw."))
    dropped = sorted({_local(e.tag) for e in root.iter()} & {"spectrum", "peakList", "crystal", "propertyList"})
    if dropped:
        res.warnings.append(warning("cml_dropped", f"Not read: {', '.join(dropped)}."))


CDXML_DROPPED = {"t": "text", "graphic": "graphic", "arrow": "arrow", "curve": "curve", "bracketedgroup": "bracket",
                 "table": "table", "embeddedobject": "embedded object", "spectrum": "spectrum", "tlcplate": "TLC plate",
                 "step": "reaction step", "scheme": "reaction scheme", "altgroup": "R-group definition", "geometry": "geometry"}


def _cdxml_report(text: str) -> list[dict]:
    try:
        root = ET.fromstring(text)
    except ET.ParseError:
        return [warning("cdxml_dropped", "Only structures were read; text, graphics and styles are dropped.")]
    parent = {c: p for p in root.iter() for c in p}
    counts: dict[str, int] = {}
    for el in root.iter():
        tag = _local(el.tag)
        if tag not in CDXML_DROPPED:
            continue
        if tag == "t" and parent.get(el) is not None and _local(parent[el].tag) == "n":
            continue
        counts[CDXML_DROPPED[tag]] = counts.get(CDXML_DROPPED[tag], 0) + 1
    if not counts:
        return [warning("cdxml_dropped", "Fonts, colours and label styles are not read.")]
    lost = ", ".join(f"{n} {k}{'s' if n > 1 else ''}" for k, n in sorted(counts.items()))
    return [warning("cdxml_dropped", f"Only structures were read. Dropped: {lost}; fonts, colours and label styles are not read.")]


def split_components(frag: dict) -> list[dict]:
    atoms, bonds = frag.get("atoms") or {}, frag.get("bonds") or {}
    adj: dict[str, list[str]] = {a: [] for a in atoms}
    for b in bonds.values():
        adj[b["a"]].append(b["b"])
        adj[b["b"]].append(b["a"])
    seen: set[str] = set()
    groups: list[set[str]] = []
    for start in atoms:
        if start in seen:
            continue
        group, stack = set(), [start]
        seen.add(start)
        while stack:
            cur = stack.pop()
            group.add(cur)
            for n in adj[cur]:
                if n not in seen:
                    seen.add(n)
                    stack.append(n)
        groups.append(group)
    if len(groups) <= 1:
        return [frag]
    out = []
    for n, group in enumerate(groups):
        part = {"id": frag["id"] if n == 0 else convert.new_id("f"), "kind": "fragment",
                "atoms": {k: v for k, v in atoms.items() if k in group},
                "bonds": {k: v for k, v in bonds.items() if v["a"] in group}}
        out.append(part)
    return out


def _indigo():
    from indigo import Indigo
    ind = Indigo()
    ind.setOption("ignore-stereochemistry-errors", True)
    ind.setOption("ignore-noncritical-query-features", True)
    ind.setOption("molfile-saving-mode", "3000")
    return ind


def _read_indigo(source: str | bytes, is_path: bool, fmt: str, res: ParseResult, row: _Row) -> None:
    try:
        ind = _indigo()
    except Exception as exc:
        res.warnings.append(warning("indigo_missing", f"Indigo is not available: {exc}"))
        return
    text = ""
    if fmt == "cdxml":
        text = Path(source).read_text(encoding="utf-8", errors="replace") if is_path else str(source)
    reaction_like = fmt == "cdxml" and re.search(r"<step\b|ReactionStep", text) is not None
    if reaction_like:
        try:
            r = ind.loadReactionFromFile(source) if is_path else ind.loadReaction(source)
            _read_rxn(r.rxnfile(), res, row)
            res.warnings.extend(_cdxml_report(text))
            return
        except Exception:
            pass
    try:
        m = ind.loadMoleculeFromFile(source) if is_path else ind.loadMolecule(source)
        block = m.molfile()
    except Exception as exc:
        res.warnings.append(warning("parse_failed", f"{fmt.upper()}: {exc}"))
        return
    mol = _molblock_mol(block, fmt.upper(), res.warnings)
    if mol is None:
        return
    whole = row.place(mol)
    res.fragments.extend(split_components(whole))
    res.warnings.extend(_cdxml_report(text) if fmt == "cdxml" else
                        [warning("cdx_dropped", "Only structures were read from the CDX file; text, graphics and styles are dropped.")])


def read_text(text: str, fmt: str | None = None, bond_length: float = DEFAULT_BOND_LENGTH,
              origin: tuple[float, float] = (72.0, 72.0), max_records: int = MAX_RECORDS) -> ParseResult:
    text = text.replace("\r\n", "\n").replace("\r", "\n").lstrip("﻿")
    kind = (fmt or detect(text)).lower()
    if kind == "mol":
        kind = "molfile"
    res = ParseResult(kind)
    row = _Row(bond_length, origin)
    if kind in ("smiles", "cxsmiles"):
        _read_smiles(text, res, row)
    elif kind == "rsmiles":
        _read_rsmiles(text, res, row)
    elif kind == "molfile":
        _read_molfile(text, res, row)
    elif kind == "sdf":
        _read_sdf(text, res, row, max_records)
    elif kind == "rxn":
        _read_rxn(text, res, row)
    elif kind == "cml":
        _read_cml(text, res, row)
    elif kind == "cdxml":
        _read_indigo(text, False, "cdxml", res, row)
    elif kind == "inchi":
        _read_inchi(text, res, row)
    else:
        raise ValueError(f"unknown format {fmt}")
    return res


def parse_text(text: str, fmt: str | None = None, bond_length: float = DEFAULT_BOND_LENGTH) -> list[dict]:
    return read_text(text, fmt, bond_length).fragments


def read_file(path: str | Path, bond_length: float = DEFAULT_BOND_LENGTH, origin: tuple[float, float] = (72.0, 72.0),
              max_records: int = MAX_RECORDS) -> ParseResult:
    p = Path(path)
    kind = EXTENSIONS.get(p.suffix.lower())
    if kind == "cdx":
        res = ParseResult("cdx")
        _read_indigo(str(p), True, "cdx", res, _Row(bond_length, origin))
        return res
    if kind == "cdxml":
        res = ParseResult("cdxml")
        _read_indigo(str(p), True, "cdxml", res, _Row(bond_length, origin))
        return res
    if kind == "sdf":
        res = ParseResult("sdf")
        supplier = Chem.SDMolSupplier(str(p), sanitize=True, removeHs=False, strictParsing=False)
        _sdf_records(supplier, res, _Row(bond_length, origin), max_records)
        return res
    raw = p.read_bytes()
    text = raw.decode("utf-16") if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else _decode(raw)
    return read_text(text, kind, bond_length, origin, max_records)


def _decode(raw: bytes) -> str:
    try:
        return raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        return raw.decode("cp1252", errors="replace")


def parse_file(path: str | Path) -> list[dict]:
    return read_file(path).fragments


def _writable(fragment: dict, expansions: dict | None) -> tuple[Chem.Mol, list[dict]]:
    conv = perceive.prepare(fragment, expansions)
    mol = Chem.RWMol(conv.mol)
    dirs = {"wedge": Chem.BondDir.BEGINWEDGE, "hollow": Chem.BondDir.BEGINWEDGE, "hash": Chem.BondDir.BEGINDASH, "wavy": Chem.BondDir.UNKNOWN}
    bonds = fragment.get("bonds") or {}
    for b in mol.GetBonds():
        bid = conv.bond_id(b.GetIdx())
        stereo = (bonds.get(bid) or {}).get("stereo", "none") if bid else "none"
        if stereo in dirs and b.GetBondType() == Chem.BondType.SINGLE:
            b.SetBondDir(dirs[stereo])
        elif b.GetBondType() == Chem.BondType.SINGLE:
            b.SetBondDir(Chem.BondDir.NONE)
    for a in mol.GetAtoms():
        for prop in ids.PRIVATE_PROPS:
            if a.HasProp(prop):
                a.ClearProp(prop)
    if fragment.get("name"):
        mol.SetProp("_Name", str(fragment["name"]))
    notes = list(conv.warnings)
    if conv.expanded:
        notes.append(warning("abbreviations_expanded", "Abbreviations are written as their full structures."))
    return mol, notes


def to_molfile(fragment: dict, v3000: bool = False, expansions: dict | None = None) -> str:
    return export_molfile(fragment, v3000, expansions)[0]


def export_molfile(fragment: dict, v3000: bool = False, expansions: dict | None = None) -> tuple[str, list[dict]]:
    mol, notes = _writable(fragment, expansions)
    if not v3000 and (mol.GetNumAtoms() > 999 or mol.GetNumBonds() > 999):
        v3000 = True
        notes.append(warning("v3000", "More than 999 atoms or bonds: written as V3000."))
    if any(b.GetBondType() in (Chem.BondType.DATIVE, Chem.BondType.HYDROGEN) for b in mol.GetBonds()) and not v3000:
        notes.append(warning("v2000_lossy", "Dative and hydrogen bonds need V3000; V2000 writes them as plain bonds."))
    try:
        block = Chem.MolToMolBlock(mol, includeStereo=True, kekulize=True, forceV3000=v3000)
    except Exception:
        block = Chem.MolToMolBlock(mol, includeStereo=True, kekulize=False, forceV3000=v3000)
        notes.append(warning("cannot_kekulise", "Aromatic bonds were written as type 4 because the system cannot be kekulised."))
    return block, notes


def to_smiles(fragment: dict, expansions: dict | None = None) -> str:
    return ids.smiles(ids.identifier_mol(perceive.prepare(fragment, expansions).mol))


def export(fragment: dict, to: str, expansions: dict | None = None) -> tuple[str, list[dict]]:
    if to in ("molfile", "molfile3000"):
        return export_molfile(fragment, to == "molfile3000", expansions)
    conv = perceive.prepare(fragment, expansions)
    out = ids.identifiers(conv)
    if to not in ("smiles", "cxsmiles", "inchi", "inchikey"):
        raise ValueError(f"unknown target {to}")
    return out[to], conv.warnings + out["warnings"]
