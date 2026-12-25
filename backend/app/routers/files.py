import asyncio
import base64
import binascii
import os
from pathlib import Path

from fastapi import APIRouter, Body, Depends, HTTPException, Request

from app.core import files, window_key

router = APIRouter()

WRITE_LIMIT = 200 * 1024 * 1024
SUFFIXES = {
    ".svg", ".svgz", ".png", ".pdf", ".eps", ".ps",
    ".mol", ".mdl", ".sdf", ".sd", ".rxn", ".rdf", ".rd",
    ".smi", ".smiles", ".cxsmi", ".cxsmiles", ".sma", ".smarts", ".inchi", ".key",
    ".cml", ".cdxml", ".cdx", ".helm", ".xyz", ".mol2", ".pdb", ".ent", ".cif", ".mmcif", ".glb",
    ".txt", ".csv", ".tsv", ".json", ".jdx", ".dx", ".jcamp",
}


def _guard(request: Request) -> None:
    window_key.require(request)


def _inside(path: Path, folder: Path) -> bool:
    try:
        path.relative_to(folder)
        return True
    except ValueError:
        return False


def _target(raw: object, picked: bool) -> Path:
    if not isinstance(raw, str) or not raw.strip():
        raise HTTPException(400, "Give the absolute path of the file to write.")
    given = Path(raw.strip()).expanduser()
    if not given.is_absolute():
        raise HTTPException(400, "Give the absolute path of the file to write.")
    target = Path(os.path.realpath(given))
    if target.suffix.lower() not in SUFFIXES:
        raise HTTPException(400, f"FormChem does not write {target.suffix} files." if target.suffix else "FormChem does not write files without an extension.")
    if target.is_dir():
        raise HTTPException(400, f"{target} is a folder.")
    if not target.parent.is_dir():
        raise HTTPException(400, f"The folder {target.parent} does not exist.")
    if not picked and not _inside(target, Path(os.path.realpath(Path.home()))):
        raise HTTPException(403, "FormChem writes outside your home folder only where you chose the place in a save dialog.")
    return target


def _payload(body: dict) -> bytes:
    if isinstance(body.get("text"), str):
        return body["text"].encode("utf-8")
    raw = body.get("base64")
    if not isinstance(raw, str):
        raise HTTPException(400, "Send the file as text or as base64.")
    try:
        return base64.b64decode(raw, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(400, "The base64 data is not valid.")


@router.post("/api/files/taken", dependencies=[Depends(_guard)])
async def taken_files(body: dict = Body(...)) -> dict:
    paths = body.get("paths")
    if not isinstance(paths, list) or not all(isinstance(p, str) for p in paths):
        raise HTTPException(400, "Give the absolute path of the file to write.")
    return {"taken": [p for p in paths if _target(p, body.get("picked") is True).exists()]}


@router.post("/api/files/write", dependencies=[Depends(_guard)])
async def write_file(body: dict = Body(...)) -> dict:
    target = _target(body.get("path"), body.get("picked") is True)
    data = _payload(body)
    if len(data) > WRITE_LIMIT:
        raise HTTPException(413, f"The file is larger than {WRITE_LIMIT // (1024 * 1024)} MB.")
    if body.get("exists") == "number":
        target = files.free_name(target.parent, target.name)
    try:
        written = await asyncio.to_thread(files.write_atomic, target, data)
    except OSError as exc:
        raise HTTPException(400, f"Could not write {target.name}: {exc.strerror or exc}")
    return {"path": str(written), "bytes": len(data)}
