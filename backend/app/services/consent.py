import asyncio
import time
import uuid

from app.core import config
from app.routers import live
from app.services import bridge
from app.services.hub import Client

CONSENT_WAIT = 90.0
CONSENT_RETURN = 15.0
CONSENT_ANSWERS = ("deny", "once", "always")
CONSENT_ALWAYS = "all"
DECLINE_PAUSE = 120.0
RETRY_STEP = 0.25
MAX_WAITING = 4
_lock: list[asyncio.Lock] = []
_declined: dict[str, float] = {}
_waiting = [0]
_tasks: set = set()
_open: dict[str, asyncio.Future] = {}
STOPPED: dict[str, float] = {}
ALWAYS_TOOLS: set[str] = set()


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


def _decline_key(tool: str, asked_every_time: bool) -> str:
    return f"{tool} outside" if asked_every_time else tool


def _free(tool: str, asked_every_time: bool, inapp: bool, always_ok: bool = True) -> bool:
    if asked_every_time:
        return False
    if inapp:
        return True
    if not always_ok:
        return False
    return tool in ALWAYS_TOOLS


async def _ask(label: str, tool: str, what: str, offers: list[str]) -> dict | None:
    request = "q" + uuid.uuid4().hex[:10]
    question = {"agent": label, "request": request, "tool": tool, "what": what, "answers": offers,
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
    return res


async def refusal(label: str, tool: str, what: str, *, always_ok: bool, asked_every_time: bool = False, inapp: bool = False) -> str | None:
    if config.read_settings().get("agentsBlocked"):
        return "The person has blocked agents in FormChem. They can change it in Agents."
    if _free(tool, asked_every_time, inapp, always_ok):
        return None
    if not bridge.window_connected():
        if asked_every_time:
            return (f"{tool} would use a file outside the folders agents may use, or write over a file, and no FormChem window is open to ask the person. "
                    "Use FormChem's Agent folder, or ask the person to open FormChem, then retry.")
        return "No FormChem window is open to ask the person whether you may do this. Ask them to open FormChem (./formchem, or the app), then retry."
    key = _decline_key(tool, asked_every_time)
    if time.monotonic() < _declined.get(key, 0.0):
        return f"The person did not allow agents to use {tool} in FormChem just now. Do not retry unless they ask you to."
    if _waiting[0] >= MAX_WAITING:
        return "FormChem already has questions waiting for the person. Wait for them to answer, then retry."
    if not _lock:
        _lock.append(asyncio.Lock())
    _waiting[0] += 1
    try:
        async with _lock[0]:
            if _free(tool, asked_every_time, inapp, always_ok):
                return None
            offers = list(CONSENT_ANSWERS) if always_ok and not asked_every_time else ["deny", "once"]
            res = await _ask(label, tool, what, offers)
    finally:
        _waiting[0] -= 1
    if res is None:
        return "No FormChem window answered the question whether you may do this. Ask the person to open FormChem, then retry."
    if res.get("isError"):
        return "FormChem asked the person in its window, and nobody answered in time. Tell them to answer the question in the FormChem window, then retry."
    answer = res.get("structuredContent") or {}
    if answer.get("allowed"):
        if not answer.get("once") and always_ok and not asked_every_time:
            ALWAYS_TOOLS.add(tool)
        return None
    _declined[key] = time.monotonic() + DECLINE_PAUSE
    return f"The person did not allow agents to use {tool} in FormChem. Do not retry unless they ask you to."


def stop(agent_name: str) -> None:
    STOPPED[agent_name] = time.time()
    if config.read_settings().get("agentsAllowed"):
        config.write_settings({"agentsAllowed": False})
    ALWAYS_TOOLS.clear()


def resume(agent_name: str) -> bool:
    return STOPPED.pop(agent_name, None) is not None


def stopped(agent_name: str, inapp: bool = False) -> bool:
    return agent_name in STOPPED or (not inapp and bool(STOPPED))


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
