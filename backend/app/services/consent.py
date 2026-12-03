import asyncio
import time
import uuid

from app.core import config
from app.routers import live
from app.services import bridge
from app.services.hub import Client

CONSENT_WAIT = 120.0
CONSENT_RETURN = 15.0
CONSENT_ANSWERS = ("deny", "once", "always")
CONSENT_ALWAYS = "all"
DECLINE_PAUSE = 120.0
RETRY_STEP = 0.25
_lock: list[asyncio.Lock] = []
_declined = [0.0]
_tasks: set = set()
_open: dict[str, asyncio.Future] = {}
STOPPED: dict[str, float] = {}


def asked(name: str, args: dict | None = None) -> str:
    args = args or {}
    if name == "run_command" and args.get("id"):
        return f"run the command {str(args.get('id'))[:80]}"
    if name == "extension_command" and args.get("command"):
        return f"run the extension command {str(args.get('command'))[:80]}"
    return f"use {name.replace('_', ' ')}" if name else "edit drawings"


def _withdraw(request: str, reason: str) -> None:
    async def tell() -> None:
        for client in bridge.windows():
            try:
                await client.send({"t": "consentGone", "request": request, "reason": reason})
            except Exception:
                continue

    task = asyncio.get_running_loop().create_task(tell())
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)


async def _call(request: str, question: dict, wait: float) -> dict | None:
    answered = _open.get(request)
    call = asyncio.ensure_future(bridge.window_call("consent", question, None, wait))
    pending = {call} if answered is None else {call, answered}
    done, _ = await asyncio.wait(pending, return_when=asyncio.FIRST_COMPLETED)
    if answered is not None and answered in done:
        call.cancel()
        return answered.result()
    return call.result()


async def refusal(agent_name: str, summary: str, inapp: bool = False) -> str | None:
    settings = config.read_settings()
    if settings.get("agentsBlocked"):
        return "The person has blocked agents in FormChem. They can change it in Agents."
    if inapp or settings.get("agentsAllowed") or any(c.agents for c in bridge.windows()):
        return None
    if not bridge.window_connected():
        return "No FormChem window is open to ask the person whether you may edit drawings. Ask them to open FormChem and allow agents to edit (the question in the window, or Agents), then retry."
    if time.monotonic() < _declined[0]:
        return "The person did not allow agents to edit in FormChem just now. Ask them to allow it (the question in the FormChem window, or Agents), then retry."
    if not _lock:
        _lock.append(asyncio.Lock())
    async with _lock[0]:
        if config.read_settings().get("agentsAllowed"):
            return None
        request = "q" + uuid.uuid4().hex[:10]
        question = {"agent": agent_name, "request": request, "tool": "", "what": summary or asked(""), "answers": list(CONSENT_ANSWERS),
                    "alwaysScope": CONSENT_ALWAYS, "expires": int((time.time() + CONSENT_WAIT) * 1000)}
        _open[request] = asyncio.get_running_loop().create_future()
        started, reason = time.monotonic(), "dropped"
        res = None
        try:
            res = await _call(request, question, CONSENT_WAIT)
            back = time.monotonic() + CONSENT_RETURN
            while res is not None and res.get("gone") and time.monotonic() < min(back, started + CONSENT_WAIT - 1):
                await asyncio.sleep(RETRY_STEP)
                if bridge.window_connected():
                    res = await _call(request, question, started + CONSENT_WAIT - time.monotonic())
                    back = time.monotonic() + CONSENT_RETURN
            if res is not None and not res.get("isError"):
                reason = "answered"
            elif res is not None and time.monotonic() - started >= CONSENT_WAIT - 0.5:
                reason = "expired"
        finally:
            _open.pop(request, None)
            _withdraw(request, reason)
        if res is None:
            return "No FormChem window answered the question whether you may edit drawings. Ask the person to open FormChem, then retry."
        if res.get("isError"):
            return "FormChem is still asking the person in its window whether you may edit drawings; nobody has answered yet. Tell them to choose Allow in the FormChem window, then retry."
        answer = res.get("structuredContent") or {}
        if answer.get("allowed"):
            if not answer.get("once"):
                config.write_settings({"agentsAllowed": True})
            return None
        _declined[0] = time.monotonic() + DECLINE_PAUSE
        return "The person did not allow agents to edit drawings in FormChem. Ask them to allow it in the FormChem window, then retry."


def stop(agent_name: str) -> None:
    STOPPED[agent_name] = time.time()
    if config.read_settings().get("agentsAllowed"):
        config.write_settings({"agentsAllowed": False})


def resume(agent_name: str) -> bool:
    return STOPPED.pop(agent_name, None) is not None


def stopped(agent_name: str) -> bool:
    return agent_name in STOPPED


async def ask(agent_name: str, summary: str) -> bool:
    return await refusal(agent_name, summary) is None


async def _answered(client: Client, msg: dict) -> None:
    if client.kind != "window":
        return
    choice = msg.get("choice")
    fut = _open.get(str(msg.get("request") or ""))
    if fut is None or fut.done() or choice not in CONSENT_ANSWERS:
        return
    answer = {"allowed": False} if choice == "deny" else {"allowed": True, "once": True} if choice == "once" else {"allowed": True}
    fut.set_result({"content": [{"type": "text", "text": f"The person chose {choice}."}], "structuredContent": answer})


live.HANDLERS["consentAnswer"] = _answered
