from rdkit import Chem

from app.core import files
from app.services.three_d import ThreeDError, molecule

FORMATS = {"mol": (".mol", "chemical/x-mdl-molfile"), "mol3000": (".mol", "chemical/x-mdl-molfile"), "sdf": (".sdf", "chemical/x-mdl-sdfile"),
           "pdb": (".pdb", "chemical/x-pdb"), "xyz": (".xyz", "chemical/x-xyz")}
V2000_LIMIT = 999


def _chosen(frag: dict, which: str | None) -> list[dict]:
    if which == "all":
        found = [c for c in frag.get("conformers") or [] if isinstance(c, dict)]
        if not found:
            raise ThreeDError(f"{frag.get('id')} has no 3D coordinates yet; build 3D first.", 409)
        return found
    if isinstance(which, str) and "," in which:
        wanted = [w.strip() for w in which.split(",") if w.strip()]
        return [molecule.find_conformer(frag, w) for w in dict.fromkeys(wanted)]
    return [molecule.find_conformer(frag, which)]


def _data(block: str, fields: dict) -> str:
    out = block if block.endswith("\n") else block + "\n"
    for key, value in fields.items():
        if value is not None:
            out += f">  <{key}>\n{value}\n\n"
    return out + "$$$$\n"


def atom_map(model: molecule.Model) -> list[dict]:
    out = []
    for label in model.labels:
        parent = molecule.parent_of(label)
        out.append({"id": label, "parent": parent} if parent else {"id": label})
    return out


def write(frag: dict, expansions: dict | None, fmt: str = "mol", which: str | None = None) -> dict:
    if fmt not in FORMATS:
        raise ThreeDError(f"format must be one of {', '.join(FORMATS)}")
    chosen = _chosen(frag, which)
    if len(chosen) > 1 and fmt in ("mol", "mol3000"):
        fmt = "sdf"
    model = molecule.prepare(frag, expansions)
    ids = [molecule.load(model, c) for c in chosen]
    mol = model.mol
    name = frag.get("name") if isinstance(frag.get("name"), str) and frag.get("name") else frag.get("id", "structure")
    mol.SetProp("_Name", name)
    v3000 = fmt == "mol3000" or mol.GetNumAtoms() > V2000_LIMIT
    try:
        if fmt in ("mol", "mol3000"):
            text = Chem.MolToMolBlock(mol, confId=ids[0], forceV3000=v3000)
        elif fmt == "sdf":
            text = ""
            for cid, conf in zip(ids, chosen):
                block = Chem.MolToMolBlock(mol, confId=cid, forceV3000=v3000)
                text += _data(block, {"FORMCHEM_CONFORMER": conf.get("id"), "FORMCHEM_ENERGY": conf.get("energy"),
                                      "FORMCHEM_METHOD": conf.get("method")})
        elif fmt == "pdb":
            out = Chem.Mol(mol)
            out.RemoveAllConformers()
            for cid in ids:
                out.AddConformer(Chem.Conformer(mol.GetConformer(cid)), assignId=True)
            text = Chem.MolToPDBBlock(out, confId=-1 if len(ids) > 1 else out.GetConformer().GetId())
        else:
            text = ""
            for cid, conf in zip(ids, chosen):
                energy = conf.get("energy")
                mol.SetProp("_Name", f"{name} {conf.get('id')}" + (f" E={energy} kcal/mol {conf.get('method')}" if energy is not None else ""))
                text += Chem.MolToXYZBlock(mol, confId=cid)
    except Exception as exc:
        raise ThreeDError(f"The 3D file could not be written: {exc}") from exc
    first = chosen[0]
    ext, mime = FORMATS[fmt]
    return {"format": fmt, "text": text, "conformer": first.get("id") if len(chosen) == 1 else "all", "count": len(chosen),
            "energy": first.get("energy") if len(chosen) == 1 else None, "method": first.get("method"), "atoms": atom_map(model),
            "filename": files.safe_name(name, "structure") + ext, "mime": mime}
