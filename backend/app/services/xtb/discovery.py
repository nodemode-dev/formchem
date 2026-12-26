import os
import re
import shutil
import subprocess
import sys
import threading
import time
from dataclasses import asdict, dataclass, field
from pathlib import Path

from app.core import android, config
from app.services.xtb import CREST_HOME, LICENCE, MAX_THREADS, SETTING_CREST, SETTING_THREADS, SETTING_XTB, XTB_HOME, XtbError

PROGRAMS = {
    "xtb": {"title": "xtb", "names": ("xtb",), "setting": SETTING_XTB, "home": XTB_HOME,
            "version": re.compile(r"xtb\s+version\s+(\d+(?:\.\d+)+)", re.I)},
    "crest": {"title": "CREST", "names": ("crest",), "setting": SETTING_CREST, "home": CREST_HOME,
              "version": re.compile(r"\bversion\s+(\d+(?:\.\d+)+)", re.I)},
}
ANY_VERSION = re.compile(r"\b(\d+\.\d+(?:\.\d+)*)\b")
VERSION_WAIT = 15.0
LIFE = 30.0
_lock = threading.Lock()
_cache: dict[str, tuple[float, "Found"]] = {}


@dataclass
class Found:
    program: str
    title: str
    path: str | None = None
    how: str = ""
    state: str = "missing"
    version: str | None = None
    banner: str = ""
    message: str = ""
    home: str = ""
    licence: str = LICENCE
    looked: list[str] = field(default_factory=list)

    def answer(self) -> dict:
        return asdict(self)


def _windows() -> bool:
    return sys.platform.startswith("win")


def _setting(key: str) -> str:
    value = config.read_settings().get(key)
    return value.strip() if isinstance(value, str) else ""


def threads() -> int:
    value = config.read_settings().get(SETTING_THREADS)
    if isinstance(value, int) and not isinstance(value, bool) and 1 <= value <= MAX_THREADS:
        return value
    return max(1, min(4, os.cpu_count() or 1))


def settings() -> dict:
    s = config.read_settings()
    return {"xtb": _setting(SETTING_XTB), "crest": _setting(SETTING_CREST),
            "threads": s.get(SETTING_THREADS) if isinstance(s.get(SETTING_THREADS), int) else None, "threadsUsed": threads()}


def save(patch: dict) -> dict:
    out: dict = {}
    for key, name in (("xtb", SETTING_XTB), ("crest", SETTING_CREST)):
        if key in patch:
            value = patch[key]
            if value is not None and not isinstance(value, str):
                raise ValueError(f"{key} must be a path or empty")
            out[name] = (value or "").strip()[:4000]
    if "threads" in patch:
        value = patch["threads"]
        if value is None or value == "":
            out[SETTING_THREADS] = None
        elif isinstance(value, bool) or not isinstance(value, int) or not 1 <= value <= MAX_THREADS:
            raise ValueError(f"threads must be a whole number from 1 to {MAX_THREADS}, or empty for automatic")
        else:
            out[SETTING_THREADS] = value
    if out:
        config.write_settings(out)
        forget()
    return settings()


def forget() -> None:
    with _lock:
        _cache.clear()


def folders() -> list[Path]:
    home = Path.home()
    out: list[Path] = []
    for var in ("CONDA_PREFIX", "MAMBA_ROOT_PREFIX"):
        if os.environ.get(var):
            base = Path(os.environ[var])
            out += [base / "Library" / "bin", base / "Scripts"] if _windows() else [base / "bin"]
    for name in ("miniforge3", "mambaforge", "miniconda3", "anaconda3", "micromamba"):
        out.append(home / name / ("Library/bin" if _windows() else "bin"))
    if _windows():
        local = Path(os.environ.get("LOCALAPPDATA") or home / "AppData" / "Local")
        out += [local / "Programs" / "xtb" / "bin", local / "Programs" / "crest", home / "xtb" / "bin"]
        return list(dict.fromkeys(out))
    out += [home / ".local" / "bin", home / "bin", home / "xtb" / "bin", home / ".local" / "xtb" / "bin", Path("/opt/conda/bin"),
            Path("/opt/homebrew/bin"), Path("/usr/local/bin"), Path("/opt/local/bin"), Path("/usr/bin")]
    return list(dict.fromkeys(out))


def _runnable(path: Path) -> bool:
    return path.is_file() and (_windows() or os.access(path, os.X_OK))


def _candidates(program: str) -> list[tuple[str, Path]]:
    spec = PROGRAMS[program]
    endings = (".exe", ".bat", ".cmd", "") if _windows() else ("",)
    out: list[tuple[str, Path]] = []
    for name in spec["names"]:
        hit = shutil.which(name)
        if hit:
            out.append(("path", Path(hit)))
    out += [("folder", folder / (name + ending)) for folder in folders() for name in spec["names"] for ending in endings]
    return out


def version_of(path: str, program: str) -> tuple[str | None, str, str]:
    try:
        done = subprocess.run([path, "--version"], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                              timeout=VERSION_WAIT, env=child_env(1), **hidden())
    except subprocess.TimeoutExpired:
        return None, "", f"did not answer --version within {VERSION_WAIT:.0f} s"
    except OSError as exc:
        return None, "", f"could not start: {exc.strerror or exc}"
    text = done.stdout.decode("utf-8", "replace")
    found = PROGRAMS[program]["version"].search(text)
    if found:
        return found.group(1), _line_of(text, found.start()), ""
    loose = ANY_VERSION.search(text)
    if loose and program.lower() in text.lower():
        return loose.group(1), _line_of(text, loose.start()), ""
    return None, text.strip().splitlines()[-1][:200] if text.strip() else "", f"--version gave no {PROGRAMS[program]['title']} version line (exit code {done.returncode})"


def _line_of(text: str, at: int) -> str:
    start = text.rfind("\n", 0, at) + 1
    end = text.find("\n", at)
    return text[start:end if end >= 0 else len(text)].strip()[:200]


def hidden() -> dict:
    return {"creationflags": getattr(subprocess, "CREATE_NO_WINDOW", 0)} if _windows() else {}


def child_env(n: int) -> dict:
    env = dict(os.environ)
    env.update({"OMP_NUM_THREADS": f"{n},1", "MKL_NUM_THREADS": str(n), "OPENBLAS_NUM_THREADS": str(n), "OMP_MAX_ACTIVE_LEVELS": "1"})
    env.setdefault("OMP_STACKSIZE", "1G")
    return env


def _missing(found: Found) -> str:
    spec = PROGRAMS[found.program]
    return (f"{spec['title']} was not found. FormChem does not include or download it ({LICENCE}): install it from {spec['home']}, "
            f"then put it on PATH or set its path in Preferences > 3D.")


def find(program: str, fresh: bool = False) -> Found:
    if program not in PROGRAMS:
        raise KeyError(program)
    with _lock:
        hit = _cache.get(program)
        if hit and not fresh and hit[1].state == "runs" and time.monotonic() - hit[0] < LIFE:
            return hit[1]
    found = _locate(program)
    with _lock:
        _cache[program] = (time.monotonic(), found)
    return found


def _locate(program: str) -> Found:
    spec = PROGRAMS[program]
    found = Found(program, spec["title"], home=spec["home"])
    if config.is_android():
        found.message = android.XTB
        return found
    chosen = _setting(spec["setting"])
    if chosen:
        p = Path(chosen).expanduser()
        found.looked.append(str(p))
        if p.is_dir():
            inside = [p / (name + e) for name in spec["names"] for e in ((".exe", "") if _windows() else ("",))]
            p = next((c for c in inside if _runnable(c)), p)
        if not _runnable(p):
            found.state = "bad_setting"
            found.path = str(p)
            found.how = "setting"
            found.message = (f"The {spec['title']} path in Preferences > 3D ({p}) is not a program that can run: correct it, or clear it to search PATH. "
                             f"FormChem does not include or download {spec['title']} ({LICENCE}); it is available from {spec['home']}.")
            return found
        return _checked(found, str(p), "setting")
    seen: set[str] = set()
    for how, p in _candidates(program):
        key = os.path.normcase(str(p))
        if key in seen:
            continue
        seen.add(key)
        found.looked.append(str(p))
        if _runnable(p):
            return _checked(found, str(p), how)
    found.message = _missing(found)
    return found


def _checked(found: Found, path: str, how: str) -> Found:
    found.path, found.how = path, how
    version, banner, error = version_of(path, found.program)
    found.version, found.banner = version, banner
    if version:
        found.state = "runs"
        found.message = f"{found.title} {version} at {path}"
    else:
        found.state = "broken"
        found.message = f"{found.title} at {path} {error}."
    return found


def usable(program: str) -> Found:
    found = find(program)
    if found.state != "runs":
        found = find(program, fresh=True)
    if found.state != "runs":
        raise XtbError(found.message, 424)
    return found


def status(fresh: bool = False) -> dict:
    return {key: find(key, fresh).answer() for key in PROGRAMS}
