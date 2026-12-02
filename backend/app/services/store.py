import copy
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path

from app import __version__
from app.core import config
from app.services import model, package
from app.services.hub import HUB

HISTORY_LIMIT = 500


class StoreError(ValueError):
    pass


@dataclass
class Session:
    doc: dict
    path: Path | None = None
    rev: int = 0
    saved_rev: int = 0
    dirty: bool = False
    undo: list = field(default_factory=list)
    redo: list = field(default_factory=list)
    media: dict = field(default_factory=dict)
    chain: bool = False
    derived: dict | None = None
    deriving: bool = False
    autosaved_rev: int = 0
    autosaved_at: float = field(default_factory=time.monotonic)
    opened: float = field(default_factory=time.time)
    lock: threading.RLock = field(default_factory=threading.RLock)

    @property
    def id(self) -> str:
        return self.doc["id"]


def _locale() -> str | None:
    found = config.read_settings().get("locale")
    return found if isinstance(found, str) and found else None


class Store:
    def __init__(self) -> None:
        self.sessions: dict[str, Session] = {}
        self._lock = threading.RLock()

    def get(self, doc_id: str) -> Session:
        s = self.sessions.get(doc_id)
        if s is None:
            raise KeyError(doc_id)
        return s

    def info(self, s: Session) -> dict:
        with s.lock:
            return {
                "id": s.id,
                "title": s.doc.get("title") or "Untitled",
                "path": str(s.path) if s.path else None,
                "rev": s.rev,
                "dirty": s.dirty,
                "canUndo": bool(s.undo),
                "canRedo": bool(s.redo),
                "undoLabel": s.undo[-1]["label"] if s.undo else None,
                "redoLabel": s.redo[-1]["label"] if s.redo else None,
                "opened": s.opened,
            }

    def listing(self) -> list[dict]:
        return [self.info(s) for s in sorted(self.sessions.values(), key=lambda x: x.opened)]

    def snapshot(self, doc_id: str) -> dict:
        s = self.get(doc_id)
        with s.lock:
            out = {**self.info(s), "doc": copy.deepcopy(s.doc)}
            if s.derived is not None and s.derived.get("rev") == s.rev:
                out["derived"] = copy.deepcopy(s.derived)
            return out

    def find_path(self, path: Path) -> Session | None:
        for s in self.sessions.values():
            if s.path is not None and s.path == path:
                return s
        return None

    def add(self, doc: dict, media: dict | None = None, path: Path | None = None, dirty: bool = False) -> Session:
        with self._lock:
            while doc.get("id") in self.sessions:
                doc["id"] = model.new_id("d")
            s = Session(doc=doc, path=path, media=dict(media or {}), dirty=dirty)
            self.sessions[s.id] = s
        return s

    async def new(self, title: str | None = None, preset: str = "journal-1996") -> dict:
        doc = model.empty_document(title or "Untitled", _locale(), f"formchem {__version__}", preset)
        s = self.add(doc, dirty=False)
        await self._announce("opened", s)
        return self.info(s)

    async def open(self, path: str | Path) -> dict:
        p = Path(path).expanduser()
        if not p.is_absolute():
            raise StoreError("Give the absolute path of the file to open.")
        if not p.is_file():
            raise StoreError(f"{p} does not exist.")
        p = p.resolve()
        found = self.find_path(p)
        if found is not None:
            return self.info(found)
        if p.suffix.lower() != package.EXT:
            raise StoreError(f"FormChem cannot open {p.suffix or 'this kind of'} files.")
        doc, media = package.read(p)
        s = self.add(doc, media, p)
        await self._announce("opened", s)
        return self.info(s)

    async def close(self, doc_id: str) -> dict:
        s = self.get(doc_id)
        with self._lock:
            self.sessions.pop(doc_id, None)
        await HUB.broadcast_all({"t": "closed", "doc": doc_id})
        return {"closed": doc_id, "dirty": s.dirty}

    async def _announce(self, kind: str, s: Session) -> None:
        await HUB.broadcast_all({"t": kind, "doc": s.id, "info": self.info(s)})


STORE = Store()
