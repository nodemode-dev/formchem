import asyncio
import copy

from fastapi import APIRouter, Body, Depends, HTTPException, Request

from app.core import window_key
from app.services import describe as service
from app.services.store import STORE

router = APIRouter()
MAX_ATOMS = 1000
MAX_FRAGMENTS = 200
MAX_SMILES = 20000


def _guard(request: Request) -> None:
    window_key.require(request)


GUARD = [Depends(_guard)]


def _checked(frag) -> dict:
    from app.routers.chem import _fragment
    return _fragment({"fragment": frag})


def _from_doc(body: dict) -> tuple[list[dict], dict | None]:
    doc_id = body.get("doc")
    try:
        s = STORE.get(doc_id)
    except KeyError:
        raise HTTPException(404, f"No open drawing has the id {doc_id}.")
    with s.lock:
        doc = copy.deepcopy(s.doc)
    objects = doc.get("objects") or {}
    wanted = body.get("objects")
    if wanted is None:
        ids = [k for k, o in objects.items() if isinstance(o, dict) and o.get("kind") == "fragment"]
    elif isinstance(wanted, list) and all(isinstance(i, str) for i in wanted):
        ids = wanted
    else:
        raise HTTPException(422, "objects must be a list of fragment ids")
    frags = []
    for i in ids:
        o = objects.get(i)
        if not isinstance(o, dict) or o.get("kind") != "fragment":
            raise HTTPException(404, f"{i} is not a fragment of {doc_id}.")
        frags.append(o)
    return frags, doc.get("expansions") if isinstance(doc.get("expansions"), dict) else None


def _source(body: dict) -> service.Source:
    smiles = body.get("smiles")
    if isinstance(smiles, str) and smiles.strip():
        if len(smiles) > MAX_SMILES:
            raise HTTPException(413, "smiles is too long")
        return service.from_smiles(smiles.strip())
    expansions = body.get("expansions") if isinstance(body.get("expansions"), dict) else None
    if body.get("doc") is not None:
        frags, expansions = _from_doc(body)
    elif isinstance(body.get("fragments"), list):
        frags = body["fragments"]
    elif isinstance(body.get("fragment"), dict):
        frags = [body["fragment"]]
    else:
        raise HTTPException(422, "give fragments, fragment, smiles or doc")
    if len(frags) > MAX_FRAGMENTS:
        raise HTTPException(422, f"more than {MAX_FRAGMENTS} fragments")
    checked = [_checked(f) for f in frags]
    if sum(len(f["atoms"]) for f in checked) > MAX_ATOMS:
        raise HTTPException(422, f"structures over {MAX_ATOMS} atoms are not described")
    return service.from_fragments(checked, expansions)


def run(body: dict) -> dict:
    try:
        src = _source(body)
        return service.describe(src, want_name=body.get("name", True) is not False)
    except service.DescribeError as exc:
        raise HTTPException(422, str(exc))


@router.post("/api/describe", dependencies=GUARD)
async def describe(body: dict = Body(...)) -> dict:
    return await asyncio.to_thread(run, body)
