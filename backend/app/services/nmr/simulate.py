from dataclasses import dataclass
from math import comb

import numpy as np

DEFAULT_LINEWIDTH = {"1H": 1.0, "13C": 1.0}
EXCHANGE_LINEWIDTH = 12.0
DEFAULT_RANGE = {"1H": (12.0, -0.5), "13C": (220.0, -5.0)}
DEFAULT_POINTS = 4000
MAX_POINTS = 20000
LINES_CAP = 512
INTEGRAL_PAD = 3.5


@dataclass
class Line:
    x: float
    intensity: float
    width: float
    signal: str


def split(shift: float, couplings: list[dict], frequency: float) -> list[tuple[float, float]]:
    pattern = [(0.0, 1.0)]
    for c in couplings:
        n, j = int(c["n"]), float(c["j"])
        weights = [comb(n, k) / 2 ** n for k in range(n + 1)]
        pattern = [(off + (k - n / 2) * j, w * weights[k]) for off, w in pattern for k in range(n + 1)]
        if len(pattern) > LINES_CAP:
            break
    merged: dict[float, float] = {}
    for off, w in pattern:
        key = round(off, 4)
        merged[key] = merged.get(key, 0.0) + w
    return [(shift + off / frequency, w) for off, w in sorted(merged.items(), reverse=True)]


def lines(result: dict, linewidth: float | None = None) -> list[Line]:
    nucleus, freq = result["nucleus"], float(result["frequency"])
    width_hz = float(linewidth) if linewidth else DEFAULT_LINEWIDTH.get(nucleus, 1.0)
    out = []
    for sig in result["signals"]:
        if nucleus == "1H":
            wide = EXCHANGE_LINEWIDTH if sig["exchangeable"] else width_hz
            for x, w in split(sig["shift"], sig["couplings"], freq):
                out.append(Line(x, w * sig["count"], wide / freq, sig["id"]))
        else:
            out.append(Line(sig["shift"], float(sig["count"]), width_hz / freq, sig["id"]))
    return out


def full_range(result: dict) -> tuple[float, float]:
    hi, lo = DEFAULT_RANGE.get(result["nucleus"], (12.0, -0.5))
    shifts = [s["shift"] for s in result["signals"]]
    if shifts:
        pad = 0.5 if result["nucleus"] == "1H" else 5.0
        hi, lo = max(hi, max(shifts) + pad), min(lo, min(shifts) - pad)
    return hi, lo


def _grid(found: list[Line], lo: float, hi: float, n: int) -> np.ndarray:
    base = max(64, n // 2)
    xs = [np.linspace(lo, hi, base)]
    inside = [ln for ln in found if lo - 10 * ln.width <= ln.x <= hi + 10 * ln.width]
    if inside:
        per = int(max(7, min(61, (n - base) // len(inside)))) | 1
        offsets = np.sinh(np.linspace(-3.0, 3.0, per)) / np.sinh(3.0) * 12.0
        for ln in inside:
            xs.append(ln.x + offsets * ln.width)
    grid = np.unique(np.concatenate(xs))
    grid = grid[(grid >= lo) & (grid <= hi)]
    if grid.size > n:
        keep = np.linspace(0, grid.size - 1, n).round().astype(int)
        peaks = np.searchsorted(grid, [ln.x for ln in inside]).clip(0, grid.size - 1)
        grid = grid[np.unique(np.concatenate([keep, peaks]))]
    return grid[::-1]


def evaluate(found: list[Line], xs: np.ndarray) -> np.ndarray:
    y = np.zeros_like(xs)
    for ln in found:
        g = ln.width / 2
        y += ln.intensity * (g / np.pi) / ((xs - ln.x) ** 2 + g * g)
    return y


def spectrum(result: dict, linewidth: float | None = None, x_from: float | None = None, x_to: float | None = None,
             n: int | None = None) -> dict:
    found = lines(result, linewidth)
    hi, lo = full_range(result)
    a = hi if x_from is None else float(x_from)
    b = lo if x_to is None else float(x_to)
    lo_r, hi_r = min(a, b), max(a, b)
    count = int(min(MAX_POINTS, max(16, n or DEFAULT_POINTS)))
    xs = _grid(found, lo_r, hi_r, count)
    top = float(evaluate(found, np.array([ln.x for ln in found])).max()) if found else 1.0
    ys = evaluate(found, xs) / (top or 1.0) * 100.0 if found else np.zeros_like(xs)
    return {
        "x": [round(float(v), 5) for v in xs],
        "y": [round(float(v), 4) for v in ys],
        "range": {"from": hi_r, "to": lo_r},
        "full": {"x_min": lo, "x_max": hi, "y_min": 0.0, "y_max": 100.0},
        "lines": [{"x": round(ln.x, 5), "area": round(ln.intensity, 4), "height": round(float(h) / (top or 1.0) * 100.0, 3), "signal": ln.signal}
                  for ln, h in zip(found, evaluate(found, np.array([ln.x for ln in found])) if found else [])],
        "linewidth_hz": float(linewidth) if linewidth else DEFAULT_LINEWIDTH.get(result["nucleus"], 1.0),
        "scale": 100.0 / (top or 1.0),
    }


def multiplets(result: dict, fragment: str, linewidth: float | None = None) -> list[dict]:
    found = lines(result, linewidth)
    out = []
    for sig in result["signals"]:
        mine = [ln for ln in found if ln.signal == sig["id"]]
        if not mine:
            continue
        pad = max(ln.width for ln in mine) * 3
        entry = {
            "id": sig["id"],
            "from": round(max(ln.x for ln in mine) + pad, 4),
            "to": round(min(ln.x for ln in mine) - pad, 4),
            "integral": [round(max(ln.x for ln in mine) + pad * INTEGRAL_PAD, 4), round(min(ln.x for ln in mine) - pad * INTEGRAL_PAD, 4)],
            "shift": sig["shift"],
            "kind": sig["multiplicity"],
            "j": sig["j"],
            "count": sig["count"],
            "label": sig["label"],
            "confidence": sig["confidence"],
            "uncertainty": sig["uncertainty"],
            "atoms": {"object": fragment, "atoms": sig["atoms"]},
            "lines": [round(ln.x, 5) for ln in mine],
        }
        if sig.get("hydrogens"):
            entry["hydrogens"] = sig["hydrogens"]
        out.append(entry)
    return out
