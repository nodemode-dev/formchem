import asyncio
import copy
import math
from pathlib import Path

from fastapi import APIRouter, Body, Depends, HTTPException, Request

from app.core import files, window_key
from app.services import ops as opsmod
from app.routers.analysis import source as fragment_source
from app.services.chem import DEFAULT_BOND_LENGTH, ENGINE, balance, io, mapping, reactions, rxnio, scheme, stoich
from app.services.spectra import ir_bands, ms_fragments
from app.services.store import STORE

router = APIRouter()
MAX_TEXT = 20 * 1024 * 1024


def _guard(request: Request) -> None:
    window_key.require(request)


GUARD = [Depends(_guard)]


def _snapshot(doc_id: str) -> tuple[object, dict]:
    try:
        s = STORE.get(doc_id)
    except KeyError:
        raise HTTPException(404, f"No open drawing has the id {doc_id}.")
    with s.lock:
        return s, copy.deepcopy(s.doc)


def _failed(exc: reactions.ReactionError) -> HTTPException:
    return HTTPException(exc.status, str(exc))


def _client(body: dict) -> str | None:
    found = body.get("client")
    return found if isinstance(found, str) and found else None


def _origin(body: dict) -> str:
    return body.get("origin") if body.get("origin") in ("user", "system") else "user"


def _page_ids(value: object) -> list[str] | None:
    if value is None:
        return None
    if isinstance(value, str) and value:
        return [value]
    raise HTTPException(422, "page must be a page id")


async def _commit(doc_id: str, label: str, ops: list[dict], body: dict, rev: int) -> dict:
    if not ops:
        return {"changed": False, "tx": None, "rev": rev}
    try:
        result = await STORE.apply(doc_id, {"label": label, "ops": ops}, _origin(body), client=_client(body))
    except opsmod.OpError as exc:
        raise HTTPException(409, {"message": str(exc), "errors": exc.errors})
    except KeyError:
        raise HTTPException(404, f"The drawing {doc_id} was closed.")
    return {"changed": True, "tx": result["tx"], "rev": result["rev"]}


def _listing(doc: dict) -> list[dict]:
    return [{"page": p.get("id"), "reactions": p.get("reactions") or []} for p in doc.get("pages") or [] if isinstance(p, dict)]


@router.get("/api/documents/{doc_id}/reactions")
def list_reactions(doc_id: str) -> dict:
    s, doc = _snapshot(doc_id)
    return {"rev": s.rev, "pages": _listing(doc)}


@router.get("/api/documents/{doc_id}/reactions/preview")
def preview_reactions(doc_id: str, page: str | None = None) -> dict:
    s, doc = _snapshot(doc_id)
    try:
        found = reactions.preview(doc, _page_ids(page))
    except reactions.ReactionError as exc:
        raise _failed(exc)
    return {"rev": s.rev, "pages": [{**{k: v for k, v in p.items() if k != "list"}, "reactions": p["list"]} for p in found]}


def _boxes(value: object) -> dict | None:
    if value is None:
        return None
    if not isinstance(value, dict) or len(value) > 20000:
        raise HTTPException(422, "boxes must map object ids to [x0, y0, x1, y1]")
    out = {}
    for k, v in value.items():
        if not (isinstance(k, str) and isinstance(v, list) and len(v) == 4 and all(
                isinstance(n, (int, float)) and not isinstance(n, bool) and math.isfinite(n) for n in v) and v[0] <= v[2] and v[1] <= v[3]):
            raise HTTPException(422, "boxes must map object ids to [x0, y0, x1, y1]")
        out[k] = tuple(float(n) for n in v)
    return out


def _perceive_and_stretch(doc: dict, page_ids: list[str] | None, stretch: bool, boxes: dict | None) -> tuple[list[dict], list[dict], list[dict]]:
    ops, summaries = reactions.perceive_ops(doc, page_ids)
    if not stretch:
        return ops, summaries, []
    work = copy.deepcopy(doc)
    opsmod.apply_ops(work, copy.deepcopy(ops))
    more: list[dict] = []
    stretched: list[dict] = []
    for page in reactions._pages(work, page_ids):
        steps = [st for r in page.get("reactions") or [] if isinstance(r, dict) for st in r.get("steps") or [] if isinstance(st, dict)]
        found, done = scheme.stretch_ops(work, page, steps, boxes)
        more += found
        stretched += done
    return ops + more, summaries, stretched


@router.post("/api/documents/{doc_id}/reactions/perceive", dependencies=GUARD)
async def perceive_reactions(doc_id: str, body: dict = Body(default={})) -> dict:
    s, doc = _snapshot(doc_id)
    try:
        ops, summaries, stretched = await asyncio.to_thread(
            _perceive_and_stretch, doc, _page_ids(body.get("page")), body.get("stretch", True) is not False, _boxes(body.get("boxes")))
    except reactions.ReactionError as exc:
        raise _failed(exc)
    out = await _commit(doc_id, "Perceive reactions", ops, body, s.rev)
    _, after = _snapshot(doc_id)
    return {**out, "summary": summaries, "pages": _listing(after), "stretched": stretched}


def _space(doc: dict, body: dict, boxes: dict | None) -> tuple[list[dict], list[dict]]:
    page = reactions.page_of(doc, body.get("page") if isinstance(body.get("page"), str) else None)
    wanted = body.get("reaction")
    chosen = [r for r in page.get("reactions") or [] if isinstance(r, dict) and (wanted is None or r.get("id") == wanted)]
    if not chosen:
        raise reactions.NotFound(f"No reaction {wanted} on the page." if wanted else "The page has no reactions yet: perceive reactions first.")
    wrap = body.get("wrap")
    if wrap is not None and (isinstance(wrap, bool) or not isinstance(wrap, (int, float)) or not 72 <= wrap <= 20000):
        raise HTTPException(422, "wrap must be a row width in points from 72 to 20000")
    mode = body.get("wrap_mode", "dogleg")
    if mode not in ("dogleg", "repeat"):
        raise HTTPException(422, "wrap_mode must be dogleg or repeat")
    work = copy.deepcopy(doc)
    used = reactions.used_ids(doc)
    ops: list[dict] = []
    infos: list[dict] = []
    for r in chosen:
        found, info = scheme.space_reaction(work, reactions.page_of(work, page["id"]), r, used, boxes, body.get("stretch", True) is not False,
                                            float(wrap) if wrap else None, mode)
        opsmod.apply_ops(work, copy.deepcopy(found))
        ops += found
        infos.append(info)
    return ops, infos


@router.post("/api/documents/{doc_id}/reactions/space", dependencies=GUARD)
async def space_reactions(doc_id: str, body: dict = Body(default={})) -> dict:
    s, doc = _snapshot(doc_id)
    try:
        ops, infos = await asyncio.to_thread(_space, doc, body, _boxes(body.get("boxes")))
    except reactions.ReactionError as exc:
        raise _failed(exc)
    return {**await _commit(doc_id, "Space reaction", ops, body, s.rev), "reactions": infos, "method": "FormChem scheme spacing 0.14.0"}


@router.post("/api/documents/{doc_id}/reactions/footnotes", dependencies=GUARD)
async def footnote_conditions(doc_id: str, body: dict = Body(default={})) -> dict:
    s, doc = _snapshot(doc_id)
    try:
        page = reactions.page_of(doc, body.get("page") if isinstance(body.get("page"), str) else None)
        wanted = body.get("reaction")
        chosen = next((r for r in page.get("reactions") or [] if isinstance(r, dict) and (wanted is None or r.get("id") == wanted)), None)
        if chosen is None:
            raise reactions.NotFound(f"No reaction {wanted} on the page." if wanted else "The page has no reactions yet: perceive reactions first.")
        ops, info = scheme.footnote_ops(doc, page, chosen, reactions.used_ids(doc))
    except reactions.ReactionError as exc:
        raise _failed(exc)
    return {**await _commit(doc_id, "Conditions as footnotes", ops, body, s.rev), **info}


@router.post("/api/documents/{doc_id}/reactions/stretch", dependencies=GUARD)
async def stretch_arrows(doc_id: str, body: dict = Body(default={})) -> dict:
    s, doc = _snapshot(doc_id)
    try:
        page = reactions.page_of(doc, body.get("page") if isinstance(body.get("page"), str) else None)
    except reactions.ReactionError as exc:
        raise _failed(exc)
    want = body.get("step")
    steps = [st for r in page.get("reactions") or [] if isinstance(r, dict) for st in r.get("steps") or []
             if isinstance(st, dict) and (want is None or st.get("id") == want)]
    ops, done = await asyncio.to_thread(scheme.stretch_ops, doc, page, steps, _boxes(body.get("boxes")))
    return {**await _commit(doc_id, "Fit arrow to conditions", ops, body, s.rev), "stretched": done}


def _step(doc: dict, reaction_id: str, step_id: str) -> tuple[dict, dict, dict]:
    try:
        return reactions.find_step(doc, reaction_id, step_id)
    except reactions.ReactionError as exc:
        raise _failed(exc)


STEP = "/api/documents/{doc_id}/reactions/{reaction_id}/steps/{step_id}"


@router.post(STEP + "/map", dependencies=GUARD)
async def map_step(doc_id: str, reaction_id: str, step_id: str, body: dict = Body(default={})) -> dict:
    s, doc = _snapshot(doc_id)
    _, _, step = _step(doc, reaction_id, step_id)
    mode = body.get("mode", "discard")
    if mode not in ("discard", "keep", "alter"):
        raise HTTPException(422, "mode must be discard, keep or alter")
    try:
        ops, info = await asyncio.to_thread(mapping.map_ops, doc, step, mode, body.get("centres", True) is not False)
    except reactions.ReactionError as exc:
        raise _failed(exc)
    return {**await _commit(doc_id, "Map atoms", ops, body, s.rev), "mapping": info}


@router.delete(STEP + "/map", dependencies=GUARD)
async def clear_map(doc_id: str, reaction_id: str, step_id: str, centres: bool = True, client: str | None = None) -> dict:
    s, doc = _snapshot(doc_id)
    _, _, step = _step(doc, reaction_id, step_id)
    ops, info = mapping.clear_ops(doc, step, centres)
    return {**await _commit(doc_id, "Clear mapping", ops, {"client": client}, s.rev), "mapping": info}


@router.get(STEP + "/export")
def export_step(doc_id: str, reaction_id: str, step_id: str, format: str = "rxn") -> dict:
    _, doc = _snapshot(doc_id)
    _, reaction, step = _step(doc, reaction_id, step_id)
    title = reaction.get("name") or step.get("name") or doc.get("title") or ""
    try:
        text, warnings = rxnio.export_step(doc, step, format, str(title))
    except reactions.ReactionError as exc:
        raise _failed(exc)
    return {"format": format, "text": text, "warnings": warnings, "engine": ENGINE}


@router.post(STEP + "/export", dependencies=GUARD)
async def export_step_file(doc_id: str, reaction_id: str, step_id: str, body: dict = Body(...)) -> dict:
    path = body.get("path")
    if not isinstance(path, str) or not Path(path.strip()).expanduser().is_absolute():
        raise HTTPException(422, "Give the absolute path of the file to write.")
    fmt = body.get("format") if isinstance(body.get("format"), str) else "rxn"
    found = export_step(doc_id, reaction_id, step_id, fmt)
    try:
        written = await asyncio.to_thread(files.write_atomic, path.strip(), found["text"].encode("utf-8"))
    except OSError as exc:
        raise HTTPException(400, f"Could not write {Path(path).name}: {exc.strerror or exc}.")
    return {**found, "path": str(written)}


def _text(body: dict) -> str:
    text = body.get("text")
    if not isinstance(text, str) or not text.strip():
        raise HTTPException(422, "text is required")
    if len(text) > MAX_TEXT:
        raise HTTPException(413, "text is too large")
    return text


def _point(value: object) -> tuple[float, float] | None:
    if isinstance(value, list) and len(value) == 2 and all(isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) for v in value):
        return (float(value[0]), float(value[1]))
    return None


@router.get("/api/chem/densities")
def densities() -> dict:
    table = stoich.density_table()
    return {"version": table["version"], "source": table["source"], "units": table["units"], "by_inchikey": table["by_key"]}


@router.post("/api/chem/ms-fragments")
async def ms_fragment_list(body: dict = Body(default={})) -> dict:
    frag, expansions = _spectrum_structure(body)
    return await asyncio.to_thread(ms_fragments.predict, frag, expansions)


@router.post("/api/chem/ir-bands")
async def ir_band_list(body: dict = Body(default={})) -> dict:
    frag, expansions = _spectrum_structure(body)
    return await asyncio.to_thread(ir_bands.predict, frag, expansions)


def _spectrum_structure(body: dict) -> tuple[dict, dict | None]:
    smiles = body.get("smiles")
    if isinstance(smiles, str) and smiles.strip():
        try:
            parsed = io.read_text(smiles.strip(), "smiles", DEFAULT_BOND_LENGTH, (0.0, 0.0))
        except ValueError as exc:
            raise HTTPException(422, f"smiles: {exc}")
        frags = [f for f in parsed.fragments if f.get("atoms")]
        if not frags:
            raise HTTPException(422, "smiles holds no structure")
        frag, expansions = frags[0], None
    else:
        src = fragment_source(body, single=True)
        frag, expansions = src.one, src.expansions
    return frag, expansions


@router.post("/api/chem/reactions/import")
def import_reaction(body: dict = Body(...)) -> dict:
    text = _text(body)
    length = body.get("bond_length", DEFAULT_BOND_LENGTH)
    if isinstance(length, bool) or not isinstance(length, (int, float)) or not 1 <= length <= 500:
        raise HTTPException(422, "bond_length must be a number of points from 1 to 500")
    try:
        return scheme.parse(text, body.get("format"), float(length), _point(body.get("origin")) or (72.0, 72.0))
    except reactions.ReactionError as exc:
        raise _failed(exc)


@router.post("/api/documents/{doc_id}/reactions/import", dependencies=GUARD)
async def insert_reaction(doc_id: str, body: dict = Body(...)) -> dict:
    text = _text(body)
    s, doc = _snapshot(doc_id)
    try:
        page = reactions.page_of(doc, body.get("page") if isinstance(body.get("page"), str) else None)
        ops, found = await asyncio.to_thread(scheme.insert_ops, doc, page, text, body.get("format"), _point(body.get("origin")))
    except reactions.ReactionError as exc:
        raise _failed(exc)
    out = await _commit(doc_id, "Insert reaction", ops, body, s.rev)
    return {**out, "page": page["id"], "format": found["format"], "objects": [o["id"] for o in found["objects"]],
            "reaction": found["reaction"], "warnings": found["warnings"]}


@router.get("/api/documents/{doc_id}/reactions/check")
def check_reactions(doc_id: str, page: str | None = None) -> dict:
    s, doc = _snapshot(doc_id)
    try:
        pages = [reactions.page_of(doc, page)] if page else [p for p in doc.get("pages") or [] if isinstance(p, dict)]
    except reactions.ReactionError as exc:
        raise _failed(exc)
    out = []
    for p in pages:
        steps = [{"reaction": r.get("id"), **balance.check(doc, st)} for r in p.get("reactions") or [] if isinstance(r, dict)
                 for st in r.get("steps") or [] if isinstance(st, dict)]
        out.append({"page": p.get("id"), "steps": steps, "resonance": balance.resonance(doc, p)})
    return {"rev": s.rev, "pages": out}


@router.get(STEP + "/check")
def check_step(doc_id: str, reaction_id: str, step_id: str) -> dict:
    s, doc = _snapshot(doc_id)
    _, _, step = _step(doc, reaction_id, step_id)
    return {"rev": s.rev, "reaction": reaction_id, **balance.check(doc, step)}


@router.post(STEP + "/balance", dependencies=GUARD)
async def balance_step(doc_id: str, reaction_id: str, step_id: str, body: dict = Body(default={})) -> dict:
    s, doc = _snapshot(doc_id)
    page, _, step = _step(doc, reaction_id, step_id)
    wanted = body.get("coefficients")
    if wanted is None:
        found = balance.check(doc, step)
        wanted = ((found.get("suggestion") or {}).get("coefficients"))
        if wanted is None:
            raise HTTPException(422, "This step has no balancing coefficients to apply: " + (
                "it is already balanced." if found["balanced"] else "add the missing co-products first (see check)."))
    elif not isinstance(wanted, dict) or not all(isinstance(k, str) and isinstance(v, int) and not isinstance(v, bool) and 1 <= v <= 999 for k, v in wanted.items()):
        raise HTTPException(422, "coefficients must map object ids to whole numbers from 1 to 999")
    ops = balance.coefficient_ops(reactions.step_path(page["id"], reaction_id, step_id), step, wanted)
    out = await _commit(doc_id, "Balance reaction", ops, body, s.rev)
    _, after = _snapshot(doc_id)
    _, _, step = _step(after, reaction_id, step_id)
    return {**out, "coefficients": step.get("coefficients") or {}, "check": balance.check(after, step)}


async def _view(doc_id: str, reaction_id: str, step_id: str) -> tuple[object, dict, dict, dict, dict]:
    s, doc = _snapshot(doc_id)
    page, reaction, step = _step(doc, reaction_id, step_id)
    try:
        derived = await asyncio.to_thread(STORE.derive_now, doc_id)
    except Exception:
        derived = None
    if derived is None or derived.get("rev") != s.rev:
        s, doc = _snapshot(doc_id)
        page, reaction, step = _step(doc, reaction_id, step_id)
    return s, doc, page, reaction, stoich.compute(doc, reaction, step, derived)


@router.get(STEP + "/stoich")
async def step_stoich(doc_id: str, reaction_id: str, step_id: str) -> dict:
    s, _, _, _, view = await _view(doc_id, reaction_id, step_id)
    return {"rev": s.rev, **view}


@router.post(STEP + "/stoich-table", dependencies=GUARD)
async def step_stoich_table(doc_id: str, reaction_id: str, step_id: str, body: dict = Body(default={})) -> dict:
    s, doc, page, _, view = await _view(doc_id, reaction_id, step_id)
    ops, table = stoich.table_ops(doc, page, view, reactions.used_ids(doc), _point(body.get("at")))
    out = await _commit(doc_id, "Stoichiometry grid", ops, body, s.rev)
    return {**out, "table": table["id"], "stoich": view}
