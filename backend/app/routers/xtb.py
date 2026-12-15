import asyncio

from fastapi import APIRouter, Body, Depends, HTTPException, Request

from app.core import android, window_key
from app.routers import three_d
from app.services.three_d import molecule, stale
from app.services.xtb import CREST_LIMIT, MAX_LIMIT, METHODS, OPT_LEVELS, XTB_LIMIT, XtbError, discovery, inputs, jobs, solvents

router = APIRouter()
LABELS = {"optimise": "xtb optimisation", "single": "xtb single point", "crest": "CREST conformers"}


def _guard(request: Request) -> None:
    window_key.require(request)
    android.refuse(android.XTB)


GUARD = [Depends(_guard)]


def _failed(exc: XtbError) -> HTTPException:
    return HTTPException(exc.status, str(exc))


def _status(fresh: bool = False) -> dict:
    return {**discovery.status(fresh), "settings": discovery.settings(), "solvents": solvents.listing(),
            "methods": [{"id": k, "label": v} for k, v in METHODS.items()], "levels": list(OPT_LEVELS),
            "limits": {"xtb": XTB_LIMIT, "crest": CREST_LIMIT, "max": MAX_LIMIT}}


@router.get("/api/xtb/status", dependencies=GUARD)
async def xtb_status(fresh: bool = False) -> dict:
    return await asyncio.to_thread(_status, fresh)


@router.post("/api/xtb/settings", dependencies=GUARD)
async def xtb_settings(body: dict = Body(...)) -> dict:
    try:
        await asyncio.to_thread(discovery.save, body)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    return await asyncio.to_thread(_status, True)


def _applier(doc_id: str, kind: str, fid: str, signature: tuple, body: dict, rev: int):
    async def apply(records: list[dict], active: str | None) -> dict:
        try:
            done = await three_d.commit(doc_id, LABELS[kind], three_d._replace_ops(fid, records, active), body, rev, (fid, signature))
        except HTTPException as exc:
            detail = exc.detail.get("message") if isinstance(exc.detail, dict) else exc.detail
            raise XtbError(str(detail), exc.status_code)
        return {"changed": done["changed"], "rev": done["rev"]}
    return apply


async def start_job(doc_id: str, kind: str, body: dict) -> dict:
    s, doc = three_d._snapshot(doc_id)
    frag = three_d._fragment(doc, body.get("object"))
    scope = body.get("scope") or ("all" if kind == "single" else "shown")
    if scope not in ("shown", "all"):
        raise HTTPException(422, "scope must be shown or all")
    cid = body.get("conformer") if isinstance(body.get("conformer"), str) else None
    try:
        found = await asyncio.to_thread(discovery.usable, jobs.KINDS[kind])
        start = await asyncio.to_thread(inputs.start, frag, molecule.expansions_of(doc), "shown" if kind == "crest" else scope, cid)
        opts = jobs.options(kind, body, start)
    except XtbError as exc:
        raise _failed(exc)
    agent = three_d._agent(body)
    job = jobs.submit(kind, doc_id, frag["id"], start, opts, found, _applier(doc_id, kind, frag["id"], stale.signature(frag), body, s.rev), agent)
    if body.get("wait") is True:
        await jobs.wait(job)
    return job.public()


@router.post("/api/documents/{doc_id}/xtb/optimise", dependencies=GUARD)
async def xtb_optimise(doc_id: str, body: dict = Body(...)) -> dict:
    return await start_job(doc_id, "optimise", body)


@router.post("/api/documents/{doc_id}/xtb/single", dependencies=GUARD)
async def xtb_single(doc_id: str, body: dict = Body(...)) -> dict:
    return await start_job(doc_id, "single", body)


@router.post("/api/documents/{doc_id}/xtb/crest", dependencies=GUARD)
async def xtb_crest(doc_id: str, body: dict = Body(...)) -> dict:
    return await start_job(doc_id, "crest", body)


@router.get("/api/xtb/jobs", dependencies=GUARD)
def xtb_jobs() -> dict:
    return {"jobs": jobs.listing()}


@router.get("/api/xtb/jobs/{job_id}", dependencies=GUARD)
def xtb_job(job_id: str) -> dict:
    try:
        return jobs.get(job_id).public()
    except XtbError as exc:
        raise _failed(exc)


@router.post("/api/xtb/jobs/{job_id}/cancel", dependencies=GUARD)
def xtb_cancel(job_id: str) -> dict:
    try:
        return jobs.cancel(job_id).public()
    except XtbError as exc:
        raise _failed(exc)
