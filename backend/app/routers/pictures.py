import asyncio
import base64
import xml.etree.ElementTree as ET

from fastapi import APIRouter, Body, Depends, HTTPException, Request

from app.core import window_key
from app.services.pictures import eps, fonts, pdf, svgdraw, svgout

router = APIRouter()

SVG_LIMIT = 80 * 1024 * 1024
FACE_LIMIT = 16
TEXT_LIMIT = 20000
WRITERS = {"pdf": (pdf.write, "application/pdf"), "pdfa": (pdf.write_pdfa, "application/pdf"), "eps": (eps.write, "application/postscript"), "svg": (None, "image/svg+xml")}


def _guard(request: Request) -> None:
    window_key.require(request)


GUARD = [Depends(_guard)]


@router.get("/api/pictures/capabilities")
def capabilities() -> dict:
    return {"formats": sorted(WRITERS), "fonts": fonts.available()}


def _subset_all(faces: list) -> dict:
    out, missing = [], []
    for raw in faces[:FACE_LIMIT]:
        if not isinstance(raw, dict):
            continue
        family = raw.get("family") if isinstance(raw.get("family"), str) else "Arimo"
        bold, italic = raw.get("bold") is True, raw.get("italic") is True
        text = raw.get("text") if isinstance(raw.get("text"), str) else ""
        try:
            data = fonts.subset_woff(family, bold, italic, text[:TEXT_LIMIT])
        except Exception as exc:
            missing.append({"family": family, "bold": bold, "italic": italic, "reason": str(exc)})
            continue
        out.append({"family": fonts.bundled(family), "bold": bold, "italic": italic, "woff": base64.b64encode(data).decode("ascii")})
    return {"faces": out, "missing": missing}


@router.post("/api/pictures/fonts", dependencies=GUARD)
async def subset_fonts(body: dict = Body(...)) -> dict:
    faces = body.get("faces")
    if not isinstance(faces, list):
        raise HTTPException(400, "List the faces to embed.")
    if not fonts.available():
        return {"faces": [], "missing": [{"reason": "fontTools is not installed in the engine"}]}
    return await asyncio.to_thread(_subset_all, faces)


def _background(raw: object) -> tuple | None:
    if not isinstance(raw, str) or raw in ("", "transparent", "none"):
        return None
    return svgdraw.colour(raw)


def _convert(fmt: str, svg: str, title: str, source: str | None, background: tuple | None) -> tuple[bytes, list[str]]:
    if fmt == "svg":
        return svgout.outline_text(svg)
    drawing = svgdraw.read(svg)
    writer, _ = WRITERS[fmt]
    return writer(drawing, title, source, background)


@router.post("/api/pictures/convert", dependencies=GUARD)
async def convert(body: dict = Body(...)) -> dict:
    fmt = body.get("format")
    if fmt not in WRITERS:
        raise HTTPException(400, f"FormChem converts pictures to {' and '.join(f.upper() for f in sorted(WRITERS))}.")
    svg = body.get("svg")
    if not isinstance(svg, str) or not svg.strip():
        raise HTTPException(400, "Send the picture as SVG text.")
    if len(svg) > SVG_LIMIT:
        raise HTTPException(413, "The picture is too large to convert.")
    source = body.get("source") if isinstance(body.get("source"), str) and body.get("source") else None
    title = body.get("title") if isinstance(body.get("title"), str) else ""
    try:
        data, warnings = await asyncio.to_thread(_convert, fmt, svg, title, source, _background(body.get("background")))
    except (ET.ParseError, ValueError) as exc:
        raise HTTPException(400, f"Could not read the picture: {exc}")
    return {"base64": base64.b64encode(data).decode("ascii"), "mime": WRITERS[fmt][1], "bytes": len(data), "warnings": warnings}
