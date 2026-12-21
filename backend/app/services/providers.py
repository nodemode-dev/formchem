from __future__ import annotations

import re
from dataclasses import dataclass

import httpx

from app.core import config
from app.services import keys

ANTHROPIC_VERSION = "2023-06-01"
PLAIN_ID = re.compile(r"^[A-Za-z0-9-]{1,48}$")
OPENCODE_LEGACY = "https://opencode.ai/zen/v1"
OPENCODE_MODELS = "https://opencode.ai/inference/v1/models"
OPENCODE_ANTHROPIC = "https://opencode.ai/inference/anthropic/v1"
OLD_OPENAI = "https://api.openai.com/v1"


@dataclass(frozen=True)
class Preset:
    id: str
    name: str
    base_url: str
    local: bool


PRESETS = (
    Preset("opencode-zen", "OpenCode", "https://opencode.ai/inference/openai/v1", False),
    Preset("opencode-go", "OpenCode Go", "https://opencode.ai/zen/go/v1", False),
    Preset("anthropic", "Anthropic", "https://api.anthropic.com/v1", False),
    Preset("openai", "OpenAI", "https://api.openai.com/v1", False),
    Preset("xai", "xAI", "https://api.x.ai/v1", False),
    Preset("google", "Google", "https://generativelanguage.googleapis.com/v1beta/openai", False),
    Preset("openrouter", "OpenRouter", "https://openrouter.ai/api/v1", False),
    Preset("ollama", "Ollama", "http://127.0.0.1:11434/v1", True),
    Preset("lmstudio", "LM Studio", "http://127.0.0.1:1234/v1", True),
)


class ProviderError(RuntimeError):
    pass


def preset(pid: str) -> Preset | None:
    return next((p for p in PRESETS if p.id == pid), None)


def key_ref(pid: str) -> str:
    return f"provider:{pid}"


def _entry(p: Preset) -> dict:
    return {"id": p.id, "kind": "preset", "name": p.name, "base_url": p.base_url, "model": "", "key_ref": key_ref(p.id)}


def defaults() -> dict:
    return {"active": PRESETS[0].id, "list": [_entry(p) for p in PRESETS]}


def allowed(base: str, local: bool) -> bool:
    return base.startswith("https://") or (local and base.startswith("http://"))


def loopback(base: str) -> bool:
    return bool(re.match(r"^http://(127\.0\.0\.1|localhost|\[::1\])(:|/|$)", base))


def is_local(p: dict) -> bool:
    known = preset(str(p.get("id")))
    return p.get("kind") == "custom" or bool(known and known.local)


def normalised(raw: object) -> dict:
    data = raw if isinstance(raw, dict) else {}
    seen: list[str] = []
    out: list[dict] = []
    for p in data.get("list") or []:
        if not isinstance(p, dict):
            continue
        pid = str(p.get("id") or "")
        known = preset(pid)
        if not PLAIN_ID.match(pid) or pid in seen or (p.get("kind") != "custom" and not known):
            continue
        seen.append(pid)
        row = {"id": pid, "kind": "custom", "name": str(p.get("name") or "").strip()[:80], "base_url": str(p.get("base_url") or "").strip().rstrip("/"),
               "model": str(p.get("model") or "").strip()[:200], "key_ref": key_ref(pid)}
        if known:
            row["kind"], row["name"] = "preset", known.name
            legacy = pid == "opencode-zen" and row["base_url"] == OPENCODE_LEGACY
            if (not known.local and not legacy) or not row["base_url"]:
                row["base_url"] = known.base_url
        out.append(row)
    out.extend(_entry(p) for p in PRESETS if p.id not in seen)
    active = str(data.get("active") or "")
    return {"active": active if any(p["id"] == active for p in out) else PRESETS[0].id, "list": out}


def check(data: dict) -> None:
    for p in data["list"]:
        if p["base_url"] and not allowed(p["base_url"], is_local(p)):
            raise ProviderError(f"{p['name']}'s address must start with https:// (or http:// for a provider on your own computer or network)")
        if p["kind"] == "custom" and not p["name"]:
            raise ProviderError("A provider of your own needs a name.")


def _from_chat(chat: dict) -> dict:
    data = defaults()
    rows = {p["id"]: p for p in data["list"]}
    sub = lambda name: chat.get(name) if isinstance(chat.get(name), dict) else {}
    text = lambda v: v.strip() if isinstance(v, str) else ""
    rows["anthropic"]["model"] = text(sub("anthropic").get("model"))
    openai = sub("openai")
    base = text(openai.get("baseUrl")).rstrip("/")
    custom = bool(base) and base != OLD_OPENAI
    if custom:
        data["list"].append({"id": "custom-1", "kind": "custom", "name": "OpenAI-compatible", "base_url": base, "model": text(openai.get("model")), "key_ref": key_ref("custom-1")})
    else:
        rows["openai"]["model"] = text(openai.get("model"))
    ollama = sub("ollama")
    url = text(ollama.get("url")).rstrip("/")
    if url:
        rows["ollama"]["base_url"] = url if url.endswith("/v1") else url + "/v1"
    rows["ollama"]["model"] = text(ollama.get("model"))
    was = chat.get("provider")
    data["active"] = {"anthropic": "anthropic", "openai": "custom-1" if custom else "openai", "ollama": "ollama"}.get(was, PRESETS[0].id)
    if custom:
        try:
            moved = keys.get(key_ref("openai"))
            if moved and not keys.get(key_ref("custom-1")):
                keys.put(key_ref("custom-1"), moved)
                keys.delete(key_ref("openai"))
        except keys.SecretsError:
            pass
    return data


def load() -> dict:
    stored = config.read_settings()
    raw = stored.get("providers")
    if isinstance(raw, dict):
        return normalised(raw)
    chat = stored.get("chat") if isinstance(stored.get("chat"), dict) else {}
    data = normalised(_from_chat(chat))
    config.write_settings({"providers": data})
    return data


def save(raw: object) -> dict:
    data = normalised(raw)
    check(data)
    config.write_settings({"providers": data})
    return data


def find(data: dict, pid: str | None = None) -> dict | None:
    want = pid or data.get("active")
    return next((p for p in data["list"] if p["id"] == want), None)


def where_kept() -> str:
    try:
        said = keys.where()["message"]
    except keys.SecretsError as err:
        return f"Keys cannot be used right now: {err}"
    return f"{said} A key is sent only to the address of its own provider."


def key_set(pid: str, key: str) -> None:
    if not PLAIN_ID.match(pid):
        raise ProviderError(f"{pid!r} is not a provider id.")
    key = key.strip()
    if not key or any(c.isspace() for c in key) or len(key) > 4096:
        raise ProviderError("That does not look like a key.")
    try:
        keys.put(key_ref(pid), key)
    except keys.SecretsError as err:
        raise ProviderError(f"The key was not saved: {err}") from None


def key_clear(pid: str) -> None:
    if not PLAIN_ID.match(pid):
        raise ProviderError(f"{pid!r} is not a provider id.")
    try:
        keys.delete(key_ref(pid))
    except keys.SecretsError as err:
        raise ProviderError(f"The key was not removed: {err}") from None


def key(pid: str) -> str:
    try:
        return keys.get(key_ref(pid)) or ""
    except keys.SecretsError as err:
        raise ProviderError(f"The saved key cannot be opened: {err}") from None


def key_views(data: dict) -> list[dict]:
    out = []
    for p in data["list"]:
        try:
            (present, last4), error = keys.summary(key_ref(p["id"])), None
        except keys.SecretsError as exc:
            present, last4, error = False, "", f"The saved key cannot be opened: {exc}"
        out.append({"id": p["id"], "present": present, "last4": last4 or None, **({"error": error} if error else {})})
    return out


def usable(p: dict) -> tuple[str, str]:
    base = p.get("base_url") or ""
    if not base or not allowed(base, is_local(p)):
        raise ProviderError(f"{p['name']} has no usable address; set it in the Chat settings.")
    found = key(p["id"])
    if found and not base.startswith("https://") and not loopback(base):
        raise ProviderError(f"FormChem sends {p['name']}'s key only over https or to this device; change the address to https://.")
    return base, found


def _legacy_zen(p: dict) -> bool:
    return p["id"] == "opencode-zen" and p.get("base_url") == OPENCODE_LEGACY


def messages_base(p: dict) -> str:
    if p["id"] == "opencode-zen" and not _legacy_zen(p):
        return OPENCODE_ANTHROPIC
    return p["base_url"]


_models: dict[str, list[dict]] = {}


def _says_anthropic(entry: dict) -> bool:
    api = entry.get("api")
    if entry.get("recommended_api") == "messages" or (isinstance(api, dict) and "messages" in api):
        return True
    return any("anthropic" in str(entry.get(k) or "").lower() for k in ("owned_by", "provider", "type", "format"))


async def models(p: dict) -> list[dict]:
    base, found = usable(p)
    headers = {"Accept": "application/json", "User-Agent": f"formchem/{config.VERSION}"}
    if p["id"] == "anthropic":
        headers.update({"x-api-key": found, "anthropic-version": ANTHROPIC_VERSION} if found else {"anthropic-version": ANTHROPIC_VERSION})
    elif found:
        headers["Authorization"] = f"Bearer {found}"
    url = OPENCODE_MODELS if p["id"] == "opencode-zen" and not _legacy_zen(p) else f"{base}/models"
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(20.0), trust_env=not loopback(base), follow_redirects=False) as client:
            resp = await client.get(url, headers=headers)
    except httpx.HTTPError as exc:
        raise ProviderError(f"{p['name']} could not be reached: {type(exc).__name__}") from None
    if resp.status_code != 200:
        said = resp.text[:240]
        raise ProviderError(f"{p['name']} answered {resp.status_code}: {said.replace(found, '[key]') if found else said}")
    try:
        body = resp.json()
    except ValueError:
        raise ProviderError(f"{p['name']} answered with something that is not JSON.") from None
    rows = (body.get("data") or body.get("models") or []) if isinstance(body, dict) else []
    out: dict[str, dict] = {}
    for m in rows if isinstance(rows, list) else []:
        if not isinstance(m, dict):
            continue
        mid = str(m.get("id") or m.get("name") or "").removeprefix("models/")
        if mid:
            out[mid] = {"id": mid, "messages": p["id"] == "anthropic" or _says_anthropic(m)}
    listed = sorted(out.values(), key=lambda m: m["id"])
    _models[p["base_url"]] = listed
    return listed


async def wire(p: dict, model: str) -> str:
    if p["id"] == "anthropic":
        return "messages"
    if p["id"] != "opencode-zen":
        return "chat-completions"
    if model.startswith("gpt-"):
        return "responses"
    listed = _models.get(p["base_url"])
    if listed is None:
        try:
            listed = await models(p)
        except ProviderError:
            listed = []
    return "messages" if any(m["id"] == model and m["messages"] for m in listed) else "chat-completions"
