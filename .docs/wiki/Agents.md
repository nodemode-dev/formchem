# Agents

From 0.2.0 FormChem's engine is an MCP server, over HTTP at `http://127.0.0.1:8220/mcp` and over stdio with `./formchem mcp` (`setup/mcp_stdio.py`, which starts the engine when needed). An agent works in the same window you see.

## Setup

| Client | How |
| --- | --- |
| All at once | `./formchem agents install` writes `.mcp.json`, `.codex/config.toml` and `.cursor/mcp.json`, adds FormChem to Antigravity's `~/.gemini/config/mcp_config.json` and installs the skills |
| Claude Code | `claude mcp add --transport http formchem http://127.0.0.1:8220/mcp` |
| Codex | `[mcp_servers.formchem]` with `url = "http://127.0.0.1:8220/mcp"` in `~/.codex/config.toml` |
| Cursor | `{"mcpServers": {"formchem": {"url": "http://127.0.0.1:8220/mcp"}}}` in `~/.cursor/mcp.json` |

`./formchem agents sync` mirrors `.claude/skills` into `.agents/skills` and writes `agents/manifest.json`; `sync --check` fails on drift.

## Tools

The family tools: `get_context`, `extensions_list`, `extension_command` and `handoff`. The chemistry tools arrive with the chemistry phases. One command catalogue feeds the menus, Find a Command, the keyboard map, `./formchem cli list|describe|run|batch` and the MCP tools, so anything a person can click an agent can run.

## Consent

Agents can always read. When an outside agent asks to change something, the window asks: Deny, Allow once, or Always allow for that agent name. The app's own command line counts as an outside agent. Only the FormChem window can change the choice, and the engine seals the saved value with a key in the system keychain, so a change made outside the window reads as asking again.

## Skills

`formchem-harness` (using FormChem) and `formchem-skillset` (developing FormChem), in `.claude/skills` and mirrored to `.agents/skills`.
