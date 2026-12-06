---
name: structure-analysis
description: "Reads and edits the chemistry of an open FormChem drawing through the MCP analysis tools (properties or compute_properties, check_structure or validate, stereo, substructure), set_stereo, and the 0.6.0 chemistry commands run with run_command: drug-like properties with their RDKit methods, the structure check with codes and severities, CIP labels (R, S, r, s, E, Z) and enhanced stereo groups (abs, and, or), substructure hits by SMARTS or a drawn query, Assign Wedges, stereo groups, explicit hydrogens, abbreviations, atom lists, query bonds, R-groups and Markush enumeration. Use when the person asks an agent for cLogP, TPSA, Lipinski, a structure check, R or S, a stereo group, a substructure match or SMARTS, or to add hydrogens, contract or expand an abbreviation, or define an R-group in FormChem."
---

# Structure analysis

## Purpose

Answer chemistry questions about the drawing with FormChem's own numbers, quoted with the method behind them, and make the stereo, hydrogen, abbreviation and query edits as undo steps the person sees. Hands back fragment, atom and bond ids, the tool answers quoted exactly, and a handoff naming any change.

## Preconditions

`get_context` has been called (`session-and-connection`) and lists the drawing. The analysis tools only read, so they never ask the person; the chemistry commands change the drawing and ask the first time, like any `run_command`.

## The four analysis tools

| Goal | Call | What comes back |
| --- | --- | --- |
| Properties | `properties {doc?, object?}` | per fragment: formula, MW, exact mass, cLogP, MR, TPSA (and with S and P), donors and acceptors (Lipinski and refined counts), rotatable bonds, rings, aromatic rings, fraction Csp3, charge, stereocentres, Lipinski and Veber verdicts, elemental analysis; each row with `method` (the RDKit call) and `note` |
| Structure check | `check_structure {doc?, object?, query?}` | issues `{code, severity, text, atoms, bonds, fix}` sorted errors first; `query: true` when the drawing is a search query |
| Stereo | `stereo {doc?, object?}` | centres, double bonds and axes with label, `state` (defined, undefined, unknown) and group (`abs`, `and1`, `or1`), the stereo groups, the chiral flag and CXSMILES |
| Substructure | `substructure {doc?, smarts or query_object, objects?, chirality?, max_hits?}` | hits with the fragment id, matched atom and bond ids and the query-to-target map; `count`, `truncated` |

From 0.8.0 `compute_properties` and `validate` are the same answers as `properties` and `check_structure` under the spec's names, and they take the drawing the window shows when `doc` is left out; `validate` adds `valid`. To set R or S on a centre, or E or Z on a double bond, by id, use `set_stereo` (`edit-by-id`), then read it back with `stereo`. From 0.9.0 `name_structure` gives the common and the round-trip-checked systematic name and `predict_nmr` the predicted 1H and 13C shifts, both read only, each value with its method and version (`names-and-spectra`).

`doc` may be left out when one drawing is open (the four 0.6.0 tools need it when several are open); `object` left out means every fragment. `structuredContent` carries the same JSON as the engine's `/api/analysis` routes. The isotope pattern has no tool: it is in the person's Analysis panel (`show-analysis`).

### More reading tools (0.14.0)

| Goal | Call | What comes back |
| --- | --- | --- |
| Isotope pattern | `isotope_pattern {formula or smiles or doc, objects?, threshold?}` | every peak's neutral mass, m/z and abundance; a charge may follow a space (`SO4 2-`) |
| IR bands | `predict_ir_bands {smiles or doc, object?}` | characteristic bands by functional group, textbook ranges, labelled indicative |
| MS fragments | `predict_ms_fragments {smiles or doc, object?}` | indicative EI fragment ions with their neutral losses |
| HELM text | `export_helm {smiles or molfile or doc, object?}` | HELM version 2, refused when it would not read back |
| Abbreviations | `abbreviation_list {label?, filter?}`; `abbreviation_define {label, smiles}` (one `*`, or `[*:1]`, `[*:2]`), `abbreviation_remove {label}` (built-ins refused) | the library; the two writes change the person's own library file and ask first |
| Standardise | `standardise {smiles or doc, objects?, steps?, apply?}` | what the window's Standardise would do; it writes only with `apply: true` |

Molecular weights use the CIAAW 2024 table and properties add Veber and Ghose; quote the method the answer gives. Typed labels such as CH2CH2OH are chemistry now, and a molecular formula typed on an atom stays text with its own note. Plain SMILES of a query structure is refused (`query_smiles_refused`): use SMARTS or a V3000 molfile through `convert`.

## Chemistry commands (run_command)

They act on the person's selection, or on the page when nothing is selected; the agent selects only with `select-all` or by inserting. Check `list_commands {id}` for params and the off reason first.

| Command | Does |
| --- | --- |
| `assign-wedges` | redraws wedges and hashes of the stereocentres so they read unambiguously |
| `set-stereo-group-abs`, `set-stereo-group-and`, `set-stereo-group-or`, `clear-stereo-group` | puts the selected centres into an abs, new AND or new OR group, or out of any |
| `add-hydrogens`, `remove-hydrogens` | draws implicit H as atoms or folds them back; H that hold stereo, an isotope, a charge or a map number stay |
| `expand-abbreviation`, `contract-abbreviation` | expands a selected label (or every one); contract opens a dialog for the person's label |
| `set-atom-list`, the `set-query-bond-` commands, `clear-query-bond` | atom lists (a dialog) and query bonds on the selection |
| `define-rgroup`, `enumerate-markush` | R-group definition and enumeration open dialogs for the person |
| `copy-smarts`, `compute-properties`, `check-structure`, `search-substructure` | copy SMARTS to the person's clipboard, or open the panels; the tools above return the same data to the agent |
| `standardise {steps}` (0.7.0) | removes salts and solvents, neutralises, normalises functional groups, picks the canonical tautomer and more, on the selection or the page, as one undo step; read the result back with `stereo` (its CXSMILES) or `properties`. Without `steps` the dialog opens for the person |

## Procedure

1. **Context.** `get_context`; name the drawing and pick fragment ids from the tool answers, never by guess.
2. **Read with the tool, not the command.** For values, issues, labels or matches call the analysis tool; the command opens a panel the agent cannot read.
3. **Quote with the method.** Report each value as the tool printed it, with its unit and method ("cLogP 3.07, Crippen.MolLogP; typical error 0.5 to 0.7 log units"). Never compute a property, a CIP label or a SMARTS match with your own chemistry and present it as FormChem's.
4. **Stereo states matter.** An `undefined` centre has no label because nothing fixes it; say so instead of guessing R or S. From 0.14.0 atropisomers and allenes get M or P from their wedges, listed as axes; SMILES, InChI and V2000 drop the axis, and the answer's note says so.
5. **Change through commands, then read back.** After `assign-wedges`, a stereo group or `add-hydrogens`, call `stereo` or `check_structure` again and report what changed, with Undo as the way back.
6. **Hand off** with what changed or what the person should look at (`handoff`).

## Rules

- A check issue with `fix` (`wedges` or `expand`) is repaired by the person's Fix button or by `assign-wedges` or `expand-abbreviation` on the selection; say which.
- A structure check on a query drawing without `query: true` reports `query_feature` notes; they are expected, not errors.
- Metal cations such as Na+ in a salt are not valence errors; do not report them as such.
- Dialogs (atom list, R-group, abbreviation label) belong to the person.

## Gate

- [ ] Every number, label and issue reported came from a tool answer in this session, with its unit and method where given.
- [ ] Every changing command was found in `list_commands` first and reported with its undo step.
- [ ] Undefined or unperceived stereo was named as such, never filled in.

## Hands back

Fragment, atom and bond ids, the quoted answers, and a ready or question handoff.

## Owned resources

None of its own. `references/tools.md` at the pack root holds the generated arguments of all 42 tools; `window-commands/references/command-catalogue.md` lists the chemistry commands with the rest of the catalogue.
