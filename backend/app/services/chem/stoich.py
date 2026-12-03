import math

from app.services.chem import warning
from app.services.chem.reactions import coefficient, roles_of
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


def _fixed(comp: dict, mw: float | None, purity: float) -> tuple[float | None, float | None, str | None]:
    mass, volume = _pos(comp.get("mass_mg")), _pos(comp.get("volume_ml"))
    density, conc = _pos(comp.get("density_g_ml")), _pos(comp.get("conc_m"))
    if mass is not None:
        return (mass * purity / 100 / mw if mw else None), mass, "mass"
    if volume is not None and conc is not None:
        mmol = conc * volume
        return mmol, (mmol * mw / (purity / 100) if mw else None), "solution"
    if volume is not None and density is not None:
        mass = volume * density * 1000
        return (mass * purity / 100 / mw if mw else None), mass, "volume"
    return None, None, None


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
        mmol, mass, source = _fixed(comp, mw, purity)
        if mw is None:
            notes.append(warning("no_mw", f"{_label(doc, oid, comp, formula)} has no molecular weight yet; enter one to compute its amounts."))
        rows.append({"id": oid, "role": role, "label": _label(doc, oid, comp, formula), "formula": formula or None, "mw": _r(mw),
                     "mw_source": "entered" if entered else "derived" if found_mw else None, "coefficient": coefficient(step, oid),
                     "purity_pct": purity, "density_g_ml": _pos(comp.get("density_g_ml")), "conc_m": _pos(comp.get("conc_m")),
                     "equiv_entered": _pos(comp.get("equiv")), "mmol": mmol, "mass_mg": mass, "source": source if role != "product" else None,
                     "actual_mg": mass if role == "product" else None})
    by_id = {r["id"]: r for r in rows}
    users = [r for r in rows if r["role"] != "product"]
    reactants = [r for r in rows if r["role"] == "reactant"]
    scale = _pos(st.get("scale_mmol"))
    limiting_set = st.get("limiting") if (by_id.get(st.get("limiting")) or {}).get("role") == "reactant" else None
    if st.get("limiting") and not limiting_set:
        notes.append(warning("bad_limiting", "The chosen limiting reagent is not a reactant of this step."))
    reference = None
    if scale:
        reference = scale
    else:
        pick = [by_id[limiting_set]] if limiting_set else []
        for r in pick + users:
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
        ranked = [r for r in reactants if r["mmol"]]
        limiting = min(ranked, key=lambda r: r["mmol"] / r["coefficient"]) if ranked else None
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
            "rows": rows, "yield": summary, "warnings": notes}
