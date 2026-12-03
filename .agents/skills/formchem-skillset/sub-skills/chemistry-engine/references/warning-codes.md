# ChemWarning codes

Every `code` the chemistry service writes into a warning (`{code, atoms, bonds, text}`, built by `warning()` in `backend/app/services/chem/__init__.py`), grouped by where it comes from. Warnings name atoms and bonds by id so the window and extensions can point at them. A warning never stops a computation and never changes the drawing. Search the module for `warning("[code]"` to find the exact condition.

## Contents

- Derived cache warnings (drawing chemistry)
- Stereo warnings
- Identifier warnings
- Layout warnings
- Reader warnings (imports and parsing)
- Writer warnings (exports)
- Adding a code

## Derived cache warnings (drawing chemistry)

These appear in `derived.fragments[fid].warnings` after every transaction.

| Code | Module | Raised when |
| --- | --- | --- |
| `unknown_label` | convert.py | A label is neither an element nor a known abbreviation; the atom becomes a dummy and is left out of formula and masses |
| `bad_expansion` | convert.py | An expansion in the document's `expansions` has no attachment atom |
| `abbreviation_bonds` | convert.py | An abbreviation with one attachment point carries more than one bond |
| `bad_bond` | convert.py | A bond could not be added (skipped) |
| `unsupported_bond` | convert.py | A bond order RDKit cannot hold; read as single |
| `query_ignored` | convert.py | Atom or bond query features are present; they are not used for chemistry yet |
| `hypervalent` | perceive.py | Neutral N with five bonds, or a hypervalent form read as its charge-separated equivalent for identifiers; a warning, not a valence error |
| `cannot_kekulise` | perceive.py | An aromatic system with an odd electron count (pyrrole drawn without its NH, for example) |
| `abbreviation_valence` | perceive.py | An expanded abbreviation has a valence problem; reported on the abbreviation atom |
| `aromatic_outside_ring` | perceive.py | An aromatic (1.5) bond that is not in a ring |
| `cip_failed` | perceive.py | The CIP labeller hit its iteration cap or failed; no labels instead of a hang |
| `undefined_stereocentre` | perceive.py | Stereocentres without a configuration |
| `overlapping_atoms` | perceive.py | Atoms closer than a tenth of a bond length |
| `short_bond`, `long_bond` | perceive.py | Bonds under half or over twice the usual length |
| `unknown_isotope` | perceive.py | An isotope that is not a known nuclide |
| `charge_imbalance` | perceive.py | The pieces of one fragment carry a net charge |
| `engine_error` | derive.py | Any exception inside the engine for this fragment; values are empty |

Valence errors are not warnings: they are the separate `valence_errors` list (`{atom, valence, allowed}`), and `allowed` is empty for metals, which are never flagged. From 0.6.0 a charged atom is judged by its charge-shifted allowed list alone (RDKit 2025.09 flags a bare Na+), and `unknown_label` no longer fires for query atoms (lists, A, Q, X, M) or a bare `*`, which count as generics.

## Stereo warnings

| Code | Module | Raised when |
| --- | --- | --- |
| `stereo_ignored` | convert.py | A wedge or hash on a bond whose order carries no stereochemistry |
| `ambiguous_wedge` | convert.py | Neighbours within 15 degrees of a line, or the wedge sits between them (a T) |
| `conflicting_wedges` | convert.py | Wedges on one centre imply opposite configurations |
| `misplaced_wedge` | convert.py | The narrow end of a wedge (atom `a`) is not a stereocentre |
| `unknown_ez` | convert.py | A double bond drawn crossed (`either`) or next to a wavy bond |
| `stereo_unknown` | perceive.py | A stereocentre on a wavy bond (marked unknown on purpose) (0.6.0) |
| `undefined_double_bond` | perceive.py | A stereogenic double bond that is neither specified nor marked crossed or wavy, usually a substituent on the bond's line; cumulated bonds are skipped (0.6.0) |
| `bad_stereo_group`, `stereo_group_overlap`, `stereo_group_not_centre` | convert.py | A malformed `stereo_groups` entry, an atom in two groups, or a grouped atom that is not a stereocentre (dropped from the group) (0.6.0) |

The 0.6.0 analysis services (wedges, contract and expand, hydrogens, SMARTS, V3000, Markush, properties) and the structure check codes belong to the `stereo-and-queries` specialist, which lists them.

## Identifier warnings

| Code | Module | Raised when |
| --- | --- | --- |
| `inchi_unavailable` | ids.py | Labels, R-groups or any-atoms make InChI impossible; InChI and InChIKey are empty |
| `inchi_failed` | ids.py | The InChI library raised or returned nothing |
| `inchi_warning` | ids.py | The InChI library returned a remark other than the routine ones (protons added, metals disconnected) |

## Layout warnings

| Code | Module | Raised when |
| --- | --- | --- |
| `stereo_changed` | layout.py | A clean-up or layout changed a double bond's E/Z; wedge flips are repaired silently through `restereo` |

## Reader warnings (imports and parsing)

Returned by `POST /api/chem/parse` and by `io.read_text` and `io.read_file`; the importer turns them into text on the new drawing.

| Code | Raised when |
| --- | --- |
| `parse_failed` | Text, a record or a file could not be read in the named format |
| `structure_problem` | A record had a chemistry problem; it was re-read unsanitised |
| `truncated` | More than 1000 records; the first 1000 were read |
| `reaction_arrow` | A reaction was read; the arrow and plus signs are the window's to draw |
| `inchi_normalised` | An InChI was read; tautomers and charges may differ from the original drawing |
| `cml_bond_skipped`, `cml_dropped` | A CML bond named unknown atoms; CML content other than structures was not read |
| `cdxml_dropped`, `cdx_dropped` | Only structures were read from a cdxml or cdx file; text, graphics and styles were counted and dropped |
| `indigo_missing` | Indigo could not be imported, so cdx and cdxml cannot be read |

## Writer warnings (exports)

| Code | Raised when |
| --- | --- |
| `abbreviations_expanded` | Abbreviations were written as their full structures |
| `v3000` | More than 999 atoms or bonds; the molfile was written as V3000 |
| `v2000_lossy` | Dative or hydrogen bonds written as plain bonds in V2000 |
| `cannot_kekulise` | Aromatic bonds written as type 4 because the system cannot be kekulised |

## Adding a code

1. Use `warning(code, text, atoms, bonds)`; codes are lower snake case, text is one plain sentence for the person.
2. Name the atoms and bonds involved by id, so the window can mark them.
3. Add the row here and keep the derived cache shape in `docs/FORMAT.md` unchanged (codes are open; the shape is not).
