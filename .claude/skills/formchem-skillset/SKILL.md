---
name: formchem-skillset
description: "Guides development of the FormChem codebase (the formchem repo), the FormAI family's chemical structure drawing suite: FastAPI engine, vanilla TypeScript and Vite window, Tauri 2 shell. Use whenever a task changes, fixes, reviews or explains FormChem code: the formchem engine (config, guards, window key, settings seal, live socket, bridge), the window shell (Home, title bar, command registry, palette, Preferences, themes), adding a FormChem menu or menu item, the terminal and agent dock, the Form extension host, the MCP server and agent setup, the Tauri shell and sidecar, or a release of FormChem. Trigger on FormChem or formchem with backend/app, frontend/src, src-tauri, setup, HASHOUT_LOG, port 8220 or 5220, a new command, MCP tool or extension API. Encodes the repo laws and the clean-room rule. Not for driving FormChem as a user (use formchem-harness), and not for the code of other Form apps such as FormDeck, FormVis, FormVFX or FormPortal (use their own skillsets)."
license: Apache-2.0
metadata:
  author: nodemode-ai
  version: "0.2.0"
---

# FormChem skillset

Route every change to FormChem's code through this file. It maps the subsystems that exist today, states the laws that hold everywhere and names the specialist to load. FormChem is a Python 3.12 FastAPI engine (`backend/`, port 8220), a vanilla TypeScript and Vite window (`frontend/`, port 5220, no framework) that talks to the engine over REST and one WebSocket, and a Tauri 2 shell (`src-tauri/`) that runs the frozen engine as a sidecar.

**Where FormChem is (0.2.0).** Phase 1 built the family skeleton, phase 2 the family shell. There is no document model, no chemistry engine and no canvas yet: those arrive from 0.3.0 (document format and chemistry engine), 0.4.0 (the 2D canvas) and later phases in `DEV_PLAN.md` of the owner's planning sidecar. Do not write chemistry code into shell modules ahead of its phase.

## Subsystem map

| Subsystem | Root | Specialist |
| --- | --- | --- |
| Engine core: config, guards, window key, settings and seal, live socket, bridge, library | `backend/app/main.py`, `core/`, `routers/system.py`, `routers/live.py`, `services/hub.py`, `services/bridge.py`, `routers/library.py`, `backend/formchem_engine.py` | `engine` |
| Window shell: app root, command registry, palette, Home, title bar, status bar, Preferences, dialogs, themes, i18n, styles | `frontend/src/app.ts`, `app/commands-shell.ts`, `commands/registry.ts`, `io/`, `ui/`, `i18n/`, `styles/` | `window-shell` |
| Menus: in-window menu bar, native macOS menus, context menus | `frontend/src/ui/menu.ts`, `ui/native-menu.ts`, `ui/context-menu.ts`, `app/menus.ts`, `styles/menu.css` | `menus` |
| Terminal and agent dock | `frontend/src/dock/` (vendored), `frontend/src/dock-adapter.ts`, `backend/app/routers/terminal.py`, `services/terminal.py`, `services/claude_code.py`, `services/agent_programs.py`, `services/agent_lookup.py` (vendored) | `dock` |
| Form extensions (host API 1) | `frontend/src/extensions/`, `backend/app/routers/extensions.py`, `services/formext_host.py` (vendored), `docs/EXTENSIONS.md` | `extensions` |
| MCP server, commands catalogue, agent setup and skills | `backend/app/routers/mcp.py`, `routers/commands.py`, `setup/mcp_stdio.py`, `setup/agents.py`, `setup/catalogue.py`, `agents/manifest.json`, `.claude/skills`, `.agents/skills` | `agents` |
| Desktop app and sidecar | `src-tauri/`, `backend/formchem_engine.py`, `setup/freeze_backend`, `setup/desktop_*`, `build_app` | `desktop` |
| Versions, changelog, notices, CI, formcompiler | `.docs/BRANCHING.md`, `CHANGELOG.md`, `NOTICE.md`, `setup/notices.py`, `.github/workflows/` | `release` |
| Where any FormChem feature may come from | the owner's clean-room specifications | `clean-room` |

## Dependency graph

```text
frontend commands/registry.ts -> nothing (DOM free; the cli and workers may import it)
io/                           -> registry only for the catalogue mirror
ui/, dock-adapter, extensions -> io, ui/dom, ui/icons, i18n
app.ts                        -> everything; the composition root (wiring only)
backend routers               -> core, services (hub, bridge, library, terminal, formext_host)
mcp.py                        -> commands, extensions, consent, claude_code (in-app tokens), bridge, hub
window-only abilities         -> reach the engine as window tools over /api/live (bridge.window_call)
desktop shell                 -> frozen engine (formchem_engine.py) -> serves frontend/dist
```

The window reaches the engine only through `frontend/src/io/api.ts` (REST with the window key) and `io/live.ts` (`/api/live`). The engine never imports frontend code.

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

## Routing

| Task | Load |
| --- | --- |
| A new engine route, a setting key, the window key, guards, the live socket, a window tool | `engine` |
| Home, the title bar, status bar, palette, Preferences, About, dialogs, themes, translations, styles | `window-shell` |
| A menu item, a submenu, a shortcut label, macOS native menus, menu overlap | `menus`, then `window-shell` for the command |
| Terminal tabs, Claude Code, Codex, Cursor or Antigravity tabs, the consent dialog, chat | `dock` |
| The extensions pane, an extension API call, FormPortal or form.ext integration | `extensions` |
| A new MCP tool, the commands catalogue, `./formchem agents`, skills, the manifest | `agents` |
| Desktop build, sidecar, updater, Tauri commands, title bar overlay | `desktop` |
| A release, version sites, CHANGELOG, NOTICE, CI | `release` |
| Any chemistry feature, a file format, a name for a command or panel | `clean-room` first |
| Use FormChem: draw a molecule, run a menu command, hand off in the window | Not this pack: `formchem-harness` |

## Layout of this pack

```text
formchem-skillset/
  SKILL.md                 this router, the subsystem map and the laws in short
  references/repo-laws.md  each law with its reason and exact format
  EVALS.json               evaluation prompts and the trigger tests (should and should not load)
  sub-skills/              engine, window-shell, menus, dock, extensions, agents, desktop, release, clean-room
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
./formchem agents sync --check      tools reference, skills mirror and agents/manifest.json in step
cd frontend && npx tsc --noEmit     type-check
backend/venv/bin/python -m compileall -q backend/app setup
```

Scratch engines for checks: `FORMCHEM_PORT=[port] FORMCHEM_DATA_DIR=[scratch]/data venv/bin/python -m uvicorn app.main:app --port [port]` from `backend/`.

## Done means

- Every law above holds; `npx tsc --noEmit` shows no new errors; the engine boots and `/api/health` answers.
- The specialist's gate passed.
- HASHOUT entries written for non-obvious decisions; `./formchem agents sync --check` passes after any MCP or skill change.
- Commits shaped as in `references/repo-laws.md`.
