import math

import numpy as np
from rdkit import Chem

from app.services.chem import layout_score

ROTATIONS = ((12.0, 0.1), (-12.0, 0.1), (24.0, 0.25), (-24.0, 0.25), (36.0, 0.4), (-36.0, 0.4))
REFLECT_COST = 0.05
SIZE_COST = 0.01
MIN_ANGLE = math.radians(60.0)
MIN_ANGLE_CROWDED = math.radians(45.0)
MAX_PASSES = 6
WORK = 6000


def _side(mol: Chem.Mol, start: int, cut: tuple[int, int]) -> list[int]:
    seen = {start}
    stack = [start]
    while stack:
        cur = stack.pop()
        for nb in mol.GetAtomWithIdx(cur).GetNeighbors():
            j = nb.GetIdx()
            if j in seen or {cur, j} == set(cut):
                continue
            seen.add(j)
            stack.append(j)
    return sorted(seen)


def branches(mol: Chem.Mol, frozen: set[int]) -> list[tuple[np.ndarray, int, int, bool]]:
    try:
        mol.GetRingInfo().NumRings()
    except Exception:
        Chem.FastFindRings(mol)
    ring = mol.GetRingInfo()
    out = []
    for b in mol.GetBonds():
        if ring.NumBondRings(b.GetIdx()):
            continue
        u, v = b.GetBeginAtomIdx(), b.GetEndAtomIdx()
        options = sorted([(_side(mol, v, (u, v)), u, v), (_side(mol, u, (u, v)), v, u)], key=lambda t: (len(t[0]), t[2]))
        for side, attach, root in options:
            if attach in side or frozen.intersection(side):
                continue
            out.append((np.array(side, dtype=int), attach, root, b.GetBondType() == Chem.BondType.SINGLE))
            break
    out.sort(key=lambda t: (len(t[0]), t[2]))
    return out


def _ez(mol: Chem.Mol) -> list[tuple[int, int, list[int], list[int]]]:
    out = []
    for b in mol.GetBonds():
        if b.GetBondType() != Chem.BondType.DOUBLE:
            continue
        u, v = b.GetBeginAtomIdx(), b.GetEndAtomIdx()
        nu = [a.GetIdx() for a in b.GetBeginAtom().GetNeighbors() if a.GetIdx() != v]
        nv = [a.GetIdx() for a in b.GetEndAtom().GetNeighbors() if a.GetIdx() != u]
        if nu and nv:
            out.append((u, v, nu, nv))
    return out


def _sides(pts: np.ndarray, bonds: list[tuple[int, int, list[int], list[int]]]) -> tuple:
    def sign(p, q, r):
        return bool((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]) > 0)

    return tuple(tuple(sign(pts[u], pts[v], pts[w]) for w in nu + nv) for u, v, nu, nv in bonds)


def _min_angle(pts: np.ndarray, centre: int, nbrs: list[int]) -> float:
    if len(nbrs) < 2:
        return math.pi
    angles = sorted(math.atan2(pts[j][1] - pts[centre][1], pts[j][0] - pts[centre][0]) for j in nbrs)
    gaps = [b - a for a, b in zip(angles, angles[1:])] + [angles[0] + 2 * math.pi - angles[-1]]
    return min(gaps)


def _rotate(pts: np.ndarray, idx: np.ndarray, centre: int, degrees: float) -> np.ndarray:
    t = math.radians(degrees)
    c, s = math.cos(t), math.sin(t)
    out = pts.copy()
    p = pts[idx] - pts[centre]
    out[idx] = np.stack([p[:, 0] * c - p[:, 1] * s, p[:, 0] * s + p[:, 1] * c], axis=1) + pts[centre]
    return out


def _reflect(pts: np.ndarray, idx: np.ndarray, a: int, b: int) -> np.ndarray:
    d = pts[b] - pts[a]
    norm = float(np.hypot(d[0], d[1]))
    if norm < 1e-9:
        return pts
    d = d / norm
    out = pts.copy()
    p = pts[idx] - pts[a]
    out[idx] = pts[a] + 2 * np.outer(p @ d, d) - p
    return out


def refine(mol: Chem.Mol, shape: layout_score.Shape, pts: np.ndarray, score: layout_score.Score,
           frozen: set[int] | None = None) -> tuple[np.ndarray, layout_score.Score, int]:
    if not score.crowded or mol.GetNumAtoms() < 3:
        return pts, score, 0
    found = branches(mol, frozen or set())
    if not found:
        return pts, score, 0
    ez = _ez(mol)
    ez_sides = _sides(pts, ez)
    budget = max(40, WORK // max(mol.GetNumAtoms(), 1))
    used = 0
    for _ in range(MAX_PASSES):
        moved = False
        for side, attach, root, single in found:
            if used >= budget:
                return pts, score, used
            if not score.crowded.intersection(side.tolist()) and attach not in score.crowded:
                continue
            nbrs = shape.neighbours[attach]
            floor = min(MIN_ANGLE if len(nbrs) < 4 else MIN_ANGLE_CROWDED, _min_angle(pts, attach, nbrs)) - 1e-6
            moves = [(_rotate(pts, side, attach, deg), cost) for deg, cost in ROTATIONS]
            if single and len(side) > 1:
                moves.append((_reflect(pts, side, attach, root), REFLECT_COST))
            best = None
            for new, cost in moves:
                if _min_angle(new, attach, nbrs) < floor or _sides(new, ez) != ez_sides:
                    continue
                trial = layout_score.evaluate(shape, new)
                used += 1
                gain = score.total - trial.total - cost - SIZE_COST * len(side)
                if trial.hard <= score.hard and gain > 1e-6 and (best is None or gain > best[0]):
                    best = (gain, new, trial)
            if best:
                pts, score = best[1], best[2]
                moved = True
                if not score.crowded:
                    return pts, score, used
        if not moved:
            break
    return pts, score, used
