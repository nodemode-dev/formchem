---
name: formchem-skillset
description: "Guides development of the FormChem codebase, the FormAI family's chemical structure drawing suite. Use whenever a task changes, fixes or explains FormChem code: the document format (FORMAT.md, model.ts, model.py, ops), the RDKit service (identifiers, the 2D layout, CIP, stereo groups, abbreviations, queries, properties), reactions, file formats, the clipboard, the command line, the SVG canvas, annotations, names, NMR prediction, JCAMP-DX spectra, 3D (conformers, force fields, PDB, xtb and CREST), structure databases and the notebook (.fcdb, search, import, signing hashes), live structures and the shared library (LIVE_STRUCTURES.md, formai:// links, edit-live), keyboard access and palettes, HELM, the shell, menus, extensions, the MCP server and agent tools, the Tauri shell, or a release and its CHANGELOG. Trigger on FormChem or formchem with backend/app, frontend/src, src-tauri, FORMAT.md or port 8220. Not for using FormChem (formchem-harness), other Form apps such as FormDeck, or standalone RDKit scripts."
license: Apache-2.0
metadata:
  author: nodemode-ai
  version: "0.12.0"
---

# FormChem skillset

Route every change to FormChem's code through this file. It maps the subsystems that exist today, states the laws that hold everywhere and names the specialist to load. FormChem is a Python 3.12 FastAPI engine (`backend/`, port 8220), a vanilla TypeScript and Vite window (`frontend/`, port 5220, no framework) that talks to the engine over REST and one WebSocket, and a Tauri 2 shell (`src-tauri/`) that runs the frozen engine from a folder inside the app on macOS and as a sidecar elsewhere.

**Where FormChem is (0.12.0).** Through 0.11.0: the shell, format, store and RDKit service, canvas, reactions, analysis, formats, agent tools, names, NMR, spectra, 3D, databases and the notebook (`CHANGELOG.md`). 0.12.0 adds live structures and the shared library (`docs/LIVE_STRUCTURES.md`), accessibility, HELM, xtb and CREST by path and six MCP tools (77). Desktop builds and the manual (0.13.0) come later (`DEV_PLAN.md`); do not write them ahead.

## Subsystem map

| Subsystem | Root | Specialist |
| --- | --- | --- |
| Engine core: config, guards, window key, settings and seal, live socket, bridge, library | `backend/app/main.py`, `core/`, `routers/system.py`, `routers/live.py`, `services/hub.py`, `services/bridge.py`, `routers/library.py`, `backend/formchem_engine.py` | `engine` |
| Engine document store: open documents, transactions, undo, autosave, versions, the `.fchem` package, importers | `backend/app/services/store.py`, `services/history.py`, `services/package.py`, `services/importers.py`, `routers/documents.py`, `core/files.py` | `engine` |
| The format contract: document.json, styles, ids, ops and inverses, transactions, validation, coalescing, the derived cache shape | `docs/FORMAT.md`, `frontend/src/engine/model.ts`, `engine/ops.ts`, `backend/app/services/model.py`, `services/ops.py` | `document-format` |
| Chemistry engine on RDKit: conversion, sanitising, valence, aromaticity, identifiers, formula, masses, layout, file reading and writing, the derived cache | `backend/app/services/chem/`, `backend/app/routers/chem.py` | `chemistry-engine` |
| Window documents and chemistry: the document client, File and Insert actions, the Analysis panel, local valence and rings | `frontend/src/engine/client.ts`, `session.ts`, `client-api.ts`, `app/documents.ts`, `ui/analysis-panel.ts`, `frontend/src/chem/` | `window-shell` (rules in `chemistry-engine`) |
| Canvas: SVG renderer, tools and hover keys, view, hit testing, selection, text editor, context menus, tool rail, the dark page, grids, scale handles | `frontend/src/canvas/` (`render/`, `tools/`, `view.ts`, `hit.ts`, `selection.ts`, `context.ts`, the grid and dark page files), `ui/tool-rail.ts`, `styles/canvas*.css`, `public/fonts/` | `canvas` |
| Drawn objects: the kind registry, anchors, bounds, annotation tools and handles, captions, z-order and groups, templates, media | `canvas/render/objects.ts` and kind modules, `hit-objects.ts`, `tools/objects.ts`, `handles.ts`, `app/object-commands.ts`, `ui/template-*.ts`, `services/templates.py`, `data/templates/` | `annotations` |
| Reactions: perception, mapping, balance, stoichiometry, reaction SMILES and RXN, the Reaction menu and tools | `services/chem/` (`geometry`, `reactions`, `mapping`, `balance`, `stoich`, `rxnio`, `scheme`), `routers/reactions.py`, `chem/stoich.ts`, `ui/stoich-panel.ts`, `app/reaction-commands.ts`, `engine/reactions-api.ts`, `docs/REACTIONS.md` | `reactions` |
| Stereo, queries and analysis: stereo groups, CIP, wedges, abbreviations, hydrogens, queries, SMARTS, Markush, properties, the check, isotopes | `services/chem/` (`stereo`, `superatom`, `hydrogens`, `query`, `search`, `v3000`, `markush`, `props`, `check`, `isotopes`), `routers/analysis.py`, `engine/analysis-api.ts`, `app/chem-*.ts`, `render/marks-*.ts`, `docs/ANALYSIS.md` | `stereo-and-queries` |
| Formats and export: the formats table, reports, readers and writers (CDXML and CDX through Indigo, RD, CML), the exchange routes, pictures with the embedded drawing, print, File > Import | `services/chem/` (`formats`, `report`, `io`, `writers`, `cdxio`, `rdfio`, `cml`), `services/pictures/`, `embedded_source.py`, `importers.py`, `routers/files.py`, `pictures.py`, the window's export, print and import files, `docs/FORMATS.md` | `formats-and-export` |
| Clipboard: the native payload, paste plan, flavours per platform, Copy As, Paste Special, Duplicate | `frontend/src/app/clip-*.ts`, `app/clipboard.ts`, `ui/paste-special-dialog.ts`, `ui/native-menu.ts` `ALWAYS_NATIVE` | `clipboard` |
| Names, NMR prediction and spectra: name engines, namer; increments and predicted spectra; JCAMP-DX, peaks, integrals, atom links, the Spectrum editor | `backend/app/services/` (`names/`, `nmr/`, `spectra/`), `data/names/`, `routers/` (`names`, `nmr`, `spectra`), the window files in the specialist's file map, `docs/NAMES.md`, `docs/SPECTRA.md` | `names-and-spectra` |
| 3D: builds, conformers, force fields, scans, measurements, PDB and mmCIF, ligands, the stale-conformer rule; the 3D View, model3d snapshots, glTF | `backend/app/services/three_d/`, `routers/three_d.py`, `frontend/src/ui/view3d-*.ts`, `canvas/render/model3d.ts`, `io/glb.ts`, `engine/three-api.ts`, `engine/stale.ts`, `docs/3D.md` | `three-d` |
| Databases and notebook: the `.fcdb` store, registration, fields, import, export, search, hit lists, plot, entries and signing; the workspace, search and notebook views | `backend/app/services/database/`, `services/notebook/`, `routers/databases.py`, `db_search.py`, `notebook.py`, `frontend/src/ui/database*/`, `ui/notebook/`, `engine/database-api.ts`, `docs/DATABASE.md` | `databases` |
| Family integration: the shared Library folder, live structures, edit-live, the `formai://` link, the file watch; accessibility keys, speech, the summary, palettes | `services/live_structures.py`, `file_watch.py`, `describe.py`, `routers/structures.py`, `app/live-structures.ts`, `ui/library-dialog.ts`, `canvas/a11y/`, `docs/LIVE_STRUCTURES.md` | `family-integration` |
| Command line and batch: convert, batch, descriptors, render, the stream reader, Standardise | `backend/app/cli.py`, `services/batch.py`, `services/chem/` (`stream`, `records`, `standardise`, `depict`), `setup/convert`, `ui/standardise-dialog.ts`, `docs/CLI.md` | `command-line` |
| Window shell: app root, command registry, palette, Home, title bar, status bar, Preferences, dialogs, themes, i18n, styles | `frontend/src/app.ts`, `app/commands-shell.ts`, `commands/registry.ts`, `io/`, `ui/`, `i18n/`, `styles/` | `window-shell` |
| Menus: in-window menu bar, native macOS menus, context menus | `frontend/src/ui/menu.ts`, `ui/native-menu.ts`, `ui/context-menu.ts`, `app/menus.ts`, `styles/menu.css` | `menus` |
| Terminal and agent dock | `frontend/src/dock/` (vendored), `frontend/src/dock-adapter.ts`, `backend/app/routers/terminal.py`, `services/terminal.py`, `services/claude_code.py`, `services/agent_programs.py`, `services/agent_lookup.py` (vendored) | `dock` |
| Form extensions (host API 1) | `frontend/src/extensions/`, `backend/app/routers/extensions.py`, `services/formext_host.py` (vendored), `docs/EXTENSIONS.md` | `extensions` |
| MCP server, agent tools, the call log, Agent Activity, the token, the catalogue, skills | `backend/app/routers/mcp.py`, `services/agent_*.py`, `core/agent_token.py`, `routers/agent_activity.py`, `routers/commands.py`, `frontend/src/app/agent-*.ts`, `ui/agent-*.ts`, `canvas/agent-marks.ts`, `setup/mcp_stdio.py`, `setup/agents.py`, `docs/AGENTS.md`, `.claude/skills` | `agents` |
| Desktop app, the macOS engine folder and the sidecar | `src-tauri/` (`packaged.rs`, `tauri.macos.conf.json`), `formchem_engine.py`, `setup/freeze_backend`, `lib.sh`, `desktop_*`, `build_app` | `desktop` |
| Versions, changelog, notices, CI, formcompiler | `.docs/BRANCHING.md`, `CHANGELOG.md`, `NOTICE.md`, `setup/notices.py`, `.github/workflows/` | `release` |
| Where any FormChem feature may come from | the owner's clean-room specifications | `clean-room` |

## Dependency graph

```text
frontend commands/registry.ts -> nothing (DOM free; the cli and workers may import it)
engine/model.ts, engine/ops.ts -> nothing (pure, DOM free; the contract)
chem/                         -> engine/model.ts only (pure, no t(), no DOM)
engine/client.ts, session.ts  -> model, ops, client-api, io/api, io/live
canvas/render                 -> canvas/types.ts, engine/model, engine/ops (own geom, valence, rings); table.ts
                                 also chem/stoich.ts; marks-layer.ts also canvas/marks-options.ts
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
mcp.py                        -> commands, extensions, consent, claude_code, bridge, hub, agent_token; agent_* lazily
services/agent_*.py           -> store, bridge, chem (agent_edits pure); agent_log hooks AFTER_CHANGE
app/picture.ts                -> canvas/render (a fresh renderer off screen), never the live canvas view
app/clip-*.ts, import-files   -> engine/model, ops, the export and parse routes; one paste plan (clip-data.ts)
services/chem/writers, stream -> formats, report, io, rdkit, indigo (never the store)
services/batch.py, app/cli.py -> chem/stream, records, standardise, depict, props (never routers or the store)
services/pictures/            -> fontTools and the bundled fonts only
services/names, nmr, spectra -> rdkit, numpy, chem (never routers); nmr registers its hook in spectra.source.PREDICTORS
services/three_d             -> rdkit, numpy, chem (never routers); store.apply_now runs three_d.stale
services/database, notebook  -> sqlite3, rdkit, numpy, chem (never routers or the document store)
services/helm, xtb, describe -> rdkit, chem (xtb also three_d); xtb starts programs only as separate processes
canvas/a11y                  -> canvas view and render, ui/a11y-announcer; installed before mountCanvas
ui/view3d-lib.ts              -> 3dmol by dynamic import only (nothing 3D at startup)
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
| How a bond, label or wedge renders, a drawing tool, a hover key, hit testing, selection, zoom, the tool rail, canvas context menus | `canvas` |
| An arrow, bracket, shape, table, TLC plate, orbital, picture or caption, its handles and tool; z-order, groups, templates | `annotations`, with `canvas` for the laws it builds on |
| Reaction roles, atom mapping, balance, the stoichiometry panel or grid, reaction SMILES or RXN, a reaction route, command or MCP tool | `reactions`, with `chemistry-engine` for RDKit and `agents` for a tool |
| A CIP label, stereo group, wedge, abbreviation, hydrogen, query atom or bond, SMARTS, R-group, property, check issue or isotope peak; an `/api/analysis` route or tool | `stereo-and-queries` (`chemistry-engine` for the converter, `agents` for a tool) |
| A file that opens wrong or loses something, an export or import report, a new format, File > Import, picture export, the drawing inside a picture, saving in the desktop app, print | `formats-and-export`, with `chemistry-engine` for RDKit and `clean-room` for a new format |
| Copy, Cut, Paste, Copy As, Paste Special, Duplicate, a clipboard flavour on one platform | `clipboard`, with `formats-and-export` for the text formats and pictures |
| `./formchem convert`, `batch`, `descriptors`, `render`, the stream reader, per-record failures, Standardise | `command-line`, with `chemistry-engine` for RDKit |
| A name read wrong, a dictionary entry, a ring parent, OPSIN; a predicted shift, an increment, a predictor; a JCAMP-DX file, the spectrum plot, peaks, integrals, atom links, the Spectrum editor | `names-and-spectra` (`clean-room` first; `canvas` for the renderer, `document-format` for the spectrum object) |
| A 3D build, conformer, scan, measurement or surface; a PDB or mmCIF file or ligand; the 3D View, a 3D object on the page, glTF; conformers after an edit | `three-d` (`document-format` for `conformers` and `model3d`, `agents` for a tool) |
| A database field, query term, import or export format, hit list, duplicate rule, notebook template or signing; the workspace table, search or plot | `databases` (`agents` for a tool) |
| The Library folder, Copy as Live Structure, a live Save, edit-live, the deep link, the file bar; a focus key, a spoken sentence, the summary, a palette | `family-integration` (`agents` for a tool) |
| A HELM string or monomer; an xtb or CREST option or job | `chemistry-engine`; `three-d` |
| A crowded or crossing 2D layout, Lay Out or Clean Up | `chemistry-engine` (the scored layout) |
| The dark page, a grid type, snapping, scale handles, Scale Up and Down | `canvas`, with `document-format` for `style.grid` |
| New, Open, Save, Insert from SMILES, the Analysis panel, the status bar formula, the dirty mark | `window-shell`, with `chemistry-engine` for the values |
| Home, the title bar, status bar, palette, Preferences, About, dialogs, themes, translations, styles | `window-shell` |
| A menu item, submenu or shortcut label, native macOS menus, a menu that clips the title, More menus, keys with a menu open | `menus`, then `window-shell` for the command |
| Terminal tabs, Claude Code, Codex, Cursor or Antigravity tabs, the consent dialog, chat | `dock` |
| The extensions pane, an extension API call, FormPortal or form.ext integration | `extensions` |
| An MCP tool, an edit builder, agent render or placement, the call log, Agent Activity, Stop, the token, `./formchem agents`, skills | `agents` |
| Desktop build, `build_app`, a slow start, the macOS engine folder, sidecar, updater, Tauri commands, title bar overlay | `desktop` |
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
                           clipboard, command-line, names-and-spectra, three-d, databases, family-integration, canvas, annotations,
                           window-shell, menus, dock,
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

Scratch engines: `FORMCHEM_PORT=[port] FORMCHEM_DATA_DIR=[scratch]/data venv/bin/python -m uvicorn app.main:app --port [port]` from `backend/`; never point a check at `~/formchem`, the person's data folder.

## Done means

- Every law above holds; `npx tsc --noEmit` shows no new errors; the engine boots and `/api/health` answers.
- The specialist's gate passed.
- HASHOUT entries written for non-obvious decisions; `./formchem agents sync --check` passes after any MCP or skill change.
- Commits shaped as in `references/repo-laws.md`.
