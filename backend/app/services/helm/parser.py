import re
from dataclasses import dataclass, field

MAX_TEXT = 100_000
MAX_MONOMERS = 2000
MAX_REPEAT = 500
TYPES = ("PEPTIDE", "RNA", "CHEM", "BLOB")
POLYMER_ID = re.compile(r"(PEPTIDE|RNA|CHEM|BLOB)([1-9][0-9]*)")
ATTACH = re.compile(r"R([1-9][0-9]?)")
VERSION = re.compile(r"V\d+(\.\d+)?", re.IGNORECASE)


class HelmError(ValueError):
    def __init__(self, text: str, position: int):
        super().__init__(text)
        self.text = text
        self.position = position

    def as_dict(self) -> dict:
        return {"code": "helm_syntax", "text": self.text, "position": self.position}


@dataclass
class Unit:
    symbol: str
    position: int
    inline: bool = False
    branch_of: int | None = None
    annotation: str | None = None


@dataclass
class Polymer:
    id: str
    type: str
    position: int
    units: list[Unit] = field(default_factory=list)
    annotation: str | None = None


@dataclass
class Connection:
    source: str
    target: str
    source_unit: int
    source_r: str
    target_unit: int
    target_r: str
    position: int


@dataclass
class Helm:
    polymers: list[Polymer]
    connections: list[Connection]
    annotation: str
    version: str
    notes: list[dict] = field(default_factory=list)

    def polymer(self, pid: str) -> Polymer | None:
        return next((p for p in self.polymers if p.id == pid), None)


def _sections(text: str) -> list[tuple[str, int]]:
    out, start, depth, quoted = [], 0, 0, False
    for i, ch in enumerate(text):
        if quoted:
            quoted = ch != '"'
            continue
        if ch == '"':
            quoted = True
        elif ch in "[{(":
            depth += 1
        elif ch in "]})":
            depth -= 1
            if depth < 0:
                raise HelmError(f"'{ch}' closes nothing.", i)
        elif ch == "$" and depth == 0:
            out.append((text[start:i], start))
            start = i + 1
    if quoted:
        raise HelmError("A quoted annotation is not closed.", len(text))
    if depth:
        raise HelmError("A bracket or brace is not closed.", len(text))
    out.append((text[start:], start))
    return out


def _split(body: str, base: int, sep: str) -> list[tuple[str, int]]:
    out, start, depth, quoted = [], 0, 0, False
    for i, ch in enumerate(body):
        if quoted:
            quoted = ch != '"'
            continue
        if ch == '"':
            quoted = True
        elif ch in "[{(":
            depth += 1
        elif ch in "]})":
            depth -= 1
        elif ch == sep and depth == 0:
            out.append((body[start:i], base + start))
            start = i + 1
    out.append((body[start:], base + start))
    return out


def _closer(s: str) -> int:
    depth, quoted = 0, False
    for i, ch in enumerate(s):
        if quoted:
            quoted = ch != '"'
        elif ch == '"':
            quoted = True
        elif ch in "[{(":
            depth += 1
        elif ch in "]})":
            depth -= 1
            if depth == 0:
                return i if ch == "}" else -1
    return -1


class _Reader:
    def __init__(self, text: str, base: int):
        self.s = text
        self.i = 0
        self.base = base

    def at(self) -> int:
        return self.base + self.i

    def peek(self) -> str:
        return self.s[self.i] if self.i < len(self.s) else ""

    def done(self) -> bool:
        return self.i >= len(self.s)

    def fail(self, text: str, offset: int = 0):
        raise HelmError(text, self.at() + offset)

    def symbol(self) -> tuple[str, bool, int]:
        pos = self.at()
        ch = self.peek()
        if ch == "[":
            depth, j = 0, self.i
            while j < len(self.s):
                if self.s[j] == "[":
                    depth += 1
                elif self.s[j] == "]":
                    depth -= 1
                    if depth == 0:
                        break
                j += 1
            if j >= len(self.s):
                self.fail("A [ monomer name is not closed.")
            inner = self.s[self.i + 1: j]
            if not inner:
                self.fail("Empty brackets [] name no monomer.")
            self.i = j + 1
            return inner, "*" in inner, pos
        if ch.isalpha():
            self.i += 1
            return ch, False, pos
        if not ch:
            self.fail("A monomer is missing here.")
        self.fail(f"'{ch}' cannot start a monomer; write a one-letter code or a [name].")

    def annotation(self) -> str | None:
        if self.peek() != '"':
            return None
        end = self.s.find('"', self.i + 1)
        if end < 0:
            self.fail("A quoted annotation is not closed.")
        text = self.s[self.i + 1: end]
        self.i = end + 1
        return text

    def repeat(self) -> int:
        if self.peek() != "'":
            return 1
        end = self.s.find("'", self.i + 1)
        if end < 0:
            self.fail("A repeat count 'n' is not closed.")
        raw = self.s[self.i + 1: end]
        if not raw.isdigit():
            self.fail("Only a whole repeat count such as '3' is read; ranges such as '2-5' describe a mixture, not one molecule.", 1)
        n = int(raw)
        if not 1 <= n <= MAX_REPEAT:
            self.fail(f"A repeat count is from 1 to {MAX_REPEAT}.", 1)
        self.i = end + 1
        return n


def _units(kind: str, body: str, base: int) -> list[Unit]:
    if not body.strip():
        raise HelmError("The polymer has no monomers between its braces.", base)
    out: list[Unit] = []
    for part, at in _split(body, base, "."):
        if not part:
            raise HelmError("Two dots, or a dot at an end, leave a monomer out.", at)
        r = _Reader(part, at)
        group: list[Unit] = []
        while not r.done():
            if r.peek() == "(":
                if kind != "RNA":
                    r.fail("Parentheses in a PEPTIDE or CHEM list describe a mixture of monomers, which FormChem does not read.")
                if not group or group[-1].branch_of is not None:
                    r.fail("A branch in parentheses must follow a backbone monomer.")
                r.i += 1
                sym, inline, pos = r.symbol()
                if r.peek() in (",", "+"):
                    r.fail("A list of alternative monomers describes a mixture, which FormChem does not read.")
                if r.peek() != ")":
                    r.fail("A branch takes one monomer and closes with ).")
                r.i += 1
                parent = next(k for k in range(len(group) - 1, -1, -1) if group[k].branch_of is None)
                group.append(Unit(sym, pos, inline, branch_of=parent))
                continue
            sym, inline, pos = r.symbol()
            group.append(Unit(sym, pos, inline))
            note = r.annotation()
            if note is not None:
                group[-1].annotation = note
            if r.peek() == "'":
                n = r.repeat()
                size = len(group)
                group = [Unit(u.symbol, u.position, u.inline, None if u.branch_of is None else u.branch_of + k * size, u.annotation)
                         for k in range(n) for u in group]
                if not r.done():
                    r.fail("A repeat count ends its unit; put a dot after it.")
            elif kind != "RNA" and not r.done():
                r.fail("Separate monomers with dots.")
        offset = len(out)
        for u in group:
            if u.branch_of is not None:
                u.branch_of += offset
        out.extend(group)
        if len(out) > MAX_MONOMERS:
            raise HelmError(f"FormChem reads up to {MAX_MONOMERS} monomers.", at)
    return out


def _polymers(section: str, base: int) -> list[Polymer]:
    if not section.strip():
        raise HelmError("There is no polymer: write one such as PEPTIDE1{A.G.C}.", base)
    out: list[Polymer] = []
    seen: set[str] = set()
    for part, at in _split(section, base, "|"):
        m = POLYMER_ID.match(part)
        if not m:
            raise HelmError("A polymer starts with PEPTIDE, RNA, CHEM or BLOB and a number, such as PEPTIDE1.", at)
        pid, kind = m.group(0), m.group(1)
        if kind == "BLOB":
            raise HelmError("BLOB polymers have no defined structure, so FormChem cannot draw them.", at)
        if pid in seen:
            raise HelmError(f"{pid} is defined twice.", at)
        seen.add(pid)
        rest = part[m.end():]
        if not rest.startswith("{"):
            raise HelmError(f"{pid} needs its monomers in braces, such as {pid}{{A.G}}.", at + m.end())
        close = _closer(rest)
        if close < 0:
            raise HelmError(f"The braces of {pid} are not closed.", at + len(part))
        body = rest[1:close]
        tail = rest[close + 1:]
        poly = Polymer(pid, kind, at, _units(kind, body, at + m.end() + 1))
        if tail:
            r = _Reader(tail, at + m.end() + close + 1)
            poly.annotation = r.annotation()
            if not r.done():
                r.fail("Separate polymers with |.")
        if kind == "CHEM" and len(poly.units) != 1:
            raise HelmError(f"{pid} is a CHEM polymer and holds exactly one monomer.", at)
        out.append(poly)
    return out


def _end(raw: str, at: int) -> tuple[int, str]:
    m = re.fullmatch(r"([1-9][0-9]*):(R[1-9][0-9]?|pair|\?)", raw)
    if not m:
        raise HelmError("A connection end is a monomer number and an attachment point, such as 3:R3.", at)
    if m.group(2) == "pair":
        raise HelmError("Hydrogen-bond pairs are not covalent bonds and are not drawn.", at)
    if m.group(2) == "?":
        raise HelmError("An unknown attachment point (?) cannot be drawn; name it, such as R3.", at)
    return int(m.group(1)), m.group(2)


def _connections(section: str, base: int) -> list[Connection]:
    if not section.strip():
        return []
    out: list[Connection] = []
    for part, at in _split(section, base, "|"):
        body = part
        q = part.find('"')
        if q >= 0:
            body = part[:q]
        fields = body.split(",")
        if len(fields) != 3:
            raise HelmError("A connection reads source,target,n:Rx-m:Ry, such as PEPTIDE1,PEPTIDE1,1:R3-6:R3.", at)
        src, dst, link = fields
        for name, off in ((src, 0), (dst, len(src) + 1)):
            if not POLYMER_ID.fullmatch(name):
                raise HelmError(f"'{name}' is not a polymer id such as PEPTIDE1.", at + off)
        ends = link.split("-")
        start = at + len(src) + len(dst) + 2
        if len(ends) != 2:
            raise HelmError("A connection joins two ends with one dash, such as 1:R3-6:R3.", start)
        u1, r1 = _end(ends[0], start)
        u2, r2 = _end(ends[1], start + len(ends[0]) + 1)
        out.append(Connection(src, dst, u1, r1, u2, r2, at))
    return out


def parse(text: str) -> Helm:
    if not isinstance(text, str) or not text.strip():
        raise HelmError("Type HELM text, such as PEPTIDE1{A.G.C}$$$$V2.0.", 0)
    if len(text) > MAX_TEXT:
        raise HelmError(f"HELM text is limited to {MAX_TEXT:,} characters.", MAX_TEXT)
    lead = len(text) - len(text.lstrip())
    raw = text.strip()
    parts = _sections(raw)
    if len(parts) == 1:
        parts += [("", len(raw))] * 3
    if len(parts) < 4:
        raise HelmError("HELM has four sections separated by $: polymers, connections, groups and annotations (then an optional version).", lead + len(raw))
    if len(parts) > 5:
        raise HelmError("There are more than five $-separated sections.", lead + parts[5][1] - 1)
    shifted = [(s, p + lead) for s, p in parts]
    polymers = _polymers(*shifted[0])
    connections = _connections(*shifted[1])
    groups, gat = shifted[2]
    if groups.strip():
        raise HelmError("Polymer groups describe mixtures or ambiguous structures; FormChem reads only an empty group section.", gat)
    annotation = shifted[3][0]
    version = ""
    if len(shifted) == 5:
        version, vat = shifted[4]
        if version and not VERSION.fullmatch(version.strip()):
            raise HelmError("The last section is a version such as V2.0.", vat)
        if version and not version.strip().upper().startswith("V2"):
            raise HelmError("Only HELM version 2 (V2.0) is read.", vat)
    helm = Helm(polymers, connections, annotation, version.strip())
    ids = {p.id: p for p in polymers}
    for c in connections:
        for pid, n in ((c.source, c.source_unit), (c.target, c.target_unit)):
            p = ids.get(pid)
            if p is None:
                raise HelmError(f"The connection names {pid}, which is not a polymer above.", c.position)
            if n > len(p.units):
                raise HelmError(f"{pid} has {len(p.units)} monomers, so it has no monomer {n}.", c.position)
    if any(u.annotation for p in polymers for u in p.units) or any(p.annotation for p in polymers) or annotation.strip():
        helm.notes.append({"code": "annotations", "text": "Annotations were read and kept as text; they do not change the structure."})
    return helm
