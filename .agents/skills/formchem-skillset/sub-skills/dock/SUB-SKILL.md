---
name: dock
description: "FormChem's terminal and agent dock: the vendored family dock module 2.3.0 and its CONTRACT.md, the FormChem adapter, the engine's terminal service and routes, the Claude Code, Codex, OpenCode, Grok Build, Cursor, Antigravity and Ollama tabs with their per-tab in-app token, the vendored agent finder, the consent dialog and the chat pane. Use when a terminal or agent tab misbehaves, when adding engine support the dock contract asks for, when changing how an agent program is found or launched, or when the consent question or the in-app trust rule changes."
---

# Dock

## Purpose

Give the person a terminal and their agent programs beside the work, with the family's dock module unchanged and FormChem's specifics in one adapter and the engine.

## File map

| Path | Role |
| --- | --- |
| `frontend/src/dock/` | Vendored family dock module 2.2.1 (`MANIFEST.json` lists the SHA-256 of its 15 files). Never edited here |
| `frontend/src/dock/CONTRACT.md` | What the engine and adapter must provide (16 clauses plus the 2.1.0 to 2.2.1 sections) |
| `frontend/src/dock-adapter.ts` | FormChem's adapter: storage key `formchem.dock`, sizes, kinds `shell, claude, codex, cursor, antigravity`, the outside-agent consent queue |
| `backend/app/routers/terminal.py` | `/api/terminal` open, list, resize, restart, close, stream; `/api/agent/status`, `/api/agent/{kind}/open`; `require_local` |
| `backend/app/services/terminal.py` | PTY sessions, login shell, base environment |
| `backend/app/services/claude_code.py` | The Claude Code tab: per-tab token in a 0600 MCP config, `INAPP_HEADER` (`x-formchem-inapp`), `is_inapp`, `inapp_name` |
| `backend/app/services/agent_programs.py` | Codex, OpenCode, Grok Build, Cursor, Antigravity and Ollama tabs: `TOKEN_VAR` (`FORMCHEM_INAPP_TOKEN`), tab entries (Antigravity's `.agents/mcp_config.json`, Grok Build's `.mcp.json` and OpenCode's `opencode.json` in the tab's own folder), Ollama tabs running `ollama run` with the Ollama provider's model, the Ollama server check, status cache |
| `backend/app/services/agent_extra.py` | registers OpenCode and Ollama with the vendored finder at run time and titles Grok as Grok Build, so `agent_lookup.py` stays the family's copy |
| `backend/app/services/agent_lookup.py` | Vendored shared finder for agent programs (version and hash checked by `setup/agents.py` `LOOKUP_HASHES`) |
| `backend/app/services/chat/` | The chat pane's engine side |

## Rules

- Never edit `frontend/src/dock/` or `agent_lookup.py`. A needed change goes to the family module upstream and comes back as a whole new version; `./formchem agents sync --check` fails on any drift.
- An agent tab gets the MCP address and its token through the environment or a 0600 file, never argv. A plain shell gets no token. The token is valid only while its tab is open, and the engine strips its own secrets from the child environment.
- The MCP server trusts a request carrying a live tab token (`mcp.py` `_inapp`): such agents are never asked for consent. Outside agents are asked through the consent service, which shows the dock's consent dialog (Deny, Allow once, Always allow).
- Dock routes never accept an agent credential; they need the window key.

## Gate

- [ ] `./formchem agents sync --check` reports the dock folder and the agent finder in step.
- [ ] A tab opened, typed into, resized, restarted and closed without errors; closing the tab makes its token invalid.
- [ ] An outside agent's first change shows the consent dialog; an agent in a FormChem tab is not asked.
