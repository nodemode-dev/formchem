import math
from dataclasses import dataclass, field

from rdkit import Chem
from rdkit.Chem import rdCIPLabeler

from app.core.native import available
from app.services.chem import convert, warning

PT = Chem.GetPeriodicTable() if available("rdkit") else Chem.PeriodicTable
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


AROMATICITY_MODELS = {
    "default": (Chem.AromaticityModel.AROMATICITY_DEFAULT, "RDKit default: fused systems as a whole, azulene and tropylium accepted"),
    "simple": (Chem.AromaticityModel.AROMATICITY_SIMPLE, "simple: five and six membered single rings only"),
    "mdl": (Chem.AromaticityModel.AROMATICITY_MDL, "MDL: alternating rings only, for older query systems"),
}


def in_model(mol: Chem.Mol, model: str) -> Chem.Mol:
    if model not in AROMATICITY_MODELS:
        raise ValueError(f"aromaticity model must be one of {', '.join(AROMATICITY_MODELS)}")
    out = Chem.Mol(mol)
    hs = [a.GetTotalNumHs() for a in out.GetAtoms()]
    try:
        Chem.Kekulize(out, clearAromaticFlags=True)
    except Exception as exc:
        raise ValueError(f"cannot kekulise: {exc}") from exc
    for a in out.GetAtoms():
        if a.GetAtomicNum() not in (0, 6):
            a.SetNumExplicitHs(hs[a.GetIdx()])
            a.SetNoImplicit(True)
    Chem.SetAromaticity(out, AROMATICITY_MODELS[model][0])
    out.UpdatePropertyCache(strict=False)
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


RANK_DEPTH = 12
AXIS_MIN_DEGREES = 5.0


def _kekule(mol: Chem.Mol) -> Chem.Mol:
    k = Chem.Mol(mol)
    try:
        Chem.Kekulize(k, clearAromaticFlags=True)
    except Exception:
        return mol
    return k


def _branch_key(mol: Chem.Mol, root: int, first: int) -> list[list[tuple[int, float]]]:
    def tag(i: int) -> tuple[int, float]:
        a = mol.GetAtomWithIdx(i)
        return (a.GetAtomicNum(), PT.GetMassForIsotope(a.GetAtomicNum(), a.GetIsotope()) if a.GetIsotope() else 0.0)
    seen = {root, first}
    frontier = [(first, root)]
    out = [[tag(first)]]
    for _ in range(RANK_DEPTH):
        sphere: list[tuple[int, float]] = []
        nxt: list[tuple[int, int]] = []
        for i, parent in frontier:
            a = mol.GetAtomWithIdx(i)
            sphere.extend([(1, 0.0)] * a.GetTotalNumHs())
            for b in a.GetBonds():
                j = b.GetOtherAtomIdx(i)
                extra = max(0, int(round(b.GetBondTypeAsDouble())) - 1)
                if j == parent:
                    sphere.extend([tag(j)] * extra)
                    continue
                sphere.extend([tag(j)] * (1 + extra))
                if j not in seen:
                    seen.add(j)
                    nxt.append((j, i))
        if not sphere:
            break
        out.append(sorted(sphere, reverse=True))
        frontier = nxt
    return out


def _top(mol: Chem.Mol, end: int, subs: list[int]) -> int | None:
    if len(subs) == 1:
        return subs[0] if mol.GetAtomWithIdx(end).GetTotalNumHs() == 1 else None
    if len(subs) != 2:
        return None
    k0, k1 = _branch_key(mol, end, subs[0]), _branch_key(mol, end, subs[1])
    if k0 == k1:
        return None
    return subs[0] if k0 > k1 else subs[1]


def _dihedral(p0, p1, p2, p3) -> float:
    def sub(u, v): return (u[0] - v[0], u[1] - v[1], u[2] - v[2])
    def dot(u, v): return u[0] * v[0] + u[1] * v[1] + u[2] * v[2]
    def cross(u, v): return (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
    b0, b1, b2 = sub(p0, p1), sub(p2, p1), sub(p3, p2)
    n = dot(b1, b1) ** 0.5 or 1.0
    b1 = (b1[0] / n, b1[1] / n, b1[2] / n)
    v = sub(b0, tuple(dot(b0, b1) * c for c in b1))
    w = sub(b2, tuple(dot(b2, b1) * c for c in b1))
    return math.degrees(math.atan2(dot(cross(b1, v), w), dot(v, w)))


def _cumulated_end(mol: Chem.Mol, start: int) -> tuple[int, list[int]] | None:
    a = mol.GetAtomWithIdx(start)
    doubles = [b for b in a.GetBonds() if b.GetBondType() == Chem.BondType.DOUBLE]
    if len(doubles) != 1:
        return None
    chain = [doubles[0].GetIdx()]
    prev, cur = start, doubles[0].GetOtherAtomIdx(start)
    while True:
        atom = mol.GetAtomWithIdx(cur)
        nxt = [b for b in atom.GetBonds() if b.GetBondType() == Chem.BondType.DOUBLE and b.GetOtherAtomIdx(cur) != prev]
        if atom.GetDegree() != 2 or len(nxt) != 1 or len(chain) > 12:
            break
        chain.append(nxt[0].GetIdx())
        prev, cur = cur, nxt[0].GetOtherAtomIdx(cur)
    if len(chain) < 2 or len(chain) % 2:
        return None
    return cur, chain


def axes(conv: convert.Conversion, frag: dict) -> list[dict]:
    mol = conv.mol
    if not mol.GetNumConformers() or not conv.wedged:
        return []
    conf = mol.GetConformer()
    km = _kekule(mol)
    drawn = frag.get("bonds") or {}
    found: dict[tuple[int, int], dict] = {}
    for bi in conv.wedged:
        wb = mol.GetBondWithIdx(bi)
        rec_b = drawn.get(conv.bond_ids[bi] or "")
        if not rec_b or rec_b.get("stereo") not in ("wedge", "hollow", "hash") or rec_b["a"] not in conv.index:
            continue
        end = conv.index[rec_b["a"]]
        if mol.GetAtomWithIdx(end).GetChiralTag() != Chem.ChiralType.CHI_UNSPECIFIED:
            continue
        sign = -1.0 if rec_b["stereo"] == "hash" else 1.0
        atom = mol.GetAtomWithIdx(end)
        axis = None
        if wb.IsInRing() and atom.IsInRing():
            outs = [b for b in atom.GetBonds() if b.GetBondType() in (Chem.BondType.SINGLE, Chem.BondType.AROMATIC) and not b.IsInRing()
                    and b.GetOtherAtom(atom).IsInRing() and b.GetIdx() != bi]
            if len(outs) == 1:
                other = outs[0].GetOtherAtomIdx(end)
                axis = ("atropisomer", end, other, outs[0].GetIdx(), [outs[0].GetIdx()], other, end)
        else:
            cum = _cumulated_end(mol, end)
            if cum:
                other, chain = cum
                first = mol.GetBondWithIdx(chain[0]).GetOtherAtomIdx(end)
                last = mol.GetBondWithIdx(chain[-1]).GetOtherAtomIdx(other)
                axis = ("allene", end, other, min(chain, key=lambda c: conv.bond_ids[c] or ""), chain, first, last)
        if not axis:
            continue
        kind, a_end, b_end, key_bond, chain, a_in, b_in = axis
        rec = found.setdefault((min(a_end, b_end), max(a_end, b_end)), {"kind": kind, "a": a_end, "b": b_end, "a_in": a_in, "b_in": b_in,
                                                                        "key": key_bond, "z": {}, "wedges": []})
        rec["wedges"].append(conv.bond_ids[bi])
        partner = wb.GetOtherAtomIdx(end)
        rec["z"][(end, partner)] = sign
    out = []
    for rec in found.values():
        ends = []
        for end, inner in ((rec["a"], rec["a_in"]), (rec["b"], rec["b_in"])):
            subs = [n.GetIdx() for n in mol.GetAtomWithIdx(end).GetNeighbors() if n.GetIdx() != inner and n.GetIdx() != (rec["b"] if end == rec["a"] else rec["a"])]
            ends.append((end, subs, _top(km, end, subs)))
        if any(top is None for _, _, top in ends):
            continue
        if rec["kind"] == "atropisomer" and sum(1 for _, subs, _ in ends for s in subs if mol.GetAtomWithIdx(s).GetDegree() >= 3) < 2:
            continue
        length = max((conf.GetAtomPosition(rec["a"]) - conf.GetAtomPosition(s)).Length() for s in ends[0][1]) or 1.0
        pts = []
        for end, subs, top in ends:
            z = rec["z"].get((end, top))
            if z is None:
                z = next((-v for (e, s), v in rec["z"].items() if e == end and s != top), 0.0)
            q = conf.GetAtomPosition(top)
            pts.append((q.x, q.y, z * length))
        pa, pb = conf.GetAtomPosition(rec["a"]), conf.GetAtomPosition(rec["b"])
        angle = _dihedral(pts[0], (pa.x, pa.y, 0.0), (pb.x, pb.y, 0.0), pts[1])
        if abs(angle) < AXIS_MIN_DEGREES or abs(angle) > 180 - AXIS_MIN_DEGREES:
            continue
        out.append({"kind": rec["kind"], "bond": conv.bond_ids[rec["key"]], "label": "P" if angle > 0 else "M",
                    "atoms": [conv.owner[rec["a"]], conv.owner[rec["b"]]], "wedges": sorted(rec["wedges"])})
    return out


def _axial(p: Perception, frag: dict) -> None:
    found = axes(p.conv, frag)
    if not found:
        return
    used = {w for ax in found for w in ax["wedges"]}
    p.conv.warnings = [w for w in p.conv.warnings if not (w.get("code") == "misplaced_wedge" and set(w.get("bonds", [])) <= used)]
    for ax in found:
        if ax["bond"]:
            p.cip[ax["bond"]] = ax["label"]
    p.warnings.append(warning("axial_stereo", "Axial chirality (M or P) is perceived from the drawing; plain SMILES, InChI and V2000 molfiles do not carry it.",
                              [a for ax in found for a in ax["atoms"]], [ax["bond"] for ax in found if ax["bond"]]))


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
    _axial(p, frag)
    _geometry(p, frag)
    _misc(p)
    p.warnings = conv.warnings + p.warnings
    p.warnings = [w for w in p.warnings if not w.get("atoms") or not set(w["atoms"]) <= ignored]
    return p
