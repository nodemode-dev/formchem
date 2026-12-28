# FormChem analysis

How the engine handles stereochemistry, enhanced stereo, abbreviations, explicit hydrogens, query structures, R-groups and Markush structures, calculated properties, the structure check and the isotope pattern, built from 0.6.0. What a drawing stores (`stereo_groups`, `chiral`, `rgroups`, `Atom.query`, `Bond.query` and `topology`, `expansions`) is defined in [FORMAT.md](FORMAT.md), which wins over this page; this page describes the services behind the Structure, Query and Analysis commands and the agent tools, and their HTTP routes.

## Contents

- Where the code lives
- Stereochemistry
- Enhanced stereo
- Wedges
- Abbreviations
- Explicit hydrogens
- Queries
- R-groups and Markush structures
- Properties
- Structure check
- Isotope pattern
- HTTP API
- Agent tools
- The window
- Known limits

## Where the code lives

The engine code is in `backend/app/services/chem/`: `stereo.py` (stereo report, stereo groups, wedges), `convert.py` (stereo groups and the chiral flag into RDKit), `perceive.py` (CIP and stereo warnings), `abbrev.py` (the abbreviation library), `superatom.py` (contract and expand), `hydrogens.py`, `query.py` (query molecules and SMARTS), `search.py` (substructure search), `v3000.py` (query molfiles with R-group blocks), `markush.py`, `props.py`, `check.py` and `isotopes.py`. The routes are in `backend/app/routers/analysis.py`, the agent tools in `backend/app/routers/mcp.py`. The engine uses RDKit only; the reasons for each choice are in `backend/HASHOUT_LOG.md` entries 78 to 96.

## Stereochemistry

Stereo comes from the drawing: wedges, hashes and the 2D geometry of double bonds. CIP labels come from RDKit's new CIP labeller, so pseudo-asymmetric centres get `r` and `s`, and isotopes rank (a CHD centre is a stereocentre). Each unit has a `state`:

| State | Meaning |
| --- | --- |
| `defined` | a wedge or the geometry fixes the configuration |
| `undefined` | a stereocentre with no wedge, or a stereogenic double bond whose substituent lies on the bond's line |
| `unknown` | marked unknown on purpose with a wavy bond (or a crossed double bond) |

Labels: `R`, `S`, `r`, `s` on centres, `E`, `Z` on double bonds, `M`, `P` on axes when RDKit perceives them. Not perceived: allene axial chirality and atropisomers drawn as a hindered biaryl (see Known limits). The derived cache carries the same labels in `cip` after every change.

## Enhanced stereo

A fragment's `stereo_groups` are `abs`, `and` (a mixture of both configurations of the group, a racemate when it holds every centre) and `or` (one configuration, not known which), each `and` and `or` group with a number `n`. An `and` or `or` group without `n` takes the next free number. Only real stereocentres stay in a group: other atoms are dropped with `stereo_group_not_centre`, and an atom in two groups gives `stereo_group_overlap`.

The fragment's `chiral` flag:

| `chiral` | Chemistry |
| --- | --- |
| absent or `absolute` | every centre not in a group is absolute; `absolute` also sets the molfile chiral flag to 1 |
| `relative` | the centres in no group form one OR group with the next free number |
| `racemic` | the centres in no group form one AND group with the next free number |

The groups go into RDKit with the structure, so CXSMILES carries them (`C[C@H](N)[C@H](C)O |&1:1,3|`) and regrouping recomputes the derived cache. An OR or AND group of one centre writes the same CXSMILES for R and S, because it means either enantiomer. A V2000 or V3000 molfile with the chiral flag at 0 opens absolute, as RDKit reads it, because most programs and databases write 0 for single enantiomers.

## Wedges

Assign Wedges (`POST /api/analysis/wedges`) rewrites the wedge and hash marks of the chosen centres (all defined centres when none are named). The configuration comes from the drawing, from wanted labels (`cip: {atom: "R"}`, reached by flipping and relabelling, up to four rounds), or from 3D coordinates (`coords3d`). RDKit's `WedgeMolBonds` picks one bond per centre, preferring bonds outside rings, bonds to hydrogen and to terminal atoms; a wedge whose narrow end must move swaps its `a` and `b`. Hollow wedges stay hollow, wavy and crossed bonds are never touched. Warnings: `cip_unreachable` (a wanted label no flip reaches), `wedge_mismatch` (a centre that still disagrees after the rewrite).

## Abbreviations

The built-in library has 221 abbreviations in nine categories: alkyl (25), aryl (13), protecting group (59), silyl (13), sulfonyl (19), functional (51), amino acid residue (27), nucleobase (5) and ligand (9). Each is a SMILES with `*` at the attachment. The person's own go in `abbreviations.json` in the FormChem data folder, as a list of `{label, smiles, reversed?, category?, prefer?}` or a map of label to the same or to a SMILES string; the SMILES needs exactly one `*` with one bond. User entries win over built-ins, and `"prefer": "abbreviation"` makes a label that is also an element symbol read as the abbreviation. Ac, Pr, Np (on one carbon) and Ts are read as the group without it. The file is re-read when it changes; bad entries are listed in `user_errors`.

A label is read as its own element (`OH`, `HO`, `NH3+`), as a library entry or its reversed form (`CHO`, `OHC`), or as a condensed formula. Any other label (`Polymer`, `CHCl3`, `BF4-`) is text: it is left out of the formula and masses with an `unknown_label` warning. A label that a molfile gave as the alias of a real atom keeps that atom's element (`data.alias` on the atom).

Contract (`POST /api/analysis/contract`) turns a connected selection into one abbreviation atom. Without a label the substituent is matched against the library by canonical SMILES with stereo removed (preferring Pr, Bu, Ac, TBS, CO2H and Ms over their synonyms); more than one attachment bond needs a label. The selected atoms keep their ids inside the new expansion record, the crossing bonds keep theirs and point at the new atom, and a wedge that started inside is dropped (`stereo_dropped`). A typed label that differs from the library's match gives `label_mismatch`.

Expand (`POST /api/analysis/expand`) puts the stored atoms back, rotated so the attachment bond points at the neighbour and mirrored when that clashes less with the rest of the structure. A library label with no expansion record is expanded from its template at the fragment's bond length. Contract then expand returns every atom to the same place with the same id. In document mode the expansion record is deleted after its last use.

## Explicit hydrogens

Add (`POST /api/analysis/add-h`) places hydrogens at 0.8 bond lengths, each into the widest free gap around its atom. An element-like label (OH, NH2) is replaced by the atom and its hydrogens. When a centre's configuration would change, the new H bond becomes a hash or wedge with its narrow end on the centre; otherwise the reply warns `stereo_changed`. Remove (`POST /api/analysis/remove-h`) keeps a hydrogen with an isotope, charge, map number, query, label, radical, stereo mark or a bond order other than 1, and one that holds a centre's configuration (`hydrogens_kept`).

## Queries

A drawing is a query when its atoms or bonds carry query features (FORMAT, `Atom.query`, `Bond.query`, `Bond.topology`). The engine builds one RDKit query molecule from SMARTS primitives, used by substructure search, SMARTS export and the V3000 writer:

| Feature | SMARTS |
| --- | --- |
| a plain atom | its element only (no charge, H count or aromaticity unless asked) |
| `list` | `[#6,#7]` |
| `list` with `not` | `[!#6&!#7]` |
| `generic` A, AH, Q, QH | `!#1`, `*`, `!#6&!#1`, `!#6` |
| `generic` X, M | the halogens; every element outside the non-metals (B, Si, Ge, As, Sb and Te count as non-metals) |
| `ring_bonds` n | `x<n>` (4 means 4 or more) |
| `subst` n | `D<n>` (6 or more); -2 is the drawing's own count |
| `unsat` | `$(*=,#,:*)` |
| `h_min` n | `!H0` to `!H(n-1)` |
| `aromatic` | `a` or `A` |
| `smarts` | the stored SMARTS, as it is |
| bond `query` | `~` any, `-,=`, `-,:`, `=,:` |
| bond `topology` | `@` ring, `!@` chain |

Explicit hydrogens in a query fold into H counts. Chiral tags are kept, so a search with `chirality: true` tells L-alanine from D-alanine.

SMARTS export (`POST /api/analysis/smarts/export`) writes this molecule's SMARTS; R-group atoms become `*` (`smarts_rgroups`), stereo groups cannot be expressed (`smarts_stereo_groups`), abbreviations are expanded (`abbreviations_expanded`). SMARTS import (`POST /api/analysis/smarts/import`) draws a pattern as a query fragment: primitives that map become query fields, anything else (other recursive SMARTS, `R`, exact `H<n>`, valence) stays whole in `query.smarts` (`smarts_opaque`), and an implicit SMARTS bond becomes `single_or_aromatic` (`smarts_bond_simplified`).

Query molfiles: `POST /api/analysis/molfile` writes V3000 with query atom types (`[C,N]`, `NOT[C,N]`, `A`, `AH`, `Q`, `QH`, `X`, `XH`, `M`, `MH`), RBCNT, SUBST, UNSAT, HCOUNT, query bond types 5 to 8, TOPO, the stereo collections and RGROUP blocks. `POST /api/analysis/molfile/import` reads them back, R-group blocks included, which RDKit's own reader cannot. A field V3000 cannot carry gives one `v3000_query_lossy` warning naming the atoms.

## R-groups and Markush structures

An `R#` atom with `rgroup` n refers to the fragment's `rgroups["n"]`: its `members` (fragments drawn on the page), `occurrence` (`1`, `1-3`, `>0`, `<3`, or comma lists), `rest_h` (unfilled sites are hydrogen) and `if_then` (group n must be filled whenever this one is). A member attaches, in this order, at the atoms its definition's `attach` names, else at its atoms with `data.attach` 1 or 2, else at its attachment stubs (a `*` atom with no label and one bond, which stands for the R atom: its neighbour bonds to the scaffold), else at its first atom.

`POST /api/analysis/markush` enumerates the structures: members are joined to the scaffold, duplicates removed by canonical SMILES, and each structure listed with its SMILES, formula and the member chosen at each site. `count` is the combinatorial total before if-then filtering and deduplication. Over 100000 needs `force`; the list stops at `limit` (default 1000) with `enumeration_truncated`.

## Properties

`POST /api/analysis/properties` gives, per fragment, display `rows` with a `method` (the RDKit call) and a `note` (the method in words), the raw `values`, the Lipinski and Veber verdicts and the elemental analysis. Values are computed on the structure with abbreviations expanded and explicit hydrogens folded in; labels and R-groups count as dummy atoms (`incomplete`).

| Key | Label | Method | Unit, rounding |
| --- | --- | --- | --- |
| `formula` | Formula | Hill order, FormChem's writer | |
| `mw` | Molecular weight | standard atomic weights | g/mol, 2 |
| `exact_mass` | Exact mass | most abundant isotope of each element | Da, 4 |
| `clogp` | cLogP | `Crippen.MolLogP` (Wildman and Crippen 1999; typical error 0.5 to 0.7 log units) | 2 |
| `mr` | Molar refractivity | `Crippen.MolMR` | cm3/mol, 2 |
| `tpsa` | TPSA | `rdMolDescriptors.CalcTPSA`, N and O only (Ertl) | A2, 2 |
| `tpsa_sp` | TPSA with S and P | `rdMolDescriptors.CalcTPSA` with S and P | A2, 2 |
| `hbd`, `hba` | H-bond donors, acceptors | `rdMolDescriptors.CalcNumLipinskiHBD`, `CalcNumLipinskiHBA` | |
| `hbd_refined`, `hba_refined` | refined donors, acceptors | `rdMolDescriptors.CalcNumHBD`, `CalcNumHBA` | |
| `rotatable_bonds` | Rotatable bonds | `rdMolDescriptors.CalcNumRotatableBonds` | |
| `heavy_atoms` | Heavy atoms | `Mol.GetNumHeavyAtoms` | |
| `rings`, `aromatic_rings` | Rings, aromatic rings | `rdMolDescriptors.CalcNumRings`, `CalcNumAromaticRings` | |
| `fraction_csp3` | Fraction Csp3 | `rdMolDescriptors.CalcFractionCSP3` | 3 |
| `formal_charge` | Formal charge | `Chem.GetFormalCharge` | |
| `stereocentres`, `undefined_stereocentres` | Stereocentres | `Chem.FindPotentialStereo` | |
| `pieces` | Pieces | `Chem.GetMolFrags` | |

Lipinski: MW at most 500, cLogP at most 5, donors at most 5, acceptors at most 10; it passes with at most one violation. Veber: rotatable bonds at most 10 and TPSA at most 140. A value RDKit cannot compute is null with `property_failed`. Reference values: ibuprofen C13H18O2, MW 206.28, exact mass 206.1307, cLogP 3.07, TPSA 37.3, HBD 1, HBA 2, 4 rotatable bonds, Fsp3 0.462; aspirin TPSA 63.6, HBD 1, HBA 4, MW 180.16.

## Structure check

`POST /api/analysis/check` returns, per fragment, `issues` sorted errors first and `counts` by severity. An issue is `{code, severity, text, atoms?, bonds?, fix?}`; `fix` names the analysis route that repairs it (`wedges` or `expand`), which the window calls for the issue's atoms. Atoms with `ignore_warnings` drop the issues that name only them. With `query: true` (the drawing is a search query) `query_feature` is not reported.

| Severity | Codes |
| --- | --- |
| error | `valence`, `bad_bond`, `engine_error`, `bad_expansion` |
| warning | `hypervalent`, `unknown_label`, `misplaced_wedge`, `ambiguous_wedge`, `conflicting_wedges`, `wedge_between_centres`, `ring_double_bond_stereo`, `stereo_ignored`, `undefined_double_bond`, `unusual_charge`, `unknown_isotope`, `abbreviation_bonds`, `abbreviation_valence`, `overlapping_atoms`, `short_bond`, `long_bond`, `aromatic_outside_ring`, `cannot_kekulise`, `unsupported_bond`, `bad_stereo_group`, `stereo_group_overlap`, `stereo_group_not_centre`, `rgroup_undefined`, `rgroup_member_missing`, `rgroup_bonds`, `cip_failed` |
| info | `undefined_stereocentre`, `stereo_unknown`, `unknown_ez`, `charge_imbalance`, `query_feature`, `uncommon_isotope`, `crossing_bonds`, `label_collides`, `rgroup_unused`, `rgroup_attachment_guessed` |

Rules beyond the derived warnings: `unusual_charge` is a charge of 3 or more on a non-metal, carbon at 2 or more, a charged noble gas, F+ or an anionic group 1 or 2 metal; `uncommon_isotope` is a known nuclide with no natural abundance, except the common labels 2H, 3H, 11C, 13C, 14C, 15N, 17O, 18O, 18F, 32P, 33P, 35S, 123I, 125I and 131I; `crossing_bonds` is skipped above 1500 bonds; `label_collides` flags Ac, Pr and Np drawn on their element. Metal cations such as Na+ are judged by their charge-shifted valence list, so salts are not valence errors.

## Isotope pattern

The pattern is exact: for each element, its isotope masses and abundances (from RDKit) are raised to the element's count by repeated squaring and the elements are convolved, merging peaks within 0.001 Da and pruning those under 1e-7 of the top as it goes. The result is merged within 0.01 Da and peaks under 0.1 percent of the base peak are dropped (`threshold`, 0 to 100, changes that). An atom with an isotope set counts as one fixed mass; a charge removes the electron mass and divides m/z by |z|. A neutral species gets the adducts [M+H]+ (proton 1.007276), [M+Na]+ and [M-H]-; an ion gets only [M] with its charge. Up to 20000 atoms.

| Formula | Peaks (relative abundance) |
| --- | --- |
| CH2Cl2 | 83.9534 (100), 84.9568 (1.10), 85.9504 (63.92), 86.9538 (0.71), and smaller |
| C6H5Br | 155.9575 (100), 156.9608 (6.55), 157.9554 (97.45), 158.9588 (6.37) |
| C13H18O2 (ibuprofen) | 206.1307 (100), 207.1341 (14.34), 208.1367 (1.36); [M+H]+ 207.1380, [M+Na]+ 229.1199, [M-H]- 205.1234 |

A pattern is `{formula, charge, monoisotopic, average, peaks: [{mass, mz, abundance, fraction}], adducts: [{ion, charge, mz}], threshold, merge, method, warnings}`; `abundance` is percent of the base peak and `fraction` the share of the whole.

## HTTP API

Every POST needs the window key (`x-formchem-window-key`), like every route of the engine that is not a plain read. A POST takes its structure one of two ways:

- stateless: `fragment` (a FORMAT fragment), optional `expansions` (the document's map) and optional `members` (fragment id to fragment, the R-group members);
- from an open document: `doc` (a document id open in the engine) and `object` (one fragment id) or `objects` (a list; absent means every fragment, for the reads). Expansions and members then come from the document, and new ids are checked against every id in it.

A route that changes the drawing answers `tx: {label, ops}`: FORMAT ops with paths from the document root, for the window to commit as one transaction (one undo step). With `doc` and `apply: true` the engine applies it at once (origin `user`) and adds `applied: {tx, rev}` (`null` when there was nothing to change); `apply` without `doc` is a 422. Errors: 422 `{detail}` with a sentence for the person (such as "no abbreviation in the library matches this selection; give a label"), 404 for an unknown `doc` or `object`, 409 `{detail: {message, errors}}` when the document refuses the transaction, 413 for text over 20 MB. In the per-fragment reads a fragment that fails gives `{error: "Type: message"}` in its slot.

| Route | Body | Answer |
| --- | --- | --- |
| `GET /api/analysis/abbreviations` | | `{abbreviations: [{label, reversed, smiles, category, source}], user_file, user_errors}` |
| `POST /api/analysis/properties` | source | `{fragments: {fid: Props}, engine}` |
| `POST /api/analysis/cip` | source | `{fragments: {fid: Stereo}, engine}` |
| `POST /api/analysis/check` | source, `query?` | `{fragments: {fid: {issues, counts: {error, warning, info}, engine}}, engine}` |
| `POST /api/analysis/stereo-groups` | one fragment; `set?: {kind: "abs", "and" or "or", atoms, n?}`; `chiral?: "absolute", "relative", "racemic" or null` | `{groups, chiral, cxsmiles, warnings, tx?}`, a preview of the result; `tx` only when `set` or `chiral` was given |
| `POST /api/analysis/wedges` | one fragment; `atoms?`, `cip?: {atom: "R" or "S"}`, `coords3d?: {atom: [x, y, z]}` | `{tx, changed: [bond ids], cip: {atom: label}, warnings}` |
| `POST /api/analysis/expand` | one fragment; `atoms?`, `bond_length?` | `{tx, expanded: {abbreviation atom: [new atom ids]}, warnings}` |
| `POST /api/analysis/contract` | one fragment; `atoms`, `label?` | `{tx, atom, expansion, label, warnings}` |
| `POST /api/analysis/add-h` | one fragment; `atoms?` | `{tx, added: {heavy atom: [H ids]}, warnings}` |
| `POST /api/analysis/remove-h` | one fragment; `atoms?` | `{tx, removed: [H ids], kept: [H ids], warnings}` |
| `POST /api/analysis/smarts/export` | one fragment; `atoms?` | `{smarts, warnings, engine}` |
| `POST /api/analysis/smarts/import` | `{text, bond_length?, origin?: [x, y]}` | `{format: "smarts", fragments: [fragment], warnings}` |
| `POST /api/analysis/substructure` | `smarts`, or `query` (a fragment), or with `doc` `query_object`; targets `doc` with `objects?`, or `fragments: {fid: fragment}` with `expansions?`; `max_hits?` (1 to 100000, default 1000), `chirality?` | `{hits: [{object, atoms, bonds, map: {query atom: target atom}}], count, by_object: {fid: n}, truncated, smarts, warnings}` |
| `POST /api/analysis/molfile` | one fragment (with `rgroups` and members for a Markush scaffold) | `{to: "molfile3000", text, warnings, engine}` |
| `POST /api/analysis/molfile/import` | `{text, bond_length?, origin?}` | `{format: "molfile3000", fragments: [scaffold, member...], warnings}` |
| `POST /api/analysis/markush` | one fragment with R# atoms and `rgroups`; `limit?` (1 to 100000, default 1000), `force?` | `{count, structures: [{smiles, formula, choice: {"1": [member id or "H" per site]}}], truncated, groups: [{n, sites, members: [{object, attach, stubs}], occurrence, rest_h, if_then}], warnings}` |
| `POST /api/analysis/isotope-pattern` | source, `threshold?` | `{fragments: {fid: pattern}, engine}` |
| `GET /api/analysis/isotope-pattern` | `?formula=C6H5Br&threshold=` (D and T accepted, a charge suffix such as `+` or `2-`) | one pattern with `warnings` and `engine` |

Props (one fragment):

```json
{ "rows": [ { "key": "clogp", "label": "cLogP", "value": 3.07, "unit": "", "method": "Crippen.MolLogP",
              "note": "Wildman and Crippen 1999 atom contributions; typical error 0.5 to 0.7 log units" } ],
  "values": { "formula": "C13H18O2", "mw": 206.28, "exact_mass": 206.1307, "clogp": 3.07, "tpsa": 37.3, "hbd": 1, "hba": 2 },
  "lipinski": { "name": "Lipinski", "method": "...", "rules": [ { "key": "mw", "value": 206.28, "limit": 500.0, "ok": true } ], "violations": 0, "pass": true },
  "veber": { "name": "Veber", "method": "...", "rules": [], "violations": 0, "pass": true },
  "elemental_analysis": { "C": 75.69, "H": 8.8, "O": 15.51 }, "excluded": [], "engine": "rdkit 2025.09.3", "warnings": [] }
```

Stereo (one fragment):

```json
{ "atoms": { "a...": "S" }, "bonds": { "b...": "E" },
  "centres": [ { "atom": "a...", "label": "S", "state": "defined", "group": "and1" } ],
  "double_bonds": [ { "bond": "b...", "label": "E", "state": "defined" } ],
  "axes": [], "chiral": null, "stereo_groups": [ { "kind": "and", "n": 1, "atoms": ["a...", "a..."] } ],
  "smiles": "...", "cxsmiles": "C[C@H](N)[C@H](C)O |&1:1,3|", "warnings": [] }
```

`group` appears on defined centres only (`abs`, `and<n>`, `or<n>`); `stereo_groups` are the groups as RDKit kept them, in FORMAT shape.

## Agent tools

The MCP server has four read-only analysis tools (`backend/app/routers/mcp.py`); they never ask the person. `doc` may be left out when exactly one drawing is open. Each answers text lines plus `structuredContent` with the same JSON as the route.

| Tool | What it returns |
| --- | --- |
| `properties {doc?, object?}` | the Props of each fragment, with methods |
| `check_structure {doc?, object?, query?}` | the issues of each fragment |
| `stereo {doc?, object?}` | the Stereo report of each fragment |
| `substructure {doc?, smarts or query_object, objects?, chirality?, max_hits?}` | the hits with object, atom and bond ids |

Changing commands reach agents through `run_command`: `add-hydrogens`, `remove-hydrogens`, `expand-abbreviation`, `contract-abbreviation`, `assign-wedges`, `set-stereo-group-abs`, `set-stereo-group-and`, `set-stereo-group-or`, `clear-stereo-group`, `set-atom-list`, the `set-query-bond-` commands, `define-rgroup`, `enumerate-markush`, `copy-smarts` and `compute-properties`. Each that changes the drawing is one undo step.

## The window

`frontend/src/engine/analysis-api.ts` is the only caller of these routes. The window makes the plain field edits itself (atom lists and generic queries, query bonds and topology, stereo groups, the chiral flag, R-group definitions), and asks the engine for everything that needs RDKit (hydrogens, expand, contract, wedges, the check, properties, search, the abbreviation library, Markush, SMARTS), committing the reply's `tx` as one transaction only when the fragments did not change while it waited. The Analysis panel's properties section and isotope plot are refreshed only while the panel is open. The canvas draws stereo, enhanced group and query marks from the derived `cip` and the fragment's fields.

## Known limits

- Allene axial chirality is not perceived (RDKit 2025.09 has no allene CIP), and atropisomers drawn as a hindered biaryl get no axis: the engine runs RDKit's legacy stereo perception, and a wedge at the axis gives only `misplaced_wedge`.
- Link nodes, variable attachment (position variation), multicentre bonds and V3000 polymer brackets are not built.
- SMARTS import keeps implicit bonds between aromatic atoms at order 1 (query `single_or_aromatic`), so the ring is drawn with single bonds although it matches aromatic rings.
- `count` in the Markush answer is taken before if-then filtering and deduplication.
- A molfile with the chiral flag at 0 is read as absolute without an import warning.
- "As drawn" query counts are written to V3000 as `-2` and to SMARTS as the drawn number.
