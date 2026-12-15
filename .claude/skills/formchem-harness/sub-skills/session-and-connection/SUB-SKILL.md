---
name: session-and-connection
description: "Connects an agent to FormChem's MCP server and reads the session: the HTTP entry with the agent token (401 without it), the stdio entry, get_context and list_open_documents, the window, the approval question (Deny, Allow once, Always allow), Stop from the title bar, FormChem's own trusted tabs, and what each connection error means. Use at the start of every FormChem session, when no FormChem tools appear, on a 401 or token error, when a call is refused or the agent was stopped, or when the person asks what FormChem can do."
---

# Session and connection

## Purpose

Get a working connection, learn what the person's FormChem can do right now, and know before the first change whether the person will be asked.

## How the agent reaches FormChem

- **HTTP**: `http://127.0.0.1:8220/mcp` (Streamable HTTP; protocol versions 2026-07-28 and 2025-11-25, older ones accepted). The `formchem` entry in `.mcp.json`, which carries the header `Authorization: Bearer [agent token]`.
- **stdio**: `python3 setup/mcp_stdio.py` (`./formchem mcp`) relays to the HTTP server, sends the token itself and starts the engine when it is not running. The `formchem-stdio` entry, and the Codex, Cursor and Antigravity configs.
- The engine answers only on this computer (loopback host, no cross-site origin).
- The port comes from `FORMCHEM_PORT`, else `engine.json` in the data folder (`~/formchem` or `FORMCHEM_DATA_DIR`), else 8220.

## The agent token

From 0.8.0 the HTTP endpoint refuses a request without the agent token: HTTP 401, `WWW-Authenticate: Bearer realm="FormChem"`, JSON-RPC error -32001 saying where the token is. The token is one line in `agent-token` in the data folder; `./formchem agents install` writes it into the configs and `./formchem agents token` prints it. A client set up for 0.7.0 over HTTP stops connecting until the person runs `./formchem agents install` again or adds the header. Never print, copy or put the token in a note or a chat reply: it works like a password for this computer's FormChem.

## Procedure

1. **Call `get_context`.** Read four parts: Window (open or none), Agents (allowed, not yet allowed, blocked, or FormChem's own tab), Documents and Commands (catalogue size). Documents says "none open" or gives one line per open drawing: `- [id] "[title]" (unsaved changes) · rev [n] · [k] fragments · [formula] · [path or not saved yet]`, oldest first; the same list is in `structuredContent.documents` (`id`, `title`, `path`, `dirty`, `rev`, `fragments`, `formula`). The formula reads "still being worked out" (`formula: null`) until the engine has finished the latest revision; call again a moment later. The engine keeps the documents, so the list is current even while the window's command catalogue lags; `structuredContent.drawingTools` is true from 0.8.0. `list_open_documents` gives the same list plus `active`, the drawing the window shows, which the tools use when `doc` is left out.
2. **No window?** The drawing, edit and checking tools work without one (`render` then draws with the engine). The approval question, window commands, extensions and the person's selection need it, so an outside agent's first change fails with "No FormChem window is open to ask the person" unless the person chose Always allow before. Ask the person to run `./formchem` or open the app.
3. **Pick the route.** Drawing and editing go through the tools (`drawing`, `edit-by-id`); menu commands through `list_commands {text}` and `run_command`; extensions through `extensions_list`. A command marked `off now` is not available: do not run it.
4. **Expect the question.** The first change of an outside agent (a draw, edit or document tool, `run_command`, `extension_command`, a handoff with a state, a conversion that writes outside the temporary folder) asks the person in the window: Deny, Allow once (this call only), Always allow. Wait for the answer; the call returns when they choose. Reading never asks.
5. **Act once, report.** On a refusal, tell the person what you wanted to do and stop.

## Stop

While your calls change the drawing the person is looking at, the title bar shows your client's name ("[agent] is editing") with a Stop button. Stop refuses every further call of yours, reads included, with "The person stopped [agent]'s access to FormChem from the window", and withdraws Always allow. A call that was already running finishes. Do not retry, reconnect under another name or work around it: say what you were about to do and that the person can let you back in with Allow again in Window > Agent Activity, after which your next change asks again.

## Who is never asked

Agents started from FormChem's own Claude Code, Codex, OpenCode, Grok Build, Cursor or Antigravity tabs carry a per-tab token (`FORMCHEM_INAPP_TOKEN`, sent as a header) and are trusted for as long as the tab is open. `get_context` says "you run in FormChem's own tab" when that is you. Never copy or print that token.

## Errors

| Text | Do |
| --- | --- |
| Connection refused, or the stdio relay says the engine could not be started | Ask the person to run `./formchem install` once, then `./formchem` |
| HTTP 401, "needs the agent token", "refused the request without the agent token" | Ask the person to run `./formchem agents install` in the FormChem folder and restart the client, or to add `Authorization: Bearer` and the output of `./formchem agents token` to the FormChem entry |
| "No FormChem window is open" | Ask the person to open the window, then retry once |
| "The person stopped [agent]'s access" | Stop working; see Stop above |
| "did not allow agents" | Stop and report; the person can allow agents in Preferences |
| "has blocked agents" | Stop; only the person can change it in Preferences |
| "consent service is missing" | This build cannot ask; report it, outside agents cannot make changes here |
| "Unsupported protocol version" | The client is too new or too old; the error lists the supported versions |

## Gate

- [ ] `get_context` was the first call.
- [ ] The plan uses only the 77 tools (all listed in the pack root's `references/tools.md`; the library and HELM tools explained in `library-and-biopolymers` and the xtb tools in `three-d`) and the commands and extensions they report.
- [ ] No change was attempted after a refusal or a stop, and the agent token never appeared in a reply or a note.
