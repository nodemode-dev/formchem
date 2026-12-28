import re
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from pathlib import Path

from rdkit import Chem
from rdkit.Chem import rdChemReactions
from rdkit.Geometry import Point3D

from app.core.native import available
from app.services.chem import DEFAULT_BOND_LENGTH, convert, ids, labels, perceive, report, spins, warning

FORMATS = ("smiles", "cxsmiles", "rsmiles", "smarts", "molfile", "sdf", "rxn", "rdf", "cml", "cdxml", "cdx", "inchi", "fasta")
EXTENSIONS = {
    ".smi": "smiles", ".smiles": "smiles", ".cxsmi": "cxsmiles", ".cxsmiles": "cxsmiles", ".txt": None,
    ".mol": "molfile", ".mdl": "molfile", ".sdf": "sdf", ".sd": "sdf", ".rxn": "rxn", ".rdf": "rdf", ".rd": "rdf",
    ".cml": "cml", ".cdxml": "cdxml", ".cdx": "cdx", ".inchi": "inchi", ".sma": "smarts", ".smarts": "smarts",
    ".fasta": "fasta", ".fa": "fasta", ".faa": "fasta", ".fna": "fasta", ".fas": "fasta",
}
MAX_RECORDS = 1000
FASTA_SEQUENCE = re.compile(r"^[A-Za-z*\-\s]+$")
FASTA_MAX_RESIDUES = 300
FASTA_MAX_RECORDS = 20
AMINO_ACIDS = frozenset("ACDEFGHIKLMNPQRSTVWY")
ROLE_TAGS = {"reactant": "reactants", "product": "products", "spectator": "agents", "substance": "agents", "agent": "agents"}


@dataclass
class ParseResult:
    format: str
    fragments: list[dict] = field(default_factory=list)
    warnings: list[dict] = field(default_factory=list)
    reaction: dict | None = None
    reactions: list[dict] = field(default_factory=list)
    objects: list[dict] = field(default_factory=list)

    @property
    def report(self) -> list[dict]:
        return report.collect(self.warnings)

    def add_reaction(self, roles: dict) -> None:
        self.reactions.append(roles)
        if self.reaction is None:
            self.reaction = roles

    def as_dict(self) -> dict:
        out = {"format": self.format, "fragments": self.fragments, "warnings": self.warnings, "report": self.report}
        if self.reaction:
            out["reaction"] = self.reaction
        if len(self.reactions) > 1:
            out["reactions"] = self.reactions
        if self.objects:
            out["objects"] = self.objects
        return out


class _Row:
    def __init__(self, bond_length: float, origin: tuple[float, float]):
        self.bond_length = bond_length
        self.x, self.y = origin
        self.x0 = origin[0]
        self.used: set[str] = set()

    def place(self, mol: Chem.Mol, name: str | None = None) -> dict:
        frag = convert.from_mol(mol, self.bond_length, (self.x, self.y), name=name, used=self.used)
        return self.advance(frag)

    def advance(self, frag: dict) -> dict:
        xs = [a["x"] for a in frag["atoms"].values()] or [self.x]
        self.x = max(xs) + 2 * self.bond_length
        return frag

    def take(self, frags: list[dict]) -> list[dict]:
        dx = self.x - min((a["x"] for f in frags for a in f["atoms"].values()), default=self.x)
        dy = self.y - min((a["y"] for f in frags[:1] for a in f["atoms"].values()), default=self.y)
        for f in frags:
            for a in f["atoms"].values():
                a["x"], a["y"] = round(a["x"] + dx, 3), round(a["y"] + dy, 3)
            self.used.update([f["id"], *f["atoms"], *f["bonds"]])
        if frags:
            self.advance(frags[0])
        return frags

    def newline(self, frags: list[dict]) -> None:
        bottom = max((a["y"] for f in frags for a in f["atoms"].values()), default=self.y)
        self.x = self.x0
        self.y = round(bottom + 4 * self.bond_length, 3)

    def gap(self, width: float) -> tuple[float, float]:
        start = self.x
        self.x += width
        return start, self.x


def detect(text: str) -> str:
    head = text.lstrip()[:4096]
    if head.startswith("$RDFILE") or head.startswith("$RFMT") or head.startswith("$MFMT") or head.startswith("$DATM"):
        return "rdf"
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
    if head.startswith(">") and _looks_fasta(head):
        return "fasta"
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


def counted(code: str, text: str, n: int, atoms: list[str] | tuple = ()) -> dict:
    out = warning(code, text, atoms)
    out["count"] = max(1, n)
    return out


def _fixed(mol: Chem.Mol, raw: Chem.Mol | None, where: str, warnings: list[dict]) -> Chem.Mol:
    if raw is None or raw.GetNumAtoms() != mol.GetNumAtoms():
        return mol
    changed = sum(1 for a in mol.GetAtoms() if a.GetFormalCharge() != raw.GetAtomWithIdx(a.GetIdx()).GetFormalCharge())
    if changed:
        warnings.append(counted("valence_fixed", f"{where}: {changed} atom{'s' if changed > 1 else ''} had charges rearranged to fit valence rules (for example a nitro group).", changed))
    return mol


def _unknown_note(n: int, where: str, warnings: list[dict]) -> None:
    if n:
        warnings.append(counted("stereo_unknown", f"{where}: {n} stereo element{'s are' if n > 1 else ' is'} marked unknown (wavy or crossed bonds).", n))


def _note_crossed(frag: dict, where: str, warnings: list[dict]) -> None:
    _unknown_note(sum(1 for b in frag["bonds"].values() if b.get("stereo") == "either"), where, warnings)


def mol_notes(mol: Chem.Mol, where: str, warnings: list[dict], coords_expected: bool = True) -> None:
    if mol.GetNumAtoms() > 1:
        if not mol.GetNumConformers():
            if coords_expected:
                warnings.append(counted("coordinates_generated", f"{where}: no coordinates; a 2D layout was generated.", 1))
        else:
            conf = mol.GetConformer()
            if conf.Is3D() and any(abs(conf.GetAtomPosition(i).z) > 1e-4 for i in range(mol.GetNumAtoms())):
                warnings.append(counted("coordinates_flattened", f"{where}: 3D coordinates were flattened to a 2D layout.", 1))
            elif all(abs(conf.GetAtomPosition(i).x) + abs(conf.GetAtomPosition(i).y) < 1e-4 for i in range(mol.GetNumAtoms())):
                warnings.append(counted("coordinates_generated", f"{where}: all coordinates were zero; a 2D layout was generated.", 1))
    unknown = sum(1 for b in mol.GetBonds() if b.GetBondDir() == Chem.BondDir.UNKNOWN or b.GetStereo() == Chem.BondStereo.STEREOANY)
    unknown += sum(1 for a in mol.GetAtoms() if a.HasProp("_UnknownStereo") and a.GetIntProp("_UnknownStereo"))
    _unknown_note(unknown, where, warnings)
    try:
        groups = Chem.GetMolSubstanceGroups(mol)
    except Exception:
        groups = []
    kinds: dict[str, int] = {}
    named = labels.grouped(mol)
    for g in groups:
        kind = g.GetProp("TYPE") if g.HasProp("TYPE") else "?"
        if kind == "SUP" and len(g.GetAtoms()) == 1 and g.GetAtoms()[0] in named:
            continue
        kinds[kind] = kinds.get(kind, 0) + 1
    if kinds:
        names = {"SUP": "abbreviation", "DAT": "data", "SRU": "polymer repeat", "MUL": "multiple group", "GEN": "bracket", "COP": "copolymer", "MON": "monomer", "MIX": "mixture", "FOR": "formulation", "COM": "component"}
        listed = ", ".join(f"{n} {names.get(k, k)}" for k, n in sorted(kinds.items()))
        warnings.append(counted("sgroups_dropped", f"{where}: Sgroups not kept ({listed}); their atoms are kept as drawn.", sum(kinds.values())))


def _smiles_mol(text: str, where: str, warnings: list[dict]) -> Chem.Mol | None:
    mol = Chem.MolFromSmiles(text, _smiles_params(True))
    raw = Chem.MolFromSmiles(text, _smiles_params(False))
    if mol is not None:
        return _fixed(mol, raw, where, warnings)
    if raw is None:
        warnings.append(warning("parse_failed", f"{where}: not a valid SMILES."))
        return None
    return _soft(raw, where, warnings)


def is_query_mol(mol: Chem.Mol) -> bool:
    return any(a.HasQuery() for a in mol.GetAtoms()) or any(b.HasQuery() for b in mol.GetBonds())


def _molblock_mol(block: str, where: str, warnings: list[dict]) -> Chem.Mol | None:
    mol = Chem.MolFromMolBlock(block, sanitize=True, removeHs=False, strictParsing=False)
    raw = Chem.MolFromMolBlock(block, sanitize=False, removeHs=False, strictParsing=False)
    for m in (mol, raw):
        if m is not None:
            spins.read(m, block)
    if mol is not None:
        fixed = _fixed(mol, raw, where, warnings)
        return _contract_superatoms(fixed, where, warnings)
    if raw is None:
        warnings.append(warning("parse_failed", f"{where}: not a readable molfile."))
        return None
    return _soft(raw, where, warnings)


def _name(mol: Chem.Mol) -> str | None:
    return mol.GetProp("_Name").strip() or None if mol.HasProp("_Name") else None


def _data(mol: Chem.Mol) -> dict:
    try:
        props = mol.GetPropsAsDict(includePrivate=False, includeComputed=False)
    except Exception:
        return {}
    return {k: v if isinstance(v, (int, float, str, bool)) else str(v) for k, v in props.items()}


def _is_reaction_line(line: str) -> bool:
    first = line.split()[0] if line.split() else ""
    return first.count(">") == 2


def _read_smiles(text: str, res: ParseResult, row: _Row) -> None:
    generated = 0
    for n, line in enumerate(l.strip() for l in text.splitlines() if l.strip()):
        if _is_reaction_line(line):
            _read_rsmiles(line, res, row)
            continue
        mol = _smiles_mol(line, f"line {n + 1}", res.warnings)
        if mol is None:
            continue
        if mol.GetNumAtoms() > 1 and not mol.GetNumConformers():
            generated += 1
        res.fragments.append(row.place(mol, _name(mol)))
        _note_crossed(res.fragments[-1], f"line {n + 1}", res.warnings)
    if generated:
        res.warnings.append(counted("coordinates_generated", f"{generated} structure{'s' if generated > 1 else ''} got a generated 2D layout (SMILES has no coordinates).", generated))


def _query_frags(block: str, where: str, res: ParseResult, row: _Row) -> list[dict] | None:
    from app.services.chem import v3000
    raw = Chem.MolFromMolBlock(block, sanitize=False, removeHs=False, strictParsing=False)
    rgroups = "BEGIN RGROUP" in block
    if raw is None and not rgroups:
        return None
    if not rgroups and not is_query_mol(raw):
        return None
    if raw is not None:
        spins.read(raw, block)
    text = block if "V3000" in block[:2000] else spins.write(raw, Chem.MolToV3KMolBlock(raw))
    try:
        frags, notes = v3000.read(text, row.bond_length, (row.x, row.y))
    except ValueError as exc:
        res.warnings.append(warning("parse_failed", f"{where}: {exc}"))
        return []
    res.warnings.extend(notes)
    if raw is not None and frags:
        for a, rec in zip(raw.GetAtoms(), frags[0]["atoms"].values()):
            if a.HasProp("molFileAlias") and a.GetProp("molFileAlias") and not rec.get("query"):
                convert.take_alias(rec, a.GetProp("molFileAlias"))
    name = _name(raw) if raw is not None else None
    if name and frags:
        frags[0]["name"] = name
    return row.take(frags)


def _read_molfile(text: str, res: ParseResult, row: _Row) -> None:
    found = _query_frags(text, "molfile", res, row)
    if found is not None:
        res.fragments.extend(found)
        return
    mol = _molblock_mol(text, "molfile", res.warnings)
    if mol is not None:
        mol_notes(mol, "molfile", res.warnings)
        res.fragments.append(row.place(mol, _name(mol)))


def sd_records(text: str):
    start = 0
    lines = text.split("\n")
    for i, line in enumerate(lines):
        if line.rstrip() == "$$$$":
            block = "\n".join(lines[start:i])
            start = i + 1
            if block.strip():
                yield block
    rest = "\n".join(lines[start:])
    if rest.strip():
        yield rest


SD_HEADER = re.compile(r">[^<]*<([^>]*)>|>\s+(DT\d+.*?)\s*$")
SD_BARE_HEADER = re.compile(r">\s*<([^<>]+)>\s*(?:\([^()]*\)\s*)*$")


def sd_fields(block: str) -> tuple[str, dict]:
    end = block.find("M  END")
    if end < 0:
        return block, {}
    cut = block.find("\n", end)
    ctab, tail = (block, "") if cut < 0 else (block[:cut + 1], block[cut + 1:])
    data: dict = {}
    name = None
    value: list[str] = []
    closed = True
    for line in tail.split("\n"):
        header = SD_HEADER.match(line) if closed else SD_BARE_HEADER.match(line)
        closed = not header and (closed or not line.rstrip("\r"))
        if header:
            if name is not None:
                data[name] = "\n".join(value).strip("\n")
            name = next(g for g in header.groups() if g is not None)
            value = []
        elif name is not None:
            if line.strip() == "" and value and value[-1].strip() == "":
                continue
            value.append(line)
    if name is not None:
        data[name] = "\n".join(value).strip("\n")
    return ctab, data


def _record_mol(block: str, where: str, res: ParseResult) -> Chem.Mol | None:
    found: list[dict] = []
    mol = _molblock_mol(block, where, found)
    if mol is None:
        res.warnings.append(counted("record_failed", f"{where} could not be read and was skipped.", 1))
        return None
    res.warnings.extend(found)
    return mol


def _sdf_records(text: str, res: ParseResult, row: _Row, max_records: int) -> None:
    total = 0
    for i, block in enumerate(sd_records(text)):
        total += 1
        if i >= max_records:
            continue
        where = f"record {i + 1}"
        ctab, data = sd_fields(block)
        found = _query_frags(ctab, where, res, row)
        if found is not None:
            if found and data:
                found[0]["data"] = data
            res.fragments.extend(found)
            continue
        mol = _record_mol(ctab, where, res)
        if mol is None:
            continue
        mol_notes(mol, where, res.warnings)
        frag = row.place(mol, _name(mol))
        if data:
            frag["data"] = data
        res.fragments.append(frag)
    if total > max_records:
        res.warnings.append(counted("truncated", f"Read the first {max_records} of {total} records.", total - max_records))


def _read_sdf(text: str, res: ParseResult, row: _Row, max_records: int) -> None:
    _sdf_records(text, res, row, max_records)


def _reaction(rxn: rdChemReactions.ChemicalReaction, res: ParseResult, row: _Row) -> None:
    roles = {"reactants": [], "products": [], "agents": []}
    centres: list[float] = []
    if res.reactions:
        row.newline(res.fragments)

    def add(role: str, template: Chem.Mol, n: int) -> None:
        mol = _soft(Chem.Mol(template), f"{role} {n + 1}", res.warnings)
        if mol is None or not mol.GetNumAtoms():
            return
        frag = row.place(mol, _name(mol))
        res.fragments.append(frag)
        _note_crossed(frag, f"{role} {n + 1}", res.warnings)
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
    res.add_reaction({"reactants": roles["reactants"], "products": roles["products"], "agents": roles["agents"],
                      "arrow": {"x1": round(tail - row.bond_length, 3), "y1": round(y, 3), "x2": round(arrow_left - row.bond_length, 3), "y2": round(y, 3)}})
    if not any(w.get("code") == "reaction_arrow" for w in res.warnings):
        res.warnings.append(warning("reaction_arrow", "The reaction arrow and plus signs are left for the window to draw."))


def _read_rxn(text: str, res: ParseResult, row: _Row) -> None:
    try:
        rxn = rdChemReactions.ReactionFromRxnBlock(text, sanitize=False, removeHs=False, strictParsing=False)
    except Exception as exc:
        res.warnings.append(warning("parse_failed", f"RXN: {exc}"))
        return
    spins.read_reaction(rxn, text)
    _reaction(rxn, res, row)
    lines = text.lstrip("\n").split("\n")
    comment = lines[3].strip() if len(lines) > 3 and lines[0].startswith("$RXN") else ""
    if comment and res.reactions:
        res.reactions[-1]["conditions"] = comment
    name = lines[1].strip() if len(lines) > 1 and lines[0].startswith("$RXN") else ""
    if name and res.reactions:
        res.reactions[-1]["name"] = name


def _read_rsmiles(text: str, res: ParseResult, row: _Row) -> None:
    for line in (l.strip() for l in text.splitlines() if l.strip()):
        try:
            rxn = rdChemReactions.ReactionFromSmarts(line.split()[0], useSmiles=True)
        except Exception as exc:
            res.warnings.append(warning("parse_failed", f"reaction SMILES: {exc}"))
            continue
        _reaction(rxn, res, row)
        res.warnings.append(counted("coordinates_generated", "Reaction SMILES has no coordinates; a 2D layout was generated.", 1))


IMINOL = Chem.MolFromSmarts("[OX2H1]-[CX3;!R]=[NX2;!R]") if available("rdkit") else None


def amide_form(mol: Chem.Mol) -> Chem.Mol:
    matches = mol.GetSubstructMatches(IMINOL)
    if not matches:
        return mol
    rw = Chem.RWMol(mol)
    seen: set[int] = set()
    for o, c, n in matches:
        if {o, c, n} & seen:
            continue
        seen.update((o, c, n))
        rw.GetBondBetweenAtoms(o, c).SetBondType(Chem.BondType.DOUBLE)
        cn = rw.GetBondBetweenAtoms(c, n)
        cn.SetBondType(Chem.BondType.SINGLE)
        cn.SetStereo(Chem.BondStereo.STEREONONE)
        for i in (o, n):
            atom = rw.GetAtomWithIdx(i)
            atom.SetNumExplicitHs(0)
            atom.SetNoImplicit(False)
    for b in rw.GetBonds():
        if b.GetBondDir() in (Chem.BondDir.ENDUPRIGHT, Chem.BondDir.ENDDOWNRIGHT) and (b.GetBeginAtomIdx() in seen or b.GetEndAtomIdx() in seen):
            b.SetBondDir(Chem.BondDir.NONE)
    out = rw.GetMol()
    try:
        Chem.SanitizeMol(out)
        Chem.AssignStereochemistry(out, cleanIt=True, force=True)
    except Exception:
        return mol
    return out


def _read_inchi(text: str, res: ParseResult, row: _Row) -> None:
    n_read = 0
    for n, line in enumerate(l.strip() for l in text.splitlines() if l.strip()):
        token = line.split()[0]
        if not token.startswith("InChI="):
            continue
        mol = Chem.MolFromInchi(token, sanitize=True, removeHs=True)
        if mol is None:
            res.warnings.append(warning("parse_failed", f"line {n + 1}: not a readable InChI."))
            continue
        mol = amide_form(mol)
        name = line[len(token):].strip() or None
        res.fragments.append(row.place(mol, name))
        _note_crossed(res.fragments[-1], f"line {n + 1}", res.warnings)
        n_read += 1
    if n_read:
        res.warnings.append(counted("inchi_normalised", "InChI may normalise tautomers and charges; the structure can differ from the original drawing.", n_read))
        res.warnings.append(counted("coordinates_generated", f"{n_read} structure{'s' if n_read > 1 else ''} got a generated 2D layout (InChI has no coordinates).", n_read))


def _read_smarts(text: str, res: ParseResult, row: _Row) -> None:
    from app.services.chem import query
    for n, line in enumerate(l.strip() for l in text.splitlines() if l.strip()):
        token, _, name = line.partition(" ")
        if line.startswith("#"):
            continue
        try:
            frag, notes = query.from_smarts(token, row.bond_length, (row.x, row.y))
        except ValueError:
            res.warnings.append(counted("record_failed", f"line {n + 1}: not valid SMARTS.", 1))
            continue
        if name.strip():
            frag["name"] = name.strip()
        res.warnings.extend(notes)
        res.fragments.extend(row.take([frag]))


def _looks_fasta(head: str) -> bool:
    lines = [l for l in head.splitlines() if l.strip()]
    body = [l for l in lines[1:6] if not l.startswith(">") and not l.startswith(";")]
    return bool(body) and all(FASTA_SEQUENCE.match(l) for l in body)


def fasta_records(text: str) -> list[tuple[str, str]]:
    out: list[tuple[str, str]] = []
    name, parts = None, []
    for line in text.splitlines():
        s = line.strip()
        if not s or s.startswith(";"):
            continue
        if s.startswith(">"):
            if name is not None or parts:
                out.append((name or "", "".join(parts)))
            name, parts = s[1:].strip(), []
        else:
            parts.append("".join(ch for ch in s if ch.isalpha()).upper())
    if name is not None or parts:
        out.append((name or "", "".join(parts)))
    return out


def fasta_helm(seq: str) -> tuple[str, str]:
    letters = set(seq)
    if letters <= set("ACGTUN") and "N" not in letters and not ("T" in letters and "U" in letters):
        if "U" in letters:
            return "RNA", "RNA1{" + ".".join(f"R({b})P" for b in seq[:-1]) + (f"{'.' if len(seq) > 1 else ''}R({seq[-1]})") + "}$$$$V2.0"
        return "DNA", "RNA1{" + ".".join(f"[dR]({b})P" for b in seq[:-1]) + (f"{'.' if len(seq) > 1 else ''}[dR]({seq[-1]})") + "}$$$$V2.0"
    unknown = sorted(letters - AMINO_ACIDS)
    if unknown:
        raise ValueError(f"{', '.join(unknown)} {'is not a' if len(unknown) == 1 else 'are not'} standard one-letter amino acid code{'' if len(unknown) == 1 else 's'}")
    return "protein", "PEPTIDE1{" + ".".join(seq) + "}$$$$V2.0"


def _read_fasta(text: str, res: ParseResult, row: _Row, max_records: int) -> None:
    from app.services import helm
    records = fasta_records(text)
    limit = min(max_records, FASTA_MAX_RECORDS)
    if len(records) > limit:
        res.warnings.append(counted("records_skipped", f"Only the first {limit} FASTA records were read.", len(records) - limit))
    for n, (name, seq) in enumerate(records[:limit]):
        where = f"record {n + 1}" + (f" ({name[:40]})" if name else "")
        if not seq:
            res.warnings.append(counted("record_failed", f"{where}: no sequence.", 1))
            continue
        if len(seq) > FASTA_MAX_RESIDUES:
            res.warnings.append(counted("record_failed", f"{where}: {len(seq)} residues; FASTA is drawn as atoms only up to {FASTA_MAX_RESIDUES} residues.", 1))
            continue
        try:
            kind, text_helm = fasta_helm(seq)
        except ValueError as exc:
            res.warnings.append(counted("record_failed", f"{where}: {exc}.", 1))
            continue
        found = helm.read(text_helm, row.bond_length, (row.x, row.y), True)
        if not found["ok"]:
            res.warnings.append(counted("record_failed", f"{where}: {(found['error'] or {}).get('text', 'could not be built')}", 1))
            continue
        frag = found["fragment"]
        frag["name"] = (name or f"{kind} {n + 1}")[:200]
        res.warnings.append(warning("fasta_as_atoms", f"{where}: the {kind} sequence of {len(seq)} residues was drawn as atoms through HELM ({text_helm[:60]}{'...' if len(text_helm) > 60 else ''}); "
                                    f"{found['method']['monomers']}."))
        res.fragments.extend(row.take([frag]))


def _read_rdf(text: str, res: ParseResult, row: _Row, max_records: int) -> None:
    from app.services.chem import rdfio
    for i, rec in enumerate(rdfio.parse(text)):
        if i >= max_records:
            res.warnings.append(warning("truncated", f"Read the first {max_records} records."))
            break
        where = f"record {i + 1}"
        if rec.kind == "rxn":
            before = len(res.reactions)
            _read_rxn(rec.block, res, row)
            if len(res.reactions) > before:
                if rec.conditions:
                    res.reactions[-1]["conditions"] = rec.conditions
                if rec.data:
                    res.reactions[-1]["data"] = rec.data
            else:
                res.warnings.append(counted("record_failed", f"{where}: the reaction could not be read.", 1))
            continue
        if res.reactions and res.fragments and row.x > row.x0:
            row.newline(res.fragments)
        found = _query_frags(rec.block, where, res, row)
        if found is None:
            mol = _record_mol(rec.block, where, res)
            if mol is None:
                continue
            mol_notes(mol, where, res.warnings)
            found = [row.place(mol, _name(mol))]
        if found and rec.data:
            found[0]["data"] = rec.data
        res.fragments.extend(found)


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
                    elif _local(child.tag) == "label" and (child.get("value") or child.text):
                        rec["label"] = (child.get("value") or child.text or "").strip()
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
              "3": Chem.BondType.TRIPLE, "T": Chem.BondType.TRIPLE, "4": Chem.BondType.QUADRUPLE, "A":Chem.BondType.AROMATIC, "1.5": Chem.BondType.AROMATIC}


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
        elif a.get("spinMultiplicity"):
            spins.mark(atom)
        if a.get("label"):
            found = re.fullmatch(r"R(\d+)", a["label"])
            if z == 0:
                atom.SetProp("atomLabel", f"_R{found.group(1)}" if found else a["label"])
            else:
                atom.SetProp("molFileAlias", a["label"])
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
    by_id: dict[str, str] = {}
    reaction_of: dict[int, dict] = {}
    order: list[dict] = []
    for el in root.iter():
        if _local(el.tag) == "reaction":
            rec = {"reactants": [], "products": [], "agents": []}
            texts = [(c.get("value") or c.text or "").strip() for cl in el if _local(cl.tag) == "conditionList" for c in cl.iter()
                     if _local(c.tag) in ("scalar", "label", "string", "condition") and (c.get("value") or (c.text or "").strip())]
            if texts:
                rec["conditions"] = "; ".join(t for t in texts if t)
            if el.get("title") or el.get("name"):
                rec["name"] = el.get("title") or el.get("name")
            reaction_of[id(el)] = rec
            order.append(rec)
    for el in root.iter():
        if _local(el.tag) != "molecule":
            continue
        up, role, nested, owner = parent.get(el), None, False, None
        while up is not None:
            name = _local(up.tag)
            if name == "molecule":
                nested = True
                break
            role = role or ROLE_TAGS.get(name)
            if name == "reaction" and owner is None:
                owner = reaction_of.get(id(up))
            up = parent.get(up)
        if nested:
            continue
        ref = el.get("ref")
        if ref and not any(_local(c.tag) == "atomArray" for c in el):
            fid = by_id.get(ref)
            if fid and owner is not None and role:
                owner[role].append(fid)
            elif not fid:
                res.warnings.append(warning("cml_bond_skipped", f"CML molecule reference {ref} names no molecule."))
            continue
        mol = _cml_mol(el, res.warnings)
        if mol is None:
            continue
        mol_notes(mol, f"CML molecule {el.get('id') or len(res.fragments) + 1}", res.warnings)
        frag = row.place(mol, _name(mol))
        data = _cml_properties(el)
        if data:
            frag["data"] = data
        res.fragments.append(frag)
        if el.get("id"):
            by_id[el.get("id")] = frag["id"]
        if role and owner is not None:
            owner[role].append(frag["id"])
    for rec in order:
        if rec["reactants"] or rec["products"]:
            res.add_reaction(rec)
    if res.reactions:
        res.warnings.append(warning("reaction_arrow", "The reaction arrow and plus signs are left for the window to draw."))
    dropped = sorted({_local(e.tag) for e in root.iter()} & {"spectrum", "peakList", "crystal"})
    if dropped:
        res.warnings.append(counted("unsupported_object", f"Not read: {', '.join(dropped)}.", len(dropped)))


def _cml_properties(el: ET.Element) -> dict:
    out: dict = {}
    for plist in (c for c in el if _local(c.tag) == "propertyList"):
        for prop in (c for c in plist if _local(c.tag) == "property"):
            key = prop.get("title") or prop.get("dictRef")
            values = [(c.text or "").strip() for c in prop if _local(c.tag) in ("scalar", "string", "integer", "float")]
            if key and values:
                out[key] = values[0]
    return out


CDXML_UNREAD = {"curve": "curve", "bracketedgroup": "bracket", "table": "table", "embeddedobject": "embedded object",
                "spectrum": "spectrum", "tlcplate": "TLC plate", "geometry": "geometry", "constraint": "constraint",
                "chemicalproperty": "chemical property", "annotation": "annotation"}


def _cdxml_unread(text: str) -> list[dict]:
    try:
        root = ET.fromstring(text.encode("utf-8") if isinstance(text, str) else text)
    except ET.ParseError:
        return []
    counts: dict[str, int] = {}
    for el in root.iter():
        tag = _local(el.tag).lower()
        name = CDXML_UNREAD.get(tag)
        if tag == "graphic" and el.get("SymbolType") not in ("Plus", "Absolute", "Relative", "Racemic") and not el.get("ArrowType"):
            name = f"{(el.get('GraphicType') or 'graphic').lower()} graphic"
        if name:
            counts[name] = counts.get(name, 0) + 1
    return [counted("unsupported_object", f"{n} {k}{'s' if n > 1 else ''} could not be read and {'were' if n > 1 else 'was'} left out.", n)
            for k, n in sorted(counts.items())]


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


def _read_indigo(source: str | bytes, is_path: bool, fmt: str, res: ParseResult, row: _Row) -> None:
    from app.services.chem import cdxio
    try:
        cdxio.indigo()
    except Exception as exc:
        res.warnings.append(warning("indigo_missing", f"Indigo is not available: {exc}"))
        return
    frags, objects, notes = cdxio.read(source, is_path, fmt, row.bond_length, (row.x, row.y), row.used)
    res.fragments.extend(frags)
    res.objects.extend(objects)
    res.warnings.extend(notes)
    if fmt == "cdxml":
        text = Path(source).read_text(encoding="utf-8", errors="replace") if is_path else str(source)
        res.warnings.extend(_cdxml_unread(text))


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
    elif kind == "rdf":
        _read_rdf(text, res, row, max_records)
    elif kind == "cml":
        _read_cml(text, res, row)
    elif kind == "cdxml":
        _read_indigo(text, False, "cdxml", res, row)
    elif kind == "inchi":
        _read_inchi(text, res, row)
    elif kind == "smarts":
        _read_smarts(text, res, row)
    elif kind == "fasta":
        _read_fasta(text, res, row, max_records)
    else:
        raise ValueError(f"unknown format {fmt}")
    return res


def read_bytes(data: bytes, fmt: str | None = None, bond_length: float = DEFAULT_BOND_LENGTH,
               origin: tuple[float, float] = (72.0, 72.0), max_records: int = MAX_RECORDS) -> ParseResult:
    if fmt == "cdx" or (fmt is None and data[:8] == b"VjCD0100"):
        res = ParseResult("cdx")
        _read_indigo(data, False, "cdx", res, _Row(bond_length, origin))
        return res
    return read_text(_decode(data), fmt, bond_length, origin, max_records)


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
    raw = p.read_bytes()
    return read_text(_decode(raw), kind, bond_length, origin, max_records)


def _utf16_guess(raw: bytes) -> str | None:
    sample = raw[:4096]
    if len(sample) < 4:
        return None
    even, odd = sample[0::2], sample[1::2]
    if odd.count(0) > 0.6 * len(odd) and even.count(0) < 0.1 * len(even):
        return "utf-16-le"
    if even.count(0) > 0.6 * len(even) and odd.count(0) < 0.1 * len(odd):
        return "utf-16-be"
    return None


def _decode(raw: bytes) -> str:
    if raw[:4] in (b"\xff\xfe\x00\x00", b"\x00\x00\xfe\xff"):
        return raw.decode("utf-32")
    if raw[:2] in (b"\xff\xfe", b"\xfe\xff"):
        return raw.decode("utf-16")
    guess = _utf16_guess(raw)
    if guess:
        try:
            return raw.decode(guess)
        except UnicodeDecodeError:
            pass
    try:
        return raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        pass
    try:
        return raw.decode("cp1252")
    except UnicodeDecodeError:
        return raw.decode("latin-1")


def parse_file(path: str | Path) -> list[dict]:
    return read_file(path).fragments


def _carry(mol: Chem.Mol, fragment: dict, conv: convert.Conversion, how: str, held: dict[str, str] | None) -> None:
    asked = set()
    for aid, a in (fragment.get("atoms") or {}).items():
        i = conv.index.get(aid)
        if i is None or not conv.drawn[i]:
            continue
        if mol.GetAtomWithIdx(i).GetAtomicNum() == 0:
            if convert.query_label(a) and not a.get("label") and not a.get("generic"):
                asked.add(i)
        elif how == labels.ALIAS and convert.is_alias(a):
            mol.GetAtomWithIdx(i).SetProp("molFileAlias", a["label"])
    labels.carry(mol, how, asked, held)


def _nearest_orders(mol: Chem.Mol, how: str, bridge: bool) -> None:
    kind = Chem.BondType
    weak = kind.HYDROGEN if bridge else kind.ZERO
    swap = {kind.QUADRUPLE: kind.TRIPLE, kind.IONIC: weak, kind.ZERO: weak, kind.HYDROGEN: weak if how == labels.ALIAS else kind.HYDROGEN}
    changed = [b for b in mol.GetBonds() if swap.get(b.GetBondType(), b.GetBondType()) != b.GetBondType()]
    for b in changed:
        for a in (b.GetBeginAtom(), b.GetEndAtom()):
            a.SetNumExplicitHs(a.GetTotalNumHs())
            a.SetNoImplicit(True)
    for b in changed:
        b.SetBondType(swap[b.GetBondType()])
    if changed:
        mol.UpdatePropertyCache(strict=False)


def _writable(fragment: dict, expansions: dict | None, how: str | None = None, held: dict[str, str] | None = None) -> tuple[Chem.Mol, list[dict]]:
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
    if how:
        _carry(mol, fragment, conv, how, held)
        _nearest_orders(mol, how, held is not None)
    for a in mol.GetAtoms():
        for prop in ids.PRIVATE_PROPS:
            if a.HasProp(prop):
                a.ClearProp(prop)
    if fragment.get("name"):
        mol.SetProp("_Name", str(fragment["name"]))
    notes = list(conv.warnings)
    kept = _superatom_groups(mol, conv)
    if len(kept) < len(conv.expanded):
        notes.append(warning("abbreviations_expanded", "Abbreviations are written as their full structures."))
    elif kept:
        notes.append(warning("abbreviations_kept", f"{len(kept)} abbreviation{'s are' if len(kept) > 1 else ' is'} written as superatom Sgroups ({', '.join(sorted(set(kept)))}) that other programs show contracted."))
    return mol, notes


def _superatom_groups(mol: Chem.RWMol, conv) -> list[str]:
    labels: list[str] = []
    for aid, label in sorted(conv.expanded.items()):
        inside = {i for i, o in enumerate(conv.owner) if o == aid and i < mol.GetNumAtoms()}
        if not inside or not label:
            continue
        crossing = [b for b in mol.GetBonds() if (b.GetBeginAtomIdx() in inside) != (b.GetEndAtomIdx() in inside)]
        try:
            sg = Chem.CreateMolSubstanceGroup(mol, "SUP")
            for i in sorted(inside):
                sg.AddAtomWithIdx(i)
            for b in crossing:
                sg.AddBondWithIdx(b.GetIdx())
                inner, outer = (b.GetBeginAtomIdx(), b.GetEndAtomIdx()) if b.GetBeginAtomIdx() in inside else (b.GetEndAtomIdx(), b.GetBeginAtomIdx())
                sg.AddAttachPoint(inner, outer, "1 ")
            sg.SetProp("LABEL", str(label))
        except Exception:
            continue
        labels.append(str(label))
    return labels


def _contract_superatoms(mol: Chem.Mol, where: str, warnings: list[dict]) -> Chem.Mol:
    from app.services.chem import abbrev
    try:
        groups = [g for g in Chem.GetMolSubstanceGroups(mol) if g.HasProp("TYPE") and g.GetProp("TYPE") == "SUP"]
    except Exception:
        return mol
    if not groups:
        return mol
    rw = Chem.RWMol(mol)
    drop: set[int] = set()
    done: list[str] = []
    for g in groups:
        label = g.GetProp("LABEL") if g.HasProp("LABEL") else ""
        inside = set(g.GetAtoms())
        found = abbrev.entry(label) if label else None
        crossing = [b for b in mol.GetBonds() if (b.GetBeginAtomIdx() in inside) != (b.GetEndAtomIdx() in inside)]
        if not found or len(crossing) != 1 or inside & drop:
            continue
        b = crossing[0]
        inner = b.GetBeginAtomIdx() if b.GetBeginAtomIdx() in inside else b.GetEndAtomIdx()
        if abbrev.canonical(_substituent(mol, inside, inner, b.GetBondType())) != abbrev.canonical(found[0]):
            continue
        a = rw.GetAtomWithIdx(inner)
        a.SetAtomicNum(0)
        a.SetFormalCharge(0)
        a.SetIsotope(0)
        a.SetNumExplicitHs(0)
        a.SetNoImplicit(True)
        a.SetChiralTag(Chem.ChiralType.CHI_UNSPECIFIED)
        a.SetIsAromatic(False)
        rw.GetBondWithIdx(b.GetIdx()).SetIsAromatic(False)
        a.SetProp("molFileAlias", label)
        a.SetProp("dummyLabel", label)
        drop |= inside - {inner}
        done.append(label)
    if not done:
        return mol
    for idx in sorted(drop, reverse=True):
        rw.RemoveAtom(idx)
    out = rw.GetMol()
    try:
        Chem.SanitizeMol(out)
    except Exception:
        return mol
    warnings.append(counted("abbreviations_contracted", f"{where}: {len(done)} superatom Sgroup{'s were' if len(done) > 1 else ' was'} read as abbreviation{'s' if len(done) > 1 else ''} ({', '.join(sorted(set(done)))}).", len(done)))
    return out


def _substituent(mol: Chem.Mol, inside: set[int], inner: int, order) -> str:
    sub = Chem.RWMol()
    index: dict[int, int] = {}
    for i in sorted(inside):
        atom = Chem.Atom(mol.GetAtomWithIdx(i))
        atom.SetChiralTag(Chem.ChiralType.CHI_UNSPECIFIED)
        index[i] = sub.AddAtom(atom)
    for b in mol.GetBonds():
        x, y = b.GetBeginAtomIdx(), b.GetEndAtomIdx()
        if x in inside and y in inside:
            sub.AddBond(index[x], index[y], b.GetBondType())
    star = sub.AddAtom(Chem.Atom(0))
    sub.AddBond(index[inner], star, order)
    try:
        out = sub.GetMol()
        Chem.SanitizeMol(out)
        return Chem.MolToSmiles(out)
    except Exception:
        return ""


def to_molfile(fragment: dict, v3000: bool = False, expansions: dict | None = None) -> str:
    return export_molfile(fragment, v3000, expansions)[0]


def export_molfile(fragment: dict, v3000: bool = False, expansions: dict | None = None) -> tuple[str, list[dict]]:
    mol, notes = _writable(fragment, expansions, labels.TYPE if v3000 else labels.ALIAS)
    if not v3000 and (mol.GetNumAtoms() > 999 or mol.GetNumBonds() > 999):
        v3000 = True
        mol, notes = _writable(fragment, expansions, labels.TYPE)
        notes.append(warning("v3000", "More than 999 atoms or bonds: written as V3000."))
    if any(b.GetBondType() in (Chem.BondType.DATIVE, Chem.BondType.HYDROGEN) for b in mol.GetBonds()) and not v3000:
        notes.append(warning("v2000_lossy", "Dative and hydrogen bonds need V3000; V2000 writes them as plain bonds."))
    try:
        block = Chem.MolToMolBlock(mol, includeStereo=True, kekulize=True, forceV3000=v3000)
    except Exception:
        block = Chem.MolToMolBlock(mol, includeStereo=True, kekulize=False, forceV3000=v3000)
        notes.append(warning("cannot_kekulise", "Aromatic bonds were written as type 4 because the system cannot be kekulised."))
    return spins.write(mol, block), notes


def to_smiles(fragment: dict, expansions: dict | None = None) -> str:
    return ids.smiles(ids.identifier_mol(perceive.prepare(fragment, expansions).mol))


def export(fragment: dict, to: str, expansions: dict | None = None) -> tuple[str, list[dict]]:
    if to in ("molfile", "molfile3000"):
        return export_molfile(fragment, to == "molfile3000", expansions)
    conv = perceive.prepare(fragment, expansions)
    if to in ("smiles", "cxsmiles") and (refused := ids.query_refusal(conv)):
        raise ValueError(refused["text"])
    out = ids.identifiers(conv)
    if to not in ("smiles", "cxsmiles", "inchi", "inchikey"):
        raise ValueError(f"unknown target {to}")
    return out[to], conv.warnings + out["warnings"]
