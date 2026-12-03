import re
from dataclasses import dataclass, field

from rdkit import Chem
from rdkit.Chem import rdCIPLabeler

from app.services.names import lexicon as lx
from app.services.names import rings

MAX_ATOMS = 80
RANK = {"acid": 100, "ester": 90, "amide": 80, "nitrile": 70, "aldehyde": 60, "ketone": 50, "alcohol": 40, "thiol": 35, "amine": 30}
CHAIN_IN = {"acid", "ester", "amide", "nitrile", "aldehyde"}
SUFFIX_CHAIN = {"acid": "oic acid", "ester": "oate", "amide": "amide", "nitrile": "nitrile", "aldehyde": "al",
                "ketone": "one", "alcohol": "ol", "thiol": "thiol", "amine": "amine"}
SUFFIX_RING = {"acid": "carboxylic acid", "ester": "carboxylate", "amide": "carboxamide", "nitrile": "carbonitrile",
               "aldehyde": "carbaldehyde", "ketone": "one", "alcohol": "ol", "thiol": "thiol", "amine": "amine"}
BENZENE_RETAINED = {"alcohol": "phenol", "amine": "aniline", "acid": "benzoic acid", "aldehyde": "benzaldehyde",
                    "nitrile": "benzonitrile", "amide": "benzamide", "ester": "benzoate"}
C1_RETAINED = {"acid": "formic acid", "amide": "formamide", "aldehyde": "formaldehyde", "ester": "formate"}
C2_RETAINED = {"acid": "acetic acid", "amide": "acetamide", "aldehyde": "acetaldehyde", "ester": "acetate", "nitrile": "acetonitrile"}
SHORT_OXY = {"methyl": "methoxy", "ethyl": "ethoxy", "propyl": "propoxy", "butyl": "butoxy", "phenyl": "phenoxy", "tert-butyl": "tert-butoxy"}
VOWELS = "aeiouy"
SINGLE, DOUBLE, TRIPLE = Chem.BondType.SINGLE, Chem.BondType.DOUBLE, Chem.BondType.TRIPLE
ORDER = {SINGLE: 1, DOUBLE: 2, TRIPLE: 3}


class Unsupported(ValueError):
    pass


def loc_key(loc: str) -> tuple:
    m = re.fullmatch(r"(\d+)([a-z]*)('*)", loc)
    if m:
        return (0, int(m.group(1)), m.group(2), m.group(3))
    return (1, 0, loc, "")


def wrap(text: str) -> str:
    if "[" in text:
        return "{" + text + "}"
    if "(" in text:
        return "[" + text + "]"
    return "(" + text + ")"


@dataclass(frozen=True)
class Sub:
    text: str
    compound: bool = False

    def key(self) -> str:
        s = re.sub(r"^[^a-z]+", "", self.text)
        for italic in ("tert-", "sec-"):
            if s.startswith(italic):
                s = s[len(italic):]
        return re.sub(r"[^a-z]", "", s.lower())


@dataclass
class Group:
    kind: str
    c: int
    atoms: set[int]
    anchors: list[int]
    hetero: int | None = None


@dataclass
class Parent:
    kind: str
    atoms: list[int]
    numberings: list[dict[int, str]]
    rid: str | None = None


@dataclass
class Choice:
    key: tuple
    text: str
    extra: dict = field(default_factory=dict)


def assemble(items: list[tuple[str | None, Sub]]) -> str:
    groups: dict[str, list[str | None]] = {}
    meta: dict[str, Sub] = {}
    for loc, sub in items:
        groups.setdefault(sub.text, []).append(loc)
        meta[sub.text] = sub
    parts = []
    for text in sorted(groups, key=lambda t: (meta[t].key(), t)):
        locs = groups[text]
        n = len(locs)
        sub = meta[text]
        if sub.compound:
            if n > 1 and n not in lx.BIS_OF:
                raise Unsupported("too many identical substituents")
            body, mult = wrap(text), (lx.BIS_OF[n] if n > 1 else "")
        else:
            if n > 1 and n not in lx.MULT_OF:
                raise Unsupported("too many identical substituents")
            body, mult = text, (lx.MULT_OF[n] if n > 1 else "")
        shown = [l for l in locs if l is not None]
        if shown and len(shown) != n:
            raise Unsupported("mixed locants")
        head = ",".join(sorted(shown, key=loc_key)) + "-" if shown else ""
        parts.append((head, f"{head}{mult}{body}"))
    out = ""
    for k, (head, text) in enumerate(parts):
        if k and (head or parts[k - 1][0]):
            out += "-"
        out += text
    return out


class Namer:
    def __init__(self, mol: Chem.Mol):
        self.mol = mol
        self.n = mol.GetNumAtoms()
        self.ring_atoms = {a.GetIdx() for a in mol.GetAtoms() if a.IsInRing()}
        self.systems = self._systems()
        self.system_of = {a: k for k, s in enumerate(self.systems) for a in s}
        self.matched: dict[int, Parent | None] = {}

    def atom(self, i: int) -> Chem.Atom:
        return self.mol.GetAtomWithIdx(i)

    def order(self, a: int, b: int) -> int:
        bond = self.mol.GetBondBetweenAtoms(a, b)
        if bond is None:
            raise Unsupported("internal: no bond")
        if bond.GetIsAromatic():
            return 1
        if bond.GetBondType() not in ORDER:
            raise Unsupported("unusual bond types are not named yet")
        return ORDER[bond.GetBondType()]

    def nbrs(self, i: int) -> list[int]:
        return [n.GetIdx() for n in self.atom(i).GetNeighbors()]

    def _systems(self) -> list[set[int]]:
        out: list[set[int]] = []
        for r in self.mol.GetRingInfo().AtomRings():
            s = set(r)
            hit = [x for x in out if x & s]
            for x in hit:
                s |= x
                out.remove(x)
            out.append(s)
        return out

    def ring_parent(self, k: int) -> Parent:
        if k in self.matched:
            found = self.matched[k]
            if found is None:
                raise Unsupported("a ring system FormChem cannot name yet")
            return found
        atoms = self.systems[k]
        found = self._template(atoms) or self._cyclo(atoms)
        self.matched[k] = found
        if found is None:
            raise Unsupported("a ring system FormChem cannot name yet")
        return found

    def _template(self, atoms: set[int]) -> Parent | None:
        inner = sum(1 for b in self.mol.GetBonds() if b.GetBeginAtomIdx() in atoms and b.GetEndAtomIdx() in atoms)
        for rid in rings.RINGS:
            t = rings.template(rid)
            if t.mol.GetNumAtoms() != len(atoms) or t.mol.GetNumBonds() != inner:
                continue
            good = []
            for m in self.mol.GetSubstructMatches(t.mol, uniquify=False, useChirality=False, maxMatches=2000):
                if set(m) != atoms:
                    continue
                ok = True
                for ti, mi in enumerate(m):
                    ta, ma = t.mol.GetAtomWithIdx(ti), self.atom(mi)
                    if ta.GetIsAromatic() != ma.GetIsAromatic() or ta.GetFormalCharge() != ma.GetFormalCharge():
                        ok = False
                    elif ta.GetSymbol() == "N" and ta.GetIsAromatic():
                        if ti in t.indicated_atoms:
                            ok = ok and (ma.GetTotalNumHs() > 0 or ma.GetDegree() == 3)
                        else:
                            ok = ok and ma.GetTotalNumHs() == 0 and ma.GetDegree() == 2
                if ok:
                    good.append({mi: t.ring.locants[ti] for ti, mi in enumerate(m)})
            if good:
                for a in atoms:
                    if self.atom(a).GetIsAromatic():
                        for b in self.atom(a).GetBonds():
                            if b.GetBondType() == DOUBLE and b.GetOtherAtomIdx(a) not in atoms:
                                raise Unsupported("aromatic rings with exocyclic double bonds (such as pyridones) are not named yet")
                return Parent("ring", sorted(atoms), good, rid)
        return None

    def _cyclo(self, atoms: set[int]) -> Parent | None:
        ri = [r for r in self.mol.GetRingInfo().AtomRings() if set(r) == atoms]
        if len(ri) != 1 or not 3 <= len(atoms) <= lx.MAX_CHAIN:
            return None
        if any(self.atom(a).GetSymbol() != "C" or self.atom(a).GetIsAromatic() for a in atoms):
            return None
        cyc = list(ri[0])
        n = len(cyc)
        nums = []
        for start in range(n):
            for step in (1, -1):
                nums.append({cyc[(start + step * k) % n]: str(k + 1) for k in range(n)})
        return Parent("cyclo", cyc, nums)

    def groups(self) -> list[Group]:
        out = []
        for a in self.mol.GetAtoms():
            i = a.GetIdx()
            sym = a.GetSymbol()
            if sym == "C" and not a.IsInRing():
                dO = [n.GetIdx() for n in a.GetNeighbors() if n.GetSymbol() == "O" and self.order(i, n.GetIdx()) == 2 and n.GetDegree() == 1]
                tN = [n.GetIdx() for n in a.GetNeighbors() if n.GetSymbol() == "N" and self.order(i, n.GetIdx()) == 3]
                carbons = [n.GetIdx() for n in a.GetNeighbors() if n.GetSymbol() == "C"]
                if tN and a.GetDegree() <= 2:
                    out.append(Group("nitrile", i, {i, tN[0]}, carbons))
                    continue
                if len(dO) != 1:
                    continue
                single = [n for n in a.GetNeighbors() if n.GetIdx() != dO[0]]
                hetero = [n for n in single if n.GetSymbol() != "C"]
                if len(hetero) == 1 and len(single) <= 2:
                    h = hetero[0]
                    if h.GetSymbol() == "O" and h.GetFormalCharge() == 0 and h.GetDegree() == 1:
                        out.append(Group("acid", i, {i, dO[0], h.GetIdx()}, carbons, h.GetIdx()))
                    elif h.GetSymbol() == "O" and h.GetDegree() == 2 and not h.IsInRing():
                        r = [n.GetIdx() for n in h.GetNeighbors() if n.GetIdx() != i][0]
                        if self.atom(r).GetSymbol() == "C":
                            out.append(Group("ester", i, {i, dO[0], h.GetIdx()}, carbons, h.GetIdx()))
                    elif h.GetSymbol() == "N" and not h.IsInRing() and h.GetFormalCharge() == 0 and all(self.order(h.GetIdx(), x) == 1 for x in self.nbrs(h.GetIdx())):
                        out.append(Group("amide", i, {i, dO[0], h.GetIdx()}, carbons, h.GetIdx()))
                elif not hetero and len(carbons) <= 1 and a.GetTotalNumHs() >= 1:
                    out.append(Group("aldehyde", i, {i, dO[0]}, carbons))
            if sym == "C" and len([n for n in a.GetNeighbors() if n.GetSymbol() == "C"]) == 2 and a.GetDegree() == 3:
                dO = [n.GetIdx() for n in a.GetNeighbors() if n.GetSymbol() == "O" and self.order(i, n.GetIdx()) == 2 and n.GetDegree() == 1]
                if dO and not a.GetIsAromatic():
                    out.append(Group("ketone", i, {dO[0]}, [i]))
            if sym in ("O", "S") and a.GetDegree() == 1 and a.GetTotalNumHs() == 1 and a.GetFormalCharge() == 0:
                c = a.GetNeighbors()[0]
                if c.GetSymbol() == "C" and self.order(i, c.GetIdx()) == 1 and not any(g.hetero == i for g in out) and not self._carbonyl(c.GetIdx()):
                    out.append(Group("alcohol" if sym == "O" else "thiol", c.GetIdx(), {i}, [c.GetIdx()], i))
        for a in self.mol.GetAtoms():
            i = a.GetIdx()
            if a.GetSymbol() == "N" and not a.IsInRing() and a.GetFormalCharge() == 0 and not a.GetIsAromatic():
                if any(i in g.atoms for g in out):
                    continue
                ns = a.GetNeighbors()
                if all(n.GetSymbol() == "C" and self.order(i, n.GetIdx()) == 1 and not self._carbonyl(n.GetIdx()) for n in ns) and ns:
                    out.append(Group("amine", -1, {i}, [n.GetIdx() for n in ns], i))
        return out

    def _carbonyl(self, c: int) -> bool:
        return any(n.GetSymbol() in ("O", "S", "N") and self.order(c, n.GetIdx()) >= 2 for n in self.atom(c).GetNeighbors())

    def sub_name(self, b: int, a: int, order: int, seen: frozenset = frozenset()) -> Sub:
        atom = self.atom(b)
        sym = atom.GetSymbol()
        others = [x for x in self.nbrs(b) if x != a]
        seen = seen | {a}
        if atom.GetIsotope() or atom.GetNumRadicalElectrons():
            raise Unsupported("isotopes and radicals are not named yet")
        if sym in lx.HALO:
            if order == 1 and not others:
                return Sub(lx.HALO[sym])
            raise Unsupported("hypervalent halogens are not named")
        if sym == "N" and atom.GetFormalCharge() == 1:
            ox = [self.atom(x) for x in others]
            if order == 1 and len(ox) == 2 and sorted((o.GetSymbol(), o.GetFormalCharge(), o.GetDegree()) for o in ox) == [("O", -1, 1), ("O", 0, 1)]:
                return Sub("nitro")
            raise Unsupported("charged nitrogen groups other than nitro are not named yet")
        if atom.GetFormalCharge():
            raise Unsupported("charged atoms are not named yet")
        if sym == "O":
            if order == 2 and self.atom(a).GetSymbol() != "C":
                raise Unsupported("oxides of sulfur, nitrogen and phosphorus are not named yet")
            if order == 2 and not others:
                return Sub("oxo")
            if order == 1 and not others:
                return Sub("hydroxy")
            if order == 1 and len(others) == 1 and self.order(b, others[0]) == 1:
                inner = self.sub_name(others[0], b, 1, seen)
                return self._oxy(inner)
            raise Unsupported("this oxygen group is not named yet")
        if sym == "S":
            if order == 2 and not others:
                return Sub("thioxo")
            if order == 1 and not others:
                return Sub("sulfanyl")
            if order == 1 and len(others) == 1 and self.order(b, others[0]) == 1:
                inner = self.sub_name(others[0], b, 1, seen)
                return Sub(f"({inner.text})sulfanyl" if inner.compound else f"{inner.text}sulfanyl", True)
            raise Unsupported("sulfoxides, sulfones and other sulfur groups are not named yet")
        if sym == "N":
            if atom.IsInRing():
                return self.ring_sub(b, a, order, seen)
            if order != 1 or any(self.order(b, x) != 1 for x in others):
                raise Unsupported("imines, azo and similar nitrogen groups are not named yet")
            subs = [(None, self.sub_name(x, b, 1, seen)) for x in others]
            if not subs:
                return Sub("amino")
            return Sub(assemble(subs) + "amino", True)
        if sym != "C":
            raise Unsupported(f"{sym} is not named yet")
        if atom.IsInRing():
            return self.ring_sub(b, a, order, seen)
        return self.carbon_sub(b, a, order, seen)

    def _oxy(self, inner: Sub) -> Sub:
        if inner.text in SHORT_OXY:
            return Sub(SHORT_OXY[inner.text])
        m = re.fullmatch(r"(.+)(meth|eth|prop|but)yl", inner.text)
        if m and inner.compound:
            return Sub(f"{m.group(1)}{m.group(2)}oxy", True)
        if inner.compound and inner.text.endswith("phenyl") and not inner.text.endswith("-phenyl"):
            return Sub(inner.text[:-6] + "phenoxy", True)
        return Sub(f"{wrap(inner.text)}oxy" if inner.compound else f"{inner.text}oxy", True)

    def _special_carbon(self, c: int, a: int) -> Sub | None:
        atom = self.atom(c)
        others = [x for x in self.nbrs(c) if x != a]
        dO = [x for x in others if self.atom(x).GetSymbol() == "O" and self.order(c, x) == 2 and self.atom(x).GetDegree() == 1]
        tN = [x for x in others if self.atom(x).GetSymbol() == "N" and self.order(c, x) == 3]
        if tN and len(others) == 1:
            return Sub("cyano")
        if len(dO) != 1:
            return None
        rest = [x for x in others if x != dO[0]]
        if not rest:
            return Sub("formyl") if atom.GetTotalNumHs() == 1 else None
        if len(rest) != 1:
            return None
        r = self.atom(rest[0])
        if r.GetSymbol() == "O" and r.GetDegree() == 1:
            return Sub("carboxy")
        if r.GetSymbol() == "N" and r.GetDegree() == 1:
            return Sub("carbamoyl")
        if r.GetSymbol() == "O" and r.GetDegree() == 2:
            inner = self.sub_name(rest[0], c, 1)
            plain = re.fullmatch(r"[a-z]+", inner.text) is not None
            return Sub(f"{inner.text}carbonyl" if plain else f"{wrap(inner.text)}carbonyl", True)
        return None

    def _tree(self, start: int, block: set[int]) -> dict[int, list[int]]:
        nodes, stack = {start}, [start]
        while stack:
            x = stack.pop()
            for y in self.nbrs(x):
                if y in nodes or y in block or y in self.ring_atoms or self.atom(y).GetSymbol() != "C":
                    continue
                if self._terminal_special(y) and self._special_carbon(y, x) is not None:
                    continue
                nodes.add(y)
                stack.append(y)
        return {x: [y for y in self.nbrs(x) if y in nodes] for x in nodes}

    def _terminal_special(self, c: int) -> bool:
        carbons = [x for x in self.nbrs(c) if self.atom(x).GetSymbol() == "C"]
        return len(carbons) <= 1

    def _paths_from(self, start: int, adj: dict[int, list[int]]) -> list[list[int]]:
        out = []

        def walk(path: list[int]) -> None:
            out.append(list(path))
            for y in adj.get(path[-1], []):
                if y not in path:
                    path.append(y)
                    walk(path)
                    path.pop()

        walk([start])
        return out

    def carbon_sub(self, b: int, a: int, order: int, seen: frozenset) -> Sub:
        if order == 1:
            special = self._special_carbon(b, a)
            if special is not None:
                return special
        acyl = order == 1 and any(self.atom(x).GetSymbol() == "O" and self.order(b, x) == 2 for x in self.nbrs(b) if x != a)
        adj = self._tree(b, set(seen) | {a})
        best = None
        for path in self._paths_from(b, adj):
            mult = [(path[k], path[k + 1], self.order(path[k], path[k + 1])) for k in range(len(path) - 1)]
            unsat = [(k + 1, o) for k, (_, _, o) in enumerate(mult) if o > 1]
            items = []
            inpath = set(path)
            for k, x in enumerate(path):
                for y in self.nbrs(x):
                    if y in inpath or y == a or (acyl and x == b and self.atom(y).GetSymbol() == "O" and self.order(x, y) == 2):
                        continue
                    items.append((str(k + 1), self.sub_name(y, x, self.order(x, y), seen | inpath)))
            key = (-len(path), -len(unsat), -sum(1 for _, o in unsat if o == 2), [u for u, _ in unsat], -len(items),
                   sorted(loc_key(l) for l, _ in items), [loc_key(l) for l, s in sorted(items, key=lambda t: t[1].key())])
            if best is None or key < best[0]:
                best = (key, path, unsat, items)
        _, path, unsat, items = best
        n = len(path)
        if n > lx.MAX_CHAIN:
            raise Unsupported("substituent chains longer than 20 carbons are not named")
        if n == 1:
            items = [(None, s) for _, s in items]
        stem = lx.STEM_OF[n]
        if acyl:
            if unsat:
                raise Unsupported("unsaturated acyl groups are not named yet")
            if n == 2 and not items:
                return Sub("acetyl")
            if n == 1 and [s.text for _, s in items] == ["phenyl"]:
                return Sub("benzoyl")
            return Sub(assemble(items) + f"{stem}anoyl", bool(items))
        if order > 1:
            if unsat or items:
                raise Unsupported("substituted ylidene groups are not named yet")
            return Sub(f"{stem}ylidene" if order == 2 else f"{stem}ylidyne")
        if not unsat:
            if [l for l, s in items] == ["1"] and items[0][1].text == "methyl" and n <= 19:
                return Sub(f"{lx.STEM_OF[n + 1]}an-2-yl", True)
            if n == 2 and [l for l, s in items] == ["1", "1"] and all(s.text == "methyl" for _, s in items):
                return Sub("tert-butyl")
            return Sub(assemble(items) + f"{stem}yl", bool(items))
        en = [str(k) for k, o in sorted(unsat) if o == 2]
        yn = [str(k) for k, o in sorted(unsat) if o == 3]
        text = stem + ("a" if len(en) > 1 or len(yn) > 1 else "")
        if n == 2:
            text += ("en" if en else "") + ("yn" if yn else "") + "yl"
            return Sub(assemble(items) + text, bool(items))
        if en:
            text += f"-{','.join(en)}-{lx.MULT_OF.get(len(en), '')}en"
        if yn:
            text += f"-{','.join(yn)}-{lx.MULT_OF.get(len(yn), '')}yn"
        return Sub(assemble(items) + text + "-1-yl", True)

    def ring_sub(self, b: int, a: int, order: int, seen: frozenset) -> Sub:
        k = self.system_of[b]
        parent = self.ring_parent(k)
        if order != 1:
            raise Unsupported("ring ylidene groups are not named yet")
        atoms = set(self.systems[k])
        branches = []
        for x in atoms:
            for y in self.nbrs(x):
                if y in atoms or (x == b and y == a):
                    continue
                if y == a:
                    raise Unsupported("rings attached twice are not named yet")
                branches.append((x, self.sub_name(y, x, self.order(x, y), seen | atoms)))
        best = None
        for num in parent.numberings:
            if parent.kind == "cyclo" or parent.rid == "benzene":
                if num[b] != "1":
                    continue
            if parent.kind == "cyclo":
                cyc_unsat = self._ring_unsat(parent, num)
            else:
                cyc_unsat = []
            key = (loc_key(num[b]), [u for u, _ in cyc_unsat], sorted(loc_key(num[x]) for x, _ in branches),
                   [loc_key(num[x]) for x, s in sorted(branches, key=lambda t: t[1].key())])
            if best is None or key < best[0]:
                best = (key, num, cyc_unsat)
        if best is None:
            raise Unsupported("no numbering found for a ring substituent")
        _, num, cyc_unsat = best
        items = [(num[x], s) for x, s in branches]
        pre = assemble(items)
        if parent.kind == "cyclo":
            stem = "cyclo" + lx.STEM_OF[len(parent.atoms)]
            if not cyc_unsat:
                return Sub(f"{pre}{stem}yl", bool(items))
            en = [str(u) for u, o in cyc_unsat if o == 2]
            yn = [str(u) for u, o in cyc_unsat if o == 3]
            text = stem + ("a" if len(en) > 1 or len(yn) > 1 else "")
            if en:
                text += f"-{','.join(en)}-{lx.MULT_OF.get(len(en), '')}en"
            if yn:
                text += f"-{','.join(yn)}-{lx.MULT_OF.get(len(yn), '')}yn"
            return Sub(f"{pre}{text}-1-yl", True)
        ring = rings.RINGS[parent.rid]
        if parent.rid == "benzene":
            return Sub(f"{pre}phenyl", bool(items))
        head = f"{ring.indicated}-" if ring.indicated else ""
        return Sub(f"{pre}{head}{ring.stem}-{num[b]}-yl", True)

    def _ring_unsat(self, parent: Parent, num: dict[int, str]) -> list[tuple[int, int]]:
        out = []
        n = len(parent.atoms)
        inv = {int(v): k for k, v in num.items()}
        for k in range(1, n + 1):
            x, y = inv[k], inv[k % n + 1]
            o = self.order(x, y)
            if o > 1:
                out.append((k, o))
        return out

    def name(self) -> str:
        groups = self.groups()
        principal = max((g.kind for g in groups), key=lambda k: RANK[k], default=None)
        pg = [g for g in groups if g.kind == principal]
        excluded: set[int] = set()
        words: list[Sub] = []
        if principal == "ester":
            for g in pg:
                r = [x for x in self.nbrs(g.hetero) if x != g.c][0]
                side = self._side(r, g.hetero)
                excluded |= side
                words.append(self.sub_name(r, g.hetero, 1))
            if len({w.text for w in words}) != 1:
                raise Unsupported("esters with different alcohol parts are not named yet")
        blocked = set(excluded)
        for g in groups:
            if g.kind in CHAIN_IN and g.kind != principal:
                blocked.add(g.c)
        candidates = self._candidates(pg, principal, blocked)
        if not candidates:
            raise Unsupported("no parent chain or ring found")
        top = max(c[0] for c in candidates)
        finalists = [c for c in candidates if c[0] == top]
        best: Choice | None = None
        for _, parent in finalists:
            choice = self._best_numbering(parent, pg, principal, excluded)
            if best is None or choice.key < best.key:
                best = choice
        text = best.text
        if principal == "ester":
            w = words[0]
            n = len(words)
            if n == 1:
                word = w.text
            elif w.compound:
                word = f"{lx.BIS_OF[n]}({w.text})"
            else:
                word = f"{lx.MULT_OF[n]}{w.text}"
            text = f"{word} {text}"
        return text

    def _side(self, start: int, block: int) -> set[int]:
        seen, stack = {start}, [start]
        while stack:
            x = stack.pop()
            for y in self.nbrs(x):
                if y != block and y not in seen:
                    seen.add(y)
                    stack.append(y)
        if block in seen:
            raise Unsupported("cyclic esters (lactones) are not named yet")
        return seen

    def _on(self, g: Group, parent_atoms: set[int], kind: str) -> bool:
        if g.kind in CHAIN_IN:
            if kind == "chain":
                return g.c in parent_atoms
            return any(x in parent_atoms for x in g.anchors)
        return any(x in parent_atoms for x in g.anchors)

    def _candidates(self, pg: list[Group], principal: str | None, blocked: set[int]) -> list[tuple[tuple, Parent]]:
        out = []
        for k, s in enumerate(self.systems):
            if s & blocked:
                continue
            p = self.ring_parent(k)
            count = sum(1 for g in pg if self._on(g, s, "ring"))
            hetero = [self.atom(a).GetSymbol() for a in s if self.atom(a).GetSymbol() != "C"]
            mult = sum(1 for b in self.mol.GetBonds() if b.GetBeginAtomIdx() in s and b.GetEndAtomIdx() in s and (b.GetIsAromatic() or b.GetBondType() != SINGLE))
            nrings = sum(1 for r in self.mol.GetRingInfo().AtomRings() if set(r) <= s)
            out.append(((count, 1, "N" in hetero, len(hetero), nrings, len(s), mult, 0), p))
        acyclic = [a.GetIdx() for a in self.mol.GetAtoms() if a.GetSymbol() == "C" and not a.IsInRing() and a.GetIdx() not in blocked]
        cset = set(acyclic)
        adj = {a: [y for y in self.nbrs(a) if y in cset] for a in acyclic}
        for s in acyclic:
            for path in self._paths_between(s, adj):
                pset = set(path)
                count = sum(1 for g in pg if self._on(g, pset, "chain"))
                bonds = [self.order(path[i], path[i + 1]) for i in range(len(path) - 1)]
                if len(path) > lx.MAX_CHAIN:
                    continue
                nums = [{x: str(i + 1) for i, x in enumerate(path)}]
                if len(path) > 1:
                    nums.append({x: str(i + 1) for i, x in enumerate(reversed(path))})
                key = (count, 0, False, 0, 0, len(path), sum(1 for o in bonds if o > 1), sum(1 for o in bonds if o == 2))
                out.append((key, Parent("chain", path, nums)))
        return out

    def _paths_between(self, s: int, adj: dict[int, list[int]]) -> list[list[int]]:
        out, prev, order = [], {s: None}, [s]
        for x in order:
            for y in adj[x]:
                if y not in prev:
                    prev[y] = x
                    order.append(y)
        for t in order:
            if t < s:
                continue
            path, x = [], t
            while x is not None:
                path.append(x)
                x = prev[x]
            out.append(path[::-1])
        return out

    def _best_numbering(self, parent: Parent, pg: list[Group], principal: str | None, excluded: set[int]) -> Choice:
        patoms = set(parent.atoms)
        kind = "chain" if parent.kind == "chain" else "ring"
        on = [g for g in pg if self._on(g, patoms, kind)]
        absorbed: set[int] = set(excluded)
        suffix_at: list[int] = []
        nsubs: list[tuple[str, Sub]] = []
        n_groups = 0
        for g in on:
            if g.kind in CHAIN_IN and kind == "chain":
                absorbed |= g.atoms - {g.c}
                suffix_at.append(g.c)
            elif g.kind in CHAIN_IN:
                absorbed |= g.atoms
                suffix_at.append(next(x for x in g.anchors if x in patoms))
            elif g.kind == "amine":
                absorbed |= g.atoms
                anchor = next(x for x in g.anchors if x in patoms)
                suffix_at.append(anchor)
            else:
                absorbed |= g.atoms
                suffix_at.append(g.anchors[0])
            if g.kind in ("amine", "amide") and g.hetero is not None:
                skip = {g.c} if g.kind == "amide" else {suffix_at[-1]}
                extra = [x for x in self.nbrs(g.hetero) if x not in skip]
                if extra:
                    n_groups += 1
                    for x in extra:
                        nsubs.append(("N", self.sub_name(x, g.hetero, 1, frozenset(patoms | absorbed))))
        if n_groups > 1:
            raise Unsupported("substituents on more than one amine or amide nitrogen are not named yet")
        branches = []
        for x in parent.atoms:
            for y in self.nbrs(x):
                if y in patoms or y in absorbed:
                    continue
                branches.append((x, self.sub_name(y, x, self.order(x, y), frozenset(patoms | absorbed))))
        labels_a, labels_b = self._stereo()
        for a, d in labels_a.items():
            if a not in patoms:
                raise Unsupported("stereocentres outside the parent chain or ring are not named yet")
        for (x, y), d in labels_b.items():
            if x not in patoms or y not in patoms:
                raise Unsupported("double bond geometry outside the parent chain is not named yet")
        best: Choice | None = None
        for num in parent.numberings:
            if parent.kind == "chain":
                unsat = [(min(int(num[parent.atoms[i]]), int(num[parent.atoms[i + 1]])), self.order(parent.atoms[i], parent.atoms[i + 1]))
                         for i in range(len(parent.atoms) - 1) if self.order(parent.atoms[i], parent.atoms[i + 1]) > 1]
            elif parent.kind == "cyclo":
                unsat = self._ring_unsat(parent, num)
            else:
                unsat = []
            items = [(num[x], s) for x, s in branches]
            key = (sorted(loc_key(num[x]) for x in suffix_at), sorted(u for u, _ in unsat), sorted(u for u, o in unsat if o == 2),
                   -len(items), sorted(loc_key(l) for l, _ in items), [loc_key(l) for l, s in sorted(items, key=lambda t: t[1].key())])
            if best is None or key < best.key:
                best = Choice(key, "", {"num": num, "unsat": unsat, "items": items})
        num, unsat, items = best.extra["num"], best.extra["unsat"], best.extra["items"]
        text = self._compose(parent, num, unsat, items, nsubs, suffix_at, principal if on else None)
        stereo = self._stereo_text(num, labels_a, labels_b)
        return Choice((best.key[0], best.key[1], best.key[2], best.key[3], best.key[4], best.key[5], text), stereo + text)

    def _stereo(self) -> tuple[dict[int, str], dict[tuple[int, int], str]]:
        m = Chem.Mol(self.mol)
        rdCIPLabeler.AssignCIPLabels(m)
        atoms = {}
        for a in m.GetAtoms():
            if a.HasProp("_CIPCode"):
                code = a.GetProp("_CIPCode")
                if code not in ("R", "S"):
                    raise Unsupported("pseudo-asymmetric centres are not named yet")
                atoms[a.GetIdx()] = code
        bonds = {}
        for b in m.GetBonds():
            if b.HasProp("_CIPCode"):
                code = b.GetProp("_CIPCode")
                if code not in ("E", "Z"):
                    raise Unsupported("this double bond geometry is not named yet")
                bonds[(b.GetBeginAtomIdx(), b.GetEndAtomIdx())] = code
        return atoms, bonds

    def _stereo_text(self, num: dict[int, str], atoms: dict[int, str], bonds: dict[tuple[int, int], str]) -> str:
        items = [(num[a], d) for a, d in atoms.items()]
        for (x, y), d in bonds.items():
            items.append((min(num[x], num[y], key=loc_key), d))
        if not items:
            return ""
        items.sort(key=lambda t: loc_key(t[0]))
        return "(" + ",".join(f"{l}{d}" for l, d in items) + ")-"

    def _compose(self, parent: Parent, num: dict[int, str], unsat: list[tuple[int, int]], items: list[tuple[str, Sub]],
                 nsubs: list[tuple[str, Sub]], suffix_at: list[int], principal: str | None) -> str:
        n_suffix = len(suffix_at)
        suffix_locs = sorted((num[x] for x in suffix_at), key=loc_key)
        size = len(parent.atoms)
        retained = None
        if principal and parent.kind == "ring" and parent.rid == "benzene" and n_suffix == 1 and principal in BENZENE_RETAINED:
            retained = BENZENE_RETAINED[principal]
        if principal and parent.kind == "chain" and n_suffix == 1 and not unsat:
            if size == 1 and principal in C1_RETAINED:
                retained = C1_RETAINED[principal]
            elif size == 2 and principal in C2_RETAINED:
                retained = C2_RETAINED[principal]
        symmetric = (parent.kind == "ring" and parent.rid == "benzene") or (parent.kind == "cyclo" and not unsat) or (parent.kind == "chain" and size <= 2 and not unsat)
        omit = size == 1 or (symmetric and len(items) + n_suffix == 1) or retained in ("acetic acid", "acetate")
        shown = [(None if omit else l, s) for l, s in items] + list(nsubs)
        prefix = assemble(shown) if shown else ""
        if retained:
            core = retained
        else:
            core = self._parent_text(parent, num, unsat, principal, n_suffix, suffix_locs, omit)
        if prefix and core[0].isdigit():
            return f"{prefix}-{core}"
        return prefix + core

    def _parent_text(self, parent: Parent, num: dict[int, str], unsat: list[tuple[int, int]], principal: str | None,
                     n_suffix: int, suffix_locs: list[str], omit: bool) -> str:
        if parent.kind == "ring":
            ring = rings.RINGS[parent.rid]
            base = ring.name
            if not principal:
                return base
            word = SUFFIX_RING[principal]
        else:
            size = len(parent.atoms)
            if size > lx.MAX_CHAIN:
                raise Unsupported("chains longer than 20 carbons are not named")
            stem = ("cyclo" if parent.kind == "cyclo" else "") + lx.STEM_OF[size]
            en = [str(u) for u, o in sorted(unsat) if o == 2]
            yn = [str(u) for u, o in sorted(unsat) if o == 3]
            base = stem + ("a" if len(en) > 1 or len(yn) > 1 else "")
            if not unsat:
                base += "an"
            else:
                bare = parent.kind == "chain" and size == 2
                if en:
                    base += ("" if bare else f"-{','.join(en)}-") + lx.MULT_OF.get(len(en), "") + "en"
                if yn:
                    base += ("" if bare else f"-{','.join(yn)}-") + lx.MULT_OF.get(len(yn), "") + "yn"
            base += "e"
            if not principal:
                return base
            word = SUFFIX_RING[principal] if parent.kind == "cyclo" else SUFFIX_CHAIN[principal]
        mult = lx.MULT_OF.get(n_suffix, "") if n_suffix > 1 else ""
        if n_suffix > 1 and not mult:
            raise Unsupported("too many identical groups")
        terminal = parent.kind == "chain" and principal in CHAIN_IN
        first = (mult or word)[0]
        if first in VOWELS and base.endswith("e"):
            base = base[:-1]
        if terminal or omit:
            return f"{base}{mult}{word}"
        return f"{base}-{','.join(suffix_locs)}-{mult}{word}"


def name(mol: Chem.Mol) -> str:
    if mol is None or mol.GetNumAtoms() == 0:
        raise Unsupported("there is no structure")
    mol = Chem.Mol(mol)
    try:
        Chem.SanitizeMol(mol)
    except Exception:
        raise Unsupported("the structure has valence errors") from None
    mol = Chem.RemoveHs(mol)
    if len(Chem.GetMolFrags(mol)) != 1:
        raise Unsupported("salts and mixtures are not named systematically yet")
    if mol.GetNumAtoms() > MAX_ATOMS:
        raise Unsupported(f"structures with more than {MAX_ATOMS} heavy atoms are not named systematically yet")
    for a in mol.GetAtoms():
        if a.GetSymbol() not in lx.ELEMENTS:
            raise Unsupported(f"compounds of {a.GetSymbol()} are not named systematically yet")
        if a.GetIsotope() or a.GetNumRadicalElectrons():
            raise Unsupported("isotopes and radicals are not named yet")
        if a.HasQuery() or a.GetAtomicNum() == 0:
            raise Unsupported("query atoms and R groups have no name")
    namer = Namer(mol)
    if mol.GetNumAtoms() == 1 and mol.GetAtomWithIdx(0).GetSymbol() != "C":
        raise Unsupported("single heteroatom hydrides are named from the dictionary only")
    return namer.name()
