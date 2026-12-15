---
name: menus
description: "FormChem's menus: the menu definitions built from the shared command ids, the in-window menu bar and popup menus with their height cap and scroll hint, native macOS menus through Tauri (the only menus on macOS), the full menu row on Android, context menus, and the family's menu overlap rules. Use when adding or moving a menu item, a submenu or a separator, when a menu overlaps the title bar or runs off screen, when a shortcut label is wrong, or when native and in-window menus disagree."
---

# Menus

## Purpose

One menu definition drives both the in-window menu bar and the native macOS menus, and every item is a command id from the registry, so a label, a shortcut or a disabled state is right everywhere at once.

## File map

| Path | Role |
| --- | --- |
| `frontend/src/app/menus.ts` | `buildMenus(extensionItems?, recentItems?)`: File, Edit, View, Insert, Structure, Reaction, Arrange, Analysis, 3D, Window, Extensions, Help as command ids |
| `frontend/src/ui/menu.ts` | `MenuBar` (from 0.7.0 with the More menus button, `fold`, `live`, `step`, `reveal`), `PopupMenu`, `menuCap` (height cap), `barFloor`, `moreHint` (scroll hint), `modalOpen`, `menuBarOpen` |
| `frontend/src/ui/titlebar.ts` | `fitMenuRow(bar, menus)`: a ResizeObserver on the title bar that applies `.is-tight` and then folds menus from the right so the row never reaches the document title |
| `frontend/src/ui/native-menu.ts` | `NativeMenus` (Tauri), `accelerator(combo)`, `wantsNativeMenus` (the `has-native-menus` class the boot script sets on macOS desktop), `ALWAYS_NATIVE` (Cut, Copy, Paste, Select All as system items) |
| `frontend/src/ui/context-menu.ts` | Context menus on the same popup |
| `frontend/src/canvas/context.ts` | The canvas right-click menus (atom, bond, selection, background); rows are command ids, and atom and bond rows register short-lived `canvas-menu:*` commands while the menu is open. Owned with the `canvas` sub-skill |
| `frontend/src/styles/menu.css` | Menu styles from tokens |

## Rules

- An item is a command id; its label, keys and enabled state come from the registry. A menu never runs code of its own.
- `preferences` is "Settings..." on macOS and "Preferences..." elsewhere, keys Mod+,.
- Open Recent is filled from the Home library; the Extensions menu from the extensions host (`ext:[id]:[command]`).
- Native menus on macOS desktop, always: the pre-paint boot adds `has-native-menus`, so no menu bar is drawn in any window there. On Linux and Windows the menu bar sits in FormChem's own titlebar (or its own row under the desktop's titlebar). On Android `fitMenuRow` is not used: every top-level menu stays in the row, which scrolls sideways when narrow.
- Menus render into `#overlay-root`, are capped to the space below the bar, and show the scroll hint when cut. They never cover the title bar row (the family menu overlap rules).
- Later-phase items are shown disabled rather than hidden, so the menus do not change shape between versions.
- The row never scrolls and never overlaps: menus that do not fit fold into More menus by toggling `.is-folded` on whole buttons (kept in the DOM with their width, never rebuilt), and folded menus open from the keyboard through More. Measure fitting from the title bar only, so the ResizeObserver cannot loop.
- An open bar menu owns Escape and the arrow keys: `canvas/view.ts` `ours()` returns false while `menuBarOpen()`.
- On macOS Cut, Copy, Paste and Select All are predefined system items always; Undo and Redo only while a text field has focus, because WebKit's own undo stack is not the drawing's history (`clipboard`).

## Gate

- [ ] The item appears in both the in-window bar and the native menu with the same label and shortcut.
- [ ] A long menu at a short window height scrolls with the hint and does not overlap the title bar.
- [ ] Keyboard: arrows, Enter and Escape work; focus returns where it was.
- [ ] At 980, 1180, 1280 and 1440 px, in English and German, with the Analysis panel open and closed, no shown menu button intersects the title or the tools, and Alt plus a folded menu's letter opens it inside More.
