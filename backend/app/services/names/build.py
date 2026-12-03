from dataclasses import dataclass, field

from rdkit import Chem

from app.services.names import lexicon as lx
from app.services.names import rings
from app.services.names.parser import Parent, Prefix, Sub, Tree, Unsat

BOND = {1: Chem.BondType.SINGLE, 2: Chem.BondType.DOUBLE, 3: Chem.BondType.TRIPLE}


class BuildError(ValueError):
    pass


@dataclass
class Frag:
    mol: Chem.RWMol
    locs: dict[str, int]
    numbered: list[int]
    label: str
    attach: int | None = None
    order: int = 1
    chain: bool = False
    cyclo: bool = False
    size: int = 0
    ester: list[int] = field(default_factory=list)
    suffix_atoms: list[int] = field(default_factory=list)
    ketones: list[int] = field(default_factory=list)
    principal: int | None = None
    assumed: list[str] = field(default_factory=list)

    def where(self, idx: int) -> str:
        for k, v in self.locs.items():
            if v == idx and k not in ("n", "o", "s"):
                return f"position {k} of {self.label}"
        return self.label


@dataclass
class Built:
    mol: Chem.Mol
    locs: dict[str, int]
    assumed: list[str]
    label: str


def reset_h(rw: Chem.RWMol) -> Chem.RWMol:
    for a in rw.GetAtoms():
        if a.GetFormalCharge() == 0 and a.GetSymbol() in lx.VALENCE:
            a.SetNumExplicitHs(0)
            a.SetNoImplicit(False)
    return rw


def from_smiles(smiles: str) -> Chem.RWMol:
    mol = Chem.MolFromSmiles(smiles)
    if mol is None:
        raise BuildError(f"internal group {smiles} is not valid")
    rw = Chem.RWMol(mol)
    Chem.Kekulize(rw, clearAromaticFlags=True)
    return reset_h(rw)


def valence(mol: Chem.RWMol, idx: int) -> int:
    a = mol.GetAtomWithIdx(idx)
    sym = a.GetSymbol()
    if sym == "S":
        oxo = sum(1 for b in a.GetBonds() if b.GetBondType() == Chem.BondType.DOUBLE and b.GetOtherAtom(a).GetSymbol() == "O")
        return 2 + 2 * oxo
    v = lx.VALENCE.get(sym, 0)
    if sym == "N" and a.GetFormalCharge() == 1:
        return 4
    return v


def free(mol: Chem.RWMol, idx: int) -> int:
    a = mol.GetAtomWithIdx(idx)
    used = sum(int(b.GetBondTypeAsDouble()) for b in a.GetBonds())
    return valence(mol, idx) - used - a.GetNumExplicitHs()


def graft(host: Frag, at: int, guest: Frag, order: int) -> int:
    if guest.attach is None:
        raise BuildError(f"{guest.label} has no attachment point")
    if free(host.mol, at) < order:
        raise BuildError(f"there is no room for {guest.label} at {host.where(at)}")
    if free(guest.mol, guest.attach) < order:
        raise BuildError(f"{guest.label} cannot bond there")
    off = host.mol.GetNumAtoms()
    host.mol.InsertMol(guest.mol)
    host.mol.AddBond(at, off + guest.attach, BOND[order])
    host.assumed.extend(a for a in guest.assumed if a not in host.assumed)
    return off


def atom_frag(smiles: str, label: str, order: int = 1) -> Frag:
    return Frag(from_smiles(smiles), {}, [0], label, attach=0, order=order)


def chain(n: int, cyclo: bool, label: str) -> Frag:
    if n > lx.MAX_CHAIN:
        raise BuildError(f"chains longer than {lx.MAX_CHAIN} carbons are not read yet")
    if cyclo and n < 3:
        raise BuildError(f"{label} is too small to be a ring")
    rw = Chem.RWMol()
    for _ in range(n):
        rw.AddAtom(Chem.Atom(6))
    for k in range(n - 1):
        rw.AddBond(k, k + 1, Chem.BondType.SINGLE)
    if cyclo:
        rw.AddBond(n - 1, 0, Chem.BondType.SINGLE)
    return Frag(rw, {str(k + 1): k for k in range(n)}, list(range(n)), label, chain=not cyclo, cyclo=cyclo, size=n)


def ring_frag(rid: str, indicated: str | None) -> Frag:
    t = rings.template(rid)
    want = t.ring.indicated.lower()
    if indicated and indicated != want:
        raise BuildError(f"{indicated.upper()}-{rid} is a tautomer FormChem does not draw from a name yet")
    rw = reset_h(Chem.RWMol(t.kekule))
    locs = {loc.lower(): i for i, loc in enumerate(t.ring.locants)}
    return Frag(rw, locs, list(range(rw.GetNumAtoms())), t.ring.name, size=rw.GetNumAtoms())


def _ranks(f: Frag) -> list[int] | None:
    try:
        m = f.mol.GetMol()
        m = Chem.Mol(m)
        Chem.SanitizeMol(m)
        return list(Chem.CanonicalRankAtoms(m, breakTies=False))
    except Exception:
        return None


def _ambiguous(f: Frag, candidates: list[int], count: int, order: int) -> bool:
    if len(candidates) <= 1:
        return False
    if sum(free(f.mol, c) // order for c in candidates) == count:
        return False
    ranks = _ranks(f)
    if ranks is None:
        return True
    return count != 1 or len({ranks[c] for c in candidates}) > 1


def _loc(f: Frag, loc: str) -> int:
    if loc not in f.locs:
        raise BuildError(f"locant {loc.upper() if loc[0].isalpha() else loc} is not a position of {f.label}")
    return f.locs[loc]


def apply_unsat(f: Frag, items: list[Unsat]) -> list[Unsat]:
    pending = []
    for u in items:
        if u.locants is None:
            pending.append(u)
            continue
        for loc in u.locants:
            if not loc.isdigit():
                raise BuildError(f"{loc} is not a chain position")
            k = int(loc)
            a = _loc(f, loc)
            if k < f.size:
                b = f.locs[str(k + 1)]
            elif f.cyclo and k == f.size:
                b = f.locs["1"]
            else:
                raise BuildError(f"a multiple bond cannot start at position {k} of {f.label}")
            bond = f.mol.GetBondBetweenAtoms(a, b)
            if bond is None or bond.GetBondType() != Chem.BondType.SINGLE:
                raise BuildError(f"position {k} of {f.label} cannot carry that multiple bond")
            if free(f.mol, a) < u.order - 1 or free(f.mol, b) < u.order - 1:
                raise BuildError(f"there is no room for a multiple bond at position {k} of {f.label}")
            bond.SetBondType(BOND[u.order])
    return pending


def default_unsat(f: Frag, pending: list[Unsat]) -> None:
    for u in pending:
        pairs = [(f.locs[str(k)], f.locs[str(k + 1)]) for k in range(1, f.size)]
        if f.cyclo:
            pairs.append((f.locs[str(f.size)], f.locs["1"]))
        busy = set(f.suffix_atoms)
        for b in f.mol.GetBonds():
            if b.GetBondType() != Chem.BondType.SINGLE:
                busy.update((b.GetBeginAtomIdx(), b.GetEndAtomIdx()))
        feasible = [(a, b) for a, b in pairs if a not in busy and b not in busy and free(f.mol, a) >= u.order - 1 and free(f.mol, b) >= u.order - 1]
        chosen, used = [], set()
        for a, b in feasible:
            if a in used or b in used:
                continue
            chosen.append((a, b))
            used.update((a, b))
            if len(chosen) == u.count:
                break
        if len(chosen) < u.count:
            raise BuildError(f"there is no room for the multiple bonds of {f.label}")
        ranks = _ranks(f)
        classes = {tuple(sorted((ranks[a], ranks[b]))) for a, b in feasible} if ranks else set(feasible)
        if not (u.count == 1 and len(classes) == 1) and not (f.cyclo and u.count == 1):
            f.assumed.append(f"the multiple bond positions of {f.label} were not given; drawn at the lowest positions")
        for a, b in chosen:
            f.mol.GetBondBetweenAtoms(a, b).SetBondType(BOND[u.order])


def _terminal(f: Frag, idx: int) -> bool:
    return f.chain and (f.size == 1 or idx in (f.locs["1"], f.locs[str(f.size)]))


def apply_suffix(f: Frag, word: str, locants: list[str] | None, count: int) -> None:
    sx = lx.SUFFIXES[word]
    need = sum(o for _, o in sx.groups)
    if sx.terminal and not f.chain:
        raise BuildError(f"-{word} needs an open chain; on a ring the suffix is carbaldehyde, carboxylic acid, carbonitrile or carboxamide")
    if locants is not None:
        targets = [_loc(f, loc) for loc in locants]
    elif sx.terminal:
        if count > 2:
            raise BuildError(f"a chain has only two ends for -{word}")
        targets = [f.locs["1"]] if count == 1 else [f.locs["1"], f.locs[str(f.size)]]
        if count == 2 and f.size < 2:
            raise BuildError(f"{f.label} is too short for two -{word} groups")
    else:
        candidates = [i for i in f.numbered if free(f.mol, i) >= need and not (sx.not_terminal and _terminal(f, i) and f.size > 1)]
        if len(candidates) < count:
            candidates = [i for i in f.numbered if free(f.mol, i) >= need]
        if len(candidates) < count:
            raise BuildError(f"there is no room for -{word} on {f.label}")
        targets = candidates[:count]
        if count < len(candidates) and _ambiguous(f, candidates, count, need):
            f.assumed.append(f"the position of -{word} on {f.label} was not given; drawn at the lowest position")
    for t in targets:
        if sx.terminal and not _terminal(f, t):
            raise BuildError(f"-{word} must be at the end of the chain, not at {f.where(t)}")
        if sx.not_terminal:
            f.ketones.append(t)
        if free(f.mol, t) < need:
            raise BuildError(f"there is no room for -{word} at {f.where(t)}")
    n_atoms = []
    for t in targets:
        for gi, (smi, order) in enumerate(sx.groups):
            off = graft(f, t, atom_frag(smi, f"-{word}", order), order)
            if sx.n_atom and sx.n_atom[0] == gi:
                n_atoms.append(off + sx.n_atom[1])
            if sx.ester_atom and sx.ester_atom[0] == gi:
                f.ester.append(off + sx.ester_atom[1])
        f.suffix_atoms.append(t)
    for k, idx in enumerate(n_atoms):
        f.locs["n" + "'" * k] = idx
    if len(targets) == 1:
        f.principal = targets[0]


def _positions(f: Frag, p: Prefix, order: int) -> tuple[list[int], bool]:
    if p.locants is not None:
        return [_loc(f, loc) for loc in p.locants], False
    if p.omp is not None:
        if f.label != "benzene":
            raise BuildError("ortho, meta and para need a benzene ring")
        first = f.principal if f.principal is not None else f.locs["1"]
        ring_order = [f.locs[str(k)] for k in range(1, 7)]
        start = ring_order.index(first)
        rel = ring_order[(start + p.omp - 1) % 6]
        if p.count == 2:
            return [first, rel], False
        if f.principal is None:
            raise BuildError("ortho, meta or para with a single group needs a parent such as phenol, aniline or toluene")
        return [rel], False
    candidates = [i for i in f.numbered if free(f.mol, i) >= order]
    if not candidates:
        raise BuildError(f"there is no room for {_label(p.sub)} on {f.label}")
    out, budget = [], {c: free(f.mol, c) // order for c in candidates}
    while len(out) < p.count:
        progressed = False
        for c in candidates:
            if budget[c] > 0 and len(out) < p.count:
                out.append(c)
                budget[c] -= 1
                progressed = True
        if not progressed:
            raise BuildError(f"there is no room for {p.count} {_label(p.sub)} groups on {f.label}")
    return out, _ambiguous(f, candidates, p.count, order)


def apply_prefixes(f: Frag, prefixes: list[Prefix]) -> None:
    ordered = [p for p in prefixes if p.locants is not None] + [p for p in prefixes if p.locants is None and p.omp is not None] + \
              [p for p in prefixes if p.locants is None and p.omp is None]
    for p in ordered:
        probe = build_sub(p.sub)
        positions, unsure = _positions(f, p, probe.order)
        if unsure:
            f.assumed.append(f"the position of {_label(p.sub)} on {f.label} was not given; drawn at the lowest free position")
        for k, at in enumerate(positions):
            guest = probe if k == 0 else build_sub(p.sub)
            graft(f, at, guest, guest.order)


def _label(sub: Sub) -> str:
    if sub.kind == "chain":
        return sub.key + ("oxy" if sub.oxy else "yl")
    return sub.key


def build_sub(sub: Sub) -> Frag:
    if sub.kind == "group":
        g = lx.GROUPS[sub.key]
        locs = g.locant_map()
        numbered = list(g.prefixable) or sorted({v for k, v in locs.items() if k.isdigit()} - {0})
        f = Frag(from_smiles(g.smiles), locs, numbered, sub.key, attach=0, order=g.order)
        if sub.prefixes and not numbered:
            raise BuildError(f"{sub.key} cannot carry substituents")
    elif sub.kind == "chain":
        f = chain(lx.STEMS[sub.key], sub.cyclo, ("cyclo" if sub.cyclo else "") + sub.key + "yl")
        pending = apply_unsat(f, sub.unsat)
        f.attach = _loc(f, sub.attach or "1")
        if sub.acyl:
            if f.attach != f.locs["1"]:
                raise BuildError("an acyl group is attached at its carbonyl carbon")
            graft(f, f.attach, atom_frag("O", "oxo", 2), 2)
            f.suffix_atoms.append(f.attach)
        default_unsat(f, pending)
        f.order = sub.order
    else:
        f = ring_frag(sub.key, sub.indicated)
        f.label = rings.RINGS[sub.key].stem + "yl"
        if sub.attach is None:
            candidates = [i for i in f.numbered if free(f.mol, i) >= sub.order]
            if not candidates:
                raise BuildError(f"{f.label} has no free position")
            f.attach = candidates[0]
            if _ambiguous(f, candidates, 1, sub.order):
                f.assumed.append(f"the attachment position of {f.label} was not given; position {f.where(f.attach).split()[1]} assumed")
        else:
            f.attach = _loc(f, sub.attach)
        f.order = sub.order
    if sub.oxy:
        off = f.mol.AddAtom(Chem.Atom(8))
        f.mol.AddBond(f.attach, off, Chem.BondType.SINGLE)
        f.attach = off
    apply_prefixes(f, sub.prefixes)
    if free(f.mol, f.attach) < f.order:
        raise BuildError(f"{f.label} has no room left to attach")
    return f


def build_parent(p: Parent) -> Frag:
    lead = list(p.lead or [])

    def take(n: int) -> list[str] | None:
        if len(lead) < n:
            return None
        got = lead[:n]
        del lead[:n]
        return got

    if p.kind == "retained":
        r = lx.RETAINED[p.key]
        f = ring_frag("benzene", None) if r.base == "benzene" else chain(r.size, False, p.key)
        f.label = r.base if r.base == "benzene" else p.key
        if r.suffix:
            apply_suffix(f, r.suffix, ["1"], 1)
        if r.prefix:
            graft(f, f.locs["1"], build_sub(Sub("chain", "meth", size=1, oxy=r.prefix == "methoxy")), 1)
            f.principal = f.locs["1"]
        return f
    if p.kind == "amine":
        return Frag(from_smiles("N"), {"n": 0}, [0], "amine")
    if p.kind == "ring":
        f = ring_frag(p.key, p.indicated)
        pending = []
    else:
        f = chain(p.size, p.cyclo, ("cyclo" if p.cyclo else "") + p.key + "ane")
        unsat = [Unsat(take(u.count) if u.locants is None and lead else u.locants, u.count, u.order) for u in p.unsat]
        pending = apply_unsat(f, unsat)
    if p.suffix:
        locants = p.suffix_locants
        if locants is None and lead:
            locants = take(p.suffix_count)
        apply_suffix(f, p.suffix, locants, p.suffix_count)
    if lead:
        raise BuildError(f"the locants {','.join(lead)} before {f.label} are not used")
    default_unsat(f, pending)
    return f


def _words(tree: Tree) -> list[Frag]:
    out = []
    for w in tree.words:
        for _ in range(w.count):
            g = build_sub(w.sub)
            if g.order != 1:
                raise BuildError(f"{_label(w.sub)} cannot stand as a separate word")
            out.append(g)
    return out


def build(tree: Tree) -> Built:
    if tree.form == "class":
        smiles, n = lx.CLASS_WORDS[tree.cls]
        f = atom_frag(smiles, tree.cls)
        f.label = tree.cls
        subs = _words(tree)
        if len(subs) != n and not (tree.cls == "amine" and 1 <= len(subs) <= 3):
            raise BuildError(f"\"{tree.cls}\" needs {n} group{'s' if n > 1 else ''} before it, the name gives {len(subs)}")
        for g in subs:
            graft(f, 0, g, 1)
        assumed = list(f.assumed)
    else:
        main = tree.main
        f = build_parent(main.parent)
        apply_prefixes(f, main.prefixes)
        if tree.form == "ester":
            subs = _words(tree)
            if len(subs) != len(f.ester):
                raise BuildError(f"the name gives {len(subs)} alkyl group{'s' if len(subs) != 1 else ''} for {len(f.ester)} ester position{'s' if len(f.ester) != 1 else ''}")
            for at, g in zip(list(f.ester), subs):
                graft(f, at, g, 1)
        elif tree.form == "salt":
            for at in f.ester:
                atom = f.mol.GetAtomWithIdx(at)
                atom.SetFormalCharge(-1)
                atom.SetNoImplicit(True)
                atom.SetNumExplicitHs(0)
                f.mol.InsertMol(Chem.MolFromSmiles(lx.CATIONS[tree.cation]))
        assumed = list(f.assumed)
    mol = f.mol.GetMol()
    try:
        Chem.SanitizeMol(mol)
    except Exception as exc:
        raise BuildError(f"the structure it describes is not valid ({str(exc).splitlines()[0]})") from None
    for k in f.ketones:
        if mol.GetAtomWithIdx(k).GetTotalNumHs():
            raise BuildError(f"-one at {f.where(k)} would be an aldehyde; an aldehyde is named with -al")
    return Built(mol, dict(f.locs), assumed, f.label)
