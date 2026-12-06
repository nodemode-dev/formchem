import asyncio
import copy
from dataclasses import dataclass, field

from fastapi import APIRouter, HTTPException, Request

from app.core import window_key
from app.routers.chem import MAX_TEXT, _bond_length, _expansions, _fragment, _num
from app.services import ops as opsmod
from app.services.chem import ENGINE, abbrev, check, convert, hydrogens, ids, isotopes, markush, mass, perceive, props, query, search, standardise, stereo, superatom, v3000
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
    out.update(doc.get("expansions") or {})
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
    return {"abbreviations": abbrev.library(), "user_file": str(path) if path else None, "user_errors": abbrev.user_errors(),
            "categories": list(abbrev.USER_CATEGORIES), "method": abbrev.METHOD}


@router.get("/api/analysis/abbreviations/preview")
async def abbreviation_preview(label: str = "", smiles: str = "", bonds: int = 1) -> dict:
    out = await run(abbrev.preview, label.strip(), smiles.strip(), max(1, min(2, bonds)))
    if out is None:
        raise HTTPException(404, f"{label or smiles} is not a library abbreviation or a condensed formula.")
    return out


@router.post("/api/analysis/abbreviations")
async def define_abbreviation(body: dict, request: Request) -> dict:
    window_key.require(request)
    label = body.get("label")
    if not isinstance(label, str) or not label.strip():
        raise HTTPException(422, "label is required")
    smiles = body.get("smiles")
    if smiles is None:
        src = source(body, single=True)
        atoms = _atoms(body)
        if not atoms:
            raise HTTPException(422, "give smiles, or atoms (the selected group) with the fragment or doc and object")
        smiles = await run(_selection_smiles, src, atoms)
    if not isinstance(smiles, str) or len(smiles) > MAX_TEXT:
        raise HTTPException(422, "smiles must be a SMILES text with * at the attachment point")
    rev = body.get("reversed")
    cat = body.get("category")
    entry = await run(abbrev.save_user, label, smiles, rev if isinstance(rev, str) else None, cat if isinstance(cat, str) else None,
                      body.get("prefer") is True, body.get("replace") is True)
    return {"abbreviation": entry, "abbreviations": abbrev.library()}


def _selection_smiles(src: Source, atoms: list[str]) -> str:
    frag = src.one
    sel = {a for a in atoms if a in (frag.get("atoms") or {})}
    if not sel or len(sel) == len(frag.get("atoms") or {}):
        raise ValueError("select the group's atoms, not the whole structure: the group needs one bond to the rest")
    crossing = [b for b in (frag.get("bonds") or {}).values() if (b["a"] in sel) != (b["b"] in sel)]
    if len(crossing) != 1:
        raise ValueError(f"the selected group has {len(crossing)} bonds to the rest of the structure; Define Abbreviation needs exactly one")
    return superatom.substituent_smiles(frag, sel, crossing, src.expansions)


@router.delete("/api/analysis/abbreviations/{label}")
async def delete_abbreviation(label: str, request: Request) -> dict:
    window_key.require(request)
    removed = await run(abbrev.remove_user, label)
    if not removed:
        raise HTTPException(404, f"{label} is not in your abbreviation library.")
    return {"removed": label, "abbreviations": abbrev.library()}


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


def _atoms(body: dict, key: str = "atoms") -> list[str] | None:
    value = body.get(key)
    if value is None:
        return None
    if not isinstance(value, list) or not all(isinstance(i, str) for i in value):
        raise HTTPException(422, f"{key} must be a list of atom ids")
    return value


async def finish(body: dict, src: Source, result: dict) -> dict:
    tx = result.get("tx")
    if body.get("apply") is not True or not tx:
        return result
    if src.doc is None:
        raise HTTPException(422, "apply needs doc: send the document id instead of a fragment")
    if not tx["ops"]:
        return {**result, "applied": None}
    try:
        done = await STORE.apply(src.doc, {"label": tx["label"], "ops": tx["ops"]}, "user")
    except opsmod.OpError as exc:
        raise HTTPException(409, {"message": str(exc), "errors": exc.errors})
    except KeyError:
        raise HTTPException(404, f"The drawing {src.doc} was closed.")
    return {**result, "applied": {"tx": done["tx"], "rev": done["rev"]}}


@router.post("/api/analysis/stereo-groups")
async def stereo_groups(body: dict) -> dict:
    src = source(body, single=True)
    frag = src.one
    change = body.get("set")
    groups = None
    if change is not None:
        if not isinstance(change, dict) or change.get("kind") not in stereo.KINDS:
            raise HTTPException(422, "set needs kind abs, and or or, and atoms")
        n = change.get("n")
        if n is not None and (not isinstance(n, int) or isinstance(n, bool) or n < 1):
            raise HTTPException(422, "n must be a group number from 1")
        groups = stereo.regroup(frag, change["kind"], _atoms(change) or [], n)
    set_chiral = "chiral" in body
    flag = body.get("chiral")
    if set_chiral and flag not in (None, *convert.CHIRAL_FLAGS):
        raise HTTPException(422, "chiral must be absolute, relative, racemic or null")
    out = await run(stereo.preview, frag, groups, flag, set_chiral, src.expansions)
    if groups is not None or set_chiral:
        out["tx"] = stereo.groups_tx(frag, groups, flag, set_chiral)
    return await finish(body, src, out)


@router.post("/api/analysis/wedges")
async def wedges(body: dict) -> dict:
    src = source(body, single=True)
    wanted = body.get("cip")
    if wanted is not None and (not isinstance(wanted, dict) or any(v not in ("R", "S") for v in wanted.values())):
        raise HTTPException(422, "cip must map atom ids to R or S")
    coords = body.get("coords3d")
    if coords is not None and (not isinstance(coords, dict) or any(not isinstance(v, list) or len(v) != 3 or not all(_num(x) for x in v) for v in coords.values())):
        raise HTTPException(422, "coords3d must map atom ids to [x, y, z]")
    out = await run(stereo.rewedge, src.one, src.expansions, _atoms(body), wanted, coords)
    return await finish(body, src, out)


@router.post("/api/analysis/expand")
async def expand(body: dict) -> dict:
    src = source(body, single=True)
    length = _bond_length(body) if body.get("bond_length") is not None else None
    out = await run(superatom.expand, src.one, _atoms(body), src.expansions, length, src.used, src.elsewhere, src.doc is not None)
    return await finish(body, src, out)


@router.post("/api/analysis/contract")
async def contract(body: dict) -> dict:
    src = source(body, single=True)
    atoms = _atoms(body)
    if not atoms:
        raise HTTPException(422, "atoms (the selected substituent) is required")
    label = body.get("label")
    if label is not None and (not isinstance(label, str) or not label.strip() or len(label) > 40):
        raise HTTPException(422, "label must be a short text")
    out = await run(superatom.contract, src.one, atoms, label.strip() if label else None, src.expansions, src.has_map, src.used)
    return await finish(body, src, out)


@router.post("/api/analysis/add-h")
async def add_h(body: dict) -> dict:
    src = source(body, single=True)
    out = await run(hydrogens.add_hydrogens, src.one, src.expansions, _atoms(body), src.used)
    return await finish(body, src, out)


@router.post("/api/analysis/remove-h")
async def remove_h(body: dict) -> dict:
    src = source(body, single=True)
    out = await run(hydrogens.remove_hydrogens, src.one, src.expansions, _atoms(body))
    return await finish(body, src, out)


def _text(body: dict) -> str:
    text = body.get("text")
    if not isinstance(text, str) or not text.strip():
        raise HTTPException(422, "text is required")
    if len(text) > MAX_TEXT:
        raise HTTPException(413, "text is too large")
    return text


def _origin(body: dict) -> tuple[float, float]:
    origin = body.get("origin")
    if isinstance(origin, list) and len(origin) == 2 and all(_num(v) for v in origin):
        return float(origin[0]), float(origin[1])
    return 72.0, 72.0


def _limit(body: dict, key: str, default: int, top: int) -> int:
    value = body.get(key, default)
    if not isinstance(value, int) or isinstance(value, bool) or not 1 <= value <= top:
        raise HTTPException(422, f"{key} must be a whole number from 1 to {top}")
    return value


@router.post("/api/analysis/smarts/export")
async def smarts_export(body: dict) -> dict:
    src = source(body, single=True)
    text, notes = await run(query.to_smarts, src.one, src.expansions, _atoms(body))
    return {"smarts": text, "warnings": notes, "engine": ENGINE}


@router.post("/api/analysis/smarts/import")
async def smarts_import(body: dict) -> dict:
    frag, notes = await run(query.from_smarts, _text(body), _bond_length(body), _origin(body))
    return {"format": "smarts", "fragments": [frag], "warnings": notes}


@router.post("/api/analysis/substructure")
async def substructure(body: dict) -> dict:
    smarts = body.get("smarts")
    if smarts is not None and (not isinstance(smarts, str) or not smarts.strip()):
        raise HTTPException(422, "smarts must be a SMARTS string")
    pattern = None
    src = source({k: v for k, v in body.items() if k != "object"}) if body.get("doc") is not None else None
    if smarts is None:
        named = body.get("query_object")
        if src is not None and isinstance(named, str):
            if named not in src.members:
                raise HTTPException(404, f"{named} is not a fragment of {src.doc}.")
            pattern = src.members[named]
        elif isinstance(body.get("query"), dict):
            pattern = _fragment({"fragment": body["query"]})
        else:
            raise HTTPException(422, "give query (a fragment), query_object (a fragment of doc) or smarts")
    if src is not None:
        targets = {k: f for k, f in src.fragments.items() if not pattern or k != pattern.get("id")}
        expansions = src.expansions
    else:
        given = body.get("fragments")
        if not isinstance(given, dict) or not given:
            raise HTTPException(422, "give doc (with optional objects) or fragments, a map of fragment id to fragment")
        targets = {k: _fragment({"fragment": {"id": k, **f}}) for k, f in given.items() if isinstance(f, dict)}
        expansions = _expansions(body)
    return await run(search.substructure, targets, pattern, smarts, expansions, _limit(body, "max_hits", search.MAX_HITS, 100_000), body.get("chirality") is True)


@router.get("/api/analysis/standardise")
def standardise_steps() -> dict:
    return {"steps": [{"step": k, "label": label, "method": method, "default": k in standardise.DEFAULT} for k, label, method in standardise.STEPS], "engine": ENGINE}


@router.post("/api/analysis/standardise")
async def standardise_structures(body: dict) -> dict:
    src = source(body)
    try:
        steps = standardise.parse_steps(body.get("steps"))
    except ValueError as exc:
        raise _unprocessable(exc)
    if not steps:
        raise HTTPException(422, "choose at least one standardise step")
    doc = None
    if src.doc is not None:
        try:
            s = STORE.get(src.doc)
        except KeyError:
            raise HTTPException(404, f"No open drawing has the id {src.doc}.")
        with s.lock:
            doc = copy.deepcopy(s.doc)
    out = await run(standardise.standardise_fragments, src.fragments, steps, src.expansions, doc)
    return await finish(body, src, out)


@router.post("/api/analysis/molfile")
async def molfile(body: dict) -> dict:
    src = source(body, single=True)
    text, notes = await run(v3000.write, src.one, src.expansions, src.members)
    return {"to": "molfile3000", "text": text, "warnings": notes, "engine": ENGINE}


@router.post("/api/analysis/molfile/import")
async def molfile_import(body: dict) -> dict:
    frags, notes = await run(v3000.read, _text(body), _bond_length(body), _origin(body))
    return {"format": "molfile3000", "fragments": frags, "warnings": notes}


@router.post("/api/analysis/markush")
async def enumerate_markush(body: dict) -> dict:
    src = source(body, single=True)
    limit = _limit(body, "limit", markush.LIMIT, markush.HARD_LIMIT)
    out = await run(markush.enumerate_structures, src.one, src.members, src.expansions, limit, body.get("force") is True)
    out["groups"] = markush.describe(src.one, src.members)["groups"]
    return out


def _threshold(value) -> float:
    if value is None:
        return isotopes.THRESHOLD
    if not _num(value) or not 0 <= value <= 100:
        raise HTTPException(422, "threshold must be a percent of the base peak from 0 to 100")
    return float(value)


def _resolution(value) -> str | float:
    if isinstance(value, str) and value.strip() and value.strip() != isotopes.UNIT:
        try:
            value = float(value)
        except ValueError:
            raise HTTPException(422, "resolution must be \"unit\" or a resolving power such as 20000") from None
    try:
        return isotopes.resolution_of(value)
    except ValueError as exc:
        raise _unprocessable(exc) from None


@router.get("/api/analysis/isotope-pattern")
async def isotope_pattern_of_formula(formula: str = "", threshold: float | None = None, resolution: str | None = None) -> dict:
    if not formula.strip() or len(formula) > 2000:
        raise HTTPException(422, "give a formula such as C13H18O2")
    level = _threshold(threshold)
    res = _resolution(resolution)

    def compute() -> dict:
        counts, charge = isotopes.parse_formula(formula)
        return {**isotopes.from_counts(counts, charge, level, res), "warnings": [], "engine": ENGINE}
    return await run(compute)


@router.post("/api/analysis/isotope-pattern")
async def isotope_pattern(body: dict) -> dict:
    src = source(body)
    level = _threshold(body.get("threshold"))
    res = _resolution(body.get("resolution"))
    return await run(_each, src, lambda f: isotopes.pattern(f, src.expansions, level, res))


@router.post("/api/analysis/fragments")
async def mass_fragments(body: dict) -> dict:
    src = source(body)
    bonds = [b for b in body.get("bonds") or [] if isinstance(b, str)]
    return await run(_each, src, lambda f: mass.fragments(perceive.prepare(f, src.expansions), bonds))


@router.post("/api/analysis/inchi-enhanced")
async def inchi_enhanced(body: dict) -> dict:
    src = source(body)
    return await run(_each, src, lambda f: ids.inchi_enhanced(ids.identifier_mol(perceive.prepare(f, src.expansions).mol)))


def _aromaticity(frag: dict, expansions: dict | None, model: str) -> dict:
    m = perceive.in_model(ids.identifier_mol(perceive.prepare(frag, expansions).mol), model)
    return {"model": model, "smiles": ids.smiles(m), "rings": len(perceive.aromatic_rings(m)), "method": perceive.AROMATICITY_MODELS[model][1]}


@router.post("/api/analysis/aromaticity")
async def aromaticity(body: dict) -> dict:
    src = source(body)
    model = str(body.get("model") or "default")
    if model not in perceive.AROMATICITY_MODELS:
        raise HTTPException(422, f"model must be one of {', '.join(perceive.AROMATICITY_MODELS)}")
    return await run(_each, src, lambda f: _aromaticity(f, src.expansions, model))
