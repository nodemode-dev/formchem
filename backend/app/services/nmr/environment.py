from dataclasses import dataclass, field

from rdkit import Chem
from rdkit.Chem import rdDepictor

from app.services.chem import perceive, warning

SRC = "nmr_src"
BT = Chem.BondType
SAN = Chem.SanitizeFlags


@dataclass
class Environment:
    fragment: str
    mol: Chem.Mol
    owner: list[str]
    drawn: list[bool]
    h_count: list[int]
    h_ids: dict[int, list[str]]
    ranks: list[int]
    rings: list[tuple[int, ...]]
    aromatic_rings: list[tuple[int, ...]]
    coords: list[tuple[float, float]]
    centres: set[int]
    warnings: list[dict] = field(default_factory=list)

    def atom(self, i: int) -> Chem.Atom:
        return self.mol.GetAtomWithIdx(i)

    def element(self, i: int) -> str:
        return self.mol.GetAtomWithIdx(i).GetSymbol()

    def neighbours(self, i: int) -> list[int]:
        return [n.GetIdx() for n in self.mol.GetAtomWithIdx(i).GetNeighbors()]

    def heavy(self, i: int) -> list[int]:
        return [n for n in self.neighbours(i) if self.mol.GetAtomWithIdx(n).GetAtomicNum() > 1]

    def bond(self, i: int, j: int) -> Chem.Bond | None:
        return self.mol.GetBondBetweenAtoms(i, j)

    def order(self, i: int, j: int) -> float:
        b = self.bond(i, j)
        if b is None:
            return 0.0
        if b.GetIsAromatic() or b.GetBondType() == BT.AROMATIC:
            return 1.5
        return {BT.SINGLE: 1.0, BT.DOUBLE: 2.0, BT.TRIPLE: 3.0}.get(b.GetBondType(), 1.0)

    def aromatic(self, i: int) -> bool:
        return self.mol.GetAtomWithIdx(i).GetIsAromatic()

    def multiple(self, i: int) -> list[tuple[int, float]]:
        return [(n, self.order(i, n)) for n in self.neighbours(i) if self.order(i, n) >= 2]

    def sp3(self, i: int) -> bool:
        return not self.aromatic(i) and not self.multiple(i)

    def sp3_carbon(self, i: int) -> bool:
        return self.element(i) == "C" and self.sp3(i) and self.atom(i).GetFormalCharge() == 0

    def ring_sizes(self, i: int) -> list[int]:
        return sorted(len(r) for r in self.rings if i in r)

    def same_ring(self, i: int, j: int) -> tuple[int, ...] | None:
        return next((r for r in sorted(self.rings, key=len) if i in r and j in r), None)

    def primary_ring(self, i: int) -> tuple[int, ...] | None:
        found = [r for r in self.aromatic_rings if i in r]
        if not found:
            return None
        found.sort(key=lambda r: (len(r) != 6, sum(1 for a in r if self.element(a) != "C"), len(r)))
        return found[0]

    def atom_ids(self, idxs) -> list[str]:
        return sorted({self.owner[i] for i in idxs})

    def proton_ids(self, idxs) -> list[str]:
        out: set[str] = set()
        for i in idxs:
            out.update(self.h_ids.get(i, []))
            out.add(self.owner[i])
        return sorted(out)


def ring_distance(ring: tuple[int, ...], i: int, j: int) -> int:
    d = abs(ring.index(i) - ring.index(j))
    return min(d, len(ring) - d)


def ring_heteroatom(env: Environment, j: int) -> str:
    a = env.atom(j)
    el = a.GetSymbol()
    connections = a.GetDegree() + env.h_count[j]
    if el == "N":
        if a.GetFormalCharge() > 0:
            return "N+"
        return "N" if connections == 2 else "NH"
    if el in ("O", "S", "Se"):
        return "O+" if a.GetFormalCharge() > 0 else ("S" if el == "Se" else el)
    return "X"


def _rings(mol: Chem.Mol) -> list[tuple[int, ...]]:
    try:
        return [tuple(r) for r in mol.GetRingInfo().AtomRings()]
    except Exception:
        return []


def _clean(mol: Chem.Mol) -> None:
    failed = Chem.SanitizeMol(mol, SAN.SANITIZE_ALL ^ SAN.SANITIZE_PROPERTIES, catchErrors=True)
    if failed != SAN.SANITIZE_NONE:
        Chem.SanitizeMol(mol, SAN.SANITIZE_SYMMRINGS | SAN.SANITIZE_SETCONJUGATION | SAN.SANITIZE_SETHYBRIDIZATION, catchErrors=True)
    mol.UpdatePropertyCache(strict=False)
    try:
        mol.GetRingInfo().NumRings()
    except RuntimeError:
        Chem.FastFindRings(mol)


def _coords(mol: Chem.Mol) -> list[tuple[float, float]]:
    if mol.GetNumConformers():
        conf = mol.GetConformer()
        pts = [(conf.GetAtomPosition(i).x, conf.GetAtomPosition(i).y) for i in range(mol.GetNumAtoms())]
    else:
        pts = [(0.0, 0.0)] * mol.GetNumAtoms()
    return pts


def redraw(env: Environment) -> list[tuple[float, float]]:
    copy = Chem.Mol(env.mol)
    try:
        rdDepictor.Compute2DCoords(copy)
    except Exception:
        return env.coords
    conf = copy.GetConformer()
    return [(conf.GetAtomPosition(i).x, conf.GetAtomPosition(i).y) for i in range(copy.GetNumAtoms())]


def _centres(mol: Chem.Mol) -> set[int]:
    try:
        return {i for i, _ in Chem.FindMolChiralCenters(mol, includeUnassigned=True, useLegacyImplementation=False)}
    except Exception:
        return set()


def build(frag: dict, expansions: dict | None = None) -> Environment:
    conv = perceive.prepare(frag, expansions)
    full = Chem.Mol(conv.mol)
    for a in full.GetAtoms():
        a.SetIntProp(SRC, a.GetIdx())
    drawn_h: dict[int, list[str]] = {}
    for a in full.GetAtoms():
        if a.GetAtomicNum() == 1 and a.GetIsotope() in (0, 1) and a.GetDegree() == 1 and conv.drawn[a.GetIdx()]:
            drawn_h.setdefault(a.GetNeighbors()[0].GetIdx(), []).append(conv.owner[a.GetIdx()])
    try:
        mol = Chem.RemoveHs(full, sanitize=False)
    except Exception:
        mol = full
    _clean(mol)
    owner, drawn, h_count, h_ids = [], [], [], {}
    for a in mol.GetAtoms():
        src = a.GetIntProp(SRC)
        owner.append(conv.owner[src])
        drawn.append(conv.drawn[src])
        h_count.append(a.GetTotalNumHs() if a.GetAtomicNum() > 1 else 0)
        if src in drawn_h:
            h_ids[a.GetIdx()] = drawn_h[src]
    ranks = list(Chem.CanonicalRankAtoms(mol, breakTies=False, includeChirality=True))
    rings = _rings(mol)
    aromatic = [r for r in rings if all(mol.GetAtomWithIdx(i).GetIsAromatic() for i in r)]
    notes = [w for w in conv.warnings if w.get("code") in ("unknown_label", "abbreviation_bonds", "bad_expansion", "cannot_kekulise")]
    dummies = sorted({owner[a.GetIdx()] for a in mol.GetAtoms() if a.GetAtomicNum() == 0})
    if dummies:
        notes.append(warning("nmr_generic", "Generic labels and R-groups are read as an unknown substituent; shifts next to them are low confidence.", dummies))
    radicals = sorted({owner[a.GetIdx()] for a in mol.GetAtoms() if a.GetNumRadicalElectrons()})
    if radicals:
        notes.append(warning("nmr_radical", "Radicals are paramagnetic; the predicted shifts treat them as closed-shell atoms and are low confidence.", radicals))
    return Environment(frag.get("id") or "", mol, owner, drawn, h_count, h_ids, ranks, rings, aromatic, _coords(mol), _centres(mol), notes)
