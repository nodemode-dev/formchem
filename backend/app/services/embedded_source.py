import base64
import binascii
import json
import re
import struct
from pathlib import Path

from app import __version__
from app.services import model

MIME = "application/x-formchem+json"
PNG_KEYWORD = MIME.encode("latin-1")
SVG_NS = "https://formai.tools/ns/formchem/1"
SUFFIXES = (".svg", ".png", ".pdf", ".eps")
READ_LIMIT = 64 * 1024 * 1024
EPS_LINE = b"%FormChemSource:"
PDF_MARK = b"/Subtype /application#2Fx-formchem+json"
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
EPS_BINARY = b"\xc5\xd0\xd3\xc6"
_SVG_SOURCE = re.compile(rb"<(?:[\w-]+:)?source\b[^>]*application/x-formchem\+json[^>]*>([^<]*)<", re.S)
_PDF_LENGTH = re.compile(rb"/Length\s+(\d+)")


def can_open(path: str | Path) -> bool:
    return Path(path).suffix.lower() in SUFFIXES


def read_text(data: bytes | str) -> dict | None:
    try:
        doc = json.loads(data)
    except (ValueError, UnicodeDecodeError):
        return None
    if not isinstance(doc, dict) or doc.get("format") != "formchem":
        return None
    if not isinstance(doc.get("pages"), list) or not doc["pages"] or not isinstance(doc.get("objects"), dict):
        return None
    return doc


def _b64(raw: bytes) -> bytes | None:
    try:
        return base64.b64decode(re.sub(rb"\s+", b"", raw), validate=True)
    except (binascii.Error, ValueError):
        return None


def from_svg(data: bytes) -> dict | None:
    found = _SVG_SOURCE.search(data)
    if not found:
        return None
    raw = _b64(found.group(1))
    return read_text(raw) if raw else None


def from_png(data: bytes) -> dict | None:
    if not data.startswith(PNG_SIGNATURE):
        return None
    at = len(PNG_SIGNATURE)
    while at + 12 <= len(data):
        (length,) = struct.unpack(">I", data[at:at + 4])
        kind = data[at + 4:at + 8]
        body = data[at + 8:at + 8 + length]
        at += 12 + length
        if kind == b"IEND":
            break
        if kind != b"iTXt" or not body.startswith(PNG_KEYWORD + b"\0"):
            continue
        rest = body[len(PNG_KEYWORD) + 1:]
        compressed = rest[:1] == b"\1"
        rest = rest[2:]
        rest = rest[rest.index(b"\0") + 1:]
        rest = rest[rest.index(b"\0") + 1:]
        if compressed:
            import zlib
            rest = zlib.decompress(rest)
        return read_text(rest)
    return None


def from_pdf(data: bytes) -> dict | None:
    mark = data.find(PDF_MARK)
    if mark < 0:
        return None
    start = data.rfind(b"<<", 0, mark)
    stream = data.find(b"stream", mark)
    found = list(_PDF_LENGTH.finditer(data, start, stream)) if stream > 0 else []
    if not found:
        return None
    length = found[-1]
    at = stream + 6
    if data[at:at + 1] == b"\r":
        at += 1
    if data[at:at + 1] == b"\n":
        at += 1
    return read_text(data[at:at + int(length.group(1))])


def from_eps(data: bytes) -> dict | None:
    if data.startswith(EPS_BINARY):
        offset, length = struct.unpack("<II", data[4:12])
        data = data[offset:offset + length]
    lines = [line[len(EPS_LINE):].strip() for line in data.splitlines() if line.startswith(EPS_LINE)]
    if not lines:
        return None
    raw = _b64(b"".join(lines))
    return read_text(raw) if raw else None


def extract(data: bytes) -> dict | None:
    if data.startswith(PNG_SIGNATURE):
        return from_png(data)
    if data.startswith(b"%PDF"):
        return from_pdf(data)
    if data.startswith(b"%!PS") or data.startswith(EPS_BINARY):
        return from_eps(data)
    head = data.lstrip()[:1]
    if head == b"{":
        return read_text(data)
    return from_svg(data)


def open_picture(path: str | Path) -> tuple[dict, list[str]]:
    p = Path(path)
    with open(p, "rb") as fh:
        data = fh.read(READ_LIMIT + 1)
    if len(data) > READ_LIMIT:
        raise ValueError(f"{p.name} is larger than {READ_LIMIT // (1024 * 1024)} MB.")
    doc = extract(data)
    if doc is None:
        raise ValueError(f"{p.name} has no FormChem drawing inside; only pictures exported by FormChem can be opened as drawings.")
    version = doc.get("format_version")
    if isinstance(version, int) and not isinstance(version, bool) and version > model.FORMAT_VERSION:
        raise ValueError(f"{p.name} was made by a newer FormChem; update FormChem to open it.")
    doc = dict(doc)
    doc.pop("derived", None)
    doc.pop("media", None)
    doc["id"] = model.new_id("d")
    doc["title"] = p.stem
    now = model.now_iso()
    doc["created"] = now
    doc["modified"] = now
    meta = dict(doc.get("meta") or {})
    meta["app"] = f"formchem {__version__}"
    doc["meta"] = meta
    errors = model.validate(doc)
    if errors:
        raise ValueError(f"The drawing inside {p.name} is not valid: {errors[0]}")
    return doc, [f"Opened the drawing kept inside {p.name}."]
