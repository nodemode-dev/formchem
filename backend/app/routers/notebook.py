import asyncio
from urllib.parse import quote

from fastapi import APIRouter, Body, Depends, HTTPException, Request, Response
from starlette.datastructures import UploadFile

from app.core import window_key
from app.services import package
from app.services.database import store
from app.services.database.store import DatabaseError
from app.services.notebook import attachments, entries, export, scheme

router = APIRouter()
BASE = "/api/databases/{db}/entries"
ENTRY = BASE + "/{uid}"


def _guard(request: Request) -> None:
    window_key.require(request)


GUARD = [Depends(_guard)]


def _db(handle: str) -> store.Database:
    try:
        return store.get(handle)
    except DatabaseError as exc:
        raise HTTPException(exc.status, str(exc))


def _run(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except DatabaseError as exc:
        raise HTTPException(exc.status, str(exc))


def _download(name: str, mime: str, data: bytes) -> Response:
    plain = name.encode("ascii", "replace").decode("ascii").replace('"', "")
    headers = {"content-disposition": f"attachment; filename=\"{plain}\"; filename*=UTF-8''{quote(name)}", "x-formchem-filename": quote(name),
               "access-control-expose-headers": "x-formchem-filename, content-disposition", "x-content-type-options": "nosniff", "cache-control": "no-store"}
    return Response(data, media_type=f"{mime}; charset=utf-8" if mime.startswith(("text/", "application/json")) else mime, headers=headers)


@router.get(BASE, dependencies=GUARD)
def list_entries(db: str, q: str | None = None, substructure: str | None = None, offset: int = 0, limit: int = 100) -> dict:
    return _run(entries.listing, _db(db), q, substructure, offset, limit)


@router.post(BASE, dependencies=GUARD)
def create_entry(db: str, body: dict = Body(...)) -> dict:
    return _run(entries.create, _db(db), body.get("title"), body.get("template"), body.get("author"), body.get("date"))


@router.get(ENTRY, dependencies=GUARD)
def get_entry(db: str, uid: str) -> dict:
    return _run(entries.get, _db(db), uid)


@router.patch(ENTRY, dependencies=GUARD)
def update_entry(db: str, uid: str, body: dict = Body(...)) -> dict:
    return _run(entries.update, _db(db), uid, body)


@router.post(ENTRY + "/sign", dependencies=GUARD)
def sign_entry(db: str, uid: str, body: dict = Body(...)) -> dict:
    return _run(entries.sign, _db(db), uid, body.get("by"))


@router.get(ENTRY + "/versions/{version_id}", dependencies=GUARD)
def entry_version(db: str, uid: str, version_id: int) -> dict:
    return _run(entries.version, _db(db), uid, version_id)


@router.post(ENTRY + "/attachments", dependencies=GUARD)
async def attach(db: str, uid: str, request: Request) -> dict:
    d = _db(db)
    kind = request.headers.get("content-type", "")
    if kind.startswith("multipart/"):
        form = await request.form()
        found = [v for v in form.getlist("file") if isinstance(v, UploadFile)]
        if not found:
            raise HTTPException(400, "Send the file as a multipart field named file.")
        upload = found[0]
        data = await upload.read(attachments.STORED_LIMIT + 1)
        return await asyncio.to_thread(_run, attachments.add_bytes, d, uid, upload.filename or "Attachment", data, upload.content_type)
    try:
        body = await request.json()
    except ValueError:
        raise HTTPException(400, "Send a file, or {path, link: true} to link a file by its path.")
    if not isinstance(body, dict) or not body.get("link"):
        raise HTTPException(400, "Send a file, or {path, link: true} to link a file by its path.")
    return await asyncio.to_thread(_run, attachments.add_link, d, uid, body.get("path"))


@router.post(ENTRY + "/export", dependencies=GUARD)
def export_entry(db: str, uid: str, body: dict = Body(...)) -> dict:
    path = body.get("path")
    return _run(export.export, _db(db), uid, str(body.get("format") or ""), path if isinstance(path, str) and path.strip() else None, body.get("picture"))


@router.post(ENTRY + "/export/download", dependencies=GUARD)
def download_entry_with_picture(db: str, uid: str, body: dict = Body(...)) -> Response:
    name, mime, data = _run(export.render, _db(db), uid, str(body.get("format") or ""), body.get("picture"))
    return _download(name, mime, data)


@router.get(ENTRY + "/scheme.fchem", dependencies=GUARD)
def scheme_package(db: str, uid: str) -> Response:
    entry = _run(entries.get, _db(db), uid, False)
    if not entry.get("scheme"):
        raise HTTPException(404, f"Entry {entry['number']} has no scheme yet.")
    name = f"Entry {entry['number']} scheme"
    return _download(f"{name}{package.EXT}", package.MIMETYPE, scheme.fchem(entry["scheme"], name))
