---
name: agents
description: "FormChem's agent surface: the MCP server in the engine (Streamable HTTP at /mcp, TOOLS and t_ handlers, the approval gate, in-app trust, the formchem://guide resource), the command catalogue mirror and runner that lets agents run window commands such as insert-smiles, the stdio relay, ./formchem agents install and sync, agents/manifest.json, the client configs and the two skill packs. Use when adding or changing an MCP tool, when an agent is refused or trusted wrongly, when the catalogue is empty, when the server's guide text is out of date, when sync --check fails, or when editing the harness or skillset packs."
---

# Agents

## Purpose

Give agents a small, honest tool surface that only describes what FormChem can do now, gates every change on the person's consent, and stays in step with its skills and manifest.

## File map

| Path | Role |
| --- | --- |
| `backend/app/routers/mcp.py` | `VERSIONS`, `LEGACY`, `SERVER`, `INSTRUCTIONS`, `GUIDE` (`formchem://guide`), `TOOLS` (`_tool(...)` entries), `MUTATING`, `_mutating`, `_gate`, `_inapp`, `t_[name]` handlers collected into `HANDLERS`, `HANDOFFS`, `POST/GET/DELETE /mcp` |
| `backend/app/routers/commands.py` | `/api/commands`: `POST /catalogue` (from the window), `POST /state` (quick enabled and checked updates, 0.7.0), `GET ""`, `GET /{id}`, `POST /run`, `POST /batch`, `POST /{id}`; `find`, `search`, `execute` (through `bridge.window_call("run_command")`) |
| `backend/app/services/consent.py` | `async def ask(agent_name, summary) -> bool`: asks the person in the window |
| `setup/mcp_stdio.py` | stdio relay to the HTTP server; starts the engine if needed; `DEFAULT_PORT = 8220`; forwards `FORMCHEM_INAPP_TOKEN` as the in-app header |
| `setup/agents.py` | `install [--dry-run]`, `sync [--check]`; `SKILLS`, `DOCK`, `DOCK_MODULE`, `LOOKUP_HASHES`; generates the harness `references/tools.md` from `TOOLS`; writes `agents/manifest.json` |
| `setup/catalogue.py` | `./formchem cli`: the catalogue and runner from a terminal, as the outside agent `formchem-cli` |
| `.mcp.json`, `.codex/config.toml`, `.cursor/mcp.json` | Repo configs (portable paths); `install` writes the same entries for the home and caller folders and Antigravity's `~/.gemini/config/mcp_config.json` |
| `.claude/skills/formchem-harness`, `formchem-skillset` | The packs; `.agents/skills` is a mirror written by sync. Both are made and repaired only through the god-tier-skill-creator pipeline, and its `scripts/validate_skill.py` reports zero FAIL before a commit |

## Adding a tool

1. Add one `_tool(name, description, props, required, read=..., destructive=...)` to `TOOLS`. Props are literal dicts or module-level names, so `agents.py` can read them without running the server.
2. Add `async def t_[name](a, args) -> dict` returning `_ok(text, data)` or raising `ToolError` with a sentence that names the next step.
3. If it changes anything the person sees, add it to `MUTATING`, or to `_mutating` as `if name == "[name]": return ...` when only some arguments change things. Never skip the gate for outside agents.
4. Describe only what works now. A tool for a later phase lands in that phase.
5. Run `./formchem agents sync`, then `sync --check`, and commit `mcp.py` with the regenerated `references/tools.md`, the `.agents/skills` mirror and `agents/manifest.json`.

## What agents can reach in 0.6.0

- Fourteen tools: the six of the shell; `perceive_reactions` and `map_reaction` (in `MUTATING`, so gated) and `export_reaction` and `reaction_stoichiometry` (read-only), which call the reaction services and commit through `_apply` (`STORE.apply` with origin `agent`), owned by `reactions`; and the read-only analysis tools `properties`, `check_structure`, `stereo` and `substructure` (outside `MUTATING`, never asking), which reuse the analysis router's source rules through `_analysis_source` with a lazy import so mcp.py does not load RDKit at import, owned by `stereo-and-queries`. The other drawing tools of the plan (documents, `draw_from_smiles`, `get_structure`, `render`, edit ops, `convert`) land in 0.8.0; do not add them early or describe them as present.
- Agents change drawings today through `run_command` (every enabled command in the window's registry: `insert-smiles`, `undo`, `redo`, `select-all`, the save and close commands, `insert-template {id}`, the canvas, arrange and Reaction commands, `set-reaction-roles {role, objects}` and the 0.6.0 chemistry commands such as `assign-wedges`, `set-stereo-group-and`, `add-hydrogens` and `expand-abbreviation`) and through Form extensions, whose `document.read` and `document.apply` reach the active drawing (`extensions`).
- `INSTRUCTIONS`, `WORKFLOW`, `GUIDE` and the `get_context` text name the reaction tools, the analysis tools and the chemistry commands; `DRAWING_FROM = "0.8.0"` names when the atom and bond tools arrive. `get_context` lists the open drawings from `STORE.sessions` through `_documents()` (id, title, path, dirty, rev, fragment count, and the fragments' formulas joined with " + " from the derived cache when it matches `rev`, else `None`), as Documents lines and as `structuredContent.documents`. Keep that list read-only; after changing any of this text run sync so `references/tools.md` follows.
- `insert-smiles` takes an optional `smiles` param (`commands-shell.ts`, `DocumentActions.insertSmiles(given)`): with it the window inserts without the prompt, throws the parser's reason on failure (the agent gets it as the tool error) and returns a sentence naming the fragment ids and the drawing.
- From 0.7.0 the window posts changed `enabled` and `checked` flags to `POST /api/commands/state` within 120 ms of any edit (`app/catalogue.ts`, `STATE_MS`), and `execute` no longer refuses a command because the mirror says it is off: with a window connected the window decides and answers "X is not available right now: [why]". Never reintroduce a refusal from the mirror; it lagged behind keyboard edits. The 0.7.0 commands agents reach through `run_command` are the exports and `print`, `import {path}`, the `copy-*` commands and `paste-special`, `standardise {steps}`, `scale-selection`, `scale-up`, `scale-down`, `scale-labels`, `dark-page`, `show-grid`, `snap-to-grid` and the `grid-*` commands; the GUIDE names the scale commands and says zoom is only the view.
- A future engine-side agent write goes through `await STORE.apply(doc_id, tx, "agent", agent=name)` and catches `ops.OpError`, so it is one undo step with origin `agent`, autosaved at once and broadcast to every window.

## Rules

- Agents in FormChem's own tabs send a live tab token in `x-formchem-inapp` and are never asked; everyone else goes through `consent.ask`. A refusal returns a sentence, never an exception.
- Window-only abilities are window tools over `/api/live` through `bridge.window_call`; the engine never fakes a window answer.
- The `handoff` live message is `{t: "handoff", agent, state, note, at}`; a window asks for the current list with `{t: "handoffs"}`.
- The manifest and `references/tools.md` of formchem-harness are generated by `setup/agents.py`, never edited by hand; the generator writes the tools reference's `## Contents` list, which the skill validator requires past 100 lines.

## Gate

- [ ] `backend/venv/bin/python -m compileall -q backend/app setup` is clean.
- [ ] `python3 setup/agents.py sync --check` prints "agents: in step".
- [ ] A scratch FastAPI app with the router answers `initialize` and `tools/list`, and the new tool returns its text.
