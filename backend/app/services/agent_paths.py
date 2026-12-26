import os
import shutil
import stat
import sys
import tempfile
from contextvars import ContextVar
from dataclasses import dataclass
from pathlib import Path

from app.core import config

SETTING = "agentFolders"
AGENT_FOLDER = "Agent"
DRAWINGS = "Drawings"
NOFOLLOW = getattr(os, "O_NOFOLLOW", 0)
CLOEXEC = getattr(os, "O_CLOEXEC", 0)
DIRECTORY = getattr(os, "O_DIRECTORY", 0)
NEW_FILE_MODE = 0o644
UNKNOWN = -1
F_GETPATH = 50
MAXPATHLEN = 1024


@dataclass(frozen=True)
class Gate:
    folders: tuple[Path, ...]
    approved: tuple[tuple[str, int, int], ...] = ()


_GATE: ContextVar[Gate | None] = ContextVar("formchem_agent_gate", default=None)


class OutsideAgentFolders(PermissionError):
    pass


def agent_dir() -> Path:
    folder = config.data_dir() / AGENT_FOLDER
    folder.mkdir(parents=True, exist_ok=True)
    if os.name != "nt":
        os.chmod(folder, 0o700)
    return folder


def drawings_dir() -> Path:
    folder = config.data_dir() / DRAWINGS
    folder.mkdir(parents=True, exist_ok=True)
    return folder


def granted() -> list[Path]:
    extra = config.read_settings().get(SETTING)
    named = [Path(x) for x in extra if isinstance(x, str) and x.strip() and os.path.isabs(x)] if isinstance(extra, list) else []
    data = real(config.data_dir())
    named = [p for p in named if not (data == real(p) or data.is_relative_to(real(p)) or real(p).is_relative_to(data))]
    return [agent_dir(), drawings_dir(), *named]


def real(path) -> Path:
    return Path(os.path.realpath(path))


def exact(raw, what: str = "path") -> Path:
    if not isinstance(raw, str) or not raw:
        raise OutsideAgentFolders(f"Give {what} as a full absolute path.")
    if raw != raw.strip():
        raise OutsideAgentFolders(f"{what} starts or ends with white space; give the path exactly.")
    if "\x00" in raw or not os.path.isabs(raw):
        raise OutsideAgentFolders(f"Give {what} as a full absolute path, such as {agent_dir() / 'aspirin.fchem'}.")
    if ".." in Path(raw).parts:
        raise OutsideAgentFolders(f"{what} has a .. part; give the real path without it.")
    return Path(raw)


def inside(path: Path, folders: list[Path] | None = None) -> bool:
    target = real(path)
    for folder in folders if folders is not None else granted():
        try:
            target.relative_to(real(folder))
            return True
        except ValueError:
            continue
    return False


def outside(paths: list[Path]) -> list[Path]:
    folders = granted()
    return [p for p in paths if not inside(p, folders)]


def identity(path) -> tuple[str, int, int]:
    target = real(path)
    try:
        st = os.stat(target)
    except OSError:
        return str(target), UNKNOWN, UNKNOWN
    return str(target), st.st_dev, st.st_ino


def approve(paths: list[Path]) -> tuple[tuple[str, int, int], ...]:
    return tuple(identity(p) for p in paths)


def gate(folders: list[Path], approved: tuple[tuple[str, int, int], ...] = ()):
    return _GATE.set(Gate(tuple(real(f) for f in folders), tuple(approved)))


def ungate(token) -> None:
    _GATE.reset(token)


def current() -> Gate | None:
    return _GATE.get()


def active() -> bool:
    return _GATE.get() is not None


def fd_path(fd: int) -> Path | None:
    if sys.platform == "darwin":
        import fcntl

        try:
            raw = fcntl.fcntl(fd, F_GETPATH, b"\0" * MAXPATHLEN)
        except OSError:
            return None
        return Path(os.fsdecode(raw.split(b"\0", 1)[0]))
    if sys.platform.startswith(("linux", "android")):
        try:
            return Path(os.readlink(f"/proc/self/fd/{fd}"))
        except OSError:
            return None
    return None


def _refused(path, why: str = "") -> OutsideAgentFolders:
    return OutsideAgentFolders(why or f"{path} is outside the folders agents may use. Put the file in FormChem's Agent folder ({agent_dir()}), "
                                      "or ask the person to add its folder under Agent folders, then retry.")


def _same(st: os.stat_result | None, dev: int, ino: int) -> bool:
    return dev == UNKNOWN or (st is not None and (st.st_dev, st.st_ino) == (dev, ino))


def _approved(target: Path, st: os.stat_result | None, g: Gate) -> bool:
    for path, dev, ino in g.approved:
        if str(target) == path:
            return _same(st, dev, ino)
        try:
            target.relative_to(path)
        except ValueError:
            continue
        try:
            folder = os.stat(path)
        except OSError:
            return False
        if stat.S_ISDIR(folder.st_mode) and _same(folder, dev, ino):
            return True
    return False


def _allowed(target: Path, st: os.stat_result | None, g: Gate) -> bool:
    return inside(target, list(g.folders)) or _approved(target, st, g)


def check(path) -> Path:
    g = _GATE.get()
    if g is None:
        return Path(path)
    target = real(path)
    try:
        st = os.stat(target)
    except OSError:
        st = None
    if not _allowed(target, st, g):
        raise _refused(path)
    return target


def read_bytes(path) -> bytes:
    g = _GATE.get()
    if g is None:
        raise _refused(path, "FormChem reads files for an agent only inside a checked call.")
    target = check(path)
    try:
        fd = os.open(target, os.O_RDONLY | NOFOLLOW | CLOEXEC)
    except OSError as exc:
        raise _refused(path, f"{path} could not be opened ({exc.strerror or exc}).") from None
    try:
        st = os.fstat(fd)
        if not stat.S_ISREG(st.st_mode):
            raise _refused(path, f"{path} is not a regular file.")
        if st.st_nlink > 1:
            raise _refused(path, f"{path} has other names (a hard link), so FormChem cannot tell where it really lives; agents may not read it. Copy it into the Agent folder instead.")
        try:
            now = os.lstat(target)
        except OSError:
            now = None
        if real(path) != target or now is None or (now.st_dev, now.st_ino) != (st.st_dev, st.st_ino) or not _allowed(target, st, g):
            raise _refused(path, f"{path} changed while FormChem was reading it; agents may not read it now.")
        opened = fd_path(fd)
        if opened is not None and not _allowed(opened, st, g):
            raise _refused(path, f"{path} changed while FormChem was reading it; agents may not read it now.")
        chunks = []
        while True:
            chunk = os.read(fd, 1 << 20)
            if not chunk:
                break
            chunks.append(chunk)
        return b"".join(chunks)
    finally:
        os.close(fd)


_SNAPSHOTS: set[str] = set()


def snapshot(path) -> Path:
    data = read_bytes(path)
    folder = Path(tempfile.mkdtemp(prefix="formchem-agent-"))
    target = folder / Path(path).name
    fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL | NOFOLLOW | CLOEXEC, 0o600)
    with os.fdopen(fd, "wb") as handle:
        handle.write(data)
    _SNAPSHOTS.add(str(target))
    return target


def is_snapshot(path) -> bool:
    return str(path) in _SNAPSHOTS


def drop_snapshot(copy: Path | None) -> None:
    if copy is not None and str(copy) in _SNAPSHOTS:
        _SNAPSHOTS.discard(str(copy))
        shutil.rmtree(copy.parent, ignore_errors=True)


def private_copy(path, into: Path) -> Path:
    if is_snapshot(path):
        return Path(path)
    target = Path(into) / Path(path).name
    fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL | NOFOLLOW | CLOEXEC, 0o600)
    with os.fdopen(fd, "wb") as handle:
        handle.write(read_bytes(path))
    return target


def check_folder(path) -> Path:
    g = _GATE.get()
    target = check(path)
    if g is None:
        return target
    if os.path.islink(path) or not os.path.isdir(target):
        raise _refused(path, f"{path} is not a folder FormChem may use for an agent.")
    return target


def write_plan(path, replace: bool = False) -> tuple[tuple[str, int, int], str]:
    target = Path(path)
    folder = real(target.parent)
    if not folder.is_dir():
        raise _refused(path, f"The folder {target.parent} does not exist.")
    final = folder / target.name
    if os.path.lexists(final) and not replace:
        raise _refused(path, f"{final} already exists. FormChem does not write over a file for an agent: choose a new name.")
    return identity(folder), target.name


def _open_folder(folder: tuple[str, int, int]) -> int:
    path, dev, ino = folder
    fd = os.open(path, os.O_RDONLY | DIRECTORY | NOFOLLOW | CLOEXEC)
    st = os.fstat(fd)
    if dev == UNKNOWN or (st.st_dev, st.st_ino) != (dev, ino):
        os.close(fd)
        raise OSError(f"{path} is not the folder that was approved; it was moved or replaced.")
    return fd


def _place(part: str, name: str, dfd: int) -> None:
    if not config.is_android():
        os.link(part, name, src_dir_fd=dfd, dst_dir_fd=dfd, follow_symlinks=False)
        return
    os.close(os.open(name, os.O_WRONLY | os.O_CREAT | os.O_EXCL | NOFOLLOW | CLOEXEC, NEW_FILE_MODE, dir_fd=dfd))
    try:
        os.replace(part, name, src_dir_fd=dfd, dst_dir_fd=dfd)
    except OSError:
        os.unlink(name, dir_fd=dfd)
        raise


def write_in(folder: tuple[str, int, int], name: str, data: bytes, replace: bool = False) -> Path:
    if os.sep in name or (os.altsep and os.altsep in name) or name in ("", ".", ".."):
        raise OSError(f"{name} is not a file name.")
    dfd = _open_folder(folder)
    part = f".{name[:60]}.{os.getpid()}.{os.urandom(6).hex()}.part"
    try:
        fd = os.open(part, os.O_WRONLY | os.O_CREAT | os.O_EXCL | NOFOLLOW | CLOEXEC, NEW_FILE_MODE, dir_fd=dfd)
        with os.fdopen(fd, "wb") as handle:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        if replace:
            try:
                st = os.stat(name, dir_fd=dfd, follow_symlinks=False)
                if stat.S_ISREG(st.st_mode) and st.st_nlink > 1:
                    raise OSError(f"{name} has other names (a hard link); FormChem does not replace it for an agent.")
            except FileNotFoundError:
                pass
            os.replace(part, name, src_dir_fd=dfd, dst_dir_fd=dfd)
        else:
            _place(part, name, dfd)
        return Path(folder[0]) / name
    except FileExistsError:
        raise OSError(f"{Path(folder[0]) / name} appeared while FormChem was writing; nothing was written over it.") from None
    finally:
        try:
            os.unlink(part, dir_fd=dfd)
        except OSError:
            pass
        os.close(dfd)
