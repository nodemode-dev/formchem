import re
from dataclasses import dataclass, field

from app.services.spectra.issues import Issues

_START = re.compile(r"^\s*##([^=]*)=?(.*)$")
_IGNORED = re.compile(r"[\s\-/_]")


def norm(label: str) -> str:
    return _IGNORED.sub("", label).upper()


def strip_comment(line: str) -> tuple[str, str]:
    at = line.find("$$")
    if at < 0:
        return line.rstrip(), ""
    return line[:at].rstrip(), line[at + 2:].strip()


@dataclass
class Record:
    label: str
    key: str
    value: str
    line: int
    lines: list[tuple[int, str]] = field(default_factory=list)
    comments: list[str] = field(default_factory=list)

    def text(self) -> str:
        parts = [self.value] + [t for _, t in self.lines]
        return "\n".join(p for p in parts if p.strip()).strip()

    @property
    def private(self) -> bool:
        return self.label.startswith("$")

    @property
    def technique(self) -> bool:
        return self.label.startswith(".")


@dataclass
class RawBlock:
    line: int
    records: list[Record] = field(default_factory=list)
    children: list["RawBlock"] = field(default_factory=list)
    closed: bool = False

    def first(self, key: str) -> Record | None:
        for r in self.records:
            if r.key == key:
                return r
        return None

    def value(self, key: str, default: str = "") -> str:
        found = self.first(key)
        return found.text() if found is not None else default


def decode(data: bytes, issues: Issues) -> str:
    try:
        text = data.decode("ascii")
    except UnicodeDecodeError:
        try:
            text = data.decode("utf-8")
            issues.info("not_ascii", "The file holds characters outside ASCII; it was read as UTF-8.")
        except UnicodeDecodeError:
            text = data.decode("latin-1")
            issues.warn("not_ascii", "The file holds bytes that are not ASCII or UTF-8; it was read as Latin-1.")
    return text.lstrip("﻿")


def records(text: str, issues: Issues) -> list[Record]:
    out: list[Record] = []
    current: Record | None = None
    stray = 0
    for n, raw in enumerate(text.splitlines(), 1):
        if "\x00" in raw:
            raw = raw.replace("\x00", "")
        found = _START.match(raw)
        if found and raw.lstrip().startswith("##"):
            label = found.group(1).strip()
            body, comment = strip_comment(found.group(2))
            if not label:
                current = None
                if found.group(2).strip():
                    out.append(Record("", "", found.group(2).strip(), n, comments=[found.group(2).strip()]))
                continue
            current = Record(label.upper(), norm(label), body.strip(), n)
            if comment:
                current.comments.append(comment)
            out.append(current)
            continue
        body, comment = strip_comment(raw)
        if current is None:
            if body.strip():
                stray += 1
            continue
        if comment:
            current.comments.append(comment)
        if body.strip():
            current.lines.append((n, body))
    if stray:
        issues.info("stray_text", "Lines outside any labelled data record were ignored.", count=stray)
    return out


def tree(found: list[Record], issues: Issues) -> list[RawBlock]:
    roots: list[RawBlock] = []
    stack: list[RawBlock] = []
    outside = 0
    for r in found:
        if r.key == "TITLE":
            blk = RawBlock(r.line, [r])
            (stack[-1].children if stack else roots).append(blk)
            stack.append(blk)
        elif r.key == "END":
            if stack:
                stack.pop().closed = True
            else:
                issues.info("stray_end", "An ##END= without a block before it was ignored.", r.line)
        elif stack:
            stack[-1].records.append(r)
        elif r.key:
            outside += 1
    if outside:
        issues.warn("outside_block", "Records before the first ##TITLE= or after the last ##END= were ignored.", count=outside)
    if stack:
        issues.warn("missing_end", "The file ends without ##END=; the open blocks were closed.", count=len(stack))
    return roots


def read(data: bytes, issues: Issues) -> list[RawBlock]:
    return tree(records(decode(data, issues), issues), issues)
