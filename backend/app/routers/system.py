import platform
import re
import sys
from functools import cache

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import PlainTextResponse

from app.core import config, window_key
from app.core.local_guard import from_window

router = APIRouter()
NOTICES_CAP = 16 * 1024 * 1024
UI_KEY = re.compile(r"^(formchem[._][\w.:-]{1,100}|nodemode_ui_settings)$")
PREF_SHAPES: dict[str, tuple] = {
    "autosaveInterval": ("int", 10, 3600),
    "drawStyle": ("enum", ("journal1996", "journalCompact", "presentation", "largePrint")),
    "bondLength": ("num", 4.0, 72.0),
    "lineWidth": ("num", 0.1, 8.0),
    "boldWidth": ("num", 0.5, 16.0),
    "labelSize": ("num", 4.0, 48.0),
    "scaleLabels": ("bool",),
    "colorAtoms": ("bool",),
    "carbonLabels": ("enum", ("none", "terminal", "all")),
    "valenceWarnings": ("bool",),
    "implicitHydrogens": ("bool",),
    "stereoLabels": ("bool",),
    "aromaticStyle": ("enum", ("alternating", "circle")),
    "expandAbbreviations": ("bool",),
    "display3d": ("enum", ("stick", "ballStick", "spaceFill", "wire")),
    "forceField": ("enum", ("MMFF94", "UFF")),
    "quality3d": ("enum", ("draft", "standard", "high")),
    "exportDpi": ("int", 72, 2400),
    "embedEditable": ("bool",),
    "transparentBackground": ("bool",),
    "lookupNames": ("bool",),
    "checkUpdates": ("bool",),
    "fetchTools": ("bool",),
}
SETTINGS_KEYS = {"agentsAllowed", "agentsBlocked", "author", "autosave", "recent", "chat", "claude", "codexBin", "cursorBin", "antigravityBin", "keys", "pinned", "recentHidden", "ui", *PREF_SHAPES}


def _shaped(key: str, value: object) -> object:
    kind, *rule = PREF_SHAPES[key]
    if kind == "bool":
        return value if isinstance(value, bool) else None
    if kind == "enum":
        return value if isinstance(value, str) and value in rule[0] else None
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value != value:
        return None
    low, high = rule
    clamped = min(max(value, low), high)
    return int(round(clamped)) if kind == "int" else round(float(clamped), 2)


@cache
def _module_version(module: str) -> str | None:
    try:
        found = __import__(module)
    except Exception:
        return None
    return str(getattr(found, "__version__", "") or "") or None


@router.post("/window/key")
def claim_window_key() -> dict:
    if window_key.stdout_mode():
        raise HTTPException(404, "Not Found")
    key = window_key.claim()
    if key is None:
        raise HTTPException(409, "Another window already holds this engine's window key; use that window, or restart FormChem")
    return {"key": key}


@router.post("/window/ticket")
def window_ticket(request: Request) -> dict:
    window_key.require(request)
    return {"ticket": window_key.ticket()}


@router.get("/window/view-key")
def window_view_key(request: Request) -> dict:
    window_key.require(request)
    return {"key": window_key.VIEW, "param": window_key.VIEW_PARAM}


@router.get("/health")
def health() -> dict:
    return {"ok": True, "app": config.APP_NAME, "version": config.VERSION}


@router.get("/version")
def version() -> dict:
    return {
        "app": config.APP_NAME,
        "version": config.VERSION,
        "python": sys.version.split()[0],
        "platform": platform.system().lower(),
        "rdkit": _module_version("rdkit"),
        "indigo": _module_version("indigo"),
    }


@router.get("/notices", response_class=PlainTextResponse)
def notices() -> str:
    try:
        with open(config.notices_path(), encoding="utf-8") as handle:
            text = handle.read(NOTICES_CAP + 1)
    except OSError:
        raise HTTPException(404, "The third-party notices are not in this build") from None
    if len(text) > NOTICES_CAP:
        raise HTTPException(500, "The third-party notices file is larger than expected")
    return text


@router.get("/capabilities")
def capabilities() -> dict:
    return {
        "rdkit": _module_version("rdkit") is not None,
        "indigo": _module_version("indigo") is not None,
        "desktop": config.is_desktop(),
        "dataDir": str(config.data_dir()),
        "port": config.port(),
        "secondWindowClaim": window_key.STATE["secondClaim"],
    }


@router.get("/settings")
def get_settings(request: Request) -> dict:
    window_key.require(request)
    return config.read_settings()


@router.post("/settings")
def set_settings(patch: dict, request: Request) -> dict:
    if ("agentsAllowed" in patch or "agentsBlocked" in patch) and not from_window(request.headers.get("origin"), request.headers.get("host", ""), config.cors_origins()):
        raise HTTPException(403, "only FormChem's own window changes agent access")
    allowed = {k: v for k, v in patch.items() if k in SETTINGS_KEYS and (k not in ("claude", "keys") or isinstance(v, dict))}
    for key in ("pinned", "recentHidden"):
        if key in allowed:
            allowed[key] = [str(i)[:80] for i in allowed[key] if isinstance(i, str)][:500] if isinstance(allowed[key], list) else []
    if "ui" in allowed:
        ui = config.read_settings().get("ui")
        ui = dict(ui) if isinstance(ui, dict) else {}
        for k, v in (allowed["ui"] if isinstance(allowed["ui"], dict) else {}).items():
            if not UI_KEY.match(str(k)):
                continue
            if v is None:
                ui.pop(k, None)
            elif isinstance(v, str) and len(v) <= 65536:
                ui[k] = v
        allowed["ui"] = dict(list(ui.items())[-400:])
    if "keys" in allowed:
        allowed["keys"] = {str(cid)[:120]: [str(k)[:40] for k in combos][:4] for cid, combos in list(allowed["keys"].items())[:2000] if isinstance(combos, list)}
    if "claude" in allowed:
        allowed["claude"] = {f: str(allowed["claude"].get(f) or "").strip()[:4000] for f in ("bin", "folder", "firstMessage")}
    for key in ("codexBin", "cursorBin", "antigravityBin"):
        if key in allowed:
            allowed[key] = str(allowed[key] or "").strip()[:4000] if isinstance(allowed[key], str) else ""
    for key in PREF_SHAPES.keys() & allowed.keys():
        shaped = _shaped(key, allowed[key])
        if shaped is None:
            del allowed[key]
        else:
            allowed[key] = shaped
    if "autosave" in allowed and not isinstance(allowed["autosave"], bool):
        del allowed["autosave"]
    return config.write_settings(allowed)
