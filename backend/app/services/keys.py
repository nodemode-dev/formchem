"""FormChem's keys through the family's shared store (app/services/form_secrets.py, CONTRACTS.md C5).

start() runs once when the engine starts, before any key is read. It configures the store, then seals the keys an
earlier FormChem kept in plain text in chat-keys.json, removing that file only after every key in it was sealed. A
key that cannot be sealed stays in the plain file and is reported when read, never treated as absent.
"""

import json

from app.core import config
from app.services import form_secrets, key_index

APP_ID = "formchem"
LEGACY_FILE = "chat-keys.json"
LEGACY_NAMES = {"anthropic": "provider:anthropic", "openai": "provider:openai"}
SecretsError = form_secrets.SecretsError
_failed: dict[str, str] = {}
_started = {"done": False}


def _legacy_path():
    return config.data_dir() / LEGACY_FILE


def migrate() -> None:
    _failed.clear()
    path = _legacy_path()
    try:
        raw = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        return
    except OSError as err:
        for name in LEGACY_NAMES.values():
            _failed[name] = f"The plain key file {path} cannot be read ({type(err).__name__}); it was left as it is."
        return
    try:
        data = json.loads(raw)
    except ValueError:
        data = None
    if not isinstance(data, dict):
        for name in LEGACY_NAMES.values():
            _failed[name] = f"The plain key file {path} is damaged; it was left as it is."
        return
    kept = True
    for old, value in data.items():
        name = LEGACY_NAMES.get(old)
        if name is None or not isinstance(value, str) or not value.strip():
            continue
        try:
            form_secrets.migrate_plain(name, value.strip())
            key_index.get(name)
        except SecretsError as err:
            _failed[name] = str(err)
            kept = False
    if kept:
        path.unlink(missing_ok=True)


def start(android_key=None) -> None:
    form_secrets.configure(APP_ID, config.data_dir(), android_key=android_key)
    _started["done"] = True
    migrate()


def started() -> bool:
    return _started["done"]


def _ready() -> None:
    if _started["done"]:
        return
    if config.is_android():
        raise SecretsError("the engine was started without its Android data key, so keys cannot be opened")
    start()


def get(name: str) -> str | None:
    _ready()
    value = key_index.get(name)
    if value is None and name in _failed:
        raise SecretsError(_failed[name])
    return value or None


def put(name: str, value: str) -> None:
    _ready()
    key_index.put(name, value)
    _failed.pop(name, None)


def delete(name: str) -> None:
    _ready()
    key_index.delete(name)
    _failed.pop(name, None)


def summary(name: str) -> tuple[bool, str]:
    """Whether a key is saved and its last four characters, from the list on disk; the keychain is not opened."""
    _ready()
    present, last4 = key_index.summary(name)
    if not present and name in _failed:
        raise SecretsError(_failed[name])
    return present, last4


def look() -> None:
    """The person opened the key settings: when the keychain refused the first look for older keys, asks once more."""
    try:
        _ready()
        key_index.adopt()
    except (SecretsError, OSError):
        return


def redact(text: str) -> str:
    out = str(text)
    for value in key_index.held():
        if len(value) >= 6:
            out = out.replace(value, "***")
    return out


def where() -> dict:
    _ready()
    found = {"store": key_index.store()}
    if found["store"] == "system":
        return {**found, "message": "Keys are kept in this computer's password store."}
    if config.is_android():
        return {**found, "message": "Keys are kept in an encrypted file in FormChem's own storage, its key held by the Android Keystore."}
    return {**found, "message": "No system password store answers here, so keys are kept in an encrypted file in the FormChem data folder, readable only by your account, with its key in your config folder."}
