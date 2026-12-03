import os
import re
import shutil
import tempfile
from pathlib import Path

NEW_FILE_MODE = 0o644
NAME_LIMIT = 120
_UNSAFE = re.compile(r'[\x00-\x1f<>:"/\\|?*]+')
_RESERVED = {"con", "prn", "aux", "nul", *(f"com{n}" for n in range(1, 10)), *(f"lpt{n}" for n in range(1, 10))}


def write_atomic(path: str | Path, data: bytes) -> Path:
    target = Path(path).expanduser()
    if target.is_symlink():
        target = Path(os.path.realpath(target))
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, part = tempfile.mkstemp(prefix=f".{target.name}.", suffix=".part", dir=target.parent)
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(data)
            fh.flush()
            os.fsync(fh.fileno())
        if target.is_file():
            shutil.copymode(target, part)
        else:
            os.chmod(part, NEW_FILE_MODE)
        os.replace(part, target)
    except BaseException:
        try:
            os.unlink(part)
        except OSError:
            pass
        raise
    _sync_dir(target.parent)
    return target


def _sync_dir(folder: Path) -> None:
    if os.name != "posix":
        return
    try:
        fd = os.open(folder, os.O_RDONLY)
    except OSError:
        return
    try:
        os.fsync(fd)
    except OSError:
        pass
    finally:
        os.close(fd)


def safe_name(name: str, fallback: str = "Untitled") -> str:
    text = _UNSAFE.sub(" ", str(name or "")).strip()
    text = re.sub(r"\s+", " ", text)
    text = re.sub(r"\.{2,}", ".", text).strip(" .-")
    if not text or text.lower().split(".")[0] in _RESERVED:
        text = fallback
    return text[:NAME_LIMIT].rstrip(" .") or fallback


def with_suffix(path: str | Path, suffix: str) -> Path:
    p = Path(path).expanduser()
    return p if p.suffix.lower() == suffix.lower() else p.with_name(p.name + suffix)


def free_name(folder: Path, name: str) -> Path:
    stem, suffix = Path(name).stem, Path(name).suffix
    candidate = folder / name
    n = 2
    while candidate.exists():
        candidate = folder / f"{stem} ({n}){suffix}"
        n += 1
    return candidate


def remove_quietly(path: Path) -> None:
    try:
        path.unlink()
    except OSError:
        pass
