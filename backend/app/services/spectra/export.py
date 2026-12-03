import math

import numpy as np

from app.services.spectra import READER, display
from app.services.spectra import technique as tech

LINE = 80
X_UNITS_OUT = {"cm-1": "1/CM", "nm": "NANOMETERS", "um": "MICROMETERS", "ppm": "PPM", "Hz": "HZ", "m/z": "M/Z", "s": "SECONDS"}
Y_UNITS_OUT = {tech.TRANSMITTANCE: "TRANSMITTANCE", tech.ABSORBANCE: "ABSORBANCE", "reflectance": "REFLECTANCE",
               "kubelka-munk": "KUBELKA-MUNK", "abundance": "RELATIVE ABUNDANCE", "intensity": "ARBITRARY UNITS"}
DATA_TYPES = {"ir": "INFRARED SPECTRUM", "raman": "RAMAN SPECTRUM", "uvvis": "UV/VIS SPECTRUM", "ms": "MASS SPECTRUM", "nmr": "NMR SPECTRUM"}
REWRITTEN = frozenset({"TITLE", "JCAMP-DX", "DATA TYPE", "DATA CLASS", "XUNITS", "YUNITS", "XFACTOR", "YFACTOR", "FIRSTX", "LASTX",
                       "NPOINTS", "FIRSTY", "DELTAX", "MINX", "MAXX", "MINY", "MAXY", "NTUPLES", "BLOCK_ID", "BLOCKS",
                       ".SHIFT REFERENCE", "END"})


def num(v: float) -> str:
    if not math.isfinite(v):
        return "?"
    text = format(float(v) + 0.0, ".10g")
    return text[:-2] if text.endswith(".0") else text


def _clean(text: str) -> str:
    return " ".join(str(text).replace("##", "#").split())


def _slice(s, lo: float | None, hi: float | None) -> np.ndarray:
    if lo is None and hi is None:
        return np.arange(s.x.size)
    full = (float(np.nanmin(s.x)), float(np.nanmax(s.x)))
    return display.window(s.x, full[0] if lo is None else lo, full[1] if hi is None else hi, False)


def _equidistant(x: np.ndarray) -> bool:
    if x.size < 3:
        return False
    d = np.diff(x)
    return bool(np.allclose(d, d[0], rtol=1e-6, atol=1e-12 * max(1.0, abs(float(x[0])))))


def _header(s, y_mode: str, data_class: str, block_id: int | None) -> list[str]:
    out = [f"##TITLE={_clean(s.title)}", "##JCAMP-DX=5.01 $$ " + READER, f"##DATA TYPE={s.data_type or DATA_TYPES.get(s.technique, 'SPECTRUM')}",
           f"##DATA CLASS={data_class}"]
    if block_id is not None:
        out.append(f"##BLOCK_ID={block_id}")
    for label, value in s.metadata.items():
        if label.upper() in REWRITTEN or label.replace(" ", "").upper() in ("JCAMPDX", "DATATYPE", "DATACLASS", "BLOCKID"):
            continue
        lines = str(value).splitlines() or [""]
        out.append(f"##{label}={lines[0]}")
        out.extend(line.replace("##", "#") for line in lines[1:])
    out.append(f"##XUNITS={X_UNITS_OUT.get(s.x_unit, s.x_unit.upper() or 'ARBITRARY UNITS')}")
    out.append(f"##YUNITS={Y_UNITS_OUT.get(y_mode, 'ARBITRARY UNITS')}")
    return out


def _xydata(x: np.ndarray, y: np.ndarray) -> list[str]:
    step = (float(x[-1]) - float(x[0])) / (x.size - 1)
    out = [f"##FIRSTX={num(float(x[0]))}", f"##LASTX={num(float(x[-1]))}", f"##DELTAX={num(step)}", f"##NPOINTS={x.size}",
           "##XFACTOR=1", "##YFACTOR=1", f"##FIRSTY={num(float(y[0]))}", "##XYDATA=(X++(Y..Y))"]
    i = 0
    while i < x.size:
        line = num(float(x[i]))
        j = i
        while j < x.size:
            token = " " + num(float(y[j]))
            if len(line) + len(token) > LINE and j > i:
                break
            line += token
            j += 1
        out.append(line)
        i = j
    return out


def _pairs(label: str, x: np.ndarray, y: np.ndarray) -> list[str]:
    return [f"##NPOINTS={x.size}", "##XFACTOR=1", "##YFACTOR=1", f"##{label}=(XY..XY)"] + [f"{num(float(a))}, {num(float(b))}" for a, b in zip(x, y)]


def _block(s, idx: np.ndarray, y_mode: str, block_id: int | None) -> list[str]:
    x = s.x[idx]
    y = display.convert(s.y, s.y_quantity, y_mode)[idx]
    if s.kind == tech.STICKS:
        return _header(s, y_mode, "PEAK TABLE", block_id) + _pairs("PEAK TABLE", x, y) + ["##END="]
    if _equidistant(x):
        return _header(s, y_mode, "XYDATA", block_id) + _xydata(x, y) + ["##END="]
    return _header(s, y_mode, "XYPOINTS", block_id) + _pairs("XYPOINTS", x, y) + ["##END="]


def jdx(s, peaks: list[dict] | None = None, y_mode: str | None = None, lo: float | None = None, hi: float | None = None) -> tuple[str, list[str]]:
    q = display.mode(s, y_mode)
    idx = _slice(s, lo, hi)
    notes: list[str] = []
    if s.imag is not None:
        notes.append("The imaginary NMR channel is not written; only the real spectrum is.")
    if not idx.size:
        raise ValueError("There are no points in the chosen range.")
    marks = [p for p in (peaks or []) if isinstance(p.get("x"), (int, float)) and not isinstance(p.get("x"), bool)]
    if not marks:
        return "\n".join(_block(s, idx, q, None)) + "\n", notes
    px = np.asarray([float(p["x"]) for p in marks])
    py = np.asarray([float(p["y"]) if isinstance(p.get("y"), (int, float)) else math.nan for p in marks])
    out = [f"##TITLE={_clean(s.title)} with peaks", "##JCAMP-DX=5.01 $$ " + READER, "##DATA TYPE=LINK", "##BLOCKS=2"]
    out += _block(s, idx, q, 1)
    out += [f"##TITLE={_clean(s.title)} peaks", "##JCAMP-DX=5.01", f"##DATA TYPE={s.data_type or DATA_TYPES.get(s.technique, 'SPECTRUM')}",
            "##DATA CLASS=PEAK TABLE", "##BLOCK_ID=2", "##CROSS REFERENCE=BLOCK_ID= 1",
            f"##XUNITS={X_UNITS_OUT.get(s.x_unit, s.x_unit.upper())}", f"##YUNITS={Y_UNITS_OUT.get(q, 'ARBITRARY UNITS')}"]
    out += _pairs("PEAK TABLE", px, py)
    named = [f"{num(float(p['x']))}, {_clean(p['label'])}" for p in marks if isinstance(p.get("label"), str) and p["label"].strip()]
    if named:
        out += ["##$FORMCHEM PEAK LABELS=(X, LABEL)"] + named
    out += ["##END=", "##END="]
    return "\n".join(out) + "\n", notes


def _cell(text: str) -> str:
    return f'"{text.replace(chr(34), chr(34) * 2)}"' if any(c in text for c in ',"\n') else text


def csv(s, y_mode: str | None = None, lo: float | None = None, hi: float | None = None) -> str:
    q = display.mode(s, y_mode)
    idx = _slice(s, lo, hi)
    order = np.argsort(s.x[idx], kind="stable")
    if s.direction == tech.DECREASING:
        order = order[::-1]
    idx = idx[order]
    y = display.convert(s.y, s.y_quantity, q)
    head = [s.x_axis()["label"], s.y_axis(q)["label"]] + (["Imaginary"] if s.imag is not None else [])
    rows = [",".join(_cell(h) for h in head)]
    for i in idx.tolist():
        row = [num(float(s.x[i])), num(float(y[i]))]
        if s.imag is not None:
            row.append(num(float(s.imag[i])))
        rows.append(",".join(row))
    return "\r\n".join(rows) + "\r\n"
