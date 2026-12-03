import re
from dataclasses import dataclass, field

import numpy as np

from app.services.spectra import READER, ldr, tables
from app.services.spectra import technique as tech
from app.services.spectra.issues import Issues

DATA_KEYS = ("XYDATA", "XYPOINTS", "PEAKTABLE", "NTUPLES")
STRUCTURE_KEYS = ("MOLFORM", "ATOMLIST", "BONDLIST", "CHARGE", "RADICAL")
NTUPLE_KEYS = frozenset({"VARNAME", "SYMBOL", "VARTYPE", "VARFORM", "VARDIM", "UNITS", "FIRST", "LAST", "MIN", "MAX", "FACTOR",
                         "PAGE", "DATATABLE", "ENDNTUPLES", "POSITION", "NPOINTS", "NUMDIM"})
MAX_POINTS = 4_000_000


class JcampError(ValueError):
    pass


@dataclass
class Spectrum:
    index: int
    title: str
    data_type: str
    technique: str
    kind: str
    x: np.ndarray
    y: np.ndarray
    issues: Issues
    imag: np.ndarray | None = None
    x_unit: str = ""
    y_quantity: str = "intensity"
    y_units: str = ""
    nucleus: str | None = None
    frequency: float | None = None
    metadata: dict = field(default_factory=dict)
    comments: list = field(default_factory=list)
    forms: set = field(default_factory=set)
    extra: dict = field(default_factory=dict)
    block_id: str | None = None
    data_class: str = ""
    line: int = 0

    @property
    def direction(self) -> str:
        return tech.direction(self.technique, self.x_unit, self.kind)

    def x_axis(self) -> dict:
        return tech.x_axis(self.technique, self.x_unit)

    def y_axis(self, mode: str | None = None) -> dict:
        return tech.y_axis(mode or self.y_quantity)

    def y_modes(self) -> list[str]:
        return tech.y_modes(self.technique, self.y_quantity)

    def report(self) -> list[dict]:
        return self.issues.as_list()

    def summary(self) -> dict:
        finite = np.isfinite(self.y)
        return {
            "index": self.index, "title": self.title, "data_type": self.data_type, "data_class": self.data_class,
            "technique": self.technique, "nucleus": self.nucleus, "kind": self.kind, "points": int(self.x.size),
            "x_range": [float(np.min(self.x)), float(np.max(self.x))] if self.x.size else None,
            "y_range": [float(np.min(self.y[finite])), float(np.max(self.y[finite]))] if finite.any() else None,
            "direction": self.direction, "axis": {"x": self.x_axis(), "y": self.y_axis()},
            "y_mode": self.y_quantity if self.y_modes() else None, "y_modes": self.y_modes(),
            "frequency": self.frequency, "block_id": self.block_id, "forms": sorted(self.forms),
            "has_imag": self.imag is not None, "report": self.report(),
        }


@dataclass
class JcampFile:
    version: str
    spectra: list[Spectrum]
    skipped: list[dict]
    issues: Issues
    link: bool = False

    def report(self) -> list[dict]:
        out = self.issues.as_list()
        for s in self.spectra:
            out.extend(s.report())
        return out


def _label(rec: ldr.Record) -> str:
    return re.sub(r"\s+", " ", rec.label).strip()


def _metadata(blk: ldr.RawBlock, issues: Issues) -> tuple[dict, list[str]]:
    meta: dict[str, str] = {}
    comments: list[str] = []
    inside = False
    for r in blk.records:
        comments.extend(r.comments if r.key else [])
        if not r.key:
            comments.append(r.value)
            continue
        if r.key == "NTUPLES":
            inside = True
        if r.key == "ENDNTUPLES":
            inside = False
            continue
        if r.key in DATA_KEYS[:3] or (inside and r.key in NTUPLE_KEYS):
            continue
        name = _label(r)
        if name in meta:
            if meta[name] != r.text():
                issues.info("duplicate_label", f"##{name}= appears more than once; the first value was kept.", r.line)
            continue
        meta[name] = r.text()
    return meta, [c for c in comments if c]


def _equidistant_header(blk: ldr.RawBlock) -> tables.Equidistant:
    n = tables.number(blk.value("NPOINTS"))
    return tables.Equidistant(
        tables.number(blk.value("FIRSTX")), tables.number(blk.value("LASTX")), int(n) if n else None,
        tables.number(blk.value("XFACTOR")) or 1.0, tables.number(blk.value("YFACTOR")) or 1.0,
        tables.number(blk.value("DELTAX")), tables.number(blk.value("FIRSTY")),
    )


def _xy(blk: ldr.RawBlock, rec: ldr.Record, issues: Issues) -> tuple[np.ndarray, np.ndarray, set, dict, str]:
    vl = tables.var_list(rec.value)
    p = _equidistant_header(blk)
    if rec.key == "XYDATA" and vl.form != tables.GROUPED:
        if vl.form != tables.EQUIDISTANT:
            issues.warn("variable_list", f"##XYDATA={rec.value} is not a known variable list; it was read as (X++(Y..Y)).", rec.line)
        x, y, forms = tables.equidistant(rec.lines, p, issues)
        return x, y, forms, {}, tech.CONTINUOUS
    symbols = vl.symbols if vl.form == tables.GROUPED else ["X", "Y"]
    if vl.form != tables.GROUPED:
        issues.warn("variable_list", f"##{_label(rec)}={rec.value} is not a known variable list; it was read as (XY..XY).", rec.line)
    cols, forms = tables.grouped(rec.lines, len(symbols), issues, _label(rec))
    x = cols[0] * p.xfactor
    y = cols[1] * p.yfactor if len(cols) > 1 else np.ones_like(x)
    extra = {s.lower(): c for s, c in zip(symbols[2:], cols[2:])}
    kind = tech.STICKS if rec.key == "PEAKTABLE" else tech.CONTINUOUS
    return x, y, forms, extra, kind


def _ordered(x: np.ndarray, y: np.ndarray, extra: dict, issues: Issues) -> tuple[np.ndarray, np.ndarray, dict]:
    if x.size < 2:
        return x, y, extra
    d = np.diff(x)
    if (d >= 0).all() or (d <= 0).all():
        return x, y, extra
    order = np.argsort(x, kind="stable")
    issues.info("sorted", "The points were not in x order and were sorted.")
    return x[order], y[order], {k: v[order] for k, v in extra.items()}


def _shift_reference(raw: str, x: np.ndarray, issues: Issues) -> np.ndarray:
    parts = [p.strip() for p in raw.strip().strip("()").split(",")]
    point = tables.number(parts[2]) if len(parts) > 2 else None
    value = tables.number(parts[3]) if len(parts) > 3 else None
    if point is None or value is None:
        issues.warn("shift_reference", f"##.SHIFT REFERENCE={raw} could not be read; shifts were not referenced.")
        return x
    i = int(point) - 1
    if not 0 <= i < x.size:
        issues.warn("shift_reference", f"##.SHIFT REFERENCE names point {int(point)}, outside the {x.size} points; shifts were not referenced.")
        return x
    offset = value - float(x[i])
    if abs(offset) > 1e-9:
        issues.info("shift_reference", f"Shifts were referenced so point {int(point)} reads {value:g} ppm ({parts[1] if len(parts) > 1 else 'reference'}).")
    return x + offset


def finish(s: Spectrum, blk_meta: dict) -> Spectrum:
    issues = s.issues
    if s.technique == "nmr":
        s.frequency = tables.number(blk_meta.get(".OBSERVE FREQUENCY"))
        s.nucleus = tech.nucleus(blk_meta.get(".OBSERVE NUCLEUS", ""))
        if s.nucleus is None:
            issues.info("no_nucleus", "The file does not name the observed nucleus.")
        if s.x_unit == "s" or "FID" in s.data_type.upper():
            s.kind = tech.FID
            issues.info("fid", "This is time-domain NMR data (an FID); it is shown as acquired, without a Fourier transform.")
        elif s.x_unit == "Hz":
            if s.frequency:
                s.x = s.x / s.frequency
                s.x_unit = "ppm"
                issues.info("hz_to_ppm", f"Frequencies in Hz were divided by the observe frequency ({s.frequency:g} MHz) to give ppm.")
                ref = blk_meta.get(".SHIFT REFERENCE")
                if ref:
                    s.x = _shift_reference(ref, s.x, issues)
                else:
                    issues.info("no_shift_reference", "There is no ##.SHIFT REFERENCE; 0 Hz was taken as 0 ppm.")
            else:
                issues.warn("no_observe_frequency", "There is no ##.OBSERVE FREQUENCY, so the shift axis stays in Hz.")
    if s.y_quantity == tech.TRANSMITTANCE and s.y.size:
        top = np.nanmax(s.y) if np.isfinite(s.y).any() else 0
        if 0 < top <= 1.5:
            s.y = s.y * 100.0
            issues.info("transmittance_percent", "Transmittance was stored as a fraction and is shown as percent.")
    if s.technique == "ms" and s.kind == tech.CONTINUOUS and "PEAK" in s.data_class.upper():
        s.kind = tech.STICKS
    if s.x.size > MAX_POINTS:
        raise JcampError(f"Block {s.index + 1} holds more than {MAX_POINTS} points.")
    return s


def _structure(blk: ldr.RawBlock) -> bool:
    return any(blk.first(k) is not None for k in STRUCTURE_KEYS[:3]) or "STRUCTURE" in blk.value("DATATYPE").upper()


def build(blk: ldr.RawBlock, index: int) -> Spectrum | dict:
    issues = Issues(index)
    title = blk.value("TITLE") or f"Block {index + 1}"
    dtype = blk.value("DATATYPE").strip().upper()
    meta, comments = _metadata(blk, issues)
    data = next((r for r in blk.records if r.key in DATA_KEYS), None)
    if data is None:
        reason = ("a structure block (JCAMP-CS); it is kept in the file but not drawn" if _structure(blk)
                  else "it holds no XYDATA, XYPOINTS, PEAK TABLE or NTUPLES")
        return {"title": title, "data_type": dtype, "line": blk.line, "reason": reason}
    unit = tech.x_unit(blk.value("XUNITS"))
    if data.key == "NTUPLES":
        from app.services.spectra import ntuples
        return ntuples.build(blk, data, index, title, dtype, meta, comments, issues)
    x, y, forms, extra, kind = _xy(blk, data, issues)
    if not x.size:
        return {"title": title, "data_type": dtype, "line": blk.line, "reason": "its data table holds no points", "report": issues.as_list()}
    x, y, extra = _ordered(x, y, extra, issues) if data.key != "XYDATA" else (x, y, extra)
    found = tech.of(dtype, unit)
    if found is None:
        found = "uvvis"
        issues.warn("unknown_technique", f"##DATA TYPE={dtype or '(none)'} with x units {unit or '(none)'} names no known technique; it is drawn as a plain spectrum.")
    y_units = blk.value("YUNITS")
    s = Spectrum(index, title, dtype, found, kind, x, y, issues, None, unit, tech.y_quantity(y_units, found), y_units.strip(),
                 metadata=meta, comments=comments, forms=forms, extra=extra, block_id=blk.value("BLOCKID") or None,
                 data_class=blk.value("DATACLASS").strip().upper() or {"XYDATA": "XYDATA", "XYPOINTS": "XYPOINTS"}.get(data.key, "PEAK TABLE"),
                 line=blk.line)
    if data.key == "PEAKTABLE" or (found == "ms" and data.key == "XYPOINTS"):
        s.kind = tech.STICKS
    return finish(s, meta)


def _walk(blocks: list[ldr.RawBlock], out: JcampFile, version: list[str]) -> None:
    for blk in blocks:
        dtype = blk.value("DATATYPE").strip().upper()
        if not version[0]:
            version[0] = blk.value("JCAMPDX").split("$$")[0].strip()
        if blk.children or dtype == "LINK":
            out.link = True
            want = tables.number(blk.value("BLOCKS"))
            if want is not None and int(want) != len(blk.children):
                out.issues.warn("blocks", f"##BLOCKS={int(want)} but the LINK block holds {len(blk.children)} blocks; all blocks found were read.")
            out.skipped.append({"title": blk.value("TITLE"), "data_type": dtype or "LINK", "line": blk.line,
                                "reason": "a LINK block; its blocks are listed one by one"})
            if any(r.key in DATA_KEYS for r in blk.records):
                _one(blk, out)
            _walk(blk.children, out, version)
            continue
        _one(blk, out)


def _one(blk: ldr.RawBlock, out: JcampFile) -> None:
    found = build(blk, len(out.spectra))
    if isinstance(found, Spectrum):
        out.spectra.append(found)
    else:
        out.skipped.append(found)


def parse(data: bytes) -> JcampFile:
    issues = Issues()
    roots = ldr.read(data, issues)
    if not roots:
        raise JcampError("This is not a JCAMP-DX file: it has no ##TITLE= record.")
    out = JcampFile("", [], [], issues)
    version = [""]
    _walk(roots, out, version)
    out.version = version[0]
    if len(roots) > 1 and not out.link:
        issues.info("several_blocks", f"The file holds {len(roots)} blocks one after another without a LINK block; each was read.")
    ids = [s.block_id for s in out.spectra if s.block_id]
    if len(ids) != len(set(ids)):
        issues.warn("block_id", "Two blocks share one ##BLOCK_ID.")
    if not out.spectra:
        reasons = "; ".join(f"{k['title'] or 'untitled'}: {k['reason']}" for k in out.skipped if k.get("data_type") != "LINK")
        raise JcampError(f"The file holds no spectrum FormChem can draw{f' ({reasons})' if reasons else ''}.")
    return out


def describe(f: JcampFile, name: str | None = None) -> dict:
    return {"format": "JCAMP-DX", "version": f.version, "name": name, "method": READER, "link": f.link,
            "blocks": [s.summary() for s in f.spectra], "skipped": f.skipped, "report": f.issues.as_list()}
