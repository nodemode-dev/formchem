import asyncio
import copy
import hashlib
import json
import logging
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path

from app import __version__
from app.core import config, files
from app.services import file_watch, history, importers, library, model, package
from app.services import ops as opsmod
from app.services import embedded_source, outbox
from app.services.hub import HUB
from app.services.three_d import stale

HISTORY_LIMIT = 500
HISTORY_BYTES = 200 * 1024 * 1024
JOURNAL_BYTES = 20 * 1024 * 1024
JOURNAL_KEY = "undo_journal"
SAVE_HISTORY_KEY = "save_history"
DRAWINGS = "Drawings"
LABEL_LIMIT = 120
APPLIED_LIMIT = 64
OUTSIDE_ORIGINS = ("user", "agent", "system")
AFTER_CHANGE: list = []
log = logging.getLogger("formchem.store")


def _deriver():
    try:
        from app.services.chem.derive import derive_document
    except Exception:
        return None
    return derive_document


def _shape_derived(found: object, doc_id: str, rev: int) -> dict | None:
    if not isinstance(found, dict):
        return None
    if isinstance(found.get("fragments"), dict):
        frags, extra = found["fragments"], {k: v for k, v in found.items() if k != "fragments"}
    else:
        frags, extra = found, {}
    fragments = {fid: {**v, "rev": rev} for fid, v in frags.items() if isinstance(v, dict)}
    return {**extra, "doc": doc_id, "rev": rev, "fragments": fragments}


class StoreError(ValueError):
    pass


class WouldOverwrite(StoreError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


STYLE_NUMBERS = {"bond_length": (4.0, 72.0), "line_width": (0.1, 8.0), "bold_width": (0.5, 16.0)}
LABEL_SIZE = (4.0, 48.0)


def _number(value: object, low: float, high: float) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value != value:
        return None
    return round(min(high, max(low, float(value))), 3)


def _style_on_top(base: dict, given: dict | None) -> dict:
    if not isinstance(given, dict):
        return base
    out = dict(base)
    for key, (low, high) in STYLE_NUMBERS.items():
        found = _number(given.get(key), low, high)
        if found is not None:
            out[key] = found
    label = given.get("label_font")
    size = _number(label.get("size"), *LABEL_SIZE) if isinstance(label, dict) else None
    if size is not None and isinstance(out.get("label_font"), dict):
        out["label_font"] = {**out["label_font"], "size": size}
    return out


@dataclass
class Session:
    doc: dict
    path: Path | None = None
    rev: int = 0
    saved_rev: int = 0
    dirty: bool = False
    undo: list = field(default_factory=list)
    redo: list = field(default_factory=list)
    sizes: dict = field(default_factory=dict)
    media: dict = field(default_factory=dict)
    chain: bool = False
    derived: dict | None = None
    deriving: bool = False
    autosaved_rev: int = 0
    autosaved_at: float = field(default_factory=time.monotonic)
    slot: str | None = None
    closed: bool = False
    disk: str | None = None
    disk_stamp: tuple[int, int] | None = None
    opened: float = field(default_factory=time.time)
    applied: dict = field(default_factory=dict)
    lock: threading.RLock = field(default_factory=threading.RLock)

    @property
    def id(self) -> str:
        return self.doc["id"]


def _entry_bytes(s: Session, entry: dict) -> int:
    key = entry.get("id")
    stamp = (len(entry.get("ops") or ()), entry.get("at"))
    found = s.sizes.get(key)
    if found is not None and found[0] == stamp:
        return found[1]
    size = len(json.dumps([entry.get("ops"), entry.get("inverse")], separators=(",", ":"), default=str))
    s.sizes[key] = (stamp, size)
    return size


def _trim_history(s: Session, cap: int = HISTORY_BYTES) -> int:
    del s.undo[:-HISTORY_LIMIT]
    total = sum(_entry_bytes(s, e) for e in s.undo) + sum(_entry_bytes(s, e) for e in s.redo)
    dropped = 0
    while total > cap and len(s.undo) > 1:
        total -= _entry_bytes(s, s.undo.pop(0))
        dropped += 1
    live = {e.get("id") for e in s.undo} | {e.get("id") for e in s.redo}
    for key in [k for k in s.sizes if k not in live]:
        del s.sizes[key]
    return dropped


def history_bytes(s: Session) -> int:
    with s.lock:
        return sum(_entry_bytes(s, e) for e in s.undo) + sum(_entry_bytes(s, e) for e in s.redo)


def _journal(s: Session) -> dict | None:
    meta = s.doc.get("meta") if isinstance(s.doc.get("meta"), dict) else {}
    if meta.get(SAVE_HISTORY_KEY) is not True or not s.undo:
        return None
    kept: list = []
    total = 0
    for entry in reversed(s.undo):
        size = _entry_bytes(s, entry)
        if total + size > JOURNAL_BYTES:
            break
        total += size
        kept.append({k: entry[k] for k in ("id", "label", "origin", "ops", "inverse", "at", "agent") if k in entry})
    kept.reverse()
    return {"version": 1, "steps": copy.deepcopy(kept)}


def _take_journal(doc: dict) -> list:
    meta = doc.get("meta")
    found = meta.pop(JOURNAL_KEY, None) if isinstance(meta, dict) else None
    if not isinstance(found, dict) or found.get("version") != 1 or not isinstance(found.get("steps"), list):
        return []
    steps = []
    for e in found["steps"]:
        if not (isinstance(e, dict) and isinstance(e.get("id"), str) and isinstance(e.get("ops"), list) and isinstance(e.get("inverse"), list)):
            return []
        if e.get("origin") not in ("user", "agent", "system"):
            e["origin"] = "user"
        e.setdefault("label", "Edit")
        e.setdefault("at", model.now_iso())
        steps.append(e)
    probe = copy.deepcopy(doc)
    try:
        for e in reversed(steps):
            opsmod.apply_transaction(probe, {**opsmod.undo_of(e), "step": e["id"]})
    except opsmod.OpError:
        log.warning("the saved undo history does not fit the drawing; it was left out")
        return []
    return steps[-HISTORY_LIMIT:]


def _remember(path: Path | None) -> None:
    if path is None:
        return
    try:
        library.remember(path)
    except OSError:
        log.exception("could not add %s to Recent", path)


def _locale() -> str | None:
    found = config.read_settings().get("locale")
    return found if isinstance(found, str) and found else None


def _spectrum_bytes(data: bytes) -> bool:
    try:
        from app.services.spectra.document import sniff
    except Exception:
        return False
    return sniff(data)


def _structure_file(data: bytes, name: str) -> dict | None:
    try:
        from app.services.three_d import ThreeDError, structure
    except Exception:
        return None
    try:
        return {"mime": structure.MIMES[structure.detect(data, name)]}
    except (ThreeDError, KeyError):
        return None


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
            out = {**self.info(s), "doc": copy.deepcopy(s.doc), "applied": list(s.applied)}
            if s.derived is not None and s.derived.get("rev") == s.rev:
                out["derived"] = copy.deepcopy(s.derived)
            return out

    def add_media(self, doc_id: str, data: bytes, name: str) -> dict:
        s = self.get(doc_id)
        found = package.sniff_image(data)
        if found is None and _spectrum_bytes(data):
            found = {"mime": "chemical/x-jcamp-dx"}
        if found is None:
            found = _structure_file(data, name)
        if found is None:
            raise StoreError("FormChem places PNG, JPEG, GIF, WebP and SVG pictures, JCAMP-DX spectra and PDB, mmCIF, SDF and MOL structure files.")
        media = {"name": files.safe_name(name, "Image"), "mime": found["mime"], "bytes": len(data),
                 **({"w": found["w"], "h": found["h"]} if "w" in found else {}), "sha256": hashlib.sha256(data).hexdigest()}
        with s.lock:
            listed = s.doc.get("media") if isinstance(s.doc.get("media"), dict) else {}
            mid = model.new_id("m")
            while mid in s.media or mid in listed:
                mid = model.new_id("m")
            s.media[mid] = data
        return {"id": mid, "media": media}

    def add_file_media(self, doc_id: str, data: bytes, name: str, mime: str) -> dict:
        s = self.get(doc_id)
        media = {"name": files.safe_name(name, "Structure"), "mime": mime, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
        with s.lock:
            listed = s.doc.get("media") if isinstance(s.doc.get("media"), dict) else {}
            mid = model.new_id("m")
            while mid in s.media or mid in listed:
                mid = model.new_id("m")
            s.media[mid] = data
        return {"id": mid, "media": media}

    def media_bytes(self, doc_id: str, media_id: str) -> tuple[bytes, str]:
        s = self.get(doc_id)
        with s.lock:
            data = s.media.get(media_id)
            listed = s.doc.get("media") if isinstance(s.doc.get("media"), dict) else {}
            entry = listed.get(media_id) if isinstance(listed.get(media_id), dict) else {}
        if data is None:
            raise StoreError(f"The drawing has no media file {media_id}.")
        mime = entry.get("mime") if isinstance(entry.get("mime"), str) else None
        return data, mime or (package.sniff_image(data) or {}).get("mime") or "application/octet-stream"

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

    async def new(self, title: str | None = None, preset: str = "journal-1996", style: dict | None = None) -> dict:
        doc = model.empty_document(title or "Untitled", _locale(), f"formchem {__version__}", preset)
        doc["style"] = _style_on_top(doc["style"], style)
        s = self.add(doc, dirty=False)
        await self._announce("opened", s)
        return self.info(s)

    async def open(self, path: str | Path, named: Path | None = None, ask: bool = False) -> dict:
        p = Path(path).expanduser()
        if not p.is_absolute():
            raise StoreError("Give the absolute path of the file to open.")
        if not p.is_file():
            raise StoreError(f"{p} does not exist.")
        p = p.resolve()
        own = Path(named) if named is not None else p
        found = self.find_path(own)
        if found is not None:
            return self.info(found)
        recovered = history.is_autosave(own) if named is None else None
        if recovered is not None:
            return await self.recover(recovered)
        if importers.can_import(p):
            try:
                doc, media, warnings = await asyncio.to_thread(importers.import_with_media, p)
            except importers.ImportFailed as exc:
                raise StoreError(str(exc)) from exc
            s = self.add(doc, media, dirty=True)
            _remember(own)
            await self._announce("opened", s)
            return {**self.info(s), "imported": str(own), "warnings": warnings, "report": doc["meta"]["imported"].get("report", [])}
        if embedded_source.can_open(p):
            try:
                doc, warnings = await asyncio.to_thread(embedded_source.open_picture, p)
            except (OSError, ValueError) as exc:
                raise StoreError(str(exc)) from exc
            s = self.add(doc, dirty=True)
            await self._announce("opened", s)
            return {**self.info(s), "imported": str(own), "warnings": warnings}
        if p.suffix.lower() != package.EXT:
            raise StoreError(f"FormChem cannot open {p.suffix or 'this kind of'} files.")
        copy_kept = await asyncio.to_thread(history.newer_copy, own, p, self.slots())
        if ask and copy_kept:
            return {"recovery": copy_kept}
        read_at = file_watch.stamp(p)
        try:
            doc, media = await asyncio.to_thread(package.read, p)
        except package.PackageError as exc:
            raise StoreError(str(exc)) from exc
        steps = _take_journal(doc)
        found = self.find_path(own)
        if found is not None:
            return self.info(found)
        s = self.add(doc, media, own)
        s.disk, s.disk_stamp = doc.get("modified"), read_at
        if steps:
            with s.lock:
                s.undo = steps
                _trim_history(s)
        _remember(own)
        await self._announce("opened", s)
        return {**self.info(s), **({"recovery": copy_kept} if copy_kept else {})}

    def slots(self) -> set[str]:
        return {s.slot for s in list(self.sessions.values()) if s.slot is not None}

    def _holder(self, slot: str) -> Session | None:
        return next((s for s in self.sessions.values() if s.slot == slot), None)

    async def recover(self, slot: str) -> dict:
        held = self._holder(slot)
        if held is not None:
            return self.info(held)
        try:
            doc, media, original, disk = await asyncio.to_thread(history.load_recovery, slot)
        except FileNotFoundError as exc:
            raise StoreError(f"There is nothing to recover for {slot}.") from exc
        except ValueError as exc:
            raise StoreError(str(exc)) from exc
        held = self._holder(slot)
        if held is not None:
            return self.info(held)
        path = Path(original).expanduser() if original else None
        if path is not None and self.find_path(path) is not None:
            path = None
        s = self.add(doc, media, path, dirty=True)
        s.slot, s.disk = slot, disk
        await self._announce("opened", s)
        return {**self.info(s), "recovered": True}

    async def discard_recovery(self, slot: str) -> dict:
        if slot in self.slots():
            raise StoreError("This recovery copy belongs to an open drawing.")
        try:
            await asyncio.to_thread(history.clear_autosave, slot)
        except ValueError as exc:
            raise StoreError(str(exc)) from exc
        return {"discarded": slot}

    def versions(self, doc_id: str) -> list[dict]:
        s = self.get(doc_id)
        return history.list_versions(doc_id, s.path)

    def recovery(self) -> list[dict]:
        return history.list_recovery(self.slots())

    async def restore(self, doc_id: str, version: str) -> dict:
        s = self.get(doc_id)
        try:
            doc, media = await asyncio.to_thread(history.load_version, doc_id, version, s.path)
        except (FileNotFoundError, ValueError) as exc:
            raise StoreError(str(exc)) from exc
        with s.lock:
            ops: list[dict] = []
            for key in sorted((set(s.doc) | set(doc)) - set(opsmod.PROTECTED_ROOTS)):
                if key not in doc:
                    ops.append({"op": "set", "path": [key]})
                elif key not in s.doc or not opsmod.same_value(s.doc[key], doc[key]):
                    ops.append({"op": "set", "path": [key], "value": doc[key]})
            for mid, raw in media.items():
                s.media.setdefault(mid, raw)
        result = await self.apply(doc_id, {"label": "Restore version", "ops": ops}, "user")
        return {**result, "version": version}

    def default_target(self, s: Session, name: str | None = None) -> Path:
        folder = config.data_dir() / DRAWINGS
        base = files.safe_name(name or s.doc.get("title") or "Untitled") + package.EXT
        target = folder / base
        if target.exists() and (s.path is None or target.resolve() != s.path):
            target = files.free_name(folder, base)
        return target

    @staticmethod
    def _finished(given: Path, overwrite: bool, own: Path | None) -> Path:
        target = files.with_suffix(given, package.EXT)
        if target != given and target.exists() and not overwrite and target.resolve() != own:
            raise WouldOverwrite("file-exists", f"{target.name} already exists.")
        return target

    async def save_copy(self, doc_id: str, path: str | Path | None = None, name: str | None = None, overwrite: bool = False) -> dict:
        s = self.get(doc_id)
        target = self._finished(Path(path).expanduser(), overwrite, s.path) if path else self.default_target(s, name)
        if not target.is_absolute():
            raise StoreError("Give the absolute path to save to.")
        if s.path is not None and target.resolve() == s.path:
            raise StoreError("A copy needs another name than the drawing itself.")
        with s.lock:
            rev = s.rev
            doc = copy.deepcopy(s.doc)
            doc["modified"] = model.now_iso()
            doc["id"] = model.new_id("d")
            media = dict(s.media)
        try:
            written, data = await asyncio.to_thread(package.write, target, doc, media)
        except OSError as exc:
            raise StoreError(f"Could not write {target}: {exc.strerror or exc}.") from exc
        if not outbox.holds(written):
            _remember(written.resolve())
        return {"saved": str(written.resolve()), "rev": rev, "bytes": len(data), "copy": True, "modified": doc["modified"]}

    async def save(self, doc_id: str, path: str | Path | None = None, name: str | None = None, writer=None, overwrite: bool = False) -> dict:
        s = self.get(doc_id)
        target = Path(path).expanduser() if path else s.path if s.path is not None and not name else self.default_target(s, name)
        if not target.is_absolute():
            raise StoreError("Give the absolute path to save to.")
        target = self._finished(target, overwrite, s.path)
        if target.is_dir():
            raise StoreError(f"{target} is a folder.")
        other = self.find_path(target.resolve())
        if other is not None and other is not s:
            raise StoreError(f"{target.name} is open as another drawing; close it first.")
        if s.path is not None and target.resolve() == s.path and await asyncio.to_thread(file_watch.changed_since, s):
            if not overwrite:
                raise WouldOverwrite("changed-on-disk", f"{target.name} holds changes that this drawing does not have.")
            await asyncio.to_thread(self.keep_disk_version, s)
        with s.lock:
            rev = s.rev
            s.doc["modified"] = model.now_iso()
            doc = copy.deepcopy(s.doc)
            media = dict(s.media)
            journal = _journal(s)
        if journal is not None:
            doc.setdefault("meta", {})[JOURNAL_KEY] = journal
        try:
            if writer is not None:
                data = await asyncio.to_thread(package.pack, doc, media)
                written = await asyncio.to_thread(writer, data)
            else:
                written, data = await asyncio.to_thread(package.write, target, doc, media)
        except OSError as exc:
            raise StoreError(f"Could not write {target}: {exc.strerror or exc}.") from exc
        with s.lock:
            s.path = written.resolve()
            s.saved_rev = rev
            s.dirty = s.rev != rev
            s.disk, s.disk_stamp = doc["modified"], file_watch.stamp(s.path)
        await file_watch.settled(s, "save")
        version = None
        try:
            version = await asyncio.to_thread(history.record_version, s.id, data, s.path)
        except OSError:
            log.exception("could not keep a version of %s", s.id)
        await asyncio.to_thread(history.mark_saved, s, rev)
        _remember(s.path)
        with s.lock:
            dirty = s.dirty
        await HUB.broadcast_all({"t": "saved", "doc": s.id, "rev": rev, "path": str(s.path), "modified": doc["modified"], "dirty": dirty})
        return {"saved": str(s.path), "rev": rev, "bytes": len(data), "version": version, "modified": doc["modified"]}

    @staticmethod
    def keep_disk_version(s: Session) -> None:
        try:
            data = s.path.read_bytes()
            if package.is_package(data):
                history.record_version(s.id, data, s.path)
        except OSError as exc:
            raise StoreError(f"Could not keep a copy of the other version of {s.path.name}: {exc.strerror or exc}.") from exc

    async def close(self, doc_id: str) -> dict:
        s = self.get(doc_id)
        with self._lock:
            self.sessions.pop(doc_id, None)
        await asyncio.to_thread(history.forget, s)
        await HUB.broadcast_all({"t": "closed", "doc": doc_id})
        return {"closed": doc_id, "dirty": s.dirty}

    async def _announce(self, kind: str, s: Session) -> None:
        await HUB.broadcast_all({"t": kind, "doc": s.id, "info": self.info(s)})
        if kind == "opened":
            self.schedule_derive(s)

    @staticmethod
    def _prepare(tx: object, origin: str) -> dict:
        if not isinstance(tx, dict):
            raise opsmod.OpError("a transaction must be an object")
        if not isinstance(tx.get("ops"), list):
            raise opsmod.OpError("ops must be a list")
        tid = tx.get("id")
        label = tx.get("label")
        at = tx.get("at")
        try:
            model.parse_iso(at if isinstance(at, str) else "")
        except (TypeError, ValueError, AttributeError):
            at = model.now_iso()
        out = {
            "id": tid if isinstance(tid, str) and model.ID_PATTERN.fullmatch(tid) else model.new_id("x"),
            "label": label.strip()[:LABEL_LIMIT] if isinstance(label, str) and label.strip() else "Edit",
            "origin": origin,
            "ops": tx["ops"],
            "at": at,
        }
        key = tx.get("coalesce")
        if isinstance(key, str) and key:
            out["coalesce"] = key[:LABEL_LIMIT]
        return out

    def apply_now(self, doc_id: str, tx: object, origin: str, agent: str | None = None) -> dict:
        if origin not in OUTSIDE_ORIGINS:
            raise opsmod.OpError(f"origin {origin} cannot send a transaction")
        s = self.get(doc_id)
        with s.lock:
            prepared = self._prepare(tx, origin)
            again = s.applied.get(prepared["id"])
            if again is not None:
                return {"tx": again["tx"], "rev": again["rev"], "changed": False, "merged": None}
            watched = stale.watch(s.doc, prepared["ops"])
            done = stale.settle(s.doc, opsmod.apply_transaction(s.doc, prepared), watched)
            if not done["ops"]:
                return {"tx": done, "rev": s.rev, "changed": False, "merged": None}
            s.rev += 1
            s.dirty = True
            top = s.undo[-1] if s.chain and s.undo else None
            merged = opsmod.coalesce(top, done) if top is not None else None
            if merged is None:
                s.undo.append({**done, "agent": agent} if agent and origin == "agent" else done)
            elif merged["ops"]:
                s.undo[-1] = merged
            else:
                s.undo.pop()
            s.redo.clear()
            _trim_history(s)
            s.chain = True
            s.applied[done["id"]] = {"tx": done, "rev": s.rev}
            if len(s.applied) > APPLIED_LIMIT:
                s.applied.pop(next(iter(s.applied)))
            return {"tx": done, "rev": s.rev, "changed": True, "merged": merged["id"] if merged else None}

    def travel_now(self, doc_id: str, back: bool) -> dict | None:
        s = self.get(doc_id)
        with s.lock:
            source, target = (s.undo, s.redo) if back else (s.redo, s.undo)
            if not source:
                return None
            entry = source[-1]
            step = {**(opsmod.undo_of(entry) if back else opsmod.redo_of(entry)), "step": entry["id"]}
            done = opsmod.apply_transaction(s.doc, step)
            source.pop()
            target.append(entry)
            s.rev += 1
            s.dirty = True
            s.chain = False
            return {"tx": done, "rev": s.rev, "changed": True, "merged": None}

    async def apply(self, doc_id: str, tx: object, origin: str = "user", agent: str | None = None, client: str | None = None) -> dict:
        result = self.apply_now(doc_id, tx, origin, agent)
        if result["changed"]:
            await self._applied(doc_id, result, client, agent)
        return {"tx": result["tx"], "rev": result["rev"], "merged": result["merged"]}

    async def undo(self, doc_id: str, client: str | None = None) -> dict | None:
        result = self.travel_now(doc_id, True)
        if result is not None:
            await self._applied(doc_id, result, client, None)
        return result

    def agent_steps(self, doc_id: str) -> list[dict]:
        s = self.get(doc_id)
        with s.lock:
            out = []
            depth = 0
            users = 0
            for entry in reversed(s.undo):
                depth += 1
                if entry.get("origin") != "agent":
                    users += 1
                    continue
                out.append({"step": entry["id"], "label": entry.get("label") or "Edit", "at": entry.get("at"), "agent": entry.get("agent"),
                            "steps": depth, "user_steps": users})
            return out

    async def undo_agent_since(self, doc_id: str, step: str, client: str | None = None) -> dict:
        found = next((a for a in self.agent_steps(doc_id) if a["step"] == step), None)
        if found is None:
            raise StoreError("That agent step is no longer in the undo history.")
        s = self.get(doc_id)
        done = 0
        users = 0
        while done < found["steps"]:
            with s.lock:
                top = s.undo[-1] if s.undo else None
            if top is None:
                break
            users += top.get("origin") != "agent"
            result = await self.undo(doc_id, client)
            if result is None:
                break
            done += 1
            if top.get("id") == step:
                break
        return {"undone": done, "agent_steps": done - users, "user_steps": users, "rev": s.rev, "since": found["at"], "agent": found["agent"]}

    async def redo(self, doc_id: str, client: str | None = None) -> dict | None:
        result = self.travel_now(doc_id, False)
        if result is not None:
            await self._applied(doc_id, result, client, None)
        return result

    async def _applied(self, doc_id: str, result: dict, client: str | None, agent: str | None) -> None:
        s = self.get(doc_id)
        with s.lock:
            message = {"t": "tx", "doc": doc_id, "rev": result["rev"], "tx": result["tx"], "client": client,
                       "dirty": s.dirty, "canUndo": bool(s.undo), "canRedo": bool(s.redo)}
            if result.get("merged"):
                message["merged"] = result["merged"]
            if agent:
                message["agent"] = agent
        await HUB.broadcast_all(message)
        for hook in list(AFTER_CHANGE):
            try:
                await hook(doc_id, result)
            except Exception:
                log.exception("a change hook failed for %s", doc_id)
        self.schedule_derive(s)
        history.after_change(s, result["tx"].get("origin", "user"))

    def schedule_derive(self, s: Session) -> None:
        if s.deriving:
            return
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            return
        s.deriving = True
        loop.create_task(self._derive_loop(s))

    async def _derive_loop(self, s: Session) -> None:
        try:
            fn = _deriver()
            while fn is not None and self.sessions.get(s.id) is s:
                with s.lock:
                    rev = s.rev
                    if s.derived is not None and s.derived.get("rev") == rev:
                        break
                    snap = copy.deepcopy(s.doc)
                found = await asyncio.to_thread(fn, snap, rev)
                derived = _shape_derived(found, s.id, rev)
                if derived is None:
                    break
                with s.lock:
                    if s.derived is None or s.derived.get("rev", -1) < rev:
                        s.derived = derived
                await HUB.broadcast_all({"t": "derived", "doc": s.id, "rev": rev, "derived": derived})
        except Exception:
            log.exception("could not derive chemistry for %s", s.id)
        finally:
            s.deriving = False

    def derive_now(self, doc_id: str) -> dict | None:
        s = self.get(doc_id)
        fn = _deriver()
        if fn is None:
            return None
        with s.lock:
            rev = s.rev
            if s.derived is not None and s.derived.get("rev") == rev:
                return copy.deepcopy(s.derived)
            snap = copy.deepcopy(s.doc)
        derived = _shape_derived(fn(snap, rev), s.id, rev)
        if derived is not None:
            with s.lock:
                if s.derived is None or s.derived.get("rev", -1) < rev:
                    s.derived = derived
        return derived


STORE = Store()
