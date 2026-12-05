from dataclasses import dataclass, field

from rdkit import Chem

from app.services.helm import monomers as mono
from app.services.helm.parser import Helm, HelmError

MAX_ATOMS = 20_000


@dataclass
class Placed:
    polymer: str
    number: int
    monomer: mono.Monomer
    offset: int
    points: dict[str, int]
    position: int


@dataclass
class Link:
    a: int
    ra: str
    b: int
    rb: str
    position: int
    kind: str


@dataclass
class Assembly:
    mol: Chem.Mol
    placed: list[Placed]
    links: list[Link]
    notes: list[dict] = field(default_factory=list)

    def residues(self) -> list[dict]:
        return [{"polymer": p.polymer, "number": p.number, "symbol": p.monomer.symbol, "name": p.monomer.name} for p in self.placed]


def _resolve(lib: mono.Library, kind: str, unit, pid: str) -> mono.Monomer:
    if unit.inline:
        try:
            return mono.inline(kind, unit.symbol)
        except mono.MonomerDataError as exc:
            raise HelmError(f"The inline monomer in {pid} cannot be used: {exc}.", unit.position) from None
    found = lib.get(kind, unit.symbol)
    if found is not None:
        return found
    if kind == "CHEM":
        raise HelmError(f"FormChem has no CHEM monomer named {unit.symbol}; write the linker as inline SMILES with [*:1] and [*:2] points.", unit.position)
    elsewhere = [k for k in lib.by_polymer if k != kind and unit.symbol in lib.by_polymer[k]]
    hint = f" ({unit.symbol} is a {elsewhere[0]} monomer)" if elsewhere else ""
    raise HelmError(f"{unit.symbol} is not a {kind} monomer FormChem knows{hint}.", unit.position)


def _combine(mols: list[Chem.Mol]) -> Chem.Mol:
    if not mols:
        return Chem.Mol()
    while len(mols) > 1:
        nxt = [Chem.CombineMols(mols[i], mols[i + 1]) for i in range(0, len(mols) - 1, 2)]
        if len(mols) % 2:
            nxt.append(mols[-1])
        mols = nxt
    return mols[0]


def _links(helm: Helm, index: dict[tuple[str, int], int], placed: list[Placed]) -> list[Link]:
    out: list[Link] = []
    for p in helm.polymers:
        prev = None
        for n, u in enumerate(p.units):
            k = index[(p.id, n + 1)]
            if u.branch_of is not None:
                out.append(Link(index[(p.id, u.branch_of + 1)], "R3", k, "R1", u.position, "branch"))
                continue
            if prev is not None:
                out.append(Link(prev, "R2", k, "R1", u.position, "backbone"))
            prev = k
    for c in helm.connections:
        a, b = index[(c.source, c.source_unit)], index[(c.target, c.target_unit)]
        if a == b:
            raise HelmError("A connection joins a monomer to itself.", c.position)
        out.append(Link(a, c.source_r, b, c.target_r, c.position, "connection"))
    return out


def _check(links: list[Link], placed: list[Placed]) -> None:
    used: dict[tuple[int, str], Link] = {}
    for link in links:
        for k, r in ((link.a, link.ra), (link.b, link.rb)):
            p = placed[k]
            if r not in p.points:
                have = ", ".join(sorted(p.points)) or "none"
                raise HelmError(f"{p.polymer} monomer {p.number} ({p.monomer.symbol}) has no attachment point {r}; it has {have}.", link.position)
            if (k, r) in used:
                raise HelmError(f"{r} of {p.polymer} monomer {p.number} ({p.monomer.symbol}) is used twice.", link.position)
            used[(k, r)] = link


def assemble(helm: Helm, lib: mono.Library | None = None) -> Assembly:
    lib = lib or mono.library()
    placed: list[Placed] = []
    index: dict[tuple[str, int], int] = {}
    mols: list[Chem.Mol] = []
    offset = 0
    for p in helm.polymers:
        for n, u in enumerate(p.units):
            m = _resolve(lib, p.type, u, p.id)
            mol = m.mol()
            points = {r: offset + i for r, i in mono.attachment_labels(mol).items()}
            index[(p.id, n + 1)] = len(placed)
            placed.append(Placed(p.id, n + 1, m, offset, points, u.position))
            mols.append(mol)
            offset += mol.GetNumAtoms()
            if offset > MAX_ATOMS:
                raise HelmError(f"The structure would pass {MAX_ATOMS:,} atoms, which FormChem does not draw.", u.position)
    links = _links(helm, index, placed)
    _check(links, placed)
    rw = Chem.RWMol(_combine(mols))
    paired: dict[int, int] = {}
    for j, link in enumerate(links):
        paired[placed[link.a].points[link.ra]] = j + 1
        paired[placed[link.b].points[link.rb]] = j + 1
    for p in placed:
        for r, idx in p.points.items():
            atom = rw.GetAtomWithIdx(idx)
            if idx in paired:
                atom.SetAtomMapNum(paired[idx])
            else:
                atom.SetAtomMapNum(0)
                atom.SetAtomicNum(mono.LEAVING[p.monomer.attachments.get(r, "H")])
                atom.SetNoImplicit(False)
    try:
        zipped = Chem.molzip(rw.GetMol()) if links else rw.GetMol()
        Chem.SanitizeMol(zipped)
        mol = Chem.RemoveHs(zipped)
    except Exception as exc:
        raise HelmError(f"The monomers could not be joined into one valid structure: {exc}", 0) from None
    for a in mol.GetAtoms():
        a.SetAtomMapNum(0)
    Chem.AssignStereochemistry(mol, cleanIt=True, force=True)
    out = Assembly(mol, placed, links, list(helm.notes))
    if len(Chem.GetMolFrags(mol)) > 1:
        out.notes.append({"code": "disconnected", "text": "The polymers are not connected to each other, so they are drawn as separate structures."})
    return out
