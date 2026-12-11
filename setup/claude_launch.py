#!/usr/bin/env python3
"""./formchem claude: Claude Code in this terminal with FormChem's MCP tools attached (starts the engine through the stdio bridge when needed)."""

import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOOKUP = os.path.join(ROOT, "backend", "app", "services", "agent_lookup.py")


def config() -> str:
    server = {"type": "stdio", "command": sys.executable, "args": [os.path.join(ROOT, "setup", "mcp_stdio.py")]}
    return json.dumps({"mcpServers": {"formchem": server}})


def lookup():
    if not os.path.isfile(LOOKUP):
        return None
    spec = importlib.util.spec_from_file_location("formchem_agent_lookup", LOOKUP)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def plain(argv: list[str]) -> int:
    path = os.environ.get("FORMCHEM_CLAUDE_BIN") or shutil.which("claude")
    if not path:
        print("[formchem] Claude Code was not found. Install it from https://claude.com/claude-code, then retry.", file=sys.stderr)
        return 1
    return subprocess.call([path, "--mcp-config", config(), "--allowedTools", "mcp__formchem", *argv])


def main(argv: list[str]) -> int:
    if "--print-config" in argv:
        print(config())
        return 0
    finder = lookup()
    if finder is None:
        return plain(argv)
    found = finder.check(finder.find("claude", override_vars=("FORMCHEM_CLAUDE_BIN",)))
    if found.state != "runs":
        print("[formchem] " + finder.sentence(found, finder.install("claude")), file=sys.stderr)
        return 1
    env = finder.child_env(found.path)
    fd, settings = tempfile.mkstemp(prefix="formchem-mcp-", suffix=".json")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(config())
        command = [found.path, "--mcp-config", finder.short_name(settings), "--allowedTools", "mcp__formchem", *argv]
        try:
            command = finder.start_argv(command, env) if finder.windows() else command
        except finder.CommandLineRefused as exc:
            print(f"[formchem] {exc}", file=sys.stderr)
            return 1
        return subprocess.call(command, env=env)
    finally:
        try:
            os.unlink(settings)
        except OSError:
            pass


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
