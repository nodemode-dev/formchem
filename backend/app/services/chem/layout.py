import math
import statistics

from rdkit import Chem
from rdkit.Chem import rdCoordGen, rdDepictor
from rdkit.Geometry import Point2D, Point3D

from app.services.chem import DEFAULT_BOND_LENGTH, convert, layout_refine, layout_score, warning

Point = tuple[float, float]


CANDIDATE_LIMIT = 300
SCORE_LIMIT = 600
SAMPLED_LIMIT = 150
SWITCH_MARGIN = 0.5


def _coordgen(mol: Chem.Mol, fixed: dict[int, Point] | None) -> None:
    params = rdCoordGen.CoordGenParams()
    if fixed:
        params.SetCoordMap({i: Point2D(x, y) for i, (x, y) in fixed.items()})
    rdCoordGen.AddCoords(mol, params)


def _native(mol: Chem.Mol, fixed: dict[int, Point] | None, templates: bool, seed: int = 0) -> None:
    coord_map = {i: Point2D(x, y) for i, (x, y) in (fixed or {}).items()}
    rdDepictor.Compute2DCoords(mol, coordMap=coord_map, clearConfs=True, forceRDKit=True, useRingTemplates=templates,
                               nFlipsPerSample=1 if seed else 0, nSample=10 if seed else 0, sampleSeed=seed, bondLength=1.0)


def _candidates(mol: Chem.Mol, fixed: dict[int, Point] | None):
    n = mol.GetNumAtoms()
    makers = [("coordgen", lambda m: _coordgen(m, fixed))]
    if n >= 3:
        makers.append(("rdkit-templates", lambda m: _native(m, fixed, True)))
        makers.append(("rdkit", lambda m: _native(m, fixed, False)))
        if not fixed and n <= SAMPLED_LIMIT:
            makers += [(f"rdkit-sampled-{seed}", lambda m, seed=seed: _native(m, None, False, seed)) for seed in (1, 2)]
    for name, make in makers:
        m = Chem.Mol(mol)
        try:
            make(m)
        except Exception:
            continue
        if not m.GetNumConformers() or not all(math.isfinite(c) for p in m.GetConformer().GetPositions() for c in p):
            continue
        yield name, m
        if fixed or n < 3:
            continue
        straight = Chem.Mol(m)
        try:
            rdDepictor.StraightenDepiction(straight)
        except Exception:
            continue
        yield name + "-straight", straight


def _distance(m: Chem.Mol, reference: list[Point]) -> float:
    pts = [(float(x), float(y)) for x, y in layout_score.conformer_points(m)]
    return min(_fit(pts, reference, False)[0], _fit(pts, reference, True)[0])


def depict(mol: Chem.Mol, fixed: dict[int, Point] | None = None,
           reference: list[Point] | None = None) -> layout_score.Score | None:
    try:
        mol.UpdatePropertyCache(strict=False)
        Chem.FastFindRings(mol)
    except Exception:
        pass
    if mol.GetNumAtoms() > CANDIDATE_LIMIT:
        try:
            _coordgen(mol, fixed)
        except Exception:
            coord_map = {i: Point2D(x, y) for i, (x, y) in (fixed or {}).items()}
            rdDepictor.Compute2DCoords(mol, coordMap=coord_map, clearConfs=True)
        return None
    shape = None
    found: list[tuple[layout_score.Score, Chem.Mol, str]] = []
    for name, m in _candidates(mol, fixed):
        if shape is None:
            shape = layout_score.shape(m)
        found.append((layout_score.evaluate(shape, layout_score.conformer_points(m)), m, name))
    if not found:
        coord_map = {i: Point2D(x, y) for i, (x, y) in (fixed or {}).items()}
        rdDepictor.Compute2DCoords(mol, coordMap=coord_map, clearConfs=True)
        return None
    keep = bool(reference) and len(reference) == mol.GetNumAtoms() > 2
    if keep:
        least = min(f[0].hard for f in found)
        near = sorted((f for f in found if f[0].hard <= least), key=lambda f: _distance(f[1], reference))
    else:
        floor = min(f[0].total for f in found) + SWITCH_MARGIN
        near = [f for f in found if f[0].total <= floor] or found[:1]
    score, chosen, name = near[0]
    conf = Chem.Conformer(chosen.GetConformer())
    if mol.GetNumAtoms() <= CANDIDATE_LIMIT and shape is not None and (score.hard > 0 or not keep):
        pts, score, tries = layout_refine.refine(mol, shape, layout_score.conformer_points(chosen), score, set(fixed or {}))
        if tries:
            for i, (x, y) in enumerate(pts):
                conf.SetAtomPosition(i, Point3D(float(x), float(y), 0.0))
    mol.RemoveAllConformers()
    mol.AddConformer(conf, assignId=True)
    score.parts["method"] = name
    return score


def _fit(src: list[Point], dst: list[Point], reflect: bool) -> tuple[float, callable]:
    n = len(src)
    sx, sy = sum(p[0] for p in src) / n, sum(p[1] for p in src) / n
    dx, dy = sum(p[0] for p in dst) / n, sum(p[1] for p in dst) / n
    f = -1.0 if reflect else 1.0
    a = [((p[0] - sx) * f, p[1] - sy) for p in src]
    b = [(q[0] - dx, q[1] - dy) for q in dst]
    num = sum(p[0] * q[1] - p[1] * q[0] for p, q in zip(a, b))
    den = sum(p[0] * q[0] + p[1] * q[1] for p, q in zip(a, b))
    t = math.atan2(num, den) if n > 1 else 0.0
    c, s = math.cos(t), math.sin(t)

    def move(p: Point) -> Point:
        x, y = (p[0] - sx) * f, p[1] - sy
        return (x * c - y * s + dx, x * s + y * c + dy)

    err = sum((move(p)[0] - q[0]) ** 2 + (move(p)[1] - q[1]) ** 2 for p, q in zip(src, dst))
    return err, move


def align(src: list[Point], dst: list[Point], allow_reflection: bool = False):
    best = _fit(src, dst, False)
    if allow_reflection and len(src) > 2:
        other = _fit(src, dst, True)
        if other[0] < best[0] - 1e-9:
            best = other
    return best[1]


def _scaled(mol: Chem.Mol, idxs: list[int], bond_length: float) -> dict[int, Point]:
    conf = mol.GetConformer()
    pts = {i: (conf.GetAtomPosition(i).x, -conf.GetAtomPosition(i).y) for i in idxs}
    lengths = []
    for b in mol.GetBonds():
        i, j = b.GetBeginAtomIdx(), b.GetEndAtomIdx()
        p, q = conf.GetAtomPosition(i), conf.GetAtomPosition(j)
        d = ((p.x - q.x) ** 2 + (p.y - q.y) ** 2) ** 0.5
        if d > 1e-6:
            lengths.append(d)
    k = bond_length / (statistics.median(lengths) if lengths else 1.0)
    return {i: (x * k, y * k) for i, (x, y) in pts.items()}


def _prepared(frag: dict) -> convert.Conversion:
    conv = convert.to_mol(frag, expand=False)
    try:
        Chem.SanitizeMol(conv.mol, Chem.SANITIZE_ALL ^ Chem.SANITIZE_PROPERTIES, catchErrors=True)
        conv.mol.UpdatePropertyCache(strict=False)
        convert.assign_stereo(conv)
    except Exception:
        pass
    return conv


def compute_coords(frag: dict, ids: list[str] | None = None, bond_length: float = DEFAULT_BOND_LENGTH,
                   fixed: list[str] | None = None) -> dict[str, Point]:
    atoms = frag.get("atoms") or {}
    if not atoms:
        return {}
    move_ids = [i for i in (ids if ids is not None else atoms) if i in atoms]
    if not move_ids:
        return {}
    keep = set(fixed or [])
    if ids is not None:
        keep |= set(atoms) - set(move_ids)
    conv = _prepared(frag)
    mol = conv.mol
    old = {aid: (atoms[aid]["x"], atoms[aid]["y"]) for aid in atoms}
    fixed_idx = {conv.index[a]: (old[a][0] / bond_length, -old[a][1] / bond_length) for a in keep if a in conv.index}
    depict(mol, fixed_idx or None)
    new = _scaled(mol, list(range(mol.GetNumAtoms())), bond_length)
    order = sorted(atoms)
    anchors = [a for a in order if a in keep] or order
    move = align([new[conv.index[a]] for a in anchors], [old[a] for a in anchors])
    out: dict[str, Point] = {}
    for aid in move_ids:
        x, y = old[aid] if aid in keep else move(new[conv.index[aid]])
        out[aid] = (round(x, 3), round(y, 3))
    return out


def _components(frag: dict, ids: list[str]) -> list[list[str]]:
    chosen = set(ids)
    adj: dict[str, list[str]] = {a: [] for a in chosen}
    for b in (frag.get("bonds") or {}).values():
        if b["a"] in chosen and b["b"] in chosen:
            adj[b["a"]].append(b["b"])
            adj[b["b"]].append(b["a"])
    seen: set[str] = set()
    out = []
    for start in sorted(chosen):
        if start in seen:
            continue
        comp, stack = [], [start]
        seen.add(start)
        while stack:
            cur = stack.pop()
            comp.append(cur)
            for n in adj[cur]:
                if n not in seen:
                    seen.add(n)
                    stack.append(n)
        out.append(sorted(comp))
    return out


def _subfragment(frag: dict, ids: list[str]) -> dict:
    chosen = set(ids)
    return {
        "atoms": {a: frag["atoms"][a] for a in ids},
        "bonds": {k: b for k, b in (frag.get("bonds") or {}).items() if b["a"] in chosen and b["b"] in chosen},
    }


def clean(frag: dict, ids: list[str] | None = None, bond_length: float | None = None) -> dict[str, Point]:
    atoms = frag.get("atoms") or {}
    chosen = [i for i in (ids if ids is not None else list(atoms)) if i in atoms]
    length = bond_length or convert.median_bond_length(frag)
    out: dict[str, Point] = {}
    for comp in _components(frag, chosen):
        if len(comp) == 1:
            out[comp[0]] = (atoms[comp[0]]["x"], atoms[comp[0]]["y"])
            continue
        sub = _subfragment(frag, comp)
        conv = _prepared(sub)
        drawn = [(0.0, 0.0)] * conv.mol.GetNumAtoms()
        for a in comp:
            drawn[conv.index[a]] = (atoms[a]["x"] / length, -atoms[a]["y"] / length)
        depict(conv.mol, reference=drawn)
        new = _scaled(conv.mol, list(range(conv.mol.GetNumAtoms())), length)
        src = [new[conv.index[a]] for a in comp]
        dst = [(atoms[a]["x"], atoms[a]["y"]) for a in comp]
        move = align(src, dst, allow_reflection=True)
        for a, p in zip(comp, src):
            x, y = move(p)
            out[a] = (round(x, 3), round(y, 3))
    return out


def score_fragment(frag: dict, coords: dict[str, Point] | None = None) -> dict | None:
    atoms = frag.get("atoms") or {}
    if not atoms or len(atoms) > SCORE_LIMIT:
        return None
    try:
        conv = _prepared(frag)
        if len(conv.index) != conv.mol.GetNumAtoms():
            return None
        pts = [(0.0, 0.0)] * conv.mol.GetNumAtoms()
        for aid, a in atoms.items():
            x, y = (coords or {}).get(aid, (a["x"], a["y"]))
            pts[conv.index[aid]] = (x, -y)
        return layout_score.evaluate(layout_score.shape(conv.mol), pts).as_dict()
    except Exception:
        return None


def restereo(frag: dict, coords: dict[str, Point]) -> tuple[dict[str, str], list[dict]]:
    if not any((b.get("stereo") or "none") != "none" for b in (frag.get("bonds") or {}).values()):
        return {}, []
    moved = {"atoms": {k: dict(a, **({"x": coords[k][0], "y": coords[k][1]} if k in coords else {})) for k, a in frag["atoms"].items()},
             "bonds": frag.get("bonds") or {}}
    before, after = _prepared(frag), _prepared(moved)
    flips: dict[str, str] = {}
    swap = {"wedge": "hash", "hollow": "hash", "hash": "wedge"}
    for bi in before.wedged:
        b = before.mol.GetBondWithIdx(bi)
        centre = b.GetBeginAtomIdx()
        t0 = before.mol.GetAtomWithIdx(centre).GetChiralTag()
        t1 = after.mol.GetAtomWithIdx(centre).GetChiralTag()
        if t0 != Chem.ChiralType.CHI_UNSPECIFIED and t1 != Chem.ChiralType.CHI_UNSPECIFIED and t0 != t1:
            bid = before.bond_ids[bi]
            flips[bid] = swap[frag["bonds"][bid].get("stereo", "wedge")]
    warnings = []
    for b0 in before.mol.GetBonds():
        s0, s1 = b0.GetStereo(), after.mol.GetBondWithIdx(b0.GetIdx()).GetStereo()
        if s0 in (Chem.BondStereo.STEREOE, Chem.BondStereo.STEREOZ) and s0 != s1 and before.bond_ids[b0.GetIdx()]:
            warnings.append(warning("stereo_changed", "The new layout changes this double bond's E/Z configuration.", bonds=[before.bond_ids[b0.GetIdx()]]))
    return flips, warnings
