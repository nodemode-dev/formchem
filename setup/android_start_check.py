import importlib.util
import json
import os
import platform
import signal
import subprocess
import sys
import sysconfig
import tempfile
import threading
from pathlib import Path

START_WAIT = 120
CORE = ("/api/health", "/api/version", "/api/capabilities", "/api/settings", "/api/library", "/api/documents", "/api/databases",
        "/api/templates", "/api/chat/config", "/api/extensions", "/api/demos", "/api/agent/claude/status")
DESKTOP_ONLY = ("rdkit", "indigo", "ptyprocess", "keyring")


def _like_android() -> None:
    platform.uname()
    sysconfig.get_config_vars()
    sysconfig.get_platform()
    sys.platform = "android"

    def refused(*_args, **_kwargs):
        raise PermissionError(13, "Permission denied")

    os.link = refused


def engine(folder: str, home: str) -> None:
    _like_android()
    sys.path.insert(0, folder)
    import formchem_android

    address, key = formchem_android.start(home, b"k" * 32).split("\n")
    from app.core import window_key

    print(json.dumps({"address": address, "headers": {window_key.HEADER: key, "origin": address, "connection": "close"}}), flush=True)
    sys.stdin.read()


def _ask(http, faults: list[str], method: str, path: str, want: int | None = None, **more):
    answer = http.request(method, path, **more)
    if answer.status_code == 500 or answer.status_code > 501 or (want is not None and answer.status_code != want):
        faults.append(f"{method} {path} answered {answer.status_code}: {answer.text[:300]}")
    return answer


def _routes(http, faults: list[str]) -> int:
    for path in CORE:
        _ask(http, faults, "GET", path, 200)
    paths = [p for p, ops in http.get("/openapi.json").json()["paths"].items() if "get" in ops and "{" not in p and p not in CORE]
    for path in paths:
        _ask(http, faults, "GET", path)
    drawing = _ask(http, faults, "POST", "/api/demos/aspirin/open", 200)
    if drawing.status_code == 200:
        _ask(http, faults, "POST", f"/api/documents/{drawing.json()['id']}/save", 200, json={})
    return len(CORE) + len(paths)


def _database(http, faults: list[str], path: Path) -> None:
    if path.exists():
        opened = _ask(http, faults, "POST", "/api/databases/open", 200, json={"path": str(path)})
        if opened.status_code == 200 and opened.json().get("readonly"):
            faults.append(f"a database whose lock was left by a killed app opened read-only: {opened.json().get('readonly_reason')}")
    else:
        _ask(http, faults, "POST", "/api/databases", 200, json={"title": path.stem, "path": str(path)})


def run(folder: str, home: str, turn: int) -> list[str]:
    import httpx

    faults: list[str] = []
    with tempfile.TemporaryFile("w+", encoding="utf-8") as errors:
        child = subprocess.Popen([sys.executable, os.path.abspath(__file__), "--engine", folder, home], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=errors, text=True)
        late = threading.Timer(START_WAIT, child.kill)
        late.start()
        try:
            line = child.stdout.readline()
            late.cancel()
            if line:
                said = json.loads(line)
                with httpx.Client(base_url=said["address"], headers=said["headers"], timeout=60, trust_env=False) as http:
                    count = _routes(http, faults)
                    _database(http, faults, Path(home) / "FormChem" / "Databases" / "Start check.fcdb")
                print(f"start {turn}: serving at {said['address']}, {count} routes read")
        finally:
            late.cancel()
            child.send_signal(signal.SIGKILL)
            child.wait()
        errors.seek(0)
        text = errors.read()
    if not line:
        faults.append(f"start {turn}: the engine did not start\n{text[-3000:]}")
    elif "Traceback" in text:
        faults.append(f"start {turn}: the engine logged an error\n{text[text.index('Traceback'):][:3000]}")
    return faults


def _reuse_pids(home: str) -> int:
    locks = [*Path(home).rglob("*.lock")]
    for lock in locks:
        held = json.loads(lock.read_text(encoding="utf-8"))
        lock.write_text(json.dumps({**held, "pid": os.getpid()}), encoding="utf-8")
    return len(locks)


def main(folder: str) -> int:
    extra = [name for name in DESKTOP_ONLY if importlib.util.find_spec(name)]
    if extra:
        print(f"STOP: this Python has {', '.join(extra)}, which Android does not; use one with only backend/requirements_android.txt", file=sys.stderr)
        return 1
    dist = Path(__file__).resolve().parents[1] / "frontend" / "dist"
    if (dist / "index.html").is_file():
        os.environ.setdefault("FORMCHEM_DIST", str(dist))
    with tempfile.TemporaryDirectory(prefix="formchem-start-") as home:
        faults = run(folder, home, 1)
        if not faults:
            if not _reuse_pids(home):
                faults.append("the killed engine left no lock, so the second start checks nothing")
            faults += run(folder, home, 2)
    for fault in faults:
        print(f"FAIL {fault}", file=sys.stderr)
    print("the Android engine starts" if not faults else f"{len(faults)} fault(s)")
    return 1 if faults else 0


if __name__ == "__main__":
    if sys.argv[1] == "--engine":
        engine(sys.argv[2], sys.argv[3])
    else:
        sys.exit(main(sys.argv[1]))
