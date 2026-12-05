---
name: chemistry-engine
description: "FormChem's chemistry: the RDKit service in backend/app/services/chem (conversion from fragments, sanitising, valence, aromaticity, stereo and CIP, canonical SMILES, CXSMILES, InChI and InChIKey, Hill formula, masses, m/z, elemental analysis, isotope pattern, 2D clean-up and the scored layout: CoordGen and RDKit candidates, layout_score and layout_refine), the /api/chem routes, the derived cache broadcast after every transaction, and the window's local valence, ring and label rules in frontend/src/chem, and from 0.12.0 the HELM reader and writer in services/helm over data/helm_monomers.json. Use when a computed value is wrong, a warning or valence error appears or is missing, a structure reads upside down or loses atoms, a layout is crowded, crosses bonds or moves the wrong atoms, a HELM string is refused or a peptide will not copy as HELM, a monomer is added, or a new chemistry computation is added."
---

# Chemistry engine

## Purpose

Compute everything chemical in one place, from the drawing as the person drew it, without ever changing the drawing. The engine's RDKit service is the authority; the window's own TypeScript rules only fill the gap until the engine's answer for the current revision arrives.

## File map

| Path | Role |
| --- | --- |
| `backend/app/services/chem/__init__.py` | `ENGINE` (the RDKit version string, also the canonical-form version), `DEFAULT_BOND_LENGTH = 14.4`, `warning(code, text, atoms, bonds)`; importing it silences RDKit logging |
| `chem/convert.py` | The only way into RDKit: `to_mol(frag, expansions, expand)` returns a `Conversion` (unsanitised mol, atom and bond id maps, expanded abbreviations, warnings); `assign_stereo`; `from_mol(mol, bond_length, origin)` back to a fragment |
| `chem/perceive.py` | `prepare(frag)` (sanitised plus stereo; every other module starts here), `perceive(frag)` (implicit H, valence errors, aromatic rings, CIP, warnings), `allowed_valences`, `explicit_valence` |
| `chem/ids.py` | `smiles`, `cxsmiles`, `inchi` (standard only), `formula` (Hill, own writer), `component_formulas`, `identifiers(conv)` |
| `chem/mass.py` | `average_mass`, `exact_mass`, `mz` (charged only), `elemental_analysis`, `isotope_pattern`, `properties(conv)` |
| `chem/layout.py` | `depict(mol, reference)` (the scored candidates, returns the chosen Score), `compute_coords(frag, ids, bond_length, fixed)`, `clean(frag, ids)`, `restereo(frag, coords)` (wedge fixes after a move), `score_fragment` |
| `chem/layout_score.py`, `chem/layout_refine.py` (0.7.0) | `shape`, `evaluate`, `score_mol`, `Score` (hard terms close, cross, near, label; a soft tie-breaker; `crowded` atoms); `refine` (swing or mirror crowded acyclic branches) |
| `chem/io.py` | `detect`, `read_text`, `read_file`, `read_bytes` (`ParseResult` with fragments, objects, reaction, reactions, warnings, report); at most 1000 records per call. From 0.7.0 the formats table, writers, report items, CDXML and CDX through Indigo, RD files, CML and the stream reader belong to `formats-and-export` and `command-line` |
| `chem/abbrev.py` | 106 built-in abbreviations in six categories plus the person's `abbreviations.json`; `resolve`, `element_like`, `reversed_label`, `library`, `match` |
| `chem/derive.py` | `derive_fragment(frag, expansions, rev)`, `derive_document(doc, rev, only)`, `content_key`, an LRU cache of 2048 fragments |
| `backend/app/routers/chem.py` | `POST /api/chem/parse`, `/derive`, `/layout`, `/convert`, `/properties`; 422 for bad input, 413 over 20 MB of text, at most 5000 atoms |
| `backend/app/services/store.py` | `schedule_derive` and `_derive_loop`: after each transaction, derive in a thread on a deep copy and broadcast `{t: "derived", doc, rev, derived}` |
| `frontend/src/chem/` | Window-side rules: `elements.ts` (default valences, colours), `valence.ts` (implicit H, label text and side), `rings.ts` (smallest rings, double bond side), `label-text.ts`, `formula.ts` (`quickFormula`), `graph.ts` |
| `frontend/src/canvas/render/valence.ts`, `render/rings.ts` | The renderer's own fast implicit-H table and ring perception, used while drawing |
| `references/warning-codes.md` | Every warning code, the module that raises it and when. Open before adding or interpreting a warning |
| Reaction modules (0.5.0) | `chem/geometry.py`, `reactions.py`, `mapping.py`, `balance.py`, `stoich.py`, `rxnio.py`, `scheme.py`, `derive.reaction_checks` and `routers/reactions.py` belong to the `reactions` specialist; they reuse `convert.to_mol` and the rules here |
| HELM (0.12.0) | `data/helm_monomers.json` (55 monomers written for FormChem, each with `smiles`, `capped`, `attachments`, `source`); `services/helm/monomers.py` (`_monomer` checks every capped form at load, `inline`), `parser.py` (`parse`, positioned `HelmError`, limits), `assemble.py` (`Chem.molzip` over shared map numbers, exported as `build_molecule`), `writer.py` (`CUTS`, `_assign`, `_topology`, `write`), `__init__.py` (`read`, `from_mol` with the InChIKey read-back); `routers/helm.py`, `services/agent_helm.py`, `frontend/src/ui/helm-dialog.ts`, `app/helm-commands.ts`; `docs/HELM.md`; HASHOUT backend 265 to 269, frontend 296 and 297 |
| Analysis modules (0.6.0) | `chem/stereo.py`, `superatom.py`, `hydrogens.py`, `query.py`, `search.py`, `v3000.py`, `markush.py`, `props.py`, `check.py`, `isotopes.py` and `routers/analysis.py` belong to the `stereo-and-queries` specialist. Here they changed `convert.py` (stereo groups and the chiral flag after perception, query atoms and bare `*` as generics), `perceive.py` (`stereo_unknown`, `undefined_double_bond`, cumulenes skipped, charged atoms judged by the allowed list so Na+ is no valence error) and `derive.content_key` (`FRAGMENT_FIELDS`) |

## Rules

- **Never change the drawing.** Sanitising, kekulising, charge-separating nitro groups and expanding abbreviations happen on RDKit copies for identifiers and masses only. The person's atoms, bonds and wedges stay as drawn.
- **Derived is not document data.** Results go into the derived cache keyed by fragment id and document revision, broadcast after each transaction, and never into document.json or a package. The cache key covers chemistry fields and coordinates relative to the fragment's corner, so moving a whole fragment, recolouring or renaming never recomputes.
- **One converter.** Every computation enters RDKit through `convert.to_mol` (atoms and bonds in sorted id order, bond begin = `a`), so indices are stable between conversions and the wedge's narrow end is RDKit's begin atom. Do not build an `RWMol` anywhere else.
- **Coordinates and the y axis.** FormChem pages are points with y down; molblocks and RDKit conformers have y up. `to_mol` scales to a 1.5 unit median bond and negates y; `from_mol` scales back to the requested bond length, negates y and puts the top-left at `origin` (default 72, 72). A structure that imports upside down has lost one of those negations. Imports never keep foreign absolute positions.
- **Layout keeps its place.** `compute_coords` and `clean` fit the result back onto the old positions (rotation plus translation; `clean` may mirror), keep fixed atoms exactly, and return wedge swaps in `stereo` that the caller applies in the same transaction as the moves.
- **Layout is scored (0.7.0).** `depict` tries CoordGen, RDKit native with and without ring templates, native with sampled rotatable-bond flips (up to 150 atoms) and straightened copies, scores each with `layout_score.evaluate` (coordinates scaled to a median bond of 1; the label boxes follow the renderer's default journal style) and keeps the first, in that order, within 0.5 of the lowest total, so CoordGen stays the house style. `refine` then rotates crowded branches by 12, 24 or 36 degrees or mirrors them, keeping hinge angles of at least 60 degrees (45 at a four-connected hinge), every E/Z and every fixed atom; work is capped by a count of evaluations, never a clock, so results are deterministic. Above 300 atoms it is plain CoordGen; `score_fragment` is null above 600. Ring systems are never moved, so bridged polycycles such as morphine can still cross. Clean Up passes `reference` and takes the candidate nearest the drawing among those with the lowest hard penalty. A layout change must keep every CIP label and the canonical SMILES; check Taxol (score 10.14 to 0.68), erythromycin and vancomycin, and that benzene, aspirin and cholesterol stay byte-identical.
- **Warnings, not exceptions.** Sanitising never throws; problems become warnings naming atoms and bonds, valence problems become `valence_errors`, and any exception for a fragment becomes `engine_error` with empty values. Metals are never flagged.
- **Window guesses are temporary.** The window draws at once from its default-valence table and ring perception, then uses `derived` only when `derived.rev` equals the client's `rev`. Do not add a third local implementation; extend the engine and let the derived cache carry it.
- **Libraries.** RDKit (BSD-3-Clause) and Indigo (Apache-2.0) are already in `NOTICE.md` and in `MODULES` of `backend/formchem_engine.py`; anything else needs a `NOTICE.md` row first. File formats come from public specifications and open implementations only (`clean-room`).

## Adding a computation

1. Compute it in a `chem/` module from a `Conversion` (from `perceive.prepare`), returning plain JSON values.
2. Add it to `derive.compute_fragment` if every fragment needs it after every edit; keep it out if it is slow, and expose it as a route instead.
3. A new derived field is a contract change: add it to the derived cache table in `docs/FORMAT.md` and to `DerivedFragment` in `model.ts` (`document-format`).
4. Time it: `derive_document` on a 250-atom fragment stays well under 100 ms warm.

## A HELM monomer or a new cut (0.12.0)

1. **Write the monomer yourself** from a textbook structure (`clean-room`): never copy a HELM monomer library, whose licence was never cleared. Give `smiles` with `[*:n]`, the `capped` form with each leaving group put back, `attachments` (R label to `H` or `OH`) and a `source` sentence; mirror-image D forms in full. The loader refuses the whole file when a capped form differs, so run `helm.monomers.library()` in the engine venv after the edit.
2. **Reading** needs nothing more; **writing** needs the piece to come out of `writer._cuts`. A new bond kind is a `CUTS` row (SMARTS, the two cut atoms, the leaving group each side) and, if it pairs labels unusually, a `PARTNER` entry; cut only bonds that are always between monomers.
3. **Round-trip check.** A scratch script under `/tmp` reads the HELM, writes it back and compares InChIKeys, for the new monomer and for oxytocin, ApU, a chain of all 20 L and 19 D residues, a head-to-tail cyclic peptide and the two lactam bridges. `from_mol` must never offer HELM that reads back differently.
4. Update the monomer table in `docs/HELM.md`, the tool description in `agent_helm.py` and the count in NOTICE.md's own-data line.

## Gate

- [ ] `backend/venv/bin/python -m compileall -q backend/app` is clean and `backend/formchem_engine.py --selfcheck` exits 0.
- [ ] A scratch script outside the repo checks known values: aspirin `CC(=O)Oc1ccccc1C(=O)O`, C9H8O4, 180.159, InChIKey BSYNRYMUTXBXSQ-UHFFFAOYSA-N; benzene drawn Kekule gives `c1ccccc1`; L-alanine drawn with a wedge keeps its CIP label after `clean`.
- [ ] A molfile read through `io.read_file` keeps its top atom at the top of the page.
- [ ] The drawing's ops are unchanged by any computation (compare document.json before and after).
