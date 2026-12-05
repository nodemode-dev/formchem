from dataclasses import dataclass, field

from rdkit import Chem
from rdkit.Chem import rdCIPLabeler

from app.services.chem import convert, warning

PT = Chem.GetPeriodicTable()
SAN = Chem.SanitizeFlags
CIP_MAX_ITERATIONS = 250_000


@dataclass
class Perception:
    conv: convert.Conversion
    implicit_h: dict[str, int] = field(default_factory=dict)
    valence_errors: list[dict] = field(default_factory=list)
    aromatic_rings: list[list[str]] = field(default_factory=list)
    cip: dict[str, str] = field(default_factory=dict)
    warnings: list[dict] = field(default_factory=list)


def sanitize(conv: convert.Conversion) -> None:
    mol = conv.mol
    valence_bad: set[int] = set()
    kekule_bad: set[int] = set()
    for p in Chem.DetectChemistryProblems(mol):
        kind = p.GetType()
        if kind == "AtomValenceException":
            valence_bad.add(p.GetAtomIdx())
        elif kind in ("KekulizeException", "AtomKekulizeException"):
            kekule_bad.update(p.GetAtomIndices() if hasattr(p, "GetAtomIndices") else [p.GetAtomIdx()])
        else:
            conv.problems.append({"code": "sanitize", "text": p.Message()})
    charges = [a.GetFormalCharge() for a in mol.GetAtoms()]
    ops = SAN.SANITIZE_ALL
    if valence_bad:
        ops ^= SAN.SANITIZE_PROPERTIES
    if kekule_bad:
        ops ^= SAN.SANITIZE_KEKULIZE
    for _ in range(6):
        failed = Chem.SanitizeMol(mol, ops, catchErrors=True)
        if failed == SAN.SANITIZE_NONE:
            break
        conv.problems.append({"code": "sanitize", "text": f"skipped {failed}"})
        ops ^= failed
    try:
        mol.UpdatePropertyCache(strict=False)
    except Exception:
        pass
    if not ops & SAN.SANITIZE_SYMMRINGS:
        try:
            Chem.GetSymmSSSR(mol)
        except Exception:
            Chem.FastFindRings(mol)
    conv.sanitized = True
    moved = [conv.owner[a.GetIdx()] for a in mol.GetAtoms() if a.GetFormalCharge() != charges[a.GetIdx()] and conv.drawn[a.GetIdx()]]
    if moved:
        conv.warnings.append(warning("hypervalent", "Hypervalent form read as its charge-separated equivalent for identifiers and masses.", moved))
    if kekule_bad:
        atoms = [conv.owner[i] for i in sorted(kekule_bad)]
        conv.warnings.append(warning("cannot_kekulise", "Cannot kekulise: aromatic system with an odd electron count.", atoms))


def prepare(frag: dict, expansions: dict | None = None, expand: bool = True) -> convert.Conversion:
    conv = convert.to_mol(frag, expansions=expansions, expand=expand)
    sanitize(conv)
    convert.assign_stereo(conv)
    return conv


def allowed_valences(atom: Chem.Atom) -> list[int]:
    z, q = atom.GetAtomicNum(), atom.GetFormalCharge()
    base = list(PT.GetValenceList(z)) if z else [-1]
    if base[0] == -1:
        return []
    if q == 0:
        return base
    shifted = z - q
    if 0 < shifted <= PT.GetMaxAtomicNumber() and PT.GetRow(shifted) == PT.GetRow(z):
        values = list(PT.GetValenceList(shifted))
        if values[0] != -1:
            return values
    return sorted({v - abs(q) for v in base if v - abs(q) >= 0}) or [0]


def explicit_valence(atom: Chem.Atom) -> int:
    try:
        return int(atom.GetValence(Chem.ValenceType.EXPLICIT))
    except Exception:
        total = sum(b.GetValenceContrib(atom) for b in atom.GetBonds())
        return int(round(total + atom.GetNumExplicitHs()))


def _valence(p: Perception, ignored: set[str]) -> None:
    conv = p.conv
    mol = conv.mol
    for a in mol.GetAtoms():
        if a.GetAtomicNum() == 0:
            continue
        allowed = allowed_valences(a)
        if not allowed:
            continue
        valence = explicit_valence(a) + a.GetNumRadicalElectrons()
        try:
            violated = a.HasValenceViolation()
        except Exception:
            violated = False
        if valence <= max(allowed) and not (violated and a.GetFormalCharge() == 0):
            continue
        aid = conv.owner[a.GetIdx()]
        if aid in ignored:
            continue
        if a.GetSymbol() == "N" and a.GetFormalCharge() == 0 and valence == 5:
            p.warnings.append(warning("hypervalent", "Nitrogen drawn with five bonds; the charge-separated form is preferred.", [aid]))
            continue
        if not conv.drawn[a.GetIdx()]:
            p.warnings.append(warning("abbreviation_valence", f"The abbreviation on this atom has a valence problem ({a.GetSymbol()} {valence}).", [aid]))
            continue
        p.valence_errors.append({"atom": aid, "valence": valence, "allowed": allowed})


def aromatic_rings(mol: Chem.Mol) -> list[tuple[int, ...]]:
    ri = mol.GetRingInfo()
    rings = list(zip(ri.AtomRings(), ri.BondRings()))
    all_aromatic = [all(mol.GetAtomWithIdx(i).GetIsAromatic() for i in atoms) for atoms, _ in rings]
    owners: dict[int, int] = {}
    for k, (_, bonds) in enumerate(rings):
        if all_aromatic[k]:
            for b in bonds:
                owners[b] = owners.get(b, 0) + 1
    fused_ok = {b for b, n in owners.items() if n > 1}
    out = []
    for k, (atoms, bonds) in enumerate(rings):
        if all_aromatic[k] and all(mol.GetBondWithIdx(b).GetIsAromatic() or b in fused_ok for b in bonds):
            out.append(atoms)
    return out


def _rings(p: Perception) -> None:
    conv = p.conv
    ri = conv.mol.GetRingInfo()
    for atoms in aromatic_rings(conv.mol):
        if all(conv.drawn[i] for i in atoms):
            p.aromatic_rings.append([conv.owner[i] for i in atoms])
    for b in conv.mol.GetBonds():
        if b.GetBondType() == Chem.BondType.AROMATIC and not ri.NumBondRings(b.GetIdx()) and conv.bond_id(b.GetIdx()):
            p.warnings.append(warning("aromatic_outside_ring", "Aromatic bond outside a ring.", bonds=[conv.bond_id(b.GetIdx())]))


def _cumulene(mol: Chem.Mol, start: Chem.Bond) -> list[int]:
    def walk(bond: Chem.Bond, atom: int) -> list[int]:
        out = []
        while True:
            a = mol.GetAtomWithIdx(atom)
            nxt = [x for x in a.GetBonds() if x.GetIdx() != bond.GetIdx() and x.GetBondType() == Chem.BondType.DOUBLE]
            if len(nxt) != 1 or a.GetDegree() != 2 or nxt[0].GetIdx() in out:
                return out
            bond = nxt[0]
            out.append(bond.GetIdx())
            atom = bond.GetOtherAtomIdx(atom)
    return walk(start, start.GetBeginAtomIdx())[::-1] + [start.GetIdx()] + walk(start, start.GetEndAtomIdx())


def not_ez_bonds(mol: Chem.Mol) -> set[int]:
    skip: set[int] = set()
    seen: set[int] = set()
    for b in mol.GetBonds():
        if b.GetIdx() in seen or b.GetBondType() != Chem.BondType.DOUBLE:
            continue
        chain = _cumulene(mol, b)
        seen.update(chain)
        if len(chain) > 1:
            keep = chain[len(chain) // 2] if len(chain) % 2 else None
            skip.update(i for i in chain if i != keep)
    return skip


def _cip(p: Perception) -> None:
    conv = p.conv
    mol = conv.mol
    try:
        rdCIPLabeler.AssignCIPLabels(mol, maxRecursiveIterations=CIP_MAX_ITERATIONS)
    except Exception as exc:
        p.warnings.append(warning("cip_failed", f"CIP labels were not assigned: {exc}"))
        return
    for a in mol.GetAtoms():
        if a.HasProp("_CIPCode") and conv.drawn[a.GetIdx()]:
            p.cip[conv.owner[a.GetIdx()]] = a.GetProp("_CIPCode")
    for b in mol.GetBonds():
        bid = conv.bond_id(b.GetIdx())
        if bid and b.HasProp("_CIPCode"):
            p.cip[bid] = b.GetProp("_CIPCode")
    try:
        found = list(Chem.FindPotentialStereo(mol))
    except Exception:
        found = []
    centres = [si for si in found if si.type == Chem.StereoType.Atom_Tetrahedral and conv.drawn[si.centeredOn]]
    undefined = [conv.owner[si.centeredOn] for si in centres if si.specified == Chem.StereoSpecified.Unspecified]
    unknown = [conv.owner[si.centeredOn] for si in centres if si.specified == Chem.StereoSpecified.Unknown]
    marked = {b for w in conv.warnings if w.get("code") == "unknown_ez" for b in w.get("bonds", [])}
    cumulated = not_ez_bonds(mol)
    loose = [conv.bond_id(si.centeredOn) for si in found if si.type == Chem.StereoType.Bond_Double and si.centeredOn not in cumulated
             and si.specified != Chem.StereoSpecified.Specified and conv.bond_id(si.centeredOn) and conv.bond_id(si.centeredOn) not in marked]
    if undefined:
        p.warnings.append(warning("undefined_stereocentre", f"{len(undefined)} stereocentre(s) without a configuration.", undefined))
    if unknown:
        p.warnings.append(warning("stereo_unknown", f"{len(unknown)} stereocentre(s) marked unknown with a wavy bond.", unknown))
    if loose:
        p.warnings.append(warning("undefined_double_bond", "Stereogenic double bond drawn without a clear E or Z geometry (a substituent lies on the bond's line).", bonds=loose))


def _geometry(p: Perception, frag: dict) -> None:
    atoms = frag.get("atoms") or {}
    limit = 0.1 * convert.median_bond_length(frag)
    cell = max(limit, 1e-3)
    grid: dict[tuple[int, int], list[str]] = {}
    close: set[str] = set()
    for aid in sorted(atoms):
        a = atoms[aid]
        gx, gy = int(a["x"] // cell), int(a["y"] // cell)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for other in grid.get((gx + dx, gy + dy), ()):
                    o = atoms[other]
                    if (a["x"] - o["x"]) ** 2 + (a["y"] - o["y"]) ** 2 < limit * limit:
                        close.update((aid, other))
        grid.setdefault((gx, gy), []).append(aid)
    if close:
        p.warnings.append(warning("overlapping_atoms", "Atoms closer than a tenth of a bond length.", close))
    standard = convert.median_bond_length(frag)
    short, long_ = [], []
    for bid, b in sorted((frag.get("bonds") or {}).items()):
        pa, pb = atoms.get(b.get("a")), atoms.get(b.get("b"))
        if not pa or not pb:
            continue
        d = ((pa["x"] - pb["x"]) ** 2 + (pa["y"] - pb["y"]) ** 2) ** 0.5
        if d < 0.5 * standard:
            short.append(bid)
        elif d > 2 * standard:
            long_.append(bid)
    if short:
        p.warnings.append(warning("short_bond", "Bonds shorter than half the usual bond length.", bonds=short))
    if long_:
        p.warnings.append(warning("long_bond", "Bonds longer than twice the usual bond length.", bonds=long_))


def _misc(p: Perception) -> None:
    conv = p.conv
    mol = conv.mol
    for a in mol.GetAtoms():
        iso = a.GetIsotope()
        if iso and a.GetAtomicNum() and conv.drawn[a.GetIdx()] and PT.GetMassForIsotope(a.GetAtomicNum(), iso) <= 0:
            p.warnings.append(warning("unknown_isotope", f"{iso}{a.GetSymbol()} is not a known nuclide.", [conv.owner[a.GetIdx()]]))
    pieces = Chem.GetMolFrags(mol, asMols=False, sanitizeFrags=False)
    charge = sum(a.GetFormalCharge() for a in mol.GetAtoms())
    if len(pieces) > 1 and charge:
        p.warnings.append(warning("charge_imbalance", f"The pieces of this fragment carry a net charge of {charge:+d}."))


def perceive(frag: dict, expansions: dict | None = None, conv: convert.Conversion | None = None) -> Perception:
    conv = conv or prepare(frag, expansions)
    atoms = frag.get("atoms") or {}
    ignored = {aid for aid, a in atoms.items() if a.get("ignore_warnings")}
    p = Perception(conv)
    for i, a in enumerate(conv.mol.GetAtoms()):
        if conv.drawn[i]:
            p.implicit_h[conv.owner[i]] = int(a.GetTotalNumHs())
    for aid in conv.expanded:
        p.implicit_h[aid] = 0
    _valence(p, ignored)
    _rings(p)
    _cip(p)
    _geometry(p, frag)
    _misc(p)
    p.warnings = conv.warnings + p.warnings
    p.warnings = [w for w in p.warnings if not w.get("atoms") or not set(w["atoms"]) <= ignored]
    return p
