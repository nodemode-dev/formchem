import re
from dataclasses import dataclass, field

from rdkit import Chem

from app.core.native import available
from app.services.model import ELEMENTS

METHOD = "FormChem condensed label grammar 1.0"
MAX_LEN = 40
MAX_ATOMS = 120
TERMINAL = {"F", "Cl", "Br", "I", "At"}
CHALCOGEN = {"O", "S", "Se", "Te"}
MAX_VALENCE = {"C": 4, "Si": 4, "N": 3, "P": 5, "As": 5, "S": 6, "Se": 6, "Te": 6, "B": 3, "Cl": 7, "Br": 5, "I": 7}
_PT = Chem.GetPeriodicTable() if available("rdkit") else Chem.PeriodicTable
_SYMBOLS = sorted((s for s in ELEMENTS if s != "*"), key=len, reverse=True)
_CHARGE = re.compile(r"(\d*)([+-]+)(\d*)$")


@dataclass
class Tok:
    kind: str
    value: object
    count: int = 1


@dataclass
class Result:
    smiles: str
    attach: int
    kind: str = "condensed"


@dataclass
class _Build:
    mol: Chem.RWMol = field(default_factory=Chem.RWMol)
    hyd: dict[int, int] = field(default_factory=dict)
    charge: dict[int, int] = field(default_factory=dict)
    parsed: set[int] = field(default_factory=set)
    oxo: set[int] = field(default_factory=set)
    res: dict[int, int] = field(default_factory=dict)


class ParseError(ValueError):
    pass


def _alkyl(n: int, h: int, x: str) -> str | None:
    if x == "H" and n == 6 and h == 5:
        return "*c1ccccc1"
    if x == "H" and n == 6 and h == 11:
        return "*C1CCCCC1"
    if x == "H" and n == 6 and h == 4:
        return None
    if 1 <= n <= 20 and h == 2 * n + 1:
        return "*" + "C" * n if x == "H" else "*" + "C(F)(F)" * (n - 1) + "C(F)(F)F"
    return None


def tokenize(text: str, abbreviations: set[str]) -> list[Tok]:
    out: list[Tok] = []
    i, n = 0, len(text)
    stack: list[list[Tok]] = [out]
    abbr = sorted(abbreviations, key=len, reverse=True)
    while i < n:
        ch = text[i]
        if ch == "(":
            group: list[Tok] = []
            stack[-1].append(Tok("group", group))
            stack.append(group)
            i += 1
            continue
        if ch == ")":
            if len(stack) == 1:
                raise ParseError("unbalanced parenthesis")
            stack.pop()
            i += 1
            i = _count(text, i, stack[-1][-1])
            continue
        if ch in "=#≡":
            stack[-1].append(Tok("bond", 2 if ch == "=" else 3))
            i += 1
            continue
        if ch in "+-" and _CHARGE.fullmatch(text[i:]) and len(stack) == 1:
            m = _CHARGE.fullmatch(text[i:])
            signs = m.group(2)
            size = int(m.group(1) or m.group(3) or len(signs))
            out.append(Tok("charge", size if signs[0] == "+" else -size))
            break
        m = re.match(r"C(\d+)([HF])(\d+)", text[i:])
        if m:
            sub = _alkyl(int(m.group(1)), int(m.group(3)), m.group(2))
            if sub:
                stack[-1].append(Tok("sub", sub))
                i += m.end()
                i = _count(text, i, stack[-1][-1])
                continue
        hit = next((a for a in abbr if text.startswith(a, i)), None)
        sym = next((s for s in _SYMBOLS if text.startswith(s, i)), None)
        if hit and (sym is None or len(hit) >= len(sym)):
            stack[-1].append(Tok("abbr", hit))
            i += len(hit)
        elif sym:
            stack[-1].append(Tok("elem", sym))
            i += len(sym)
        else:
            raise ParseError(f"cannot read {text[i:]!r}")
        i = _count(text, i, stack[-1][-1])
    if len(stack) != 1:
        raise ParseError("unbalanced parenthesis")
    return out


def _count(text: str, i: int, tok: Tok) -> int:
    m = re.match(r"\d+", text[i:])
    if not m:
        return i
    tok.count = int(m.group(0))
    if not 1 <= tok.count <= 20:
        raise ParseError("count out of range")
    return i + m.end()


def _valences(z: int, charge: int) -> list[int]:
    zz = z - charge if z in (5, 6, 7, 8, 14, 15, 16, 33, 34) else z
    vals = [v for v in _PT.GetValenceList(max(1, zz)) if v >= 0]
    return vals or [0]


def _used(b: _Build, idx: int) -> int:
    atom = b.mol.GetAtomWithIdx(idx)
    return int(sum(bond.GetBondTypeAsDouble() for bond in atom.GetBonds())) + b.hyd.get(idx, 0) + b.res.get(idx, 0)


def _spare(b: _Build, idx: int) -> int:
    atom = b.mol.GetAtomWithIdx(idx)
    top = MAX_VALENCE.get(atom.GetSymbol())
    vals = _valences(atom.GetAtomicNum(), b.charge.get(idx, 0))
    return (top if top is not None and not b.charge.get(idx) else max(vals)) - _used(b, idx)


def _atom(b: _Build, sym: str) -> int:
    idx = b.mol.AddAtom(Chem.Atom(sym))
    b.parsed.add(idx)
    b.hyd[idx] = 0
    if b.mol.GetNumAtoms() > MAX_ATOMS:
        raise ParseError("label too large")
    return idx


def _bond(b: _Build, i: int, j: int, order: int = 1) -> None:
    bt = {1: Chem.BondType.SINGLE, 2: Chem.BondType.DOUBLE, 3: Chem.BondType.TRIPLE}[order]
    b.mol.AddBond(i, j, bt)


def _graft(b: _Build, smiles: str, to: int | None) -> int:
    sub = Chem.MolFromSmiles(smiles)
    if sub is None:
        raise ParseError(f"bad fragment {smiles}")
    stars = [a.GetIdx() for a in sub.GetAtoms() if a.GetAtomicNum() == 0]
    if len(stars) != 1:
        raise ParseError("only single attachment groups can sit inside a label")
    star = stars[0]
    remap = {}
    for a in sub.GetAtoms():
        if a.GetIdx() != star:
            remap[a.GetIdx()] = b.mol.AddAtom(Chem.Atom(a))
    head = remap[sub.GetAtomWithIdx(star).GetNeighbors()[0].GetIdx()]
    for bond in sub.GetBonds():
        i, j = bond.GetBeginAtomIdx(), bond.GetEndAtomIdx()
        if star in (i, j):
            if to is not None:
                b.mol.AddBond(to, head, bond.GetBondType())
            continue
        b.mol.AddBond(remap[i], remap[j], bond.GetBondType())
        b.mol.GetBondBetweenAtoms(remap[i], remap[j]).SetIsAromatic(bond.GetIsAromatic())
    if b.mol.GetNumAtoms() > MAX_ATOMS:
        raise ParseError("label too large")
    return head


def _is_h(tok: Tok) -> bool:
    return tok.kind == "elem" and tok.value == "H"


def _chain(b: _Build, toks: list[Tok], start: int | None, lookup) -> tuple[int | None, int | None]:
    current = start
    first: int | None = None
    order = 1
    h_targets: list[int] = [] if start is None else [start]
    for k, tok in enumerate(toks):
        rest = toks[k + 1:]
        more = any(t.kind not in ("charge",) and not _is_h(t) for t in rest)
        if tok.kind == "bond":
            order = int(tok.value)
            continue
        if tok.kind == "charge":
            if current is None:
                raise ParseError("charge without an atom")
            b.charge[current] = b.charge.get(current, 0) + int(tok.value)
            continue
        if _is_h(tok):
            if not h_targets:
                raise ParseError("hydrogen without an atom")
            if len(h_targets) > 1 and tok.count == len(h_targets):
                for t in h_targets:
                    b.hyd[t] += 1
            else:
                b.hyd[h_targets[-1]] += tok.count
            continue
        if tok.kind in ("abbr", "sub"):
            smiles = lookup(tok.value) if tok.kind == "abbr" else tok.value
            if smiles is None:
                raise ParseError("unknown abbreviation")
            if current is None:
                if tok.count != 1 or more:
                    raise ParseError("an abbreviation needs an atom to hang from")
                first = current = _graft(b, str(smiles), None)
                h_targets = []
                continue
            for _ in range(tok.count):
                _graft(b, smiles, current)
            h_targets = []
            continue
        if tok.kind == "group":
            inner = tok.value
            if current is None and tok.count == 1:
                first, current = _chain(b, inner, None, lookup)
                h_targets = [current] if current is not None else []
                continue
            if tok.count > 1 and _open_end(inner, lookup):
                for _ in range(tok.count):
                    head, tail = _chain(b, inner, None, lookup)
                    if current is None:
                        first = head
                    else:
                        _bond(b, current, head, order)
                        b.res[head] = 0
                    order = 1
                    current = tail
                h_targets = [current]
                continue
            if current is None:
                raise ParseError("a group needs an atom to hang from")
            for _ in range(tok.count):
                head, _tail = _chain(b, inner, None, lookup)
                _bond(b, current, head, 1)
                b.res[head] = 0
            continue
        sym = str(tok.value)
        if current is None:
            if tok.count > 1:
                raise ParseError("a count on the first atom")
            current = first = _atom(b, sym)
            b.res[current] = 1
            h_targets = [current]
            continue
        if sym in TERMINAL:
            for _ in range(tok.count):
                _bond(b, current, _atom(b, sym))
            continue
        if sym in CHALCOGEN and tok.count > 1:
            current, h_targets = _oxo_run(b, current, sym, tok.count, more, bool(rest and _is_h(rest[0])))
            continue
        if sym in CHALCOGEN and order == 1 and current not in b.oxo and b.hyd.get(current, 0) == 0 and more and current in b.parsed \
                and _spare(b, current) >= 3 and not (rest and _is_h(rest[0])):
            _bond(b, current, _atom(b, sym), 2)
            b.oxo.add(current)
            continue
        if tok.count > 1:
            raise ParseError(f"{sym}{tok.count} cannot be read as a chain")
        nxt = _atom(b, sym)
        _bond(b, current, nxt, order)
        order = 1
        current = nxt
        h_targets = [current]
    return first, current


def _open_end(inner: list[Tok], lookup) -> bool:
    probe = _Build()
    try:
        head, tail = _chain(probe, inner, None, lookup)
    except ParseError:
        return False
    if head is None or tail is None or tail not in probe.parsed:
        return False
    return _spare(probe, tail) >= 1


def _oxo_run(b: _Build, current: int, sym: str, k: int, more: bool, hydrogens_follow: bool) -> tuple[int, list[int]]:
    v = _spare(b, current)
    for d in range(k, -1, -1):
        s = k - d
        need = 2 * d + s + (1 if s == 0 and more else 0)
        if need <= v and (s > 0 or not hydrogens_follow):
            break
    else:
        if b.mol.GetAtomWithIdx(current).GetSymbol() == "N" and k == 2 and sym == "O":
            b.charge[current] = b.charge.get(current, 0) + 1
            _bond(b, current, _atom(b, "O"), 2)
            o = _atom(b, "O")
            _bond(b, current, o)
            b.charge[o] = -1
            return current, []
        raise ParseError("too many oxygens for the atom before them")
    for _ in range(d):
        _bond(b, current, _atom(b, sym), 2)
    singles = []
    for _ in range(s):
        o = _atom(b, sym)
        _bond(b, current, o)
        singles.append(o)
    if singles:
        return singles[-1], singles
    return current, [current]


def _fill(b: _Build, reserved: dict[int, int]) -> None:
    def gap(i: int) -> int:
        if i not in b.parsed:
            return 0
        total = _used(b, i) + reserved.get(i, 0)
        vals = sorted(_valences(b.mol.GetAtomWithIdx(i).GetAtomicNum(), b.charge.get(i, 0)))
        return next((v for v in vals if v >= total), total) - total
    changed = True
    while changed:
        changed = False
        for i in sorted(b.parsed):
            g = gap(i)
            if g <= 0:
                continue
            partners = [n.GetIdx() for n in b.mol.GetAtomWithIdx(i).GetNeighbors() if gap(n.GetIdx()) > 0]
            if len(partners) != 1:
                continue
            j = partners[0]
            bond = b.mol.GetBondBetweenAtoms(i, j)
            order = int(bond.GetBondTypeAsDouble())
            up = min(g, gap(j), 3 - order)
            if up <= 0:
                continue
            bond.SetBondType({2: Chem.BondType.DOUBLE, 3: Chem.BondType.TRIPLE}[order + up])
            changed = True
    if any(gap(i) > 0 for i in b.parsed):
        raise ParseError("some atoms are left with open valences")


def _assemble(toks: list[Tok], bonds: int, lookup, shift: bool = False) -> str:
    b = _Build()
    first, last = _chain(b, toks, None, lookup)
    if first is None or last is None:
        raise ParseError("no atom to attach")
    if shift:
        tail = b.mol.GetAtomWithIdx(last)
        if bonds < 2 or tail.GetSymbol() not in CHALCOGEN or tail.GetDegree() != 1 or b.hyd.get(last) or last == first:
            raise ParseError("nothing to shift")
        last = tail.GetNeighbors()[0].GetIdx()
    reserved = {first: 0 if b.res.get(first) else 1}
    if bonds >= 2:
        reserved[last] = reserved.get(last, 0) + 1
    for idx, c in b.charge.items():
        b.mol.GetAtomWithIdx(idx).SetFormalCharge(c)
    _fill(b, reserved)
    for idx in b.parsed:
        atom = b.mol.GetAtomWithIdx(idx)
        atom.SetNumExplicitHs(b.hyd.get(idx, 0))
        atom.SetNoImplicit(True)
    d1 = b.mol.AddAtom(Chem.Atom(0))
    _bond(b, d1, first)
    if bonds >= 2:
        b.mol.GetAtomWithIdx(d1).SetAtomMapNum(1)
        d2 = b.mol.AddAtom(Chem.Atom(0))
        b.mol.GetAtomWithIdx(d2).SetAtomMapNum(2)
        _bond(b, d2, last)
    mol = b.mol.GetMol()
    try:
        Chem.SanitizeMol(mol)
    except Exception as exc:
        raise ParseError(f"not a valid group: {exc}") from None
    return Chem.MolToSmiles(mol)


def _units(toks: list[Tok]) -> list[list[Tok]] | None:
    units: list[list[Tok]] = []
    lead: list[Tok] = []
    for tok in toks:
        if tok.kind == "charge":
            return None
        if _is_h(tok):
            if units and not lead:
                units[-1].append(tok)
            else:
                lead.append(tok)
            continue
        if tok.kind == "bond":
            return None
        units.append([tok] + lead)
        lead = []
    if lead:
        return None
    return units


def _reversed(toks: list[Tok]) -> list[Tok] | None:
    units = _units(toks)
    if not units or len(units) < 2 and not _is_h(toks[0]):
        return None
    return [t for u in reversed(units) for t in u]


def empirical(text: str) -> bool:
    parts = re.findall(r"([A-Z][a-z]?)(\d*)", text)
    if not parts or "".join(s + c for s, c in parts) != text:
        return False
    syms = [s for s, _ in parts]
    if any(s not in ELEMENTS for s in syms) or len(set(syms)) != len(syms) or len(syms) < 2:
        return False
    counts = {s: int(c or 1) for s, c in parts}
    return any(n > 1 for s, n in counts.items() if s != "H" and s not in TERMINAL)


def parse(text: str, bonds: int = 1, abbreviations: dict[str, str] | None = None) -> Result | None:
    label = (text or "").strip()
    if not label or len(label) > MAX_LEN or not re.fullmatch(r"[A-Za-z0-9()=#≡+-]+", label):
        return None
    lib = abbreviations or {}
    try:
        toks = tokenize(label, set(lib))
    except ParseError:
        return None
    if not toks:
        return None
    lookup = lib.get
    if len(toks) == 1 and toks[0].kind in ("sub", "abbr") and toks[0].count == 1 and bonds <= 1:
        smiles = toks[0].value if toks[0].kind == "sub" else lookup(toks[0].value)
        return Result(str(smiles), 1) if smiles else None
    tries = [toks]
    rev = _reversed(toks)
    if rev is not None:
        first = toks[0]
        forward_first = first.kind == "elem" and first.value != "H" and first.value not in TERMINAL and first.count == 1
        tries = [toks, rev] if forward_first else [rev, toks]
    for attempt in tries:
        for shift in (False, True):
            try:
                return Result(_assemble(attempt, max(1, min(2, bonds)), lookup, shift), 1)
            except Exception:
                continue
    return None
