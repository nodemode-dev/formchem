---
name: clipboard
description: "FormChem's clipboard from 0.7.0: the native payload and paste plan (clip-data.ts extractClip, pastePlan with fresh ids and remapped references), text formats out and in (clip-formats.ts), the clipboard flavours and platform fallbacks (clip-system.ts), pictures with their drawing (clip-picture.ts), the controller with Copy, Cut, Paste, Copy As and Paste Special (clipboard.ts), Duplicate and File > Import on the same plan, the macOS system Edit items and the desktop clipboard access. Use when Copy or Paste loses something, a paste lands in the wrong place or with the wrong look, a flavour is missing on a platform, a keyboard shortcut does nothing on the canvas, or a new Copy As format is added."
---

# Clipboard

## Purpose

Copy and paste drawings between FormChem windows without losing anything, and with other programs in the forms they understand, on every platform's webview. The person's keyboard path must never hit a permission prompt.

## File map

| Path | Role |
| --- | --- |
| `frontend/src/app/clip-data.ts` | `extractClip(doc, page, selection)` (a mini document.json that passes `validate`, with style, expansions, media records, R-group definitions and reaction steps filtered to what was copied, `meta.clipboard`), `pastePlan(target, page, clip, {at, keepStyle, media, offset})` (translate, fresh ids, remap every reference, style difference into each object's `style`), `CLIP_MIME`, `CLIP_KIND` |
| `app/clip-formats.ts` | `clipText(clip, format)` through `POST /api/chem/export` (older routes only on 404 or 405); `parseClipText(text)`: native JSON, reaction text, everything `/api/chem/parse` reads, then SMARTS; `looksLikeName` |
| `app/clip-system.ts` | `writeClipboard(sync, rich, event)`, `readClipboard`, `flavoursOfTransfer`, `htmlFlavour`, `WEB_CLIP_MIME`, `HTML_SOURCE_ATTR` |
| `app/clip-picture.ts` | Copy as SVG and PNG through `picture.ts`; `sourceOfPicture` through `embedded-source.ts` (`formats-and-export`) |
| `app/clipboard.ts` | `mountClipboard`: the copy, cut and paste events (and `beforecopy`, `beforecut`, `beforepaste`), the commands `copy-*` and `paste-special`, `insert(clip, {label, keepStyle, spot, alsoSelect})` for File > Import |
| `ui/paste-special-dialog.ts`, `styles/clipboard.css` | Paste Special |
| `app/commands-shell.ts`, `app/menus.ts` | `cut`, `copy`, `paste` fall back to text fields, else call the canvas; Copy As and Paste Special in Edit |
| `ui/native-menu.ts` | `ALWAYS_NATIVE`: Cut, Copy, Paste and Select All are predefined system items on macOS |
| `src-tauri/src/main.rs` | `.enable_clipboard_access()` on every window (WebKitGTK and WebView2) |

## Rules

- **One payload.** The native clipboard form is document.json under `application/x-formchem+json`, the same payload pictures embed, so clipboard, pictures and File > Import paste through one reader and one plan.
- **Fresh ids, every reference remapped.** Bond ends, stereo groups, R-group members and attachments, caption targets, arrow anchors, bracket atoms, orbital atoms, table cells, stoichiometry, group children and reaction members. Expansions are reused when identical, kept when free, renamed otherwise. A picture whose bytes cannot be found is left out, never left pointing at nothing.
- **Keep the look.** Native data carries the source style; the plan writes the difference from the target's style into each pasted object's `style`. Text formats take the target's bond length and style.
- **Keyboard through events, menus through the API.** Keyboard copy and paste answer the DOM events, which carry every flavour without a prompt; the menu commands use `navigator.clipboard` (a click is a gesture). The capture keydown listener stops the app's own dispatch of Mod+C, X, V but never prevents the default.
- **Synchronous flavours first.** Write text/plain SMILES, text/html with the payload and the custom type into the copy event, then everything through one `ClipboardItem` whose values are promises, so WebKit keeps the user activation while the engine and renderer work. Keep only types `ClipboardItem.supports` accepts and retry with basic types.
- **The HTML picture is the real carrier.** Chromium re-encodes clipboard PNGs (the iTXt chunk is lost) and sanitises SVG (metadata and fonts dropped); the `data-formchem-source` attribute and the PNG data URL survive. Do not rely on PNG or SVG chunks on the clipboard.
- **Names are not read** (plan Q7): name-like text pastes as a text object with a note. Do not add name lookups through an outside service.
- **One undo step per paste**, the pasted items selected; Duplicate is `extractClip` plus `pastePlan` with a 10 pt offset.

## Adding a Copy As format

1. The engine must write it through `writers.export_fragments` (`formats-and-export`).
2. Add the `copy-[format]` command in `clipboard.ts` with its label through `t()` and an English description for agents, and the id in `app/menus.ts` Copy As.
3. Make `parseClipText` recognise it, or say in the description that it does not paste back.

## Gate

- [ ] Copy Taxol, paste into a new drawing: same canonical SMILES and CIP labels, one undo removes it.
- [ ] Each Copy As format reads back as text; each text format pastes; Copy as SVG and as PNG paste back as the drawing in Chromium.
- [ ] A structure copied from a 14.4 pt drawing into a 30 pt one keeps its size and line widths.
- [ ] No permission prompt on `Ctrl+V` in Chromium; WebKitGTK paste works with clipboard access on.
