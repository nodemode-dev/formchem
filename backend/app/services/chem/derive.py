import copy
import hashlib
import json
import threading
from collections import OrderedDict

from app.services.chem import ENGINE, ids, mass, perceive, warning

CACHE_SIZE = 2048
REACTION_CHECKS = 64
CHECK_FIELDS = ("balanced", "elements", "charge", "mass", "warnings")
ATOM_FIELDS = ("element", "charge", "isotope", "radical", "hydrogens", "label", "expansion", "generic", "rgroup", "map", "query", "ignore_warnings", "data")
BOND_FIELDS = ("a", "b", "order", "stereo", "query", "topology")
FRAGMENT_FIELDS = ("chiral", "stereo_groups")

_cache: "OrderedDict[str, dict]" = OrderedDict()
_lock = threading.Lock()


def content_key(frag: dict, expansions: dict | None = None) -> str:
    atoms = frag.get("atoms") or {}
    bonds = frag.get("bonds") or {}
    x0 = min((a.get("x", 0.0) for a in atoms.values()), default=0.0)
    y0 = min((a.get("y", 0.0) for a in atoms.values()), default=0.0)
    used = sorted({a["expansion"] for a in atoms.values() if a.get("expansion")})
    body = [
        [[k, *(atoms[k].get(f) for f in ATOM_FIELDS), round(atoms[k].get("x", 0.0) - x0, 3), round(atoms[k].get("y", 0.0) - y0, 3)] for k in sorted(atoms)],
        [[k, *(bonds[k].get(f) for f in BOND_FIELDS)] for k in sorted(bonds)],
        [(expansions or {}).get(e) for e in used],
        [frag.get(f) for f in FRAGMENT_FIELDS],
    ]
    return hashlib.sha1(json.dumps(body, sort_keys=True, default=str).encode()).hexdigest()


def _empty() -> dict:
    return {"smiles": "", "cxsmiles": "", "inchi": "", "inchikey": "", "formula": "", "mw": 0.0, "exact_mass": 0.0,
            "elemental_analysis": {}, "implicit_h": {}, "valence_errors": [], "aromatic_rings": [], "cip": {}, "warnings": []}


def compute_fragment(frag: dict, expansions: dict | None = None) -> dict:
    if not frag.get("atoms"):
        return _empty()
    conv = perceive.prepare(frag, expansions)
    p = perceive.perceive(frag, expansions, conv)
    ident = ids.identifiers(conv)
    out = {
        "smiles": ident["smiles"],
        "cxsmiles": ident["cxsmiles"],
        "inchi": ident["inchi"],
        "inchikey": ident["inchikey"],
        "formula": ident["formula"],
        "mw": round(mass.average_mass(conv.mol), 4),
        "exact_mass": round(mass.exact_mass(conv.mol), 6),
        "elemental_analysis": mass.elemental_analysis(conv.mol),
        "implicit_h": p.implicit_h,
        "valence_errors": p.valence_errors,
        "aromatic_rings": p.aromatic_rings,
        "cip": p.cip,
        "warnings": p.warnings + ident["warnings"],
    }
    mz = mass.mz(conv.mol)
    if mz is not None:
        out["mz"] = round(mz, 6)
    return out


def derive_fragment(frag: dict, expansions: dict | None = None, rev: int = 0) -> dict:
    key = content_key(frag, expansions)
    with _lock:
        hit = _cache.get(key)
        if hit is not None:
            _cache.move_to_end(key)
    if hit is None:
        try:
            hit = compute_fragment(frag, expansions)
        except Exception as exc:
            hit = _empty()
            hit["warnings"] = [warning("engine_error", f"The chemistry engine could not read this fragment: {exc}")]
        with _lock:
            _cache[key] = hit
            while len(_cache) > CACHE_SIZE:
                _cache.popitem(last=False)
    out = copy.deepcopy(hit)
    out["rev"] = rev
    return out


def polymer_brackets(doc: dict, frags: dict[str, dict]) -> dict[str, list[dict]]:
    out: dict[str, list[dict]] = {}
    for o in (doc.get("objects") or {}).values():
        if isinstance(o, dict) and o.get("kind") == "bracket" and o.get("fragment") in frags and o.get("semantic") in ids.POLYMER_KINDS:
            out.setdefault(o["fragment"], []).append(o)
    return out


def fragments_of(doc: dict) -> dict[str, dict]:
    return {k: o for k, o in (doc.get("objects") or {}).items() if isinstance(o, dict) and o.get("kind") == "fragment"}


def reaction_checks(doc: dict) -> dict:
    from app.services.chem import balance
    out: dict = {}
    for page in doc.get("pages") or []:
        for reaction in page.get("reactions") or []:
            for step in reaction.get("steps") or []:
                if len(out) >= REACTION_CHECKS or not isinstance(step, dict) or not isinstance(step.get("id"), str):
                    continue
                try:
                    found = balance.check(doc, step)
                except Exception:
                    continue
                out[step["id"]] = {k: found[k] for k in CHECK_FIELDS if k in found}
    return out


def derive_document(doc: dict, rev: int = 0, only: list[str] | None = None) -> dict:
    expansions = doc.get("expansions") or {}
    frags = fragments_of(doc)
    chosen = frags if only is None else {k: v for k, v in frags.items() if k in set(only)}
    out = {
        "doc": doc.get("id", ""),
        "rev": rev,
        "engine": ENGINE,
        "fragments": {fid: derive_fragment(f, expansions, rev) for fid, f in chosen.items()},
    }
    for fid, brackets in polymer_brackets(doc, chosen).items():
        try:
            found = ids.bracket_formulas(perceive.prepare(chosen[fid], expansions), brackets)
        except Exception:
            continue
        if found:
            out["fragments"][fid]["polymer"] = found
    if only is None:
        out["reactions"] = reaction_checks(doc)
    return out


def clear_cache() -> None:
    with _lock:
        _cache.clear()
