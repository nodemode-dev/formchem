---
name: three-d
description: "Uses FormChem's 0.10.0 3D tools: build_3d (a conformer from the 2D drawing with ETKDGv3 and MMFF94, MMFF94s or UFF, with the stereo check), conformers_3d (an ensemble in an energy window with populations), minimise_3d, scan_dihedral (a relaxed scan with its barrier), measure_3d (distance, angle, dihedral), open_3d_structure (PDB, mmCIF, SDF, MOL), extract_ligand and export_3d (MOL, SDF, PDB, XYZ), plus the 3D window commands for styles, surfaces and PNG or glTF. Use when the person asks an agent to make a structure 3D, find its conformers or lowest-energy shape, minimise it, scan a torsion, measure a bond length or angle, open a PDB or mmCIF file, pull a ligand out of a protein, or save 3D coordinates in FormChem, and to check that a 3D geometry kept the drawn stereo."
---

# Three-d

## Purpose

Turn drawn structures into 3D geometry FormChem stores in the drawing, work on that geometry, and open protein files, quoting every energy and measurement with the force field and engine version FormChem gives it. Hands back the fragment and conformer ids, the numbers as returned with their method, the stereo check, and what the person can see in the 3D View.

## Preconditions

`get_context` has been called (`session-and-connection`), and the structure is drawn (`drawing`, `edit-by-id`, `names-and-spectra`). `build_3d`, `conformers_3d`, `minimise_3d`, `open_3d_structure` and `extract_ligand` ask the person the first time; `scan_dihedral` only with `store: true`; `export_3d` only when it writes a file outside the temporary folder; `measure_3d` never asks.

## How 3D is held

A structure's 3D coordinates are its `conformers`, each with an id (`c...`), an energy in kcal/mol, a `method` (`ETKDG` when only embedded, `MMFF94`, `MMFF94s`, `UFF`, or `file` when read from a file) and `converged`; `conformer` names the shown one. Atoms are the fragment atom ids from `get_atoms`; a hydrogen is `a1:h0` (the first hydrogen of `a1`), an atom inside an expanded abbreviation `a5:x0`. Any later edit to the structure's atoms or bonds (element, charge, bond order, wedge, adding or deleting) removes its conformers in the same undo step; moves and colours keep them. So: finish editing, then build.

## Workflow 1: build and check

1. **Call `build_3d {object}`** (`object` may be left out when the drawing has one structure). ETKDGv3 with a fixed seed, then MMFF94 unless `method` says otherwise or `minimise: false`. One undo step.
2. **Read the stereo line.** The text says "all N stereo labels kept (a3 R, b2 E, ...)" or "stereo changed: lost ...". `report.stereo` has `expected`, `found`, `kept`, `lost`. Lost stereo means the 3D structure is not the drawn one: say so, do not use the geometry, and check the drawing's wedges with `stereo` or `get_atoms`.
3. **Read the rest.** The energy with its method and engine (`ETKDGv3+MMFF94 (rdkit 2025.09.3)`), the clash count, and the notes: `unspecified_stereo` (centres without wedges: one arbitrary isomer was built; tell the person), `enhanced_stereo` (the drawn member of an AND or OR group was built), `uff_fallback` (no MMFF94 parameters, UFF used: name it), `embed_retry`.
4. **Verify geometry when it matters** with `measure_3d {atoms: [a, b]}`: a C-O single bond reads about 1.42 Å, C-C about 1.53 Å, aromatic C-C about 1.39 Å. A value far off those means something is wrong with the structure, not with the ruler.

## Workflow 2: conformers, minimisation, scans

| Goal | Call | Notes |
| --- | --- | --- |
| Lowest-energy shape, ensemble | `conformers_3d {object, n?, window?, keep?, method?}` | defaults 50, 10 kcal/mol, 10 kept; one undo step; the lowest is shown. Quote relative energies and populations (Boltzmann at 298.15 K over the kept set only). Rotamers that differ only in hydrogens merge, so ethanol keeps one |
| Tighten a geometry | `minimise_3d {object, conformer?, method?}` | energy before and after, RMS gradient, `converged` (gradient at or below 0.01 kcal/mol/Å); builds first when there is no conformer |
| Rotational profile | `scan_dihedral {object, atoms: [four bonded in a row], start?, end?, step?}` | relaxed: the angle is held, the rest minimised; answers the minimum and the barrier. Reads only; `store: true` keeps one conformer per angle as one undo step |
| A distance, angle or dihedral | `measure_3d {object, atoms: [2 to 4], conformer?}` | Å with 3 decimals, degrees with 1; dihedrals signed -180 to 180 |

MMFF94 energies compare conformers of one structure under one force field. They are not heats of formation and do not compare across structures, compositions or force fields. Say that when a person compares them.

## Workflow 3: protein files and ligands

1. **Call `open_3d_structure {path}`** with an absolute `.pdb`, `.ent`, `.cif` or `.mmcif` path. One undo step: a 3D object (`o...`) over the file kept byte for byte, cartoon for a protein, ligands ball and stick, waters hidden, the primary ligand focused. Read the chains, ligand keys (`A:ATP:301`) and the reader's warnings and pass them on. An `.sdf` or `.mol` opens as structures whose conformers are the file's coordinates (method `file`).
2. **Call `extract_ligand {object?, ligand?}`** with a key or het code, or nothing for the primary ligand. The answer gives the new fragment id and its SMILES, and whether bond orders came "from the template table" (30 common ligands) or were "inferred from the geometry". Say which; an inferred ligand's SMILES needs the person's eye.
3. **Check it** like any structure (`visual-qa`): `get_structure` and `validate` on the new fragment.

## Workflow 4: export and show

- `export_3d {object, format, conformer?, output?}`: MOL (the shown conformer), SDF (default; every conformer, with energy and method data fields), PDB or XYZ, every hydrogen included. Without `output` the text comes back; with an absolute `output` it writes a new file and never overwrites.
- Styles, surfaces and pictures are window commands (`window-commands`): `view-3d` opens the 3D View on the selection, then `style-wire`, `style-stick`, `style-ballstick`, `style-spacefill`, `style-cartoon`, `surface-vdw`, `surface-sas`, `surface-ses`, `surface-esp`, `surface-none`; `insert-3d-view` places a 3D view on the page; `export-3d-png` and `export-gltf` save for the person (the agent gets no file). ESP is approximate, from empirical Gasteiger charges, and off for PDB models.
- `render` shows the page's 3D object as its stored picture, not a live view.

## Rules

- **Method and version travel with the number.** Every energy, barrier, population and measurement names its force field and engine version as FormChem gave them.
- **Stereo before geometry.** A build is usable only when its stereo line says every label was kept.
- **Build after editing.** An edit to atoms or bonds drops the conformers; rebuild rather than reuse numbers from before the edit.
- **No quantum claims.** FormChem has no xtb, CREST or other quantum method; do not describe a force-field energy as anything more.

## Gate

- [ ] Every build reported its stereo line, and a lost label stopped the work with the reason.
- [ ] Every energy, barrier and measurement was quoted from a tool answer with its method and engine version.
- [ ] Inferred ligand bond orders and unspecified stereocentres were passed on to the person.
- [ ] Each changing call was one undo step, and the handoff says what the person will see in the 3D View or on the page.

## Hands back

Fragment, conformer and 3D object ids; the energies, measurements, stereo check and warnings as returned; what was opened, extracted or exported and where.
