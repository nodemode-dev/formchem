---
name: window-shell
description: "FormChem's window shell in vanilla TypeScript: the composition root app.ts, the DOM-free command registry and the shared command ids, the shell commands module, the command palette, Home, the title bar and status bar, Preferences and the family dialogs, themes and the pre-paint boot, i18n, toasts and the stylesheets. Use when adding or changing a command, a dialog, a Preferences section, a Home card, a title bar control, a theme, a translation key, or when the window flashes, jumps or loses focus."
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
| `frontend/src/i18n/` | `t()`, `keys/`, `locales/` |
| `frontend/src/styles/` | `tokens.css` (the z scale), `base.css`, `shell.css`, `light-mode.css`, per-module sheets |

## Commands

- Ids are the shared contract (File, Edit, View, Insert, Structure, Reaction, Arrange, Analysis, 3D, Window, Extensions, Help, title bar extras). Never invent a second id for an existing action.
- A command carries `label`, `group`, `description`, `when` (one line on when to use it) and `enabled()`; agents read these through `list_commands`, so write them for a reader who cannot see the window.
- A command that belongs to a later phase is registered with `enabled: () => false` until its phase lands.
- The window mirrors `commands.catalogue()` to `POST /api/commands/catalogue` and answers the `run_command` window tool; keep both in step when the registry changes.

## Invariants

- Build a panel once, patch the nodes that change. No `innerHTML` on a live container.
- z-index only from tokens; nothing floating outside `#overlay-root`.
- Every user-visible string through `t()`. No emoji, no em dash.

## Gate

- [ ] `cd frontend && npx tsc --noEmit` shows no new errors.
- [ ] The change was watched under 4x CPU and network throttling: no flash, no jump, focus kept.
- [ ] New strings have keys; new icons are inline currentColor SVG in `ui/icons.ts`.
