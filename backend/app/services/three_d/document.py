import base64
import hashlib
from pathlib import Path
from types import SimpleNamespace

from rdkit import Chem

from app import __version__
from app.core import config, files
from app.services import model
from app.services.chem import io
from app.services.three_d import ThreeDError, molfile3d, readers, structure, warning

READ_LIMIT = 64 * 1024 * 1024
MODEL_FORMATS = {".pdb": "PDB", ".ent": "PDB", ".cif": "mmCIF", ".mmcif": "mmCIF"}
MDL_SUFFIXES = {".mol": "mol", ".mdl": "mol", ".sdf": "sdf", ".sd": "sdf"}


class StructureFileError(ValueError):
    pass


def is_model_file(path: str | Path) -> bool:
    return Path(path).suffix.lower() in MODEL_FORMATS


def _locale() -> str | None:
    found = config.read_settings().get("locale")
    return found if isinstance(found, str) and found else None


def read(path: str | Path) -> tuple[Path, bytes]:
    p = Path(path).expanduser()
    try:
        with open(p, "rb") as fh:
            data = fh.read(READ_LIMIT + 1)
    except OSError as exc:
        raise StructureFileError(f"Could not read {p.name}: {exc.strerror or exc}.") from exc
    if len(data) > READ_LIMIT:
        raise StructureFileError(f"{p.name} is larger than {READ_LIMIT // (1024 * 1024)} MB.")
    return p, data


def media_entry(name: str, fmt: str, data: bytes) -> dict:
    return {"name": files.safe_name(name, f"Structure.{fmt}"), "mime": structure.MIMES[fmt], "bytes": len(data),
            "sha256": hashlib.sha256(data).hexdigest()}


def describe(summary: dict) -> str:
    parts = [f"chain {c['id']}: {c['polymer']}, {c['residues']} residue{'' if c['residues'] == 1 else 's'}" for c in summary.get("chains") or []]
    ligands = [g for g in summary.get("ligands") or [] if not g.get("ion") and not g.get("additive")]
    if ligands:
        parts.append(f"ligand{'' if len(ligands) == 1 else 's'} " + ", ".join(g["key"] for g in ligands))
    others = len(summary.get("ligands") or []) - len(ligands)
    if others:
        parts.append(f"{others} ion{'' if others == 1 else 's'} or additive{'' if others == 1 else 's'}")
    waters = summary.get("waters") or 0
    if waters:
        parts.append(f"{waters} water{'' if waters == 1 else 's'} (hidden)")
    return f"{summary.get('atoms', 0)} atoms; " + "; ".join(parts) if parts else f"{summary.get('atoms', 0)} atoms"


def report_items(fmt_name: str, summary: dict) -> list[dict]:
    from app.services.chem import report
    items = [{"code": "structure_3d", "severity": "info", "count": 1, "text": f"{fmt_name} model placed as a 3D object: {describe(summary)}."}]
    items.extend(w for w in summary.get("warnings") or [] if isinstance(w, dict))
    return report.collect(items)


def drawing(name: str, data: bytes) -> tuple[dict, dict[str, bytes], list[dict]]:
    fmt_name = MODEL_FORMATS.get(Path(name).suffix.lower(), "3D structure")
    try:
        out = readers.read(data, name)
    except ThreeDError as exc:
        raise StructureFileError(f"Could not read {name} as {fmt_name}: {exc}") from exc
    fmt = out["format"]
    if fmt not in ("pdb", "cif"):
        raise StructureFileError(f"{name} is not a PDB or mmCIF file.")
    doc = model.empty_document(Path(name).stem or "Structure", _locale(), f"formchem {__version__}")
    page = doc["pages"][0]
    used = {doc["id"], page["id"]}

    def fresh(prefix: str) -> str:
        found = model.new_id(prefix)
        while found in used:
            found = model.new_id(prefix)
        used.add(found)
        return found

    mid, oid = fresh("m"), fresh("o")
    margin = float(page.get("margins", 36))
    doc["media"] = {mid: media_entry(name, fmt, data)}
    obj = readers.model_object(mid, fmt, out["summary"], margin, margin, oid)
    doc["objects"][oid] = obj
    page["order"].append(oid)
    items = report_items(fmt_name, out["summary"])
    doc["meta"]["imported"] = {"name": name, "format": fmt_name, "report": items}
    errors = model.validate(doc)
    if errors:
        raise StructureFileError(f"{name} could not be turned into a FormChem drawing: {errors[0]}.")
    return doc, {mid: data}, items


def open_file(path: str | Path) -> tuple[dict, dict[str, bytes], list[dict]]:
    p, data = read(path)
    return drawing(p.name, data)


def for_insert(path: str | Path) -> dict:
    p, data = read(path)
    doc, media, items = drawing(p.name, data)
    listed = doc["media"]
    urls = {mid: f"data:{listed[mid]['mime']};base64,{base64.b64encode(raw).decode('ascii')}" for mid, raw in media.items()}
    return {"name": p.name, "format": doc["meta"]["imported"]["format"], "document": doc, "media": urls, "keep_style": True,
            "structures": 0, "report": items, "warnings": [i["text"] for i in items if i.get("severity") != "info"]}


def _has_depth(block: str) -> bool:
    ctab, _ = io.sd_fields(block)
    mol = Chem.MolFromMolBlock(ctab, sanitize=False, removeHs=False)
    if mol is None or not mol.GetNumConformers():
        return False
    return any(abs(p[2]) > 1e-4 for p in mol.GetConformer().GetPositions())


def mdl_with_conformers(path: str | Path, bond_length: float, used: set[str]) -> SimpleNamespace | None:
    p = Path(path).expanduser()
    fmt = MDL_SUFFIXES.get(p.suffix.lower())
    if fmt is None:
        return None
    try:
        _, data = read(p)
    except StructureFileError:
        return None
    text = structure.decode(data)
    blocks = list(io.sd_records(text)) if fmt == "sdf" else [text]
    if not blocks or len(blocks) > molfile3d.MAX_RECORDS or not _has_depth(blocks[0]):
        return None
    frags: list[dict] = []
    notes: list[dict] = []
    kept = 0
    for n, block in enumerate(blocks, start=1):
        where = f"Record {n}" if len(blocks) > 1 else "The structure"
        try:
            got = molfile3d.record(block, where, bond_length, (72.0, 72.0), used)
        except Exception as exc:
            notes.append(warning("record_failed", f"{where} could not be read: {exc}"))
            continue
        frags.append(got["fragment"])
        notes.extend(got["warnings"])
        kept += 1 if got["three_d"] else 0
    if not frags:
        return None
    notes.append({"code": "conformers_kept", "severity": "info", "count": kept,
                  "text": f"The file's 3D coordinates were kept as the conformer of {kept} structure{'' if kept == 1 else 's'}; Build 3D is not needed to view them."})
    return SimpleNamespace(fragments=frags, warnings=notes, objects=None, reaction=None)
