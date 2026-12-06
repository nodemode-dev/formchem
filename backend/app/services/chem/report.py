from typing import Iterable

INFO, WARN, ERROR = "info", "warn", "error"
INTERNAL = frozenset({"reaction_arrow", "query_ignored", "conditions_comment"})

SEVERITY = {
    "coordinates_generated": INFO, "coordinates_flattened": INFO, "rescaled": INFO, "abbreviations_expanded": INFO,
    "inchi_normalised": INFO, "reaction_arrow": INFO, "v3000": INFO, "molfile_merged": INFO, "styles_dropped": INFO,
    "conditions_comment": INFO, "bond_length_changed": INFO, "names_dropped": INFO, "reaction_layout": INFO,
    "abbreviations_kept": INFO, "abbreviations_contracted": INFO, "fasta_as_atoms": INFO,
    "parse_failed": ERROR, "record_failed": ERROR, "inchi_failed": ERROR, "engine_error": ERROR,
}

TEXTS = {
    "record_failed": "{n} records could not be read and were skipped.",
    "parse_failed": "{n} parts of the file could not be read.",
    "structure_problem": "{n} valence or aromaticity problems were found and kept as drawn.",
    "valence_fixed": "{n} atoms had their valence or hydrogen count adjusted.",
    "stereo_unknown": "{n} stereocentres or double bonds have unknown configuration.",
    "coordinates_generated": "{n} structures had no 2D coordinates; a layout was generated.",
    "coordinates_flattened": "{n} structures had 3D coordinates and were flattened to 2D.",
    "unsupported_object": "{n} drawing objects of kinds FormChem does not read were left out.",
    "text_dropped": "{n} text objects are not stored in this format.",
    "graphics_dropped": "{n} arrows, plus signs and other drawing objects are not stored in this format.",
    "enhanced_stereo_lost": "{n} enhanced stereo groups are not stored in this format.",
    "query_lost": "{n} query features are not stored in this format.",
    "rgroups_lost": "{n} R-group definitions are not stored in this format.",
    "sgroups_dropped": "{n} Sgroups (brackets, data or superatoms) were not read.",
    "data_dropped": "{n} data fields are not stored in this format.",
    "cannot_kekulise": "{n} aromatic systems could not be kekulised.",
    "unknown_label": "{n} labels are not elements or known abbreviations.",
}


def item(code: str, count: int = 1, text: str = "", severity: str | None = None, atoms: Iterable[str] = (),
         bonds: Iterable[str] = (), objects: Iterable[str] = ()) -> dict:
    out: dict = {"code": code, "count": max(1, int(count)), "text": text or TEXTS.get(code, code).format(n=count),
                 "severity": severity or SEVERITY.get(code, "warn")}
    for key, values in (("atoms", atoms), ("bonds", bonds), ("objects", objects)):
        found = sorted({v for v in values if v})
        if found:
            out[key] = found
    return out


def _count(w: dict) -> int:
    if isinstance(w.get("count"), int) and not isinstance(w.get("count"), bool) and w["count"] > 0:
        return w["count"]
    return max(1, len(w.get("atoms") or []) or len(w.get("objects") or []) or 1)


def collect(warnings: Iterable[dict | str], limit: int = 200) -> list[dict]:
    merged: dict[str, dict] = {}
    texts: dict[str, list[str]] = {}
    for w in warnings:
        if isinstance(w, str):
            w = {"code": "note", "text": w}
        if not isinstance(w, dict):
            continue
        code = str(w.get("code") or "note")
        if code in INTERNAL:
            continue
        n = _count(w)
        cur = merged.get(code)
        if cur is None:
            cur = merged[code] = {"code": code, "count": 0, "text": "", "severity": w.get("severity") or SEVERITY.get(code, "warn")}
            texts[code] = []
        cur["count"] += n
        text = str(w.get("text") or "")
        if text and text not in texts[code]:
            texts[code].append(text)
        for key in ("atoms", "bonds", "objects"):
            if w.get(key):
                cur[key] = sorted({*cur.get(key, []), *w[key]})
    out = []
    for code, cur in merged.items():
        found = texts[code]
        if len(found) == 1:
            cur["text"] = found[0]
        elif code in TEXTS:
            cur["text"] = TEXTS[code].format(n=cur["count"])
        elif found:
            cur["text"] = found[0] + (f" (and {len(found) - 1} more)" if len(found) > 1 else "")
        else:
            cur["text"] = code
        out.append(cur)
    order = {ERROR: 0, WARN: 1, INFO: 2}
    out.sort(key=lambda r: (order.get(r["severity"], 1), r["code"]))
    return out[:limit]


def lines(report: Iterable[dict]) -> list[str]:
    return [r["text"] for r in report if r.get("text")]
