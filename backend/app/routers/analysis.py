import asyncio
import copy
from dataclasses import dataclass, field

from fastapi import APIRouter, HTTPException

from app.routers.chem import _expansions, _fragment
from app.services.chem import ENGINE, abbrev, check, props, stereo
from app.services.store import STORE

router = APIRouter()


@dataclass
class Source:
    fragments: dict[str, dict]
    expansions: dict | None = None
    members: dict[str, dict] = field(default_factory=dict)
    doc: str | None = None
    has_map: bool = False
    used: set[str] = field(default_factory=set)
    elsewhere: set[str] = field(default_factory=set)

    @property
    def one(self) -> dict:
        return next(iter(self.fragments.values()))


def _ids_of(doc: dict) -> set[str]:
    out = {doc.get("id", "")}
    out.update(p.get("id") for p in doc.get("pages") or [] if isinstance(p, dict))
    for key, obj in (doc.get("objects") or {}).items():
        out.add(key)
        if isinstance(obj, dict) and obj.get("kind") == "fragment":
            out.update(obj.get("atoms") or {})
            out.update(obj.get("bonds") or {})
    for key, exp in (doc.get("expansions") or {}).items():
        out.add(key)
        if isinstance(exp, dict):
            out.update(exp.get("atoms") or {})
            out.update(exp.get("bonds") or {})
    return out


def _from_doc(body: dict, single: bool) -> Source:
    doc_id = body.get("doc")
    try:
        s = STORE.get(doc_id)
    except KeyError:
        raise HTTPException(404, f"No open drawing has the id {doc_id}.")
    with s.lock:
        doc = copy.deepcopy(s.doc)
    frags = {k: o for k, o in (doc.get("objects") or {}).items() if isinstance(o, dict) and o.get("kind") == "fragment"}
    wanted = body.get("objects")
    if body.get("object") is not None:
        wanted = [body.get("object")]
    if wanted is not None:
        if not isinstance(wanted, list) or not all(isinstance(i, str) for i in wanted):
            raise HTTPException(422, "objects must be a list of fragment ids")
        missing = [i for i in wanted if i not in frags]
        if missing:
            raise HTTPException(404, f"{missing[0]} is not a fragment of {doc_id}.")
        chosen = {i: frags[i] for i in wanted}
    elif single:
        raise HTTPException(422, "name the fragment with object")
    else:
        chosen = frags
    if single and len(chosen) != 1:
        raise HTTPException(422, "this command acts on one fragment: give object")
    elsewhere = {a.get("expansion") for k, f in frags.items() if k not in chosen for a in (f.get("atoms") or {}).values() if a.get("expansion")}
    elsewhere |= {a.get("expansion") for e in (doc.get("expansions") or {}).values() if isinstance(e, dict) for a in (e.get("atoms") or {}).values() if a.get("expansion")}
    return Source(chosen, doc.get("expansions") or {}, frags, doc_id, "expansions" in doc, _ids_of(doc), elsewhere - {None})


def source(body: dict, single: bool = False) -> Source:
    if body.get("doc") is not None:
        if not isinstance(body.get("doc"), str):
            raise HTTPException(422, "doc must be a document id")
        return _from_doc(body, single)
    frag = _fragment(body)
    members = body.get("members") or {}
    if not isinstance(members, dict):
        raise HTTPException(422, "members must be a map of fragment id to fragment")
    checked = {k: _fragment({"fragment": {"id": k, **m}}) for k, m in members.items() if isinstance(m, dict)}
    exp = _expansions(body)
    return Source({frag["id"]: frag}, exp, checked, None, exp is not None)


def _unprocessable(exc: Exception) -> HTTPException:
    return HTTPException(422, str(exc))


async def run(fn, *args, **kwargs):
    try:
        return await asyncio.to_thread(fn, *args, **kwargs)
    except HTTPException:
        raise
    except (ValueError, KeyError) as exc:
        raise _unprocessable(exc)


def _each(src: Source, fn) -> dict:
    out = {}
    for fid, frag in src.fragments.items():
        try:
            out[fid] = fn(frag)
        except Exception as exc:
            out[fid] = {"error": f"{type(exc).__name__}: {exc}"}
    return {"fragments": out, "engine": ENGINE}


@router.get("/api/analysis/abbreviations")
def abbreviations() -> dict:
    path = abbrev.user_path()
    return {"abbreviations": abbrev.library(), "user_file": str(path) if path else None, "user_errors": abbrev.user_errors()}


@router.post("/api/analysis/properties")
async def properties(body: dict) -> dict:
    src = source(body)
    return await run(_each, src, lambda f: props.compute(f, src.expansions))


@router.post("/api/analysis/cip")
async def cip(body: dict) -> dict:
    src = source(body)
    return await run(_each, src, lambda f: stereo.report(f, src.expansions))


@router.post("/api/analysis/check")
async def check_structure(body: dict) -> dict:
    src = source(body)
    is_query = body.get("query") is True
    return await run(_each, src, lambda f: check.check(f, src.expansions, src.members, is_query))
