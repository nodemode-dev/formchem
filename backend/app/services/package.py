import copy
import io
import json
import mimetypes
import zipfile
import zlib
from pathlib import Path

from app.core import config, files
from app.services import model

MIMETYPE = "application/x-formchem"
EXT = ".fchem"
DOCUMENT = "document.json"
MAX_MEMBERS = 20000
STAMP = (2026, 1, 1, 0, 0, 0)
STORED_MEDIA = (".png", ".jpg", ".gif", ".webp")
EXT_BY_MIME = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/gif": ".gif",
    "image/webp": ".webp",
    "image/svg+xml": ".svg",
    "image/tiff": ".tif",
    "image/bmp": ".bmp",
    "application/pdf": ".pdf",
    "chemical/x-jcamp-dx": ".jdx",
    "chemical/x-pdb": ".pdb",
    "chemical/x-mmcif": ".cif",
    "chemical/x-mdl-sdfile": ".sdf",
    "chemical/x-mdl-molfile": ".mol",
}


class PackageError(ValueError):
    pass


def media_ext(mime: str | None) -> str:
    mime = str(mime or "").lower()
    return EXT_BY_MIME.get(mime) or mimetypes.guess_extension(mime) or ".bin"


def _jpeg_size(data: bytes) -> tuple[int, int] | None:
    i = 2
    while i + 9 < len(data):
        if data[i] != 0xFF:
            i += 1
            continue
        marker = data[i + 1]
        if marker in (0xD8, 0x01) or 0xD0 <= marker <= 0xD7 or marker == 0xFF:
            i += 1 if marker == 0xFF else 2
            continue
        length = int.from_bytes(data[i + 2:i + 4], "big")
        if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
            return int.from_bytes(data[i + 7:i + 9], "big"), int.from_bytes(data[i + 5:i + 7], "big")
        i += 2 + length
    return None


def _webp_size(data: bytes) -> tuple[int, int] | None:
    chunk = data[12:16]
    if chunk == b"VP8 " and len(data) >= 30:
        return int.from_bytes(data[26:28], "little") & 0x3FFF, int.from_bytes(data[28:30], "little") & 0x3FFF
    if chunk == b"VP8L" and len(data) >= 25:
        bits = int.from_bytes(data[21:25], "little")
        return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
    if chunk == b"VP8X" and len(data) >= 30:
        return int.from_bytes(data[24:27], "little") + 1, int.from_bytes(data[27:30], "little") + 1
    return None


def _is_svg(head: bytes) -> bool:
    return head.startswith((b"<svg", b"<?xml", b"<!doctype svg", b"<!--")) and b"<svg" in head


def sniff_image(data: bytes) -> dict | None:
    size: tuple[int, int] | None = None
    if data.startswith(b"\x89PNG\r\n\x1a\n") and len(data) >= 24:
        mime, size = "image/png", (int.from_bytes(data[16:20], "big"), int.from_bytes(data[20:24], "big"))
    elif data.startswith(b"\xff\xd8\xff"):
        mime, size = "image/jpeg", _jpeg_size(data)
    elif data[:6] in (b"GIF87a", b"GIF89a") and len(data) >= 10:
        mime, size = "image/gif", (int.from_bytes(data[6:8], "little"), int.from_bytes(data[8:10], "little"))
    elif data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        mime, size = "image/webp", _webp_size(data)
    elif _is_svg(data[:4096].lstrip(b"\xef\xbb\xbf \t\r\n").lower()):
        mime = "image/svg+xml"
    else:
        return None
    out: dict = {"mime": mime}
    if size and size[0] > 0 and size[1] > 0:
        out["w"], out["h"] = size
    return out


def clean(doc: dict) -> dict:
    out = copy.deepcopy(doc)
    out.pop("derived", None)
    return out


def check(doc: object, name: str = "document.json") -> dict:
    if not isinstance(doc, dict):
        raise PackageError(f"{name} does not hold a FormChem document.")
    if doc.get("format") != model.FORMAT:
        raise PackageError(f"{name} is not a FormChem document (format {doc.get('format')!r}).")
    version = doc.get("format_version")
    if isinstance(version, int) and not isinstance(version, bool) and version > model.FORMAT_VERSION:
        raise PackageError(f"{name} was written by a newer FormChem (format version {version}); this version reads up to {model.FORMAT_VERSION}. Update FormChem to open it.")
    doc.pop("derived", None)
    errors = model.validate(doc)
    if errors:
        more = f" (and {len(errors) - 1} more)" if len(errors) > 1 else ""
        raise PackageError(f"{name} is damaged: {errors[0]}{more}.")
    return doc


def pack(doc: dict, media: dict[str, bytes] | None = None, thumbs: dict[int, bytes] | None = None) -> bytes:
    body = clean(doc)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr(zipfile.ZipInfo("mimetype", date_time=STAMP), MIMETYPE.encode("ascii"), compress_type=zipfile.ZIP_STORED)
        z.writestr(zipfile.ZipInfo(DOCUMENT, date_time=STAMP), json.dumps(body, ensure_ascii=False, separators=(",", ":")).encode("utf-8"),
                   compress_type=zipfile.ZIP_DEFLATED)
        listed = body.get("media") if isinstance(body.get("media"), dict) else {}
        for mid in sorted(listed):
            raw = (media or {}).get(mid)
            if raw is None:
                continue
            ext = media_ext((listed.get(mid) or {}).get("mime"))
            z.writestr(zipfile.ZipInfo(f"media/{mid}{ext}", date_time=STAMP), raw,
                       compress_type=zipfile.ZIP_STORED if ext in STORED_MEDIA else zipfile.ZIP_DEFLATED)
        for n in sorted(thumbs or {}):
            z.writestr(zipfile.ZipInfo(f"thumbs/page-{int(n)}.png", date_time=STAMP), (thumbs or {})[n], compress_type=zipfile.ZIP_STORED)
    return buf.getvalue()


def is_package(data: bytes) -> bool:
    if not data.startswith(b"PK"):
        return False
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            return DOCUMENT in z.namelist()
    except zipfile.BadZipFile:
        return False


def unpack(data: bytes, name: str = "the package") -> tuple[dict, dict[str, bytes]]:
    try:
        return _unpack(data, name)
    except (zipfile.BadZipFile, zlib.error, EOFError, NotImplementedError, KeyError) as exc:
        raise PackageError(f"{name} is damaged and cannot be read: {exc}.") from exc


def _unpack(data: bytes, name: str) -> tuple[dict, dict[str, bytes]]:
    if not data.startswith(b"PK"):
        raise PackageError(f"{name} is not a FormChem package (it is not a zip file).")
    try:
        z = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile as exc:
        raise PackageError(f"{name} is not a readable FormChem package: {exc}.") from exc
    with z:
        infos = z.infolist()
        if len(infos) > MAX_MEMBERS:
            raise PackageError(f"{name} holds more files than FormChem accepts.")
        if sum(i.file_size for i in infos) > 4 * config.MAX_UPLOAD_BYTES:
            raise PackageError(f"{name} is larger than FormChem accepts.")
        names = z.namelist()
        if "mimetype" in names:
            kind = z.read("mimetype").decode("ascii", "replace").strip()
            if kind != MIMETYPE:
                raise PackageError(f"{name} is not a FormChem package (its mimetype is {kind!r}, expected {MIMETYPE}).")
        if DOCUMENT not in names:
            raise PackageError(f"{name} has no document.json, so it is not a FormChem package.")
        if z.getinfo(DOCUMENT).file_size > config.MAX_UPLOAD_BYTES:
            raise PackageError(f"document.json in {name} is larger than FormChem accepts.")
        try:
            doc = json.loads(z.read(DOCUMENT).decode("utf-8-sig"))
        except (ValueError, UnicodeDecodeError) as exc:
            raise PackageError(f"document.json in {name} is not valid JSON: {exc}.") from exc
        check(doc, f"document.json in {name}")
        listed = doc.get("media") if isinstance(doc.get("media"), dict) else {}
        media: dict[str, bytes] = {}
        for entry in names:
            if not entry.startswith("media/") or entry.endswith("/"):
                continue
            stem = entry.split("/", 1)[1].rsplit(".", 1)[0]
            if stem in listed and z.getinfo(entry).file_size <= config.MAX_UPLOAD_BYTES:
                media[stem] = z.read(entry)
    return doc, media


def read(path: str | Path) -> tuple[dict, dict[str, bytes]]:
    p = Path(path).expanduser()
    try:
        data = p.read_bytes()
    except OSError as exc:
        raise PackageError(f"Could not read {p.name}: {exc.strerror or exc}.") from exc
    return unpack(data, p.name)


def write(path: str | Path, doc: dict, media: dict[str, bytes] | None = None, thumbs: dict[int, bytes] | None = None) -> tuple[Path, bytes]:
    data = pack(doc, media, thumbs)
    return files.write_atomic(path, data), data


def first_entry(data: bytes) -> tuple[str, int, bytes]:
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        info = z.infolist()[0]
        return info.filename, info.compress_type, z.read(info)
