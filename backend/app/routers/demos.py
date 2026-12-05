import asyncio

from fastapi import APIRouter, Depends, HTTPException, Request, Response

from app.core import window_key
from app.services import demos

router = APIRouter()


def _guard(request: Request) -> None:
    window_key.require(request)


GUARD = [Depends(_guard)]


@router.get("/api/demos")
async def list_demos() -> dict:
    return await asyncio.to_thread(demos.listing)


@router.get("/api/demos/{demo_id}/thumbnail.svg")
async def demo_thumbnail(demo_id: str) -> Response:
    try:
        found = demos.find(demo_id)
    except demos.DemoError as exc:
        raise HTTPException(exc.status, str(exc))
    svg = await asyncio.to_thread(demos.thumbnail_of, found)
    return Response(svg, media_type="image/svg+xml; charset=utf-8", headers={"x-content-type-options": "nosniff"})


@router.post("/api/demos/{demo_id}/open", dependencies=GUARD)
async def open_demo(demo_id: str) -> dict:
    try:
        return await demos.open_copy(demo_id)
    except demos.DemoError as exc:
        raise HTTPException(exc.status, str(exc))
