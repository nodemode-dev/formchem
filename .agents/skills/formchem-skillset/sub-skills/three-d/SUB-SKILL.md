---
name: three-d
description: "FormChem's 0.10.0 3D code: the engine package services/three_d (molecule labels, forcefield, build, verify, conformers, minimise, scan, measure, export, structure, pdb, mmcif, molfile3d, ligand, readers, document, stale), routers/three_d.py, the stale-conformer rule in the store and in engine/stale.ts, the window's 3D View panel over a lazily loaded 3Dmol.js (view3d-lib, view3d-viewer, view3d-panel, dialogs, scan plot), the model3d page renderer and its snapshots, the glb writer and the 3D commands, and from 0.12.0 services/xtb (discovery, runner, jobs, parse, writeback) with routers/xtb.py, agent_xtb.py and the xtb dialogs. Use when adding a display style, a surface, a force field or method, an xtb or CREST option, a structure file reader, a 3D MCP tool or route, fixing a build that loses stereo, a conformer or scan result, a PDB summary or ligand, an xtb job that hangs or misreads output, a 3D object that flashes on the page, or the conformer drop after an edit."
---

# Three-d

## Purpose

Change FormChem's 3D without breaking its promises: every energy and measurement names its method and engine version, a build keeps the drawn stereo or says it did not, conformers never outlive the graph they were made for, a 3D object on the page never flashes, and nothing 3D loads at startup. Hands back the change, the checks that prove it and HASHOUT entries.

## Preconditions

`clean-room` loaded (the 3D sections of the clean-room specifications). Licence rule: permissive anywhere; LGPL only as a separate process the person installs (xtb and CREST are user-installed by path, plan question Q9's default; never bundle, download or link them); GPL and AGPL never (no Open Babel code); gemmi (MPL-2.0) is not vetted. Ligand templates are written for FormChem; the Chemical Component Dictionary is CC0 but nothing was copied from it.

## File map

| Path | Holds |
| --- | --- |
| `backend/app/services/three_d/__init__.py` | `METHODS`, `SEED`, `MAX_ITERS`, `GRADIENT`, `MAX_ATOMS`, `ThreeDError`, `method_of` |
| `three_d/molecule.py` | `prepare` (perceive, expand, AddHs), labels `a1`, `a1:h0`, `a5:x0`, `positions`, `record` |
| `three_d/forcefield.py`, `build.py`, `verify.py` | MMFF94, MMFF94s, UFF with the fallback; ETKDGv3 embedding; the CIP comparison and clashes |
| `three_d/conformers.py`, `minimise.py`, `scan.py`, `measure.py`, `export.py` | search with RMSD pruning and populations; minimisation to an RMS gradient; the relaxed scan; geometry and charges; MOL, SDF, PDB, XYZ |
| `three_d/structure.py`, `pdb.py`, `mmcif.py`, `molfile3d.py`, `ligand.py`, `readers.py`, `document.py` | the structure model and summary, the two readers, 3D SD records, ligand bond orders, opening and importing |
| `three_d/stale.py`, `services/store.py` `apply_now` | the graph signature and the conformer drop |
| `backend/app/routers/three_d.py` | every route, `commit`, `AgentCall`, `open_bytes` |
| `frontend/src/engine/three-api.ts`, `engine/stale.ts` | the only caller of the routes; the window's copy of the stale rule |
| `frontend/src/ui/view3d-lib.ts`, `view3d-viewer.ts`, `view3d-panel.ts`, `view3d-dialogs.ts`, `scan-plot.ts`, `structure3d-dialogs.ts`, `styles/view3d.css` | the lazy loader, the 3Dmol wrapper and camera mapping, the panel, the dialogs |
| `frontend/src/canvas/render/model3d.ts` | the page object (snapshot, or a placeholder) |
| `frontend/src/io/glb.ts`, `chem/elements3d.ts`, `chem/geom3d.ts`, `chem/conformer-mol.ts` | glTF writer, palette and radii, measurement maths, local molfile |
| `frontend/src/app/view3d-commands.ts`, `app/menus.ts` | `VIEW3D_COMMAND_IDS`, the commands, `DISPLAY_3D`, `SURFACE_3D` |
| `backend/app/services/xtb/` (0.12.0) | `__init__` (methods, levels, limits, settings keys), `solvents` (24 ALPB), `discovery` (`find`, `_locate`, `child_env`), `inputs` (start geometry in label order, `electrons_check`, argv), `runner` (`Process`, own process group, `stop_all`), `jobs` (one at a time, `_collect`, `_prune`), `parse`, `writeback` (`records`, `program`, `label`) |
| `routers/xtb.py`, `services/agent_xtb.py`, `frontend/src/app/xtb-commands.ts`, `ui/xtb-dialog.ts`, `ui/prefs/xtb.ts` | the xtb routes and `_applier` over `three_d.commit`; the two tools; the client and commands; the dialogs; the Preferences rows |
| `docs/3D.md`, `docs/FORMAT.md` | the reference; `conformers` (with the xtb `program` record), `conformer` and `model3d`. HASHOUT backend 199 to 222 and 270 to 275, frontend 222 to 244, 298 and 299 |

## Laws

1. **Method and version on every number.** Answers carry `engine` and `method`; conformers store `method` and `energy`. A new method names itself; never relabel a force-field energy as anything else.
2. **Stereo is verified, not assumed.** A new embedding or minimisation path runs `verify.stereo` and reports `kept` and `lost`.
3. **One transaction per command, computed off the lock.** Snapshot, compute in `asyncio.to_thread`, check the graph signature, then `commit`. MCP tools call the route functions with `AgentCall`, never a copy of their ops.
4. **One stale rule, twice.** `stale.py` and `stale.ts` list the same fields in the same order, and FORMAT.md lists them too; a change edits all three.
5. **Nothing 3D at startup.** 3Dmol.js is reached only through `load3dmol`'s dynamic import, and the panel and its CSS are a lazy chunk. A static import of either is a regression.
6. **No flash on the page.** A snapshot write keeps the old image until the new media has loaded, replaces `snapshot`, `camera` and `display` in one coalesced transaction and removes the old media entry.

## Recipes

### A display style or a surface

1. `display` and `surface.kind` are format enums: change FORMAT.md, `model.ts` and `model.py` together (`document-format`).
2. Viewer: `atomStyle` (style) or the surface call in `view3d-viewer.ts`; panel: `DISPLAYS` or `SURFACES`; commands: a `style(...)` or `surface(...)` entry and the id in `VIEW3D_COMMAND_IDS`, `DISPLAY_3D` or `SURFACE_3D`. The glTF radii follow the display (`scene` in `view3d-viewer.ts`): give the new style its radii there.
3. Strings through `t()` whole, then `./formchem i18n scan --write` for the keys.

### A force field or method

Add it to `METHODS` and `forcefield.setup` with its own fallback reason, to `FORCE_FIELDS` in `three-api.ts`, the panel's select, `_FF` in `mcp.py`, and `docs/3D.md`. An external program runs as a separate process found by a path the person sets, never bundled or linked, and its energy is stored under its own `method`, as xtb does (below).

### An xtb or CREST option (0.12.0)

1. Constants first: `xtb/__init__.py` (`METHODS`, `OPT_LEVELS`, limits) or `solvents.ALPB` (only solvents xtb documents).
2. `jobs.options` validates it (422 with the reason), `inputs.xtb_argv` or `crest_argv` passes it; never build a shell string, always an argv list.
3. Output: a new value is read in `parse.py` from the documented file layout and checked on a hand-written file under `/tmp`; it travels in the job's `conformers` table and, when it belongs with the geometry, in `writeback.program` (then FORMAT.md, `model.ts` `ConformerProgram` and `model.py` in one change).
4. Expose it: the dialog field in `xtb-dialog.ts` (built once; polling patches text only), the command `params` in `xtb-commands.ts`, the tool schema and `KEYS` in `agent_xtb.py`, `docs/3D.md` and `docs/AGENTS.md`.
5. Laws that stay: one job at a time; a failed job keeps its folder until it is forgotten; results map back by element order or the job fails (502); write-back goes through `three_d.commit` with the stale signature, so an edit mid-run fails the job instead of storing stale conformers. Check with a stand-in program on a temporary PATH (a script printing `xtb version X` and writing `xtbopt.xyz` and the log lines), never only with a real installation.

### A structure file reader

A parser returning `Structure` (with `summary` working on it), a `detect` rule and rows in `EXTENSIONS` and `MIMES`, `readers.read`, `document.MODEL_FORMATS` and `importers.MODELS_3D`, `package.EXT_BY_MIME`, the window's `OPEN_EXTENSIONS` and `STRUCTURE_ACCEPT`, and `routers/files.py` `SUFFIXES` so the desktop save accepts it. The bytes stay as media; never rewrite the file.

### A 3D MCP tool or route

Route first (window key on POST, `commit` with the label), then a `t_` handler through `_three_d`, a `TOOLS` entry, `MUTATING` or `_mutating`, `INSTRUCTIONS`, `WORKFLOW` and `GUIDE`, `./formchem agents sync`, and `docs/AGENTS.md` (`agents`).

## Checks

From `backend/` on a scratch engine: ethanol C-O after MMFF94 between 1.41 and 1.44 Å; paclitaxel builds with 11 of 11 labels kept and 0 clashes; a graph edit drops `conformers` in the same `tx` and undo restores them. In the built window under 4x CPU throttling: no 3D chunk before the first 3D View; a MutationObserver sees no placeholder or empty `href` while restyling a 3D object; glTF output passes the Khronos validator; `npx tsc --noEmit` clean.

## Gate

- [ ] Every new number carries method and engine version; builds still report the stereo check.
- [ ] `stale.py`, `stale.ts` and FORMAT.md agree; undo restores dropped conformers.
- [ ] The startup chunk loads no 3D code; the page shows no flash.
- [ ] No new dependency without a NOTICE.md row; no GPL code, no copied tables.
- [ ] HASHOUT entries and `docs/3D.md` updated; `./formchem agents sync --check` passes after an MCP change.

## Hands back

The change, the check results, the HASHOUT entries and the commit list.
