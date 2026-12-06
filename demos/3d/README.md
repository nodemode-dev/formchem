# FormChem 3D demo

A browser demo of FormChem's 3D View that runs with no install, no engine and no network. Open `demos/3d/index.html` by double-clicking it (file://), or serve the folder with any static server. It needs WebGL.

## What it shows

Three prepared structures, aspirin, caffeine and cholesterol, with conformers that FormChem's engine made at build time and saved in the demo. The viewer is FormChem's own 3D code (`frontend/src/ui/view3d-viewer.ts` over 3Dmol.js, loaded as the window loads it), fed with mol blocks from `frontend/src/chem/conformer-mol.ts`.

1. Styles: ball and stick, stick, wire and spacefill.
2. Surfaces: VDW, SAS and SES, drawn in one colour.
3. Conformers: the lowest MMFF94 conformers kept by the engine's conformer search, with their energies (kcal/mol, relative to the lowest) and Boltzmann populations at 298 K. Cholesterol has three, aspirin two, caffeine one.
4. Measurements: choose Distance, Angle or Dihedral and click two, three or four atoms; values come from `frontend/src/chem/geom3d.ts` and are drawn in the scene and listed in the panel.
5. Spin, which is off and disabled when the system asks for reduced motion; Reset the view; save the view as PNG.
6. Formula and average mass from the window's formula code, the method and engine version of the conformers, light and dark themes.

The status line shows the FormChem version, "Demo: no engine, no saving" and a link to the download page.

## Not in the demo

Anything that needs the engine at run time: new conformers or a fresh conformer search, minimisation, dihedral scans, xtb and CREST, electrostatic potential colouring of surfaces (it needs partial charges from the engine), PDB and mmCIF files, ligands, glTF and structure file export, and placing the 3D View on a drawing.

## Rebuild

```sh
cd frontend
npm ci
npx vite build --config ../demos/3d/vite.config.ts
```

The build writes `demos/3d/index.html` and `demos/3d/assets/` (one script with 3Dmol.js inlined, one stylesheet, about 720 KB). Dev server: `npx vite --config ../demos/3d/vite.config.ts` (port 5233, host false). The shared build shims are described in `../drawing/HASHOUT_LOG.md`; the 3D reasons are in `HASHOUT_LOG.md` here.

`src/structures.json` holds, for each structure, the FormChem fragment with its conformers, the conformer table, the method (`ETKDGv3+MMFF94`) and the engine (`rdkit 2025.09.3`), made with the 0.12.0 engine's `three_d.conformers.search` (30 embeddings, up to 3 kept, 0.5 A RMSD, 10 kcal/mol window).
