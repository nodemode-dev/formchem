import asyncio
import base64
import binascii
import copy
import math
from pathlib import Path
from urllib.parse import quote

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request, Response
from fastapi.responses import JSONResponse
from starlette.datastructures import UploadFile as StarletteUpload

from app.core import window_key
from app.services import model as docmodel
from app.services import ops as opsmod
from app.services.store import STORE, StoreError
from app.services.three_d import (ENGINE, GRADIENT, MAX_ITERS, SEED, ThreeDError, build, conformers, crystal, export, fetch, ligand, measure,
                                  method_of, minimise, molecule, readers, rectify, rotate, scan, stale, structure, surface, terms, variants)

router = APIRouter()
UPLOAD_LIMIT = 50 * 1024 * 1024


def _guard(request: Request) -> None:
    window_key.require(request)


GUARD = [Depends(_guard)]


def _failed(exc: ThreeDError) -> HTTPException:
    return HTTPException(exc.status, str(exc))


def _snapshot(doc_id: str) -> tuple[object, dict]:
    try:
        s = STORE.get(doc_id)
    except KeyError:
        raise HTTPException(404, f"No open drawing has the id {doc_id}.")
    with s.lock:
        return s, copy.deepcopy(s.doc)


def _client(body: dict) -> str | None:
    found = body.get("client")
    return found if isinstance(found, str) and found else None


def _origin(body: dict) -> str:
    return body.get("origin") if body.get("origin") in ("user", "system") else "user"


class AgentCall:
    def __init__(self, name: str):
        self.name = name or "agent"


def _agent(body: dict) -> str | None:
    found = body.get("_agent")
    return found.name if isinstance(found, AgentCall) else None


def _number(body: dict, key: str, default: float, low: float, high: float, integer: bool = False) -> float | int:
    value = body.get(key)
    if value is None:
        value = default
    if isinstance(value, str):
        try:
            value = float(value)
        except ValueError:
            value = None
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or not low <= value <= high:
        raise HTTPException(422, f"{key} must be a number from {low} to {high}")
    if integer:
        if int(value) != value:
            raise HTTPException(422, f"{key} must be a whole number")
        return int(value)
    return float(value)


def _method(body: dict) -> str:
    try:
        return method_of(body.get("method"))
    except ThreeDError as exc:
        raise _failed(exc)


def _fragment(doc: dict, oid: object) -> dict:
    try:
        return molecule.find_fragment(doc, oid)
    except ThreeDError as exc:
        raise _failed(exc)


async def _run(fn, *args):
    try:
        return await asyncio.to_thread(fn, *args)
    except ThreeDError as exc:
        raise _failed(exc)


def _unchanged(doc_id: str, fid: str, before: tuple) -> None:
    try:
        s = STORE.get(doc_id)
    except KeyError:
        raise HTTPException(404, f"The drawing {doc_id} was closed.")
    with s.lock:
        frag = (s.doc.get("objects") or {}).get(fid)
        same = isinstance(frag, dict) and stale.signature(frag) == before
    if not same:
        raise HTTPException(409, "The structure changed while 3D was being computed; run the command again.")


async def commit(doc_id: str, label: str, ops: list[dict], body: dict, rev: int, guard: tuple[str, tuple] | None = None) -> dict:
    if not ops:
        return {"changed": False, "tx": None, "rev": rev}
    if guard is not None:
        _unchanged(doc_id, *guard)
    agent = _agent(body)
    try:
        result = await STORE.apply(doc_id, {"label": label, "ops": ops}, "agent" if agent else _origin(body), agent=agent, client=_client(body))
    except opsmod.OpError as exc:
        raise HTTPException(409, {"message": str(exc), "errors": exc.errors})
    except KeyError:
        raise HTTPException(404, f"The drawing {doc_id} was closed.")
    return {"changed": True, "tx": result["tx"], "rev": result["rev"]}


def _replace_ops(fid: str, records: list[dict], active: str | None) -> list[dict]:
    ops = [{"op": "set", "path": ["objects", fid, "conformers"], "value": records}]
    if active:
        ops.append({"op": "set", "path": ["objects", fid, "conformer"], "value": active})
    return ops


def _brief(rec: dict) -> dict:
    return {k: rec.get(k) for k in ("id", "energy", "method", "converged")}


@router.post("/api/documents/{doc_id}/3d/build", dependencies=GUARD)
async def build_3d(doc_id: str, body: dict = Body(...)) -> dict:
    s, doc = _snapshot(doc_id)
    frag = _fragment(doc, body.get("object"))
    method = _method(body)
    seed = _number(body, "seed", SEED, 0, 2 ** 31 - 1, True)
    max_iters = _number(body, "max_iters", MAX_ITERS, 1, 100000, True)
    gradient = _number(body, "gradient", GRADIENT, 1e-6, 10)
    out = await _run(build.build, frag, molecule.expansions_of(doc), body.get("minimise", True) is not False, method, seed, max_iters, gradient)
    rec = out["conformer"]
    done = await commit(doc_id, "Build 3D", _replace_ops(frag["id"], [rec], rec["id"]), body, s.rev, (frag["id"], stale.signature(frag)))
    return {**done, "conformer": _brief(rec), "report": out["report"]}


@router.post("/api/documents/{doc_id}/3d/conformers", dependencies=GUARD)
async def conformers_3d(doc_id: str, body: dict = Body(...)) -> dict:
    s, doc = _snapshot(doc_id)
    frag = _fragment(doc, body.get("object"))
    method = _method(body)
    args = (frag, molecule.expansions_of(doc), _number(body, "n", 50, 1, conformers.MAX_N, True), _number(body, "window", 10.0, 0, 1000),
            _number(body, "keep", 10, 1, conformers.MAX_KEEP, True), _number(body, "rmsd", 0.5, 0, 5), method,
            _number(body, "seed", SEED, 0, 2 ** 31 - 1, True), _number(body, "max_iters", MAX_ITERS, 1, 100000, True),
            _number(body, "threads", conformers.default_threads(), 1, conformers.MAX_THREADS, True))
    job = body.get("job") if isinstance(body.get("job"), str) and body.get("job") else None
    cancel = conformers.start_job(job)
    try:
        out = await _run(conformers.search, *args, cancel)
    finally:
        conformers.finish_job(job)
    records = out["conformers"]
    active = records[0]["id"] if records else None
    done = await commit(doc_id, "Conformers", _replace_ops(frag["id"], records, active), body, s.rev, (frag["id"], stale.signature(frag)))
    return {**done, "conformers": out["table"], "active": active, "report": out["report"]}


@router.post("/api/3d/cancel", dependencies=GUARD)
async def cancel_3d(body: dict = Body(...)) -> dict:
    job = body.get("job")
    if not isinstance(job, str) or not job:
        raise HTTPException(422, "job must be the id the conformer search was started with")
    return {"job": job, "cancelled": conformers.cancel_job(job)}


@router.post("/api/documents/{doc_id}/3d/active", dependencies=GUARD)
async def active_3d(doc_id: str, body: dict = Body(...)) -> dict:
    s, doc = _snapshot(doc_id)
    frag = _fragment(doc, body.get("object"))
    cid = body.get("conformer")
    if not isinstance(cid, str) or not any(isinstance(c, dict) and c.get("id") == cid for c in frag.get("conformers") or []):
        raise HTTPException(404, f"{frag['id']} has no conformer {cid}.")
    if frag.get("conformer") == cid:
        return {"changed": False, "tx": None, "rev": s.rev}
    return await commit(doc_id, "Show conformer", [{"op": "set", "path": ["objects", frag["id"], "conformer"], "value": cid}], body, s.rev)


def _atom_list(body: dict, key: str) -> list[str] | None:
    value = body.get(key)
    if value is None:
        return None
    if not isinstance(value, list) or not all(isinstance(a, str) and a for a in value):
        raise HTTPException(422, f"{key} must be a list of atom ids")
    return value


@router.post("/api/documents/{doc_id}/3d/minimise", dependencies=GUARD)
async def minimise_3d(doc_id: str, body: dict = Body(...)) -> dict:
    s, doc = _snapshot(doc_id)
    frag = _fragment(doc, body.get("object"))
    cid = body.get("conformer") if isinstance(body.get("conformer"), str) else None
    only, fixed = _atom_list(body, "only"), _atom_list(body, "fixed")
    out = await _run(minimise.minimise_conformer, frag, molecule.expansions_of(doc), cid, _method(body),
                     _number(body, "max_iters", MAX_ITERS, 1, 100000, True), _number(body, "gradient", GRADIENT, 1e-6, 10),
                     only, fixed, body.get("constraints"))
    rec = out["conformer"]
    if out["replace"]:
        ops = [{"op": "set", "path": ["objects", frag["id"], "conformers", {"id": rec["id"]}], "value": rec}]
    else:
        ops = _replace_ops(frag["id"], [rec], rec["id"])
    done = await commit(doc_id, "Minimise", ops, body, s.rev, (frag["id"], stale.signature(frag)))
    return {**done, "conformer": _brief(rec), "report": out["report"]}


@router.post("/api/documents/{doc_id}/3d/rectify", dependencies=GUARD)
async def rectify_3d(doc_id: str, body: dict = Body(...)) -> dict:
    s, doc = _snapshot(doc_id)
    frag = _fragment(doc, body.get("object"))
    cid = body.get("conformer") if isinstance(body.get("conformer"), str) else None
    out = await _run(rectify.rectify, frag, molecule.expansions_of(doc), cid, _method(body))
    rec = out["conformer"]
    ops = [{"op": "set", "path": ["objects", frag["id"], "conformers", {"id": rec["id"]}], "value": rec}]
    done = await commit(doc_id, "Repair Hydrogens", ops, body, s.rev, (frag["id"], stale.signature(frag)))
    return {**done, "conformer": _brief(rec), "report": out["report"]}


@router.post("/api/documents/{doc_id}/3d/rotate", dependencies=GUARD)
async def rotate_3d(doc_id: str, body: dict = Body(...)) -> dict:
    s, doc = _snapshot(doc_id)
    frag = _fragment(doc, body.get("object"))
    atoms = _atom_list(body, "atoms") or []
    cid = body.get("conformer") if isinstance(body.get("conformer"), str) else None
    angle = _number(body, "angle", 0.0, -360, 360) if body.get("angle") is not None else None
    value = _number(body, "value", 0.0, -180, 180) if body.get("value") is not None else None
    side = body.get("side") if isinstance(body.get("side"), str) else "smaller"
    out = await _run(rotate.rotate, frag, molecule.expansions_of(doc), atoms, angle, value, side, cid, _method(body))
    rec = out["conformer"]
    ops = [{"op": "set", "path": ["objects", frag["id"], "conformers", {"id": rec["id"]}], "value": rec}]
    done = await commit(doc_id, "Rotate Bond", ops, body, s.rev, (frag["id"], stale.signature(frag)))
    return {**done, "conformer": _brief(rec), "report": out["report"]}


@router.post("/api/documents/{doc_id}/3d/scan", dependencies=GUARD)
async def scan_3d(doc_id: str, body: dict = Body(...)) -> dict:
    s, doc = _snapshot(doc_id)
    frag = _fragment(doc, body.get("object"))
    atoms = body.get("atoms")
    if not isinstance(atoms, list) or not all(isinstance(a, str) for a in atoms):
        raise HTTPException(422, "atoms must be a list of four atom ids")
    store = body.get("store") is True
    cid = body.get("conformer") if isinstance(body.get("conformer"), str) else None
    out = await _run(scan.run, frag, molecule.expansions_of(doc), atoms, _number(body, "start", -180.0, -360, 360),
                     _number(body, "end", 180.0, -360, 360), _number(body, "step", 10.0, 0.1, 360), _method(body), cid, store,
                     _number(body, "max_iters", scan.SCAN_ITERS, 1, 100000, True), body.get("relaxed") is not False)
    records = out.pop("conformers", None)
    active = out.pop("active", None)
    if not store:
        return {**out, "changed": False, "tx": None, "rev": s.rev}
    done = await commit(doc_id, "Dihedral scan", _replace_ops(frag["id"], records or [], active), body, s.rev, (frag["id"], stale.signature(frag)))
    return {**out, **done, "active": active}


def _ids(text: str | None) -> list[str]:
    return [a.strip() for a in (text or "").split(",") if a.strip()]


@router.get("/api/documents/{doc_id}/3d/measure")
def measure_3d(doc_id: str, object: str, atoms: str, conformer: str | None = None) -> dict:
    _, doc = _snapshot(doc_id)
    frag = _fragment(doc, object)
    try:
        return measure.measure(molecule.find_conformer(frag, conformer), _ids(atoms))
    except ThreeDError as exc:
        raise _failed(exc)


@router.get("/api/documents/{doc_id}/3d/energy")
async def energy_3d(doc_id: str, object: str, conformer: str | None = None, method: str | None = None) -> dict:
    _, doc = _snapshot(doc_id)
    frag = _fragment(doc, object)
    return await _run(terms.conformer_terms, frag, molecule.expansions_of(doc), conformer, _method({"method": method}))


@router.get("/api/elements")
def elements() -> dict:
    from rdkit import Chem
    table = Chem.GetPeriodicTable()
    out = []
    for z in range(1, 119):
        iso = [{"mass_number": m, "mass": round(table.GetMassForIsotope(z, m), 7), "abundance": table.GetAbundanceForIsotope(z, m)}
               for m in range(z, 3 * z + 12) if table.GetAbundanceForIsotope(z, m) > 0]
        out.append({"z": z, "symbol": table.GetElementSymbol(z), "weight": table.GetAtomicWeight(z), "covalent": table.GetRcovalent(z),
                    "vdw": table.GetRvdw(z), "isotopes": iso})
    return {"elements": out, "engine": ENGINE, "source": "RDKit periodic table"}


@router.get("/api/3d/solvents")
def solvents_3d() -> dict:
    return {"solvents": surface.solvents(), "method": surface.SOLVENT_METHOD, "resolutions": list(surface.RESOLUTIONS)}


@router.get("/api/documents/{doc_id}/3d/surface")
async def surface_3d(doc_id: str, object: str, conformer: str | None = None, probe: float | None = None, resolution: str = "medium",
                     solvent: str | None = None) -> dict:
    _, doc = _snapshot(doc_id)
    frag = _fragment(doc, object)
    return await _run(surface.metrics, frag, molecule.expansions_of(doc), conformer, probe, resolution, solvent or None)


@router.get("/api/documents/{doc_id}/3d/charges")
async def charges_3d(doc_id: str, object: str, kind: str = "gasteiger") -> dict:
    _, doc = _snapshot(doc_id)
    frag = _fragment(doc, object)
    return await _run(measure.charges, frag, molecule.expansions_of(doc), kind)


@router.get("/api/documents/{doc_id}/3d/molblock")
async def molblock_3d(doc_id: str, object: str, conformer: str | None = None, format: str = "mol",
                      as_: str = Query("json", alias="as")) -> Response:
    _, doc = _snapshot(doc_id)
    frag = _fragment(doc, object)
    out = await _run(export.write, frag, molecule.expansions_of(doc), format, conformer)
    if as_ == "file":
        headers = {"content-disposition": f"attachment; filename=\"{out['filename']}\"; filename*=UTF-8''{quote(out['filename'])}",
                   "x-content-type-options": "nosniff"}
        return Response(out["text"].encode("utf-8"), media_type=f"{out['mime']}; charset=utf-8", headers=headers)
    return JSONResponse({k: v for k, v in out.items() if k != "mime"} | {"engine": ENGINE})


async def _payload(request: Request) -> tuple[bytes, str, dict]:
    if request.headers.get("content-type", "").startswith("multipart/"):
        form = await request.form()
        found = [v for v in form.getlist("file") if isinstance(v, StarletteUpload)]
        if not found:
            raise HTTPException(400, "Send the structure file as a multipart field named file.")
        data = await found[0].read(UPLOAD_LIMIT + 1)
        fields = {k: v for k, v in form.items() if isinstance(v, str)}
        name = Path(found[0].filename or "").name
    else:
        try:
            fields = await request.json()
        except ValueError:
            raise HTTPException(422, "Send JSON with text or base64, or a multipart file.")
        if not isinstance(fields, dict):
            raise HTTPException(422, "Send JSON with text or base64, or a multipart file.")
        packed, text = fields.get("base64"), fields.get("text")
        if isinstance(packed, str) and packed:
            if len(packed) > UPLOAD_LIMIT * 4 // 3 + 4:
                raise HTTPException(413, "The file is too large.")
            try:
                data = base64.b64decode(packed, validate=True)
            except (ValueError, binascii.Error):
                raise HTTPException(422, "base64 is not valid base64")
        elif isinstance(text, str) and text.strip():
            data = text.encode("utf-8")
        else:
            raise HTTPException(422, "text or base64 is required")
        name = Path(fields.get("name")).name if isinstance(fields.get("name"), str) else ""
    if len(data) > UPLOAD_LIMIT:
        raise HTTPException(413, f"The file is larger than {UPLOAD_LIMIT // (1024 * 1024)} MB.")
    return data, name, fields


def _text_field(fields: dict, key: str) -> str | None:
    value = fields.get(key)
    return value.strip() if isinstance(value, str) and value.strip() else None


def _truthy(value: object) -> bool:
    return value is True or (isinstance(value, str) and value.strip().lower() in ("1", "true", "yes"))


def _page(doc: dict, wanted: object, near: str | None = None) -> str:
    pages = [p for p in doc.get("pages") or [] if isinstance(p, dict)]
    if isinstance(wanted, str) and wanted:
        if not any(p.get("id") == wanted for p in pages):
            raise HTTPException(404, f"The drawing has no page {wanted}.")
        return wanted
    if near:
        found = docmodel.page_of(doc, near)
        if found is not None:
            return found["id"]
    return pages[0]["id"]


def _place_ops(doc: dict, page: str, objects: list[dict], media: tuple[str, dict] | None = None) -> list[dict]:
    ops: list[dict] = []
    if media is not None:
        if isinstance(doc.get("media"), dict):
            ops.append({"op": "set", "path": ["media", media[0]], "value": media[1]})
        else:
            ops.append({"op": "set", "path": ["media"], "value": {media[0]: media[1]}})
    for obj in objects:
        ops.append({"op": "set", "path": ["objects", obj["id"]], "value": obj})
        ops.append({"op": "ins", "path": ["pages", {"id": page}, "order"], "value": obj["id"]})
    return ops


def _public(out: dict) -> dict:
    keep = {k: v for k, v in out.items() if k not in ("structure", "molecules")}
    if "molecules" in out:
        keep["molecules"] = [{k: m[k] for k in ("name", "fragment", "three_d", "warnings")} for m in out["molecules"]]
    return keep


@router.post("/api/3d/parse", dependencies=GUARD)
async def parse_3d(request: Request) -> dict:
    data, name, fields = await _payload(request)
    return _public(await _run(readers.read, data, name, _text_field(fields, "format")))


@router.post("/api/documents/{doc_id}/3d/open", dependencies=GUARD)
async def open_3d(doc_id: str, request: Request) -> dict:
    _snapshot(doc_id)
    data, name, fields = await _payload(request)
    return await open_bytes(doc_id, data, name, fields)


async def open_bytes(doc_id: str, data: bytes, name: str, fields: dict) -> dict:
    s, doc = _snapshot(doc_id)
    x, y = _number(fields, "x", 72.0, -1e6, 1e6), _number(fields, "y", 72.0, -1e6, 1e6)
    page = _page(doc, fields.get("page"))
    style = docmodel.resolve_style(doc)
    out = await _run(readers.read, data, name, _text_field(fields, "format"), float(style["bond_length"]), (x, y), readers.used_ids(doc))
    fmt = out["format"]
    mode = _text_field(fields, "as") or ("fragment" if fmt in ("sdf", "mol") else "model")
    if mode not in ("model", "fragment"):
        raise HTTPException(422, "as must be model or fragment")
    if mode == "fragment":
        if fmt not in ("sdf", "mol"):
            raise HTTPException(422, "Only SDF and MOL files open as structures; PDB and mmCIF open as a 3D model.")
        frags = [m["fragment"] for m in out["molecules"] if m["fragment"]]
        done = await commit(doc_id, "Open 3D structure", _place_ops(doc, page, frags), fields, s.rev)
        return {**done, "format": fmt, "fragments": [f["id"] for f in frags], "summary": out["summary"],
                "warnings": out["summary"]["warnings"], "engine": ENGINE}
    kept = STORE.add_file_media(doc_id, data, name or f"structure.{fmt}", structure.MIMES[fmt])
    obj = readers.model_object(kept["id"], fmt, out["summary"], x, y)
    answer = {**_public(out), "id": kept["id"], "media": kept["media"], "object": obj}
    if not _truthy(fields.get("place")):
        return {**answer, "changed": False, "tx": None, "rev": s.rev}
    done = await commit(doc_id, "Open 3D structure", _place_ops(doc, page, [obj], (kept["id"], kept["media"])), fields, s.rev)
    return {**answer, **done}


def _media_source(doc_id: str, doc: dict, oid: object, mid: object) -> tuple[bytes, str, str | None, str | None]:
    fmt, near = None, None
    if isinstance(oid, str) and oid:
        obj = (doc.get("objects") or {}).get(oid)
        if not isinstance(obj, dict) or obj.get("kind") != "model3d":
            raise HTTPException(404, f"The drawing has no 3D model {oid}.")
        source = obj.get("source") if isinstance(obj.get("source"), dict) else {}
        mid, fmt, near = source.get("media"), source.get("format"), oid
        if not isinstance(mid, str):
            raise HTTPException(422, f"{oid} shows a structure on the page, not a file.")
    if not isinstance(mid, str) or not mid:
        raise HTTPException(422, "Name the 3D model (object) or its media file (media).")
    try:
        data, _ = STORE.media_bytes(doc_id, mid)
    except StoreError as exc:
        raise HTTPException(404, str(exc))
    entry = (doc.get("media") or {}).get(mid) if isinstance(doc.get("media"), dict) else None
    name = entry.get("name") if isinstance(entry, dict) and isinstance(entry.get("name"), str) else ""
    return data, name, fmt if isinstance(fmt, str) else None, near


@router.get("/api/documents/{doc_id}/3d/structure")
async def structure_3d(doc_id: str, object: str) -> dict:
    _, doc = _snapshot(doc_id)
    obj = (doc.get("objects") or {}).get(object)
    if isinstance(obj, dict) and obj.get("kind") == "fragment":
        return {"format": "fragment", "atoms": len(obj.get("atoms") or {}), "conformers": len(obj.get("conformers") or []),
                "conformer": obj.get("conformer")}
    if isinstance(obj, dict) and obj.get("kind") == "model3d" and isinstance((obj.get("source") or {}).get("fragment"), str):
        frag = (doc.get("objects") or {}).get(obj["source"]["fragment"])
        return {"format": "fragment", "fragment": obj["source"]["fragment"],
                "atoms": len((frag or {}).get("atoms") or {}), "conformers": len((frag or {}).get("conformers") or [])}
    data, name, fmt, _ = _media_source(doc_id, doc, object, None)
    out = await _run(readers.read, data, name, fmt)
    return {**_public(out), "media": obj["source"]["media"]}


@router.get("/api/documents/{doc_id}/3d/variant")
async def variant_3d(doc_id: str, object: str, altloc: str | None = None, assembly: str | None = None) -> dict:
    _, doc = _snapshot(doc_id)
    data, name, fmt, _ = _media_source(doc_id, doc, object, None)
    fmt = fmt or structure.detect(data, name)
    if fmt not in ("pdb", "cif"):
        raise HTTPException(422, "Alternate locations and assemblies apply to PDB and mmCIF models.")
    return await _run(variants.variant, structure.decode(data), fmt, altloc or None, assembly or None)


@router.post("/api/documents/{doc_id}/3d/fetch", dependencies=GUARD)
async def fetch_3d(doc_id: str, body: dict = Body(...)) -> dict:
    _snapshot(doc_id)
    if body.get("consent") is not True:
        raise HTTPException(428, f"Downloading sends the identifier to {fetch.ARCHIVE}; ask the person and send consent true.")
    fmt = body.get("format") if body.get("format") in fetch.FORMATS else "cif"
    try:
        code = fetch.check_code(body.get("id"))
    except ThreeDError as exc:
        raise _failed(exc)
    data, name, url = await _run(fetch.download, code, fmt)
    fields = {k: body[k] for k in ("x", "y", "page", "client", "origin", "_agent") if k in body}
    out = await open_bytes(doc_id, data, name, {**fields, "place": body.get("place", True), "format": fmt, "as": "model"})
    return {**out, "source": {"archive": fetch.ARCHIVE, "url": url, "id": code}}


def _cells(text: str | None) -> tuple[int, int, int]:
    parts = (text or "1,1,1").split(",")
    try:
        found = tuple(int(p) for p in parts)
    except ValueError:
        raise HTTPException(422, "cells must be three whole numbers such as 1,1,1")
    if len(found) != 3:
        raise HTTPException(422, "cells must be three whole numbers such as 1,1,1")
    return found


@router.get("/api/documents/{doc_id}/3d/crystal")
async def crystal_3d(doc_id: str, object: str, cells: str | None = None, hide: str | None = None) -> dict:
    _, doc = _snapshot(doc_id)
    data, _, _, _ = _media_source(doc_id, doc, object, None)
    text = structure.decode(data)
    if not crystal.is_small_molecule(text):
        raise HTTPException(422, "This model is not a small-molecule CIF (no fractional coordinates).")
    try:
        hidden = {int(p) for p in (hide or "").split(",") if p.strip()}
    except ValueError:
        raise HTTPException(422, "hide must be disorder part numbers such as 2")
    return await _run(crystal.pack, text, _cells(cells), hidden)


@router.post("/api/documents/{doc_id}/3d/extract-ligand", dependencies=GUARD)
async def extract_ligand(doc_id: str, body: dict = Body(...)) -> dict:
    s, doc = _snapshot(doc_id)
    data, name, fmt, near = _media_source(doc_id, doc, body.get("object"), body.get("media"))
    page = _page(doc, body.get("page"), near)
    x, y = _number(body, "x", 72.0, -1e6, 1e6), _number(body, "y", 72.0, -1e6, 1e6)
    style = docmodel.resolve_style(doc)
    want = body.get("ligand") if isinstance(body.get("ligand"), str) else ""

    def work() -> dict:
        found = readers.read(data, name, fmt)
        if "structure" not in found:
            raise ThreeDError("Ligands are extracted from PDB and mmCIF files; this model is an SDF or MOL file.")
        return ligand.extract(found["structure"], want, float(style["bond_length"]), (x, y), readers.used_ids(doc))

    out = await _run(work)
    frag = out["fragment"]
    done = await commit(doc_id, "Extract ligand", _place_ops(doc, page, [frag]), body, s.rev)
    return {**done, "fragment": frag["id"], "ligand": out["ligand"], "bonds": out["bonds"], "smiles": out["smiles"],
            "warnings": out["warnings"], "engine": out["engine"]}
