from dataclasses import dataclass, field

from rdkit import Chem
from rdkit.Chem import rdCIPLabeler

from app.services.chem import ENGINE, ids, perceive

VERSION = "1"
GROUPS_METHOD = f"FormChem functional group table {VERSION} (SMARTS matched with RDKit, each atom counted once)"
RINGS_METHOD = "RDKit smallest set of smallest rings, joined into ring systems where rings share atoms"
FORMULA_METHOD = "Hill formula from the RDKit molecule (FormChem ids.formula)"
STEREO_METHOD = "RDKit CIP labeller (rdCIPLabeler) on the drawn stereo"
CIP_MAX_ITERATIONS = perceive.CIP_MAX_ITERATIONS

GROUPS: list[tuple[str, str, str]] = [
    ("carboxylate", "carboxylate", "[CX3:1](=[OX1:2])[OX1-:3]"),
    ("carboxylic_acid", "carboxylic acid", "[CX3:1](=[OX1:2])[OX2H1:3]"),
    ("anhydride", "acid anhydride", "[CX3:1](=[OX1:2])[OX2:3][CX3:4]=[OX1:5]"),
    ("acyl_halide", "acyl halide", "[CX3:1](=[OX1:2])[F,Cl,Br,I:3]"),
    ("carbonate", "carbonate ester", "[#8X2:1][#6X3:2](=[OX1:3])[#8X2:4]"),
    ("carbamate", "carbamate", "[#7X3:1][#6X3:2](=[OX1:3])[#8X2:4]"),
    ("urea", "urea", "[#7X3:1][#6X3:2](=[OX1:3])[#7X3:4]"),
    ("imide", "imide", "[#6X3:1](=[OX1:2])[#7X3:3][#6X3:4]=[OX1:5]"),
    ("ester", "ester", "[#6][#6X3:1](=[OX1:2])[#8X2H0:3][#6]"),
    ("amide", "amide", "[#7X3:1][#6X3:2]=[OX1:3]"),
    ("sulfonamide", "sulfonamide", "[SX4:1](=[OX1:2])(=[OX1:3])[NX3:4]"),
    ("sulfonic_acid", "sulfonic acid", "[SX4:1](=[OX1:2])(=[OX1:3])[OX2H1:4]"),
    ("sulfone", "sulfone", "[#6][SX4:1](=[OX1:2])(=[OX1:3])[#6]"),
    ("sulfoxide", "sulfoxide", "[#6][SX3:1](=[OX1:2])[#6]"),
    ("phosphate", "phosphate", "[PX4:1](=[OX1:2])([OX2:3])([OX2:4])[OX2:5]"),
    ("aldehyde", "aldehyde", "[$([CX3H1][#6]),$([CX3H2]):1]=[OX1:2]"),
    ("ketone", "ketone", "[#6][#6X3:1](=[OX1:2])[#6]"),
    ("nitro", "nitro group", "[$([NX3](=O)=O),$([NX3+](=O)[O-]):1](~[OX1:2])~[OX1:3]"),
    ("nitrile", "nitrile", "[CX2:1]#[NX1:2]"),
    ("isocyanate", "isocyanate", "[NX2:1]=[CX2:2]=[OX1:3]"),
    ("oxime", "oxime", "[CX3:1]=[NX2:2][OX2H1:3]"),
    ("azo", "azo group", "[#6][NX2:1]=[NX2:2][#6]"),
    ("imine", "imine", "[CX3:1]=[NX2:2]"),
    ("hydrazine", "hydrazine", "[NX3:1][NX3:2]"),
    ("epoxide", "epoxide", "[OX2r3:1]1[#6r3:2][#6r3:3]1"),
    ("phenol", "phenol", "[OX2H1:1][c]"),
    ("alcohol", "alcohol", "[OX2H1:1][CX4]"),
    ("ether", "ether", "[OX2H0:1]([#6])[#6]"),
    ("quaternary_ammonium", "quaternary ammonium", "[NX4+:1]([#6])([#6])([#6])[#6]"),
    ("ammonium", "protonated amine (ammonium)", "[NX4+;H1,H2,H3:1][#6]"),
    ("aryl_amine", "aromatic amine", "[NX3;H2,H1;!$(N[#6]=[O,S,N]):1][c]"),
    ("primary_amine", "primary amine", "[NX3;H2:1][CX4]"),
    ("secondary_amine", "secondary amine", "[NX3;H1:1]([CX4])[CX4]"),
    ("tertiary_amine", "tertiary amine", "[NX3;H0:1]([CX4])([CX4])[CX4]"),
    ("thiol", "thiol", "[SX2H1:1][#6]"),
    ("disulfide", "disulfide", "[SX2:1][SX2:2]"),
    ("sulfide", "sulfide (thioether)", "[SX2H0:1]([#6])[#6]"),
    ("boronic_acid", "boronic acid", "[BX3:1]([OX2H1:2])[OX2H1:3]"),
    ("alkyne", "alkyne", "[CX2:1]#[CX2:2]"),
    ("alkene", "alkene", "[CX3:1]=[CX3:2]"),
    ("aryl_halide", "aryl halide", "[c][F,Cl,Br,I:1]"),
    ("alkyl_halide", "alkyl halide", "[CX4][F,Cl,Br,I:1]"),
]


@dataclass
class _Pattern:
    id: str
    name: str
    query: Chem.Mol
    core: list[int] = field(default_factory=list)


def _compile() -> list[_Pattern]:
    out: list[_Pattern] = []
    for gid, name, smarts in GROUPS:
        q = Chem.MolFromSmarts(smarts)
        if q is None:
            raise ValueError(f"functional group {gid} has an invalid SMARTS")
        core = [a.GetIdx() for a in q.GetAtoms() if a.GetAtomMapNum()]
        out.append(_Pattern(gid, name, q, core or [a.GetIdx() for a in q.GetAtoms()]))
    return out


_PATTERNS: list[_Pattern] | None = None


def patterns() -> list[_Pattern]:
    global _PATTERNS
    if _PATTERNS is None:
        _PATTERNS = _compile()
    return _PATTERNS


class DescribeError(ValueError):
    pass


@dataclass
class Source:
    mol: Chem.Mol
    owners: list[tuple[str, str] | None]
    warnings: list[dict] = field(default_factory=list)


def from_fragments(frags: list[dict], expansions: dict | None = None) -> Source:
    combined: Chem.Mol | None = None
    owners: list[tuple[str, str] | None] = []
    warnings: list[dict] = []
    for frag in frags:
        if not frag.get("atoms"):
            continue
        conv = perceive.prepare(frag, expansions)
        warnings.extend(w for w in conv.warnings if isinstance(w, dict))
        fid = str(frag.get("id") or "")
        for i in range(conv.mol.GetNumAtoms()):
            owners.append((fid, conv.owner[i]) if conv.drawn[i] else None)
        mol = conv.mol.GetMol()
        combined = mol if combined is None else Chem.CombineMols(combined, mol)
    if combined is None:
        raise DescribeError("There is no structure to describe.")
    return Source(combined, owners, warnings)


def from_smiles(smiles: str) -> Source:
    mol = Chem.MolFromSmiles(smiles)
    if mol is None:
        raise DescribeError("smiles is not a valid SMILES")
    Chem.AssignStereochemistry(mol, cleanIt=True, force=True)
    return Source(mol, [None] * mol.GetNumAtoms())


def functional_groups(mol: Chem.Mol) -> list[dict]:
    claimed: set[int] = set()
    out: list[dict] = []
    for p in patterns():
        hits: list[list[int]] = []
        for match in mol.GetSubstructMatches(p.query, uniquify=True, maxMatches=1000):
            core = [match[i] for i in p.core]
            if any(a in claimed for a in core):
                continue
            claimed.update(core)
            hits.append(sorted(core))
        if hits:
            out.append({"id": p.id, "name": p.name, "count": len(hits), "atoms": hits})
    return out


def _ring_systems(mol: Chem.Mol) -> list[list[int]]:
    rings = [set(r) for r in mol.GetRingInfo().AtomRings()]
    systems: list[dict] = []
    for i, r in enumerate(rings):
        joined = [s for s in systems if s["atoms"] & r]
        merged = {"atoms": set(r), "rings": [i]}
        for s in joined:
            merged["atoms"] |= s["atoms"]
            merged["rings"] += s["rings"]
            systems.remove(s)
        systems.append(merged)
    return [sorted(s["rings"]) for s in sorted(systems, key=lambda s: min(s["atoms"]))]


def _join_kind(rings: list[set[int]]) -> str:
    if len(rings) < 2:
        return "single"
    shared = [len(a & b) for i, a in enumerate(rings) for b in rings[i + 1:] if a & b]
    if any(n > 2 for n in shared):
        return "bridged"
    if all(n == 1 for n in shared):
        return "spiro"
    return "fused"


RING_NAMES: list[tuple[str, str]] = [
    ("benzene", "c1ccccc1"), ("naphthalene", "c1ccc2ccccc2c1"), ("anthracene", "c1ccc2cc3ccccc3cc2c1"),
    ("phenanthrene", "c1ccc2c(c1)ccc1ccccc12"), ("pyridine", "c1ccncc1"), ("pyrimidine", "c1cncnc1"),
    ("pyrazine", "c1cnccn1"), ("pyridazine", "c1ccnnc1"), ("pyrrole", "c1cc[nH]c1"), ("furan", "c1ccoc1"),
    ("thiophene", "c1ccsc1"), ("imidazole", "c1c[nH]cn1"), ("pyrazole", "c1cn[nH]c1"), ("oxazole", "c1cocn1"),
    ("thiazole", "c1cscn1"), ("isoxazole", "c1cnoc1"), ("triazole", "c1nc[nH]n1"), ("tetrazole", "c1nnn[nH]1"),
    ("indole", "c1ccc2[nH]ccc2c1"), ("benzofuran", "c1ccc2occc2c1"), ("benzothiophene", "c1ccc2sccc2c1"),
    ("benzimidazole", "c1ccc2[nH]cnc2c1"), ("quinoline", "c1ccc2ncccc2c1"), ("isoquinoline", "c1ccc2cnccc2c1"),
    ("purine", "c1ncc2[nH]cnc2n1"), ("cyclopropane", "C1CC1"), ("cyclobutane", "C1CCC1"), ("cyclopentane", "C1CCCC1"),
    ("cyclohexane", "C1CCCCC1"), ("cycloheptane", "C1CCCCCC1"), ("cyclohexene", "C1=CCCCC1"), ("cyclopentene", "C1=CCCC1"),
    ("aziridine", "C1CN1"), ("oxirane", "C1CO1"), ("azetidine", "C1CNC1"), ("oxetane", "C1COC1"),
    ("pyrrolidine", "C1CCNC1"), ("tetrahydrofuran", "C1CCOC1"), ("tetrahydrothiophene", "C1CCSC1"),
    ("piperidine", "C1CCNCC1"), ("piperazine", "C1CNCCN1"), ("morpholine", "C1COCCN1"), ("tetrahydropyran", "C1CCOCC1"),
    ("1,4-dioxane", "C1COCCO1"), ("1,3-dioxolane", "C1OCCO1"), ("decalin", "C1CCC2CCCCC2C1"),
    ("norbornane", "C1CC2CCC1C2"), ("adamantane", "C1C2CC3CC1CC(C2)C3"), ("tetralin", "c1ccc2c(c1)CCCC2"),
    ("indane", "c1ccc2c(c1)CCC2"), ("steroid nucleus (gonane)", "C1CCC2C(C1)CCC1C2CCC2CCCC21"),
]


def _skeleton_key(mol: Chem.Mol, atoms: list[int]) -> str | None:
    keep = set(atoms)
    bonds = [b.GetIdx() for b in mol.GetBonds() if b.GetBeginAtomIdx() in keep and b.GetEndAtomIdx() in keep]
    try:
        text = Chem.MolFragmentToSmiles(mol, atomsToUse=atoms, bondsToUse=bonds or None, isomericSmiles=False, canonical=True)
        part = Chem.MolFromSmiles(text, sanitize=False)
        if part is None:
            return None
        for a in part.GetAtoms():
            a.SetNoImplicit(True)
            a.SetNumExplicitHs(0)
            a.SetFormalCharge(0)
        part.UpdatePropertyCache(strict=False)
        return Chem.MolToSmiles(part, isomericSmiles=False, canonical=True)
    except Exception:
        return None


_RING_KEYS: dict[str, str] | None = None


def ring_name(mol: Chem.Mol, atoms: list[int]) -> str | None:
    global _RING_KEYS
    if _RING_KEYS is None:
        keys: dict[str, str] = {}
        for name, smiles in RING_NAMES:
            m = Chem.MolFromSmiles(smiles)
            key = _skeleton_key(m, list(range(m.GetNumAtoms()))) if m is not None else None
            if key and key not in keys:
                keys[key] = name
        _RING_KEYS = keys
    key = _skeleton_key(mol, atoms)
    return _RING_KEYS.get(key) if key else None


def ring_systems(mol: Chem.Mol) -> list[dict]:
    ri = mol.GetRingInfo()
    all_rings = ri.AtomRings()
    pt = Chem.GetPeriodicTable()
    out: list[dict] = []
    for members in _ring_systems(mol):
        rings = [set(all_rings[i]) for i in members]
        atoms = sorted(set().union(*rings))
        aromatic = [all(mol.GetAtomWithIdx(a).GetIsAromatic() for a in r) for r in rings]
        hetero = sorted({pt.GetElementSymbol(mol.GetAtomWithIdx(a).GetAtomicNum()) for a in atoms if mol.GetAtomWithIdx(a).GetAtomicNum() not in (1, 6)})
        out.append({
            "rings": len(rings),
            "sizes": sorted(len(r) for r in rings),
            "atoms": len(atoms),
            "aromatic": all(aromatic),
            "aromatic_rings": sum(aromatic),
            "kind": _join_kind(rings),
            "hetero": hetero,
            "name": ring_name(mol, atoms),
            "atom_indices": atoms,
        })
    return out


def stereo(src: Source) -> dict:
    probe = Chem.Mol(src.mol)
    note = None
    try:
        rdCIPLabeler.AssignCIPLabels(probe, maxRecursiveIterations=CIP_MAX_ITERATIONS)
    except Exception as exc:
        note = f"CIP labels were not assigned: {exc}"
    try:
        found = list(Chem.FindPotentialStereo(probe))
    except Exception:
        found = []
    pt = Chem.GetPeriodicTable()
    centres: list[dict] = []
    bonds: list[dict] = []
    for si in found:
        if si.type == Chem.StereoType.Atom_Tetrahedral:
            a = probe.GetAtomWithIdx(si.centeredOn)
            label = a.GetProp("_CIPCode") if a.HasProp("_CIPCode") else None
            owner = src.owners[si.centeredOn] if si.centeredOn < len(src.owners) else None
            centres.append({"index": si.centeredOn, "element": pt.GetElementSymbol(a.GetAtomicNum()), "label": label,
                            "specified": si.specified == Chem.StereoSpecified.Specified,
                            "fragment": owner[0] if owner else None, "atom": owner[1] if owner else None})
        elif si.type == Chem.StereoType.Bond_Double:
            b = probe.GetBondWithIdx(si.centeredOn)
            label = b.GetProp("_CIPCode") if b.HasProp("_CIPCode") else None
            bonds.append({"index": si.centeredOn, "label": label, "specified": si.specified == Chem.StereoSpecified.Specified,
                          "atoms": [b.GetBeginAtomIdx(), b.GetEndAtomIdx()]})
    out = {"centres": centres, "double_bonds": bonds, "method": STEREO_METHOD, "version": ENGINE}
    if note:
        out["note"] = note
    return out


def _name(mol: Chem.Mol) -> dict | None:
    from app.services import names
    if any(a.GetAtomicNum() == 0 for a in mol.GetAtoms()):
        return None
    if len(Chem.GetMolFrags(mol)) != 1:
        return None
    try:
        text = ids.smiles(ids.identifier_mol(mol))
        clean = Chem.MolFromSmiles(text) if text else None
        if clean is None:
            return None
        engine = names.engine()
        result = engine.to_name(clean)
    except Exception:
        return None
    if not result.names:
        return None
    first = result.names[0]
    return {"text": first.text, "kind": first.kind, "confidence": first.confidence, "method": first.method,
            "engine": result.engine, "version": result.version}


def describe(src: Source, want_name: bool = True) -> dict:
    mol = src.mol
    heavy = sum(1 for a in mol.GetAtoms() if a.GetAtomicNum() > 1)
    charge = sum(a.GetFormalCharge() for a in mol.GetAtoms())
    components = len(Chem.GetMolFrags(mol)) if mol.GetNumAtoms() else 0
    out = {
        "formula": {"text": ids.formula(mol), "method": FORMULA_METHOD, "version": ENGINE},
        "charge": charge,
        "atoms": mol.GetNumAtoms(),
        "heavy_atoms": heavy,
        "components": components,
        "name": _name(mol) if want_name else None,
        "rings": {"systems": ring_systems(mol), "method": RINGS_METHOD, "version": ENGINE},
        "groups": {"items": functional_groups(mol), "method": GROUPS_METHOD, "version": ENGINE},
        "stereo": stereo(src),
        "warnings": src.warnings,
    }
    return out
