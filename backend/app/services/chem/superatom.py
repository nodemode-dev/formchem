import math

from rdkit import Chem

from app.services.chem import abbrev, convert, ids, perceive, warning
from app.services.model import new_id
from app.services.ops import atom_path, bond_path, object_path

Point = tuple[float, float]
MIRRORED = {"wedge": "hash", "hollow": "hash", "hash": "wedge"}


def _fresh(prefix: str, used: set[str]) -> str:
    while True:
        i = new_id(prefix)
        if i not in used:
            used.add(i)
            return i


def _bond_key(b: dict) -> tuple:
    return (b.get("z") or 0, b["id"])


def _rotate(dx: float, dy: float, c: float, s: float) -> Point:
    return dx * c - dy * s, dx * s + dy * c


def _components(atoms: set[str], bonds: dict) -> int:
    adj: dict[str, set[str]] = {a: set() for a in atoms}
    for b in bonds.values():
        if b["a"] in atoms and b["b"] in atoms:
            adj[b["a"]].add(b["b"])
            adj[b["b"]].add(b["a"])
    seen: set[str] = set()
    count = 0
    for start in atoms:
        if start in seen:
            continue
        count += 1
        stack = [start]
        seen.add(start)
        while stack:
            for n in adj[stack.pop()] - seen:
                seen.add(n)
                stack.append(n)
    return count


def substituent_smiles(frag: dict, sel: set[str], crossing: list[dict], expansions: dict | None = None) -> str:
    atoms = frag["atoms"]
    sub_atoms = {a: atoms[a] for a in sel}
    sub_bonds = {k: b for k, b in frag["bonds"].items() if b["a"] in sel and b["b"] in sel}
    for i, b in enumerate(crossing):
        inner, outer = (b["a"], b["b"]) if b["a"] in sel else (b["b"], b["a"])
        sid = f"__star{i}"
        sub_atoms[sid] = {"id": sid, "element": "*", "x": atoms[outer]["x"], "y": atoms[outer]["y"]}
        sub_bonds[f"__bond{i}"] = {"id": f"__bond{i}", "a": inner, "b": sid, "order": b.get("order", 1)}
    conv = perceive.prepare({"atoms": sub_atoms, "bonds": sub_bonds}, expansions)
    mol = ids.identifier_mol(conv.mol)
    Chem.RemoveStereochemistry(mol)
    return ids.smiles(mol)


def contract(frag: dict, atoms: list[str], label: str | None = None, expansions: dict | None = None,
             has_map: bool = True, used: set[str] | None = None) -> dict:
    fid = frag["id"]
    frag_atoms, frag_bonds = frag.get("atoms") or {}, frag.get("bonds") or {}
    sel = {a for a in atoms if a in frag_atoms}
    if not sel:
        raise ValueError("select the atoms of the substituent to contract")
    if len(sel) == len(frag_atoms):
        raise ValueError("the selection is the whole fragment; leave at least the atom it is attached to")
    if _components(sel, frag_bonds) > 1:
        raise ValueError("the selection must be one connected piece")
    crossing = sorted((b for b in frag_bonds.values() if (b["a"] in sel) != (b["b"] in sel)), key=_bond_key)
    if not crossing:
        raise ValueError("the selection is not bonded to the rest of the fragment")
    notes: list[dict] = []
    drawn = substituent_smiles(frag, sel, crossing[:1], expansions) if len(crossing) == 1 else ""
    found = abbrev.match(drawn) if drawn else None
    if label is None:
        if found is None:
            raise ValueError("no abbreviation in the library matches this selection; give a label")
        label = found
    elif drawn and abbrev.entry(label) and found != label:
        notes.append(warning("label_mismatch", f"{label} in the library is a different group; the drawn atoms are kept as its expansion."))
    used = set(used or ()) | set(frag_atoms) | set(frag_bonds)
    eid = _fresh("e", used | set(expansions or {}))
    nid = _fresh("a", used)
    attach = []
    for b in crossing:
        inner = b["a"] if b["a"] in sel else b["b"]
        if inner not in attach:
            attach.append(inner)
    first = crossing[0]
    origin, outer = (first["a"], first["b"]) if first["a"] in sel else (first["b"], first["a"])
    ox, oy = frag_atoms[origin]["x"], frag_atoms[origin]["y"]
    t = math.atan2(frag_atoms[outer]["y"] - oy, frag_atoms[outer]["x"] - ox)
    c, s = math.cos(-t), math.sin(-t)
    rec_atoms = {}
    for aid in sorted(sel):
        a = dict(frag_atoms[aid])
        a["x"], a["y"] = (round(v, 4) for v in _rotate(a["x"] - ox, a["y"] - oy, c, s))
        rec_atoms[aid] = a
    rec = {"id": eid, "label": label, "reversed": abbrev.reversed_label(label) if abbrev.entry(label) else label, "atoms": rec_atoms,
           "bonds": {k: dict(b) for k, b in frag_bonds.items() if b["a"] in sel and b["b"] in sel}, "attach": attach,
           "source": "user" if label in abbrev.user_entries() or not abbrev.entry(label) else "builtin"}
    ops: list[dict] = [{"op": "set", "path": ["expansions", eid], "value": rec} if has_map else {"op": "set", "path": ["expansions"], "value": {eid: rec}}]
    ops.append({"op": "set", "path": atom_path(fid, nid), "value": {"id": nid, "element": "*", "x": ox, "y": oy, "label": label, "expansion": eid}})
    for b in crossing:
        end = "a" if b["a"] in sel else "b"
        ops.append({"op": "set", "path": bond_path(fid, b["id"], end), "value": nid})
        if end == "a" and (b.get("stereo") or "none") in ("wedge", "hash", "hollow", "wavy"):
            ops.append({"op": "set", "path": bond_path(fid, b["id"], "stereo")})
            notes.append(warning("stereo_dropped", "A wedge that started inside the contracted atoms was removed.", bonds=[b["id"]]))
    ops.extend({"op": "set", "path": bond_path(fid, k)} for k, b in sorted(frag_bonds.items()) if b["a"] in sel and b["b"] in sel)
    ops.extend({"op": "set", "path": atom_path(fid, a)} for a in sorted(sel))
    groups = frag.get("stereo_groups")
    if groups and any(a in sel for g in groups if isinstance(g, dict) for a in g.get("atoms") or []):
        kept = [{**g, "atoms": [a for a in g.get("atoms") or [] if a not in sel]} for g in groups if isinstance(g, dict)]
        kept = [g for g in kept if g["atoms"]]
        ops.append({"op": "set", "path": object_path(fid, "stereo_groups"), **({"value": kept} if kept else {})})
    return {"tx": {"label": f"Contract to {label}", "ops": ops}, "atom": nid, "expansion": eid, "label": label, "warnings": notes}


def template_record(label: str, smiles: str, bond_length: float) -> dict | None:
    mol = Chem.MolFromSmiles(smiles)
    if mol is None:
        return None
    frag = convert.from_mol(mol, bond_length)
    star = next((a for a in frag["atoms"].values() if a["element"] == "*"), None)
    link = next((b for b in frag["bonds"].values() if star and star["id"] in (b["a"], b["b"])), None)
    if star is None or link is None:
        return None
    origin = frag["atoms"][link["b"] if link["a"] == star["id"] else link["a"]]
    t = math.atan2(star["y"] - origin["y"], star["x"] - origin["x"])
    c, s = math.cos(-t), math.sin(-t)
    atoms = {}
    for aid, a in frag["atoms"].items():
        if aid == star["id"]:
            continue
        x, y = _rotate(a["x"] - origin["x"], a["y"] - origin["y"], c, s)
        atoms[aid] = {**a, "x": x, "y": y}
    bonds = {k: b for k, b in frag["bonds"].items() if k != link["id"]}
    return {"label": label, "atoms": atoms, "bonds": bonds, "attach": [origin["id"]]}


def _clashes(pts: dict[str, Point], others: list[Point], limit: float) -> float:
    score = 0.0
    for x, y in pts.values():
        for ox, oy in others:
            d = math.hypot(x - ox, y - oy)
            if d < limit:
                score += (limit - d) / limit
    return score


def abbreviation_atoms(frag: dict, expansions: dict | None = None) -> list[str]:
    out = []
    for aid, a in sorted((frag.get("atoms") or {}).items()):
        if a.get("expansion") and a["expansion"] in (expansions or {}):
            out.append(aid)
        elif a.get("label"):
            nbrs = [frag["atoms"][b["b"] if b["a"] == aid else b["a"]].get("element", "C") for b in (frag.get("bonds") or {}).values() if aid in (b["a"], b["b"])]
            if abbrev.resolve(a["label"], a.get("element", "C"), nbrs):
                out.append(aid)
    return out


def expand(frag: dict, atoms: list[str] | None = None, expansions: dict | None = None, bond_length: float | None = None,
           used: set[str] | None = None, elsewhere: set[str] | None = None, drop: bool = False) -> dict:
    fid = frag["id"]
    frag_atoms, frag_bonds = frag.get("atoms") or {}, frag.get("bonds") or {}
    expansions = expansions or {}
    length = bond_length or convert.median_bond_length(frag)
    candidates = abbreviation_atoms(frag, expansions)
    targets = candidates if atoms is None else [a for a in atoms if a in candidates]
    if not targets:
        raise ValueError("none of the chosen atoms is an abbreviation")
    used = set(used or ()) | set(frag_atoms) | set(frag_bonds)
    placed: list[Point] = [(a["x"], a["y"]) for k, a in frag_atoms.items() if k not in targets]
    ops: list[dict] = []
    notes: list[dict] = []
    expanded: dict[str, list[str]] = {}
    for sid in targets:
        s_atom = frag_atoms[sid]
        rec = expansions.get(s_atom.get("expansion")) if s_atom.get("expansion") else None
        if rec is None:
            nbrs = [frag_atoms[b["b"] if b["a"] == sid else b["a"]].get("element", "C") for b in frag_bonds.values() if sid in (b["a"], b["b"])]
            smiles = abbrev.resolve(s_atom.get("label"), s_atom.get("element", "C"), nbrs)
            rec = template_record(s_atom["label"], smiles, length) if smiles else None
        attach = [a for a in (rec or {}).get("attach") or [] if a in (rec or {}).get("atoms", {})]
        if not attach:
            notes.append(warning("bad_expansion", "This abbreviation has no attachment atom and was left as is.", [sid]))
            continue
        links = sorted((b for b in frag_bonds.values() if sid in (b["a"], b["b"])), key=_bond_key)
        px, py = s_atom["x"], s_atom["y"]
        if links:
            other = frag_atoms[links[0]["b"] if links[0]["a"] == sid else links[0]["a"]]
            t = math.atan2(other["y"] - py, other["x"] - px)
        else:
            t = 0.0
        c, s = math.cos(t), math.sin(t)
        ax0, ay0 = rec["atoms"][attach[0]]["x"], rec["atoms"][attach[0]]["y"]
        best = None
        for mirror in (1.0, -1.0):
            pts = {}
            for aid, a in rec["atoms"].items():
                dx, dy = _rotate(a["x"] - ax0, (a["y"] - ay0) * mirror, c, s)
                pts[aid] = (round(px + dx, 3), round(py + dy, 3))
            score = _clashes({k: p for k, p in pts.items() if k != attach[0]}, placed, 0.6 * length)
            if best is None or score < best[0] - 1e-9:
                best = (score, pts, mirror < 0)
        pts, mirrored = best[1], best[2]
        idmap = {aid: (aid if aid not in used else _fresh("a", used)) for aid in rec["atoms"]}
        used.update(idmap.values())
        for aid, a in rec["atoms"].items():
            nid = idmap[aid]
            ops.append({"op": "set", "path": atom_path(fid, nid), "value": {**a, "id": nid, "x": pts[aid][0], "y": pts[aid][1]}})
        for bid, b in rec.get("bonds", {}).items():
            if b.get("a") not in idmap or b.get("b") not in idmap:
                continue
            if mirrored and b.get("stereo") in MIRRORED:
                b = {**b, "stereo": MIRRORED[b["stereo"]]}
            nb = bid if bid not in used else _fresh("b", used)
            used.add(nb)
            ops.append({"op": "set", "path": bond_path(fid, nb), "value": {**b, "id": nb, "a": idmap[b["a"]], "b": idmap[b["b"]]}})
        if len(links) > len(attach):
            notes.append(warning("abbreviation_bonds", f"{rec.get('label') or sid} has {len(attach)} attachment point(s) but {len(links)} bonds; the extra bonds join the last one.", [sid]))
        for k, b in enumerate(links):
            end = "a" if b["a"] == sid else "b"
            ops.append({"op": "set", "path": bond_path(fid, b["id"], end), "value": idmap[attach[min(k, len(attach) - 1)]]})
        ops.append({"op": "set", "path": atom_path(fid, sid)})
        placed.extend(pts.values())
        expanded[sid] = [idmap[a] for a in sorted(rec["atoms"])]
    if drop:
        gone = {frag_atoms[s].get("expansion") for s in expanded if frag_atoms[s].get("expansion")}
        still = {a.get("expansion") for k, a in frag_atoms.items() if k not in expanded} | set(elsewhere or ())
        ops.extend({"op": "set", "path": ["expansions", e]} for e in sorted(gone - still))
    label = "Expand abbreviation" if len(expanded) == 1 else "Expand abbreviations"
    return {"tx": {"label": label, "ops": ops}, "expanded": expanded, "warnings": notes}
