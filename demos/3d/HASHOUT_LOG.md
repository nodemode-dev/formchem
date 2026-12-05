# 3D demo HASHOUT_LOG

Reasons behind the 3D demo in `demos/3d/`, anchored by file. The shared build shims and the demo bar are explained in `../drawing/HASHOUT_LOG.md`.

## 1. Conformers baked at build time · demos/3d/src/structures.json

The demo cannot call the engine, so a script outside the repo drew each structure with `agent_draw.structure_ops`, ran `three_d.conformers.search` (30 embeddings, keep 3, RMSD 0.5 A, 10 kcal/mol window, the engine's default seed) and saved the fragment with its `conformers`, the conformer table and the method and engine strings from the search report. The file holds fragments in the document format, so the window's own `conformerMolblock` turns them into mol blocks with the hydrogens from `conformer.h`. The search runs on two threads and is not bit-for-bit repeatable between runs; the baked file is the record. Aspirin's two kept conformers have the same MMFF94 energy (18.91 kcal/mol, 50 % each) and differ by 1.08 A RMSD.

## 2. The window's viewer, not a new one · demos/3d/src/app.ts

`Scene3dViewer` (`ui/view3d-viewer.ts`) is the class the 3D View panel uses: styles, picks, measurement marks, surfaces, spin, background and PNG. `load3dmol` (`ui/view3d-lib.ts`) loads 3Dmol.js with a dynamic import, which the IIFE build inlines; the demo is the only one built with `with3dmol`. The demo does not mount `ui/view3d-panel.ts`, which is tied to a document, an engine client and the drawing's model3d object.

## 3. Surfaces in one colour · demos/3d/src/app.ts paintSurface

The 3D View colours surfaces by electrostatic potential with Gasteiger charges the engine computes on request. The demo passes no charges, so `setSurface` draws the uniform colour, and the panel says why. Baking charges would have been possible but would show a number the window cannot recompute after a change, so it was left out.

## 4. Measurements kept per structure · demos/3d/src/app.ts pick, paintMarks

Picks follow the 3D View's rule: two, three or four atoms make a distance, angle or dihedral with `measure` and `formatMeasure` from `chem/geom3d.ts`, named with `atomName` (element and running number). The list is a fixed set of twelve rows that are shown, hidden and given text in place, so adding or removing a measurement never rebuilds the list. Changing the conformer clears that structure's measurements, since the values belong to the old coordinates.

## 5. Spin and reduced motion · demos/3d/src/app.ts setSpin, syncSpin

As in the 3D View, the spin button is disabled and spin is stopped while `(prefers-reduced-motion: reduce)` matches, and the tooltip says why; the media query is watched, so a change at run time applies at once.

## 6. Reserved layout · demos/3d/src/3d.css

The three columns, the structure cards (fixed 76 px), the stage and the status chip have fixed sizes, and the stage is `contain: strict`, so loading 3Dmol.js, switching structures and drawing surfaces never moves anything around them. A "Loading the 3D viewer" line holds the stage until the library is ready; the page is revealed once the first structure is drawn, with a 1.5 s fallback.

## 7. What was checked

Headless Chromium from file:// with SwiftShader WebGL, every non-file request aborted and 4x CPU throttling, at 1400 by 900. Watched: the viewer ready in about 3.4 s (3Dmol.js parse under throttling); no page errors; the console showed only SwiftShader's ReadPixels performance notes, 3Dmol's note that it builds surfaces synchronously without its worker (as in the app), and one WebGL draw warning from SwiftShader while a surface is built; layout shift 0; a distance pick C9-C8 of 1.487 A; spacefill with a SAS surface; cholesterol conformer 2 at +1.28 kcal/mol and 9.6 %; a PNG of the view; the light theme; and, with reduced motion emulated, the spin button disabled with its reason. Element insertions outside the WebGL canvas were limited to the formula's `sub` elements, the conformer options when the structure changes, and the theme button's icon.
