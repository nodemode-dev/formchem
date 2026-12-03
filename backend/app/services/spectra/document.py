import base64
from pathlib import Path

from app import __version__
from app.core import config, files
from app.services import model
from app.services.spectra import MIME, SUFFIXES, jcamp, source

READ_LIMIT = 64 * 1024 * 1024
ASPECT = 0.55
MIN_H = 150.0
GAP = 18.0


class SpectrumFileError(ValueError):
    pass


def is_spectrum_file(path: str | Path) -> bool:
    return Path(path).suffix.lower() in SUFFIXES


def sniff(data: bytes) -> bool:
    head = data[:4096].lstrip(b"\xef\xbb\xbf \t\r\n")
    return head.startswith(b"##") and b"##TITLE" in head.upper().replace(b" ", b"")


def media_entry(name: str, data: bytes) -> dict:
    return {"name": files.safe_name(name, "Spectrum.jdx"), "mime": MIME, "bytes": len(data), "sha256": source.digest(data)}


def _locale() -> str | None:
    found = config.read_settings().get("locale")
    return found if isinstance(found, str) and found else None


def boxes(page: dict, count: int) -> list[tuple[float, float, float, float]]:
    size = page.get("size") if isinstance(page.get("size"), dict) else model.page_size_for(None)
    margin = float(page.get("margins", 36))
    w = max(100.0, size["w"] - 2 * margin)
    room = size["h"] - 2 * margin
    h = max(MIN_H, min(w * ASPECT, (room - GAP * (count - 1)) / max(1, count)))
    return [(margin, margin + i * (h + GAP), w, h) for i in range(count)]


def spectrum_object(s: jcamp.Spectrum, media_id: str, object_id: str, box: tuple[float, float, float, float]) -> dict:
    x, y, w, h = box
    obj: dict = {"id": object_id, "kind": "spectrum", "x": round(x, 2), "y": round(y, 2), "w": round(w, 2), "h": round(h, 2),
                 "technique": s.technique, "source": {"media": media_id, "block": s.index}, "peaks": []}
    if s.nucleus:
        obj["nucleus"] = s.nucleus
    if s.y_modes():
        obj["view"] = {"y_mode": s.y_quantity}
    if s.technique == "nmr":
        obj["integrals"] = []
    return obj


def report_items(f: jcamp.JcampFile) -> list[dict]:
    items = f.report()
    for k in f.skipped:
        if k.get("data_type") == "LINK":
            continue
        items.append({"code": "block_skipped", "severity": "info", "count": 1,
                      "text": f"Block \"{k.get('title') or 'untitled'}\" was not drawn: {k.get('reason')}."})
    return items


def read(path: str | Path) -> tuple[Path, bytes]:
    p = Path(path).expanduser()
    try:
        with open(p, "rb") as fh:
            data = fh.read(READ_LIMIT + 1)
    except OSError as exc:
        raise SpectrumFileError(f"Could not read {p.name}: {exc.strerror or exc}.") from exc
    if len(data) > READ_LIMIT:
        raise SpectrumFileError(f"{p.name} is larger than {READ_LIMIT // (1024 * 1024)} MB.")
    return p, data


def drawing(name: str, data: bytes) -> tuple[dict, dict[str, bytes], list[dict]]:
    try:
        f = source.parsed(data)
    except jcamp.JcampError as exc:
        raise SpectrumFileError(f"Could not read {name} as JCAMP-DX: {exc}") from exc
    doc = model.empty_document(Path(name).stem or "Spectrum", _locale(), f"formchem {__version__}")
    page = doc["pages"][0]
    used = {doc["id"], page["id"]}

    def fresh(prefix: str) -> str:
        found = model.new_id(prefix)
        while found in used:
            found = model.new_id(prefix)
        used.add(found)
        return found

    mid = fresh("m")
    doc["media"] = {mid: media_entry(name, data)}
    for s, box in zip(f.spectra, boxes(page, len(f.spectra))):
        oid = fresh("o")
        doc["objects"][oid] = spectrum_object(s, mid, oid, box)
        page["order"].append(oid)
    items = report_items(f)
    doc["meta"]["imported"] = {"name": name, "format": "JCAMP-DX", "report": items}
    errors = model.validate(doc)
    if errors:
        raise SpectrumFileError(f"{name} could not be turned into a FormChem drawing: {errors[0]}.")
    return doc, {mid: data}, items


def open_file(path: str | Path) -> tuple[dict, dict[str, bytes], list[dict]]:
    p, data = read(path)
    return drawing(p.name, data)


def for_insert(path: str | Path) -> dict:
    p, data = read(path)
    doc, media, items = drawing(p.name, data)
    urls = {mid: f"data:{MIME};base64,{base64.b64encode(raw).decode('ascii')}" for mid, raw in media.items()}
    count = len(doc["pages"][0]["order"])
    return {"name": p.name, "format": "JCAMP-DX", "document": doc, "media": urls, "keep_style": True, "structures": 0,
            "spectra": count, "report": items, "warnings": [i["text"] for i in items if i.get("severity") != "info"]}
