from rdkit import Chem
from rdkit.Geometry import Point3D

from app.services.chem import DEFAULT_BOND_LENGTH, convert, io
from app.services.three_d import ThreeDError, molecule, warning

SOURCE = "fc3d_src"
MAX_RECORDS = 200
GAP = 36.0


def _is_3d(mol: Chem.Mol) -> bool:
    if not mol.GetNumConformers():
        return False
    pos = mol.GetConformer().GetPositions()
    return any(abs(p[2]) > 1e-4 for p in pos)


def _energy(fields: dict) -> tuple[float | None, str]:
    raw = fields.get("FORMCHEM_ENERGY")
    method = fields.get("FORMCHEM_METHOD") or "file"
    try:
        return (float(raw), method) if raw is not None else (None, "file")
    except ValueError:
        return None, "file"


def record(block: str, where: str, bond_length: float, origin: tuple[float, float], used: set[str]) -> dict:
    ctab, fields = io.sd_fields(block)
    notes: list[dict] = []
    mol = Chem.MolFromMolBlock(ctab, removeHs=False, sanitize=True)
    if mol is None:
        mol = Chem.MolFromMolBlock(ctab, removeHs=False, sanitize=False)
        if mol is None:
            raise ThreeDError(f"{where} could not be read.")
        notes.append(warning("not_sanitised", f"{where} has valence problems; it was read without sanitising."))
        mol.UpdatePropertyCache(strict=False)
    name = mol.GetProp("_Name").strip() if mol.HasProp("_Name") and mol.GetProp("_Name").strip() else None
    for a in mol.GetAtoms():
        a.SetIntProp(SOURCE, a.GetIdx())
    three_d = _is_3d(mol)
    if three_d:
        Chem.AssignStereochemistryFrom3D(mol)
    heavy = Chem.RemoveHs(mol, sanitize=False)
    frag = convert.from_mol(heavy, bond_length, origin, name=name, used=used)
    if not three_d:
        notes.append(warning("flat_record", f"{where} has 2D coordinates only; no conformer was kept."))
        return {"name": name, "fragment": frag, "warnings": notes, "three_d": False}
    ids = list(frag["atoms"])
    file_pos = mol.GetConformer().GetPositions()
    coords = {aid: [float(v) for v in file_pos[heavy.GetAtomWithIdx(k).GetIntProp(SOURCE)]] for k, aid in enumerate(ids)}
    model = molecule.prepare(frag, None, heavy_coords=coords)
    kept = {a.GetIntProp(SOURCE) for a in heavy.GetAtoms()}
    index = model.index()
    conf = model.mol.GetConformer()
    placed = 0
    for k, aid in enumerate(ids):
        src = heavy.GetAtomWithIdx(k).GetIntProp(SOURCE)
        hs = [n.GetIdx() for n in mol.GetAtomWithIdx(src).GetNeighbors() if n.GetAtomicNum() == 1 and n.GetIdx() not in kept]
        labels = [f"{aid}:h{j}" for j in range(len(hs))]
        if len(hs) and all(label in index for label in labels) and f"{aid}:h{len(hs)}" not in index:
            for label, h in zip(labels, hs):
                conf.SetAtomPosition(index[label], Point3D(*(float(v) for v in file_pos[h])))
                placed += 1
    missing = sum(1 for label in model.labels if ":h" in label) - placed
    if missing > 0:
        notes.append(warning("hydrogens_placed", f"{missing} hydrogen(s) were not in the file and were placed from the geometry."))
    energy, method = _energy(fields)
    conformer = molecule.record(model, conf.GetId(), method, energy)
    frag["conformers"] = [conformer]
    frag["conformer"] = conformer["id"]
    data = {k: v for k, v in fields.items() if not k.startswith("FORMCHEM_")}
    if data:
        frag["data"] = data
    return {"name": name, "fragment": frag, "warnings": notes, "three_d": True}


def read(text: str, fmt: str, bond_length: float = DEFAULT_BOND_LENGTH, origin: tuple[float, float] = (72.0, 72.0),
         used: set[str] | None = None) -> list[dict]:
    blocks = list(io.sd_records(text)) if fmt == "sdf" else [text]
    if not blocks:
        raise ThreeDError("The file has no records.")
    if len(blocks) > MAX_RECORDS:
        raise ThreeDError(f"The file has {len(blocks)} records; 3D import reads up to {MAX_RECORDS}.", 413)
    out, x = [], origin[0]
    used = used if used is not None else set()
    for n, block in enumerate(blocks, start=1):
        where = f"Record {n}" if len(blocks) > 1 else "The structure"
        try:
            got = record(block, where, bond_length, (x, origin[1]), used)
        except ThreeDError as exc:
            out.append({"name": None, "fragment": None, "warnings": [warning("record_failed", str(exc))], "three_d": False})
            continue
        atoms = got["fragment"]["atoms"].values()
        x = max((a["x"] for a in atoms), default=x) + GAP
        out.append(got)
    if not any(r["fragment"] for r in out):
        raise ThreeDError("No record of the file could be read.")
    return out
