from rdkit import Chem

from app.core.native import available
from app.services.chem import ENGINE, abbrev, convert, markush, perceive, query, warning
from app.services.ops import atom_path, bond_path

PT = Chem.GetPeriodicTable() if available("rdkit") else Chem.PeriodicTable
ERROR, WARN, INFO = "error", "warning", "info"
SEVERITY = {
    "valence": ERROR, "bad_bond": ERROR, "engine_error": ERROR, "bad_expansion": ERROR,
    "hypervalent": WARN, "unknown_label": WARN, "misplaced_wedge": WARN, "ambiguous_wedge": WARN, "conflicting_wedges": WARN,
    "unknown_isotope": WARN, "abbreviation_bonds": WARN, "abbreviation_valence": WARN, "overlapping_atoms": WARN, "short_bond": WARN,
    "long_bond": WARN, "aromatic_outside_ring": WARN, "cannot_kekulise": WARN, "bad_stereo_group": WARN, "stereo_group_overlap": WARN,
    "stereo_group_not_centre": WARN, "undefined_double_bond": WARN, "unusual_charge": WARN, "wedge_between_centres": WARN,
    "ring_double_bond_stereo": WARN, "stereo_ignored": WARN, "unsupported_bond": WARN, "rgroup_undefined": WARN, "rgroup_member_missing": WARN,
    "rgroup_bonds": WARN, "cip_failed": WARN,
    "undefined_stereocentre": INFO, "stereo_unknown": INFO, "axial_stereo": INFO, "unknown_ez": INFO, "charge_imbalance": INFO, "query_feature": INFO,
    "uncommon_isotope": INFO, "crossing_bonds": INFO, "label_collides": INFO, "rgroup_unused": INFO, "rgroup_attachment_guessed": INFO,
}
FIX = {"misplaced_wedge": "wedges", "ambiguous_wedge": "wedges", "conflicting_wedges": "wedges", "wedge_between_centres": "wedges",
       "undefined_stereocentre": "wedges", "abbreviation_valence": "expand", "abbreviation_bonds": "expand"}
SKIP = {"query_ignored", "inchi_warning", "inchi_unavailable", "inchi_failed"}
COMMON_LABELS = {(1, 2), (1, 3), (6, 11), (6, 13), (6, 14), (7, 15), (8, 17), (8, 18), (9, 18), (15, 32), (15, 33), (16, 35), (53, 123), (53, 125), (53, 131)}
CROSSING_LIMIT = 1500


def _issue(w: dict) -> dict:
    out = {"code": w["code"], "severity": SEVERITY.get(w["code"], WARN), "text": w.get("text", "")}
    for key in ("atoms", "bonds"):
        if w.get(key):
            out[key] = list(w[key])
    if w["code"] in FIX:
        out["fix"] = FIX[w["code"]]
    return out


def _charges(frag: dict, conv: convert.Conversion) -> list[dict]:
    odd = []
    for a in conv.mol.GetAtoms():
        if not conv.drawn[a.GetIdx()]:
            continue
        q, z = a.GetFormalCharge(), a.GetAtomicNum()
        if not q or z == 0:
            continue
        group = PT.GetNOuterElecs(z)
        metal = z not in query.NONMETALS
        if abs(q) >= 3 and not metal or z == 6 and abs(q) >= 2 or z in (2, 10, 18, 36, 54, 86) or z == 9 and q > 0 or metal and q < 0 and group <= 2:
            odd.append(conv.owner[a.GetIdx()])
    return [warning("unusual_charge", "Unusual formal charge for this element.", odd)] if odd else []


def _stereo(frag: dict, conv: convert.Conversion) -> list[dict]:
    out = []
    mol = conv.mol
    centres = {i for i in range(mol.GetNumAtoms()) if mol.GetAtomWithIdx(i).GetChiralTag() != Chem.ChiralType.CHI_UNSPECIFIED}
    both = []
    for bi in conv.wedged:
        b = mol.GetBondWithIdx(bi)
        if b.GetBeginAtomIdx() in centres and b.GetEndAtomIdx() in centres and conv.bond_id(bi):
            both.append(conv.bond_id(bi))
    if both:
        out.append(warning("wedge_between_centres", "This wedge joins two stereocentres; it is read at its narrow end only.", bonds=both))
    ring = []
    ri = mol.GetRingInfo()
    for bi in conv.either:
        if any(len(r) < 8 and bi in r for r in ri.BondRings()) and conv.bond_id(bi):
            ring.append(conv.bond_id(bi))
    if ring:
        out.append(warning("ring_double_bond_stereo", "A double bond in a ring smaller than eight atoms cannot carry E/Z; the crossed mark means nothing here.", bonds=ring))
    return out


def _isotopes(conv: convert.Conversion) -> list[dict]:
    rare = []
    for a in conv.mol.GetAtoms():
        z, iso = a.GetAtomicNum(), a.GetIsotope()
        if not iso or not z or not conv.drawn[a.GetIdx()] or (z, iso) in COMMON_LABELS:
            continue
        if PT.GetMassForIsotope(z, iso) > 0 and PT.GetAbundanceForIsotope(z, iso) <= 0:
            rare.append(conv.owner[a.GetIdx()])
    return [warning("uncommon_isotope", "A known nuclide that does not occur naturally; check the mass number.", rare)] if rare else []


def _segments_cross(p, q, r, s) -> bool:
    def orient(a, b, c):
        v = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        return 0 if abs(v) < 1e-9 else (1 if v > 0 else -1)
    return orient(p, q, r) * orient(p, q, s) < 0 and orient(r, s, p) * orient(r, s, q) < 0


def _crossings(frag: dict) -> list[dict]:
    atoms = frag.get("atoms") or {}
    bonds = [b for b in (frag.get("bonds") or {}).values() if b["a"] in atoms and b["b"] in atoms]
    if len(bonds) > CROSSING_LIMIT:
        return []
    pts = {k: (a["x"], a["y"]) for k, a in atoms.items()}
    hit: set[str] = set()
    for i, b in enumerate(bonds):
        for c in bonds[i + 1:]:
            if {b["a"], b["b"]} & {c["a"], c["b"]}:
                continue
            if _segments_cross(pts[b["a"]], pts[b["b"]], pts[c["a"]], pts[c["b"]]):
                hit.update((b["id"], c["id"]))
    return [warning("crossing_bonds", "Bonds cross each other.", bonds=hit)] if hit else []


def _queries(frag: dict) -> list[dict]:
    atoms = [k for k, a in (frag.get("atoms") or {}).items() if query.is_query_atom(a)]
    bonds = [k for k, b in (frag.get("bonds") or {}).items() if query.is_query_bond(b)]
    if not atoms and not bonds:
        return []
    return [warning("query_feature", "Query features in a drawing that is not a query: chemistry ignores them.", atoms, bonds)]


def _labels(frag: dict) -> list[dict]:
    hits = [k for k, a in (frag.get("atoms") or {}).items() if a.get("label") in abbrev.ELEMENT_COLLISIONS and a.get("element") == a.get("label")]
    return [warning("label_collides", "This label is also an element symbol; it is read as the abbreviation (acetyl, propyl, neopentyl, tosyl).", hits)] if hits else []


def hypervalent_fix(frag: dict, atom_ids: list[str]) -> dict | None:
    atoms = frag.get("atoms") or {}
    bonds = frag.get("bonds") or {}
    degree: dict[str, int] = {}
    for b in bonds.values():
        for end in (b["a"], b["b"]):
            degree[end] = degree.get(end, 0) + 1
    ops: list[dict] = []
    for aid in atom_ids:
        a = atoms.get(aid)
        if not a or a.get("element") != "N" or a.get("charge", 0) or a.get("expansion"):
            continue
        for bid in sorted(bonds):
            b = bonds[bid]
            if aid not in (b["a"], b["b"]) or b.get("order", 1) != 2 or b.get("query"):
                continue
            other = b["b"] if b["a"] == aid else b["a"]
            o = atoms.get(other) or {}
            if o.get("element") == "O" and not o.get("charge", 0) and not o.get("label") and degree.get(other) == 1:
                ops += [{"op": "set", "path": atom_path(frag["id"], aid, "charge"), "value": 1},
                        {"op": "set", "path": atom_path(frag["id"], other, "charge"), "value": -1},
                        {"op": "set", "path": bond_path(frag["id"], bid, "order"), "value": 1}]
                break
    return {"label": "Convert to charge-separated form", "ops": ops} if ops else None


def check(frag: dict, expansions: dict | None = None, members: dict[str, dict] | None = None, is_query: bool = False) -> dict:
    if not frag.get("atoms"):
        return {"issues": [], "counts": {ERROR: 0, WARN: 0, INFO: 0}, "engine": ENGINE}
    conv = perceive.prepare(frag, expansions)
    p = perceive.perceive(frag, expansions, conv)
    found: list[dict] = []
    for v in p.valence_errors:
        found.append({"code": "valence", "text": f"Valence {v['valence']} is more than allowed ({', '.join(str(x) for x in v['allowed'])}).", "atoms": [v["atom"]]})
    found.extend(w for w in p.warnings if w.get("code") not in SKIP)
    ignored = {k for k, a in frag["atoms"].items() if a.get("ignore_warnings")}
    extra = _charges(frag, conv) + _stereo(frag, conv) + _isotopes(conv) + _crossings(frag) + _labels(frag)
    if not is_query:
        extra += _queries(frag)
    if frag.get("rgroups") or any(a.get("element") == "R#" for a in frag["atoms"].values()):
        extra += markush.describe(frag, members or {})["warnings"]
    found.extend(w for w in extra if not w.get("atoms") or not set(w["atoms"]) <= ignored)
    issues = [_issue(w) for w in found]
    for issue in issues:
        if issue["code"] == "hypervalent" and frag.get("id"):
            tx = hypervalent_fix(frag, issue.get("atoms", []))
            if tx:
                issue["fix"] = tx
    rank = {ERROR: 0, WARN: 1, INFO: 2}
    issues.sort(key=lambda i: rank[i["severity"]])
    counts = {ERROR: 0, WARN: 0, INFO: 0}
    for i in issues:
        counts[i["severity"]] += 1
    return {"issues": issues, "counts": counts, "engine": ENGINE}
