# FormChem drawing demo

A browser demo of the FormChem drawing window that runs with no install, no engine and no network. Open `demos/drawing/index.html` by double-clicking it (file://), or serve the folder with any static server.

## What it shows

The page runs FormChem's real window code: the SVG renderer (`frontend/src/canvas/render`), the canvas view, every drawing tool and the tool rail, the hover keys, the op engine with inverses (`frontend/src/engine/ops.ts`), the design tokens, shell styles, icons and themes. Chemistry the window can do on its own comes from `frontend/src/chem/`. It opens on aspirin.

1. Draw: bonds, chains, rings, atom labels, text, arrows, plus signs, brackets, orbitals, shapes, tables and TLC plates from the tool rail. Tool keys: V select, B bonds, C chain, R rings, A atom label, T text, W arrows, E eraser, H hand, Z zoom.
2. Hover keys: hover an atom and press N, O, S, P, F, I, L (chlorine), Shift+B (bromine), + or - for the charge, 1 to 9 for a carbon chain, Shift+3 to Shift+8 for a ring; hover a bond and press 1, 2, 3 for its order, W or H for a wedge.
3. Undo and Redo (Ctrl+Z and Shift+Ctrl+Z, or Cmd on a Mac), Delete, Select All, Zoom In, Zoom Out and Zoom to Fit (Ctrl+0).
4. Analysis: the Hill formula, average mass, elemental analysis and heavy-atom count of the page or the selection, computed in the window by `chem/formula.ts` and `averageMass` in `chem/stoich.ts` from standard atomic weights.
5. Export: SVG (with the drawing embedded, so FormChem can open it again) and PNG at 300 dpi, both through the window's own picture code. In a browser they download.
6. Light and dark themes, and a grid you can show or hide.

The status line shows the FormChem version, "Demo: no engine, no saving" and a link to the download page.

## Not in the demo

The engine and everything that needs it: SMILES and other identifiers (the window has no SMILES writer of its own, so the Analysis panel says so), exact mass, names, properties, structure checks, Clean Up Structure, file formats, the clipboard formats, saving and opening `.fchem` files, Home, menus, Preferences, the agents dock and extensions. The right-click menu offers the atom and bond edits the window makes on its own (element, charge, show carbon, delete, query and enhanced stereo groups).

## Rebuild

```sh
cd frontend
npm ci
npx vite build --config ../demos/drawing/vite.config.ts
```

The build writes `demos/drawing/index.html` and `demos/drawing/assets/` (one script, one stylesheet with the Arimo face inlined, about 1.1 MB). The config is IIFE with relative paths so file:// works. Dev server: `npx vite --config ../demos/drawing/vite.config.ts` (port 5231, host false). Type-check the demo sources with `npx tsc --noEmit -p ../demos/tsconfig.json`. The shims and the shared modules in `demos/shared/` are explained in `HASHOUT_LOG.md`.

`src/aspirin.json` was made once with the 0.12.0 engine (`agent_draw.structure_ops` on `CC(=O)Oc1ccccc1C(=O)O`) and is a plain FormChem document as `docs/FORMAT.md` describes.
