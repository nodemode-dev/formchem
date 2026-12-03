---
name: session-and-connection
description: "Connects an agent to FormChem's MCP server and reads the session: the HTTP and stdio entries, get_context, the window, the approval question (Deny, Allow once, Always allow), FormChem's own trusted tabs, and what each connection error means. Use at the start of every FormChem session, when no FormChem tools appear, when a call is refused, or when the person asks what FormChem can do."
---

# Session and connection

## Purpose

Get a working connection, learn what the person's FormChem can do right now, and know before the first change whether the person will be asked.

## How the agent reaches FormChem

- **HTTP**: `http://127.0.0.1:8220/mcp` (Streamable HTTP; protocol versions 2026-07-28 and 2025-11-25, older ones accepted). The `formchem` entry in `.mcp.json`.
- **stdio**: `python3 setup/mcp_stdio.py` relays to the HTTP server and starts the engine when it is not running. The `formchem-stdio` entry, and the Codex, Cursor and Antigravity configs.
- The engine answers only on this computer (loopback host, no cross-site origin).
- The port comes from `FORMCHEM_PORT`, else `engine.json` in the data folder (`~/formchem` or `FORMCHEM_DATA_DIR`), else 8220.

## Procedure

1. **Call `get_context`.** Read four parts: Window (open or none), Agents (allowed, not yet allowed, blocked, or FormChem's own tab), Documents and Commands (catalogue size). Documents says "none open" or gives one line per open drawing: `- [id] "[title]" (unsaved changes) · rev [n] · [k] fragments · [formula] · [path or not saved yet]`, oldest first; the same list is in `structuredContent.documents` (`id`, `title`, `path`, `dirty`, `rev`, `fragments`, `formula`). The formula reads "still being worked out" (`formula: null`) until the engine has finished the latest revision; call again a moment later. The engine keeps the documents, so the list is current even while the window's command catalogue lags; `run_command` always checks the live state in the window.
2. **No window?** Commands, extensions and the approval question need it. Ask the person to run `./formchem` or open the app. Read-only calls (`get_context`, `list_commands` from the saved catalogue, `extensions_list` without live states) still work.
3. **Find what to do.** `list_commands {text}` for menu commands; `extensions_list` for extensions. A command marked `off now` is not available: do not run it.
4. **Expect the question.** The first change (run_command, extension_command, handoff with a state) asks the person in the window: Deny, Allow once, Always allow. Wait for the answer; the call returns when they choose.
5. **Act once, report.** On a refusal, tell the person what you wanted to do and stop.

## Who is never asked

Agents started from FormChem's own Claude Code, Codex, Cursor or Antigravity tabs carry a per-tab token (`FORMCHEM_INAPP_TOKEN`, sent as a header) and are trusted for as long as the tab is open. `get_context` says "you run in FormChem's own tab" when that is you. Never copy or print that token.

## Errors

| Text | Do |
| --- | --- |
| Connection refused, or the stdio relay says the engine could not be started | Ask the person to run `./formchem install` once, then `./formchem` |
| "No FormChem window is open" | Ask the person to open the window, then retry once |
| "did not allow agents" | Stop and report; the person can allow agents in Preferences |
| "has blocked agents" | Stop; only the person can change it in Preferences |
| "consent service is missing" | This build cannot ask; report it, outside agents cannot make changes here |
| "Unsupported protocol version" | The client is too new or too old; the error lists the supported versions |

## Gate

- [ ] `get_context` was the first call.
- [ ] The plan uses only the fourteen tools in the pack root's `references/tools.md` and the commands and extensions they report; nothing assumes the 0.8.0 drawing tools.
- [ ] No change was attempted after a refusal.
