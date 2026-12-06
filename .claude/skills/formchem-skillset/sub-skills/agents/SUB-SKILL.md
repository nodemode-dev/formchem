---
name: agents
description: "FormChem's agent surface: the MCP server in the engine (Streamable HTTP at /mcp with the agent token, TOOLS and t_ handlers, the consent gate, in-app trust, the formchem://guide resource), the 0.8.0 agent tools (agent_out write_result and render through the window, agent_draw placement, agent_edits pure builders, agent_convert on the CLI runners), the agent call log (agent_log, AFTER_CHANGE, /api/agents, Agent Activity, the chip, Stop), the window tools render, selection and show, the command catalogue mirror and runner, the stdio relay, ./formchem agents install, sync and token, agents/manifest.json and the two skill packs. Use when adding or changing an MCP tool or edit builder, when an agent call does not undo in one step, is attributed wrongly, is refused or trusted wrongly, when render falls back, when the token or 401 misbehaves, when sync --check fails, or when editing the harness or skillset packs."
---

# Agents

## Purpose

Give agents an honest tool surface that only describes what FormChem can do now, makes every change one undo step the person can see, check and stop, and stays in step with its skills and manifest.

## File map

| Path | Role |
| --- | --- |
| `backend/app/routers/mcp.py` | `VERSIONS`, `LEGACY`, `SERVER`, `INSTRUCTIONS`, `WORKFLOW`, `GUIDE` (`formchem://guide`), `DRAWING_FROM`, `TOOLS` (`_tool(...)` entries), `MUTATING`, `_mutating`, `_gate`, `_inapp`, `_authorised`, `_unauthorised`, `call_tool` (logs, refuses stopped agents) and `_dispatch`, `_doc_id`, `_show`, `_draw`, `_edit`, `_edit_doc`, `_apply`, the `t_[name]` handlers collected into `HANDLERS`, `HANDOFFS`, `POST/GET/DELETE /mcp` |
| `backend/app/services/agent_out.py` | `write_result` (the answer of every write), `render_image` (window first, engine fallback), `selection`, `structure_of`, `full_structures` (get_structure rows with the molfile), `engine_picture`, `free_spot`, `page_of`, `fragments_in`, `RenderError` |
| `backend/app/services/agent_draw.py` | `structure_ops` and `reaction_ops`: text to ops in free space (Insert Reaction's `scheme.insert_ops` for reaction SMILES), `DrawError` |
| `backend/app/services/agent_edits.py` | one pure builder per edit tool, `fn(doc, args) -> (ops, info)`, plus `listing` (get_atoms), `Target`, `locate_atom`, `locate_bond`, `remove_objects_ops`, `merge_ops`, `map_ops`, `fragment_diff_ops`, `EditError` |
| `backend/app/services/agent_convert.py` | `convert` and `batch_convert` on `services/batch.py` with the CLI's `Options`; never overwrite; `ConvertError` |
| `backend/app/services/agent_log.py` | the call log: `begin`, `end`, `summary`, `after_change` (on `store.AFTER_CHANGE`), `undoable`, `listing`, `clear`, the JSONL files |
| `backend/app/routers/agent_activity.py` | `/api/agents`: `GET /calls`, `POST /calls/clear`, `POST /calls/{id}/undo`, `POST /stop`, `POST /allow`, `GET /token` |
| `backend/app/core/agent_token.py` | `value`, `valid`, `path`: the token file `agent-token` in the data folder |
| `backend/app/services/consent.py` | `refusal`, `ask`, and from 0.8.0 `STOPPED`, `stop`, `resume`, `stopped` |
| `backend/app/routers/commands.py` | `/api/commands`: the catalogue mirror, `POST /state`, `execute` through `bridge.window_call("run_command")` |
| `frontend/src/app/agent-window.ts` | the window tools `render` (export renderer, own PNG rasteriser), `selection`, `show`, registered with `addWindowTool` (`app/window-tools.ts`) |
| `frontend/src/app/agent-calls.ts`, `app/agent-activity.ts`, `ui/agent-activity.ts`, `ui/agent-chip.ts`, `canvas/agent-marks.ts`, `styles/agent-activity.css` | the call log mirror, Agent Activity, the editing chip with Stop, the flash marks, the `agent-activity` command |
| `setup/mcp_stdio.py` | stdio relay; sends the token (or the in-app token), retries once on a fresh token, starts the engine if needed |
| `setup/agents.py` | `install [--dry-run]` (writes the token into the Claude Code HTTP entries), `sync [--check]`, `token`; generates the harness `references/tools.md` from `TOOLS`; writes `agents/manifest.json` |
| `setup/catalogue.py` | `./formchem cli`: the catalogue and runner from a terminal as the outside agent `formchem-cli`, with the token |
| `docs/AGENTS.md` | the public reference of every tool, the token and the call log |
| `.claude/skills/formchem-harness`, `formchem-skillset` | the packs; `.agents/skills` is a mirror written by sync. Made and repaired only through the god-tier-skill-creator pipeline; its `scripts/validate_skill.py` reports zero FAIL before a commit |

## The tool surface (0.12.0)

104 tools (27 from 0.14.0, listed after this paragraph): the six of the shell (`get_context`, `list_commands`, `run_command`, `extensions_list`, `extension_command`, `handoff`); the reaction tools of 0.5.0 and the analysis tools of 0.6.0 (owned by `reactions` and `stereo-and-queries`); and the 28 of 0.8.0: `list_open_documents`, `new_document`, `open_document`, `save_document`, `close_document`, `draw_from_smiles`, `draw_from_molfile`, `render`, `get_structure`, `validate`, `compute_properties`, `convert`, `batch_convert`, `get_atoms` and the 14 edit tools `add_atom`, `add_bond`, `set_charge`, `set_atom`, `set_stereo`, `replace_substructure`, `delete`, `move`, `scale`, `align`, `clean_layout`, `add_arrow`, `add_text`, `add_reaction`; and the 10 of 0.9.0, whose services `names-and-spectra` owns: `draw_from_name` (through `_draw`), `name_structure` (the route's `name_mol`), `predict_nmr`, `predict_spectrum` (`nmr.document.spectrum_ops`), `open_spectrum`, `spectrum_data`, `spectrum_peaks`, `spectrum_pick_peaks`, `spectrum_integrate` (`spectra.peak_ops`, `integral_ops`) and `spectrum_export`; and the 8 of 0.10.0, whose services `three-d` owns: `build_3d`, `conformers_3d`, `minimise_3d`, `scan_dihedral`, `measure_3d`, `open_3d_structure` (`three_d.open_bytes`) and `extract_ligand` call the `routers/three_d.py` functions through `_three_d` with an `AgentCall` in the body, so the route's `commit` applies with origin `agent` and the agent's name, and `export_3d` calls `export.write` directly. The writing ones are in `MUTATING` (`scan_dihedral` only with `store`, `export_3d` only with an `output` outside the temporary folder, through `_mutating`); a tool never builds its own copy of a route's ops. And the 11 of 0.11.0, whose services `databases` owns, in agent modules rather than in `mcp.py`: `services/agent_db.py` (`db_list`, `db_create`, `db_open`, `db_import`, `db_search`, `db_get_record`, `db_add_record`, `db_update_record`, `db_export`) and `services/agent_notebook.py` (`nb_add_entry`, `nb_search`). Each module offers `TOOLS` in the `_tool` shape, frozen `NAMES`, `mutating(name, args)` and `async call(name, args, agent_name)`, which runs the database services on a worker thread and writes as `agent:[name]`; `mcp.py` walks `AGENT_MODULES` for the list, the gate and dispatch, so a new module adds one name there. They touch no drawing (except `nb_add_entry {doc}`, which reads one), so they answer with `_ok` text and `structuredContent`, not `write_result`. And the 6 of 0.12.0, in three more agent modules: `agent_library.py` (`library_list`, `library_add`, `live_structure_object`; `family-integration` owns the service), `agent_helm.py` (`draw_from_helm`, through `mcp._draw`; `chemistry-engine` owns `services/helm`) and `agent_xtb.py` (`xtb_optimise`, `crest_conformers`, through `_three_d` with the xtb job routes; `three-d` owns `services/xtb`). HELM and xtb build `mcp.Agent("", agent_name)` in `call` because `_draw`, `_apply` and `_three_d` read only the name. `setup/agents.py` reads `mcp.py`'s own `TOOLS` by AST, and each agent module's finished `TOOLS` by importing it with the backend venv's Python (`_module_tools`), so `references/tools.md` and `agents/manifest.json` hold every tool.

The 27 of 0.14.0. In `AGENT_MODULES`: `agent_pages.py` (`list_pages`, `add_page`, `delete_page`, `set_page`, `fit_page_to_drawing`, `list_objects`, `undo_agent_changes`, which mutates only with `step`), `agent_abbrev.py` (`abbreviation_list`, `abbreviation_define`, `abbreviation_remove`), `agent_standardise.py` and `agent_balance.py` (`standardise`, `balance_reaction`, mutating only with `apply`), `agent_isotopes.py` (`isotope_pattern`) and `agent_helm_out.py` (`export_helm`), and `services/three_d/agent.py`, imported as `agent_three_d` (`compute_surface`, `energy_terms_3d`, `rotate_bond_3d`, `repair_hydrogens_3d`, `render_3d` through the window tool `render3d`, `fetch_pdb`). In `mcp.py` itself: `fuse_ring` and `attach_template` run the window's commands through `commands.execute` (`_window_verb`) and need a window; `space_reaction`, `fit_arrows_to_conditions` and `conditions_as_footnotes` reuse `routers/reactions._space`, `scheme.stretch_ops` and `scheme.footnote_ops` under `_apply`; `predict_ir_bands` and `predict_ms_fragments` read SMILES or a drawn fragment (`_predicted`). `setup/agents.py` `tools_data` resolves module names through `mcp.py`'s from-imports, so an aliased import such as `agent_three_d` still syncs. Reasons: `backend/HASHOUT_LOG.md` 303, 318, 319, 328, 329.

## Laws of the agent tools

1. **One call, one transaction.** Every writing tool builds its ops first, then applies them once through `_apply` (`STORE.apply(doc_id, tx, "agent", agent=name)`, no coalesce key), so one Undo removes the whole call and calls never merge. A builder that fails raises before anything is applied; a drawing the call created is closed again.
2. **Every write answers with the structure and a picture.** Return `agent_out.write_result(doc_id, tx, touched_ids, text, extra)`. Never build a write answer by hand: the rows come from the derived cache after the transaction (`derive_now`), and a picture failure leaves the image out instead of failing the write.
3. **Builders are pure.** An edit tool is `fn(doc, args) -> (ops, info)` in `agent_edits.py`, on a deep copy, with no store, window or I/O, raising `EditError` with the next step in its text. It runs in a thread; `_edit` does the rest. Mirror the window's own semantics (deleteSelectionOps, mapObject, scale.ts) rather than inventing new ones, and say in the HASHOUT log which window function it mirrors.
4. **Pictures come from the window.** `render_image` sends the document and derived cache to the window tool `render`; the engine draws only as a fallback (no window, error, 25 s) and every answer names its renderer. `render` and `selection` are in `bridge.READ_ONLY`; `show` is not.
5. **Place, do not cover.** New structures go through `agent_out.free_spot` (right of the content, else below; always below when the page has an arrow) unless the agent gave x and y; overlaps are reported as a note.
6. **Never destroy the person's work.** `save_document` refuses another existing file, `close_document` refuses unsaved changes, `convert` and `batch_convert` refuse existing files and non-empty folders. The refusal names the window action that lets the person do it.
7. **Gate every write.** A tool that changes what the person sees goes in `MUTATING`, or in `_mutating` when only some arguments write. Reading tools set `read=True` (readOnlyHint) and never ask.
8. **Same names as the spec, old names kept.** `validate` and `compute_properties` call the 0.6.0 handlers through `_same_as`; keep `check_structure` and `properties` for agents written against 0.6.0.

## The call log and Stop

- `call_tool` is the only entry: HTTP, stdio, in-app tabs and the chat panel (chat/tools.py) all pass through it, so a new tool is logged without code of its own. It refuses a stopped agent (`consent.stopped`) before `_dispatch`, and `_dispatch` tags gate refusals `_refused`.
- Attribution: `agent_log.begin` sets a contextvar that flows into `store.AFTER_CHANGE`, so direct writes are exact; a window command's `user` transaction goes to the single writing window-tool call running or ended within `SETTLE_SECONDS` (1.5). Keep new hooks on `AFTER_CHANGE` async and exception-safe; the store logs and ignores a failing hook.
- After every change, undo and redo the hook broadcasts `agentUndoable {doc, call}` for the call owning the top of the undo stack; `undone` is "in redo, or was undone and not back on the undo stack". The window offers Undo only where the engine says so, and `POST /calls/{id}/undo` answers 409 otherwise.
- Argument summaries hide keys matching `SECRET` and clip long text; never log raw arguments.
- `consent.stop` writes `agentsAllowed: false` and refuses reads too; `resume` lets the next change ask again. Stopped names live in memory for the engine run.

## The agent token

- `core/agent_token.py`: one line in `agent-token` in the data folder, mode 0600, made with O_EXCL by the engine at start or by `agents install`, cached by mtime, compared with `hmac.compare_digest`.
- `POST /mcp` and `DELETE /mcp` accept the token, a live in-app tab token or the window key; anything else is 401 with `WWW-Authenticate: Bearer realm="FormChem"` and JSON-RPC -32001. `/mcp` stays in `window_key.OPEN`.
- The stdio relay and `./formchem cli` read the file themselves; `agents install` writes it into the Claude Code HTTP entries; the Agents dialog fills it in from `GET /api/agents/token` (window key). Never put the token in a prompt, a log line, a handoff or a test fixture.

## Adding a tool

1. Add one `_tool(name, description, props, required, read=..., destructive=...)` to `TOOLS`. Props are literal dicts or module-level names (`_DOC`, `_IDS`), so `agents.py` can read them without running the server. Describe only what works now.
2. Add `async def t_[name](a, args) -> dict`. Resolve the drawing with `_doc_id` (or `_edit_doc`); for a write, build ops in a thread and return `write_result`; for a read, return `_ok(text, data)`. Raise `ToolError` with a sentence that names the next step.
3. Gate it (`MUTATING` or `_mutating`). Give it an undo label the person will read in Edit > Undo, in the window's own words where a command exists.
4. Update `INSTRUCTIONS`, `WORKFLOW` and `GUIDE` when the tool changes how an agent should work.
5. Run `./formchem agents sync`, then `sync --check`, and commit `mcp.py` with the regenerated `references/tools.md`, the `.agents/skills` mirror and `agents/manifest.json`. Update `docs/AGENTS.md` and the harness sub-skill that routes to the tool.

## Rules

- Agents in FormChem's own tabs send a live tab token in `x-formchem-inapp` and are never asked; everyone else goes through `consent.ask`. A refusal returns a sentence, never an exception.
- Window-only abilities are window tools over `/api/live` through `bridge.window_call`, added with `addWindowTool` in the module that owns them; the engine never fakes a window answer. Window tool answers go to agents and need no i18n keys.
- The window's agent UI patches keyed nodes (`patchList` rows, a `Keyed` marks layer); never rebuild the panel or the chip to change one call.
- The `handoff` live message is `{t: "handoff", agent, state, note, at}`; a window asks for the current list with `{t: "handoffs"}`.
- The manifest and `references/tools.md` of formchem-harness are generated by `setup/agents.py`, never edited by hand.

## Gate

- [ ] `backend/venv/bin/python -m compileall -q backend/app setup` is clean and `cd frontend && npx tsc --noEmit` shows no new errors.
- [ ] `python3 setup/agents.py sync --check` prints "agents: in step".
- [ ] A scratch engine (`FORMCHEM_DATA_DIR` in a scratch folder) answers `initialize` and `tools/list` with the token and 401 without it; a new writing tool raises the revision by exactly one and its answer carries `undo: "one step"` and an image; `GET /api/agents/calls` lists the call with its `tx`.
