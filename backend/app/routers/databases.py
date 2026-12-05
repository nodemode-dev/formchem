import asyncio
from contextlib import contextmanager
from typing import Iterator

from fastapi import APIRouter, Body, Depends, HTTPException, Request

from app.core import window_key
from app.services.database import fields as fieldsmod
from app.services.database import info, records, store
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
