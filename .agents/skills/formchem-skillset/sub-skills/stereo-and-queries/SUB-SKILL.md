---
name: stereo-and-queries
description: "FormChem's 0.6.0 stereo, query and analysis layer: enhanced stereo groups and the chiral flag into RDKit, the CIP stereo report, wedge assignment, the abbreviation library with contract and expand, explicit hydrogens, query atoms and bonds as one SMARTS-built query molecule, SMARTS in and out, substructure search, V3000 query molfiles with R-group blocks, Markush enumeration, properties with method labels, the structure check codes, the isotope pattern, the /api/analysis router, the four analysis MCP tools, and the window side (analysis-api.ts, chem-edits, chem-commands, the keyed marks layer, the dialogs, the check panel, the properties section and isotope plot). Use when a CIP label, stereo group, wedge, abbreviation, query, SMARTS, R-group, property, check issue or isotope peak is wrong, or a route, command, mark or check code is added."
---

# Stereo and queries

## Purpose

Keep the chemistry of 0.6.0 in one shape: the engine (RDKit) computes and proposes, the window commits one transaction per command, and every number carries its method. The doc is `docs/ANALYSIS.md`; the reasons are in `backend/HASHOUT_LOG.md` 78 to 98 and `frontend/HASHOUT_LOG.md` 133 to 148.

## File map

| Path | Role |
| --- | --- |
| `backend/app/services/chem/convert.py` | `_read_groups`, `apply_groups` (stereo groups and `chiral` into RDKit after perception), `groups_from_mol`, `_query_label` (query atoms and bare `*` are generics) |
| `chem/stereo.py` | `report` (centres, double bonds, axes, state, group label, CXSMILES), `regroup`, `groups_tx`, `preview`, `rewedge` (from the drawing, wanted CIP or 3D) |
| `chem/perceive.py` | `stereo_unknown`, `undefined_double_bond`, `not_ez_bonds` (cumulenes), the charged-atom valence rule |
| `chem/abbrev.py`, `chem/superatom.py` | 106 built-ins plus `abbreviations.json`; `match`, `PREFERRED`; `contract` and `expand` keeping ids |
| `chem/hydrogens.py` | `add_hydrogens`, `remove_hydrogens` |
| `chem/query.py`, `chem/search.py` | `query_mol`, `to_smarts`, `from_smarts`, `parse_atom_smarts`; `substructure` |
| `chem/v3000.py`, `chem/markush.py` | query molfile `write` and `read` (FormChem's own RGROUP reader); `member_attachments`, `enumerate_structures` |
| `chem/props.py`, `chem/check.py`, `chem/isotopes.py` | `compute` with `method` and `note`; `check` with `SEVERITY`, `FIX`, `SKIP`; `from_counts`, `pattern`, `parse_formula` |
| `backend/app/routers/analysis.py` | every `/api/analysis` route; `source` (stateless or `doc`), `finish` (`apply`), `_ids_of` |
| `backend/app/routers/mcp.py` | `t_properties`, `t_check_structure`, `t_stereo`, `t_substructure`, `_analysis_source` (lazy router import) |
| `frontend/src/engine/analysis-api.ts` | the only caller of `/api/analysis`; `sourceFor`, defensive readers |
| `frontend/src/app/chem-edits.ts`, `app/chem-commands.ts` | window-side op builders; `registerChemCommands`, `CHEM_MENU_ITEMS`, `chemContextItems` |
| `frontend/src/canvas/render/marks-layer.ts`, `marks-stereo.ts`, `marks-query.ts`, `canvas/marks-options.ts` | `ChemMarks` keyed layer and its view toggles |
| `frontend/src/ui/` | `periodic-grid`, `atom-list-dialog`, `rgroup-dialog`, `abbreviation-dialog`, `stereo-popover`, `query-menus`, `structure-check`, `analysis-properties`, `isotope-plot`, `markush-dialog` |
| `references/routes-and-codes.md` | the routes with their bodies and answers, the check codes by severity, the warning codes of each service. Open before adding a route, a code or a reader |

## Rules

- **Plain fields in the window, RDKit in the engine.** Atom lists, generic queries, query bonds and topology, stereo groups, the chiral flag and R-group definitions are field edits FORMAT defines: build them in `chem-edits.ts` and commit at once. Anything that needs perception (hydrogens, contract, expand, wedges, the check, properties, search, Markush, SMARTS) is an engine route that answers `tx: {label, ops}`.
- **One transaction per command.** The window commits the engine's ops once, across fragments, and only if every fragment record it sent is still current; otherwise it says the drawing changed. A route with `doc` and `apply: true` applies on the engine side instead. Never commit per fragment.
- **Groups go in after perception.** `apply_groups` runs after stereo perception so only real centres are grouped; anything that changes `stereo_groups` or `chiral` must stay in `derive.FRAGMENT_FIELDS` or cached CXSMILES goes stale.
- **Chiral flag 0 reads absolute.** A deliberate deviation from the clean-room spec (most files write 0 for enantiomers); do not "fix" it without the owner.
- **Ids survive contract and expand.** Expansion-internal ids are not live document ids (`_ids_of`); expand restores them unless they clash.
- **Every property names its method.** A new property row has `method` (the RDKit call) and `note` (in words), and the window's `PROPERTY_ROWS` gets a reserved width.
- **A fix names its repair.** A check issue names its repairing route in `fix`, or, when the repair is a fixed edit of the issue's own atoms, carries the transaction the Check Structure dialog commits (`check.hypervalent_fix`, 0.14.0); add the code to `SEVERITY` (and `FIX` if repairable) and to the window's row text.
- **Labels are read by the engine (0.14.0).** `abbrev.resolve` tries the library (221 entries, `abbrev_data.py`, residues with `[*:1]` and `[*:2]`) and then `services/chem/condensed.py` (CH2CH2OH, C(O)NHMe, reversed HOCH2; `empirical` keeps a molecular formula as text); `convert.to_mol` joins a label's bonds to its points in z then id order. User entries go through `abbrev.save_user` and `remove_user` (atomic) and the `/api/analysis/abbreviations` routes. Never let an unresolved alias change an element atom's chemistry.
- **Analysis values name their table (0.14.0).** Weights come from `data/atomic_weights.json` (CIAAW 2024) through `mass.weight_table`, the year in the method; adducts are `isotopes.ADDUCTS` (seven); patterns prune at 0.01 percent and merge by `resolution`; `props.GHOSE` names Crippen as its stand-in; axial M and P come from the drawn wedge (`perceive.axes`, depth read from the fragment's bond, not RDKit's cleared direction); polymer formulas from `ids.bracket_formulas` reach derived `polymer`; plain SMILES of a query is refused (`ids.query_refusal`). Reasons: `backend/HASHOUT_LOG.md` 291 to 303.
- **Marks are keyed.** New marks are specs in `marks-stereo.ts` or `marks-query.ts`, cached per fragment by `ChemMarks`; explicit fills, no CSS colours; never rebuild the layer.
- **Agents read through tools, change through commands.** Analysis tools stay read-only and outside `MUTATING`; a changing chemistry command is a window command agents reach with `run_command`.

## Known gaps (do not paper over)

Link nodes, variable attachment and haptic centroids are not built (PARITY decisions: each would be a new atom or bond kind in the file contract); CIP agrees with the published hard set for 91.6 percent of its labels (RDKit's labeller); axial M and P are not written to V3000 or CXSMILES; Expand Abbreviation takes the first point of a two-point label; SMARTS import draws aromatic rings as single bonds (fix: order 1.5 when both ends are aromatic); Markush `count` is before dedup and if-then; Export SMARTS copies in the desktop shell until 0.7.0.

## Gate

- [ ] `backend/venv/bin/python -m compileall -q backend/app` is clean; `cd frontend && npx tsc --noEmit` is clean.
- [ ] A scratch script outside the repo checks the AC5.3 CIP table (L-alanine S, meso-tartaric R and S, pentane-2,3,4-triol S, r, R) and ibuprofen properties (cLogP 3.07, TPSA 37.3) and isotopes (CH2Cl2 M+2 63.92, C6H5Br M+2 97.45).
- [ ] Contract then expand gives back the same atom ids and coordinates; each command added exactly one undo step.
- [ ] Under 4x CPU throttling a mark toggle or a property refresh patches nodes only (MutationObserver), and the properties section keeps its height.
