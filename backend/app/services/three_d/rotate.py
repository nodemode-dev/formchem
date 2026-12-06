import math

import numpy as np
from rdkit.Chem import rdMolTransforms

from app.services.three_d import ENGINE, ThreeDError, forcefield, molecule, rounded

RING_REFUSAL = "Cannot rotate a ring bond."


def _side(mol, start: int, blocked: int) -> set[int]:
    seen, todo = {start}, [start]
    while todo:
        a = todo.pop()
        for n in mol.GetAtomWithIdx(a).GetNeighbors():
            j = n.GetIdx()
            if j == blocked and a == start:
                continue
            if j not in seen:
                seen.add(j)
                todo.append(j)
    return seen


def _turn(points: np.ndarray, moving: set[int], origin: np.ndarray, axis: np.ndarray, degrees: float) -> None:
    k = axis / np.linalg.norm(axis)
    t = math.radians(degrees)
    c, s = math.cos(t), math.sin(t)
    for i in moving:
        v = points[i] - origin
        points[i] = origin + v * c + np.cross(k, v) * s + k * np.dot(k, v) * (1 - c)


def rotate(frag: dict, expansions: dict | None, atoms: list[str], angle: float | None = None, value: float | None = None,
           side: str = "smaller", cid: str | None = None, method: str = "MMFF94") -> dict:
    if len(atoms) not in (2, 4):
        raise ThreeDError("Give the two atoms of the bond, or four atoms of a dihedral to set it to a value.")
    if (angle is None) == (value is None):
        raise ThreeDError("Give either angle (degrees to turn by) or value (the dihedral to set, with four atoms).")
    if value is not None and len(atoms) != 4:
        raise ThreeDError("Setting a dihedral value needs four atoms.")
    conformer = molecule.find_conformer(frag, cid)
    model = molecule.prepare(frag, expansions)
    index = model.index()
    missing = [a for a in atoms if a not in index]
    if missing:
        raise ThreeDError(f"Unknown atom(s) {', '.join(missing)}; use fragment atom ids or a hydrogen as a1:h0.")
    idx = [index[a] for a in atoms]
    b, c = (idx[0], idx[1]) if len(idx) == 2 else (idx[1], idx[2])
    bond = model.mol.GetBondBetweenAtoms(b, c)
    if bond is None:
        raise ThreeDError("The two middle atoms are not bonded.")
    if bond.IsInRing():
        raise ThreeDError(RING_REFUSAL)
    if len(idx) == 4 and not (model.mol.GetBondBetweenAtoms(idx[0], idx[1]) and model.mol.GetBondBetweenAtoms(idx[2], idx[3])):
        raise ThreeDError("The four atoms must form a chain of bonds (a1-a2-a3-a4).")
    conf_id = molecule.load(model, conformer)
    conf = model.mol.GetConformer(conf_id)
    pts = np.array(conf.GetPositions())
    near, far = _side(model.mol, b, c), _side(model.mol, c, b)
    if side not in ("smaller", "other"):
        raise ThreeDError("side must be smaller or other")
    small_far = len(far) <= len(near)
    move_far = small_far if side == "smaller" else not small_far
    moving = far if move_far else near
    before = rdMolTransforms.GetDihedralDeg(conf, *idx) if len(idx) == 4 else None
    turn = angle if angle is not None else ((value - before + 180.0) % 360.0) - 180.0
    origin, axis = (pts[b], pts[c] - pts[b]) if move_far else (pts[c], pts[b] - pts[c])
    _turn(pts, moving, origin, axis, float(turn))
    for i, p in enumerate(pts):
        conf.SetAtomPosition(i, p.tolist())
    field = forcefield.setup(model.mol, method, conf_id)
    energy = forcefield.energy(field)
    rec = molecule.record(model, conf_id, field.method, energy, None, cid=conformer.get("id"))
    after = rdMolTransforms.GetDihedralDeg(model.mol.GetConformer(conf_id), *idx) if len(idx) == 4 else None
    report = {"bond": [atoms[0], atoms[1]] if len(atoms) == 2 else atoms[1:3], "turned": round(float(turn), 2), "moved": len(moving),
              "side": "smaller" if move_far == small_far else "larger", "dihedral_before": None if before is None else round(before, 1),
              "dihedral": None if after is None else round(after, 1), "energy": rounded(energy), "method": field.method,
              "warnings": forcefield.fallback_warning(field), "engine": ENGINE}
    return {"conformer": rec, "report": report}
