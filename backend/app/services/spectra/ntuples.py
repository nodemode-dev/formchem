from dataclasses import dataclass

import numpy as np

from app.services.spectra import jcamp, ldr, tables
from app.services.spectra import technique as tech
from app.services.spectra.issues import Issues

ATTRIBUTES = ("VARNAME", "SYMBOL", "VARTYPE", "VARFORM", "VARDIM", "UNITS", "FIRST", "LAST", "MIN", "MAX", "FACTOR")
MAX_PAGES = 4096


@dataclass
class Page:
    label: str
    symbol: str
    name: str
    unit: str
    x: np.ndarray
    y: np.ndarray
    grouped: bool
    extra: dict
    forms: set


def _split(text: str) -> list[str]:
    return [p.strip() for p in (text or "").split(",")]


def _pick(values: list, i: int, default=None):
    return values[i] if 0 <= i < len(values) and values[i] not in (None, "") else default


def _sections(blk: ldr.RawBlock, start: ldr.Record) -> tuple[dict[str, ldr.Record], list[dict[str, ldr.Record]], bool]:
    attrs: dict[str, ldr.Record] = {}
    pages: list[dict[str, ldr.Record]] = []
    inside = closed = False
    for r in blk.records:
        if r is start:
            inside = True
            continue
        if not inside or not r.key:
            continue
        if r.key == "ENDNTUPLES":
            closed = True
            break
        if r.key == "PAGE":
            pages.append({"PAGE": r})
        elif pages:
            pages[-1].setdefault(r.key, r)
        else:
            attrs.setdefault(r.key, r)
    return attrs, pages, closed


def _page(recs: dict[str, ldr.Record], cols: dict[str, list], issues: Issues) -> Page | None:
    table = recs.get("DATATABLE")
    label = recs["PAGE"].text() or str(len(cols))
    if table is None:
        issues.warn("page_empty", f"NTUPLES page {label} has no ##DATA TABLE=; it was skipped.", recs["PAGE"].line)
        return None
    vl = tables.var_list(table.value)
    symbols = cols["SYMBOL"]
    if not vl.symbols or any(s not in symbols for s in vl.symbols):
        issues.warn("page_symbols", f"NTUPLES page {label} uses symbols ({table.value}) not declared in ##SYMBOL=; it was skipped.", table.line)
        return None
    ix, iy = symbols.index(vl.symbols[0]), symbols.index(vl.symbols[1]) if len(vl.symbols) > 1 else -1
    factor = [tables.number(f) or 1.0 for f in cols["FACTOR"]]
    first, last = [tables.number(v) for v in cols["FIRST"]], [tables.number(v) for v in cols["LAST"]]
    dims = [tables.number(v) for v in cols["VARDIM"]]
    what = f"NTUPLES page {label}"
    if vl.form == tables.EQUIDISTANT:
        n = tables.number(recs["NPOINTS"].text()) if "NPOINTS" in recs else _pick(dims, ix)
        p = tables.Equidistant(_pick(first, ix), _pick(last, ix), int(n) if n else None, _pick(factor, ix, 1.0), _pick(factor, iy, 1.0),
                               None, _pick(first, iy))
        x, y, forms = tables.equidistant(table.lines, p, issues, what)
        extra: dict = {}
        grouped = False
    elif vl.form == tables.GROUPED:
        found, forms = tables.grouped(table.lines, len(vl.symbols), issues, what)
        scaled = [c * _pick(factor, symbols.index(s), 1.0) for s, c in zip(vl.symbols, found)]
        x = scaled[0]
        y = scaled[1] if len(scaled) > 1 else np.ones_like(x)
        extra = {s.lower(): c for s, c in zip(vl.symbols[2:], scaled[2:])}
        grouped = True
    else:
        issues.warn("variable_list", f"{what} has a data table form FormChem does not read ({table.value}); it was skipped.", table.line)
        return None
    if not x.size:
        return None
    return Page(label, symbols[iy] if iy >= 0 else "", _pick(cols["VARNAME"], iy, ""), _pick(cols["UNITS"], iy, ""), x, y, grouped, extra, forms)


def _role(page: Page, word: str, symbol: str) -> bool:
    return word in page.name.upper() or page.symbol == symbol


def build(blk: ldr.RawBlock, start: ldr.Record, index: int, title: str, dtype: str, meta: dict, comments: list, issues: Issues):
    attrs, raw_pages, closed = _sections(blk, start)
    skipped = {"title": title, "data_type": dtype or start.value.upper(), "line": blk.line}
    if not closed:
        issues.warn("missing_end_ntuples", "The NTUPLES table has no ##END NTUPLES=; it was read to the end of the block.")
    cols = {k: _split(attrs[k].text()) if k in attrs else [] for k in ATTRIBUTES}
    cols["SYMBOL"] = [s.upper() for s in cols["SYMBOL"]]
    if not cols["SYMBOL"]:
        issues.error("ntuples_symbols", "The NTUPLES table has no ##SYMBOL= list.")
        return {**skipped, "reason": "its NTUPLES table declares no symbols", "report": issues.as_list()}
    independent = sum(1 for t in cols["VARTYPE"] if t.upper() == "INDEPENDENT")
    dims = tables.number(attrs["NUMDIM"].text()) if "NUMDIM" in attrs else None
    if independent > 1 or (dims is not None and dims > 1):
        issues.error("2d_unsupported", "This is a 2D spectrum (two independent variables); 2D spectra are not drawn in this version.")
        return {**skipped, "reason": "2D NTUPLES spectra are not supported yet", "report": issues.as_list()}
    if len(raw_pages) > MAX_PAGES:
        issues.warn("pages", f"The NTUPLES table has {len(raw_pages)} pages; only the first {MAX_PAGES} were read.")
    pages = [p for p in (_page(r, cols, issues) for r in raw_pages[:MAX_PAGES]) if p is not None]
    if not pages:
        return {**skipped, "reason": "its NTUPLES table has no readable pages", "report": issues.as_list()}
    real = next((p for p in pages if _role(p, "REAL", "R")), pages[0])
    imag = next((p for p in pages if p is not real and _role(p, "IMAG", "I")), None)
    if imag is not None and (imag.x.size != real.x.size or not np.allclose(imag.x, real.x, rtol=0, atol=1e-6 * max(1.0, float(np.max(np.abs(real.x)))))):
        issues.warn("imag_mismatch", "The imaginary page does not share the real page's x values; it was left out.")
        imag = None
    others = len(pages) - 1 - (imag is not None)
    if others > 0:
        issues.info("pages_left_out", f"The NTUPLES table holds {len(pages)} pages; page {real.label} is shown and {others} other pages were left out.")
    symbols = cols["SYMBOL"]
    ix = symbols.index("X") if "X" in symbols else 0
    unit = tech.x_unit(_pick(cols["UNITS"], ix, "") or blk.value("XUNITS"))
    kind_word = (dtype or start.value).upper()
    found = tech.of(kind_word, unit) or "uvvis"
    x_name = _pick(cols["VARNAME"], ix, "").upper()
    s = jcamp.Spectrum(index, title, kind_word, found, tech.CONTINUOUS, real.x, real.y, issues,
                       imag.y if imag is not None else None, unit, tech.y_quantity(real.unit, found), real.unit,
                       metadata=meta, comments=comments, extra=real.extra, block_id=blk.value("BLOCKID") or None,
                       data_class="NTUPLES", line=blk.line)
    s.forms = {"NTUPLES"} | real.forms | (imag.forms if imag is not None else set())
    if real.grouped and (found == "ms" or "PEAK" in kind_word):
        s.kind = tech.STICKS
    if "TIME" in x_name and found == "nmr":
        s.x_unit = "s"
    return jcamp.finish(s, meta)
