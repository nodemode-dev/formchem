import math
import re
from dataclasses import dataclass, field
from pathlib import Path

from app.services.xtb import XtbError

NUMBER = r"([-+]?\d+\.\d+(?:[eEdD][-+]?\d+)?)"
TOTAL = re.compile(r"\|\s*TOTAL ENERGY\s+" + NUMBER + r"\s+Eh")
GAP = re.compile(r"\|\s*HOMO-LUMO GAP\s+" + NUMBER + r"\s+eV")
GNORM = re.compile(r"\|\s*GRADIENT NORM\s+" + NUMBER)
CONVERGED = re.compile(r"GEOMETRY OPTIMIZATION CONVERGED AFTER\s+(\d+)\s+ITERATIONS")
FAILED = re.compile(r"FAILED TO CONVERGE GEOMETRY OPTIMIZATION(?:\s+IN\s+(\d+)\s+ITERATIONS)?")
CYCLE = re.compile(r"\.{3,}\s*CYCLE\s+(\d+)\s*\.{3,}")
VERSION = re.compile(r"xtb\s+version\s+(\d+(?:\.\d+)+)", re.I)
COMMENT_ENERGY = re.compile(r"energy:\s*" + NUMBER, re.I)
FIRST_NUMBER = re.compile(NUMBER)
ABNORMAL = ("abnormal termination", "[ERROR]", "#ERROR")


@dataclass
class Frame:
    symbols: list[str]
    points: list[tuple[float, float, float]]
    comment: str = ""
    energy: float | None = None


@dataclass
class XtbSummary:
    energy: float | None = None
    gap: float | None = None
    gradient_norm: float | None = None
    converged: bool | None = None
    iterations: int | None = None
    cycles: int = 0
    normal: bool = False
    errors: list[str] = field(default_factory=list)


def _float(text: str) -> float:
    value = float(text.replace("D", "E").replace("d", "e"))
    if not math.isfinite(value):
        raise ValueError(text)
    return value


def symbol(raw: str) -> str:
    text = raw.strip()
    if text.isdigit():
        from rdkit import Chem
        return Chem.GetPeriodicTable().GetElementSymbol(int(text))
    letters = re.match(r"[A-Za-z]+", text)
    if not letters:
        raise ValueError(raw)
    word = letters.group(0)
    return word[0].upper() + word[1:2].lower()


def read_xyz(text: str, name: str = "xyz file") -> list[Frame]:
    lines = text.splitlines()
    frames: list[Frame] = []
    i = 0
    while i < len(lines):
        head = lines[i].strip()
        if not head:
            i += 1
            continue
        try:
            n = int(head.split()[0])
        except ValueError:
            raise XtbError(f"{name} line {i + 1}: expected an atom count, found {head[:40]!r}")
        if n <= 0 or i + 2 + n > len(lines):
            raise XtbError(f"{name} line {i + 1}: the file ends before {n} atoms")
        comment = lines[i + 1]
        symbols, points = [], []
        for k in range(n):
            row = lines[i + 2 + k].split()
            try:
                symbols.append(symbol(row[0]))
                points.append((_float(row[1]), _float(row[2]), _float(row[3])))
            except (IndexError, ValueError):
                raise XtbError(f"{name} line {i + 3 + k}: expected an element and three coordinates")
        frames.append(Frame(symbols, points, comment.strip(), comment_energy(comment)))
        i += 2 + n
    if not frames:
        raise XtbError(f"{name} holds no structure")
    return frames


def comment_energy(comment: str) -> float | None:
    found = COMMENT_ENERGY.search(comment) or FIRST_NUMBER.match(comment.strip())
    if not found:
        return None
    try:
        return _float(found.group(1))
    except ValueError:
        return None


def xtb_output(text: str) -> XtbSummary:
    out = XtbSummary()
    totals = TOTAL.findall(text)
    if totals:
        out.energy = _float(totals[-1])
    gaps = GAP.findall(text)
    if gaps:
        out.gap = _float(gaps[-1])
    norms = GNORM.findall(text)
    if norms:
        out.gradient_norm = _float(norms[-1])
    done = CONVERGED.search(text)
    failed = FAILED.search(text)
    if done:
        out.converged, out.iterations = True, int(done.group(1))
    elif failed:
        out.converged = False
        out.iterations = int(failed.group(1)) if failed.group(1) else None
    out.cycles = len(CYCLE.findall(text))
    out.normal = "normal termination of xtb" in text
    out.errors = [line.strip() for line in text.splitlines() if any(mark in line for mark in ABNORMAL)][:10]
    return out


def xtb_progress(line: str) -> int | None:
    found = CYCLE.search(line)
    return int(found.group(1)) if found else None


def crest_energies(text: str) -> list[tuple[int, float | None, float]]:
    rows: list[tuple[int, float | None, float]] = []
    for n, line in enumerate(text.splitlines(), 1):
        parts = line.split()
        if not parts:
            continue
        try:
            index = int(parts[0])
            values = [_float(p) for p in parts[1:]]
        except ValueError:
            raise XtbError(f"crest.energies line {n}: expected a conformer number and its energies")
        if not values:
            raise XtbError(f"crest.energies line {n}: no energy")
        absolute = values[0] if len(values) >= 2 else None
        rows.append((index, absolute, values[-1]))
    return rows


def read_text(path: Path, limit: int = 256 * 1024 * 1024) -> str:
    try:
        if path.stat().st_size > limit:
            raise XtbError(f"{path.name} is larger than {limit // (1024 * 1024)} MB")
        return path.read_text(encoding="utf-8", errors="replace")
    except FileNotFoundError:
        raise XtbError(f"The program wrote no {path.name}.", 502)
    except OSError as exc:
        raise XtbError(f"{path.name} could not be read: {exc.strerror or exc}", 502)
