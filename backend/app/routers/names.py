import asyncio
import copy
import math

from fastapi import APIRouter, Body, Depends, HTTPException, Request
from rdkit import Chem

from app.core import window_key
from app.services import names
from app.services import ops as opsmod
from app.services.chem import DEFAULT_BOND_LENGTH, ENGINE, ids, io, perceive
from app.services.store import STORE

router = APIRouter()
MAX_NAME = 300
MAX_SMILES = 20000
MAX_ATOMS = 500


def _guard(request: Request) -> None:
    window_key.require(request)


GUARD = [Depends(_guard)]


def _name(body: dict) -> str:
    text = body.get("name")
    if not isinstance(text, str) or not text.strip():
        raise HTTPException(422, "name is required")
    if len(text) > MAX_NAME:
        raise HTTPException(413, f"name is longer than {MAX_NAME} characters")
    return text.strip()


def _engine(body: dict):
    wanted = body.get("engine")
    if wanted is not None and not isinstance(wanted, str):
        raise HTTPException(422, "engine must be an engine id")
    try:
        return names.engine(wanted or None)
    except KeyError as exc:
        raise HTTPException(404, str(exc).strip("'\""))


def _num(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def _bond_length(body: dict) -> float:
    value = body.get("bond_length")
    if value is None:
        return DEFAULT_BOND_LENGTH
    if not _num(value) or not 1 <= value <= 500:
        raise HTTPException(422, "bond_length must be a number of points from 1 to 500")
    return float(value)


def _coord(body: dict, key: str) -> float | None:
    v = body.get(key)
    if v is None:
        return None
    if not _num(v) or not -100_000 <= v <= 100_000:
        raise HTTPException(422, f"{key} must be a number of points from -100000 to 100000")
    return float(v)


def _display(result) -> str:
    return result.name.strip()[:200]


def resolve(name: str, engine_id: str | None = None, bond_length: float = DEFAULT_BOND_LENGTH,
            origin: tuple[float, float] = (0.0, 0.0)) -> dict:
    engine = names.engine(engine_id)
    result = engine.to_structure(name)
    out = result.as_dict()
    out["fragment"] = None
    out["formula"] = None
    if result.smiles:
        parsed = io.read_text(result.smiles, "smiles", bond_length, origin)
        frags = [f for f in parsed.fragments if f.get("atoms")]
        if len(frags) == 1:
            frags[0]["name"] = _display(result)
        out["fragment"] = frags[0] if len(frags) == 1 else None
        out["fragments"] = frags
        out["formula"] = ids.formula(Chem.MolFromSmiles(result.smiles))
        out["warnings"].extend(w for w in parsed.warnings if isinstance(w, dict) and w.get("code") != "coordinates_generated")
        out["layout"] = ENGINE
    return out


def name_mol(mol: Chem.Mol, engine_id: str | None = None) -> dict:
    return names.engine(engine_id).to_name(mol).as_dict()


def _mol_from(body: dict) -> tuple[Chem.Mol, list[dict]]:
    smiles = body.get("smiles")
    frag = body.get("fragment")
    if isinstance(smiles, str) and smiles.strip():
        if len(smiles) > MAX_SMILES:
            raise HTTPException(413, "smiles is too long")
        mol = Chem.MolFromSmiles(smiles.strip())
        if mol is None:
            raise HTTPException(422, "smiles is not a valid SMILES")
        return mol, []
    if isinstance(frag, dict):
        from app.routers.chem import _fragment
        checked = _fragment({"fragment": frag})
        if len(checked["atoms"]) > MAX_ATOMS:
            raise HTTPException(422, f"fragments over {MAX_ATOMS} atoms are not named")
        expansions = body.get("expansions") if isinstance(body.get("expansions"), dict) else None
        conv = perceive.prepare(checked, expansions)
        if any(a.GetAtomicNum() == 0 for a in conv.mol.GetAtoms()):
            return None, [{"code": "labels", "text": "The structure holds labels, R-groups or any-atoms, which have no name."}]
        text = ids.smiles(ids.identifier_mol(conv.mol))
        mol = Chem.MolFromSmiles(text) if text else None
        if mol is None:
            return None, [{"code": "invalid", "text": "The structure could not be read as a molecule (check valences)."}]
        return mol, [w for w in conv.warnings if isinstance(w, dict) and w.get("code") in ("unknown_label", "bad_expansion")]
    raise HTTPException(422, "give smiles or fragment")


@router.get("/api/names/engines")
def engines() -> dict:
    out = names.listing()
    for row in out:
        stats = getattr(names.engine(row["id"]), "stats", None)
        if stats is not None:
            row["stats"] = stats.as_dict()
    return {"engines": out}


@router.post("/api/names/to-structure")
async def to_structure(body: dict = Body(...)) -> dict:
    text = _name(body)
    engine = _engine(body)
    return await asyncio.to_thread(resolve, text, engine.id, _bond_length(body), (_coord(body, "x") or 0.0, _coord(body, "y") or 0.0))


@router.post("/api/names/to-name")
async def to_name(body: dict = Body(...)) -> dict:
    engine = _engine(body)
    mol, notes = await asyncio.to_thread(_mol_from, body)
    if mol is None:
        return {"names": [], "engine": engine.id, "version": engine.version, "inchikey": None, "warnings": notes,
                "reason": notes[0]["text"] if notes else "There is no structure to name."}
    out = await asyncio.to_thread(name_mol, mol, engine.id)
    out["warnings"] = notes + out["warnings"]
    return out


@router.post("/api/documents/{doc_id}/names/insert", dependencies=GUARD)
async def insert_name(doc_id: str, body: dict = Body(...)) -> dict:
    from app.services import agent_draw
    text = _name(body)
    engine = _engine(body)
    x, y = _coord(body, "x"), _coord(body, "y")
    try:
        s = STORE.get(doc_id)
    except KeyError:
        raise HTTPException(404, f"No open drawing has the id {doc_id}.")
    with s.lock:
        doc = copy.deepcopy(s.doc)
        rev = s.rev
    result = await asyncio.to_thread(engine.to_structure, text)
    if not result.ok:
        raise HTTPException(422, {"message": result.error["text"] if result.error else "The name could not be read.", "error": result.error})
    page = body.get("page") if isinstance(body.get("page"), str) else None
    try:
        ops, objects, notes = await asyncio.to_thread(agent_draw.structure_ops, doc, result.smiles, "smiles", page, x, y, _display(result))
    except agent_draw.DrawError as exc:
        raise HTTPException(422, str(exc))
    origin = body.get("origin") if body.get("origin") in ("user", "system") else "user"
    client = body.get("client") if isinstance(body.get("client"), str) and body.get("client") else None
    try:
        applied = await STORE.apply(doc_id, {"label": f"Insert {_display(result)}", "ops": ops}, origin, client=client)
    except opsmod.OpError as exc:
        raise HTTPException(409, {"message": str(exc), "errors": exc.errors})
    except KeyError:
        raise HTTPException(404, f"The drawing {doc_id} was closed.")
    out = result.as_dict()
    out.update({"changed": True, "tx": applied["tx"], "rev": applied.get("rev", rev), "objects": objects})
    out["warnings"] = list(out["warnings"]) + [n for n in notes if isinstance(n, dict)]
    return out
