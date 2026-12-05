---
name: family-integration
description: "FormChem's 0.12.0 family integration code: live structures and the shared structure library (services/live_structures.py, routers/structures.py, agent_library.py, app/live-structures.ts, ui/library-dialog.ts, the contract docs/LIVE_STRUCTURES.md), the agent token's one write path (core/window_key.py AGENT_WRITES), formchem edit-live, the formai:// deep link (tauri-plugin-deep-link, followDeepLinks, handleDeepLink), the file watch and its bar (services/file_watch.py, ui/file-changed-bar.ts), and accessibility (canvas/a11y: the key route, navigation, spoken atoms and bonds, the focus ring, element palettes; ui/a11y-announcer.ts, ui/structure-summary.ts, services/describe.py). Use when changing what a sibling Form app reads, the clipboard flavours of Copy as Live Structure, the library folder or library.json, a live drawing's Save, edit-live or the deep link, the file changed bar, a keyboard focus key, a spoken sentence, the Structure Summary, a functional group or ring name, or an element palette."
---

# Family integration

## Purpose

Change how FormChem works with the other Form apps and with assistive technology without breaking what they rely on: the Library folder and the live structure object stay readable by apps that never run FormChem code, a live drawing saves to its item and nothing else, the agent token writes nowhere but `/api/structures`, the keyboard route runs before the canvas's, every spoken sentence is a whole `t()` template, and switching palettes or showing the file bar never moves a node. Hands back the change, the checks that prove it and HASHOUT entries.

## Preconditions

`clean-room` loaded (the family and accessibility sections of the clean-room specifications, spec C 9.4). `docs/LIVE_STRUCTURES.md` read in full: it is the contract sibling apps code against, and when code disagrees with it, fix one of them in the same change and say which in the HASHOUT log.

## File map

| Path | Holds |
| --- | --- |
| `backend/app/services/live_structures.py` | `folder` (`FORMCHEM_DATA_DIR/Library`, not the recent-drawings `library.json`), `read_index`, `write_file`, `write_index` (atomic, index last), `add` (merges kinds for non-live, live always new), `prune` (`RECENT_CAP` 50 by `used`), `describe` (perceive, ids, `mass.average_mass`), `engine_pictures`, `live_object`, `adopt` (id kept, higher rev wins), `open_live`, `save_live`, `LINKS`, `links`, `open_request`, `edit_live` |
| `backend/app/routers/structures.py` | the contract routes plus `links`, the unkeyed `picture.svg/png`, `GET /api/files/watch` and `POST .../{reload or keep}`; `_guard` takes the window key or the agent token |
| `backend/app/core/window_key.py` | `AGENT_WRITES`, `agent_may_write`: the global guard lets a valid bearer token through on `/api/structures` and below only |
| `backend/app/services/file_watch.py`, `app/main.py` lifespan | the 1 s poll of open drawings' files, own saves recognised by `document.json` `modified`, `reload` (one undoable transaction), `keep` |
| `backend/app/services/agent_library.py` | `library_list`, `library_add`, `live_structure_object` in the agent module shape |
| `backend/app/cli.py`, `formchem`, `formchem.bat` | `edit-live` |
| `src-tauri/` (Cargo.toml, main.rs, tauri.conf.json, capabilities) | tauri-plugin-deep-link 2.6.3, the `formai` scheme, single-instance with `deep-link`, `register_all()` on Linux |
| `frontend/src/app/live-structures.ts` | `structuresApi`, `copyLiveStructure` (one `writeClipboard`), `starStructure`, `saveTemplateToLibrary`, `saveLive`, `liveActive`, `mountLiveDrops`, `deepLinkTarget`, `handleDeepLink`, `LIVE_MIME`, `WEB_LIVE_MIME` |
| `frontend/src/app.ts` `followDeepLinks`; `app/documents.ts` `DocumentHooks.save` | deep links in the main window only; closing a dirty live drawing saves its item |
| `frontend/src/ui/library-dialog.ts`, `ui/file-changed-bar.ts`, `styles/library.css` | the Structure Library (built once, tiles keyed by id, fixed 132 px rows); the bar inside `.fc-stage` |
| `frontend/src/canvas/a11y/` | `index.ts` (`prepareA11y` before `mountCanvas`, `mountA11y`), `controller.ts` (`installA11yKeys`, `CanvasA11y`, `relayCanvasPrompts`), `nav.ts`, `speech.ts`, `elements.ts`, `ring.ts`, `palette.ts`, `commands.ts` (`PALETTE_COMMAND_IDS`), `describe-api.ts` |
| `frontend/src/canvas/render/atom.ts` | `ELEMENT_PALETTES` (standard, high-contrast, colour-blind), `setElementPalette` |
| `frontend/src/ui/a11y-announcer.ts`, `ui/structure-summary.ts`, `styles/a11y.css` | the shared live regions; the summary dialog; focus ring, outlines, 24 px targets |
| `backend/app/services/describe.py`, `routers/describe.py` | `GROUPS` (42 SMARTS), `RING_NAMES` (51 skeletons), `functional_groups` (priority, claimed atoms), `ring_name`, `stereo`, `describe`; `POST /api/describe` |
| `docs/LIVE_STRUCTURES.md`, `LIVE-STRUCTURES.md`, `ACCESSIBILITY.md` | the contract; the person's pages. HASHOUT backend 256 to 264 and 276 to 278, frontend 277 to 295 and 300 |

## Laws

1. **The folder is the contract.** Every Library file is written through `core/files.write_atomic`, item files first and `library.json` last; deletes write the index first. Readers skip items whose files are missing. A field a sibling reads changes LIVE_STRUCTURES.md, `live_structures.py` and `live-structures.ts` together, and `format_version` rises only for a change an old reader would misread.
2. **The drawing inside is the structure.** Every item SVG and PNG carries the FormChem source in the carriers of FORMATS.md, whoever drew it (the window's pictures, or `engine_pictures` without a window). A picture without it is a bug, not a lighter item.
3. **A live drawing is ordinary.** Nothing is written into the drawing; the link lives in `LINKS` and the window's map. Save goes to `save_live` (rev + 1, `live-structure` broadcast), Save As stays an ordinary copy, closing calls the `DocumentHooks.save` hook. Revisions only rise: `adopt` keeps the higher rev.
4. **The agent token has one write path.** Only `/api/structures` and below; every other changing route still needs the window key. Widening `AGENT_WRITES` is a SECURITY.md change.
5. **The deep link only opens.** `deepLinkTarget` accepts `formai://formchem/edit?id=s[10]&from=...` and nothing else; other `formai` hosts pass on; only the `main` window listens. A link never carries a path, a command or a setting.
6. **The key route goes first.** `prepareA11y()` runs before `mountCanvas` so its capture listener precedes the view's; handled keys get `preventDefault` only (`stopImmediatePropagation` breaks the menu bar's Alt detection); Tab past the last atom leaves, so focus is never trapped. The focus is the view's keyboard cursor, not a second one.
7. **Speak whole sentences from fresh data.** Every spoken part is one `t()` template; derived values (hydrogens, CIP, aromaticity) only when `derived.rev` equals the client's and nothing is unconfirmed. One announcer for the window; the canvas's own region stays hidden and its prompts are relayed.
8. **Palettes patch fills.** The choice is read before the canvas exists (localStorage `formchem.elementPalette`); a switch bumps the measure epoch so only fills change. High contrast stays at 7:1 or more on white; the colour-blind palette keeps Okabe-Ito hues of 3:1 or more and leaves paler ones to the ink.
9. **Nothing moves.** The file bar is absolutely placed in the stage with a local z token; the library dialog patches tiles by id; the summary reserves its rows.

## Recipes

### A field or flavour a sibling reads

LIVE_STRUCTURES.md first, then `live_object` or `describe` and `LiveObject` or `LibraryItem` in `live-structures.ts`, then `copyLiveStructure`'s flavour list. Browsers accept custom clipboard types only with the `web ` prefix and drop `chemical/x-mdl-molfile`; keep the object in the HTML flavour's `data-formai-structure` too. Check `library.json` field by field against the contract with a scratch script, and the clipboard in Chromium under 4x throttling.

### A new way to open a live structure

Route it to `open_live` (engine) or `openLiveStructure` (window), never a second opener. Command-line paths go through `open_request` and post with the agent token like `edit_live`; a desktop path goes through the deep link plugin and `handleDeepLink`.

### A keyboard key or a spoken sentence

Keys live in `controller.ts` (`installA11yKeys` and the handlers); registry commands in `commands.ts` with a key the 312-command registry does not already use (check `GET /api/commands`, and macOS reserved combinations such as Option-Command-D). Sentences go in `speech.ts` or `structure-summary.ts` as whole templates; element names in `elements.ts`. Check with Playwright reading `.fc-announcer-polite`, and say in the notes that no real screen reader ran unless one did.

### A functional group or ring name

Write the SMARTS or skeleton for FormChem (`clean-room`); a group marks its core atoms with map numbers and sits in priority order in `GROUPS`; a ring goes through the same `_skeleton_key` as the table. Re-run the 25-molecule scratch check (aspirin acid and ester, caffeine urea and purine, L-alanine S) and update the counts in NOTICE.md and ACCESSIBILITY.md.

### An element palette

A map in `ELEMENT_PALETTES` with contrast ratios computed on white in a scratch script, the choice in `PALETTE_CHOICES`, the Preferences option in `ui/prefs/sections.ts`. Check 0 nodes added or removed per switch under 4x throttling.

## Checks

From `backend/` on a scratch engine and data folder: `edit_live` against an item (exit 0), an unknown id (exit 1) and an unreadable file (exit 2); curl `/api/structures` without a key 403, with the token 200, and the token on `/api/helm/parse` and `/api/structuresX` 403; an outside rewrite of an open `.fchem` shows the bar within about a second and an own save does not. In the built window under 4x CPU throttling: Copy as Live Structure, paste back, open from the Live tab and Save raises rev; the keyboard-only ethanol speaks every atom and Describe reads its formula; palette switches and the file bar give layout shift 0. `npx tsc --noEmit` clean.

## Gate

- [ ] LIVE_STRUCTURES.md, the engine and the window agree; `library.json` written by FormChem passes a field-by-field check.
- [ ] No route other than `/api/structures` accepts the agent token for writes; the deep link still opens only.
- [ ] Keys still route before the canvas, Tab still leaves, and every new sentence is one `t()` template.
- [ ] No node added or removed by a palette switch or the file bar; tiles patched by id.
- [ ] HASHOUT entries and the docs updated; NOTICE.md own-data counts still true.

## Hands back

The change, the check results, the HASHOUT entries and the commit list.
