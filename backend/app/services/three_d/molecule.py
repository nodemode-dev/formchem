import math
from dataclasses import dataclass, field

from rdkit import Chem
from rdkit.Geometry import Point3D

from app.services.chem import convert, perceive
from app.services.model import new_id
from app.services.three_d import COORD_DIGITS, MAX_ATOMS, ThreeDError, rounded

H_TAG = "h"
X_TAG = "x"


@dataclass
class Model:
    conv: convert.Conversion
    mol: Chem.Mol
    labels: list[str]
    heavy: int
    warnings: list[dict] = field(default_factory=list)

    def index(self) -> dict[str, int]:
        return {label: i for i, label in enumerate(self.labels)}

    def bond_id(self, idx: int) -> str | None:
        b = self.mol.GetBondWithIdx(idx)
        return b.GetProp(convert.ID_PROP) if b.HasProp(convert.ID_PROP) else None


def split(label: str) -> tuple[str, str]:
    owner, _, tag = label.partition(":")
    return owner, tag


def parent_of(label: str) -> str | None:
    owner, tag = split(label)
    return owner if tag else None


def find_fragment(doc: dict, oid: object) -> dict:
    if not isinstance(oid, str) or not oid:
        raise ThreeDError("object must be the id of a structure on the page")
    obj = (doc.get("objects") or {}).get(oid)
    if not isinstance(obj, dict):
        raise ThreeDError(f"The drawing has no object {oid}.", 404)
    if obj.get("kind") != "fragment":
        raise ThreeDError(f"{oid} is a {obj.get('kind')}, not a structure.")
    return obj


def find_conformer(frag: dict, cid: object = None) -> dict:
    found = [c for c in frag.get("conformers") or [] if isinstance(c, dict)]
    if not found:
        raise ThreeDError(f"{frag.get('id')} has no 3D coordinates yet; build 3D first.", 409)
    want = cid if isinstance(cid, str) and cid else frag.get("conformer")
    if not want:
        return found[0]
    for c in found:
        if c.get("id") == want:
            return c
    if cid:
        raise ThreeDError(f"{frag.get('id')} has no conformer {cid}.", 404)
    return found[0]


def expansions_of(doc: dict) -> dict | None:
    found = doc.get("expansions")
    return found if isinstance(found, dict) else None


def _labels(conv: convert.Conversion, mol: Chem.Mol, heavy: int) -> list[str]:
    labels: list[str] = []
    counts: dict[tuple[str, str], int] = {}

    def tagged(owner: str, tag: str) -> str:
        k = counts.get((owner, tag), 0)
        counts[(owner, tag)] = k + 1
        return f"{owner}:{tag}{k}"

    for i in range(mol.GetNumAtoms()):
        if i < heavy:
            owner = conv.owner[i]
            labels.append(owner if conv.index.get(owner) == i else tagged(owner, X_TAG))
            continue
        nbrs = mol.GetAtomWithIdx(i).GetNeighbors()
        p = nbrs[0].GetIdx() if nbrs else -1
        owner = conv.owner[p] if 0 <= p < heavy else conv.owner[-1]
        labels.append(tagged(owner, H_TAG if conv.index.get(owner) == p else X_TAG))
    return labels


def heavy_labels(conv: convert.Conversion) -> list[str]:
    return _labels(conv, conv.mol, conv.mol.GetNumAtoms())


def prepare(frag: dict, expansions: dict | None = None, heavy_coords: dict[str, list[float]] | None = None) -> Model:
    if not frag.get("atoms"):
        raise ThreeDError("The structure has no atoms.")
    conv = perceive.prepare(frag, expansions)
    mol = conv.mol
    dummies = sorted({conv.owner[a.GetIdx()] for a in mol.GetAtoms() if a.GetAtomicNum() == 0})
    if dummies:
        raise ThreeDError(f"3D needs real atoms: {len(dummies)} atom(s) are labels, R-groups or attachment points ({', '.join(dummies[:5])}).")
    heavy = mol.GetNumAtoms()
    try:
        if heavy_coords is not None:
            labels = heavy_labels(conv)
            conf = Chem.Conformer(heavy)
            for i, label in enumerate(labels):
                p = heavy_coords.get(label)
                if p is None:
                    raise ThreeDError(f"No 3D position for atom {label}.")
                conf.SetAtomPosition(i, Point3D(*(float(v) for v in p)))
            conf.Set3D(True)
            work = Chem.Mol(mol)
            work.RemoveAllConformers()
            work.AddConformer(conf, assignId=True)
            with_h = Chem.AddHs(work, addCoords=True)
        else:
            with_h = Chem.AddHs(mol)
            with_h.RemoveAllConformers()
    except ThreeDError:
        raise
    except Exception as exc:
        raise ThreeDError(f"Hydrogens could not be added: {exc}") from exc
    if with_h.GetNumAtoms() > MAX_ATOMS:
        raise ThreeDError(f"The structure has {with_h.GetNumAtoms()} atoms with hydrogens; 3D handles up to {MAX_ATOMS}.")
    return Model(conv, with_h, _labels(conv, with_h, heavy), heavy, list(conv.warnings))


def _point(value: object) -> tuple[float, float, float] | None:
    if not isinstance(value, (list, tuple)) or len(value) != 3:
        return None
    try:
        out = tuple(float(v) for v in value)
    except (TypeError, ValueError):
        return None
    return out if all(math.isfinite(v) for v in out) else None


def positions(model: Model, conformer: dict) -> list[tuple[float, float, float]]:
    coords = conformer.get("coords") if isinstance(conformer.get("coords"), dict) else {}
    groups = {H_TAG: conformer.get("h"), X_TAG: conformer.get("expanded")}
    out: list[tuple[float, float, float]] = []
    used = {H_TAG: 0, X_TAG: 0}
    for label in model.labels:
        owner, tag = split(label)
        if not tag:
            p = _point(coords.get(owner))
        else:
            table = groups[tag[0]] if isinstance(groups[tag[0]], dict) else {}
            seq = table.get(owner) if isinstance(table.get(owner), list) else []
            k = int(tag[1:])
            p = _point(seq[k]) if k < len(seq) else None
            used[tag[0]] += 1
        if p is None:
            raise ThreeDError(f"The 3D coordinates do not fit this structure (nothing for {label}); build 3D again.", 409)
        out.append(p)
    for tag, n in used.items():
        table = groups[tag] if isinstance(groups[tag], dict) else {}
        have = sum(len(v) for v in table.values() if isinstance(v, list))
        if have != n:
            raise ThreeDError("The 3D coordinates do not fit this structure (hydrogen count changed); build 3D again.", 409)
    return out


def add_conformer(model: Model, points: list[tuple[float, float, float]]) -> int:
    conf = Chem.Conformer(model.mol.GetNumAtoms())
    for i, p in enumerate(points):
        conf.SetAtomPosition(i, Point3D(*p))
    conf.Set3D(True)
    return model.mol.AddConformer(conf, assignId=True)


def load(model: Model, conformer: dict) -> int:
    return add_conformer(model, positions(model, conformer))


def record(model: Model, conf_id: int, method: str, energy: float | None = None, converged: bool | None = None,
           cid: str | None = None) -> dict:
    pts = model.mol.GetConformer(conf_id).GetPositions()
    coords: dict[str, list[float]] = {}
    groups: dict[str, dict[str, list]] = {H_TAG: {}, X_TAG: {}}
    for i, label in enumerate(model.labels):
        p = [round(float(v), COORD_DIGITS) + 0.0 for v in pts[i]]
        owner, tag = split(label)
        if tag:
            groups[tag[0]].setdefault(owner, []).append(p)
        else:
            coords[owner] = p
    out: dict = {"id": cid or new_id("c"), "coords": coords}
    if groups[H_TAG]:
        out["h"] = groups[H_TAG]
    if groups[X_TAG]:
        out["expanded"] = groups[X_TAG]
    if energy is not None:
        out["energy"] = rounded(energy)
    out["method"] = method
    if converged is not None:
        out["converged"] = bool(converged)
    return out
