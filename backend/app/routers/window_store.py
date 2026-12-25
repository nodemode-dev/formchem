from fastapi import APIRouter, HTTPException
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from app.core import config
from app.services import window_store

router = APIRouter(tags=["window"])


class StoreBody(BaseModel):
    entries: dict[str, str]
    page: str = Field(min_length=1, max_length=64)
    n: int = Field(ge=1)


@router.put("/api/window/store")
async def keep(body: StoreBody) -> dict:
    if not config.is_android():
        raise HTTPException(404, "Not Found")
    try:
        kept = await run_in_threadpool(window_store.write, config.data_dir(), body.entries, body.page, body.n)
    except window_store.StoreProblem as exc:
        raise HTTPException(413, str(exc)) from exc
    return {"kept": kept}
