# Reactions demo credits

Every third-party piece the built files (`index.html`, `assets/demo.js`, `assets/demo.css`) include.

| Piece | Where | Version | Licence | Source |
| --- | --- | --- | --- | --- |
| Arimo (variable, upright) | inlined as a data URL in `assets/demo.css`; the canvas draws atom labels, conditions and the mechanism title with it | as shipped in `frontend/public/fonts/` | SIL Open Font License 1.1 (`frontend/public/fonts/Arimo-OFL.txt`) | Google Fonts, by Steve Matteson |

Everything else in the bundle is FormChem's own window code (`frontend/src`), Apache-2.0, and the demo modules in `demos/shared/` and `demos/reactions/src/`, Apache-2.0. The build adds a few lines of bundler runtime from Vite and Rolldown (MIT).

## Data

| In the demo | What | Made with | Licence |
| --- | --- | --- | --- |
| `src/scheme.json` | the two-step scheme, the mechanism molecules, names, conditions and typed amounts | the FormChem 0.12.0 engine (`chem/io.py` reaction SMILES reader and `chem/scheme.py layout_steps`), which uses RDKit (BSD-3-Clause) for 2D coordinates; RDKit itself is not in the demo | structures and textbook conditions are facts; the file is part of FormChem, Apache-2.0 |
| Amounts and yields | illustrative bench quantities (10 mmol scale, 2 equivalents of acetic anhydride, isolated masses) chosen for the demo | typed into the step data | not measured results |
| Atomic weights in the grid | standard atomic weights | `WEIGHTS` in `frontend/src/chem/stoich.ts` | facts |
