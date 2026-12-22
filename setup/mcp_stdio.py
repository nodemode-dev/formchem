#!/usr/bin/env python3
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_PORT = 8220
INAPP_HEADER = "x-formchem-inapp"
TOKEN_VAR = "FORMCHEM_INAPP_TOKEN"
STATE = {"session": None, "version": None, "started": False}
REFUSED = (401, 403)


def say(text: str) -> None:
    print(f"[formchem mcp] {text}", file=sys.stderr, flush=True)


def data_dir() -> Path:
    raw = os.environ.get("FORMCHEM_DATA_DIR")
    return Path(raw).expanduser() if raw else Path.home() / "formchem"


def agent_token() -> str:
    try:
        return (data_dir() / "agent-token").read_text(encoding="utf-8").strip()
    except OSError:
        return ""


def agent_headers() -> dict:
    inside = os.environ.get(TOKEN_VAR)
    if inside:
        return {INAPP_HEADER: inside}
    token = agent_token()
    return {"Authorization": "Bearer " + token} if token else {}


def port() -> int:
    raw = os.environ.get("FORMCHEM_PORT")
    if raw:
        return int(raw)
    try:
        return int(json.loads((data_dir() / "engine.json").read_text(encoding="utf-8")).get("port") or DEFAULT_PORT)
    except (OSError, ValueError, TypeError):
        return DEFAULT_PORT


def base() -> str:
    return f"http://127.0.0.1:{port()}"


def alive(timeout: float = 2) -> bool:
    try:
        with urllib.request.urlopen(base() + "/api/health", timeout=timeout) as r:
            return r.status == 200
    except (urllib.error.URLError, OSError, ValueError):
        return False


def engine_command() -> tuple[list[str], str] | None:
    exe = ".exe" if os.name == "nt" else ""
    for frozen in (Path(__file__).resolve().parent / f"formchem-engine{exe}", ROOT / f"formchem-engine{exe}"):
        if frozen.is_file():
            return [str(frozen)], str(frozen.parent)
    backend = ROOT / "backend"
    for py in (backend / "venv" / "bin" / "python", backend / "venv" / "Scripts" / "python.exe"):
        if py.is_file():
            return [str(py), "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", str(port())], str(backend)
    return None


def start_engine() -> bool:
    if STATE["started"] or (os.environ.get("FORMCHEM_MCP_AUTOSTART") or "1") == "0":
        return False
    STATE["started"] = True
    cmd = engine_command()
    if cmd is None:
        say("no engine found: run ./formchem install in the FormChem folder")
        return False
    env = {k: v for k, v in os.environ.items() if k != TOKEN_VAR}
    env.setdefault("FORMCHEM_PORT", str(port()))
    env.setdefault("FORMCHEM_NO_SHELL", "1")
    dist = ROOT / "frontend" / "dist"
    if (dist / "index.html").is_file():
        env.setdefault("FORMCHEM_DIST", str(dist))
    log = open(Path(tempfile.gettempdir()) / "formchem-engine.log", "ab")
    say(f"starting the engine on port {port()}; log: {log.name}")
    kw = {"creationflags": 0x00000008 | 0x00000200} if os.name == "nt" else {"start_new_session": True}
    subprocess.Popen(cmd[0], cwd=cmd[1], env=env, stdin=subprocess.DEVNULL, stdout=log, stderr=log, **kw)
    deadline = time.time() + 20
    while time.time() < deadline:
        time.sleep(0.4)
        if alive(1):
            return True
    return False


def post(line: str, msg: dict, again: bool = True) -> tuple[str, dict]:
    version = ((msg.get("params") or {}).get("_meta") or {}).get("io.modelcontextprotocol/protocolVersion") or STATE["version"] or (msg.get("params") or {}).get("protocolVersion") or "2025-11-25"
    headers = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream", "MCP-Protocol-Version": version}
    if STATE["session"] and msg.get("method") != "initialize":
        headers["Mcp-Session-Id"] = STATE["session"]
    token = os.environ.get(TOKEN_VAR)
    sent = "" if token else agent_token()
    if token:
        headers[INAPP_HEADER] = token
    elif sent:
        headers["Authorization"] = "Bearer " + sent
    req = urllib.request.Request(base() + "/mcp", data=line.encode("utf-8"), method="POST", headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=900) as r:
            return r.read().decode("utf-8"), dict(r.headers)
    except urllib.error.HTTPError as exc:
        if exc.code in REFUSED and again and not token and agent_token() != sent:
            return post(line, msg, False)
        body = exc.read().decode("utf-8", "replace")
        if exc.code in REFUSED:
            try:
                said = json.loads(body)["error"]["message"]
            except (ValueError, KeyError, TypeError):
                said = "FormChem refused the request without the agent token."
            body = json.dumps({"jsonrpc": "2.0", "id": msg.get("id"), "error": {"code": -32001, "message": said}})
        return body, dict(exc.headers or {})


def forward(line: str) -> str | None:
    try:
        msg = json.loads(line)
    except ValueError:
        return json.dumps({"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "Parse error"}})
    if not isinstance(msg, dict):
        return json.dumps({"jsonrpc": "2.0", "id": None, "error": {"code": -32600, "message": "Batches are not supported"}})
    try:
        body, headers = post(line, msg)
    except (urllib.error.URLError, OSError) as exc:
        say(f"the engine is not answering at {base()}: {exc}")
        if not alive() and start_engine():
            return forward(line)
        if msg.get("id") is None:
            return None
        return json.dumps({"jsonrpc": "2.0", "id": msg.get("id"), "error": {"code": -32000, "message": "The FormChem engine is not running and could not be started: run ./formchem in the FormChem folder (or open the FormChem app), then retry."}})
    sid = next((v for k, v in headers.items() if k.lower() == "mcp-session-id"), None)
    if sid:
        STATE["session"] = sid
    if msg.get("method") == "initialize":
        try:
            STATE["version"] = json.loads(body)["result"]["protocolVersion"]
        except (ValueError, KeyError, TypeError):
            pass
    if msg.get("id") is None:
        return None
    return body.strip() or None


def headers() -> int:
    token = agent_token()
    print(json.dumps({"Authorization": "Bearer " + token} if token else {}))
    return 0


def main() -> None:
    if sys.argv[1:] == ["--headers"]:
        sys.exit(headers())
    if hasattr(sys.stdin, "reconfigure"):
        sys.stdin.reconfigure(encoding="utf-8")
        sys.stdout.reconfigure(encoding="utf-8")
    for line in sys.stdin:
        if not line.strip():
            continue
        out = forward(line.strip())
        if out:
            sys.stdout.write(out.replace("\n", " ") + "\n")
            sys.stdout.flush()


if __name__ == "__main__":
    main()
