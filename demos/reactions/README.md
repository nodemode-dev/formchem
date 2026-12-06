# FormChem reactions demo

A browser demo of FormChem's reaction drawing and stoichiometry that runs with no install, no engine and no network. Open `demos/reactions/index.html` by double-clicking it (file://), or serve the folder with any static server.

## What it shows

A prepared two-step synthesis of aspirin, drawn and computed by FormChem's real window code:

1. The scheme: phenol to salicylic acid (Kolbe-Schmitt: carbon dioxide over the arrow, "NaOH, 125 °C, 100 atm, then H3O+" under it), then salicylic acid to aspirin and acetic acid (acetic anhydride over the arrow, "H2SO4 (cat.), 85 °C" under it). Reaction arrows, plus signs, conditions and reagents are ordinary drawn objects you can move and edit.
2. A curved-arrow mechanism for the first event of step 2: one arrow from a lone pair on the phenol oxygen to a carbonyl carbon of acetic anhydride, one from the C=O bond to its oxygen. The arrows are anchored to the atoms and bond, so they follow when you move the molecules.
3. The stoichiometry grid (`frontend/src/ui/stoich-panel.ts` over `frontend/src/chem/stoich.ts`): pick a step with the menu or by clicking a structure or an arrow, then type a mass, volume, equivalents, density, concentration or purity; molecular weights from the window's formula code, mmol, theoretical yield and yield follow at once. Step 1 starts at 10 mmol of phenol, step 2 at 1381 mg of salicylic acid with 2 equivalents of acetic anhydride (1.08 g/mL), and both carry an isolated mass, so the yields read 80.0 % and 84.9 %.
4. Undo and Redo for every change, drawing tools, hover keys, the grid toggle, Start again, and light and dark themes.

The status line shows the FormChem version, "Demo: no engine, no saving" and a link to the download page.

## Not in the demo

The engine and what needs it: reaction perception and role assignment, balancing, atom mapping, reaction SMILES, RXN and RDF files, engine molecular weights, Insert as table (hidden here), saving and opening files, Home, menus and agents.

## Rebuild

```sh
cd frontend
npm ci
npx vite build --config ../demos/reactions/vite.config.ts
```

The build writes `demos/reactions/index.html` and `demos/reactions/assets/` (one script, one stylesheet, about 1.1 MB). Dev server: `npx vite --config ../demos/reactions/vite.config.ts` (port 5232, host false). The shared build shims and modules are described in `../drawing/HASHOUT_LOG.md`; the reactions-specific reasons are in `HASHOUT_LOG.md` here.
