import math

from app.services.chem import abbrev, convert, derive, perceive, warning
from app.services.model import new_id
from app.services.ops import atom_path, bond_path

Point = tuple[float, float]
H_LENGTH = 0.8


def _angle(p: dict, q: dict) -> float:
    return math.atan2(q["y"] - p["y"], q["x"] - p["x"]) % (2 * math.pi)


def directions(taken: list[float], n: int) -> list[float]:
    if n <= 0:
        return []
    if not taken:
        return [2 * math.pi * i / n for i in range(n)]
    ordered = sorted(taken)
    gaps = [(ordered[i], ((ordered[(i + 1) % len(ordered)] - ordered[i]) % (2 * math.pi)) or 2 * math.pi) for i in range(len(ordered))]
    share = [0] * len(gaps)
    for _ in range(n):
        best = max(range(len(gaps)), key=lambda i: gaps[i][1] / (share[i] + 2))
        share[best] += 1
    out = []
    for (start, width), k in zip(gaps, share):
        out.extend((start + width * (i + 1) / (k + 1)) % (2 * math.pi) for i in range(k))
    return out


def _cip(frag: dict, expansions: dict | None) -> dict[str, str]:
    return {k: v for k, v in derive.compute_fragment(frag, expansions).get("cip", {}).items() if k in frag["atoms"]}


def _used(frag: dict, extra: set[str] | None) -> set[str]:
    return set(extra or ()) | set(frag.get("atoms") or {}) | set(frag.get("bonds") or {})


def _fresh(prefix: str, used: set[str]) -> str:
    while True:
        i = new_id(prefix)
        if i not in used:
            used.add(i)
            return i


def add_hydrogens(frag: dict, expansions: dict | None = None, atoms: list[str] | None = None, used: set[str] | None = None) -> dict:
    fid = frag["id"]
    frag_atoms, frag_bonds = frag.get("atoms") or {}, frag.get("bonds") or {}
    conv = perceive.prepare(frag, expansions)
    length = convert.median_bond_length(frag) * H_LENGTH
    scope = set(frag_atoms) if atoms is None else {a for a in atoms if a in frag_atoms}
    taken = _used(frag, used)
    trial = {**frag, "atoms": dict(frag_atoms), "bonds": dict(frag_bonds)}
    new_atoms: dict[str, dict] = {}
    new_bonds: dict[str, dict] = {}
    cleared: dict[str, list[str]] = {}
    added: dict[str, list[str]] = {}
    for aid in sorted(scope):
        a = frag_atoms[aid]
        i = conv.index.get(aid)
        if i is None or not conv.drawn[i] or a.get("element") in ("H", "*", "R#") or aid in conv.expanded:
            continue
        n = conv.mol.GetAtomWithIdx(i).GetTotalNumHs()
        if n <= 0:
            continue
        angles = [_angle(a, frag_atoms[b["b"] if b["a"] == aid else b["a"]]) for b in frag_bonds.values() if aid in (b["a"], b["b"])]
        added[aid] = []
        for t in directions(angles, n):
            hid, bid = _fresh("a", taken), _fresh("b", taken)
            new_atoms[hid] = {"id": hid, "element": "H", "x": round(a["x"] + length * math.cos(t), 3), "y": round(a["y"] + length * math.sin(t), 3)}
            new_bonds[bid] = {"id": bid, "a": aid, "b": hid, "order": 1}
            added[aid].append(hid)
        fields = [f for f in ("hydrogens",) if f in a]
        if a.get("label") and abbrev.element_like(a["label"], a.get("element", "C")):
            fields.append("label")
        if fields:
            cleared[aid] = fields
    if not added:
        raise ValueError("no chosen atom has implicit hydrogens to draw")
    trial["atoms"].update({k: {kk: vv for kk, vv in v.items() if kk not in cleared.get(k, ())} for k, v in frag_atoms.items() if k in cleared})
    trial["atoms"].update(new_atoms)
    trial["bonds"].update(new_bonds)
    notes: list[dict] = []
    before = _cip(frag, expansions)
    for centre, label in before.items():
        if centre not in added or _cip(trial, expansions).get(centre) == label:
            continue
        bid = next(k for k, b in new_bonds.items() if b["a"] == centre)
        for mark in ("hash", "wedge"):
            new_bonds[bid] = {**new_bonds[bid], "stereo": mark}
            trial["bonds"][bid] = new_bonds[bid]
            if _cip(trial, expansions).get(centre) == label:
                break
        else:
            new_bonds[bid] = {k: v for k, v in new_bonds[bid].items() if k != "stereo"}
            trial["bonds"][bid] = new_bonds[bid]
            notes.append(warning("stereo_changed", "Drawing the hydrogens changed how this centre reads; check its wedges.", [centre]))
    ops = [{"op": "set", "path": atom_path(fid, k), "value": v} for k, v in new_atoms.items()]
    ops += [{"op": "set", "path": bond_path(fid, k), "value": v} for k, v in new_bonds.items()]
    ops += [{"op": "set", "path": atom_path(fid, aid, f)} for aid, fs in sorted(cleared.items()) for f in fs]
    return {"tx": {"label": "Add explicit hydrogens", "ops": ops}, "added": added, "warnings": notes}


def _removable(h: dict, link: dict) -> bool:
    if any(h.get(f) for f in ("isotope", "charge", "map", "query", "label")) or (h.get("radical") or "none") != "none":
        return False
    if link.get("order", 1) != 1 or (link.get("stereo") or "none") != "none":
        return False
    return True


def remove_hydrogens(frag: dict, expansions: dict | None = None, atoms: list[str] | None = None) -> dict:
    fid = frag["id"]
    frag_atoms, frag_bonds = frag.get("atoms") or {}, frag.get("bonds") or {}
    scope = set(frag_atoms) if atoms is None else {a for a in atoms if a in frag_atoms}
    gone: dict[str, tuple[str, str]] = {}
    kept: list[str] = []
    for hid, h in sorted(frag_atoms.items()):
        if h.get("element") != "H":
            continue
        links = [b for b in frag_bonds.values() if hid in (b["a"], b["b"])]
        heavy = [frag_atoms[b["b"] if b["a"] == hid else b["a"]] for b in links]
        if hid not in scope and not any(x["id"] in scope for x in heavy):
            continue
        if len(links) != 1 or heavy[0].get("element") == "H" or not _removable(h, links[0]):
            kept.append(hid)
            continue
        gone[hid] = (links[0]["id"], heavy[0]["id"])
    before = _cip(frag, expansions)
    for _ in range(3):
        trial = {**frag, "atoms": {k: v for k, v in frag_atoms.items() if k not in gone},
                 "bonds": {k: b for k, b in frag_bonds.items() if k not in {g[0] for g in gone.values()}}}
        after = _cip(trial, expansions)
        changed = {c for c, v in before.items() if c in trial["atoms"] and after.get(c) != v}
        back = [hid for hid, (_, heavy) in gone.items() if heavy in changed]
        if not back:
            break
        for hid in back:
            gone.pop(hid)
            kept.append(hid)
    if not gone:
        raise ValueError("no explicit hydrogen here can be removed without losing information")
    ops = [{"op": "set", "path": bond_path(fid, bid)} for bid, _ in gone.values()]
    ops += [{"op": "set", "path": atom_path(fid, hid)} for hid in sorted(gone)]
    pinned: dict[str, int] = {}
    for _, heavy in gone.values():
        if isinstance(frag_atoms[heavy].get("hydrogens"), int):
            pinned[heavy] = pinned.get(heavy, frag_atoms[heavy]["hydrogens"]) + 1
    ops += [{"op": "set", "path": atom_path(fid, aid, "hydrogens"), "value": min(12, n)} for aid, n in sorted(pinned.items())]
    notes = [warning("hydrogens_kept", "These hydrogens carry an isotope, charge, map number, stereo or bridge two atoms, or hold a stereocentre's configuration, so they stay.", kept)] if kept else []
    return {"tx": {"label": "Remove explicit hydrogens", "ops": ops}, "removed": sorted(gone), "kept": sorted(kept), "warnings": notes}
