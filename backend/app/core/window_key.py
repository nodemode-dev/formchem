import base64
import hashlib
import hmac
import json
import logging
import os
import posixpath
import re
import secrets
import stat
import sys
import time
from collections.abc import Callable
from pathlib import Path
from urllib.parse import parse_qs, parse_qsl

from fastapi import HTTPException, Request

from app.core.local_guard import EXTENSION_FILES

HEADER = "x-formchem-window-key"
SIGNED_MAX = 1860
SIGNED_READS = (
    re.compile(r"/api/databases/[^/]+/records/[^/]+/thumb\.svg"),
    re.compile(r"/api/databases/[^/]+/attachments/[^/]+"),
    re.compile(r"/api/structures/[^/]+/picture\.(svg|png)"),
    re.compile(r"/api/demos/[^/]+/thumbnail\.svg"),
    re.compile(r"/api/chat/[^/]+/events"),
    re.compile(r"/api/documents/[^/]+/media/[^/]+"),
)
SIGNATURE_PARAMS = ("fcx", "fcs")
STDOUT_ENV = "FORMCHEM_WINDOW_KEY_STDOUT"
CLAIM_ENV = "FORMCHEM_WINDOW_CLAIM_CODE"
LINE = "formchem-window-key: "
CLAIM_LINE = "formchem window: open "
REFUSED = "Only the FormChem window can do this"
AGENT_REFUSED = ("FormChem's MCP server needs its agent key. Connect through FormChem's stdio bridge (./formchem mcp), "
                 "or run ./formchem agents install to set up Claude Code, Codex, Cursor and Antigravity.")
CLAIM_CLOSED = ("This engine hands its window key only to the window it opened. Open FormChem (the app, or the address "
                "./formchem printed in its terminal).")
TICKET_LIFE = 30.0
READS = ("GET", "HEAD")
OPEN = ("/api/window/key", "/api/health", "/api/version")
AGENT_PATHS = ("/mcp",)
AGENT_READS = ("/api/structures", "/api/commands", "/api/extensions/agent")
GUARDED = ("/api/",)
CALLER = "formchem_caller"
SESSION_FILE = "window-session.json"


def _digest(value: str) -> bytes:
    return hashlib.sha256(value.encode("utf-8")).digest()


KEY = secrets.token_urlsafe(32)
_GIVEN = os.environ.pop(CLAIM_ENV, "").strip()
_CLAIM: dict = {"given": bool(_GIVEN), "digest": _digest(_GIVEN) if _GIVEN else None, "announced": False,
                "seal": hmac.new(_GIVEN.encode("utf-8"), SESSION_FILE.encode("utf-8"), hashlib.sha256).digest() if _GIVEN else None}
del _GIVEN
SIGNING_KEY = secrets.token_bytes(32)
STATE = {"claimed": False, "secondClaim": False}
_DIGESTS: dict[str, bytes] = {"key": _digest(KEY)}
_SESSION: dict[str, Path | None] = {"path": None}
TICKETS: dict[str, float] = {}


def stdout_mode() -> bool:
    return os.environ.get(STDOUT_ENV) == "1"


def _same(given, digest: bytes) -> bool:
    return isinstance(given, str) and bool(given) and hmac.compare_digest(_digest(given), digest)


def valid(value) -> bool:
    return _same(value, _DIGESTS["key"])


def canonical_query(query: str) -> str:
    pairs = sorted([k, v] for k, v in parse_qsl(query, keep_blank_values=True) if k not in SIGNATURE_PARAMS)
    return json.dumps(pairs, ensure_ascii=False, separators=(",", ":"))


def sign(path: str, exp: int, query: str = "") -> str:
    message = f"{int(exp)}\n{path}\n{canonical_query(query)}".encode("utf-8")
    digest = hmac.new(SIGNING_KEY, message, hashlib.sha256).digest()
    return base64.urlsafe_b64encode(digest).decode("ascii").rstrip("=")


def signing_key() -> str:
    return base64.urlsafe_b64encode(SIGNING_KEY).decode("ascii").rstrip("=")


def _signed_read(scope) -> bool:
    path = str(scope.get("path", ""))
    if not any(rule.fullmatch(path) for rule in SIGNED_READS):
        return False
    raw = scope.get("query_string", b"").decode("latin-1")
    query = parse_qs(raw)
    try:
        exp = int((query.get(SIGNATURE_PARAMS[0]) or [""])[-1])
    except ValueError:
        return False
    given = (query.get(SIGNATURE_PARAMS[1]) or [""])[-1]
    now = time.time()
    if not (now <= exp <= now + SIGNED_MAX) or not given or not given.isascii():
        return False
    return hmac.compare_digest(sign(path, exp, raw).encode("ascii"), given.encode("ascii"))


class HideSignatures(logging.Filter):
    PATTERN = re.compile(r"([?&]fcs=)[^&\s]*")

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.args, tuple):
            record.args = tuple(self.PATTERN.sub(r"\1-", a) if isinstance(a, str) else a for a in record.args)
        return True


logging.getLogger("uvicorn.access").addFilter(HideSignatures())


def _save() -> None:
    target = _SESSION["path"]
    if target is None or not STATE["claimed"]:
        return
    if _CLAIM.get("seal") is None:
        return
    record = {"key": _DIGESTS["key"].hex(), "mac": _sealed(_DIGESTS["key"]).hex()}
    temp = target.with_name(f".{SESSION_FILE}.{secrets.token_hex(6)}")
    try:
        fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(record, handle)
        os.replace(temp, target)
    except OSError:
        temp.unlink(missing_ok=True)


def _sealed(key_digest: bytes) -> bytes:
    return hmac.new(_CLAIM["seal"], key_digest, hashlib.sha256).digest()


def _private_file(target: Path) -> bool:
    try:
        st = os.lstat(target)
    except OSError:
        return False
    if not stat.S_ISREG(st.st_mode):
        return False
    if os.name == "nt":
        return True
    return st.st_uid == os.getuid() and stat.S_IMODE(st.st_mode) == 0o600


def restore(data: Path) -> bool:
    if not _CLAIM["given"] or _CLAIM.get("seal") is None or stdout_mode():
        return False
    target = Path(data) / SESSION_FILE
    _SESSION["path"] = target
    if not _private_file(target):
        return False
    try:
        record = json.loads(target.read_text(encoding="utf-8"))
        key = bytes.fromhex(record["key"])
        if not hmac.compare_digest(bytes.fromhex(record["mac"]), _sealed(key)):
            target.unlink(missing_ok=True)
            return False
        _DIGESTS.update(key=key)
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return False
    STATE["claimed"] = True
    return True


def require(request: Request) -> None:
    if not valid(request.headers.get(HEADER)):
        raise HTTPException(403, REFUSED)


def require_view(request: Request) -> None:
    if request.scope.get(CALLER) != "window":
        raise HTTPException(403, REFUSED)


def normal(path: str) -> str:
    if not path:
        return "/"
    clean = posixpath.normpath("/" + path.lstrip("/"))
    return clean if clean != "//" else "/"


def is_open(path: str) -> bool:
    return path in OPEN


def is_agent_path(path: str) -> bool:
    return any(path == p or path.startswith(p + "/") for p in AGENT_PATHS)


def _tty() -> bool:
    try:
        return sys.stderr.isatty()
    except (AttributeError, ValueError):
        return False


def claim_open() -> bool:
    return not stdout_mode() and _CLAIM["digest"] is not None


def announce(base: str) -> bool:
    if stdout_mode() or _CLAIM["given"] or _CLAIM["announced"] or not _tty():
        return False
    code = secrets.token_urlsafe(18)
    _CLAIM.update(digest=_digest(code), announced=True)
    print(f"{CLAIM_LINE}{base}/#claim={code}", file=sys.stderr, flush=True)
    return True


def code_matches(code) -> bool:
    return claim_open() and _same(code, _CLAIM["digest"])


def claim(code=None) -> str | None:
    if not code_matches(code):
        return None
    if STATE["claimed"]:
        STATE["secondClaim"] = True
        return None
    STATE["claimed"] = True
    _save()
    return KEY


def ticket() -> str:
    now = time.monotonic()
    for old in [t for t, at in TICKETS.items() if now - at > TICKET_LIFE]:
        TICKETS.pop(old, None)
    value = secrets.token_urlsafe(24)
    TICKETS[value] = now
    return value


def spend(value) -> bool:
    if not isinstance(value, str) or not value:
        return False
    at = TICKETS.pop(value, None)
    return at is not None and time.monotonic() - at <= TICKET_LIFE


def _headers(scope) -> dict[str, str]:
    return {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in scope.get("headers", [])}


def bearer(headers: dict[str, str]) -> str | None:
    scheme, _, value = headers.get("authorization", "").partition(" ")
    return value.strip() if scheme.lower() == "bearer" and value.strip() else None


def _agent(headers: dict[str, str]) -> bool:
    from app.core import agent_token

    return agent_token.valid(bearer(headers))


class WindowKeyGuard:
    def __init__(self, app, tab_token: Callable[[dict[str, str]], bool] | None = None) -> None:
        self.app = app
        self.tab_token = tab_token

    def caller(self, scope, path: str) -> str | None:
        headers = _headers(scope)
        method = scope.get("method")
        if valid(headers.get(HEADER)):
            return "window"
        if is_agent_path(path):
            if _agent(headers):
                return "agent"
            if self.tab_token is not None and self.tab_token(headers):
                return "tab"
            return None
        if method in READS and _signed_read({**scope, "path": path}):
            return "window"
        if method in READS and any(path == p or path.startswith(p + "/") for p in AGENT_READS) and _agent(headers):
            return "agent"
        return None

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        raw = str(scope.get("path", ""))
        path = normal(raw)
        method = scope.get("method")
        if raw == path and (method == "OPTIONS" or is_open(path) or (method in READS and path.startswith(EXTENSION_FILES))):
            await self.app(scope, receive, send)
            return
        if raw == path and not is_agent_path(path) and not path.startswith(GUARDED) and path != "/api":
            await self.app(scope, receive, send)
            return
        who = self.caller(scope, path) if raw == path else None
        if who is not None:
            await self.app({**scope, CALLER: who}, receive, send)
            return
        detail = AGENT_REFUSED if is_agent_path(path) else REFUSED
        body = json.dumps({"detail": detail}).encode("utf-8")
        await send({"type": "http.response.start", "status": 403, "headers": [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())]})
        await send({"type": "http.response.body", "body": body})
