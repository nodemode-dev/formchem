import secrets
import string

_ALPHABET = string.ascii_lowercase + string.digits


def short(prefix: str, n: int = 6) -> str:
    return prefix + "".join(secrets.choice(_ALPHABET) for _ in range(n))
