---
name: canvas
description: "FormChem's 2D drawing canvas in frontend/src/canvas: the SVG renderer that patches nodes per transaction (bonds, wedges, labels, double bond placement, crossings, selection and hover marks, bundled Arimo and Tinos fonts), the drawing tools that commit one transaction per gesture (bond, chain, ring, label, text, eraser, select and lasso, hand, zoom, transforms), the hover hotkeys, the canvas view (viewport, zoom and pan, keyboard atom cursor), hit testing on model geometry, selection, the text editor, canvas context menus and the tool rail. Use when a structure renders wrong, the canvas flickers or rebuilds, a tool makes two undo steps, a click hits the wrong atom or bond, zoom or pan drifts, or a hover key or tool key is added or changed."
---

# Canvas

## Purpose

Let the person draw at the speed of thought while the document stays the only truth. The canvas reads the document mirror, draws it as SVG keyed by id, turns gestures into transactions and never keeps a second model of the drawing.

## File map

| Path | Role |
| --- | --- |
| `frontend/src/canvas/types.ts` | The canvas contract: `Hit`, `Selection` and `selectionKey(frag, id)` (`frag/id` for atoms and bonds, plain ids for objects), `Viewport {x, y, zoom}`, `RenderState`, `Renderer`, `ToolPointer`, `ToolContext`, `Tool`, `ToolDef` |
| `canvas/render/` | `createRenderer()`: `renderer.ts` (layers page, bonds, atoms, text, selection, hover, warnings, preview; `update`, `setViewport`, `labelBox`, `setPage`, `stats`), `bond.ts` (every bond kind, double bond side, wedge geometry, crossings), `atom.ts` and `label.ts` (labels, reversal, charges, lone pairs), `text.ts`, `overlay.ts`, `svg.ts` (`NodeSpec`, keyed `patchChildren`), `measure.ts` (cached text measuring, Arimo for Arial and Helvetica, Tinos for Times), its own `valence.ts`, `rings.ts`, `geom.ts` |
| `canvas/tools/` | `TOOLS`, `toolDef`, `elementTool(symbol)` in `index.ts`; `draft.ts` (`Draft`: a gesture's op list against a working copy), `common.ts` (`draftFor`, `previewDraft`, `commitDraft`), `build.ts` (bonds, chains, rings, Kekule fill), `edit.ts`, `hotkeys.ts` (`hoverKey`, `HOVER_KEY_MAP`, 600 ms two-letter window), `bond.ts`, `chain.ts`, `ring.ts`, `label.ts`, `eraser.ts`, `select.ts`, `transform.ts` (flip, rotate, scale, align, distribute, nudge), `view.ts` (hand and zoom) |
| `canvas/geom.ts` | Pure vectors, angles (`dirVec`, `angleOf`), snapping (15 degrees free, 30 relative), `bestDirection`, `largestGap` |
| `canvas/view.ts` | `CanvasView`: mounts the renderer, owns viewport, zoom and pan, pointer and key routing, hover, selection, the band, the keyboard atom cursor, `setClient`, at most one `renderer.update` per animation frame |
| `canvas/hit.ts`, `selection.ts` | Hit testing and region selection on model geometry; selection sets and helpers |
| `canvas/text-editor.ts`, `canvas/context.ts` | The in-place label and text editor; right-click menus for atom, bond, selection and background (`deleteSelectionOps`) |
| `frontend/src/ui/tool-rail.ts` | The tool rail, flyouts and tool commands (`tool-select` and the rest); from 0.5.0 also the arrow (W), symbol (P), bracket (K), shape (G), table, TLC, image and orbital (O) groups |
| Stereo and query marks (0.6.0) | `render/marks-layer.ts` (`ChemMarks`, one keyed layer cached per fragment; replaced `render/stereo.ts`), `marks-stereo.ts`, `marks-query.ts` and `canvas/marks-options.ts` belong to the `stereo-and-queries` specialist; the view toggles reach the renderer through `RenderDisplay.enhancedStereo`, `queryMarks` and `groupColours` |
| Drawn objects (0.5.0) | The object kind registry (`render/objects.ts` and one module per kind), `hit-objects.ts`, the annotation tools, `tools/handles.ts` and `app/object-commands.ts` belong to the `annotations` specialist; load it for anything that is not atoms, bonds, labels or text |
| `canvas/dark-page.ts` (0.7.0) | `darkPageOn`, `setDarkPage`, `onDarkPage`, `initDarkPage` (the zero-size defs svg with the `#fc-page-undark` colour matrices); state is `data-page-dark` on the root, set before first paint in `index.html`, key `formchem.darkPage` |
| `canvas/grid.ts`, `canvas/grid-layer.ts` (0.7.0) | Lattices, `docSpec` (read straight from `doc.style.grid`), the window default and snap state in localStorage, `snapStart`, `snapPoint`, `latticeDirections`, `snapRingCentre`; `GridLayer` and `planGrid` draw one svg inside the paper as page-sized paths (patterns only for dots and crosses) |
| `canvas/tools/scale.ts` (0.7.0) | `scaleSelection` (positions, sizes and, with Scale Labels on, per-object style overrides; residue-free), `scaleHandles`, `scaleHandleAt`, `scaleFromDrag`; the select tool's `scale` mode; the readout is one node patched by `view.setReadout` |
| `styles/canvas.css`, `styles/canvas-view.css`, `styles/tool-rail.css`, `public/fonts/` | Canvas styles, `@font-face` for the bundled fonts, the dark page filter (inside `@media screen`) |
| `references/hover-keys.md` | The hover and tool key map with routing rules. Open before adding or changing a key |

## Laws on the canvas

**Patch, never rebuild (the second binding law, zero DOM flash).** Ops are pure with structural sharing, so the renderer compares records by reference, finds the changed atoms and bonds, lays out only them and their neighbours, and patches each keyed `g` node attribute by attribute when its spec changed. No `innerHTML`, no clearing a layer, no rebuilding the SVG for one edit. A style or font change re-lays out a fragment and still patches only the differing nodes. Nothing runs while idle.

**One transaction per gesture.** A tool builds a `Draft` from `ctx.client.doc`, shows `draft.ops` through `client.preview` while the pointer moves, and commits once on up with `commitDraft`. Escape commits nothing. Streams of small changes (nudges, a two-letter element) carry a coalesce key instead of separate steps. A command is one transaction too. Preview-only objects (`o_preview_note`, `o_preview_marquee`) live in preview ops and are never committed.

**Hit testing works on the model.** `hit.ts` measures distance from the document point to atom centres and bond segments of the current page (atom radius max(0.3 bond lengths, 5 screen px), bond tolerance the drawn half width plus 3 screen px, label boxes from `renderer.labelBox`; atoms win over bonds; locked and hidden objects never hit). Never use `elementFromPoint`, event targets or SVG geometry queries.

**One viewport convention.** `screen = doc * zoom + (x, y)`, in CSS pixels from the top-left of the stage; `zoom` is screen pixels per point, and 100 percent is 96/72. The renderer applies it as one `translate(x y) scale(zoom)` on its root group. Any code that converts between document and screen points (`view.toDoc`, `view.toScreen`, a tool, a test) uses exactly this. `tools/view.ts` (`zoomAbout`, `HandTool`) was written against a different reading; check it matches before relying on it.

**Geometry rules.** Points, y down, angles counter-clockwise as seen; the default bond length is 14.4 pt and the chain angle 120 degrees. Free drags snap to 15 degrees, growth from a bonded atom to 30 degree steps; Alt is free.

**The dark page filters whole boxes (0.7.0).** WebKit ignores CSS filter functions on SVG children, so the dark page puts `invert(0.9) hue-rotate(180deg)` on `.fc-canvas-paper` and the whole `.fc-canvas-svg`, and the selection, hover, warning and preview layers live in the sibling unfiltered `svg.fc-canvas-marks` with the same transform. Never move a coloured mark back into the drawing svg, never put a filter function on an SVG child (pictures use the `#fc-page-undark` url filter), and never let an export read the live canvas (`formats-and-export`).

**Snapping and scaling (0.7.0).** Snapping keeps bond geometry on square grids and lands lattice atoms on isometric and hex grids at the bond length; `Alt` bypasses everywhere, `Shift` keeps its constraint meaning, scale corners and rotation never snap. Scaling is uniform from the corners only, one transaction on release, Escape cancels; Scale Up and Scale Down are exact inverses. Zoom never changes the drawing.

**The document is the state.** Selection and hover live in the view; everything else is read from `client.view` (the mirror with any preview applied). Implicit hydrogens and double bond sides come from local rules until `derived` for the current revision arrives (`chemistry-engine`).

## Gestures, labels and styles (0.14.0)

| Path | Role |
| --- | --- |
| `tools/build.ts` `BOND_KINDS`, `isFull`, `valenceRoom`, `isCrowded`, `RingSpec.shape`, `toggleKekule`, `ringThrough`; `tools/ring.ts` `circleRing`, `RING_DRAG_STEP`; `tools/bond.ts` `cycleOrder`; `tools/modes.ts` | quadruple, hollow, plain hashed and crossed bonds (no format change), clicks that stop at full valence with a hint, the crowded flag under 60 degrees, cyclopentadiene and chair rings, Mod+click circle, Shift+click Kekule, ring drag in 15 degree steps, double-click order cycling as one undo step, remembered Fixed Bond Length, Flip Keeps Wedges and Smart Guides |
| `tools/select.ts` `drillTarget`, `parentSelection`, `integralIn`, `schemeSelection`, `rotateDraft`, `smartGuides`, `joinAtoms`, `NUDGE`; `canvas/a11y/controller.ts` | drill-down, Escape up, integral groups, triple-click, the Alt+click pivot, guides for non-chemical drags, Join Atoms (`Shift+Mod+J`, since the dock keeps `Mod+J`), nudges 1, Alt 10, Shift 0.1 pt after a pointer click |
| `tools/hotkeys.ts` `setHoverPanels`, `onPendingElement`; `ui/atom-properties.ts`, `bond-properties.ts`, `periodic-grid.ts` `ELEMENT_TOOL_DEF`; `render/atom.ts` | hover `'`, `/`, `=` and Enter-with-nothing-hovered without importing a dialog; the pending element tip; atom numbers from `show_number` and `number` (the window writes `number` explicitly; the renderer passes no index) |
| `app/style-commands.ts` `applyStyleDraft`, `parseStyleFile`; `ui/style-dialog.ts`, `colour-picker.ts` | journal styles applied to a document (each fragment rescaled about its own centre) or a selection (`style` overrides), `.fcstyle` files, the emphasis red |
| `render/label.ts` `verticalSide`, `LabelModel.centred`; `render/bond.ts` `mitreHalves`, `wedgeCorner`; `render/text.ts`; `text-editor.ts` `openRuns`; `tools/label.ts` | vertical labels and the allene dot (style values), centred labels, butt caps with mitre kites capped at 2 x line width, cut wedge and bold ends, justified text, the normal override, the formatted editor for texts and captions (atom labels stay plain strings) |
| `tools/draft.ts` `moveAtoms`, `BULK_MOVE`; `render/renderer.ts` `SWEEP_AT` | one atoms op for 8 or more moved atoms and one crossing sweep past 48 dirty bonds (a 2,083-atom nudge went from 12.3 s to 0.8 s) |

Rules: a key added here goes into `references/hover-keys.md` and must not clash (Help > Keyboard Shortcuts lists conflicts, and the map is fixed by PARITY A-5.1.9); a new style value is a contract change in FORMAT.md, `model.ts` and `model.py` together. Reasons: `frontend/HASHOUT_LOG.md` 313 to 332 and 350.

## Adding a tool

1. Implement `Tool` in `canvas/tools/[name].ts` against `ToolContext` only; add a `ToolDef` to `TOOLS` with a canonical group (`select`, `bond`, `chain`, `ring`, `atom`, `text`, `eraser`, `hand`, `zoom`) and an icon the rail draws.
2. Use `draftFor`, `previewDraft`, `commitDraft`; give the transaction a short label the person reads in Undo.
3. Return false from `key` for anything the tool does not handle, so hover keys and tool keys keep working.
4. New user-visible strings through `t()`; new icons inline currentColor SVG.

## Gate

- [ ] `cd frontend && npx tsc --noEmit` is clean.
- [ ] Watched in the running window under 4x CPU throttling: one edit changes only its own nodes (a MutationObserver or `renderer.stats().patched` shows a handful, not the canvas), no flicker, no layout jump.
- [ ] Each gesture, hover key and command added exactly one undo step; Escape mid-gesture added none.
- [ ] Hits land on the right atom and bond at 25, 100 and 800 percent zoom; zooming with the wheel keeps the point under the pointer.
