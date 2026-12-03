from dataclasses import dataclass, field

import numpy as np
from rdkit import Chem

WEIGHTS = {"close": 10.0, "cross": 10.0, "near": 5.0, "label": 3.0}
CLOSE = 0.5
NEAR = 0.35
SOFT_RANGE = 1.0
LABEL_HALF_HEIGHT = 0.25
LABEL_MARGIN = 0.06
LABEL_CLEAR = 0.05
LABEL_SOFT_GAP = 0.4
UPPER, LOWER, DIGIT, CHARGE = 0.5, 0.38, 0.27, 0.3


@dataclass
class Shape:
    n: int
    bonds: np.ndarray
    apart: np.ndarray
    incident: np.ndarray
    disjoint: np.ndarray
    neighbours: list[list[int]]
    labelled: np.ndarray
    core: np.ndarray
    extra: np.ndarray


@dataclass
class Score:
    total: float
    hard: float
    parts: dict = field(default_factory=dict)
    crowded: frozenset = frozenset()

    def as_dict(self) -> dict:
        return {"total": round(self.total, 3), **self.parts}


def _glyphs(text: str) -> float:
    return sum(UPPER if c.isupper() else LOWER if c.isalpha() else DIGIT for c in text)


def _label(atom: Chem.Atom) -> tuple[bool, float, float]:
    z = atom.GetAtomicNum()
    if z == 6 and atom.GetDegree() > 0 and not atom.GetIsotope() and not atom.GetNumRadicalElectrons():
        return False, 0.0, 0.0
    symbol = atom.GetSymbol() if z else "R"
    try:
        h = atom.GetTotalNumHs()
    except Exception:
        h = 0
    extra = (UPPER + (DIGIT if h > 1 else 0.0)) if h and z not in (0, 1) else 0.0
    if atom.GetFormalCharge():
        extra += CHARGE
    return True, _glyphs(symbol), extra


def shape(mol: Chem.Mol) -> Shape:
    n = mol.GetNumAtoms()
    bonds = np.array([(b.GetBeginAtomIdx(), b.GetEndAtomIdx()) for b in mol.GetBonds()], dtype=int).reshape(-1, 2)
    apart = np.triu(np.ones((n, n), dtype=bool), 1)
    neighbours: list[list[int]] = [[] for _ in range(n)]
    for i, j in bonds:
        apart[min(i, j), max(i, j)] = False
        neighbours[i].append(int(j))
        neighbours[j].append(int(i))
    m = len(bonds)
    incident = np.zeros((n, m), dtype=bool)
    if m:
        incident[bonds[:, 0], np.arange(m)] = True
        incident[bonds[:, 1], np.arange(m)] = True
    share = incident.T.astype(int) @ incident.astype(int) if m else np.zeros((0, 0), dtype=int)
    disjoint = np.triu(share == 0, 1)
    info = [_label(a) for a in mol.GetAtoms()]
    return Shape(n, bonds, apart, incident, disjoint, neighbours,
                 np.array([i[0] for i in info], dtype=bool),
                 np.array([i[1] for i in info], dtype=float),
                 np.array([i[2] for i in info], dtype=float))


def _unit_scale(pts: np.ndarray, bonds: np.ndarray) -> float:
    if not len(bonds):
        return 1.0
    d = np.linalg.norm(pts[bonds[:, 0]] - pts[bonds[:, 1]], axis=1)
    d = d[d > 1e-6]
    return float(np.median(d)) if len(d) else 1.0


def _boxes(s: Shape, pts: np.ndarray) -> np.ndarray:
    left = np.zeros(s.n, dtype=bool)
    for i in np.nonzero(s.labelled & (s.extra > 0))[0]:
        nb = s.neighbours[i]
        left[i] = bool(nb) and all(pts[j, 0] > pts[i, 0] + 0.1 for j in nb)
    half = s.core / 2 + LABEL_MARGIN
    x0 = pts[:, 0] - half - np.where(left, s.extra, 0.0)
    x1 = pts[:, 0] + half + np.where(left, 0.0, s.extra)
    h = LABEL_HALF_HEIGHT + LABEL_MARGIN
    return np.stack([x0, pts[:, 1] - h, x1, pts[:, 1] + h], axis=1)


def _segment_hits_box(a: np.ndarray, b: np.ndarray, box: np.ndarray) -> np.ndarray:
    d = b - a
    t0 = np.zeros(len(a))
    t1 = np.ones(len(a))
    ok = np.ones(len(a), dtype=bool)
    for p, q in ((-d[:, 0], a[:, 0] - box[:, 0]), (d[:, 0], box[:, 2] - a[:, 0]),
                 (-d[:, 1], a[:, 1] - box[:, 1]), (d[:, 1], box[:, 3] - a[:, 1])):
        flat = np.abs(p) < 1e-12
        ok &= ~(flat & (q < 0))
        with np.errstate(divide="ignore", invalid="ignore"):
            r = np.where(flat, 0.0, q / np.where(flat, 1.0, p))
        t0 = np.where(~flat & (p < 0), np.maximum(t0, r), t0)
        t1 = np.where(~flat & (p > 0), np.minimum(t1, r), t1)
    return ok & (t0 <= t1)


def evaluate(s: Shape, coords: np.ndarray) -> Score:
    pts = np.asarray(coords, dtype=float)[:, :2]
    pts = pts / _unit_scale(pts, s.bonds)
    diff = pts[:, None, :] - pts[None, :, :]
    dist = np.sqrt((diff ** 2).sum(-1))
    pair = dist[s.apart]
    close = int((pair < CLOSE).sum())
    ci, cj = np.nonzero((dist < CLOSE) & s.apart)
    crowded: set[int] = set(ci.tolist()) | set(cj.tolist())
    soft = float((np.clip(SOFT_RANGE - pair, 0.0, None) ** 2).sum())
    cross = near = label = 0
    if len(s.bonds):
        a, b = pts[s.bonds[:, 0]], pts[s.bonds[:, 1]]
        ab = b - a
        length2 = np.maximum((ab ** 2).sum(1), 1e-12)
        t = np.clip(((pts[:, None, :] - a[None]) * ab[None]).sum(-1) / length2[None], 0.0, 1.0)
        foot = a[None] + t[..., None] * ab[None]
        seg = np.sqrt(((pts[:, None, :] - foot) ** 2).sum(-1))
        seg[s.incident] = np.inf
        near = int((seg < NEAR).sum())
        ai, bi = np.nonzero(seg < NEAR)
        crowded.update(ai.tolist())
        crowded.update(s.bonds[bi].ravel().tolist())

        def orient(p, q, r):
            return (q[..., 0] - p[..., 0]) * (r[..., 1] - p[..., 1]) - (q[..., 1] - p[..., 1]) * (r[..., 0] - p[..., 0])

        A, B = a[:, None], b[:, None]
        C, D = a[None], b[None]
        d1, d2 = orient(C, D, A), orient(C, D, B)
        d3, d4 = orient(A, B, C), orient(A, B, D)
        eps = 1e-9
        proper = (d1 * d2 < -eps) & (d3 * d4 < -eps)
        cross = int((proper & s.disjoint).sum())
        x, y = np.nonzero(proper & s.disjoint)
        crowded.update(s.bonds[np.concatenate([x, y])].ravel().tolist())
    lab = np.nonzero(s.labelled)[0]
    if len(lab):
        box = _boxes(s, pts)[lab]
        grow = LABEL_CLEAR
        bx0, by0, bx1, by1 = (box[:, k] for k in range(4))
        gx = np.maximum(bx0[:, None], bx0[None]) - np.minimum(bx1[:, None], bx1[None])
        gy = np.maximum(by0[:, None], by0[None]) - np.minimum(by1[:, None], by1[None])
        gap = np.maximum(gx, gy)
        upper = np.triu(np.ones((len(lab), len(lab)), dtype=bool), 1)
        label += int(((gap < 2 * grow) & upper).sum())
        x, y = np.nonzero((gap < LABEL_SOFT_GAP) & upper)
        crowded.update(lab[np.concatenate([x, y])].tolist())
        soft += float((np.clip(LABEL_SOFT_GAP - gap[upper], 0.0, None) ** 2).sum()) * 2.0
        if len(s.bonds):
            ends = s.labelled[s.bonds]
            unit = ab / np.sqrt(length2)[:, None]
            trim = 0.32
            sa = a + unit * np.where(ends[:, 0], trim, 0.0)[:, None]
            sb = b - unit * np.where(ends[:, 1], trim, 0.0)[:, None]
            real = (np.sqrt(length2) > 2 * trim) | ~(ends[:, 0] | ends[:, 1])
            L, M = len(lab), len(s.bonds)
            grown = box + np.array([-grow, -grow, grow, grow])
            hit = _segment_hits_box(np.repeat(sa, L, 0), np.repeat(sb, L, 0), np.tile(grown, (M, 1))).reshape(M, L).T
            hit &= ~s.incident[lab]
            hit &= real[None]
            label += int(hit.sum())
            x, y = np.nonzero(hit)
            crowded.update(lab[x].tolist())
            crowded.update(s.bonds[y].ravel().tolist())
    hard = WEIGHTS["close"] * close + WEIGHTS["cross"] * cross + WEIGHTS["near"] * near + WEIGHTS["label"] * label
    parts = {"close": close, "cross": cross, "near": near, "label": label, "soft": round(soft, 3)}
    return Score(hard + soft, hard, parts, frozenset(int(i) for i in crowded))


def conformer_points(mol: Chem.Mol, conf_id: int = -1) -> np.ndarray:
    return np.array(mol.GetConformer(conf_id).GetPositions(), dtype=float)[:, :2].reshape(-1, 2)


def score_mol(mol: Chem.Mol, conf_id: int = -1) -> Score:
    if not mol.GetNumConformers() or not mol.GetNumAtoms():
        return Score(0.0, 0.0, {"close": 0, "cross": 0, "near": 0, "label": 0, "soft": 0.0})
    return evaluate(shape(mol), conformer_points(mol, conf_id))
