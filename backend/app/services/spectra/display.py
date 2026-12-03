import math

import numpy as np

from app.services.spectra import technique as tech

N_DEFAULT, N_MIN, N_MAX = 2000, 16, 20000
FLOOR = 1e-6


def clamp_n(n: int | None) -> int:
    return N_DEFAULT if n is None else max(N_MIN, min(N_MAX, int(n)))


def convert(y: np.ndarray, frm: str, to: str | None) -> np.ndarray:
    if not to or frm == to:
        return y
    if frm == tech.TRANSMITTANCE and to == tech.ABSORBANCE:
        return -np.log10(np.clip(y / 100.0, FLOOR, None))
    if frm == tech.ABSORBANCE and to == tech.TRANSMITTANCE:
        return 100.0 * np.power(10.0, -y)
    return y


def mode(s, wanted: str | None) -> str:
    modes = s.y_modes()
    return wanted if wanted in modes else s.y_quantity


def hz_to_ppm(hz, mhz: float):
    return np.asarray(hz, dtype=float) / mhz


def ppm_to_hz(ppm, mhz: float):
    return np.asarray(ppm, dtype=float) * mhz


def _finite_range(a: np.ndarray) -> tuple[float, float] | None:
    f = a[np.isfinite(a)]
    return (float(f.min()), float(f.max())) if f.size else None


def auto_view(s, y_mode: str | None = None) -> dict:
    q = mode(s, y_mode)
    xr = _finite_range(s.x) or (0.0, 1.0)
    if s.kind == tech.STICKS:
        pad = max(1.0, 0.05 * (xr[1] - xr[0]))
        xr = (max(0.0, xr[0] - pad) if xr[0] >= 0 else xr[0] - pad, xr[1] + pad)
    y = convert(s.y, s.y_quantity, q)
    lo, hi = _finite_range(y) or (0.0, 1.0)
    span = (hi - lo) or abs(hi) or 1.0
    if q == tech.TRANSMITTANCE:
        y_from, y_to = min(0.0, lo), max(100.0, hi)
    elif s.kind == tech.STICKS or q in (tech.ABSORBANCE, "abundance"):
        y_from, y_to = min(0.0, lo - 0.05 * span if lo < 0 else 0.0), hi + 0.05 * span
    else:
        y_from, y_to = lo - 0.05 * span, hi + 0.05 * span
    left, right = (xr[1], xr[0]) if s.direction == tech.DECREASING else (xr[0], xr[1])
    return {"x_from": left, "x_to": right, "y_from": y_from, "y_to": y_to}


def merged_view(s, view: dict | None, y_mode: str | None) -> dict:
    out = auto_view(s, y_mode)
    for key in ("x_from", "x_to", "y_from", "y_to"):
        v = (view or {}).get(key)
        if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v):
            out[key] = float(v)
    return out


def window(x: np.ndarray, lo: float, hi: float, pad: bool) -> np.ndarray:
    a, b = min(lo, hi), max(lo, hi)
    idx = np.flatnonzero((x >= a) & (x <= b))
    if not pad or not idx.size:
        return idx
    first, last = int(idx[0]), int(idx[-1])
    if last - first + 1 == idx.size:
        return np.arange(max(0, first - 1), min(x.size, last + 2))
    return idx


def minmax(idx: np.ndarray, y: np.ndarray, n: int) -> np.ndarray:
    m = idx.size
    if m <= n:
        return idx
    buckets = max(1, n // 2)
    edges = np.linspace(0, m, buckets + 1).astype(int)
    seg_y = y[idx]
    low = np.where(np.isfinite(seg_y), seg_y, np.inf)
    high = np.where(np.isfinite(seg_y), seg_y, -np.inf)
    keep = np.empty(2 * buckets, dtype=np.int64)
    k = 0
    for a, b in zip(edges[:-1], edges[1:]):
        if b <= a:
            continue
        keep[k] = a + int(np.argmin(low[a:b]))
        keep[k + 1] = a + int(np.argmax(high[a:b]))
        k += 2
    return idx[np.unique(np.concatenate(([0, m - 1], keep[:k])))]


def tallest(idx: np.ndarray, y: np.ndarray, n: int) -> np.ndarray:
    if idx.size <= n:
        return idx
    order = np.argsort(-np.nan_to_num(y[idx], nan=-np.inf), kind="stable")[:n]
    return np.sort(idx[order])


def _list(a: np.ndarray) -> list:
    return [None if not math.isfinite(v) else v for v in a.astype(float).tolist()]


def points(s, lo: float | None, hi: float | None, n: int, y_mode: str | None = None, want_imag: bool = False) -> dict:
    q = mode(s, y_mode)
    y = convert(s.y, s.y_quantity, q)
    full = _finite_range(s.x) or (0.0, 0.0)
    a = full[0] if lo is None else lo
    b = full[1] if hi is None else hi
    sticks = s.kind == tech.STICKS
    idx = window(s.x, a, b, not sticks)
    total = int(idx.size)
    chosen = tallest(idx, y, n) if sticks else minmax(idx, y, n)
    order = np.argsort(s.x[chosen], kind="stable")
    if s.direction == tech.DECREASING:
        order = order[::-1]
    chosen = chosen[order]
    left, right = (max(a, b), min(a, b)) if s.direction == tech.DECREASING else (min(a, b), max(a, b))
    yr = _finite_range(y) or (0.0, 0.0)
    return {
        "x": _list(s.x[chosen]), "y": _list(y[chosen]),
        "imag": _list(s.imag[chosen]) if want_imag and s.imag is not None else None,
        "n": int(chosen.size), "total": total, "decimated": int(chosen.size) < total,
        "range": {"from": left, "to": right},
        "full": {"x_min": full[0], "x_max": full[1], "y_min": yr[0], "y_max": yr[1]},
        "direction": s.direction, "y_mode": q if s.y_modes() else None, "y_modes": s.y_modes(),
        "axis": {"x": s.x_axis(), "y": s.y_axis(q)},
    }
