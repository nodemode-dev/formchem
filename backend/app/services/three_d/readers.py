from app.services.chem import DEFAULT_BOND_LENGTH, ENGINE
from app.services.model import new_id
from app.services.three_d import mmcif, molfile3d, pdb, structure

MODEL_SIZE = (240.0, 180.0)


def read(data: bytes, name: str | None = None, fmt: str | None = None, bond_length: float = DEFAULT_BOND_LENGTH,
         origin: tuple[float, float] = (72.0, 72.0), used: set[str] | None = None) -> dict:
    fmt = structure.detect(data, name, fmt)
    text = structure.decode(data)
    if fmt in ("pdb", "cif"):
        st = (pdb.parse if fmt == "pdb" else mmcif.parse)(text)
        return {"format": fmt, "name": name or "", "title": st.title, "id_code": st.id_code, "structure": st,
                "summary": structure.summary(st), "engine": ENGINE}
    mols = molfile3d.read(text, fmt, bond_length, origin, used)
    good = [m for m in mols if m["fragment"]]
    summary = {"models": len(mols), "molecules": len(good), "atoms": sum(len(m["fragment"]["atoms"]) for m in good),
               "three_d": sum(1 for m in good if m["three_d"]), "chains": [], "residues": 0, "ligands": [], "primary_ligand": None,
               "waters": 0, "altlocs": [], "helices": 0, "sheets": 0, "warnings": [w for m in mols for w in m["warnings"]]}
    title = next((m["name"] for m in good if m["name"]), "")
    return {"format": fmt, "name": name or "", "title": title, "id_code": "", "molecules": mols, "summary": summary, "engine": ENGINE}


def model_object(media_id: str, fmt: str, summary: dict, x: float = 72.0, y: float = 72.0, oid: str | None = None) -> dict:
    protein = any(c.get("polymer") for c in summary.get("chains") or [])
    obj = {"id": oid or new_id("o"), "kind": "model3d", "x": x, "y": y, "w": MODEL_SIZE[0], "h": MODEL_SIZE[1],
           "source": {"media": media_id, "format": fmt}, "display": "cartoon" if protein else "ballstick"}
    key = summary.get("primary_ligand")
    if key:
        obj["focus"] = {"ligand": key.split(":")[1], "residue": key}
    return obj


def used_ids(doc: dict) -> set[str]:
    used: set[str] = set()
    for page in doc.get("pages") or []:
        if isinstance(page, dict) and isinstance(page.get("id"), str):
            used.add(page["id"])
    for oid, obj in (doc.get("objects") or {}).items():
        used.add(oid)
        if isinstance(obj, dict):
            used.update(k for k in (obj.get("atoms") or {}) if isinstance(k, str))
            used.update(k for k in (obj.get("bonds") or {}) if isinstance(k, str))
    used.update(k for k in (doc.get("media") or {}) if isinstance(k, str))
    return used
