import asyncio

from fastapi import APIRouter, Body, Depends, HTTPException, Request, Response

from app.core import window_key
from app.services import file_watch
from app.services import live_structures as lib

router = APIRouter()


def _guard(request: Request) -> None:
    who = request.scope.get(window_key.CALLER)
    if who == "window" and window_key.valid(request.headers.get(window_key.HEADER)):
        return
    if who == "agent" and request.method in window_key.READS:
        return
    raise HTTPException(403, window_key.REFUSED)


GUARD = [Depends(_guard)]


def _failed(exc: Exception) -> HTTPException:
    return HTTPException(getattr(exc, "status", 400), str(exc))


async def _run(fn, *args, **kwargs):
    try:
        return await asyncio.to_thread(fn, *args, **kwargs)
    except lib.LibraryError as exc:
        raise _failed(exc) from None


@router.get("/api/structures", dependencies=GUARD)
async def list_structures(kind: str | None = None) -> dict:
    file_watch.ensure_started()
    return await _run(lib.listing, kind)


@router.post("/api/structures", dependencies=GUARD)
async def add_structure(body: dict = Body(...)) -> dict:
    return await _run(lib.add, body.get("source"), body.get("name"), body.get("kinds", ["favourite"]), body.get("svg"), body.get("png"),
                      body.get("width"), body.get("height"), body.get("tags"))


@router.get("/api/structures/links", dependencies=GUARD)
async def live_links() -> dict:
    file_watch.ensure_started()
    return {"links": lib.links()}


@router.post("/api/structures/open", dependencies=GUARD)
async def open_structure(body: dict = Body(...)) -> dict:
    try:
        return await lib.open_live(body.get("id"), body.get("object"), body.get("from"))
    except lib.LibraryError as exc:
        raise _failed(exc) from None


@router.patch("/api/structures/{item_id}", dependencies=GUARD)
async def change_structure(item_id: str, body: dict = Body(...)) -> dict:
    return await _run(lib.update, item_id, body.get("name"), body.get("kinds"), body.get("tags"), body.get("used") is True)


@router.delete("/api/structures/{item_id}", dependencies=GUARD)
async def delete_structure(item_id: str) -> dict:
    return await _run(lib.delete, item_id)


@router.get("/api/structures/{item_id}/object", dependencies=GUARD)
async def structure_object(item_id: str) -> dict:
    return await _run(lib.live_object, item_id)


@router.post("/api/structures/{item_id}/save", dependencies=GUARD)
async def save_structure(item_id: str, body: dict = Body(...)) -> dict:
    doc_id = body.get("doc")
    link = lib.LINKS.get(doc_id) if isinstance(doc_id, str) else None
    if link is None:
        raise HTTPException(409, "That drawing is not open as a live structure.")
    if link["id"] != item_id:
        raise HTTPException(409, f"That drawing edits {link['id']}, not {item_id}.")
    try:
        return await lib.save_live(doc_id, body.get("svg"), body.get("png"), body.get("width"), body.get("height"))
    except lib.LibraryError as exc:
        raise _failed(exc) from None


@router.get("/api/files/watch", dependencies=GUARD)
async def watched_files() -> dict:
    file_watch.ensure_started()
    return {"pending": file_watch.pending(), "poll_seconds": file_watch.POLL_SECONDS}


@router.post("/api/files/watch/{doc_id}/{choice}", dependencies=GUARD)
async def resolve_file_change(doc_id: str, choice: str) -> dict:
    file_watch.ensure_started()
    if choice not in ("reload", "keep"):
        raise HTTPException(404, "Choose reload or keep.")
    try:
        return await (file_watch.reload(doc_id) if choice == "reload" else file_watch.keep(doc_id))
    except file_watch.WatchError as exc:
        raise _failed(exc) from None


@router.get("/api/structures/{item_id}/picture.{ext}")
async def structure_picture(item_id: str, ext: str) -> Response:
    if ext not in ("svg", "png"):
        raise HTTPException(404, "Pictures are svg or png.")
    item = await _run(lib.get_item, item_id)
    rel = item.get(ext)
    if not isinstance(rel, str):
        raise HTTPException(404, f"{item_id} has no {ext.upper()} picture.")
    try:
        data = await asyncio.to_thread(lib.item_path(rel).read_bytes)
    except OSError:
        raise HTTPException(404, f"{item_id} has no {ext.upper()} picture.") from None
    return Response(data, media_type="image/svg+xml" if ext == "svg" else "image/png", headers={"cache-control": "no-cache"})
