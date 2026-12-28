import asyncio
import copy
import json
import tempfile
from pathlib import Path
from urllib.parse import quote

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request, Response
from fastapi.responses import JSONResponse
from starlette.datastructures import UploadFile as StarletteUpload

from app.core import config, files, window_key
from app.routers import chem as chem_router
from app.routers.live import HANDLERS
from app.services import importers, package
from app.services import embedded_source
from app.services.chem import writers
from app.services import ops as opsmod
from app.services.hub import Client
from app.services.store import STORE, StoreError, WouldOverwrite

router = APIRouter()
IMPORTS = "Imports"
UPLOAD_LIMIT = 50 * 1024 * 1024


def _guard(request: Request) -> None:
    window_key.require(request)


GUARD = [Depends(_guard)]


def _session(doc_id: str):
    try:
        return STORE.get(doc_id)
    except KeyError:
        raise HTTPException(404, f"No open drawing has the id {doc_id}.")


def _rejected(exc: opsmod.OpError) -> HTTPException:
    return HTTPException(409, {"message": str(exc), "errors": exc.errors})


def _client(body: dict) -> str | None:
    found = body.get("client")
    return found if isinstance(found, str) and found else None


@router.get("/api/documents")
def list_documents() -> dict:
    return {"documents": STORE.listing()}


@router.get("/api/documents/recovery")
def recovery() -> dict:
    items = STORE.recovery()
    return {"recovery": items, "count": len(items)}


@router.post("/api/documents/recovery/{doc_id}", dependencies=GUARD)
async def recover(doc_id: str) -> dict:
    try:
        return await STORE.recover(doc_id)
    except StoreError as exc:
        raise HTTPException(404, str(exc))


@router.post("/api/documents/recovery/{slot}/discard", dependencies=GUARD)
async def discard_recovery(slot: str) -> dict:
    try:
        return await STORE.discard_recovery(slot)
    except StoreError as exc:
        raise HTTPException(409, str(exc))


@router.post("/api/documents/new", dependencies=GUARD)
async def new_document(body: dict = Body(default={})) -> dict:
    title = body.get("title") if isinstance(body.get("title"), str) else None
    preset = body.get("preset") if isinstance(body.get("preset"), str) else "journal-1996"
    style = body.get("style") if isinstance(body.get("style"), dict) else None
    return await STORE.new(title, preset, style)


@router.post("/api/documents/open", dependencies=GUARD)
async def open_document(body: dict = Body(...)) -> dict:
    path = body.get("path")
    if not isinstance(path, str) or not path.strip():
        raise HTTPException(400, "Give the absolute path of the file to open.")
    try:
        return await STORE.open(path.strip(), ask=body.get("ask") is True)
    except StoreError as exc:
        raise HTTPException(400, str(exc))


@router.post("/api/documents/upload", dependencies=GUARD)
async def upload_document(request: Request) -> dict:
    form = await request.form()
    found = [v for key in ("file", "files") for v in form.getlist(key) if isinstance(v, StarletteUpload)]
    if not found:
        raise HTTPException(400, "Send the drawing as a multipart field named file.")
    upload = found[0]
    name = files.safe_name(Path(upload.filename or "").name, "Imported")
    suffix = Path(name).suffix.lower()
    if suffix != package.EXT and not importers.can_import(name) and not embedded_source.can_open(name):
        raise HTTPException(400, f"FormChem cannot open {suffix or 'this kind of'} files.")
    data = await upload.read(UPLOAD_LIMIT + 1)
    if len(data) > UPLOAD_LIMIT:
        raise HTTPException(413, f"{name} is larger than {UPLOAD_LIMIT // (1024 * 1024)} MB.")
    folder = config.data_dir() / IMPORTS
    target = files.free_name(folder, name)
    await asyncio.to_thread(files.write_atomic, target, data)
    try:
        info = await STORE.open(str(target))
    except StoreError as exc:
        files.remove_quietly(target)
        raise HTTPException(400, str(exc))
    return {**info, "uploaded": str(target)}


def _insert_number(value: object, low: float, high: float, what: str) -> float | None:
    if value is None or value == "":
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise HTTPException(422, f"{what} must be a number from {low:g} to {high:g}.")
    if not low <= number <= high:
        raise HTTPException(422, f"{what} must be a number from {low:g} to {high:g}.")
    return number


async def _read_for_insert(path: Path, bond_length: float | None, limit: float | None) -> dict:
    try:
        return await asyncio.to_thread(importers.read_for_insert, path, bond_length, int(limit or importers.INSERT_LIMIT))
    except (importers.ImportFailed, ValueError, OSError) as exc:
        raise HTTPException(400, str(exc))


@router.post("/api/documents/import", dependencies=GUARD)
async def import_for_insert(request: Request) -> dict:
    query = request.query_params
    if request.headers.get("content-type", "").startswith("multipart/"):
        bond_length = _insert_number(query.get("bond_length"), 1, 500, "bond_length")
        limit = _insert_number(query.get("limit"), 1, importers.INSERT_MAX, "limit")
        form = await request.form()
        found = [v for key in ("file", "files") for v in form.getlist(key) if isinstance(v, StarletteUpload)]
        if not found:
            raise HTTPException(400, "Send the file as a multipart field named file, or its path as JSON.")
        name = files.safe_name(Path(found[0].filename or "").name, "Imported")
        if not importers.can_insert(name):
            raise HTTPException(400, f"FormChem cannot import {Path(name).suffix or 'this kind of'} files.")
        data = await found[0].read(UPLOAD_LIMIT + 1)
        if len(data) > UPLOAD_LIMIT:
            raise HTTPException(413, f"{name} is larger than {UPLOAD_LIMIT // (1024 * 1024)} MB.")
        with tempfile.TemporaryDirectory(prefix="formchem-import-") as folder:
            target = Path(folder) / name
            await asyncio.to_thread(target.write_bytes, data)
            return await _read_for_insert(target, bond_length, limit)
    try:
        body = await request.json()
    except ValueError:
        raise HTTPException(400, "Send the file as a multipart field named file, or its path as JSON.")
    if not isinstance(body, dict):
        raise HTTPException(400, "Send the path of the file as JSON: {\"path\": \"...\"}.")
    bond_length = _insert_number(body.get("bond_length", query.get("bond_length")), 1, 500, "bond_length")
    limit = _insert_number(body.get("limit", query.get("limit")), 1, importers.INSERT_MAX, "limit")
    raw = body.get("path")
    if not isinstance(raw, str) or not raw.strip():
        raise HTTPException(400, "Give the absolute path of the file to import.")
    p = Path(raw.strip()).expanduser()
    if not p.is_absolute():
        raise HTTPException(400, "Give the absolute path of the file to import.")
    if not importers.can_insert(p):
        raise HTTPException(400, f"FormChem cannot import {p.suffix or 'this kind of'} files.")
    if not p.is_file():
        raise HTTPException(400, f"{p} does not exist.")
    if p.stat().st_size > UPLOAD_LIMIT:
        raise HTTPException(413, f"{p.name} is larger than {UPLOAD_LIMIT // (1024 * 1024)} MB.")
    return await _read_for_insert(p.resolve(), bond_length, limit)


@router.get("/api/documents/{doc_id}")
async def get_document(doc_id: str) -> dict:
    _session(doc_id)
    out = STORE.snapshot(doc_id)
    if "derived" not in out:
        try:
            derived = await asyncio.to_thread(STORE.derive_now, doc_id)
        except Exception:
            derived = None
        if derived is not None and derived.get("rev") == out["rev"]:
            out["derived"] = derived
    return out


@router.post("/api/documents/{doc_id}/tx", dependencies=GUARD)
async def apply_tx(doc_id: str, body: dict = Body(...)) -> dict:
    _session(doc_id)
    origin = body.get("origin") if body.get("origin") in ("user", "system") else "user"
    try:
        return await STORE.apply(doc_id, body.get("tx"), origin, client=_client(body))
    except opsmod.OpError as exc:
        raise _rejected(exc)


@router.post("/api/documents/{doc_id}/undo", dependencies=GUARD)
async def undo(doc_id: str, body: dict = Body(default={})) -> dict:
    s = _session(doc_id)
    try:
        result = await STORE.undo(doc_id, _client(body))
    except opsmod.OpError as exc:
        raise _rejected(exc)
    return {"tx": result["tx"], "rev": result["rev"]} if result else {"nothing": True, "rev": s.rev}


@router.post("/api/documents/{doc_id}/redo", dependencies=GUARD)
async def redo(doc_id: str, body: dict = Body(default={})) -> dict:
    s = _session(doc_id)
    try:
        result = await STORE.redo(doc_id, _client(body))
    except opsmod.OpError as exc:
        raise _rejected(exc)
    return {"tx": result["tx"], "rev": result["rev"]} if result else {"nothing": True, "rev": s.rev}


@router.post("/api/documents/{doc_id}/save", dependencies=GUARD)
async def save(doc_id: str, body: dict = Body(default={})) -> dict:
    _session(doc_id)
    path = body.get("path") if isinstance(body.get("path"), str) and body.get("path").strip() else None
    name = body.get("name") if isinstance(body.get("name"), str) and body.get("name").strip() else None
    overwrite = body.get("overwrite") is True
    try:
        if body.get("copy") is True:
            return await STORE.save_copy(doc_id, path.strip() if path else None, name.strip() if name else None, overwrite)
        return await STORE.save(doc_id, path.strip() if path else None, name.strip() if name else None, overwrite=overwrite)
    except WouldOverwrite as exc:
        raise HTTPException(409, {"message": str(exc), "code": exc.code})
    except StoreError as exc:
        raise HTTPException(400, str(exc))


@router.post("/api/documents/{doc_id}/close", dependencies=GUARD)
async def close(doc_id: str) -> dict:
    _session(doc_id)
    return await STORE.close(doc_id)


@router.post("/api/documents/{doc_id}/media", dependencies=GUARD)
async def upload_media(doc_id: str, request: Request) -> dict:
    _session(doc_id)
    form = await request.form()
    found = [v for v in form.getlist("file") if isinstance(v, StarletteUpload)]
    if not found:
        raise HTTPException(400, "Send the picture as a multipart field named file.")
    data = await found[0].read(UPLOAD_LIMIT + 1)
    if len(data) > UPLOAD_LIMIT:
        raise HTTPException(413, f"The picture is larger than {UPLOAD_LIMIT // (1024 * 1024)} MB.")
    try:
        return STORE.add_media(doc_id, data, Path(found[0].filename or "").name)
    except StoreError as exc:
        raise HTTPException(415, str(exc))


@router.get("/api/documents/{doc_id}/media/{media_id}")
def get_media(doc_id: str, media_id: str) -> Response:
    _session(doc_id)
    try:
        data, mime = STORE.media_bytes(doc_id, media_id)
    except StoreError as exc:
        raise HTTPException(404, str(exc))
    return Response(data, media_type=mime, headers={"cache-control": "private, max-age=31536000, immutable", "x-content-type-options": "nosniff",
                                                    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'"})


REPORT_HEADER_LIMIT = 8192


def _report_header(items: list[dict]) -> str:
    keep = list(items)
    while keep:
        text = quote(json.dumps(keep, separators=(",", ":")))
        if len(text) <= REPORT_HEADER_LIMIT:
            return text
        keep = keep[: max(0, len(keep) // 2)]
    more = {"code": "report_truncated", "count": len(items), "text": f"{len(items)} report items; ask with as=json for all of them.", "severity": "info"}
    return quote(json.dumps([more], separators=(",", ":")))


@router.get("/api/documents/{doc_id}/export")
async def export_document(doc_id: str, format: str, scope: str = "page", page: str | None = None, ids: str | None = None,
                          options: str | None = None, as_: str = Query("bytes", alias="as")) -> Response:
    s = _session(doc_id)
    with s.lock:
        doc = copy.deepcopy(s.doc)
    chosen = [i for i in (ids or "").split(",") if i.strip()] or None
    try:
        out = await asyncio.to_thread(writers.export_document, doc, format, scope, page, [i.strip() for i in chosen] if chosen else None,
                                      chem_router.export_options(options))
    except writers.ExportError as exc:
        raise chem_router.export_failed(exc)
    if as_ == "json":
        return JSONResponse(out.as_json())
    mime = out.mime if out.binary else f"{out.mime}; charset=utf-8"
    plain = out.filename.encode("ascii", "replace").decode("ascii").replace('"', "")
    headers = {
        "content-disposition": f"attachment; filename=\"{plain}\"; filename*=UTF-8''{quote(out.filename)}",
        "x-formchem-filename": quote(out.filename),
        "x-formchem-format": out.format,
        "x-formchem-report": _report_header(out.report),
        "access-control-expose-headers": "x-formchem-filename, x-formchem-format, x-formchem-report, content-disposition",
        "x-content-type-options": "nosniff",
    }
    return Response(out.body, media_type=mime, headers=headers)


@router.get("/api/documents/{doc_id}/versions")
def versions(doc_id: str) -> dict:
    _session(doc_id)
    items = STORE.versions(doc_id)
    return {"versions": items, "count": len(items)}


@router.post("/api/documents/{doc_id}/restore", dependencies=GUARD)
async def restore(doc_id: str, body: dict = Body(...)) -> dict:
    _session(doc_id)
    version = body.get("version")
    if not isinstance(version, str) or not version:
        raise HTTPException(400, "Name the version to restore.")
    try:
        return await STORE.restore(doc_id, version)
    except StoreError as exc:
        raise HTTPException(404, str(exc))
    except opsmod.OpError as exc:
        raise _rejected(exc)


async def live_tx(client: Client, msg: dict) -> None:
    tx = msg.get("tx")
    sent = tx.get("id") if isinstance(tx, dict) else None
    doc_id = msg.get("doc")
    if not isinstance(doc_id, str) or doc_id not in STORE.sessions:
        await client.send({"t": "txReject", "id": sent, "doc": doc_id, "errors": [f"no open drawing has the id {doc_id}"]})
        return
    client.docs.add(doc_id)
    agent = client.kind != "window"
    try:
        result = await STORE.apply(doc_id, tx, "agent" if agent else "user", agent=client.name if agent else None, client=client.id)
    except opsmod.OpError as exc:
        await client.send({"t": "txReject", "id": sent, "doc": doc_id, "errors": exc.errors})
        return
    except KeyError:
        await client.send({"t": "txReject", "id": sent, "doc": doc_id, "errors": [f"the drawing {doc_id} was closed"]})
        return
    await client.send({"t": "txAck", "id": sent, "doc": doc_id, "rev": result["rev"], "tx": result["tx"]["id"]})


HANDLERS["tx"] = live_tx
