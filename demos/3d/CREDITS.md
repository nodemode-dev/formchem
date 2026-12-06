# 3D demo credits

Every third-party piece the built files (`index.html`, `assets/demo.js`, `assets/demo.css`) include.

| Piece | Where | Version | Licence | Source |
| --- | --- | --- | --- | --- |
| 3Dmol.js (`build/3Dmol.es6-min.js`) | inlined in `assets/demo.js`; draws the molecules, surfaces and labels | 3.0.0 | BSD-3-Clause, Copyright (c) 2014, University of Pittsburgh and contributors | https://github.com/3dmol/3Dmol.js, `frontend/node_modules/3dmol/LICENSE` |
| GLmol, inside 3Dmol.js | part of 3Dmol.js | 0.47 | dual MIT or LGPL-3.0; used under MIT | (C) 2011-2012 biochem_fan, as listed in the 3Dmol.js LICENSE |
| Three.js code, inside 3Dmol.js | part of 3Dmol.js | as included by 3Dmol.js | MIT, Copyright (c) 2010-2012 three.js Authors | https://github.com/mrdoob/three.js |
| jQuery code, inside 3Dmol.js | part of 3Dmol.js | as included by 3Dmol.js | MIT, Copyright (c) 2011 John Resig | http://jquery.org/ |
| pako, inside 3Dmol.js | part of 3Dmol.js | 2.2.0 in `frontend/node_modules` | MIT and Zlib | https://github.com/nodeca/pako |
| netcdfjs, inside 3Dmol.js | part of 3Dmol.js | 3.0.0 in `frontend/node_modules` | MIT | https://github.com/cheminfo/netcdfjs |
| iobuffer, inside 3Dmol.js | part of 3Dmol.js | 5.4.0 in `frontend/node_modules` | MIT | https://github.com/image-js/iobuffer |
| UPNG.js, inside 3Dmol.js | part of 3Dmol.js | 2.1.0 in `frontend/node_modules` | MIT | https://github.com/photopea/UPNG.js |

3Dmol.js 3.0.0 is already a dependency of FormChem and is listed in `NOTICE.md`. Its minified build also carries shader code its comments attribute to Mol* (MIT) and Rendu (MIT). The demo calls none of 3Dmol's download functions (RCSB, PubChem); with the network blocked no request was made.

Everything else in the bundle is FormChem's own window code (`frontend/src`), Apache-2.0, and the demo modules in `demos/shared/` and `demos/3d/src/`, Apache-2.0. The build adds a few lines of bundler runtime from Vite and Rolldown (MIT). The 3D demo inlines no font; it uses the system interface font.

## Data

| In the demo | What | Made with | Licence |
| --- | --- | --- | --- |
| `src/structures.json` | aspirin, caffeine and cholesterol as FormChem fragments with 3D conformers, energies and populations | the FormChem 0.12.0 engine (`three_d.conformers.search`), which uses RDKit 2025.09.3 (BSD-3-Clause) for ETKDGv3 embedding and MMFF94; RDKit itself is not in the demo | structures and computed coordinates are facts; the file is part of FormChem, Apache-2.0 |
| Atomic weights | standard atomic weights | `WEIGHTS` in `frontend/src/chem/stoich.ts` | facts |
