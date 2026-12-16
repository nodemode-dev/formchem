from dataclasses import dataclass, field
from functools import lru_cache

from rdkit import Chem
from rdkit.Chem.rdMolDescriptors import CalcMolFormula

from app.core.native import available
from app.services.helm import monomers as mono

ORIG = "helm_orig"
LABELS = "helm_r"
MAX_ATOMS = 5000
MAX_MATCHES = 2000
CUTS = (
    ("peptide", "[NX3][CX4][CX3](=[OX1])-[NX3]", 2, 4, "OH", "H"),
    ("acetyl", "[CH3][CX3](=[OX1])-[NX3]", 1, 3, "OH", "H"),
    ("disulfide", "[CX4][SX2]-[SX2][CX4]", 1, 2, "H", "H"),
    ("isopeptide", "[CH2][CX3](=[OX1])-[NX3H1][CH2][CH2]", 1, 3, "OH", "H"),
    ("phosphate", "[CX4][OX2]-[PX4](=[OX1])", 1, 2, "H", "OH"),
    ("glycosidic", "[OX2;r5][CX4;r5]-[#7;a]", 1, 2, "OH", "H"),
)
PATTERNS = {name: Chem.MolFromSmarts(s) for name, s, *_ in CUTS} if available("rdkit") else {}
PARTNER = {"R2": "R1", "R1": "R2", "R3": "R1"}


class WriteError(ValueError):
    pass


@dataclass
class Piece:
    mol: Chem.Mol
    atoms: list[int]
    monomer: mono.Monomer | None = None
    guessed: bool = False
    labels: dict[int, set[str]] = field(default_factory=dict)


@dataclass
class Cut:
    a: int
    b: int
    kind: str
    piece_a: int = -1
    piece_b: int = -1
    label_a: str | None = None
    label_b: str | None = None


@lru_cache(maxsize=256)
def _anchored(smiles: str, leaving: tuple[tuple[str, str], ...]) -> Chem.Mol:
    rw = Chem.RWMol(Chem.MolFromSmiles(smiles))
    groups = dict(leaving)
    for a in rw.GetAtoms():
        if a.GetAtomicNum() != 0:
            continue
        label = f"R{a.GetAtomMapNum()}"
        n = a.GetNeighbors()[0]
        have = n.GetProp(LABELS).split(",") if n.HasProp(LABELS) else []
        n.SetProp(LABELS, ",".join(have + [label]))
        a.SetAtomicNum(mono.LEAVING[groups.get(label, "H")])
        a.SetAtomMapNum(0)
        a.SetNoImplicit(False)
    out = rw.GetMol()
    Chem.SanitizeMol(out)
    return Chem.RemoveHs(out)


def _anchors(m: mono.Monomer) -> Chem.Mol:
    return _anchored(m.smiles, tuple(sorted(m.attachments.items())))


def _cuts(mol: Chem.Mol) -> list[Cut]:
    out: list[Cut] = []
    seen: set[int] = set()
    for name, _s, i, j, _la, _lb in CUTS:
        for match in mol.GetSubstructMatches(PATTERNS[name], uniquify=False, maxMatches=100_000):
            a, b = match[i], match[j]
            bond = mol.GetBondBetweenAtoms(a, b)
            if bond is None or bond.GetIdx() in seen:
                continue
            seen.add(bond.GetIdx())
            out.append(Cut(a, b, name))
    return out


def _pieces(mol: Chem.Mol, cuts: list[Cut]) -> list[Piece]:
    work = Chem.Mol(mol)
    for a in work.GetAtoms():
        a.SetIntProp(ORIG, a.GetIdx())
    if cuts:
        bonds = [work.GetBondBetweenAtoms(c.a, c.b).GetIdx() for c in cuts]
        work = Chem.FragmentOnBonds(work, bonds, addDummies=True)
    rw = Chem.RWMol(work)
    leave = {name: (la, lb) for name, _s, _i, _j, la, lb in CUTS}
    group_of: dict[int, str] = {}
    for c in cuts:
        group_of[c.a] = leave[c.kind][0]
        group_of[c.b] = leave[c.kind][1]
    for d in rw.GetAtoms():
        if d.GetAtomicNum() != 0 or d.HasProp(ORIG):
            continue
        anchor = d.GetNeighbors()[0]
        d.SetAtomicNum(mono.LEAVING[group_of.get(anchor.GetIntProp(ORIG), "H")])
        d.SetIsotope(0)
        d.SetNoImplicit(False)
    frag = rw.GetMol()
    Chem.SanitizeMol(frag)
    out: list[Piece] = []
    for part in Chem.GetMolFrags(frag, asMols=True, sanitizeFrags=True):
        part = Chem.RemoveHs(part)
        Chem.AssignStereochemistry(part, cleanIt=True, force=True)
        atoms = [a.GetIntProp(ORIG) for a in part.GetAtoms() if a.HasProp(ORIG)]
        out.append(Piece(part, atoms))
    return out


def _match(piece: Piece, lib: mono.Library) -> None:
    key = mono.canonical(piece.mol)
    for kind in ("PEPTIDE", "RNA"):
        m = lib.by_capped[kind].get(key)
        if m is not None:
            piece.monomer = m
            return
    chiral = Chem.FindMolChiralCenters(piece.mol, includeUnassigned=True, useLegacyImplementation=False)
    if any(label != "?" for _i, label in chiral):
        return
    flat = mono.canonical(piece.mol, isomeric=False)
    for kind in ("PEPTIDE", "RNA"):
        found = lib.by_flat[kind].get(flat)
        if found:
            piece.monomer = found[0]
            piece.guessed = len(chiral) > 0
            return


def _labels(piece: Piece) -> dict[int, set[str]]:
    ref = _anchors(piece.monomer)
    want = {a.GetIntProp(ORIG) for a in piece.mol.GetAtoms() if a.HasProp(ORIG)}
    best: dict[int, set[str]] = {}
    for match in piece.mol.GetSubstructMatches(ref, useChirality=not piece.guessed, uniquify=False, maxMatches=MAX_MATCHES):
        found: dict[int, set[str]] = {}
        for ref_idx, idx in enumerate(match):
            atom = ref.GetAtomWithIdx(ref_idx)
            if atom.HasProp(LABELS):
                orig = piece.mol.GetAtomWithIdx(idx).GetIntProp(ORIG)
                if orig in want:
                    found.setdefault(orig, set()).update(atom.GetProp(LABELS).split(","))
        if not best or len(found) > len(best):
            best = found
    return best


def pieces_of(mol: Chem.Mol, lib: mono.Library | None = None) -> tuple[list[Piece], list[Cut], list[dict]]:
    lib = lib or mono.library()
    notes: list[dict] = []
    cuts = _cuts(mol)
    pieces = _pieces(mol, cuts)
    owner = {a: k for k, p in enumerate(pieces) for a in p.atoms}
    for c in cuts:
        c.piece_a, c.piece_b = owner.get(c.a, -1), owner.get(c.b, -1)
    for p in pieces:
        _match(p, lib)
        if p.monomer is not None:
            p.labels = _labels(p)
    return pieces, cuts, notes


def describe(piece: Piece) -> str:
    return f"{CalcMolFormula(piece.mol)} ({piece.mol.GetNumAtoms()} heavy atoms)"


def _assign(pieces: list[Piece], cuts: list[Cut]) -> None:
    used: dict[int, set[str]] = {k: set() for k in range(len(pieces))}

    def options(k: int, atom: int) -> list[str]:
        return sorted(pieces[k].labels.get(atom, set()) - used[k])

    pending = list(cuts)
    while pending:
        progress = False
        for c in list(pending):
            oa, ob = options(c.piece_a, c.a), options(c.piece_b, c.b)
            if not oa or not ob:
                raise WriteError(f"The {c.kind} bond between atoms {c.a + 1} and {c.b + 1} does not sit on an attachment point of "
                                 f"{pieces[c.piece_a].monomer.symbol} and {pieces[c.piece_b].monomer.symbol}.")
            if len(oa) == 1 and len(ob) > 1 and PARTNER.get(oa[0]) in ob:
                ob = [PARTNER[oa[0]]]
            elif len(ob) == 1 and len(oa) > 1 and PARTNER.get(ob[0]) in oa:
                oa = [PARTNER[ob[0]]]
            if len(oa) == 1 and len(ob) == 1:
                c.label_a, c.label_b = oa[0], ob[0]
                used[c.piece_a].add(oa[0])
                used[c.piece_b].add(ob[0])
                pending.remove(c)
                progress = True
        if not progress:
            c = pending.pop(0)
            oa, ob = options(c.piece_a, c.a), options(c.piece_b, c.b)
            c.label_a, c.label_b = oa[0], ob[0]
            used[c.piece_a].add(oa[0])
            used[c.piece_b].add(ob[0])


def _branch(p: Piece) -> bool:
    return p.monomer.role == "base"


def _topology(pieces: list[Piece], cuts: list[Cut]) -> tuple[list[tuple[str, list[int]]], dict[int, int], list[Cut]]:
    nxt: dict[int, tuple[int, Cut]] = {}
    prv: dict[int, tuple[int, Cut]] = {}
    branch_of: dict[int, int] = {}
    rest: list[Cut] = []
    for c in cuts:
        ends = [(c.piece_a, c.label_a), (c.piece_b, c.label_b)]
        ends.sort(key=lambda e: e[1] != "R2" and e[1] != "R3")
        (x, rx), (y, ry) = ends
        px, py = pieces[x], pieces[y]
        same = px.monomer.polymer == py.monomer.polymer
        if same and rx == "R2" and ry == "R1" and not _branch(px) and not _branch(py) and x not in nxt and y not in prv:
            nxt[x], prv[y] = (y, c), (x, c)
        elif same and rx == "R3" and ry == "R1" and _branch(py) and not _branch(px) and y not in branch_of:
            branch_of[y] = x
        else:
            rest.append(c)
    backbone = [k for k, p in enumerate(pieces) if not _branch(p)]
    lone = [k for k, p in enumerate(pieces) if _branch(p) and k not in branch_of]
    if lone:
        raise WriteError(f"The base {pieces[lone[0]].monomer.name} is not attached to a sugar, so it is not part of a nucleic acid chain.")
    first = {k: min(pieces[k].atoms) if pieces[k].atoms else 0 for k in range(len(pieces))}
    chains: list[tuple[str, list[int]]] = []
    seen: set[int] = set()
    starts = sorted((k for k in backbone if k not in prv), key=first.get)
    loops = sorted((k for k in backbone if k in prv), key=first.get)
    for k in starts + loops:
        if k in seen:
            continue
        chain = [k]
        seen.add(k)
        while chain[-1] in nxt:
            y, c = nxt[chain[-1]]
            if y in seen:
                rest.append(c)
                break
            chain.append(y)
            seen.add(y)
        chains.append((pieces[k].monomer.polymer, chain))
    return chains, branch_of, rest


def write(mol: Chem.Mol, lib: mono.Library | None = None) -> tuple[str, list[dict], list[dict]]:
    if mol.GetNumAtoms() == 0:
        raise WriteError("There is no structure to write.")
    if mol.GetNumAtoms() > MAX_ATOMS:
        raise WriteError(f"Structures over {MAX_ATOMS:,} heavy atoms are not written as HELM.")
    if any(a.GetAtomicNum() == 0 for a in mol.GetAtoms()):
        raise WriteError("The structure holds labels, R-groups or any-atoms, which have no HELM monomer.")
    pieces, cuts, notes = pieces_of(mol, lib)
    unknown = [p for p in pieces if p.monomer is None]
    if unknown:
        size = len(unknown)
        what = "; ".join(describe(p) for p in unknown[:3])
        lead = "is" if size == 1 else "are"
        raise WriteError(f"{size} part{'' if size == 1 else 's'} of the structure {lead} not a peptide residue, cap, sugar, phosphate or base in FormChem's monomer data: {what}.")
    _assign(pieces, cuts)
    chains, branch_of, rest = _topology(pieces, cuts)
    counters: dict[str, int] = {}
    where: dict[int, tuple[str, int]] = {}
    texts: list[str] = []
    branches: dict[int, int] = {x: y for y, x in branch_of.items()}
    for kind, chain in chains:
        counters[kind] = counters.get(kind, 0) + 1
        pid = f"{kind}{counters[kind]}"
        n = 0
        parts: list[str] = []
        for k in chain:
            n += 1
            where[k] = (pid, n)
            item = pieces[k].monomer.helm
            if k in branches:
                n += 1
                where[branches[k]] = (pid, n)
                item += f"({pieces[branches[k]].monomer.helm})"
            parts.append(item)
        if kind == "RNA":
            units, cur = [], ""
            for k, item in zip(chain, parts):
                cur += item
                if pieces[k].monomer.role == "phosphate":
                    units.append(cur)
                    cur = ""
            if cur:
                units.append(cur)
            parts = units
        texts.append(f"{pid}{{{'.'.join(parts)}}}")
    links = []
    for c in rest:
        (pa, na), (pb, nb) = where[c.piece_a], where[c.piece_b]
        ends = sorted([(pa, na, c.label_a), (pb, nb, c.label_b)], key=lambda e: (e[0], e[1]))
        links.append(ends)
    links.sort()
    conn = "|".join(f"{a[0]},{b[0]},{a[1]}:{a[2]}-{b[1]}:{b[2]}" for a, b in links)
    guessed = [where[k] for k, p in enumerate(pieces) if p.guessed]
    if guessed:
        shown = ", ".join(f"{pid} {n}" for pid, n in guessed[:6])
        notes.append({"code": "stereo_assumed", "text": f"The drawing shows no stereochemistry at {len(guessed)} residue{'' if len(guessed) == 1 else 's'} ({shown}); they were written as the natural L-amino acids or D-sugars."})
    residues = [{"polymer": where[k][0], "number": where[k][1], "symbol": p.monomer.symbol, "name": p.monomer.name, "atoms": len(p.atoms)}
                for k, p in sorted(enumerate(pieces), key=lambda kp: where[kp[0]])]
    return f"{'|'.join(texts)}${conn}$$$V2.0", notes, residues
