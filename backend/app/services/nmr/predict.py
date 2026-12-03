import time

from app.services.chem import warning
from app.services.nmr import DESCRIPTION, METHOD, NUCLEI, REGISTRY, VERSION, coupling, environment
from app.services.nmr.base import Shift
from app.services.nmr.carbon import IncrementCarbon
from app.services.nmr.proton import IncrementProton

DEFAULT_FREQUENCY = {"1H": 400.0, "13C": 100.0}
CARBON_PER_PROTON = 0.2515
CONFIDENCE_ORDER = ("high", "medium", "low")

REGISTRY.register(IncrementCarbon(), first=False)
REGISTRY.register(IncrementProton(), first=False)


class PredictError(ValueError):
    pass


def frequency_for(nucleus: str, frequency: float | None) -> float:
    if frequency is None:
        return DEFAULT_FREQUENCY[nucleus]
    try:
        value = float(frequency)
    except (TypeError, ValueError):
        raise PredictError("frequency must be a number in MHz") from None
    if not 10.0 <= value <= 1500.0:
        raise PredictError("frequency must be between 10 and 1500 MHz")
    return value


def _sites(env: environment.Environment, nucleus: str, only: str | None) -> tuple[dict, list[dict]]:
    chain = REGISTRY.chain(nucleus, only)
    if not chain:
        raise PredictError(f"No predictor named {only} handles {nucleus}." if only else f"No predictor handles {nucleus}.")
    sites: dict[tuple[int, int], Shift] = {}
    used = []
    for p in chain:
        found = p.predict(env, nucleus) or {}
        added = 0
        for key, s in found.items():
            site = key if isinstance(key, tuple) else (key, 0)
            if site in sites or s is None:
                continue
            s.source = s.source or p.name
            sites[site] = s
            added += 1
        if added:
            used.append({"name": p.name, "method": getattr(p, "method", "") or METHOD, "version": getattr(p, "version", "") or VERSION, "sites": added})
    return sites, used


def _groups(env: environment.Environment, sites: dict) -> list[list[tuple[int, int]]]:
    by_key: dict[tuple, list] = {}
    for site, s in sorted(sites.items()):
        key = (env.ranks[site[0]], round(s.value, 2), s.exchangeable)
        by_key.setdefault(key, []).append(site)
    return sorted(by_key.values(), key=lambda g: (-sites[g[0]].value, g[0]))


def _fmt(value: float, nucleus: str) -> str:
    return f"{value:.2f}" if nucleus == "1H" else f"{value:.1f}"


def _label(sig: dict, nucleus: str) -> str:
    shift = _fmt(sig["shift"], nucleus)
    if nucleus != "1H":
        return shift
    parts = [sig["multiplicity"]]
    js = [c["j"] for c in sig["couplings"]]
    if js and sig["multiplicity"] not in ("m", "br s", "s"):
        parts.append("J = " + ", ".join(f"{j:.1f}" for j in js) + " Hz")
    parts.append(f"{sig['count']}H")
    return f"{shift} ({', '.join(parts)})"


def _worst(values) -> str:
    return max(values, key=CONFIDENCE_ORDER.index)


def _notes(env: environment.Environment, nucleus: str, signals: list[dict], sites: dict, groups, frequency: float) -> list[dict]:
    notes = list(env.warnings)
    if not signals:
        notes.append(warning("nmr_empty", f"The structure has no {nucleus} nuclei to predict."))
        return notes
    if nucleus == "1H":
        diastereotopic = []
        for g in groups:
            i = g[0][0]
            nbrs = env.heavy(i)
            if env.h_count[i] == 2 and env.sp3(i) and env.centres and len(nbrs) == 2 and env.ranks[nbrs[0]] != env.ranks[nbrs[1]]:
                diastereotopic.extend(env.owner[a] for a, _ in g)
        if diastereotopic:
            notes.append(warning("nmr_diastereotopic", "CH2 protons near a stereocentre are diastereotopic and may give two signals with a geminal coupling of about 12 to 15 Hz; this first-order prediction treats each pair as equivalent.", diastereotopic))
        exchange = [a for sig in signals if sig["exchangeable"] for a in sig["atoms"]]
        if exchange:
            notes.append(warning("nmr_exchangeable", "OH, NH and SH protons exchange: their shift depends on solvent, concentration and temperature, they appear as broad singlets and may not be seen in D2O or CD3OD.", exchange))
        close = set()
        for sig in signals:
            for c in sig["couplings"]:
                for other in signals:
                    if other is sig or not set(c["partners"]) & set(other["atoms"]):
                        continue
                    if abs(sig["shift"] - other["shift"]) * frequency < 3 * c["j"]:
                        close.update(sig["atoms"])
                        close.update(other["atoms"])
        if close:
            notes.append(warning("nmr_second_order", f"Coupled signals closer than three times their coupling at {frequency:g} MHz show roofing or second-order patterns; the simulation is first order.", sorted(close)))
        amide = []
        for i in range(env.mol.GetNumAtoms()):
            if env.element(i) == "N" and not env.aromatic(i) and len(env.heavy(i)) == 3 and any(
                    env.element(n) == "C" and any(o == 2 and env.element(m) == "O" for m, o in env.multiple(n)) for n in env.heavy(i)):
                amide.append(env.owner[i])
        if amide:
            notes.append(warning("nmr_rotamer", "Slow rotation about the amide C-N bond makes the two N-substituents different on the NMR time scale (two N-methyl signals in DMF); topological symmetry treats them alike.", amide))
    low = sorted({a for sig in signals if sig["confidence"] == "low" and not sig["exchangeable"] for a in sig["atoms"]})
    if low:
        notes.append(warning("nmr_low_confidence", "Some environments are outside the rules FormChem knows well; their shifts are rough estimates.", low))
    return notes


def predict(frag: dict, nucleus: str = "1H", frequency: float | None = None, expansions: dict | None = None,
            predictor: str | None = None) -> dict:
    if nucleus not in NUCLEI:
        raise PredictError(f"nucleus must be one of {', '.join(NUCLEI)}")
    mhz = frequency_for(nucleus, frequency)
    started = time.perf_counter()
    if not (frag.get("atoms") or {}):
        raise PredictError("The fragment has no atoms.")
    env = environment.build(frag, expansions)
    sites, used = _sites(env, nucleus, predictor)
    methods = {u["name"]: (u["method"], u["version"]) for u in used}
    groups = _groups(env, sites)
    signals = []
    for n, g in enumerate(groups):
        rep = sites[g[0]]
        heavy = sorted({i for i, _ in g})
        count = sum(coupling.proton_count(env, sites, site) for site in g) if nucleus == "1H" else len(g)
        sig = {
            "id": f"s{n + 1}",
            "shift": round(sum(sites[s].value for s in g) / len(g), 2 if nucleus == "1H" else 1),
            "count": count,
            "atoms": env.atom_ids(heavy),
            "class": rep.cls,
            "confidence": _worst(sites[s].confidence for s in g),
            "uncertainty": max(sites[s].uncertainty for s in g),
            "rule": rep.rule,
            "terms": [{"name": k, "value": v} for k, v in rep.terms],
            "source": rep.source,
            "method": methods.get(rep.source, (METHOD, VERSION))[0],
            "version": methods.get(rep.source, (METHOD, VERSION))[1],
            "exchangeable": rep.exchangeable,
            "range": list(rep.range) if rep.range else None,
        }
        if nucleus == "1H":
            sig["hydrogens"] = sorted({h for i in heavy for h in env.h_ids.get(i, [])})
            mult = coupling.multiplicity(env, sites, g[0], set(g))
            sig["multiplicity"] = mult.kind
            sig["couplings"] = [{"j": c.j, "n": c.n, "kind": c.kind, "partners": env.atom_ids(c.partners)} for c in mult.couplings]
            sig["j"] = [c.j for c in mult.couplings]
            sig["notes"] = mult.notes
        else:
            sig["multiplicity"] = "s"
            sig["couplings"] = []
            sig["j"] = []
            sig["hydrogens_attached"] = env.h_count[heavy[0]]
        sig["label"] = _label(sig, nucleus)
        signals.append(sig)
    atoms: dict[str, dict] = {}
    for sig in signals:
        for a in sig["atoms"]:
            entry = atoms.setdefault(a, {"shifts": [], "signals": [], "confidence": sig["confidence"], "uncertainty": sig["uncertainty"],
                                         "method": sig["method"], "version": sig["version"]})
            entry["shifts"].append(sig["shift"])
            entry["signals"].append(sig["id"])
            entry["confidence"] = _worst((entry["confidence"], sig["confidence"]))
            entry["uncertainty"] = max(entry["uncertainty"], sig["uncertainty"])
    for entry in atoms.values():
        entry["shift"] = round(sum(entry["shifts"]) / len(entry["shifts"]), 2)
    head = f"{nucleus} NMR ({mhz:g} MHz, predicted, {METHOD} {VERSION}): δ "
    journal = head + ", ".join(sig["label"] for sig in signals) + "." if signals else ""
    return {
        "fragment": frag.get("id"),
        "nucleus": nucleus,
        "frequency": mhz,
        "method": METHOD,
        "version": VERSION,
        "description": DESCRIPTION,
        "predictors": used,
        "signals": signals,
        "atoms": atoms,
        "journal": journal,
        "warnings": _notes(env, nucleus, signals, sites, groups, mhz),
        "timing_ms": round((time.perf_counter() - started) * 1000, 1),
    }


def predict_both(frag: dict, frequency: float | None = None, expansions: dict | None = None) -> dict:
    proton_mhz = frequency_for("1H", frequency)
    return {"1H": predict(frag, "1H", proton_mhz, expansions), "13C": predict(frag, "13C", round(proton_mhz * CARBON_PER_PROTON, 1), expansions)}
