---
name: annotations
description: "FormChem's drawn objects beyond structures: the object kind registry in frontend/src/canvas/render (objects.ts, paint.ts, anchors.ts, arrow.ts, bracket.ts, shape.ts, line.ts, table.ts, tlc.ts, orbital.ts, image.ts, caption.ts, group.ts, bounds.ts), drawn-outline hit testing (canvas/hit-objects.ts), the annotation tools and handles in canvas/tools, captions and their x, y cache, z-order and groups (app/object-commands.ts), the template library (backend services/templates.py, data/templates, ui/template-dialog.ts, template-thumb.ts, home-templates.ts) and media upload and serving. Use when an arrow, bracket, shape, table, TLC plate, orbital, picture or caption draws, hits or moves wrong, an anchored arrow does not follow its atom, a z-order change flashes, a template is added, or a new object kind is built."
---

# Annotations

## Purpose

Draw every non-chemistry object from the document alone, patch it like a bond, and edit it with one transaction per gesture. Hands back a kind, tool or template change that keeps the zero-flash rule and the format contract.

## Preconditions

`canvas` holds the renderer, view and tool laws this builds on; `document-format` holds the object fields (FORMAT.md, Text, captions and the other kinds). Read both first.

## File map

| Path | Role |
| --- | --- |
| `canvas/render/objects.ts` | `OBJECT_KINDS` (kind to `{ view, deps?, derived? }`), `ObjectCtx`, `ObjectView {specs, box}`, `docChem`, `docCtx`, `objectView`, `objectDeps` |
| `canvas/render/paint.ts`, `svg.ts` | shared stroke, fill, gradient, rotation and label helpers; `NodeSpec.kids` for nested gradients and clip paths |
| `canvas/render/anchors.ts`, `arrow.ts` | anchor points (atom, lone pair, bond, between), anchored ends trimmed 0.15 bond lengths; one curve model for all 15 arrow types and 6 head kinds |
| `canvas/render/` kind modules | `plus.ts`, `bracket.ts`, `shape.ts`, `line.ts`, `table.ts`, `tlc.ts`, `orbital.ts`, `image.ts` (`MediaCache`, `setMediaUrl`), `caption.ts`, `group.ts` |
| `canvas/render/bounds.ts`, `canvas/hit-objects.ts` | `objectBox(obj, doc)` without a renderer; `hitObject` and `objectDistance` by drawn outline |
| `canvas/render/renderer.ts` | the `objects` layer between `page` and `bonds`; `inOrder` moves only nodes out of place on a z-order change |
| `canvas/tools/objects.ts` | `BoxTool` and the shared helpers (`snapEnd`, `boxFrom`, `fragmentAt`, `outermostGroup`, `ensureMediaMap`) |
| `canvas/tools/` | `arrow.ts`, `curved.ts`, `plus.ts`, `bracket.ts`, `shape.ts`, `line.ts`, `table.ts`, `tlc.ts`, `orbital.ts`, `image.ts` (`uploadMedia`, `setMediaUploader`, `placeImage`), `caption.ts`, `handles.ts` (`objectHandles`, `dragHandle`), `transform.ts` (captions mapped last) |
| `frontend/src/app/object-commands.ts` | `objectCommandDefs`: z-order per container, group, ungroup, `alignObjects`, `distributeObjects` |
| `backend/app/services/templates.py`, `routers/templates.py`, `backend/app/data/templates/*.json` | the library: `catalogue`, `listing`, `fragment(id, bond_length)` with fresh ids; format in `docs/TEMPLATES.md` |
| `frontend/src/ui/template-dialog.ts`, `template-thumb.ts`, `home-templates.ts`, `styles/templates.css` | Insert > Template, the SVG thumbnails, the Home section |
| `backend/app/routers/documents.py` media routes, `services/store.py` `add_media`, `services/package.py` `sniff_image` | picture bytes held by the session until the window's transaction lists them |

## Laws

- **A kind is a registry entry, not a branch in the renderer.** A new kind adds a module with a pure `view(obj, ctx)` returning keyed specs and a box, plus `deps` for what else it reads (an anchored arrow lists its fragments, a caption its target). The renderer re-lays out on a change of the object, the style, the font epoch or the deps, and patches.
- **Bounds and hits come from the drawing.** Tools, Arrange and hit testing use `objectBox` and `hitObject`, never a second geometry estimate; the old one read an arrow's bend in degrees as a length.
- **One gesture, one transaction, one id.** A tool previews with a stable object id per gesture and commits once; an image commits only after the upload answered; Escape commits nothing.
- **Captions follow their target.** With `target` and `offset` the caption is placed from the target's drawn box; `x`, `y` are a cache that `transform.ts` refreshes in the same transaction when the target moves, and moving the caption rewrites `offset`.
- **Z-order is per container.** Page order and a group's `children` move separately with `move` ops computed on a working copy; a group's members are in no page order and are removed with the group.
- **Templates and glassware are original data.** Nothing from another product's library (`clean-room`); fresh ids on every insert, fragments scaled to the drawing's bond length, shapes kept at size.
- **The template library holds whole molecules only (the owner's rule, 0.14.0).** `data/templates/*.json` is starter molecule structures and whole real molecules, not single parts: no protecting group, linkage, bare skeleton or generic projection (groups belong in `services/chem/abbrev_data.py`, glassware in `data/templates/glassware/`, which `templates._files` never globs). Every entry carries its `inchikey`, checked against the compound's published record and against the key the engine builds (Haworth and Fischer drawings: the connectivity layer plus each substituent's side). Keep an existing id when the compound stays.
- **Media is two steps.** POST stores bytes and returns the record; the window's one transaction lists `media[id]` and adds the image; the package writes only listed ids.

## Templates, pages and objects (0.14.0)

| Path | Role |
| --- | --- |
| `services/templates.py` `glassware_catalogue`, `_catalogues`; `routers/templates.py` `/api/glassware` | one cached catalogue per kind; `ui/glassware-dialog.ts` reuses the template cards |
| `canvas/tools/template.ts` `attachAtAtom`, `fuseOnBond`; `ui/template-dialog.ts` `armForCanvas` | the Template tool: anchors from the structure (the `*` atom or least connected atom; the first ring bond), mirrored to the emptier side, atoms within 0.25 bond lengths merged |
| `app/documents.ts` page edits; `canvas/view.ts` `pageBox`, `placeFurniture`; `ui/page-strip.ts`, `page-setup-dialog.ts`, `page-furniture.ts`; `app/page-commands.ts`; `styles/pages.css` | pages as single transactions (duplicate through `extractClip` and `pastePlan` for fresh ids), auto-grow both ways, the keyed page strip with a 30 px inset, headers and footers as HTML on the paper and `furnitureSvg` for print |
| `canvas/table-edit.ts`, `canvas/tools/tlc.ts`, `ui/object-style-dialog.ts`, `app/annotation-commands.ts` | cell editing with Tab and auto-grow in the text's own transaction; TLC drag, Alt duplicate, Shift resize, lane reorder and labels on the renderer's `tlcLayout`, `data.rf` on every edit; Object Style for stroke, fill, gradient, opacity, shadow, orbital fill and phase |
| `services/agent_pages.py` | `list_pages`, `add_page`, `delete_page`, `set_page`, `fit_page_to_drawing`, `list_objects` |

Gate additions: three pages after New and Duplicate with fresh ids and 0 strip rebuilds on page switches; auto-grow moves no atom; Tab past the last cell adds a row in one undo step; a TLC drag changes `data.rf`. PARITY Decisions to respect: no layers, no gel object, no pen tool, no linked images (A-2.6, A-2.3.9, A-7.4.1, A-2.3.11). Reasons: `frontend/HASHOUT_LOG.md` 311, 312, 333 to 338, `backend/HASHOUT_LOG.md` 288 to 290, 328.

## Procedure

1. For a drawing fault, build a scratch drawing outside the repo with one of each kind and open it in the built window served by the engine; watch it under 4x CPU throttling with a MutationObserver over `.fc-app`.
2. Change the kind module, then bounds or hits if the shape changed, then the tool.
3. A new field is a FORMAT.md, `model.ts` and `model.py` change together (`document-format`); a new tool needs a rail group, an inline currentColor icon in `ui/icons.ts` and its strings through `t()`.
4. Log the reason in `frontend/HASHOUT_LOG.md` (entries 108 to 124 and 127 hold the current ones).

## Gate

- [ ] `cd frontend && npx tsc --noEmit` is clean.
- [ ] Drawing, moving and deleting the object each add exactly one undo step; moving an anchored atom changes only that atom's label and the arrows anchored to it.
- [ ] A z-order command and a new object create or move only their own nodes (MutationObserver), and nothing flashes.
- [ ] A template inserted from the dialog and from Home is one undo step; a picture survives save, close and reopen.

## Hands back

The changed kind, tool or template files, the contract text if a field changed, and the gate results.

## Owned resources

None of its own: the object fields are in `docs/FORMAT.md` and the template format in `docs/TEMPLATES.md`.
