from fastapi import APIRouter, HTTPException

from app.services import library

router = APIRouter()


@router.get("/api/library")
def get_library() -> dict:
    return library.summary()


@router.get("/api/library/recent")
def get_recent() -> dict:
    items = library.recent()
    return {"recent": items, "count": len(items)}


@router.post("/api/library/forget")
def forget(body: dict) -> dict:
    ids = body.get("ids", [])
    paths = body.get("paths", [])
    everything = body.get("all", False) is True
    if not isinstance(ids, list) or not isinstance(paths, list):
        raise HTTPException(422, "ids and paths must be lists")
    if not everything and not ids and not paths:
        raise HTTPException(422, "Name the drawings to forget with ids or paths, or send all: true")
    return library.forget([str(x) for x in ids], [str(x) for x in paths], everything)
