import atexit
import os
import signal
import subprocess
import sys
import threading
import time
from collections import deque
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

from app.services.xtb import TAIL_LINES

POLL = 0.2
GRACE = 3.0
LOG = "output.log"
_live: set["Process"] = set()
_live_lock = threading.Lock()


@dataclass
class Outcome:
    state: str
    code: int | None
    seconds: float


def _windows() -> bool:
    return sys.platform.startswith("win")


class Process:
    def __init__(self, argv: list[str], cwd: Path, env: dict, limit: float, on_line: Callable[[str], None] | None = None, log: str = LOG):
        self.argv, self.cwd, self.env, self.limit = argv, cwd, env, limit
        self.on_line = on_line
        self.log = cwd / log
        self.lines: deque[str] = deque(maxlen=TAIL_LINES)
        self.proc: subprocess.Popen | None = None
        self._offset = 0
        self._partial = ""

    def run(self, cancel: threading.Event) -> Outcome:
        start = time.monotonic()
        with open(self.log, "wb") as out:
            try:
                self.proc = subprocess.Popen(self.argv, cwd=self.cwd, env=self.env, stdin=subprocess.DEVNULL, stdout=out, stderr=subprocess.STDOUT,
                                             **self._group())
            except OSError as exc:
                self.lines.append(f"could not start {self.argv[0]}: {exc.strerror or exc}")
                return Outcome("failed", None, 0.0)
        with _live_lock:
            _live.add(self)
        try:
            while True:
                code = self.proc.poll()
                self._read()
                if code is not None:
                    return Outcome("done" if code == 0 else "failed", code, time.monotonic() - start)
                if cancel.is_set():
                    self.stop()
                    return Outcome("cancelled", self.proc.returncode, time.monotonic() - start)
                if time.monotonic() - start > self.limit:
                    self.stop()
                    return Outcome("timeout", self.proc.returncode, time.monotonic() - start)
                cancel.wait(POLL)
        finally:
            self._read(final=True)
            with _live_lock:
                _live.discard(self)

    def _group(self) -> dict:
        if _windows():
            return {"creationflags": subprocess.CREATE_NEW_PROCESS_GROUP | getattr(subprocess, "CREATE_NO_WINDOW", 0)}
        return {"start_new_session": True}

    def stop(self) -> None:
        proc = self.proc
        if proc is None or proc.poll() is not None:
            return
        if _windows():
            subprocess.run(["taskkill", "/T", "/F", "/PID", str(proc.pid)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                           creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        else:
            self._signal(proc, signal.SIGTERM)
            try:
                proc.wait(GRACE)
                return
            except subprocess.TimeoutExpired:
                self._signal(proc, signal.SIGKILL)
        try:
            proc.wait(GRACE)
        except subprocess.TimeoutExpired:
            proc.kill()

    @staticmethod
    def _signal(proc: subprocess.Popen, sig: int) -> None:
        try:
            os.killpg(proc.pid, sig)
        except (ProcessLookupError, PermissionError):
            try:
                proc.send_signal(sig)
            except ProcessLookupError:
                pass

    def _read(self, final: bool = False) -> None:
        try:
            with open(self.log, "rb") as f:
                f.seek(self._offset)
                chunk = f.read()
                self._offset += len(chunk)
        except OSError:
            return
        if not chunk and not (final and self._partial):
            return
        text = self._partial + chunk.decode("utf-8", "replace").replace("\r\n", "\n").replace("\r", "\n")
        parts = text.split("\n")
        self._partial = "" if final else parts.pop()
        for line in parts:
            if not line.strip():
                continue
            self.lines.append(line.rstrip()[:400])
            if self.on_line:
                try:
                    self.on_line(line)
                except Exception:
                    pass

    def tail(self) -> list[str]:
        return list(self.lines)

    def output(self) -> str:
        try:
            return self.log.read_text(encoding="utf-8", errors="replace")
        except OSError:
            return ""


def stop_all() -> None:
    with _live_lock:
        running = list(_live)
    for p in running:
        p.stop()


atexit.register(stop_all)
