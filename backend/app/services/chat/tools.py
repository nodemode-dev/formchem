import importlib

CHAT_ONLY = {"chat_inbox", "chat_reply"}
MAX_RESULT = 12000
SUMMARIES = {"get_context": "Looked at the window", "list_commands": "Looked up commands", "run_command": "Ran a command"}


def _mcp():
    try:
        return importlib.import_module("app.routers.mcp")
    except ImportError:
        return None


def model_tools() -> list[dict]:
    mcp = _mcp()
    listed = getattr(mcp, "TOOLS", None) if mcp else None
    if not isinstance(listed, list):
        return []
    return [{"name": t["name"], "description": t.get("description", ""), "schema": t.get("inputSchema") or {"type": "object"}}
            for t in listed if isinstance(t, dict) and t.get("name") and t["name"] not in CHAT_ONLY]


def make_agent(key: str, name: str):
    mcp = _mcp()
    maker = getattr(mcp, "Agent", None) if mcp else None
    return maker(key, name) if callable(maker) else None


async def run(agent, name: str, args: dict) -> tuple[str, bool]:
    mcp = _mcp()
    call = getattr(mcp, "call_tool", None) if mcp else None
    names = {t["name"] for t in model_tools()}
    if call is None or agent is None or name not in names:
        return f"There is no tool named {name}.", False
    res = await call(agent, name, args if isinstance(args, dict) else {})
    parts = []
    for block in res.get("content") or []:
        if block.get("type") == "text":
            parts.append(str(block.get("text", "")))
        elif block.get("type") == "image":
            parts.append("[image not shown]")
    text = "\n".join(parts).strip() or "Done."
    if len(text) > MAX_RESULT:
        text = text[:MAX_RESULT] + "\n[truncated]"
    return text, not res.get("isError")


def guide() -> str:
    mcp = _mcp()
    text = getattr(mcp, "GUIDE", "") if mcp else ""
    return text if isinstance(text, str) else ""


def summary(name: str, args: dict) -> str:
    if name in SUMMARIES:
        said = SUMMARIES[name]
        target = args.get("id") if name == "run_command" else None
        return f"{said} {target}" if target else said
    return name.replace("_", " ").capitalize()
