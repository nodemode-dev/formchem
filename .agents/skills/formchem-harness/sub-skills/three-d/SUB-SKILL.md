---
name: three-d
description: "Uses FormChem's 0.10.0 3D tools: build_3d (a conformer from the 2D drawing with ETKDGv3 and MMFF94, MMFF94s or UFF, with the stereo check), conformers_3d (an ensemble in an energy window with populations), minimise_3d, scan_dihedral (a relaxed scan with its barrier), measure_3d (distance, angle, dihedral), open_3d_structure (PDB, mmCIF, SDF, MOL), extract_ligand and export_3d (MOL, SDF, PDB, XYZ), the 0.12.0 xtb_optimise and crest_conformers (xtb and CREST when the person installed them), plus the 3D window commands for styles, surfaces and PNG or glTF. Use when the person asks an agent to make a structure 3D, find its conformers or lowest-energy shape, minimise it, scan a torsion, measure a bond length or angle, open a PDB or mmCIF file, pull a ligand out of a protein, get a GFN2-xTB energy or a CREST ensemble, or save 3D coordinates in FormChem, and to check that a 3D geometry kept the drawn stereo."
---

# Three-d

## Purpose

Turn drawn structures into 3D geometry FormChem stores in the drawing, work on that geometry, and open protein files, quoting every energy and measurement with the force field and engine version FormChem gives it. Hands back the fragment and conformer ids, the numbers as returned with their method, the stereo check, and what the person can see in the 3D View.

## Preconditions

`get_context` has been called (`session-and-connection`), and the structure is drawn (`drawing`, `edit-by-id`, `names-and-spectra`). `build_3d`, `conformers_3d`, `minimise_3d`, `open_3d_structure` and `extract_ligand` ask the person the first time; `scan_dihedral` only with `store: true`; `export_3d` only when it writes a file outside the temporary folder; `measure_3d` never asks; `xtb_optimise` and `crest_conformers` ask the first time.

## How 3D is held

A structure's 3D coordinates are its `conformers`, each with an id (`c...`), an energy in kcal/mol, a `method` (`ETKDG` when only embedded, `MMFF94`, `MMFF94s`, `UFF`, `xtb` for an xtb or CREST result, or `file` when read from a file) and `converged`; an xtb conformer also carries `program` (name, version, method, solvent, charge, uhf, energy in hartree, gap); `conformer` names the shown one. Atoms are the fragment atom ids from `get_atoms`; a hydrogen is `a1:h0` (the first hydrogen of `a1`), an atom inside an expanded abbreviation `a5:x0`. Any later edit to the structure's atoms or bonds (element, charge, bond order, wedge, adding or deleting) removes its conformers in the same undo step; moves and colours keep them. So: finish editing, then build.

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

## Workflow 3a: xtb and CREST (0.12.0)

xtb and CREST are LGPL-3.0 programs FormChem never ships or downloads. They run only when the person has installed them (PATH, a conda environment, or the path in Preferences > 3D > Tight-Binding Programs).

1. **Call `xtb_optimise {object, method?, solvent?, charge?, uhf?, single_point?, level?, limit?}`**. `method` is `gfn2` (GFN2-xTB, default) or `gfnff`; `solvent` is `none` or an ALPB key (`water`, `methanol`, `acetonitrile`, `dmso`, `ch2cl2`, `chcl3`, `thf`, `toluene` and the rest of xtb's 24). Charge defaults to the drawn formal charges, `uhf` to the drawn radicals; a pair that cannot match the electron count is refused before anything runs, with the reason. A structure with no conformer is built first (ETKDGv3+MMFF94). The tool waits (default limit 600 s) and stores the result as the structure's only conformer, one undo step.
2. **Call `crest_conformers {object, method?, solvent?, ewin?, keep?, limit?}`** for an ensemble: window 6 kcal/mol, at most 20 kept by default, limit 3600 s. CREST can take minutes to hours on anything flexible; set `limit` to what the person will wait for. Conformers that lost the drawn stereo are dropped and the answer counts them.
3. **Quote the label.** Every answer names the program, version, method and solvent ("xtb 6.7.1, GFN2-xTB, ALPB (Water)"), the total energy in hartree and kcal/mol, the HOMO-LUMO gap and whether the optimisation converged. Pass all of it on.
4. **Not installed** is an answer, not a failure to retry: the tool says where to get the program (https://github.com/grimme-lab/xtb, https://github.com/crest-lab/crest). Tell the person; never suggest FormChem can download it. Fall back to `conformers_3d` and `minimise_3d` only if the person agrees, and say the energies are then MMFF94.

Tight-binding total energies are in hartree for one structure, charge and solvent model; compare them only between conformers or structures computed with the same method and solvent. An optimisation replaces the MMFF94 conformers, so earlier force-field numbers no longer belong to the drawing.

## Workflow 3: protein files and ligands

1. **Call `open_3d_structure {path}`** with an absolute `.pdb`, `.ent`, `.cif` or `.mmcif` path. One undo step: a 3D object (`o...`) over the file kept byte for byte, cartoon for a protein, ligands ball and stick, waters hidden, the primary ligand focused. Read the chains, ligand keys (`A:ATP:301`) and the reader's warnings and pass them on. An `.sdf` or `.mol` opens as structures whose conformers are the file's coordinates (method `file`).
2. **Call `extract_ligand {object?, ligand?}`** with a key or het code, or nothing for the primary ligand. The answer gives the new fragment id and its SMILES, and whether bond orders came "from the template table" (30 common ligands) or were "inferred from the geometry". Say which; an inferred ligand's SMILES needs the person's eye.
3. **Check it** like any structure (`visual-qa`): `get_structure` and `validate` on the new fragment.

## Workflow 3b: surfaces, terms, rotation, repair and PDB by id (0.14.0)

- `compute_surface {object, conformer?, probe?, solvent?, resolution?}`: van der Waals, solvent-accessible and solvent-excluded areas (Å²) and volumes (Å³), every hydrogen included; the SES area is an estimate and the answer says so. Reads only.
- `energy_terms_3d {object, conformer?, method?}`: MMFF94 split into stretch, bend, stretch-bend, out-of-plane, torsion, van der Waals and electrostatics, adding up to the total; UFF gives the total only. Reads only.
- `rotate_bond_3d {object, atoms, value?, angle?, side?}`: four atoms and `value` set a dihedral, two atoms and `angle` turn a bond; the smaller side moves, and a ring bond answers "Cannot rotate a ring bond." with nothing changed. One undo step.
- `repair_hydrogens_3d {object, conformer?}`: adds missing and removes extra hydrogens without moving a heavy atom. One undo step.
- `render_3d {object, width?, height?, transparent?, display?, surface?, labels?, hbonds?}`: a PNG drawn by the window's 3D View (needs the window); use it to check a 3D answer by eye.
- `fetch_pdb {id, format?}`: downloads an RCSB entry by its four-character id and opens it as a 3D object; the id leaves the machine, so it asks the person like any change. Prefer a file the person already has.
- Dihedrals read with the IUPAC sign from 0.14.0; numbers from 0.13.0 or before had the opposite sign.

## Workflow 4: export and show

- `export_3d {object, format, conformer?, output?}`: MOL (the shown conformer), SDF (default; every conformer, with energy and method data fields), PDB or XYZ, every hydrogen included. Without `output` the text comes back; with an absolute `output` it writes a new file and never overwrites.
- Styles, surfaces and pictures are window commands (`window-commands`): `view-3d` opens the 3D View on the selection, then `style-wire`, `style-stick`, `style-ballstick`, `style-spacefill`, `style-cartoon`, `surface-vdw`, `surface-sas`, `surface-ses`, `surface-esp`, `surface-none`; `insert-3d-view` places a 3D view on the page; `export-3d-png` and `export-gltf` save for the person (the agent gets no file). ESP is approximate, from empirical Gasteiger charges, and off for PDB models.
- `render` shows the page's 3D object as its stored picture, not a live view.

## Rules

- **Method and version travel with the number.** Every energy, barrier, population and measurement names its force field and engine version as FormChem gave them.
- **Stereo before geometry.** A build is usable only when its stereo line says every label was kept.
- **Build after editing.** An edit to atoms or bonds drops the conformers; rebuild rather than reuse numbers from before the edit.
- **No quantum claims beyond xtb.** A force-field energy is only that. xtb and CREST are semiempirical tight binding, run only on the person's own installation; FormChem has no DFT or other quantum method.

## Gate

- [ ] Every build reported its stereo line, and a lost label stopped the work with the reason.
- [ ] Every energy, barrier and measurement was quoted from a tool answer with its method and engine version.
- [ ] Inferred ligand bond orders and unspecified stereocentres were passed on to the person.
- [ ] Every xtb or CREST number carried its program label, and a missing program was reported with where to get it, not retried.
- [ ] Each changing call was one undo step, and the handoff says what the person will see in the 3D View or on the page.

## Hands back

Fragment, conformer and 3D object ids; the energies, measurements, stereo check and warnings as returned; what was opened, extracted or exported and where.
