import asyncio
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator
from urllib.parse import quote

from fastapi import APIRouter, Body, Depends, HTTPException, Request, Response
from fastapi.responses import FileResponse, JSONResponse
from starlette.datastructures import UploadFile as StarletteUpload

from app.core import window_key
from app.services.database import attachments
from app.services.database import fields as fieldsmod
from app.services.database import info, records, store, thumbs
from app.services.database.store import DatabaseError

BASE = "/api/databases"


async def _bind() -> None:
    store.bind(asyncio.get_running_loop())


def _guard(request: Request) -> None:
    window_key.require(request)


router = APIRouter(dependencies=[Depends(_bind)])
GUARD = [Depends(_guard)]


@contextmanager
def _errors() -> Iterator[None]:
    try:
        yield
    except records.DuplicateError:
        raise
    except DatabaseError as exc:
        raise HTTPException(exc.status, str(exc))


def _db(handle: str) -> store.Database:
    with _errors():
        return store.get(handle)


def _body(body: object) -> dict:
    if not isinstance(body, dict):
        raise HTTPException(422, "Send a JSON object.")
    return body


@router.get(BASE)
def list_databases() -> dict:
    opened = []
    for db in store.all_open():
        try:
            opened.append(info.describe(db))
        except DatabaseError:
            continue
    return {"open": opened, "known": info.known()}


@router.post(BASE, dependencies=GUARD)
def create_database(body: dict = Body(default={})) -> dict:
    body = _body(body)
    title = body.get("title") if isinstance(body.get("title"), str) else ""
    path = body.get("path") if isinstance(body.get("path"), str) and body.get("path").strip() else None
    with _errors():
        return info.describe(info.create_database(title, path))


@router.post(f"{BASE}/open", dependencies=GUARD)
def open_database(body: dict = Body(...)) -> dict:
    with _errors():
        return info.describe(info.open_database(_body(body).get("path")))


@router.post(BASE + "/{db}/close", dependencies=GUARD)
def close_database(db: str) -> dict:
    with _errors():
        info.close_database(db)
    return {"closed": True}


@router.get(BASE + "/{db}")
def describe(db: str) -> dict:
    with _errors():
        return info.describe(_db(db))


@router.patch(BASE + "/{db}", dependencies=GUARD)
def update(db: str, body: dict = Body(...)) -> dict:
    with _errors():
        return info.update(_db(db), _body(body))


@router.post(BASE + "/{db}/fields", dependencies=GUARD)
def add_field(db: str, body: dict = Body(...)) -> dict:
    with _errors():
        return fieldsmod.add(_db(db), _body(body))


@router.patch(BASE + "/{db}/fields/{name}", dependencies=GUARD)
def change_field(db: str, name: str, body: dict = Body(...)) -> dict:
    with _errors():
        return fieldsmod.change(_db(db), name, _body(body))


@router.delete(BASE + "/{db}/fields/{name}", dependencies=GUARD)
def delete_field(db: str, name: str) -> dict:
    with _errors():
        return {"deleted": fieldsmod.delete(_db(db), name)}


def _int(value: str | None, what: str, default: int | None = None) -> int | None:
    if value is None or value == "":
        return default
    try:
        return int(value)
    except ValueError:
        raise HTTPException(422, f"{what} must be a whole number.")


@router.get(BASE + "/{db}/records")
def list_records(db: str, request: Request) -> dict:
    q = request.query_params
    with _errors():
        return records.page(_db(db), _int(q.get("hitlist"), "hitlist"), _int(q.get("offset"), "offset", 0), _int(q.get("limit"), "limit", 100),
                            q.get("sort") or None, q.get("desc") in ("1", "true", "yes"))


@router.get(BASE + "/{db}/records/{uid}")
def get_record(db: str, uid: str) -> dict:
    with _errors():
        return records.get(_db(db), uid)


def _duplicates(exc: records.DuplicateError) -> JSONResponse:
    return JSONResponse({"detail": str(exc), "duplicates": exc.duplicates}, status_code=409)


@router.post(BASE + "/{db}/records", dependencies=GUARD)
def add_record(db: str, body: dict = Body(...)):
    body = _body(body)
    try:
        with _errors():
            return records.add(_db(db), body.get("structure"), body.get("values"), body.get("on_duplicate"))
    except records.DuplicateError as exc:
        return _duplicates(exc)


@router.patch(BASE + "/{db}/records/{uid}", dependencies=GUARD)
def update_record(db: str, uid: str, body: dict = Body(...)) -> dict:
    body = _body(body)
    with _errors():
        return records.update(_db(db), uid, body.get("structure"), body.get("values"))


@router.post(BASE + "/{db}/records/delete", dependencies=GUARD)
def delete_records(db: str, body: dict = Body(...)) -> dict:
    with _errors():
        return {"deleted": records.delete(_db(db), _body(body).get("uids"))}


@router.get(BASE + "/{db}/records/{uid}/thumb.svg")
def thumb(db: str, uid: str, request: Request) -> Response:
    q = request.query_params
    size = _int(q.get("size"), "size", 128)
    if not thumbs.MIN_SIZE <= size <= thumbs.MAX_SIZE:
        raise HTTPException(422, f"size must be from {thumbs.MIN_SIZE} to {thumbs.MAX_SIZE}.")
    theme = q.get("theme") or "dark"
    if theme not in thumbs.THEMES:
        raise HTTPException(422, "theme must be dark or light.")
    with _errors():
        svg = thumbs.svg(_db(db), uid, size, theme)
    cache = "private, max-age=86400" if q.get("v") else "no-cache"
    return Response(svg, media_type="image/svg+xml", headers={"cache-control": cache, "x-formchem-method": thumbs.METHOD})


@router.post(BASE + "/{db}/records/{uid}/attachments", dependencies=GUARD)
async def add_attachment(db: str, uid: str, request: Request) -> dict:
    target = _db(db)
    if request.headers.get("content-type", "").startswith("multipart/"):
        form = await request.form()
        found = [v for key in ("file", "files") for v in form.getlist(key) if isinstance(v, StarletteUpload)]
        if not found:
            raise HTTPException(422, "Send the file as a multipart field named file.")
        upload = found[0]
        data = await upload.read(attachments.LIMIT + 1)
        with _errors():
            return await asyncio.to_thread(attachments.store_bytes, target, uid, upload.filename or "attachment", data, upload.content_type)
    try:
        body = await request.json()
    except ValueError:
        raise HTTPException(422, "Send a file, or {path, link: true}.")
    body = _body(body)
    if body.get("link") is not True:
        raise HTTPException(422, "Send a file, or {path, link: true} to link a file by its path.")
    with _errors():
        return await asyncio.to_thread(attachments.link, target, uid, body.get("path"))


@router.get(BASE + "/{db}/attachments/{attachment}")
def get_attachment(db: str, attachment: int) -> Response:
    with _errors():
        found, data = attachments.read(_db(db), attachment)
    disposition = f"inline; filename*=UTF-8''{quote(found['name'])}"
    if isinstance(data, Path):
        return FileResponse(data, media_type=found["mime"] or "application/octet-stream", headers={"content-disposition": disposition})
    return Response(data, media_type=found["mime"] or "application/octet-stream", headers={"content-disposition": disposition})
