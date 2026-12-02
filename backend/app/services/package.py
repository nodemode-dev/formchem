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
}


class PackageError(ValueError):
    pass


def media_ext(mime: str | None) -> str:
    mime = str(mime or "").lower()
    return EXT_BY_MIME.get(mime) or mimetypes.guess_extension(mime) or ".bin"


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
