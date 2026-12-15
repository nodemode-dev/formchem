import json
import os
import sys
import threading
from pathlib import Path

from app import __version__

_SETTINGS_LOCK = threading.Lock()

APP_NAME = "formchem"
APP_TITLE = "FormChem"
VERSION = __version__
FRONTEND_PORT = 5220
PREVIEW_PORT = 5221
BACKEND_PORT = 8220
DESKTOP_PORT_PREFER = 8221
MAX_UPLOAD_BYTES = 1024 * 1024 * 1024
BACKEND_DIR = Path(__file__).resolve().parents[2]
REPO_DIR = BACKEND_DIR.parent


def _load_env_file() -> None:
    env = BACKEND_DIR / ".env"
    if not env.is_file():
        return
    for line in env.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        if value.strip():
            os.environ.setdefault(key.strip(), value.strip())


_load_env_file()


def env(key: str, default: str | None = None) -> str | None:
    value = os.environ.get(f"FORMCHEM_{key}")
    return default if value is None else value


def _ensure(path: Path) -> Path:
    path.mkdir(parents=True, exist_ok=True)
    return path


def data_dir() -> Path:
    raw = env("DATA_DIR")
    return _ensure(Path(raw).expanduser() if raw else Path.home() / "formchem")


def settings_path() -> Path:
    return data_dir() / "settings.json"


def discovery_path() -> Path:
    return data_dir() / "engine.json"


def resource_dir() -> Path:
    return Path(getattr(sys, "_MEIPASS", BACKEND_DIR))


NOTICES_NAME = "THIRD-PARTY-NOTICES.txt"


def notices_path() -> Path:
    given = env("NOTICES")
    if given:
        return Path(given)
    return Path(sys._MEIPASS) / NOTICES_NAME if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS") else REPO_DIR / NOTICES_NAME


def is_desktop() -> bool:
    return env("DESKTOP") == "1"


def is_android() -> bool:
    return env("PLATFORM") == "android"


def port() -> int:
    return int(env("PORT") or BACKEND_PORT)


def cors_origins() -> list[str]:
    raw = env("CORS_ORIGINS")
    if raw:
        return [o.strip() for o in raw.split(",") if o.strip()]
    return [f"http://localhost:{FRONTEND_PORT}", f"http://127.0.0.1:{FRONTEND_PORT}", f"http://localhost:{PREVIEW_PORT}", "tauri://localhost", "http://tauri.localhost"]


def dist_dir() -> Path | None:
    raw = env("DIST")
    if raw and (Path(raw) / "index.html").is_file():
        return Path(raw)
    return None


def stored_settings() -> dict:
    try:
        found = json.loads(settings_path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return found if isinstance(found, dict) else {}


def read_settings() -> dict:
    from app.core import seal

    return seal.effective(stored_settings())


def write_settings(patch: dict) -> dict:
    with _SETTINGS_LOCK:
        return _write_settings(patch)


def _write_settings(patch: dict) -> dict:
    from app.core import seal

    stored = stored_settings()
    patch = {k: v for k, v in patch.items() if k not in ("seal", "sealBroken")}
    if patch.get("agentsBlocked"):
        patch = {**patch, "agentsBlocked": True, "agentsAllowed": False}
    elif patch.get("agentsAllowed"):
        patch = {**patch, "agentsBlocked": False}
    if any(k in patch for k in ("agentsAllowed", "agentsBlocked", "claude") + seal.LATER):
        current = seal.effective(stored)
        merged = seal.sign({**stored, **{k: current[k] for k in ("agentsAllowed", "claude") + seal.LATER if k in current}, **patch})
    else:
        merged = {**stored, **patch}
    tmp = settings_path().with_suffix(".tmp")
    tmp.write_text(json.dumps(merged, indent=2), encoding="utf-8")
    tmp.replace(settings_path())
    return read_settings()
