# Drawing demo credits

Every third-party piece the built files (`index.html`, `assets/demo.js`, `assets/demo.css`) include.

| Piece | Where | Version | Licence | Source |
| --- | --- | --- | --- | --- |
| Arimo (variable, upright) | inlined as a data URL in `assets/demo.css`; the canvas draws atom labels and text with it | as shipped in `frontend/public/fonts/` | SIL Open Font License 1.1 (`frontend/public/fonts/Arimo-OFL.txt`) | Google Fonts, by Steve Matteson |

Everything else in the bundle is FormChem's own window code (`frontend/src`), Apache-2.0, and the small demo modules in `demos/shared/` and `demos/drawing/src/`, Apache-2.0. The build adds a few lines of bundler runtime from Vite and Rolldown (MIT).

## Data

| In the demo | What | Made with | Licence |
| --- | --- | --- | --- |
| `src/aspirin.json` | Aspirin as a FormChem document, 2D layout | the FormChem 0.12.0 engine, which lays out SMILES with RDKit (BSD-3-Clause); RDKit itself is not in the demo | the structure is a fact; the file is part of FormChem, Apache-2.0 |
| Atomic weights in the Analysis panel | standard atomic weights | `WEIGHTS` in `frontend/src/chem/stoich.ts` | facts |
