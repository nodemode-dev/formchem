from app.services import keys as store

KEY_PROVIDERS = ("anthropic", "openai")
SecretsError = store.SecretsError


def _ref(provider: str) -> str:
    return f"provider:{provider}"


def get(provider: str) -> str:
    return store.get(_ref(provider)) or ""


def has(provider: str) -> bool:
    return bool(get(provider))


def status() -> dict:
    out: dict = {"errors": {}}
    for p in KEY_PROVIDERS:
        try:
            out[p] = has(p)
        except SecretsError as err:
            out[p] = False
            out["errors"][p] = str(err)
    return out


def put(provider: str, key: str) -> None:
    if provider not in KEY_PROVIDERS:
        raise KeyError(provider)
    key = key.strip()
    if key:
        store.put(_ref(provider), key)
    else:
        store.delete(_ref(provider))


def redact(text: str) -> str:
    return store.redact(text)
