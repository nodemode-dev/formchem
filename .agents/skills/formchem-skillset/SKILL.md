---
name: formchem-skillset
description: "Guides development of the FormChem codebase, the FormAI family's chemical structure drawing suite. Use whenever a task changes, fixes or explains FormChem code: the document format (FORMAT.md, model.ts, model.py, ops, undo), the RDKit service (identifiers, the scored 2D layout, CIP, stereo groups, abbreviations, queries, R-groups, properties, the structure check), reactions, file formats and loss reports, picture export, the clipboard, the command line, Standardise, the SVG canvas, grids, scaling, tools, annotations, names (dictionary, parser, namer), NMR prediction (increments), JCAMP-DX spectra and the Spectrum editor, the shell, menus, the dock, Form extensions, the MCP server and agent tools (agent_out, agent_edits, agent_log, the agent token, Agent Activity), the Tauri shell, or a release. Trigger on FormChem or formchem with backend/app, frontend/src, src-tauri, FORMAT.md, port 8220 or 5220. Not for using FormChem (formchem-harness), other Form apps such as FormDeck, or standalone RDKit scripts."
license: Apache-2.0
metadata:
  author: nodemode-ai
  version: "0.9.0"
---

# FormChem skillset

Route every change to FormChem's code through this file. It maps the subsystems that exist today, states the laws that hold everywhere and names the specialist to load. FormChem is a Python 3.12 FastAPI engine (`backend/`, port 8220), a vanilla TypeScript and Vite window (`frontend/`, port 5220, no framework) that talks to the engine over REST and one WebSocket, and a Tauri 2 shell (`src-tauri/`) that runs the frozen engine from a folder inside the app on macOS and as a sidecar elsewhere.

**Where FormChem is (0.9.0).** 0.1.0 and 0.2.0 built the family skeleton and shell; 0.3.0 the document format, the engine's store and the RDKit service; 0.4.0 the SVG canvas and its tools; 0.5.0 reactions, annotations and templates; 0.6.0 stereo, queries and analysis; 0.7.0 formats, pictures, the clipboard, the command line and the desktop fixes (one-folder engine, scored layout, dark page, scaling, grids); 0.8.0 the agent tools, the call log with Agent Activity and Stop, and the agent token. `CHANGELOG.md` has the detail. 0.9.0 adds names (a pluggable name engine with FormChem's offline dictionary, parser and round-trip-checked namer), NMR prediction (FormChem's own increments, a predictor registry, the predicted spectrum object), JCAMP-DX spectra (reader, the spectrum object kind, the Spectrum editor, atom links) and ten more MCP tools (52). 3D (0.10.0) comes later (`DEV_PLAN.md`). Do not write a later phase's code ahead of it; its commands stay registered and disabled.

## Subsystem map

| Subsystem | Root | Specialist |
| --- | --- | --- |
| Engine core: config, guards, window key, settings and seal, live socket, bridge, library | `backend/app/main.py`, `core/`, `routers/system.py`, `routers/live.py`, `services/hub.py`, `services/bridge.py`, `routers/library.py`, `backend/formchem_engine.py` | `engine` |
| Engine document store: open documents, transactions, undo and redo, autosave, versions, recovery, the `.fchem` package, importers, the live `tx` messages | `backend/app/services/store.py`, `services/history.py`, `services/package.py`, `services/importers.py`, `routers/documents.py`, `core/files.py` | `engine` |
| The format contract: document.json, styles, ids, ops and inverses, transactions, validation, coalescing, the derived cache shape | `docs/FORMAT.md`, `frontend/src/engine/model.ts`, `engine/ops.ts`, `backend/app/services/model.py`, `services/ops.py` | `document-format` |
| Chemistry engine on RDKit: conversion, sanitising, valence, aromaticity, identifiers, formula, masses, layout, file reading and writing, the derived cache | `backend/app/services/chem/`, `backend/app/routers/chem.py` | `chemistry-engine` |
| Window documents and chemistry: the document client and session, the actions behind File and Insert, the Analysis panel, local valence, rings, labels and formula | `frontend/src/engine/client.ts`, `engine/session.ts`, `engine/client-api.ts`, `app/documents.ts`, `ui/analysis-panel.ts`, `frontend/src/chem/` | `window-shell` (chemistry rules in `chemistry-engine`) |
| Canvas: SVG renderer, drawing tools and hover hotkeys, view, hit testing, selection, text editor, canvas context menus, tool rail; from 0.7.0 the dark page, grids and snapping, scale handles | `frontend/src/canvas/` (`render/`, `tools/`, `dark-page.ts`, `grid.ts`, `grid-layer.ts`, `tools/scale.ts`, `geom.ts`, `view.ts`, `hit.ts`, `selection.ts`, `text-editor.ts`, `context.ts`, `types.ts`), `ui/tool-rail.ts`, `styles/canvas.css`, `styles/canvas-view.css`, `styles/tool-rail.css`, `public/fonts/` | `canvas` |
| Drawn objects: the object kind registry and kind modules, anchors, bounds, drawn-outline hits, annotation tools and handles, captions, z-order and groups, the template library, media | `frontend/src/canvas/render/objects.ts` and its kind modules, `canvas/hit-objects.ts`, `canvas/tools/objects.ts`, `tools/handles.ts`, `app/object-commands.ts`, `ui/template-*.ts`, `backend/app/services/templates.py`, `routers/templates.py`, `backend/app/data/templates/`, the media routes in `routers/documents.py` | `annotations` |
| Reactions: perception, atom mapping, balance, stoichiometry (engine and window), reaction SMILES and RXN, the Reaction menu, the MCP reaction tools | `backend/app/services/chem/` (`geometry`, `reactions`, `mapping`, `balance`, `stoich`, `rxnio`, `scheme`), `routers/reactions.py`, `frontend/src/chem/stoich.ts`, `ui/stoich-panel.ts`, `app/reaction-commands.ts`, `engine/reactions-api.ts`, `docs/REACTIONS.md` | `reactions` |
| Stereo, queries and analysis: stereo groups, CIP report, wedges, abbreviations, hydrogens, queries and SMARTS, substructure search, V3000 queries, Markush, properties, the structure check, the isotope pattern, their routes, tools, commands, marks and panels | `backend/app/services/chem/` (`stereo`, `superatom`, `hydrogens`, `query`, `search`, `v3000`, `markush`, `props`, `check`, `isotopes`), `routers/analysis.py`, `frontend/src/engine/analysis-api.ts`, `app/chem-edits.ts`, `app/chem-commands.ts`, `canvas/render/marks-*.ts`, the 0.6.0 dialogs in `ui/`, `docs/ANALYSIS.md` | `stereo-and-queries` |
| Formats and export: the formats table, report items, readers and writers, CDXML and CDX through Indigo, RD files, CML, the export, parse, import and file write routes, pictures (SVG, PNG, PDF, EPS) with the embedded drawing, the save path, print, the import report, File > Import | `backend/app/services/chem/` (`formats`, `report`, `io`, `writers`, `cdxio`, `rdfio`, `cml`), `services/embedded_source.py`, `services/pictures/`, `services/importers.py`, `routers/files.py`, `routers/pictures.py`, `frontend/src/app/` (`picture`, `embedded-source`, `save-file`, `export-commands`, `print`, `import-files`), `ui/export-dialog.ts`, `ui/import-report.ts`, `docs/FORMATS.md` | `formats-and-export` |
| Clipboard: the native payload and paste plan, text formats, flavours per platform, Copy As, Paste Special, Duplicate | `frontend/src/app/clip-*.ts`, `app/clipboard.ts`, `ui/paste-special-dialog.ts`, `ui/native-menu.ts` `ALWAYS_NATIVE` | `clipboard` |
| Names, NMR prediction and spectra: name engines, dictionary, parser, namer; increments and predicted spectra; the JCAMP-DX reader, peaks, integrals; the name dialog, spectrum kind, atom links, Spectrum editor | `backend/app/services/` (`names/`, `nmr/`, `spectra/`), `data/names/`, `routers/` (`names`, `nmr`, `spectra`), the window files in the specialist's file map, `docs/NAMES.md`, `docs/SPECTRA.md` | `names-and-spectra` |
| Command line and batch: convert, batch, descriptors, render, the stream reader, Standardise (engine, route, dialog) | `backend/app/cli.py`, `services/batch.py`, `services/chem/` (`stream`, `records`, `standardise`, `depict`), `setup/convert`, `frontend/src/ui/standardise-dialog.ts`, `app/standardise-command.ts`, `docs/CLI.md` | `command-line` |
| Window shell: app root, command registry, palette, Home, title bar, status bar, Preferences, dialogs, themes, i18n, styles | `frontend/src/app.ts`, `app/commands-shell.ts`, `commands/registry.ts`, `io/`, `ui/`, `i18n/`, `styles/` | `window-shell` |
| Menus: in-window menu bar, native macOS menus, context menus | `frontend/src/ui/menu.ts`, `ui/native-menu.ts`, `ui/context-menu.ts`, `app/menus.ts`, `styles/menu.css` | `menus` |
| Terminal and agent dock | `frontend/src/dock/` (vendored), `frontend/src/dock-adapter.ts`, `backend/app/routers/terminal.py`, `services/terminal.py`, `services/claude_code.py`, `services/agent_programs.py`, `services/agent_lookup.py` (vendored) | `dock` |
| Form extensions (host API 1) | `frontend/src/extensions/`, `backend/app/routers/extensions.py`, `services/formext_host.py` (vendored), `docs/EXTENSIONS.md` | `extensions` |
| MCP server, agent tools, the call log and Agent Activity, the agent token, commands catalogue, agent setup and skills | `backend/app/routers/mcp.py`, `services/agent_*.py`, `core/agent_token.py`, `routers/agent_activity.py`, `routers/commands.py`, `frontend/src/app/agent-*.ts`, `ui/agent-*.ts`, `canvas/agent-marks.ts`, `setup/mcp_stdio.py`, `setup/agents.py`, `docs/AGENTS.md`, `.claude/skills` | `agents` |
| Desktop app, the macOS engine folder and the sidecar | `src-tauri/` (`packaged.rs`, `tauri.macos.conf.json`), `backend/formchem_engine.py`, `setup/freeze_backend`, `setup/lib.sh`, `setup/desktop_*`, `build_app` | `desktop` |
| Versions, changelog, notices, CI, formcompiler | `.docs/BRANCHING.md`, `CHANGELOG.md`, `NOTICE.md`, `setup/notices.py`, `.github/workflows/` | `release` |
| Where any FormChem feature may come from | the owner's clean-room specifications | `clean-room` |

## Dependency graph

```text
frontend commands/registry.ts -> nothing (DOM free; the cli and workers may import it)
engine/model.ts, engine/ops.ts -> nothing (pure, DOM free; the contract)
chem/                         -> engine/model.ts only (pure, no t(), no DOM)
engine/client.ts, session.ts  -> model, ops, client-api, io/api, io/live
canvas/render                 -> canvas/types.ts, engine/model, engine/ops (its own geom, valence, rings);
                                 render/table.ts also chem/stoich.ts, the one window stoichiometry source;
                                 render/marks-layer.ts also canvas/marks-options.ts (view toggles only)
engine/analysis-api.ts        -> io/api, model, ops; the only caller of /api/analysis
canvas/tools                  -> canvas/types.ts, engine/model, engine/ops, canvas/geom.ts
canvas/view.ts, ui/tool-rail  -> canvas/types.ts, hit.ts, selection.ts, ui/dom, ui/icons, i18n
io/                           -> registry only for the catalogue mirror
ui/, dock-adapter, extensions -> io, ui/dom, ui/icons, i18n
app.ts                        -> everything; the composition root (wiring only)
backend services/model.py, ops.py -> nothing (pure; the contract)
services/store.py             -> model, ops, package, history, importers, hub; chem.derive imported lazily
services/chem/                -> rdkit, indigo, model (never the store or routers)
backend routers               -> core, services (hub, bridge, library, store, chem, terminal, formext_host)
mcp.py                        -> commands, extensions, consent, claude_code (in-app tokens), bridge, hub, agent_token;
                                 routers/analysis and the agent_* services imported lazily by the tools
services/agent_*.py           -> store, bridge, chem (agent_edits is pure: model and chem only); agent_log hooks AFTER_CHANGE
app/picture.ts                -> canvas/render (a fresh renderer off screen), never the live canvas view
app/clip-*.ts, import-files   -> engine/model, ops, the export and parse routes; one paste plan (clip-data.ts)
services/chem/writers, stream -> formats, report, io, rdkit, indigo (never the store)
services/batch.py, app/cli.py -> chem/stream, records, standardise, depict, props (never routers or the store)
services/pictures/            -> fontTools and the bundled fonts only
services/names, nmr, spectra -> rdkit, numpy, chem (never routers); nmr registers its hook in spectra.source.PREDICTORS
window-only abilities         -> reach the engine as window tools over /api/live (bridge.window_call)
desktop shell                 -> frozen engine (formchem_engine.py) -> serves frontend/dist
```

The window reaches the engine only through `frontend/src/io/api.ts` (REST with the window key) and `io/live.ts` (`/api/live`). The engine never imports frontend code. A document change travels one way: a tool or command commits a transaction through the document client, the engine validates and applies it, then broadcasts `tx` and later `derived` to every window, which patches its mirror and its SVG.

## Laws for every change

`references/repo-laws.md` holds each law with its reason and exact format. In short:

1. **Clean room.** FormChem is written only from the owner's clean-room specifications, never from the commercial suite. Load `clean-room` before any feature work.
2. **Surgical edits.** One region per edit, by hand, after reading the file. No sed, awk, perl or Python rewrites, no patch or git apply, no codemods. Vendored modules are copied byte for byte and never edited.
3. **Zero DOM flash.** Mount once, patch nodes, reserve space, no theme or font flash at first paint.
4. **Tokens only.** z-index from `styles/tokens.css`, floating UI in `#overlay-root`, icons inline currentColor SVG in `ui/icons.ts`, no icon libraries.
5. **Near-zero comments.** Rationale goes to `frontend/HASHOUT_LOG.md` or `backend/HASHOUT_LOG.md`.
6. **No emoji anywhere; no em dash in markdown.**
7. **No tests** unless the owner asks for them in words. Checks run as scratch outside the repository.
8. **Dependencies.** Only what the repo already uses unless the task names more; every new one gets a `NOTICE.md` row first. Vite keeps `host: false`, explicit port, `strictPort`.
9. **Commits.** Conventional Commits `type(scope): summary (x.y.z)` with a body; the version bump commit is last; no attribution lines.
10. **The format contract wins.** `docs/FORMAT.md` is the truth; `model.ts` and `model.py` follow it, and a format change edits all three in one change. Every document change is one transaction of ops: one undo step per gesture, per command and per agent call.

## Routing

| Task | Load |
| --- | --- |
| A new engine route, a setting key, the window key, guards, the live socket, a window tool | `engine` |
| Opening, saving, undo, autosave, versions, recovery, importing a structure file into a new drawing | `engine`, then `document-format` for the ops |
| A new field or object kind, an op or path problem, a validation error, coalescing, the `.fchem` package shape | `document-format` |
| SMILES, InChI, formula, masses, implicit hydrogens, valence errors, warnings, 2D clean-up or layout, a structure file reader or writer, the derived cache | `chemistry-engine` |
| Drawing on the canvas: how a bond, label or wedge renders, a drawing tool, a hover hotkey, snapping, hit testing, selection, zoom and pan, the tool rail, canvas right-click menus | `canvas` |
| An arrow, bracket, shape, line, table, TLC plate, orbital, picture or caption: drawing, hitting, handles, its tool; z-order and groups; a template; picture upload | `annotations`, with `canvas` for the laws it builds on |
| Reaction roles, atom mapping, balance, the stoichiometry panel or grid, reaction SMILES or RXN, a reaction route, command or MCP tool | `reactions`, with `chemistry-engine` for RDKit and `agents` for a tool |
| A CIP label, stereo group, wedge, abbreviation, explicit hydrogen, atom list, query bond, SMARTS, substructure hit, R-group, property, check issue or isotope peak; an `/api/analysis` route, an analysis MCP tool, a stereo or query mark | `stereo-and-queries`, with `chemistry-engine` for the converter and `agents` for a tool |
| A file that opens wrong or loses something, an export or import report, a new format, File > Import, picture export, the drawing inside a picture, saving in the desktop app, print | `formats-and-export`, with `chemistry-engine` for RDKit and `clean-room` for a new format |
| Copy, Cut, Paste, Copy As, Paste Special, Duplicate, a clipboard flavour on one platform | `clipboard`, with `formats-and-export` for the text formats and pictures |
| `./formchem convert`, `batch`, `descriptors`, `render`, the stream reader, per-record failures, Standardise | `command-line`, with `chemistry-engine` for RDKit |
| A name read wrong, a dictionary entry, a ring parent, OPSIN; a predicted shift, an increment, a predictor; a JCAMP-DX file, the spectrum plot, peaks, integrals, atom links, the Spectrum editor | `names-and-spectra` (`clean-room` first; `canvas` for the renderer, `document-format` for the spectrum object) |
| A crowded or crossing 2D layout, Lay Out or Clean Up | `chemistry-engine` (the scored layout) |
| The dark page, a grid type, snapping, scale handles, Scale Up and Down | `canvas`, with `document-format` for `style.grid` |
| New, Open, Save, Insert from SMILES, the Analysis panel, the status bar formula, the dirty mark | `window-shell`, with `chemistry-engine` for the values |
| Home, the title bar, status bar, palette, Preferences, About, dialogs, themes, translations, styles | `window-shell` |
| A menu item, a submenu, a shortcut label, macOS native menus, menu overlap | `menus`, then `window-shell` for the command |
| Terminal tabs, Claude Code, Codex, Cursor or Antigravity tabs, the consent dialog, chat | `dock` |
| The extensions pane, an extension API call, FormPortal or form.ext integration | `extensions` |
| An MCP tool, an edit builder, agent render or placement, the call log, Agent Activity, Stop, the token, `./formchem agents`, skills | `agents` |
| Desktop build, `build_app`, a slow desktop start, the macOS engine folder and its flatten rule, the Tauri CLI version, sidecar, updater, Tauri commands, title bar overlay | `desktop` |
| A menu that clips or overlaps the title, More menus, Escape or arrows with a menu open | `menus` |
| A release, version sites, CHANGELOG, NOTICE, CI | `release` |
| Any chemistry feature, a file format, a name for a command or panel | `clean-room` first |
| Use FormChem: draw or edit a structure with the agent tools, run a menu command, hand off in the window | Not this pack: `formchem-harness` |

## Layout of this pack

```text
formchem-skillset/
  SKILL.md                 this router, the subsystem map and the laws in short
  references/repo-laws.md  each law with its reason and exact format
  EVALS.json               evaluation prompts and the trigger tests (should and should not load)
  sub-skills/              engine, document-format, chemistry-engine, reactions, stereo-and-queries, formats-and-export,
                           clipboard, command-line, names-and-spectra, canvas, annotations, window-shell, menus, dock,
                           extensions, agents, desktop, release, clean-room
    chemistry-engine/references/warning-codes.md   every ChemWarning code and where it comes from
    stereo-and-queries/references/routes-and-codes.md   the /api/analysis routes, check codes and service warning codes
    canvas/references/hover-keys.md                 the hover key map with the code that implements it
```

Paths inside a SUB-SKILL.md resolve against that sub-skill's folder; `references/repo-laws.md` and `EVALS.json` live at this pack's root.

## Start of every session

1. Read `CLAUDE.md`, then `frontend/HASHOUT_LOG.md` and `backend/HASHOUT_LOG.md`.
2. Open only the files the task names, then the specialist's file map.

## Running it

```text
./formchem install                  backend venv (backend/venv) and frontend packages
./formchem                          engine 127.0.0.1:8220 and Vite on 5220 together
./formchem backend | frontend       one side
./formchem serve                    built frontend served by the engine (FORMCHEM_DIST)
./formchem doctor                   toolchain, installs and ports
./formchem convert IN OUT           the conversion command line (also batch, descriptors, render; docs/CLI.md)
./formchem agents sync --check      tools reference, skills mirror and agents/manifest.json in step
cd frontend && npx tsc --noEmit     type-check
backend/venv/bin/python -m compileall -q backend/app setup
```

Scratch engines for checks: `FORMCHEM_PORT=[port] FORMCHEM_DATA_DIR=[scratch]/data venv/bin/python -m uvicorn app.main:app --port [port]` from `backend/`. `backend/venv/bin/python backend/formchem_engine.py --selfcheck` confirms RDKit and Indigo import. Never point a check at `~/formchem`: a scratch data folder keeps the person's drawings, autosaves and versions out of it.

## Done means

- Every law above holds; `npx tsc --noEmit` shows no new errors; the engine boots and `/api/health` answers.
- The specialist's gate passed.
- HASHOUT entries written for non-obvious decisions; `./formchem agents sync --check` passes after any MCP or skill change.
- Commits shaped as in `references/repo-laws.md`.
