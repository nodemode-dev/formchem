import math

from fastapi import APIRouter, HTTPException

from app.services import templates

router = APIRouter()


def _bond_length(value: float | None) -> float | None:
    if value is None:
        return None
    if not math.isfinite(value) or not 1 <= value <= 500:
        raise HTTPException(422, "bond_length must be a number of points from 1 to 500")
    return value


@router.get("/api/templates")
def list_templates(objects: bool = False) -> dict:
    return templates.listing(with_objects=objects)


@router.get("/api/glassware")
def list_glassware(objects: bool = False) -> dict:
    return templates.glassware_listing(with_objects=objects)


@router.get("/api/glassware/{item_id}")
def get_glassware(item_id: str) -> dict:
    try:
        found = templates.glassware_item(item_id)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    if found is None:
        raise HTTPException(404, f"no glassware {item_id}")
    return found


@router.get("/api/templates/{template_id}")
def get_template(template_id: str, bond_length: float | None = None) -> dict:
    try:
        found = templates.fragment(template_id, _bond_length(bond_length))
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    if found is None:
        raise HTTPException(404, f"no template {template_id}")
    return found
