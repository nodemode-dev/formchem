---
name: window-shell
description: "FormChem's window shell in vanilla TypeScript: the composition root app.ts, the DOM-free command registry and the shared command ids, the shell commands module, the command palette, Home, the title bar and status bar, Preferences and the family dialogs, themes and the pre-paint boot, i18n, toasts and the stylesheets, plus the window's documents: the engine document client and session, the File and Insert actions (new, open, save, save as, close, insert from SMILES), the dirty mark, the status bar formula and the Analysis panel. Use when adding or changing a command, a dialog, a Preferences section, a Home card, a title bar control, a theme, a translation key, a document action, or when the window flashes, jumps or loses focus."
---

# Window shell

## Purpose

Keep the window one quiet, token-driven surface: every action is a command in one registry, every string goes through `t()`, every floating thing lives in `#overlay-root`, and nothing flashes.

## File map

| Path | Role |
| --- | --- |
| `frontend/src/app.ts` | Composition root: mounts the shell hosts and wires the modules; wiring only |
| `frontend/src/commands/registry.ts` | `commands` singleton, `CommandDef`, `register`, `run`, `call`, `dispatch`, `catalogue()`, key overrides; DOM free |
| `frontend/src/app/commands-shell.ts` | `registerShellCommands(deps)`: registers every shared command id; later-phase ids registered disabled |
| `frontend/src/ui/command-palette.ts` | The palette (Shift+Mod+P) over `commands.list()` |
| `frontend/src/ui/home.ts`, `ui/home-cards.ts` | Home: library cards, recent and pinned, from `/api/library` |
| `frontend/src/ui/titlebar.ts`, `ui/status.ts` | Title bar tools (family order, top right) and the status bar |
| `frontend/src/ui/dialogs.ts`, `ui/prefs/` | Family dialogs (About, system info, shortcuts) and Preferences (rail plus foldable sections) |
| `frontend/src/ui/themes.ts`, `index.html` | 17 family themes; pre-paint boot sets theme, overlay title bar and native-menu classes before first paint |
| `frontend/src/ui/dom.ts`, `ui/icons.ts`, `ui/brand.ts`, `ui/toast.ts` | DOM patch helpers, inline icons, the FormChem mark, toasts |
| `frontend/src/io/api.ts`, `io/live.ts`, `io/window-key.ts` | REST with the window key, the live socket, stream tickets; `api.mirrorCommands` posts the catalogue to the engine |
| `frontend/src/engine/client-api.ts` | `DocumentClient` and `DocEvent` (`tx`, `reset`, `derived`, `preview`, `saved`, `dirty`, `rejected`): the interface the canvas, panels and extensions code against |
| `frontend/src/engine/client.ts` | `EngineDocumentClient`: `confirmed` engine state plus pending local transactions; `commit` (validates, applies locally, sends over the live socket or REST), `preview`, `undo`, `redo`, `save`, `close`, `resync`; applies arrivals strictly in revision order and rebases pending changes over remote ones |
| `frontend/src/engine/session.ts` | `session` singleton: `create`, `open(path, choose)` (`choose` picks the saved file or a newer recovery copy), `attach`, `activate`, `close`, `onActive` (fires at once), `onDocuments`, `onRecent`. The window creates documents only through it |
| `frontend/src/app/documents.ts` | `DocumentActions`: New, Open (Tauri dialog or browser upload), Save, Save As, Save a Copy, Close with `askSaveChanges`, Undo, Redo, Insert Structure from SMILES (one transaction, centred on the first page); hides Home when a drawing becomes active; `write` asks when the engine answers 409 (`changed-on-disk`, `file-exists`), `settleAll` asks about every unsaved drawing |
| `frontend/src/app/close-guard.ts`, `app/reopen.ts`, `io/reload.ts`, `ui/home-kept.ts` | The question before the last window closes or an update installs; the drawings a reload brings back; `reloadWindow` for FormChem's own reloads; Home's Recovered drawings and Unsaved drawings |
| `frontend/src/ui/analysis-panel.ts`, `ui/status.ts` `setStatusFormula`, `ui/titlebar.ts` `setDocTitle` | Analysis values from the derived cache for the current revision; the status bar formula (the window's `quickFormula` guess, dimmed, until the engine answers); the title and dirty dot |
| `frontend/src/i18n/` | `t()`, `keys/`, `locales/`; `setup/i18n_tool.py` skips `frontend/src/engine` and `frontend/src/chem`, which never call `t()` |
| `frontend/src/styles/` | `tokens.css` (the z scale), `base.css`, `shell.css`, `light-mode.css`, per-module sheets |

## Commands

- Ids are the shared contract (File, Edit, View, Insert, Structure, Reaction, Arrange, Analysis, 3D, Window, Extensions, Help, title bar extras). Never invent a second id for an existing action.
- A command carries `label`, `group`, `description`, `when` (one line on when to use it) and `enabled()`; agents read these through `list_commands`, so write them for a reader who cannot see the window.
- A command that belongs to a later phase is registered with `enabled: () => false` until its phase lands.
- The window mirrors `commands.catalogue()` to `POST /api/commands/catalogue` and answers the `run_command` window tool; keep both in step when the registry changes.
- A command that takes input from an agent declares `params` (JSON Schema style); `run_command` refuses parameters a command does not declare. A command that only prompts the person (Insert from SMILES today) cannot be driven with arguments, so add `params` when agents need it.
- A command that changes the drawing sets `mutates: true` and commits exactly one transaction through `session.active`. Undo, redo, cut, copy, paste and select-all are in `FIELD_NATIVE`: while a text field has focus they act on the field, not the drawing.
- When a later-phase command lands, replace its `later(...)` line with the real definition in place; menus and the catalogue keep their shape.

## Documents in the window

- Never call `new EngineDocumentClient` directly and never mutate `client.doc`: documents are immutable mirrors and the renderer diffs by reference.
- Trust `client.derived` only when its `rev` equals `client.rev`; until then show the window's own guess, marked as pending.
- Patch panel values with `setText` in a microtask after `tx`, `reset` or `derived` events; never rebuild the panel.

## Invariants

- Build a panel once, patch the nodes that change. No `innerHTML` on a live container.
- z-index only from tokens; nothing floating outside `#overlay-root`.
- Every user-visible string through `t()`. No emoji, no em dash.

## Gate

- [ ] `cd frontend && npx tsc --noEmit` shows no new errors.
- [ ] The change was watched under 4x CPU and network throttling: no flash, no jump, focus kept.
- [ ] New strings have keys; new icons are inline currentColor SVG in `ui/icons.ts`.
