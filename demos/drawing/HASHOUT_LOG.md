# drawing demo HASHOUT_LOG

Reasons behind the drawing demo in `demos/drawing/` and the shared modules in `demos/shared/`, anchored by file. The reactions and 3D demos use the same shared modules and point here for them.

## 1. Build shims instead of source edits · demos/shared/vite-base.ts

The demos import `frontend/src` as it is. Build-time shims keep the window files untouched: `frontend/src/io/api.ts` resolves to `demos/shared/offline-api.ts`; the two `import.meta.glob` calls in `i18n/index.ts` become empty maps, so the demos are English only and the 6.5 MB of locales stay out; the `@font-face` rules in `styles/canvas.css` that point at `/fonts/` are removed, because a file:// page cannot reach the app's public folder; `@tauri-apps/*` resolves to a stub; and `3dmol` resolves to a stub that throws in every demo but the 3D one (`with3dmol`).

## 2. IIFE bundle and classic script tags · demos/shared/vite-base.ts

Chrome refuses module scripts and `crossorigin` stylesheets from file://. The build emits one IIFE script with dynamic imports inlined and a plain stylesheet, and a post plugin rewrites the HTML tags, as the FormDeck demo does. `modulePreload` is off since nothing is split. `emptyOutDir` is off and asset names are fixed, so a rebuild replaces `assets/demo.js` and `assets/demo.css` in place and never touches `src/`.

## 3. The engine client answers "no engine" at once · demos/shared/offline-api.ts

Every engine call in the window goes through `get`, `post`, `put`, `del`, `upload` or `request`. The stand-in keeps the same exports and rejects each call with an `ApiError` whose text says the demo has no engine. The window already handles an engine that is down, so its own paths run: the stoichiometry panel keeps the weights it computes itself, and engine commands are simply not registered, so the right-click menu lists only the edits the window makes on its own. No request leaves the page; the checks route every non-file URL to abort and none was attempted.

## 4. A document client in memory · demos/shared/local-client.ts LocalDocumentClient

`CanvasView` takes any `DocumentClient` (`engine/client-api.ts`). `LocalDocumentClient` builds transactions with `makeTransaction`, applies them with `applyTransaction`, merges typing bursts with `coalesce`, and undoes and redoes with `undoOf` and `redoOf`, all from `engine/ops.ts`, the same functions the engine mirror uses. It emits the same `DocEvent`s. `derived` is always null, so nothing waits for engine-derived values. `replace` swaps in a fresh document for Start again and clears the history.

## 5. Demo title bar and status line · demos/shared/chrome.ts mountDemoChrome

The bar reuses the shell classes (`fc-app`, `fc-titlebar`, `fc-title-tools`, `fc-status`) so tokens and themes apply unchanged. The FormChem version, "Demo: no engine, no saving" and the download link sit in the status line, quiet and always visible. The theme button switches between `studio` and `light` with `themes.ts setTheme` and ties the dark page (`canvas/dark-page.ts setDarkPage`) to the theme, so the light theme shows a white sheet. The page is revealed by `revealApp` only after the canvas has fitted the drawing, with a 1.5 s fallback, so the first visible frame is the final one.

## 6. Pre-paint theme script · demos/drawing/src/index.html

A trimmed copy of the app's pre-paint script sets the studio or light variables and the dark page attribute before the first paint, so a reload in the light theme never flashes dark. Only the two themes the demo switches between are carried.

## 7. Keys through the command registry · demos/shared/keys.ts, demos/shared/history.ts

Keys go through `commands.dispatch` exactly as `app.ts` does, after the canvas view's own capture-phase handler, so hover keys win over tool keys as in the app. Undo and Redo are registered with the app's combos (`Mod+Z`, `Shift+Mod+Z`, `Mod+Y`). Their buttons patch `disabled` and the tooltip in place; the tooltip names the step (`Undo Add ring (Ctrl+Z)`) and shows the platform's keys through `formatKeys`.

## 8. The canvas mount · demos/shared/canvas.ts mountDemoCanvas

The demos do not call `app/canvas.ts mountCanvas`, which registers every menu command and pulls in the find bar, rulers, 3D, xtb and other engine features. They build the same `CanvasView` with `createRenderer()` and `TOOLS`, mount the real tool rail and register only delete, select all, zoom and the rail's tool commands. The grid starts hidden in the demos (the app shows it) because at the fitted zoom it competes with a single molecule; the grid button shows it and remembers the choice. `fitContent` (demos/shared/fit.ts) fits the drawing and caps the zoom (220 percent for drawing, 160 for reactions) so a small molecule is not blown up to the full window.

## 9. The Analysis panel is the demo's own · demos/drawing/src/analysis.ts

The app's Analysis panel shows numbers only from engine-derived values. The demo panel uses the same markup and classes (`fc-ap-*`) and fills them from `documentCounts`, `hillRuns` and `averageMass`, which the window already uses for the status-bar formula and the stoichiometry grid. It names the method and version under the rows and says plainly that SMILES, exact mass, names and properties need the engine. Rows are built once; each refresh sets text in place, and only the formula value's `sub` elements are replaced when the formula changes.

## 10. Picture export without fonts · demos/drawing/src/app.ts exportSvg, exportPng

`app/picture.ts` embeds font subsets by fetching `/fonts/...`, which file:// cannot do, so the demo exports with `fonts: 'none'`; the SVG names Arimo and falls back to the system sans-serif when opened elsewhere. The SVG carries the drawing (`embedSource`), so the desktop app can open it as a drawing. Both files download through `app/save-file.ts`, which already downloads when it is not in the desktop app.

## 11. Baked document · demos/drawing/src/aspirin.json

The document was made once with the engine (`agent_draw.structure_ops` on the aspirin SMILES, then `ops.apply_ops`) by a script outside the repo and saved as JSON. It is a plain FormChem document; `model.validate` returned no errors. Start again clones it again.

## 12. What was checked

Headless Chromium opened `index.html` from file:// with every non-file request routed to abort, under 4x CPU throttling (`Emulation.setCPUThrottlingRate`), at 1400 by 900. Watched: the time to `app-ready` (0.4 s), console messages and page errors (none), the layout-shift total from a `PerformanceObserver` (0), and element insertions and removals outside the canvas SVG during a hover-key edit, undo, redo, a ring, a chain, both exports and both themes (only the formula's `sub` elements and the theme button's icon).
