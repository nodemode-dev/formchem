---
name: menus
description: "FormChem's menus: the menu definitions built from the shared command ids, the in-window menu bar and popup menus with their height cap and scroll hint, native macOS menus through Tauri with the Menus in Window toggle, context menus, and the family's menu overlap rules. Use when adding or moving a menu item, a submenu or a separator, when a menu overlaps the title bar or runs off screen, when a shortcut label is wrong, or when native and in-window menus disagree."
---

# Menus

## Purpose

One menu definition drives both the in-window menu bar and the native macOS menus, and every item is a command id from the registry, so a label, a shortcut or a disabled state is right everywhere at once.

## File map

| Path | Role |
| --- | --- |
| `frontend/src/app/menus.ts` | `buildMenus(extensionItems?, recentItems?)`: File, Edit, View, Insert, Structure, Reaction, Arrange, Analysis, 3D, Window, Extensions, Help as command ids |
| `frontend/src/ui/menu.ts` | `MenuBar`, `PopupMenu`, `menuCap` (height cap), `barFloor`, `moreHint` (scroll hint), `modalOpen` |
| `frontend/src/ui/native-menu.ts` | `NativeMenus` (Tauri), `accelerator(combo)`, `menusInWindow`, `setMenusInWindow`, `wantsNativeMenus` (macOS desktop only) |
| `frontend/src/ui/context-menu.ts` | Context menus on the same popup |
| `frontend/src/canvas/context.ts` | The canvas right-click menus (atom, bond, selection, background); rows are command ids, and atom and bond rows register short-lived `canvas-menu:*` commands while the menu is open. Owned with the `canvas` sub-skill |
| `frontend/src/styles/menu.css` | Menu styles from tokens |

## Rules

- An item is a command id; its label, keys and enabled state come from the registry. A menu never runs code of its own.
- `preferences` is "Settings..." on macOS and "Preferences..." elsewhere, keys Mod+,.
- Open Recent is filled from the Home library; the Extensions menu from the extensions host (`ext:[id]:[command]`).
- Native menus on macOS desktop unless `formchem.menusInWindow` is set; the pre-paint boot adds `has-native-menus` so the bar never appears and then vanishes.
- Menus render into `#overlay-root`, are capped to the space below the bar, and show the scroll hint when cut. They never cover the title bar row (the family menu overlap rules).
- Later-phase items are shown disabled rather than hidden, so the menus do not change shape between versions.

## Gate

- [ ] The item appears in both the in-window bar and the native menu with the same label and shortcut.
- [ ] A long menu at a short window height scrolls with the hint and does not overlap the title bar.
- [ ] Keyboard: arrows, Enter and Escape work; focus returns where it was.
