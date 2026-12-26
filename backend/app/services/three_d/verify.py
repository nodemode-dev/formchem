import numpy as np
from rdkit import Chem
from rdkit.Chem import rdCIPLabeler

from app.core.native import available
from app.services.chem import convert, perceive
from app.services.three_d import warning
from app.services.three_d.molecule import Model

PT = Chem.GetPeriodicTable() if available("rdkit") else Chem.PeriodicTable
CLASH_SCALE = 0.65
CT = Chem.ChiralType


def _cip(mol: Chem.Mol) -> dict[str, str]:
    probe = Chem.Mol(mol)
    try:
        rdCIPLabeler.AssignCIPLabels(probe, maxRecursiveIterations=perceive.CIP_MAX_ITERATIONS)
    except Exception:
        return {}
    out: dict[str, str] = {}
    for a in probe.GetAtoms():
        if a.HasProp("_CIPCode") and a.HasProp(convert.ID_PROP):
            out[a.GetProp(convert.ID_PROP)] = a.GetProp("_CIPCode")
    for b in probe.GetBonds():
        if b.HasProp("_CIPCode") and b.HasProp(convert.ID_PROP):
            out[b.GetProp(convert.ID_PROP)] = b.GetProp("_CIPCode")
    return out


def expected(model: Model) -> dict[str, str]:
    return _cip(model.conv.mol)


def from_3d(model: Model, conf_id: int) -> dict[str, str]:
    probe = Chem.Mol(model.mol, confId=conf_id)
    for a in probe.GetAtoms():
        a.SetChiralTag(CT.CHI_UNSPECIFIED)
    for b in probe.GetBonds():
        if b.GetBondType() == Chem.BondType.DOUBLE:
            b.SetStereo(Chem.BondStereo.STEREONONE)
    try:
        Chem.AssignStereochemistryFrom3D(probe, replaceExistingTags=True)
    except Exception:
        return {}
    return _cip(probe)


def stereo(model: Model, conf_id: int, wanted: dict[str, str] | None = None) -> dict:
    want = expected(model) if wanted is None else wanted
    found = from_3d(model, conf_id)
    lost = sorted(k for k, v in want.items() if found.get(k) != v)
    chosen = sorted(k for k in found if k not in want)
    return {"kept": not lost, "expected": want, "found": found, "lost": lost, "chosen": chosen}


def stereo_warnings(report: dict, groups_note: str | None = None) -> list[dict]:
    out: list[dict] = []
    if report["lost"]:
        atoms = [k for k in report["lost"] if not k.startswith("b")]
        bonds = [k for k in report["lost"] if k.startswith("b")]
        out.append(warning("stereo_lost", f"{len(report['lost'])} stereo label(s) of the drawing are not reproduced in 3D.", atoms, bonds))
    if report["chosen"]:
        atoms = [k for k in report["chosen"] if not k.startswith("b")]
        bonds = [k for k in report["chosen"] if k.startswith("b")]
        out.append(warning("unspecified_stereo", f"{len(report['chosen'])} stereocentre(s) or double bond(s) were unspecified; one configuration was chosen.", atoms, bonds))
    if groups_note:
        out.append(warning("enhanced_stereo", groups_note))
    return out


def enhanced_note(model: Model) -> str | None:
    groups = [g for g in model.mol.GetStereoGroups() if g.GetGroupType() != Chem.StereoGroupType.STEREO_ABSOLUTE]
    if not groups:
        return None
    names = []
    for g in groups:
        kind = "AND" if g.GetGroupType() == Chem.StereoGroupType.STEREO_AND else "OR"
        names.append(f"{kind}{g.GetReadId() or ''}")
    return (f"Built the drawn member of the enhanced stereo group(s) {', '.join(names)}; the 3D model is one stereoisomer of the mixture "
            f"(relative or racemic) the drawing describes.")


def clashes(model: Model, conf_id: int) -> list[dict]:
    mol = model.mol
    heavy = [a.GetIdx() for a in mol.GetAtoms() if a.GetAtomicNum() > 1]
    if len(heavy) < 2:
        return []
    pos = np.asarray(mol.GetConformer(conf_id).GetPositions())[heavy]
    topo = Chem.GetDistanceMatrix(mol)[np.ix_(heavy, heavy)]
    radii = np.array([PT.GetRvdw(mol.GetAtomWithIdx(i).GetAtomicNum()) for i in heavy])
    diff = pos[:, None, :] - pos[None, :, :]
    dist = np.sqrt((diff * diff).sum(-1))
    limit = CLASH_SCALE * (radii[:, None] + radii[None, :])
    bad = np.argwhere(np.triu((dist < limit) & (topo > 2), 1))
    out = []
    for i, j in bad[:50]:
        out.append({"atoms": [model.labels[heavy[i]], model.labels[heavy[j]]], "distance": round(float(dist[i, j]), 3),
                    "limit": round(float(limit[i, j]), 3)})
    return out
