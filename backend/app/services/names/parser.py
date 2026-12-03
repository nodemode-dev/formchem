import re
import unicodedata
from dataclasses import dataclass, field, replace

from app.services.names import lexicon as lx
from app.services.names import rings

LOCANT = r"(?:\d+[a-c]?|n|o|s)'{0,2}"
LOCS_RE = re.compile(rf"({LOCANT}(?:,{LOCANT})*)-")
INDICATED_RE = re.compile(r"(\d+)h-")
STEREO_RE = re.compile(r"\(([0-9a-z,' *]+)\)-?")
DESCRIPTOR_RE = re.compile(r"(\d+[a-c]?)?(r|s|e|z)")
DASHES = dict.fromkeys(map(ord, "‐‑‒–—―−­﹣－"), "-")
QUOTES = dict.fromkeys(map(ord, "‘’′´`"), "'")
OPEN, CLOSE = "([{", ")]}"
NO_CONFIG = ("(+)-", "(-)-", "(+/-)-", "(±)-", "rac-", "(rs)-", "(sr)-", "(r,s)-", "(r/s)-", "dl-")
CIS_TRANS = ("cis-", "trans-")
UNSAT_WORDS = (("en", 2), ("yn", 3))


class TooHard(Exception):
    pass


def normalise(name: str) -> str:
    s = unicodedata.normalize("NFKC", name or "").translate(DASHES).translate(QUOTES).strip()
    s = re.sub(r"\s+", " ", s)
    s = re.sub(r"\s*-\s*", "-", s)
    s = re.sub(r"\s*,\s*", ",", s)
    s = re.sub(r"([(\[{])\s+", r"\1", s)
    s = re.sub(r"\s+([)\]}])", r"\1", s)
    return s.lower().rstrip(".;")


@dataclass
class Unsat:
    locants: list[str] | None
    count: int
    order: int


@dataclass
class Sub:
    kind: str
    key: str = ""
    size: int = 0
    cyclo: bool = False
    unsat: list[Unsat] = field(default_factory=list)
    attach: str | None = "1"
    order: int = 1
    oxy: bool = False
    acyl: bool = False
    indicated: str | None = None
    prefixes: list["Prefix"] = field(default_factory=list)
    bare: bool = False


@dataclass
class Prefix:
    locants: list[str] | None
    count: int
    sub: Sub
    omp: int | None = None
    at: int = 0


@dataclass
class Parent:
    kind: str
    key: str = ""
    size: int = 0
    cyclo: bool = False
    unsat: list[Unsat] = field(default_factory=list)
    suffix: str | None = None
    suffix_locants: list[str] | None = None
    suffix_count: int = 1
    indicated: str | None = None
    lead: list[str] | None = None


@dataclass
class Stereo:
    items: list[tuple[str | None, str]] = field(default_factory=list)
    cis_trans: str | None = None
    dropped: str | None = None


@dataclass
class Main:
    stereo: Stereo
    prefixes: list[Prefix]
    parent: Parent


@dataclass
class Word:
    count: int
    sub: Sub


@dataclass
class Tree:
    form: str
    main: Main | None = None
    words: list[Word] = field(default_factory=list)
    cls: str | None = None
    cation: str | None = None


def _sorted_keys(d: dict) -> list[str]:
    return sorted(d, key=len, reverse=True)


GROUP_KEYS = _sorted_keys(lx.GROUPS)
YL_KEYS = _sorted_keys(lx.YL_ALIASES)
RETAINED_KEYS = _sorted_keys(lx.RETAINED)
SUFFIX_KEYS = _sorted_keys(lx.SUFFIXES)
STEM_KEYS = _sorted_keys(lx.STEMS)
MULT_KEYS = _sorted_keys(lx.MULT)
BIS_KEYS = _sorted_keys(lx.BIS)
CATION_KEYS = _sorted_keys(lx.CATIONS)
CLASS_KEYS = _sorted_keys(lx.CLASS_WORDS)
ESTER_SUFFIXES = ("oate", "ate", "carboxylate")


class Parser:
    def __init__(self, text: str, limit: int = 20000, width: int = 200):
        self.s = text
        self.n = len(text)
        self.far = 0
        self.steps = 0
        self.limit = limit
        self.width = width
        self.memo: dict = {}

    def _tick(self) -> None:
        self.steps += 1
        if self.steps > self.limit:
            raise TooHard

    def _at(self, i: int, word: str) -> int | None:
        if self.s.startswith(word, i):
            j = i + len(word)
            if j > self.far:
                self.far = j
            return j
        return None

    def _locs(self, i: int) -> tuple[list[str], int] | None:
        m = LOCS_RE.match(self.s, i)
        if not m:
            return None
        if m.end() > self.far:
            self.far = m.end()
        return m.group(1).split(","), m.end()

    def _cached(self, key, fn):
        if key not in self.memo:
            out = []
            for item in fn():
                out.append(item)
                self._tick()
                if len(out) >= self.width:
                    break
            self.memo[key] = out
        return self.memo[key]

    def stereo(self, i: int):
        for word in NO_CONFIG:
            j = self._at(i, word)
            if j is not None:
                yield Stereo(dropped=word.rstrip("-")), j
                return
        for word in CIS_TRANS:
            j = self._at(i, word)
            if j is not None:
                yield Stereo(cis_trans=word.rstrip("-")), j
                return
        m = STEREO_RE.match(self.s, i)
        if m:
            items = []
            for part in m.group(1).replace(" ", "").split(","):
                d = DESCRIPTOR_RE.fullmatch(part)
                if not d:
                    items = None
                    break
                items.append((d.group(1), d.group(2)))
            if items:
                self.far = max(self.far, m.end())
                yield Stereo(items=items), m.end()
                return
        yield Stereo(), i

    def unsat(self, i: int):
        j = self._at(i, "an")
        if j is not None:
            yield [], j
        for first, k in self._unsat_group(i, ("en", "yn")):
            yield [first], k
            if first.order == 2:
                for second, k2 in self._unsat_group(k, ("yn",)):
                    yield [first, second], k2

    def _unsat_group(self, i: int, kinds: tuple[str, ...]):
        starts = [i] + ([i + 1] if self.s.startswith("a", i) else [])
        for st in starts:
            options = [(None, st)]
            if self.s.startswith("-", st):
                got = self._locs(st + 1)
                if got:
                    options.append(got)
            for locants, k in options:
                mults = [(1, k)] + [(lx.MULT[m], k + len(m)) for m in MULT_KEYS if self.s.startswith(m, k)]
                for count, k2 in mults:
                    for word, order in UNSAT_WORDS:
                        if word not in kinds:
                            continue
                        k3 = self._at(k2, word)
                        if k3 is None:
                            continue
                        if locants is not None and len(locants) != count:
                            continue
                        if st != i and count == 1:
                            continue
                        yield Unsat(locants, count, order), k3

    def suffix_part(self, i: int):
        starts = [i] + ([i + 1] if self.s.startswith("e", i) else [])
        for st in starts:
            options = [(None, st)]
            if self.s.startswith("-", st):
                got = self._locs(st + 1)
                if got:
                    options.append(got)
            for locants, k in options:
                mults = [(1, k)] + [(lx.MULT[m], k + len(m)) for m in MULT_KEYS if self.s.startswith(m, k)]
                for count, k2 in mults:
                    for word in SUFFIX_KEYS:
                        if word in ("ic acid", "ate"):
                            continue
                        k3 = self._at(k2, word)
                        if k3 is None:
                            continue
                        if locants is not None and len(locants) != count:
                            continue
                        yield word, locants, count, k3

    def _ring_starts(self, i: int):
        yield None, i
        m = INDICATED_RE.match(self.s, i)
        if m:
            self.far = max(self.far, m.end())
            yield m.group(1) + "h", m.end()

    def parent(self, i: int):
        return self._cached(("parent", i), lambda: self._parent(i))

    def _parent(self, i: int):
        self._tick()
        for key in RETAINED_KEYS:
            j = self._at(i, key)
            if j is not None:
                yield Parent("retained", key), j
        j = self._at(i, "amine")
        if j is not None:
            yield Parent("amine", "amine"), j
        for ind, i2 in self._ring_starts(i):
            for rid, k in rings.lookup(self.s, i2):
                self.far = max(self.far, k)
                base = Parent("ring", rid, indicated=ind)
                form = self.s[i2:k]
                if form in rings.names_for(rid):
                    yield base, k
                if form.endswith("e"):
                    continue
                for word, locants, count, j in self.suffix_part(k):
                    yield replace(base, suffix=word, suffix_locants=locants, suffix_count=count), j
        cyclo = self._at(i, "cyclo")
        for c, st in ((False, i), (True, cyclo)):
            if st is None:
                continue
            for stem in STEM_KEYS:
                k = self._at(st, stem)
                if k is None:
                    continue
                n = lx.STEMS[stem]
                for uns, k2 in self.unsat(k):
                    base = Parent("chain", stem, size=n, cyclo=c, unsat=uns)
                    if self.s.startswith("e", k2):
                        yield base, k2 + 1
                    for word, locants, count, j in self.suffix_part(k2):
                        yield replace(base, suffix=word, suffix_locants=locants, suffix_count=count), j

    def sub_core(self, i: int):
        return self._cached(("core", i), lambda: self._sub_core(i))

    def _yl_tail(self, k: int):
        for word, order in (("ylidene", 2), ("ylidyne", 3), ("yl", 1)):
            j = self._at(k, word)
            if j is not None:
                yield order, False, j
                if order == 1:
                    j2 = self._at(j, "oxy")
                    if j2 is not None:
                        yield order, True, j2
                return

    def _located_yl(self, k: int):
        if self.s.startswith("-", k):
            got = self._locs(k + 1)
            if got and len(got[0]) == 1:
                for order, oxy, j in self._yl_tail(got[1]):
                    yield got[0][0], order, oxy, j
        for order, oxy, j in self._yl_tail(k):
            yield None, order, oxy, j

    def _sub_core(self, i: int):
        self._tick()
        for key in GROUP_KEYS:
            j = self._at(i, key)
            if j is not None:
                yield Sub("group", key, order=lx.GROUPS[key].order, attach=None), j
        for key in YL_KEYS:
            j = self._at(i, key)
            if j is not None:
                yield Sub("ring", lx.YL_ALIASES[key], attach=None), j
        cyclo = self._at(i, "cyclo")
        for c, st in ((False, i), (True, cyclo)):
            if st is None:
                continue
            for stem in STEM_KEYS:
                k = self._at(st, stem)
                if k is None:
                    continue
                n = lx.STEMS[stem]
                for order, oxy, j in self._yl_tail(k):
                    yield Sub("chain", stem, size=n, cyclo=c, attach="1", order=order, oxy=oxy), j
                if not c and stem in lx.SHORT_ALKOXY:
                    j = self._at(k, "oxy")
                    if j is not None:
                        yield Sub("chain", stem, size=n, attach="1", oxy=True), j
                if not c:
                    for word in ("anoyl", "oyl"):
                        j = self._at(k, word)
                        if j is not None:
                            yield Sub("chain", stem, size=n, attach="1", acyl=True), j
                for uns, k2 in self.unsat(k):
                    for loc, order, oxy, j in self._located_yl(k2):
                        if not uns and loc is None:
                            continue
                        yield Sub("chain", stem, size=n, cyclo=c, unsat=uns, attach=loc or "1", order=order, oxy=oxy), j
        for ind, i2 in self._ring_starts(i):
            for rid, k in rings.lookup(self.s, i2):
                for loc, order, oxy, j in self._located_yl(k):
                    yield Sub("ring", rid, attach=loc, order=order, oxy=oxy, indicated=ind), j

    def sub(self, i: int, depth: int):
        return self._cached(("sub", i, depth), lambda: self._sub(i, depth))

    def _sub(self, i: int, depth: int):
        self._tick()
        if i < self.n and self.s[i] in OPEN:
            closer = CLOSE[OPEN.index(self.s[i])]
            for sub, j in self.sub_full(i + 1, depth + 1):
                if self.s.startswith(closer, j):
                    self.far = max(self.far, j + 1)
                    yield sub, j + 1
                    for core, k in self.sub_core(j + 1):
                        if core.kind == "group" and lx.GROUPS[core.key].prefixable:
                            yield replace(core, prefixes=[Prefix(None, 1, sub)]), k
            return
        yield from self.sub_core(i)
        if depth < 3:
            for sub, j in self.sub_full(i, depth + 1):
                if sub.prefixes:
                    yield replace(sub, bare=True), j

    def sub_full(self, i: int, depth: int):
        return self._cached(("full", i, depth), lambda: self._sub_full(i, depth))

    def _sub_full(self, i: int, depth: int):
        self._tick()
        for items, i1 in self.prefix_items(i, depth):
            leads = [(None, i1)]
            got = self._locs(i1)
            if got and len(got[0]) == 1:
                leads.append((got[0][0], got[1]))
            for lead, i2 in leads:
                for core, j in self.sub_core(i2):
                    if lead is not None:
                        open_ring = core.kind == "ring" and core.attach is None
                        plain_chain = not items and core.kind == "chain" and not core.unsat and core.attach == "1" and not core.oxy and not core.acyl and not core.cyclo
                        if not (open_ring or plain_chain):
                            continue
                        core = replace(core, attach=lead)
                    yield replace(core, prefixes=items), j

    def prefix_items(self, i: int, depth: int):
        return self._cached(("items", i, depth), lambda: self._prefix_items(i, depth))

    def _prefix_items(self, i: int, depth: int):
        self._tick()
        yield [], i
        for item, j in self.prefix_item(i, depth):
            for rest, k in self.prefix_items(j, depth):
                yield [item] + rest, k

    def prefix_item(self, i: int, depth: int):
        return self._cached(("item", i, depth), lambda: self._prefix_item(i, depth))

    def _prefix_item(self, i: int, depth: int):
        self._tick()
        starts: list[tuple[list[str] | None, int | None, int]] = [(None, None, i)]
        got = self._locs(i)
        if got:
            starts.append((got[0], None, got[1]))
        for word, pos in lx.ORTHO_META_PARA.items():
            j = self._at(i, word + "-")
            if j is not None:
                starts.append((None, pos, j))
        for locants, omp, i1 in starts:
            found = []
            for m in MULT_KEYS:
                k = self._at(i1, m)
                if k is None:
                    continue
                if k < self.n and self.s[k] in OPEN:
                    subs = self.sub(k, depth)
                else:
                    subs = [(s, j) for s, j in self.sub_core(k)]
                for sub, j in subs:
                    found.append((Prefix(locants, lx.MULT[m], sub, omp, i), j))
            for b in BIS_KEYS:
                k = self._at(i1, b)
                if k is not None and k < self.n and self.s[k] in OPEN:
                    for sub, j in self.sub(k, depth):
                        found.append((Prefix(locants, lx.BIS[b], sub, omp, i), j))
            for sub, j in self.sub(i1, depth):
                found.append((Prefix(locants, 1, sub, omp, i), j))
            for p, j in found:
                if p.locants is not None and len(p.locants) != p.count:
                    continue
                if p.omp is not None and p.count > 2:
                    continue
                yield p, (j + 1 if self.s.startswith("-", j) and j + 1 < self.n else j)

    def main(self, i: int):
        return self._cached(("main", i), lambda: self._main(i))

    def _main(self, i: int):
        self._tick()
        for st, i1 in self.stereo(i):
            for items, i2 in self.prefix_items(i1, 0):
                leads = [(None, i2)]
                got = self._locs(i2)
                if got:
                    leads.append(got)
                for lead, i3 in leads:
                    for parent, j in self.parent(i3):
                        yield Main(st, items, replace(parent, lead=lead) if lead else parent), j

    def words(self, i: int):
        self._tick()
        out = []
        options = [(1, i)] + [(lx.MULT[m], i + len(m)) for m in MULT_KEYS if self.s.startswith(m, i)]
        for count, k in options:
            for sub, j in self.sub(k, 0):
                if self.s.startswith(" ", j):
                    out.append((Word(count, sub), j + 1))
        return out

    def trees(self, cap: int = 60):
        found = []
        try:
            for main, j in self.main(0):
                if j == self.n:
                    found.append(Tree("main", main))
                    if len(found) >= cap:
                        return found
            if " " in self.s:
                for key in CATION_KEYS:
                    k = self._at(0, key + " ")
                    if k is None:
                        continue
                    for main, j in self.main(k):
                        if j == self.n and _ester_like(main):
                            found.append(Tree("salt", main, cation=key))
                for w1, k1 in self.words(0):
                    for main, j in self.main(k1):
                        if j == self.n and _ester_like(main):
                            found.append(Tree("ester", main, [w1]))
                    for cls in CLASS_KEYS:
                        if self.s.startswith(cls, k1) and k1 + len(cls) == self.n:
                            self.far = self.n
                            found.append(Tree("class", None, [w1], cls))
                    for w2, k2 in self.words(k1):
                        for cls in CLASS_KEYS:
                            if self.s.startswith(cls, k2) and k2 + len(cls) == self.n:
                                self.far = self.n
                                found.append(Tree("class", None, [w1, w2], cls))
                        for main, j in self.main(k2):
                            if j == self.n and _ester_like(main):
                                found.append(Tree("ester", main, [w1, w2]))
                    if len(found) >= cap:
                        break
        except TooHard:
            pass
        return found


def _ester_like(main: Main) -> bool:
    p = main.parent
    if p.kind == "retained":
        return lx.RETAINED[p.key].suffix in ESTER_SUFFIXES
    return p.suffix in ESTER_SUFFIXES


def parse(name: str) -> tuple[str, list[Tree], int]:
    s = normalise(name)
    p = Parser(s)
    trees = p.trees()
    return s, trees, p.far
