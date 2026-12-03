# Analysis routes and codes

The `/api/analysis` routes of `backend/app/routers/analysis.py`, the structure check codes of `chem/check.py` and the warning codes of each 0.6.0 service, as of 0.6.0. `docs/ANALYSIS.md` has the full answer shapes; when this page and the code differ, the code wins and this page is the bug.

## Contents

- Request rules
- Routes
- Check codes by severity
- Service warning codes

## Request rules

- Source, stateless: `fragment`, optional `expansions`, optional `members` (fragment id to fragment). From a document: `doc` plus `object` or `objects`; expansions and members come from the document.
- Changing routes answer `tx: {label, ops}` (paths from the document root). `doc` with `apply: true` applies it (origin `user`) and adds `applied: {tx, rev}` or `applied: null`.
- Errors: 422 `{detail}` sentence, 404 unknown doc or object, 409 `{detail: {message, errors}}`, 413 over 20 MB. A per-fragment read puts `{error}` in a failing fragment's slot.
- Validators are chem.py's (`_fragment`, `_expansions`, `_bond_length`, `_num`, `MAX_TEXT`); reuse them for a new route so messages match.

## Routes

| Route | Changes | Key answer fields |
| --- | --- | --- |
| `GET abbreviations` | no | `abbreviations [{label, reversed, smiles, category, source}]`, `user_file`, `user_errors` |
| `POST properties` | no | `fragments {fid: {rows, values, lipinski, veber, elemental_analysis, excluded, engine, warnings}}` |
| `POST cip` | no | `fragments {fid: {atoms, bonds, centres, double_bonds, axes, chiral, stereo_groups, smiles, cxsmiles, warnings}}` |
| `POST check` (`query?`) | no | `fragments {fid: {issues, counts, engine}}` |
| `POST stereo-groups` (`set?`, `chiral?`) | tx when asked | `groups`, `chiral`, `cxsmiles`, `warnings` |
| `POST wedges` (`atoms?`, `cip?`, `coords3d?`) | tx | `changed`, `cip`, `warnings` |
| `POST expand` (`atoms?`, `bond_length?`) | tx | `expanded {abbreviation atom: [ids]}` |
| `POST contract` (`atoms`, `label?`) | tx | `atom`, `expansion`, `label` |
| `POST add-h`, `POST remove-h` (`atoms?`) | tx | `added`; `removed`, `kept` |
| `POST smarts/export` (`atoms?`) | no | `smarts` |
| `POST smarts/import` (`text`) | no | `fragments [fragment]` |
| `POST substructure` | no | `hits [{object, atoms, bonds, map}]`, `count`, `by_object`, `truncated`, `smarts` |
| `POST molfile`, `POST molfile/import` | no | `text`; `fragments [scaffold, member...]` |
| `POST markush` (`limit?`, `force?`) | no | `count`, `structures [{smiles, formula, choice}]`, `truncated`, `groups` |
| `POST isotope-pattern` (`threshold?`), `GET isotope-pattern?formula=` | no | `formula`, `monoisotopic`, `average`, `peaks [{mass, mz, abundance, fraction}]`, `adducts [{ion, charge, mz}]` |

## Check codes by severity

| Severity | Codes |
| --- | --- |
| error | `valence`, `bad_bond`, `engine_error`, `bad_expansion` |
| warning | `hypervalent`, `unknown_label`, `misplaced_wedge`, `ambiguous_wedge`, `conflicting_wedges`, `wedge_between_centres`, `ring_double_bond_stereo`, `stereo_ignored`, `undefined_double_bond`, `unusual_charge`, `unknown_isotope`, `abbreviation_bonds`, `abbreviation_valence`, `overlapping_atoms`, `short_bond`, `long_bond`, `aromatic_outside_ring`, `cannot_kekulise`, `unsupported_bond`, `bad_stereo_group`, `stereo_group_overlap`, `stereo_group_not_centre`, `rgroup_undefined`, `rgroup_member_missing`, `rgroup_bonds`, `cip_failed` |
| info | `undefined_stereocentre`, `stereo_unknown`, `unknown_ez`, `charge_imbalance`, `query_feature`, `uncommon_isotope`, `crossing_bonds`, `label_collides`, `rgroup_unused`, `rgroup_attachment_guessed` |

`fix: "wedges"` for the wedge codes, `fix: "expand"` for the abbreviation codes. `SKIP` drops `query_ignored` and the InChI remarks.

## Service warning codes

| Service | Codes |
| --- | --- |
| derive and perceive | `stereo_unknown`, `undefined_double_bond`, `bad_stereo_group`, `stereo_group_overlap`, `stereo_group_not_centre` |
| wedges | `cip_unreachable`, `wedge_mismatch` |
| contract, expand | `label_mismatch`, `stereo_dropped`, `abbreviation_bonds` |
| hydrogens | `stereo_changed`, `hydrogens_kept` |
| SMARTS | `smarts_rgroups`, `smarts_stereo_groups`, `abbreviations_expanded`, `smarts_any_atom`, `bad_smarts`, `smarts_opaque`, `smarts_chirality`, `smarts_bond_simplified` |
| V3000 | `v3000_query_lossy` |
| Markush | `enumeration_truncated` |
| properties, isotopes | `property_failed`, `incomplete` |
