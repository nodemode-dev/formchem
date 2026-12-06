# reactions demo HASHOUT_LOG

Reasons behind the reactions demo in `demos/reactions/`, anchored by file. The shared build shims, the document client, the demo bar and the canvas mount are explained in `../drawing/HASHOUT_LOG.md`.

## 1. One chained row instead of two rows · demos/reactions/src/scheme.json

Read as two reaction SMILES with salicylic acid and acetic anhydride both as reactants of step 2, `scheme.layout_steps` starts a second row for step 2 and, because salicylic acid is already placed in row 1, leaves a stray plus sign before acetic anhydride. With acetic anhydride as the reagent of step 2 (over the arrow, as a chemist writes it), step 2's reactants are a subset of step 1's products and the layout chains both steps on one row. Acetic anhydride is still a row of the stoichiometry grid, as a Reagent.

## 2. Conditions get a wrap width · demos/reactions/src/scheme.json

`docs/FORMAT.md` reads a text object's `x` as the left edge of its box. The engine's `scheme.layout_steps` puts the conditions' `x` at the arrow's middle and `chem/geometry.py text_box` treats `x` as the centre for centred text, so in the window the conditions start at the arrow's middle and run into the product. The baked conditions therefore carry `w` set to the arrow length with `x` at its tail, which centres them under the arrow in the renderer. The engine mismatch is noted for the integration step; the demo does not change engine files.

## 3. Mechanism arrows made at load · demos/reactions/src/mechanism.ts withMechanism

The arrows are built with the curved arrow tool's own helpers (`curvedArrow`, `anchorPoint`, `defaultSide` in `canvas/tools/curved.ts`) instead of being baked, so their geometry is the window's and their anchors (a lone pair, an atom, a bond) are real. The mechanism molecules are found as the named fragments that are in no reaction step; atoms are taken by their position in the SMILES (the phenol oxygen is atom 0 of `Oc1ccccc1C(=O)O`, the second carbonyl of `CC(=O)OC(C)=O` is atoms 4 and 6). The lone pairs on the phenol oxygen are set in the baked data so the attack arrow starts at a drawn pair. The C=O arrow spans half a bond, so it bends 220 degrees instead of the tool's 90 to stay readable. The arrows are part of the starting document, not an undo step.

## 4. The real stoichiometry panel · demos/reactions/src/app.ts

`mountStoichPanel`, `setStoichSource` and `setStoichScope` are used as `app.ts`, `app/documents.ts` and `app/canvas.ts` use them; `LocalDocumentClient` satisfies `StoichSource`. The open state is written before the panel mounts so it does not animate open after the first paint. Insert as table asks the engine to build the table, so the demo hides that one button with CSS. A title-bar button shows the grid again after its close button hides it.

## 5. Typed amounts · demos/reactions/src/scheme.json

Step data follow `docs/FORMAT.md` (`stoich.scale_mmol`, `limiting`, `product`, `isolated_mg`, `components`). Molecular weights are left to the window (`mwFrom` local), so the grid shows what the window computes on its own.

## 6. What was checked

Headless Chromium from file:// with every non-file request aborted, 4x CPU throttling, 1400 by 900. Watched: ready in 0.6 s; no console output or page errors; layout shift 0; step 1 at 1381 mg theoretical and 80.0 % yield; step 2 at 1801 mg and 84.9 %; typing 2762 mg of salicylic acid doubled every amount (3603 mg theoretical, 42.5 %) and Undo restored it; a marquee drag of the mechanism anhydride moved both anchored arrows (Undo Move). Rows are patched by component id; switching steps replaces the rows because the components differ, and the limiting and product menus rebuild their options.
