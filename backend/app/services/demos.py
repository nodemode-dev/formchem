import copy
import json
import threading
from dataclasses import dataclass, field
from pathlib import Path

from app import __version__
from app.services import model

DATA_DIR = Path(__file__).resolve().parents[1] / "data" / "demos"
MANIFEST = "demos.json"
KINDS = ("drawing", "reaction", "stereo", "3d", "spectrum")


class DemoError(Exception):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


@dataclass
class Demo:
    id: str
    file: str
    title: str
    description: str
    kind: str
    doc: dict = field(default_factory=dict)


@dataclass
class Catalogue:
    stamp: tuple = ()
    demos: list[Demo] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)


_lock = threading.Lock()
_cache = Catalogue()


def _stamp(directory: Path) -> tuple:
    try:
        return tuple(sorted((p.name, p.stat().st_mtime_ns, p.stat().st_size) for p in directory.glob("*.json")))
    except OSError:
        return ()


def _text(raw: dict, key: str) -> str:
    found = raw.get(key)
    return found.strip() if isinstance(found, str) else ""


def _read(directory: Path) -> Catalogue:
    out = Catalogue(stamp=_stamp(directory))
    try:
        listing = json.loads((directory / MANIFEST).read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        out.errors.append(f"{MANIFEST}: {exc}")
        return out
    seen: set[str] = set()
    for raw in listing.get("demos") or [] if isinstance(listing, dict) else []:
        if not isinstance(raw, dict):
            continue
        did, name = _text(raw, "id"), _text(raw, "file")
        if not did or not name or did in seen or Path(name).name != name:
            out.errors.append(f"{MANIFEST}: an entry without a usable id or file ({did or name or '?'})")
            continue
        try:
            doc = json.loads((directory / name).read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            out.errors.append(f"{name}: {exc}")
            continue
        problems = model.validate(doc)
        if problems:
            out.errors.append(f"{name}: {problems[0]}")
            continue
        seen.add(did)
        kind = _text(raw, "kind")
        out.demos.append(Demo(did, name, _text(raw, "title") or str(doc.get("title") or did), _text(raw, "description"),
                              kind if kind in KINDS else "drawing", doc))
    return out


def catalogue(directory: Path | None = None) -> Catalogue:
    global _cache
    folder = directory or DATA_DIR
    if directory is not None:
        return _read(folder)
    with _lock:
        if _cache.stamp != _stamp(folder) or not _cache.stamp:
            _cache = _read(folder)
        return _cache


def find(demo_id: str) -> Demo:
    for d in catalogue().demos:
        if d.id == demo_id:
            return d
    raise DemoError(f"There is no demo called {demo_id}.", 404)


def summary(d: Demo) -> dict:
    objects = d.doc.get("objects") or {}
    counts: dict[str, int] = {}
    for o in objects.values():
        if isinstance(o, dict) and isinstance(o.get("kind"), str):
            counts[o["kind"]] = counts.get(o["kind"], 0) + 1
    return {"id": d.id, "title": d.title, "description": d.description, "kind": d.kind, "objects": counts}


def listing() -> dict:
    found = catalogue()
    return {"demos": [summary(d) for d in found.demos], "count": len(found.demos), "errors": found.errors}


def copy_of(demo_id: str) -> dict:
    d = find(demo_id)
    doc = copy.deepcopy(d.doc)
    now = model.now_iso()
    doc["id"] = model.new_id("d")
    doc["title"] = d.title
    doc["created"] = doc["modified"] = now
    meta = doc.get("meta") if isinstance(doc.get("meta"), dict) else {}
    meta = {k: v for k, v in meta.items() if k not in ("imported", "source_path")}
    meta["app"] = f"formchem {__version__}"
    doc["meta"] = meta
    return doc


async def open_copy(demo_id: str) -> dict:
    from app.services.hub import HUB
    from app.services.store import STORE
    doc = copy_of(demo_id)
    s = STORE.add(doc, dirty=False)
    await HUB.broadcast_all({"t": "opened", "doc": s.id, "info": STORE.info(s)})
    STORE.schedule_derive(s)
    return {**STORE.info(s), "demo": demo_id}
