#!/usr/bin/env python3
import ast
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SKILLS = ["formchem-harness", "formchem-skillset"]
REGISTRY_NAME = "formchem"
MCP_MODULE = ROOT / "backend" / "app" / "routers" / "mcp.py"
EXT_HOST = ROOT / "backend" / "app" / "services" / "formext_host.py"
HOST_API = "1"
MANIFEST = ROOT / "agents" / "manifest.json"
TOOLS_MD = ROOT / ".claude" / "skills" / "formchem-harness" / "references" / "tools.md"
DOCK = {"present": True, "positions": ["right", "bottom"], "tabs": ["chat", "terminal", "claude", "codex", "opencode", "grok", "cursor", "antigravity", "ollama"]}
DOCK_MODULE = ROOT / "frontend" / "src" / "dock"
LOOKUP = ROOT / "backend" / "app" / "services" / "agent_lookup.py"
LOOKUP_HASHES = {"1.0.0": "252ea9bb9419d4990f174f91914f09800497bc69e98f849f5643bbf4217cc3f3", "1.0.1": "62667f9b68b7d101e1896ce617240424e33b7e498c560bc79d45f0ab26c77d51", "1.0.2": "c7867152291d30708e58b98491bedd57e08e425d93d8426984141555949b68dd", "1.1.0": "313fcd40541199c920314516026a0b225aeb4915e9a5dc26bf51d1ba05f1da8e", "1.2.0": "83cce4f6826747d70ade7f0340e69602187ca27b8e386e0f913ac06b5bfd911b"}
PORT = int(os.environ.get("FORMCHEM_PORT") or 8220)
TOKEN_FILE = "agent-token"
PY = "python" if os.name == "nt" else "python3"
USAGE = """usage: ./formchem agents install [--dry-run]   set up Claude Code, Codex, OpenCode, Cursor and Antigravity here and in the folder you ran it from
       ./formchem agents sync [--check]       regenerate the tools reference, mirror .claude/skills to .agents/skills and write agents/manifest.json
       ./formchem agents token                print the agent token that HTTP MCP requests send as Authorization: Bearer <token>"""


def home() -> Path:
    return Path(os.environ.get("HOME") or Path.home())


def caller() -> Path:
    raw = os.environ.get("FORMCHEM_CALLER_DIR")
    return Path(raw).resolve() if raw else ROOT


def rel(path: Path) -> str:
    try:
        return path.relative_to(ROOT).as_posix()
    except ValueError:
        return str(path)


def data_dir() -> Path:
    raw = os.environ.get("FORMCHEM_DATA_DIR")
    return Path(raw).expanduser() if raw else home() / "formchem"


def agent_token() -> str:
    try:
        return (data_dir() / TOKEN_FILE).read_text(encoding="utf-8").strip()
    except OSError:
        return ""


def entries(portable: bool) -> dict:
    script ="${CLAUDE_PROJECT_DIR:-.}/setup/mcp_stdio.py" if portable else str(ROOT / "setup" / "mcp_stdio.py")
    cursor = "${workspaceFolder}/setup/mcp_stdio.py" if portable else str(ROOT / "setup" / "mcp_stdio.py")
    if portable:
        codex = 'command = "sh"\nargs = ["-c", "exec python3 \\"$(git rev-parse --show-toplevel 2>/dev/null || pwd)/setup/mcp_stdio.py\\""]\n'
    else:
        codex = f"command = {json.dumps(PY)}\nargs = [{json.dumps(str(ROOT / 'setup' / 'mcp_stdio.py'))}]\n"
    return {
        "claude": {"formchem": {"type": "http", "url": f"http://127.0.0.1:{PORT}/mcp", "headersHelper": f"{PY} \"{script}\" --headers"}, "formchem-stdio": {"type": "stdio", "command": PY, "args": [script]}},
        "codex": "[mcp_servers.formchem]\n" + codex + "startup_timeout_sec = 30\ntool_timeout_sec = 300\n",
        "cursor": {"formchem": {"command": PY, "args": [cursor]}},
        "antigravity": {"formchem": {"command": PY, "args": [str(ROOT / "setup" / "mcp_stdio.py")]}},
    }


def antigravity(dry: bool, said: list) -> None:
    folder = home() / ".gemini"
    said.append("Antigravity:")
    if (folder / "antigravity-cli" / "mcp_config.json").exists() and not (folder / "config" / "mcp_config.json").exists():
        said.append(f"  {folder / 'antigravity-cli' / 'mcp_config.json'} is an older Antigravity file; it was seen and left alone")
    merge_json(folder / "config" / "mcp_config.json", entries(False)["antigravity"], dry, said)


def opencode(dry: bool, said: list) -> None:
    path = home() / ".config" / "opencode" / "opencode.json"
    said.append("OpenCode:")
    data: dict = {}
    if path.exists() and path.read_text(encoding="utf-8").strip():
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except ValueError:
            said.append(f"  {path} is not valid JSON; left as it is")
            return
    if not isinstance(data, dict) or not isinstance(data.get("mcp", {}), dict):
        said.append(f"  {path} has no mcp section FormChem can read; left as it is")
        return
    data.setdefault("$schema", "https://opencode.ai/config.json")
    data["mcp"] = {**data.get("mcp", {}), "formchem": {"type": "local", "command": [PY, str(ROOT / "setup" / "mcp_stdio.py")], "enabled": True}}
    _write(path, json.dumps(data, indent=2) + "\n", dry, said)


def _backup(path: Path, dry: bool) -> None:
    if path.exists() and not dry:
        shutil.copy2(path, path.with_name(path.name + time.strftime(".bak-%Y%m%d-%H%M%S")))


def _write(path: Path, text: str, dry: bool, said: list) -> None:
    old = path.read_text(encoding="utf-8") if path.exists() else None
    if old == text:
        said.append(f"  {path} already set")
        return
    said.append(f"  {'update' if old is not None else 'write'} {path}")
    if dry:
        return
    _backup(path, dry)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def merge_json(path: Path, servers: dict, dry: bool, said: list) -> None:
    data: dict = {}
    if path.exists() and path.read_text(encoding="utf-8").strip():
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except ValueError:
            said.append(f"  {path} is not valid JSON; left as it is. Add under mcpServers: {json.dumps(servers)}")
            return
    if not isinstance(data, dict):
        said.append(f"  {path} is not a JSON object; left as it is")
        return
    have = data.get("mcpServers") if isinstance(data.get("mcpServers"), dict) else {}
    data["mcpServers"] = {**have, **servers}
    _write(path, json.dumps(data, indent=2) + "\n", dry, said)


def merge_toml(path: Path, block: str, dry: bool, said: list) -> None:
    text = path.read_text(encoding="utf-8") if path.exists() else ""
    found = re.search(r"(?ms)^\[mcp_servers\.formchem\]\s*\n.*?(?=^\[|\Z)", text)
    if found:
        new = text[:found.start()] + block + ("\n" if text[found.end():].strip() else "") + text[found.end():]
    else:
        new = (text.rstrip("\n") + "\n\n" if text.strip() else "") + block
    _write(path, new, dry, said)


def configure(folder: Path, portable: bool, dry: bool, said: list) -> None:
    e = entries(portable)
    said.append(f"{folder}:")
    merge_json(folder / ".mcp.json", e["claude"], dry, said)
    merge_toml(folder / ".codex" / "config.toml", e["codex"], dry, said)
    merge_json(folder / ".cursor" / "mcp.json", e["cursor"], dry, said)


def _files(folder: Path) -> dict:
    return {str(p.relative_to(folder)): p.read_bytes() for p in sorted(folder.rglob("*")) if p.is_file()} if folder.is_dir() else {}


def copy_skill(src: Path, to: Path, dry: bool, said: list) -> bool:
    if to.resolve() == src.resolve():
        return False
    if _files(to) == _files(src):
        said.append(f"  {rel(to)} already current")
        return False
    said.append(f"  skill -> {rel(to)}")
    if not dry:
        shutil.rmtree(to, ignore_errors=True)
        to.parent.mkdir(parents=True, exist_ok=True)
        shutil.copytree(src, to)
    return True


def skills(targets: list[Path], dry: bool, said: list) -> int:
    said.append("Skills:")
    changed = 0
    for name in SKILLS:
        src = ROOT / ".claude" / "skills" / name
        if not (src / "SKILL.md").is_file():
            said.append(f"  {name} is not in {rel(src.parent)} yet; skipped")
            continue
        for t in targets:
            changed += copy_skill(src, t / name, dry, said)
    return changed


def _assigned(tree: ast.Module, name: str) -> ast.expr:
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == name for t in node.targets):
            return node.value
    raise SystemExit(f"agents: {name} is not assigned at the top of {rel(MCP_MODULE)}")


def _value(tree: ast.Module, node: ast.expr):
    if isinstance(node, ast.Constant):
        return node.value
    if isinstance(node, ast.Name):
        return _value(tree, _assigned(tree, node.id))
    if isinstance(node, ast.JoinedStr):
        return "".join(str(_value(tree, v.value if isinstance(v, ast.FormattedValue) else v)) for v in node.values)
    if isinstance(node, ast.Dict):
        return {_value(tree, k): _value(tree, v) for k, v in zip(node.keys, node.values)}
    if isinstance(node, (ast.List, ast.Tuple)):
        return [_value(tree, v) for v in node.elts]
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "list" and len(node.args) == 1:
        return list(_value(tree, node.args[0]))
    raise SystemExit(f"agents: cannot read {ast.unparse(node)} in the TOOLS list of {rel(MCP_MODULE)} without running it")


def _arg(tree: ast.Module, call: ast.Call, index: int, name: str, default):
    if len(call.args) > index:
        return _value(tree, call.args[index])
    for k in call.keywords:
        if k.arg == name:
            return _value(tree, k.value)
    return default


def _module_tools(modules: list[str]) -> list[dict]:
    if not modules:
        return []
    backend = MCP_MODULE.parents[2]
    venv = backend / "venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    python = str(venv) if venv.exists() else sys.executable
    code = ("import json, importlib, sys\n"
            "out = []\n"
            "for name in sys.argv[1:]:\n"
            "    out += importlib.import_module(name if '.' in name else 'app.services.' + name).TOOLS\n"
            "print(json.dumps(out))\n")
    done = subprocess.run([python, "-c", code, *modules], cwd=backend, capture_output=True, text=True)
    if done.returncode:
        raise SystemExit(f"agents: could not read the tools of {', '.join(modules)} with {python} (run ./formchem install first): {done.stderr.strip()[-400:]}")
    return json.loads(done.stdout)


def tools_data() -> dict:
    tree = ast.parse(MCP_MODULE.read_text(encoding="utf-8"))
    tools = []
    for call in _assigned(tree, "TOOLS").elts:
        tools.append({"name": _arg(tree, call, 0, "name", ""), "description": _arg(tree, call, 1, "description", ""), "props": _arg(tree, call, 2, "props", {}),
                      "required": _arg(tree, call, 3, "required", None) or [], "read": bool(_arg(tree, call, 99, "readOnlyHint", False))})
    module_writes = set()
    paths = {(a.asname or a.name): f"{node.module}.{a.name}" for node in tree.body if isinstance(node, ast.ImportFrom) and node.module and node.module.startswith("app.services") for a in node.names}
    for found in _module_tools([paths.get(e.id, e.id) for e in _assigned(tree, "AGENT_MODULES").elts]):
        schema = found.get("inputSchema") or {}
        read = bool((found.get("annotations") or {}).get("readOnlyHint"))
        tools.append({"name": found.get("name", ""), "description": found.get("description", ""), "props": schema.get("properties") or {},
                      "required": schema.get("required") or [], "read": read})
        if not read:
            module_writes.add(found.get("name", ""))
    names = [t["name"] for t in tools]
    always = {e.value for e in _assigned(tree, "MUTATING").elts}
    sometimes = set()
    for fn in tree.body:
        if isinstance(fn, ast.FunctionDef) and fn.name == "_mutating":
            for cmp in ast.walk(fn):
                if isinstance(cmp, ast.Compare) and isinstance(cmp.left, ast.Name) and cmp.left.id == "name" and isinstance(cmp.ops[0], ast.Eq):
                    sometimes.add(cmp.comparators[0].value)
    unknown = sorted((always | sometimes) - set(names))
    if unknown:
        raise SystemExit(f"agents: the approval gate names tools the server does not list: {', '.join(unknown)}")
    http = any(isinstance(d, ast.Call) and isinstance(d.func, ast.Attribute) and d.func.attr == "post" and d.args and isinstance(d.args[0], ast.Constant) and d.args[0].value == "/mcp"
               for fn in tree.body if isinstance(fn, (ast.FunctionDef, ast.AsyncFunctionDef)) for d in fn.decorator_list)
    return {"tools": tools, "always": always, "sometimes": (sometimes | module_writes) - always, "http": http}


def _kind(p: dict) -> str:
    if p.get("enum"):
        return " or ".join(str(v) for v in p["enum"])
    if p.get("type") == "array":
        return f"array of {(p.get('items') or {}).get('type', 'any')}"
    return str(p.get("type") or "any")


def tools_text() -> str:
    data = tools_data()
    tools = data["tools"]
    out = ["# FormChem MCP tools", "",
           f"Generated by `./formchem agents sync` from the TOOLS list in `backend/app/routers/mcp.py` and the agent modules in its AGENT_MODULES; edit the server, never this file. {len(tools)} tools. "
           "Names and arguments are case sensitive. A tool answers with text first, then `structuredContent` where it sends it; a tool that cannot act answers with `isError: true` and a sentence naming the next step.", "",
           "Read-only tools never ask the person. An approval-gated tool asks the person in the FormChem window the first time (Deny, Allow once, Always allow); "
           "agents started in FormChem's own Claude Code, Codex, OpenCode, Grok Build, Cursor or Antigravity tabs are never asked.", "",
           "## Contents", "", "- Tool kinds (the table below)"] + [f"- {t['name']}" for t in tools] + ["- Resource", "",
           "| Tool | Kind |", "| --- | --- |"]
    for t in tools:
        kind = "read-only" if t["read"] else "approval-gated" if t["name"] in data["always"] else "approval-gated when it changes something" if t["name"] in data["sometimes"] else "no approval"
        out.append(f"| `{t['name']}` | {kind} |")
    for t in tools:
        out += ["", f"## {t['name']}", "", t["description"], ""]
        if not t["props"]:
            out.append("Arguments: none.")
            continue
        out += ["| Argument | Type | Required | Notes |", "| --- | --- | --- | --- |"]
        for name, p in t["props"].items():
            out.append(f"| `{name}` | {_kind(p)} | {'yes' if name in t['required'] else 'no'} | {p.get('description', '')} |")
    out += ["", "## Resource", "", "`formchem://guide` (text/markdown): what exists in this version, the tools, asking the person and errors.", ""]
    return "\n".join(out)


def tools_reference(check: bool, said: list) -> int:
    text = tools_text()
    if TOOLS_MD.exists() and TOOLS_MD.read_text(encoding="utf-8") == text:
        said.append(f"  {rel(TOOLS_MD)} already current")
        return 0
    if not TOOLS_MD.parent.parent.is_dir():
        said.append(f"  {rel(TOOLS_MD.parent.parent)} is not there yet; skipped")
        return 0
    said.append(f"  {rel(TOOLS_MD)} {'is not what sync would write' if check else 'written'}")
    if not check:
        TOOLS_MD.parent.mkdir(parents=True, exist_ok=True)
        TOOLS_MD.write_text(text, encoding="utf-8")
    return 1


def _names(folder: Path) -> list:
    return sorted(p.name for p in folder.iterdir() if p.is_dir()) if folder.is_dir() else []


def host_api() -> str:
    if not EXT_HOST.is_file():
        return HOST_API
    return str(_value(ast.parse(EXT_HOST.read_text(encoding="utf-8")), ast.Name(id="API")))


def launch() -> dict:
    bins = json.loads((ROOT / "src-tauri" / "tauri.conf.json").read_text(encoding="utf-8"))["bundle"]["externalBin"]
    engine = next((Path(b).name for b in bins if (ROOT / "backend" / f"{Path(b).name.replace('-', '_')}.py").is_file()), None)
    if engine is None:
        raise SystemExit("agents: no program in externalBin has its entry file in backend")
    entry = ast.parse((ROOT / "backend" / f"{engine.replace('-', '_')}.py").read_text(encoding="utf-8"))
    if not any(isinstance(n, ast.Call) and ast.unparse(n.func) == "engine_start.prepare" for n in ast.walk(entry)):
        raise SystemExit(f"agents: {engine} does not take the MCP words")
    start = ast.parse((ROOT / "backend" / "engine_start.py").read_text(encoding="utf-8"))
    words = next(n.value for n in start.body if isinstance(n, ast.Assign) and ast.unparse(n.targets[0]) == "MCP_WORDS")
    return {"binary": engine, "args": ast.literal_eval(words)[0]}


def manifest_data() -> dict:
    data = tools_data()
    tools = [t["name"] for t in data["tools"]]
    gated = data["always"] | data["sometimes"]
    transports = (["stdio"] if (ROOT / "setup" / "mcp_stdio.py").is_file() else []) + (["http"] if data["http"] else [])
    folder = ROOT / ".claude" / "skills"
    return {
        "format": "form-agent-manifest",
        "version": 1,
        "app": REGISTRY_NAME,
        "mcp": {"tools": tools, "read_only": [t["name"] for t in data["tools"] if t["read"]], "approval_gated": [t for t in tools if t in gated], "transports": transports, "launch": launch()},
        "skills": [{"name": n, "sub_skills": _names(folder / n / "sub-skills")} for n in _names(folder) if (folder / n / "SKILL.md").is_file()],
        "dock": DOCK,
        "extensions": {"host_api": host_api()},
    }


def manifest(check: bool, said: list) -> int:
    text = json.dumps(manifest_data(), indent=2) + "\n"
    if MANIFEST.exists() and MANIFEST.read_text(encoding="utf-8") == text:
        said.append(f"  {rel(MANIFEST)} already current")
        return 0
    said.append(f"  {rel(MANIFEST)} {'is not what sync would write' if check else 'written'}")
    if not check:
        MANIFEST.parent.mkdir(parents=True, exist_ok=True)
        MANIFEST.write_text(text, encoding="utf-8")
    return 1


def install(dry: bool) -> int:
    said: list = []
    said.append(f"Agent key: FormChem writes a new one to {data_dir() / TOKEN_FILE} each time it starts; the entries below read it from there and never copy it into a config")
    configure(ROOT, True, dry, said)
    if caller() != ROOT:
        configure(caller(), False, dry, said)
    antigravity(dry, said)
    opencode(dry, said)
    targets = [home() / ".claude" / "skills", home() / ".agents" / "skills", ROOT / ".agents" / "skills"]
    if caller() != ROOT:
        targets += [caller() / ".claude" / "skills", caller() / ".agents" / "skills"]
    skills(targets, dry, said)
    print(("Would do (dry run):\n" if dry else "") + "\n".join(said))
    if not dry:
        print(f"""
Next:
  1. Start FormChem: ./formchem (the window at http://localhost:5220; the engine at http://127.0.0.1:{PORT}).
  2. Open Claude Code, Codex, OpenCode, Cursor or Antigravity in {caller()} and approve the formchem MCP server
     (Claude Code: /mcp; the formchem-stdio entry starts the engine itself when it is not running).
  3. Ask: "What can FormChem do right now?". A command or handoff asks you once, in the FormChem window, to allow agents.""")
    return 0


def show_token() -> int:
    found = agent_token()
    if not found:
        print("FormChem is not running, so there is no agent key yet. Start it (./formchem), then retry.", file=sys.stderr)
        return 1
    print(found)
    return 0


def dock_module(said: list, folder: Path = DOCK_MODULE) -> int:
    if not (folder / "MANIFEST.json").is_file():
        said.append(f"  {rel(folder)} is not vendored in this tree yet; nothing to check")
        return 0
    listed = json.loads((folder / "MANIFEST.json").read_text(encoding="utf-8"))["files"]
    have = {p.name for p in folder.iterdir() if p.name != "MANIFEST.json"}
    bad = [f"{name} is not the family's file" for name in sorted(have & set(listed)) if hashlib.sha256((folder / name).read_bytes()).hexdigest() != listed[name]]
    bad += [f"{name} is missing" for name in sorted(set(listed) - have)]
    bad += [f"{name} is not in MANIFEST.json" for name in sorted(have - set(listed))]
    for name in sorted(n for n in have if n.endswith(".ts")):
        for spec in re.findall(r"""(?:\bfrom|\bimport)\s*\(?\s*['"]([^'"]+)['"]""", (folder / name).read_text(encoding="utf-8")):
            if not (re.fullmatch(r"\./[\w.-]+", spec) or spec.startswith("@xterm/")):
                bad.append(f"{name} imports {spec} from outside the folder")
    said.extend(f"  {rel(folder)}/{line}" for line in bad)
    if not bad:
        said.append(f"  {rel(folder)} matches its MANIFEST.json ({len(listed)} files) and imports nothing of FormChem's")
    return len(bad)


def lookup_problems(said: list) -> int:
    try:
        raw = LOOKUP.read_bytes()
    except OSError:
        said.append(f"  {rel(LOOKUP)} is not vendored in this tree yet; nothing to check")
        return 0
    found = re.search(rb'^VERSION = "([^"\r\n]+)"\r?$', raw, re.M)
    version = found.group(1).decode("ascii", "replace") if found else "unknown"
    if LOOKUP_HASHES.get(version) != hashlib.sha256(raw).hexdigest():
        said.append(f"  {rel(LOOKUP)}: does not match the hash recorded for version {version} (the shared finder changes only as a whole new version)")
        return 1
    said.append(f"  {rel(LOOKUP)} matches the hash recorded for version {version}")
    return 0


def sync(check: bool) -> int:
    said: list = ["Tools reference:"]
    r = tools_reference(check, said)
    n = skills([ROOT / ".agents" / "skills"], check, said)
    said.append("Manifest:")
    m = manifest(check, said)
    said.append("Dock module:")
    d = dock_module(said)
    said.append("Agent finder:")
    d += lookup_problems(said)
    print("\n".join(said))
    if check:
        print("agents: in step" if r == 0 and n == 0 and m == 0 and d == 0 else "agents: the tools reference, skills, agents/manifest.json, frontend/src/dock or the agent finder drifted (run ./formchem agents sync; the dock folder and the finder are vendored, never edited here)")
        return 1 if r or n or m or d else 0
    print(f"agents: tools reference {'written' if r else 'already current'}, {n} skill cop{'ies' if n != 1 else 'y'} updated, manifest {'written' if m else 'already current'}")
    return 1 if d else 0


def main(argv: list[str]) -> int:
    cmd = argv[0] if argv else "install"
    rest = argv[1:]
    if cmd == "install":
        return install("--dry-run" in rest)
    if cmd == "sync":
        return sync("--check" in rest or "--dry-run" in rest)
    if cmd == "token":
        return show_token()
    print(USAGE)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
