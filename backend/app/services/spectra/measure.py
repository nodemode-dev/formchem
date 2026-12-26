import math

import numpy as np

from app.services.spectra import display
from app.services.spectra import technique as tech

MAX_PEAKS = 500
STICK_FLOOR = 0.01
NMR_SIGMA = 6.0
_trapezoid = np.trapezoid if hasattr(np, "trapezoid") else np.trapz


def noise(y: np.ndarray) -> float:
    f = y[np.isfinite(y)]
    if f.size < 4:
        return 0.0
    d = np.diff(f)
    mad = float(np.median(np.abs(d - np.median(d)))) * 1.4826 / math.sqrt(2)
    if mad > 0:
        return mad
    return float(np.std(f)) * 0.01


def _greater(a: np.ndarray, reverse: bool) -> np.ndarray:
    n = a.size
    out = np.full(n, n if reverse else -1, dtype=np.int64)
    stack: list[int] = []
    rng = range(n - 1, -1, -1) if reverse else range(n)
    values = a.tolist()
    for i in rng:
        v = values[i]
        while stack and values[stack[-1]] <= v:
            stack.pop()
        if stack:
            out[i] = stack[-1]
        stack.append(i)
    return out


def maxima(a: np.ndarray) -> np.ndarray:
    if a.size < 3:
        return np.zeros(0, dtype=np.int64)
    mid = a[1:-1]
    return np.flatnonzero((mid > a[:-2]) & (mid >= a[2:])) + 1


def prominences(a: np.ndarray, peaks: np.ndarray) -> np.ndarray:
    if not peaks.size:
        return np.zeros(0)
    left, right = _greater(a, False), _greater(a, True)
    out = np.empty(peaks.size)
    for k, i in enumerate(peaks.tolist()):
        lo = float(a[left[i] + 1:i + 1].min())
        hi = float(a[i:right[i]].min())
        out[k] = a[i] - max(lo, hi)
    return out


def _refine(x: np.ndarray, y: np.ndarray, i: int) -> float:
    if i <= 0 or i >= x.size - 1:
        return float(x[i])
    a, b, c = float(y[i - 1]), float(y[i]), float(y[i + 1])
    denom = a - 2 * b + c
    if denom == 0 or not math.isfinite(denom):
        return float(x[i])
    p = max(-0.5, min(0.5, 0.5 * (a - c) / denom))
    return float(x[i] + p * (x[i + 1] - x[i - 1]) / 2)


def label(s, x: float) -> str:
    digits = tech.label_digits(s.technique, s.x_unit)
    if s.technique == "ms" and abs(x - round(x)) > 0.05:
        digits = 1
    return f"{x:.{digits}f}"


def peaks(s, lo: float | None = None, hi: float | None = None, y_mode: str | None = None, limit: int = 50,
          prominence: float | None = None, threshold: float | None = None) -> list[dict]:
    limit = max(1, min(MAX_PEAKS, int(limit)))
    q = display.mode(s, y_mode)
    y = display.convert(s.y, s.y_quantity, q)
    full = (float(np.nanmin(s.x)), float(np.nanmax(s.x))) if s.x.size else (0.0, 0.0)
    idx = display.window(s.x, full[0] if lo is None else lo, full[1] if hi is None else hi, False)
    if not idx.size:
        return []
    if s.kind == tech.STICKS:
        ys = y[idx]
        top = float(np.nanmax(ys)) if np.isfinite(ys).any() else 0.0
        floor = threshold if threshold is not None else STICK_FLOOR * top
        found = [int(i) for i in idx[np.argsort(-np.nan_to_num(ys, nan=-np.inf), kind="stable")] if y[i] >= floor][:limit]
        return [{"x": float(s.x[i]), "y": float(y[i]), "label": label(s, float(s.x[i]))} for i in sorted(found, key=lambda i: s.x[i])]
    down = q == tech.TRANSMITTANCE or q == "reflectance"
    seg_x, seg_y = s.x[idx], y[idx]
    sig = np.nan_to_num(-seg_y if down else seg_y, nan=float(np.nanmin(-seg_y if down else seg_y)))
    cand = maxima(sig)
    if s.technique == "nmr":
        sigma = noise(s.y)
        floor = threshold if threshold is not None else float(np.median(s.y[np.isfinite(s.y)])) + NMR_SIGMA * sigma
        cand = cand[seg_y[cand] > floor]
        need = prominence if prominence is not None else 3.0 * sigma
    else:
        span = float(sig.max() - sig.min()) if sig.size else 0.0
        need = prominence if prominence is not None else 0.05 * span
        if threshold is not None:
            cand = cand[(seg_y[cand] <= threshold) if down else (seg_y[cand] >= threshold)]
    prom = prominences(sig, cand)
    keep = cand[prom >= need] if cand.size else cand
    order = np.argsort(-prom[prom >= need], kind="stable")[:limit] if keep.size else []
    out = []
    for i in sorted((int(keep[k]) for k in order), key=lambda i: seg_x[i]):
        x = _refine(seg_x, sig, i)
        out.append({"x": round(x, 6), "y": float(seg_y[i]), "label": label(s, x)})
    if s.direction == tech.DECREASING:
        out.reverse()
    return out


def area(s, lo: float, hi: float, baseline: bool = True) -> float:
    idx = display.window(s.x, lo, hi, False)
    if idx.size < 2:
        return 0.0
    xs, ys = s.x[idx], np.nan_to_num(s.y[idx])
    total = float(_trapezoid(ys, xs))
    if xs[-1] < xs[0]:
        total = -total
    if baseline:
        total -= 0.5 * (float(ys[0]) + float(ys[-1])) * abs(float(xs[-1] - xs[0]))
    return total


def integrals(s, items: list[dict], ref: str | None = None, value: float | None = None, baseline: bool = True) -> tuple[list[dict], float | None]:
    raw = {it["id"]: area(s, float(it["from"]), float(it["to"]), baseline) for it in items}
    scale = None
    if ref is not None and value is not None and raw.get(ref):
        scale = value / raw[ref]
    else:
        for it in items:
            v = it.get("value")
            if isinstance(v, (int, float)) and not isinstance(v, bool) and raw.get(it["id"]):
                scale = float(v) / raw[it["id"]]
                break
    if scale is None:
        first = next((raw[it["id"]] for it in items if raw.get(it["id"])), None)
        scale = 1.0 / first if first else None
    out = [{**it, "area": raw[it["id"]], "value": round(raw[it["id"]] * scale, 4) if scale is not None else None} for it in items]
    return out, scale


def baseline(s, degree: int = 3, rounds: int = 30) -> np.ndarray:
    y = np.nan_to_num(s.y)
    if y.size < degree + 2:
        return np.zeros_like(y)
    up = s.y_quantity == tech.TRANSMITTANCE
    z = -y if up else y.copy()
    t = (s.x - s.x.min()) / ((s.x.max() - s.x.min()) or 1.0)
    fit = z
    for _ in range(rounds):
        coef = np.polyfit(t, z, degree)
        fit = np.polyval(coef, t)
        nz = np.minimum(z, fit)
        if np.allclose(nz, z):
            break
        z = nz
    return -fit if up else fit


def corrected(s, base: np.ndarray) -> np.ndarray:
    if s.y_quantity == tech.TRANSMITTANCE:
        return np.where(base > 0, s.y * 100.0 / np.where(base > 0, base, 1.0), s.y)
    return s.y - base
