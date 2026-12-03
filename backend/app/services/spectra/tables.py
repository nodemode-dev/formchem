import re
from dataclasses import dataclass

import numpy as np

from app.services.spectra import asdf
from app.services.spectra.issues import Issues

EQUIDISTANT, GROUPED = "equidistant", "grouped"
_EQUI = re.compile(r"^\((\w)\+\+\((\w)\.\.\w\)\)")
_GROUP = re.compile(r"^\((\w+)\.\.\w+\)")
_NUMBER = re.compile(r"[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?")


@dataclass
class VarList:
    form: str
    symbols: list[str]
    plot: str


def var_list(value: str) -> VarList:
    v = re.sub(r"\s+", "", value or "").upper()
    m = _EQUI.match(v)
    if m:
        return VarList(EQUIDISTANT, [m.group(1), m.group(2)], v[m.end():].lstrip(","))
    m = _GROUP.match(v)
    if m:
        return VarList(GROUPED, list(m.group(1)), v[m.end():].lstrip(","))
    return VarList("", [], v)


def number(text: str | None) -> float | None:
    m = _NUMBER.search(text or "")
    return float(m.group()) if m else None


def numbers(text: str | None) -> list[float | None]:
    return [number(part) for part in (text or "").split(",")]


@dataclass
class Equidistant:
    first: float | None
    last: float | None
    npoints: int | None
    xfactor: float = 1.0
    yfactor: float = 1.0
    deltax: float | None = None
    firsty: float | None = None


def _close(a: float, b: float) -> bool:
    if a != a and b != b:
        return True
    return abs(a - b) <= 1e-6 * max(1.0, abs(a), abs(b))


def equidistant(lines: list[tuple[int, str]], p: Equidistant, issues: Issues, what: str = "XYDATA") -> tuple[np.ndarray, np.ndarray, set[str]]:
    xf = p.xfactor or 1.0
    yf = p.yfactor or 1.0
    step = None
    if p.first is not None and p.last is not None and p.npoints and p.npoints > 1:
        step = (p.last - p.first) / (p.npoints - 1)
        if p.deltax and abs(p.deltax - step) > 1e-3 * max(abs(step), 1e-12):
            issues.info("deltax", f"##DELTAX={p.deltax:g} differs from (LASTX - FIRSTX) / (NPOINTS - 1) = {step:g}; the computed spacing is used.")
    elif p.deltax:
        step = p.deltax
        issues.warn("header_missing", f"{what} has no complete FIRSTX, LASTX and NPOINTS; the spacing comes from ##DELTAX.")
    ys: list[float] = []
    marks: list[tuple[int, float, int]] = []
    forms: set[str] = set()
    prev_dif = False
    bad = missing = 0
    x0 = p.first
    tol = max(0.5 * abs(step), 0.5 * abs(xf)) if step else 0.0

    def near(xv: float, i: int) -> bool:
        return step is not None and x0 is not None and abs(xv - (x0 + i * step)) <= tol

    for n, text in lines:
        ln = asdf.line(text, ys[-1] if ys else None)
        forms |= ln.forms
        bad += ln.bad
        if ln.x is None:
            continue
        if ln.dif_start:
            issues.warn("dif_start", "A data line began with a DIF value; it continues from the last value of the line before.", n)
        xv = ln.x * xf
        if x0 is None:
            x0 = xv
        vals = ln.ys
        overlap = False
        if ys and vals and not ln.dif_start:
            same = _close(vals[0], ys[-1])
            if prev_dif:
                overlap = same or not (near(xv, len(ys)) and not near(xv, len(ys) - 1))
                if not overlap:
                    missing += 1
            else:
                overlap = same and near(xv, len(ys) - 1) and not near(xv, len(ys))
            if overlap and not same:
                issues.warn("y_check", "A Y check value did not match the last value of the line before; the line was continued from the earlier value.", n)
                vals = asdf.rebase(ln, ys[-1])
        at = len(ys) - 1 if overlap else len(ys)
        if overlap:
            vals = vals[1:]
        marks.append((at, xv, n))
        ys.extend(vals)
        prev_dif = ln.ended_dif
    if bad:
        issues.warn("bad_characters", f"{bad} characters in {what} could not be read and were skipped.", count=bad)
    if missing:
        issues.info("y_check_missing", f"{missing} DIF lines were not followed by a Y check value.", count=missing)
    count = len(ys)
    if not count:
        issues.error("no_points", f"{what} holds no data points.")
        return np.zeros(0), np.zeros(0), forms
    if p.npoints and count != p.npoints:
        refit = (p.last - p.first) / (count - 1) if p.first is not None and p.last is not None and count > 1 else None

        def misses(s: float | None) -> int:
            return sum(1 for i, xv, _ in marks if s is not None and abs(xv - (x0 + i * s)) > max(0.5 * abs(s), 0.5 * abs(xf)))

        if refit is not None and misses(refit) < misses(step):
            step = refit
            issues.warn("npoints", f"{what} holds {count} points but ##NPOINTS={p.npoints}; the line X values fit {count} points from FIRSTX to LASTX, so that spacing was used.")
        else:
            issues.warn("npoints", f"{what} holds {count} points but ##NPOINTS={p.npoints}; the points read were kept.")
    if step is not None and x0 is not None:
        tol = max(0.5 * abs(step), 0.5 * abs(xf))
        for i, xv, n in marks:
            if abs(xv - (x0 + i * step)) > tol:
                issues.warn("x_check", "A line's X value does not match its position from FIRSTX and the spacing; the position was used.", n)
    if step is None:
        if len(marks) > 1 and marks[1][0] > marks[0][0]:
            step = (marks[1][1] - marks[0][1]) / (marks[1][0] - marks[0][0])
            issues.warn("header_missing", f"{what} has no FIRSTX, LASTX and NPOINTS; the spacing was taken from the line X values.")
        else:
            step = 1.0
            issues.error("header_missing", f"{what} gives no way to place its points on the x axis; they were numbered 0, 1, 2 and so on.")
    if p.first is not None and marks and abs(marks[0][1] - p.first) > max(tol, 1e-9):
        issues.warn("firstx", f"The first line starts at x = {marks[0][1]:g} but ##FIRSTX={p.first:g}; FIRSTX was used.")
    x = x0 + np.arange(count, dtype=float) * step
    y = np.asarray(ys, dtype=float) * yf
    if p.firsty is not None and not _close(float(y[0]), p.firsty) and abs(float(y[0]) - p.firsty) > abs(yf):
        issues.warn("firsty", f"The first Y value {float(y[0]):g} does not match ##FIRSTY={p.firsty:g}.")
    return x, y, forms


def grouped(lines: list[tuple[int, str]], width: int, issues: Issues, what: str = "PEAK TABLE") -> tuple[list[np.ndarray], set[str]]:
    flat: list[float] = []
    forms: set[str] = set()
    bad = 0
    for _, text in lines:
        found, f, b = asdf.values(text)
        flat.extend(found)
        forms |= f
        bad += b
    if bad:
        issues.warn("bad_characters", f"{bad} characters in {what} could not be read and were skipped.", count=bad)
    width = max(1, width)
    extra = len(flat) % width
    if extra:
        issues.warn("incomplete_group", f"{what} ends with an incomplete group of {extra} values; it was dropped.")
        flat = flat[: len(flat) - extra]
    table = np.asarray(flat, dtype=float).reshape(-1, width) if flat else np.zeros((0, width))
    return [table[:, i].copy() for i in range(width)], forms
