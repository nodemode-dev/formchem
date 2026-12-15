import asyncio
import json
import time
import urllib.parse

import httpx

from app.core import android, config
from app.services import agent_lookup, claude_code
from app.services.chat import convo as cv
from app.services import keys
from app.services import providers as pv
from app.services.chat import tools as ctools
from app.services.chat.providers import Anthropic, OpenAICompat, Ollama, Provider, ProviderError, Responses, ToolsUnsupported
from app.services.hub import HUB

MAX_STEPS = 20
HISTORY_MESSAGES = 60
HISTORY_RESULT = 3000
STORED_RESULT = 3000
PROVIDERS = ("connected", "claudecode", "providers")
OLD_MODES = ("anthropic", "openai", "ollama")
DEFAULTS = {"provider": "connected", "claudecode": {"model": ""}}
NO_TOOLS: set[str] = set()


def settings() -> dict:
    raw = config.read_settings().get("chat")
    raw = raw if isinstance(raw, dict) else {}
    mode = raw.get("provider")
    out = {"provider": "providers" if mode in OLD_MODES else mode if mode in PROVIDERS else DEFAULTS["provider"]}
    sub = raw.get("claudecode") if isinstance(raw.get("claudecode"), dict) else {}
    out["claudecode"] = {k: sub.get(k).strip() if isinstance(sub.get(k), str) else d for k, d in DEFAULTS["claudecode"].items()}
    return out


def public() -> dict:
    data = pv.load()
    return {**settings(), "providers": data, "keys": pv.key_views(data), "where": pv.where_kept(),
            "presets": [{"id": p.id, "name": p.name, "base_url": p.base_url, "local": p.local} for p in pv.PRESETS]}


def _url(value: str) -> str:
    parts = urllib.parse.urlparse(value)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise ProviderError("The address must start with http:// or https://.")
    return value


def _labelled(prov: Provider, p: dict) -> Provider:
    prov.id = p["id"]
    prov.label = p["name"]
    return prov


async def make(provider: str | None = None, cfg: dict | None = None) -> Provider | None:
    cfg = cfg or settings()
    if (provider or cfg["provider"]) != "providers":
        return None
    p = pv.find(pv.load())
    if p is None:
        raise ProviderError("Choose a provider in the Chat settings first.")
    try:
        base, key = pv.usable(p)
    except pv.ProviderError as err:
        raise ProviderError(str(err)) from None
    if p["id"] == "ollama":
        return _labelled(Ollama(_url(base[:-3] if base.endswith("/v1") else base), p["model"]), p)
    way = await pv.wire(p, p["model"])
    if way == "messages":
        return _labelled(Anthropic(_url(pv.messages_base(p)), p["model"], key), p)
    if way == "responses":
        return _labelled(Responses(_url(base), p["model"], key), p)
    return _labelled(OpenAICompat(_url(base), p["model"], key), p)


def active_label(cfg: dict | None = None) -> str:
    cfg = cfg or settings()
    name = cfg["provider"]
    if name == "connected":
        return "Connected agent"
    if name == "claudecode":
        return "Claude Code" + (f" · {cfg['claudecode']['model']}" if cfg["claudecode"]["model"] else "")
    p = pv.find(pv.load())
    return (p["name"] + (f" · {p['model']}" if p["model"] else "")) if p else "Provider"


def build_history(c: cv.Convo) -> list:
    msgs = c.messages[-HISTORY_MESSAGES:]
    while msgs and msgs[0].get("role") != "user":
        msgs = msgs[1:]
    out: list = []
    for m in msgs:
        role = m.get("role")
        if role == "user":
            out.append({"role": "user", "text": m.get("text", "")})
        elif role == "assistant":
            out.append({"role": "assistant", "text": m.get("text", ""), "calls": []})
        elif role == "tool":
            if not out or out[-1]["role"] != "assistant":
                out.append({"role": "assistant", "text": "", "calls": []})
            result = str(m.get("result") or ("Stopped by the person." if m.get("state") != "done" else "Done."))[:HISTORY_RESULT]
            out[-1]["calls"].append({"id": m.get("callId") or m["id"], "name": m.get("name", ""), "args": m.get("args") or {}, "result": result, "ok": bool(m.get("ok", True))})
    return out


def where(doc_id: str | None) -> str:
    return f"The person has drawing {doc_id} open in FormChem." if doc_id else "No drawing is open in FormChem."


def system_prompt(doc_id: str | None, has_tools: bool) -> str:
    lines = ["You are the FormChem assistant inside FormChem, the chemical structure drawing app. You help the person draw and edit structures and answer chemistry questions. "
             "Be brief. " + ("Act with the tools instead of describing what you would do, and say what you changed in one or two sentences. Ask before destructive changes."
                             if has_tools else "You have no tools in this session, so explain in words and say what the person can do in FormChem."),
             where(doc_id)]
    guide = ctools.guide()
    if guide and has_tools:
        lines.append(guide)
    return "\n\n".join(lines)


def _agent(c: cv.Convo, label: str):
    if c.agent is None:
        c.agent = ctools.make_agent(f"chat-{c.id}", "FormChem chat")
    if c.agent is not None:
        c.agent.name = f"FormChem chat ({label})"
        HUB.seen_agent(c.agent.name, getattr(c.agent, "key", None))
    return c.agent


async def send(c: cv.Convo, text: str, doc_id: str | None) -> dict:
    cfg = settings()
    if cfg["provider"] == "connected":
        msg = c.add("user", text, provider="connected", state="queued")
        cv.wake()
        return msg
    if c.busy:
        raise ProviderError("The assistant is still working. Stop it first, or wait for it to finish.")
    if cfg["provider"] == "claudecode" and config.is_android():
        raise ProviderError(android.CLAUDE_CODE)
    msg = c.add("user", text, provider=cfg["provider"], state="sent")
    c.busy = True
    c.emit(c.status())
    c.task = asyncio.create_task(_run_claude(c, cfg, doc_id, text) if cfg["provider"] == "claudecode" else _run(c, cfg, doc_id))
    return msg


def _short_tool(name: str) -> str:
    return name.split("__")[-1] if name.startswith("mcp__") else name


def adopt(c: cv.Convo, sid: str) -> int:
    if c.busy:
        raise ProviderError("The assistant is still working. Stop it first, or wait for it to finish.")
    listed = claude_code.sessions()
    pick = next((s for s in listed if s["id"] == sid), None) if sid else (listed[0] if listed else None)
    if pick is None:
        raise LookupError("No Claude Code conversation was found in FormChem's agent folder. Open one with Claude Code in the terminal dock first.")
    now = time.time()
    msgs: list[dict] = []
    for i, m in enumerate(claude_code.transcript(pick["id"])):
        base = {"id": cv.new_id(), "at": now + i / 1000, "provider": "claudecode"}
        if m["role"] == "tool":
            name = _short_tool(m["name"])
            msgs.append({**base, "role": "tool", "text": ctools.summary(name, m["args"]), "name": name, "args": m["args"] if len(json.dumps(m["args"])) < 4000 else {}, "state": "done", "ok": True})
        elif m["role"] == "user":
            msgs.append({**base, "role": "user", "text": claude_code.plain_prompt(m["text"])[:cv.MAX_TEXT], "state": "sent"})
        else:
            msgs.append({**base, "role": "assistant", "text": m["text"][:cv.MAX_TEXT], "state": "done"})
    msgs.append({"id": cv.new_id(), "at": now + 1, "role": "note", "text": "Continued from Claude Code. Your next message carries on this conversation.", "level": "info"})
    c.messages = msgs[-cv.MAX_MESSAGES:]
    c.claude_session = pick["id"]
    c.save()
    c.emit(c.snapshot())
    return len(msgs) - 1


async def _run_claude(c: cv.Convo, cfg: dict, doc_id: str | None, text: str) -> None:
    streaming: dict | None = None
    calls: dict[str, dict] = {}
    result: dict | None = None
    exit_info: dict | None = None
    try:
        async for ev in claude_code.stream_chat(f"{text}\n\n({where(doc_id)})", c.claude_session, cfg["claudecode"]["model"]):
            kind = ev.get("type")
            if ev.get("parent_tool_use_id"):
                continue
            if kind == "system" and ev.get("subtype") == "init":
                c.claude_session = ev.get("session_id") or c.claude_session
            elif kind == "stream_event":
                e = ev.get("event") or {}
                d = e.get("delta") or {}
                if e.get("type") == "content_block_delta" and d.get("type") == "text_delta" and d.get("text"):
                    if streaming is None:
                        streaming = c.add("assistant", "", state="streaming", provider="claudecode")
                    c.delta(streaming, d["text"])
            elif kind == "assistant":
                for b in (ev.get("message") or {}).get("content") or []:
                    if isinstance(b, dict) and b.get("type") == "tool_use" and b.get("name") != "ToolSearch":
                        if streaming is not None:
                            c.patch(streaming, state="done")
                            streaming = None
                        name, args = _short_tool(str(b.get("name") or "")), b.get("input") if isinstance(b.get("input"), dict) else {}
                        calls[str(b.get("id"))] = c.add("tool", ctools.summary(name, args), name=name, args=args if len(json.dumps(args)) < 4000 else {}, callId=b.get("id"), state="running", ok=True)
            elif kind == "user":
                for b in (ev.get("message") or {}).get("content") or []:
                    if isinstance(b, dict) and b.get("type") == "tool_result" and str(b.get("tool_use_id")) in calls:
                        msg = calls.pop(str(b.get("tool_use_id")))
                        body = b.get("content")
                        out = body if isinstance(body, str) else " ".join(x.get("text", "") for x in body or [] if isinstance(x, dict) and x.get("type") == "text")
                        failed = bool(b.get("is_error"))
                        c.patch(msg, state="done", ok=not failed, result=out[:STORED_RESULT], text=msg["text"] + (" (failed)" if failed else ""))
            elif kind == "result":
                result = ev
                c.claude_session = ev.get("session_id") or c.claude_session
            elif kind == "formchem_exit":
                exit_info = ev
        if streaming is not None:
            c.patch(streaming, state="done")
            streaming = None
        if result is not None and result.get("is_error"):
            c.add("note", str(result.get("result") or result.get("subtype") or "Claude Code reported an error."), level="error")
        elif result is None:
            tail = (exit_info or {}).get("tail") or []
            c.add("note", "Claude Code stopped before answering" + (f": {tail[-1]}" if tail else ". Run claude once in a terminal to sign in."), level="error")
    except (LookupError, ValueError, agent_lookup.CommandLineRefused) as exc:
        c.add("note", str(exc), level="error")
    except asyncio.CancelledError:
        if streaming is not None:
            c.patch(streaming, state="done")
        for msg in calls.values():
            c.patch(msg, state="stopped", ok=False, result="Stopped by the person.")
        c.add("note", "Stopped.", level="info")
    except OSError as exc:
        c.add("note", f"Claude Code could not run: {exc}", level="error")
    finally:
        c.busy = False
        c.task = None
        c.emit(c.status())


async def stop(c: cv.Convo) -> None:
    task = c.task
    if task and not task.done():
        task.cancel()
        try:
            await task
        except (asyncio.CancelledError, Exception):
            pass


async def _run(c: cv.Convo, cfg: dict, doc_id: str | None) -> None:
    streaming: dict | None = None
    running: dict | None = None
    try:
        prov = await make(cfg=cfg)
        if prov is None:
            return
        if prov.remote and not getattr(prov, "key", "") and not pv.is_local(pv.find(pv.load()) or {}):
            c.add("note", "Add your API key in the panel settings first.", level="error")
            return
        if not prov.model:
            c.add("note", "Pick a model in the panel settings first.", level="error")
            return
        agent = _agent(c, prov.label)
        if agent is not None and hasattr(agent, "turn"):
            agent.turn = None
        tools = ctools.model_tools() if agent is not None else []
        system = system_prompt(doc_id, bool(tools))
        for _ in range(MAX_STEPS):
            use = tools if tools and f"{prov.id}:{prov.model}" not in NO_TOOLS else None
            streaming = None

            async def on_text(piece: str) -> None:
                nonlocal streaming
                if streaming is None:
                    streaming = c.add("assistant", "", state="streaming", provider=prov.id)
                c.delta(streaming, piece)

            try:
                turn = await prov.complete(system, build_history(c), use, on_text)
            except ToolsUnsupported:
                NO_TOOLS.add(f"{prov.id}:{prov.model}")
                c.add("note", f"{prov.model} does not support tools, so it can chat but cannot edit the drawing. Pick a model with tool support to let it edit.", level="info")
                continue
            if streaming is not None:
                c.patch(streaming, state="done")
                streaming = None
            if not turn.calls:
                if not turn.text:
                    c.add("note", "The model returned nothing.", level="info")
                return
            for call in turn.calls:
                args = call["args"]
                label = ctools.summary(call["name"], args)
                running = c.add("tool", label, name=call["name"], args=args if len(json.dumps(args)) < 4000 else {}, callId=call["id"], state="running", ok=True)
                result, ok = await ctools.run(agent, call["name"], args)
                c.patch(running, state="done", ok=ok, result=result[:STORED_RESULT], text=label if ok else label + " (failed)")
                running = None
        c.add("note", "Stopped after many steps. Say continue to go on.", level="info")
    except asyncio.CancelledError:
        if streaming is not None:
            c.patch(streaming, state="done")
        if running is not None:
            c.patch(running, state="stopped", ok=False, result="Stopped by the person.")
        c.add("note", "Stopped.", level="info")
    except httpx.ConnectError:
        c.add("note", "Could not reach the model server. Check the address in the panel settings and that it is running.", level="error")
    except httpx.TimeoutException:
        c.add("note", "The model server took too long to answer.", level="error")
    except (ProviderError, OSError, ValueError) as exc:
        c.add("note", keys.redact(str(exc) or type(exc).__name__), level="error")
    except Exception as exc:
        c.add("note", keys.redact(f"{type(exc).__name__}: {str(exc)[:200]}"), level="error")
    finally:
        c.busy = False
        c.task = None
        c.emit(c.status())


def inbox_payload(items: list[tuple[cv.Convo, dict]]) -> list[dict]:
    return [{"id": m["id"], "doc": None if c.id == cv.GENERAL else c.id, "text": m["text"], "at": m["at"]} for c, m in items]


def mark_seen(items: list[tuple[cv.Convo, dict]]) -> None:
    for c, m in items:
        c.patch(m, state="seen")


def agent_reply(c: cv.Convo, name: str, text: str, final: bool, reply_to: str | None) -> dict:
    open_msg = next((m for m in reversed(c.messages) if m.get("role") == "assistant" and m.get("state") == "streaming" and m.get("by") == name), None)
    if open_msg is None:
        open_msg = c.add("assistant", "", state="streaming", provider="connected", by=name)
    c.delta(open_msg, text)
    if final:
        c.patch(open_msg, state="done")
        upto = (c.find(reply_to) or {}).get("at", 1e18) if reply_to else 1e18
        for m in c.messages:
            if m.get("role") == "user" and m.get("state") in ("queued", "seen") and m["at"] <= upto:
                c.patch(m, state="answered")
    return open_msg


async def stop_all() -> None:
    for c in list(cv.CONVOS.values()):
        await stop(c)
