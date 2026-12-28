import functools
import json
import math
from pathlib import Path

from rdkit import Chem

from app.services import model
from app.services.chem import geometry, warning
from app.services.chem.reactions import bond_length, coefficient, find_step, fresh_id, roles_of
from app.services.chem.rxnio import fragments_in, plain_text

FIELDS = ("equiv", "mass_mg", "volume_ml", "density_g_ml", "conc_m", "purity_pct", "mw")
MISMATCH = 0.01


def _pos(v: object) -> float | None:
    if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) and v > 0:
        return float(v)
    return None


def _r(v: float | None, places: int = 4) -> float | None:
    return None if v is None else round(v, places)


def derived_mass(doc: dict, oid: str, derived: dict | None) -> tuple[float | None, str]:
    found = (derived or {}).get("fragments") or {}
    frags = fragments_in(doc, oid)
    if not frags:
        return None, ""
    total, formulas = 0.0, []
    for f in frags:
        d = found.get(f["id"])
        mw = _pos((d or {}).get("mw"))
        if mw is None:
            return None, ""
        total += mw
        if d.get("formula"):
            formulas.append(d["formula"])
    return total, ".".join(formulas)


def _label(doc: dict, oid: str, comp: dict, formula: str) -> str:
    obj = (doc.get("objects") or {}).get(oid) or {}
    if isinstance(comp.get("label"), str) and comp["label"].strip():
        return comp["label"].strip()
    if isinstance(obj.get("name"), str) and obj["name"].strip():
        return obj["name"].strip()
    return formula or plain_text(obj) or oid


DENSITY_FILE = Path(__file__).resolve().parents[2] / "data" / "densities.json"


@functools.lru_cache(maxsize=1)
def density_table() -> dict:
    data = json.loads(DENSITY_FILE.read_text(encoding="utf-8"))
    by_key: dict[str, dict] = {}
    for e in data.get("entries") or []:
        mol = Chem.MolFromSmiles(e["smiles"])
        key = Chem.MolToInchiKey(mol) if mol is not None else ""
        if key:
            by_key[key] = {"name": e["name"], "density": float(e["density"])}
    return {"version": data.get("version"), "source": data.get("source"), "units": data.get("units"), "by_key": by_key}


def density_lookup(doc: dict, oid: str, derived: dict | None) -> dict | None:
    frags = fragments_in(doc, oid)
    if len(frags) != 1:
        return None
    key = (((derived or {}).get("fragments") or {}).get(frags[0]["id"]) or {}).get("inchikey")
    return density_table()["by_key"].get(key) if isinstance(key, str) and key else None


def _fixed(comp: dict, mw: float | None, purity: float, table_density: float | None = None) -> tuple[float | None, float | None, str | None]:
    mass, volume = _pos(comp.get("mass_mg")), _pos(comp.get("volume_ml"))
    density, conc = _pos(comp.get("density_g_ml")) or table_density, _pos(comp.get("conc_m"))
    if mass is not None:
        return (mass * purity / 100 / mw if mw else None), mass, "mass"
    if volume is not None and conc is not None:
        mmol = conc * volume
        return mmol, (mmol * mw / (purity / 100) if mw else None), "solution"
    if volume is not None and density is not None:
        mass = volume * density * 1000
        return (mass * purity / 100 / mw if mw else None), mass, "volume"
    return None, None, None


def _least(rows: list[dict]) -> dict | None:
    found = None
    for r in rows:
        if r["mmol"] and (found is None or r["mmol"] / r["coefficient"] < found["mmol"] / found["coefficient"] * (1 - 1e-9)):
            found = r
    return found


def compute(doc: dict, reaction: dict, step: dict, derived: dict | None) -> dict:
    st = step.get("stoich") if isinstance(step.get("stoich"), dict) else {}
    comps = st.get("components") if isinstance(st.get("components"), dict) else {}
    notes: list[dict] = []
    rows: list[dict] = []
    for oid, role in roles_of(step):
        comp = comps.get(oid) if isinstance(comps.get(oid), dict) else {}
        found_mw, formula = derived_mass(doc, oid, derived)
        entered = _pos(comp.get("mw"))
        mw = entered or found_mw
        purity = _pos(comp.get("purity_pct")) or 100.0
        table = density_lookup(doc, oid, derived) if role != "product" and not _pos(comp.get("density_g_ml")) and not _pos(comp.get("conc_m")) else None
        mmol, mass, source = _fixed(comp, mw, purity, table["density"] if table else None)
        if mw is None:
            notes.append(warning("no_mw", f"{_label(doc, oid, comp, formula)} has no molecular weight yet; enter one to compute its amounts."))
        rows.append({"id": oid, "role": role, "label": _label(doc, oid, comp, formula), "formula": formula or None, "mw": _r(mw),
                     "mw_source": "entered" if entered else "derived" if found_mw else None, "coefficient": coefficient(step, oid),
                     "purity_pct": purity, "density_g_ml": _pos(comp.get("density_g_ml")) or (table["density"] if table else None),
                     "density_source": "entered" if _pos(comp.get("density_g_ml")) else f"table {density_table()['version']}: {table['name']}" if table else None,
                     "conc_m": _pos(comp.get("conc_m")),
                     "equiv_entered": _pos(comp.get("equiv")), "mmol": mmol, "mass_mg": mass, "source": source if role != "product" else None,
                     "actual_mg": mass if role == "product" else None})
    by_id = {r["id"]: r for r in rows}
    users = [r for r in rows if r["role"] != "product"]
    reactants = [r for r in rows if r["role"] == "reactant"]
    scale = _pos(st.get("scale_mmol"))
    limiting_set = st.get("limiting") if (by_id.get(st.get("limiting")) or {}).get("role") in ("reactant", "agent") else None
    if st.get("limiting") and not limiting_set:
        notes.append(warning("bad_limiting", "The chosen limiting reagent is not a reactant of this step."))
    basis = by_id[limiting_set] if limiting_set else None
    if basis is None and scale:
        basis = next((r for r in reactants if not r["mmol"]), None)
    basis = basis or _least([r for r in reactants if not r["equiv_entered"]]) or _least(reactants) or next(iter(reactants), None)
    reference = scale
    if scale and basis is not None:
        basis["mmol"], basis["source"] = scale * (basis["equiv_entered"] or 1.0), "scale"
    if not scale:
        for r in ([basis] if basis else []) + users:
            if r["source"] and r["mmol"]:
                reference = r["mmol"] / (r["equiv_entered"] or 1.0)
                break
    for r in users:
        if r["source"] is None and r["equiv_entered"] and reference:
            r["mmol"], r["source"] = r["equiv_entered"] * reference, "equiv"
        if r["mmol"] and r["mass_mg"] is None and r["mw"]:
            r["mass_mg"] = r["mmol"] * r["mw"] / (r["purity_pct"] / 100)
        r["equiv"] = r["mmol"] / reference if r["mmol"] and reference else r["equiv_entered"]
        if r["source"] in ("mass", "volume", "solution") and r["equiv_entered"] and r["equiv"] and abs(r["equiv"] - r["equiv_entered"]) > MISMATCH * r["equiv_entered"]:
            notes.append(warning("equiv_mismatch", f"{r['label']}: the amount entered gives {r['equiv']:.3g} equivalents, not the {r['equiv_entered']:g} entered."))
        if r["mmol"] is None:
            notes.append(warning("no_amount", f"{r['label']} has no amount yet."))
    for r in rows:
        r["volume_ml"] = None
        if r["role"] != "product" and r["mass_mg"]:
            if r["conc_m"] and r["mmol"]:
                r["volume_ml"] = r["mmol"] / r["conc_m"]
            elif r["density_g_ml"]:
                r["volume_ml"] = r["mass_mg"] / r["density_g_ml"] / 1000
    limiting = by_id.get(limiting_set) if limiting_set else None
    if limiting is None:
        limiting = _least(reactants)
    for r in rows:
        r["limiting"] = limiting is not None and r is limiting
    target = st.get("product") if (by_id.get(st.get("product")) or {}).get("role") == "product" else next((r["id"] for r in rows if r["role"] == "product"), None)
    summary = None
    for r in rows:
        if r["role"] != "product":
            continue
        r["mmol"] = r["mass_mg"] = None
        if limiting is not None and limiting["mmol"]:
            r["mmol"] = limiting["mmol"] / limiting["coefficient"] * r["coefficient"]
            r["mass_mg"] = r["mmol"] * r["mw"] if r["mw"] else None
        actual = r["actual_mg"]
        if r["id"] == target and _pos(st.get("isolated_mg")):
            actual = r["actual_mg"] = _pos(st.get("isolated_mg"))
        r["yield_pct"] = round(actual / r["mass_mg"] * 100, 1) if actual and r["mass_mg"] else None
        if r["id"] == target:
            summary = {"product": r["id"], "theoretical_mmol": _r(r["mmol"]), "theoretical_mg": _r(r["mass_mg"]), "isolated_mg": actual, "percent": r["yield_pct"]}
    for r in rows:
        for key in ("mmol", "mass_mg", "volume_ml", "equiv"):
            r[key] = _r(r.get(key))
        r.setdefault("yield_pct", None)
    return {"reaction": reaction.get("id"), "step": step.get("id"), "scale_mmol": scale, "reference_mmol": _r(reference),
            "limiting": limiting["id"] if limiting else None, "limiting_source": "entered" if limiting_set else "computed" if limiting else None,
            "rows": rows, "yield": summary, "warnings": notes,
            "densities": {"version": density_table()["version"], "source": density_table()["source"], "units": density_table()["units"]}}


HEADERS = ("Compound", "Formula", "Role", "MW", "Equiv", "Amount", "Mass", "Volume", "Isolated", "Yield")
ROLE_NAMES = {"reactant": "reactant", "agent": "reagent", "product": "product"}
PADDING = 3.0
GRID_GAP_BONDS = 1.5


def sig3(v: float) -> str:
    if v == 0:
        return "0"
    exponent = int(math.floor(math.log10(abs(v))))
    if abs(round(v, 2 - exponent)) >= 10 ** (exponent + 1):
        exponent += 1
    places = max(0, 2 - exponent)
    return f"{round(v, places):.{places}f}"


def _scaled(v: float | None, steps: tuple[tuple[float, str], ...], least: float) -> str:
    if v is None:
        return ""
    for factor, unit in reversed(steps):
        if abs(v) * factor >= least or unit == steps[0][1]:
            return f"{sig3(v * factor)} {unit}"
    return ""


def amount_text(mmol: float | None) -> str:
    return _scaled(mmol, ((1000.0, "µmol"), (1.0, "mmol"), (0.001, "mol")), 1.0)


def mass_text(mg: float | None) -> str:
    return _scaled(mg, ((1000.0, "µg"), (1.0, "mg"), (0.001, "g"), (0.000001, "kg")), 1.0)


def volume_text(ml: float | None) -> str:
    return _scaled(ml, ((1000.0, "µL"), (1.0, "mL"), (0.001, "L")), 0.1)


def _formula_runs(text: str) -> list[dict]:
    runs: list[dict] = []
    for ch in text:
        sub = ch.isdigit() and bool(runs) and (runs[-1].get("sub") or not runs[-1]["t"][-1:].isspace())
        if runs and bool(runs[-1].get("sub")) == sub:
            runs[-1]["t"] += ch
        else:
            runs.append({"t": ch, "sub": True} if sub else {"t": ch})
    return runs or [{"t": ""}]


def _cells(row: dict) -> list[list[dict]]:
    texts = [
        row["label"],
        None,
        ROLE_NAMES.get(row["role"], row["role"]) + (", limiting" if row.get("limiting") else ""),
        f"{row['mw']:.2f}" if row["mw"] else "",
        sig3(row["equiv"]) if row.get("equiv") else "",
        amount_text(row["mmol"]),
        mass_text(row["mass_mg"]),
        volume_text(row.get("volume_ml")),
        mass_text(row.get("actual_mg")) if row["role"] == "product" else "",
        f"{row['yield_pct']:.1f}%" if row.get("yield_pct") is not None else "",
    ]
    out = []
    for n, t in enumerate(texts):
        formula = n == 1 or (n == 0 and row["formula"] and row["label"] == row["formula"])
        out.append(_formula_runs(row["formula"] or "") if formula else [{"t": t or ""}])
    return out


def _width(runs: list[dict], size: float) -> float:
    return sum(len(r["t"]) * size * (0.75 if r.get("sub") else 1.0) for r in runs) * 0.55


def grid(view: dict, size: float = 10.0) -> tuple[list[float], list[list[list[dict]]]]:
    body = [[[{"t": h}] for h in HEADERS]] + [_cells(r) for r in view["rows"]]
    cols = [round(max(_width(row[c], size) for row in body) + 2 * PADDING + 2, 1) for c in range(len(HEADERS))]
    return cols, body


def table_ops(doc: dict, page: dict, view: dict, used: set[str], at: tuple[float, float] | None = None) -> tuple[list[dict], dict]:
    style = model.resolve_style(doc)
    size = float((style.get("caption_font") or {}).get("size") or 10)
    cols, body = grid(view, size)
    height = round(size * 1.2 + 2 * PADDING, 1)
    link = {"reaction": view["reaction"], "step": view["step"]}
    objects = doc.get("objects") or {}
    existing = next((objects[o] for o in page.get("order") or [] if isinstance(objects.get(o), dict)
                     and objects[o].get("kind") == "table" and objects[o].get("stoich") == link), None)
    old_rows = existing.get("rows") if existing and isinstance(existing.get("rows"), list) else []
    rows = []
    for n, cells in enumerate(body):
        rid = old_rows[n].get("id") if n < len(old_rows) and isinstance(old_rows[n], dict) and old_rows[n].get("id") else fresh_id(used, "l")
        rows.append({"id": rid, "h": height, "cells": [{"runs": runs} for runs in cells]})
    if existing is not None:
        ops = []
        for key, value in (("cols", cols), ("rows", rows)):
            if existing.get(key) != value:
                ops.append({"op": "set", "path": ["objects", existing["id"], key], "value": value})
        return ops, {**existing, "cols": cols, "rows": rows}
    if at is None:
        _, _, step = find_step(doc, view["reaction"], view["step"], page.get("id"))
        ids = [step.get("arrow")] + [o for k in ("reactants", "products", "agents", "conditions") for o in step.get(k) or []]
        box = geometry.union([geometry.object_box(doc, o, style) for o in ids if isinstance(o, str)])
        at = (box[0], box[3] + GRID_GAP_BONDS * bond_length(doc)) if box else (float(page.get("margins", 36)),) * 2
    table = {"id": fresh_id(used, "o"), "kind": "table", "x": round(at[0], 3), "y": round(at[1], 3), "cols": cols, "rows": rows,
             "padding": PADDING, "header": True, "borders": "all", "stoich": link}
    return [{"op": "set", "path": ["objects", table["id"]], "value": table},
            {"op": "ins", "path": ["pages", {"id": page["id"]}, "order"], "value": table["id"]}], table
