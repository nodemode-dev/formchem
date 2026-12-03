import math
import re
from dataclasses import dataclass

SQZ = {"@": 0, **{c: i + 1 for i, c in enumerate("ABCDEFGHI")}, **{c: -(i + 1) for i, c in enumerate("abcdefghi")}}
DIF = {"%": 0, **{c: i + 1 for i, c in enumerate("JKLMNOPQR")}, **{c: -(i + 1) for i, c in enumerate("jklmnopqr")}}
DUP = {**{c: i + 1 for i, c in enumerate("STUVWXYZ")}, "s": 9}

_DIGITS = r"(?:\d+\.?\d*|\.\d+)"
_TOKEN = re.compile(
    rf"(?P<affn>[+-]?{_DIGITS}(?:[eE][+-]\d+)?)"
    rf"|(?P<sqz>[@A-Ia-i](?:\d+\.?\d*|\.\d+)?)"
    rf"|(?P<dif>[%J-Rj-r](?:\d+\.?\d*|\.\d+)?)"
    rf"|(?P<dup>[S-Zs]\d*)"
    r"|(?P<miss>\?)"
    r"|(?P<sep>[\s,;]+)"
    r"|(?P<bad>.)"
)

ABS, DIFF, DUPL, MISSING = "abs", "dif", "dup", "missing"


@dataclass
class Line:
    x: float | None
    ys: list[float]
    ended_dif: bool
    forms: set[str]
    bad: int
    dif_start: bool = False
    toks: tuple = ()


def _lead(table: dict[str, int], token: str) -> float:
    head, rest = table[token[0]], token[1:]
    digits = f"{abs(head)}{rest}"
    value = float(digits) if digits else float(abs(head))
    return -value if head < 0 else value


def tokens(text: str) -> tuple[list[tuple[str, float]], set[str], int]:
    out: list[tuple[str, float]] = []
    forms: set[str] = set()
    bad = 0
    prev = "sep"
    for m in _TOKEN.finditer(text):
        kind = m.lastgroup
        t = m.group()
        packed = prev not in ("sep", "bad")
        prev = kind
        if kind == "affn":
            out.append((ABS, float(t)))
            forms.add("PAC" if packed and t[0] in "+-" else "AFFN")
        elif kind == "sqz":
            out.append((ABS, _lead(SQZ, t)))
            forms.add("SQZ")
        elif kind == "dif":
            out.append((DIFF, _lead(DIF, t)))
            forms.add("DIF")
        elif kind == "dup":
            out.append((DUPL, float(f"{DUP[t[0]]}{t[1:]}")))
            forms.add("DUP")
        elif kind == "miss":
            out.append((MISSING, math.nan))
        elif kind == "bad":
            bad += 1
    return out, forms, bad


def expand(toks: list[tuple[str, float]], before: float | None = None) -> tuple[list[float], bool, bool, int]:
    values: list[float] = []
    last = ABS
    step = 0.0
    dif_start = False
    lost = 0
    for kind, v in toks:
        if kind == ABS or kind == MISSING:
            values.append(v)
            last = ABS
        elif kind == DIFF:
            base = values[-1] if values else before
            if base is None:
                lost += 1
                continue
            if not values:
                dif_start = True
            values.append(base + v)
            step = v
            last = DIFF
        elif kind == DUPL:
            n = int(v)
            if not values or n < 1:
                lost += 1
                continue
            for _ in range(n - 1):
                values.append(values[-1] + step if last == DIFF else values[-1])
    return values, last == DIFF, dif_start, lost


def line(text: str, before: float | None = None) -> Line:
    toks, forms, bad = tokens(text)
    if not toks:
        return Line(None, [], False, forms, bad)
    head_kind, head = toks[0]
    if head_kind != ABS:
        return Line(None, [], False, forms, bad + 1)
    ys, ended, dif_start, lost = expand(toks[1:], before)
    return Line(head, ys, ended, forms, bad + lost, dif_start, tuple(toks[1:]))


def rebase(ln: Line, start: float) -> list[float]:
    if not ln.toks or ln.toks[0][0] != ABS:
        return ln.ys
    found, _, _, _ = expand([(ABS, start), *ln.toks[1:]])
    return found


def values(text: str) -> tuple[list[float], set[str], int]:
    toks, forms, bad = tokens(text)
    found, _, _, lost = expand(toks)
    return found, forms, bad + lost
