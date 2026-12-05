import threading
import time
from dataclasses import dataclass, field
from typing import Callable

from app.services.database import store
from app.services.database.store import DatabaseError

KEEP = 50
REPORT_CAP = 5000
_LOCK = threading.RLock()
_JOBS: dict[str, "Job"] = {}


@dataclass
class Job:
    id: str
    kind: str
    db: str
    dry_run: bool = False
    state: str = "running"
    total: int | None = None
    read: int = 0
    added: int = 0
    updated: int = 0
    failed: int = 0
    skipped: int = 0
    report: list[dict] = field(default_factory=list)
    notes: list[dict] = field(default_factory=list)
    error: str | None = None
    detail: dict = field(default_factory=dict)
    started: float = field(default_factory=time.time)
    finished: float | None = None
    cancel_requested: threading.Event = field(default_factory=threading.Event)
    done: threading.Event = field(default_factory=threading.Event)

    def fail(self, record: int, reason: str) -> None:
        self.failed += 1
        if len(self.report) < REPORT_CAP:
            self.report.append({"record": record, "reason": reason})

    def note(self, record: int, reason: str) -> None:
        if len(self.notes) < REPORT_CAP:
            self.notes.append({"record": record, "reason": reason})

    @property
    def cancelled(self) -> bool:
        return self.cancel_requested.is_set()

    def as_dict(self) -> dict:
        end = self.finished or time.time()
        return {"job": self.id, "kind": self.kind, "db": self.db, "state": self.state, "total": self.total, "read": self.read,
                "added": self.added, "updated": self.updated, "failed": self.failed, "skipped": self.skipped,
                "report": list(self.report), "report_truncated": self.failed > len(self.report), "notes": list(self.notes),
                "dry_run": self.dry_run, "error": self.error, "seconds": round(end - self.started, 3), **self.detail}


def _prune() -> None:
    finished = sorted((j for j in _JOBS.values() if j.state != "running"), key=lambda j: j.finished or 0)
    for old in finished[:max(0, len(finished) - KEEP)]:
        _JOBS.pop(old.id, None)


def start(kind: str, db: str, work: Callable[[Job], None], dry_run: bool = False, detail: dict | None = None) -> Job:
    job = Job(store.new_id("j", 10), kind, db, dry_run, detail=dict(detail or {}))

    def run() -> None:
        try:
            work(job)
            job.state = "cancelled" if job.cancelled else "done"
        except DatabaseError as exc:
            job.state, job.error = "failed", str(exc)
        except Exception as exc:
            job.state, job.error = "failed", f"{type(exc).__name__}: {exc}"
        finally:
            job.finished = time.time()
            job.done.set()

    with _LOCK:
        _prune()
        _JOBS[job.id] = job
    threading.Thread(target=run, name=f"formchem-{kind}-{job.id}", daemon=True).start()
    return job


def get(job_id: str) -> Job:
    with _LOCK:
        job = _JOBS.get(job_id)
    if job is None:
        raise DatabaseError(f"There is no job {job_id}.", 404)
    return job


def cancel(job_id: str) -> Job:
    job = get(job_id)
    if job.state == "running":
        job.cancel_requested.set()
    return job


def wait(job_id: str, timeout: float | None = None) -> Job:
    job = get(job_id)
    job.done.wait(timeout)
    return job
