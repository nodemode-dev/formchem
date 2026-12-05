import asyncio
import math

from fastapi import APIRouter, Body, Depends, HTTPException, Request
from rdkit import Chem

from app.core import window_key
from app.services import helm
from app.services.chem import DEFAULT_BOND_LENGTH, ids, perceive

router = APIRouter()
MAX_HELM = 100_000
MAX_SMILES = 50_000
MAX_MOLFILE = 5_000_000
MAX_ATOMS = 5000


def _guard(request: Request) -> None:
    window_key.require(request)


GUARD = [Depends(_guard)]


def _num(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def _bond_length(body: dict) -> float:
    value = body.get("bond_length")
    if value is None:
        return DEFAULT_BOND_LENGTH
    if not _num(value) or not 1 <= value <= 500:
        raise HTTPException(422, "bond_length must be a number of points from 1 to 500")
    return float(value)


def _coord(body: dict, key: str) -> float:
    v = body.get(key)
    if v is None:
        return 0.0
    if not _num(v) or not -100_000 <= v <= 100_000:
        raise HTTPException(422, f"{key} must be a number of points from -100000 to 100000")
    return float(v)


def _structure(body: dict) -> tuple[Chem.Mol | None, str | None]:
    smiles, block, frag = body.get("smiles"), body.get("molfile"), body.get("fragment")
    if isinstance(smiles, str) and smiles.strip():
        if len(smiles) > MAX_SMILES:
            raise HTTPException(413, "smiles is too long")
        mol = Chem.MolFromSmiles(smiles.strip())
        return mol, None if mol is not None else "smiles is not a valid SMILES."
    if isinstance(block, str) and block.strip():
        if len(block) > MAX_MOLFILE:
            raise HTTPException(413, "molfile is too long")
        mol = Chem.MolFromMolBlock(block)
        return mol, None if mol is not None else "molfile could not be read as a molecule."
    if isinstance(frag, dict):
        from app.routers.chem import _fragment
        checked = _fragment({"fragment": frag})
        if len(checked["atoms"]) > MAX_ATOMS:
            raise HTTPException(422, f"fragments over {MAX_ATOMS} atoms are not written as HELM")
        expansions = body.get("expansions") if isinstance(body.get("expansions"), dict) else None
        conv = perceive.prepare(checked, expansions)
        if any(a.GetAtomicNum() == 0 for a in conv.mol.GetAtoms()):
            return None, "The structure holds labels, R-groups or any-atoms, which have no HELM monomer."
        text = ids.smiles(ids.identifier_mol(conv.mol))
        mol = Chem.MolFromSmiles(text) if text else None
        return mol, None if mol is not None else "The structure could not be read as a molecule (check valences)."
    raise HTTPException(422, "give fragment, smiles or molfile")


@router.post("/api/helm/parse", dependencies=GUARD)
async def parse(body: dict = Body(...)) -> dict:
    text = body.get("helm")
    if not isinstance(text, str):
        raise HTTPException(422, "helm is required")
    if len(text) > MAX_HELM:
        raise HTTPException(413, f"helm is longer than {MAX_HELM:,} characters")
    draw = body.get("draw") is not False
    return await asyncio.to_thread(helm.read, text, _bond_length(body), (_coord(body, "x"), _coord(body, "y")), draw)


@router.post("/api/helm/from-structure", dependencies=GUARD)
async def from_structure(body: dict = Body(...)) -> dict:
    mol, why = await asyncio.to_thread(_structure, body)
    if mol is None:
        return {"ok": False, "helm": None, "method": helm.method(), "warnings": [], "reason": why}
    return await asyncio.to_thread(helm.from_mol, mol)


@router.get("/api/helm/monomers", dependencies=GUARD)
def monomer_list() -> dict:
    lib = helm.monomers.library()
    rows = [m.as_dict() for kind in lib.by_polymer.values() for m in kind.values()]
    return {"version": lib.version, "source": lib.source, "count": len(rows), "monomers": rows, "method": helm.method()}
