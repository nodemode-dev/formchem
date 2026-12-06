---
name: window-commands
description: "Runs the FormChem window's own commands through run_command for what the drawing, name, spectrum and 3D tools do not cover: finding commands with list_commands, opening a file by path with open-recent, insert-smiles {smiles}, insert-name {name}, insert-template {id}, undo and redo, select-all, delete, duplicate, flips, rotate-90, align, distribute, stacking order, groups, clean-structure, layout-structure, check-structure, the chemistry commands, import, export, print, copy, standardise, scale, grid and dark page, the spectrum and NMR commands (link-peak-to-atoms, open-spectrum, nmr-refresh), the 3D commands (view-3d, insert-3d-view, style-ballstick, surface-esp, export-gltf), zoom and the Analysis panel, reading params and off-now states, and telling the person what only they can do. Use when the person asks an agent to open, import, insert, tidy, arrange, resize, export, copy, undo or save something in FormChem, show it in 3D, or asks which drawing commands exist."
---

# Window commands

## Purpose

Reach what only the window's commands do, honestly: export and print for the person, the clipboard, Standardise, templates, the grid and dark page, the chemistry commands and their dialogs, Preferences. `run_command` runs one command in the window exactly as the person's click would, so whatever a command does for the person it does for the agent, prompts included. The agent cannot type into a prompt in the window and cannot pick single atoms on the canvas. From 0.8.0 drawing, editing by id, reading back, rendering and converting have their own tools (`drawing`, `edit-by-id`, `visual-qa`); prefer them, because they place in free space, work without the window and answer with the structure.

Most canvas commands act on the canvas selection. The agent sets the selection two ways only: `select-all`, or `insert-smiles {smiles}`, which leaves the inserted structure selected. Anything else the person selected stays as they left it, so say what the command will act on.

## Procedure

1. **Context.** `get_context`: a window must be open for any command to run, and the Documents lines list the open drawings with their id, title, unsaved changes, revision, fragment count and formula. Read it again after a change to confirm it (the revision goes up, the formula follows once the engine has worked it out).
2. **Look it up.** `list_commands {text: "[words]"}` or `list_commands {id: "[id]"}`. Read three things: `off now` (not available in this build or right now, with the reason), `params` (the only arguments it accepts), and `mutates` (one undo step in the drawing). `references/command-catalogue.md` maps the commands that touch drawings; the catalogue is the authority when they differ.
3. **Run it once.** `run_command {id, params}`. Pass `params` only when the catalogue lists them; otherwise the window answers "takes no parameters". A risky command needs `confirm: true`, and only after the person agreed.
4. **Read the answer.** "ran in the window" means the click happened. "is not available right now: [reason]" means off: report the reason, do not retry. A command that opens a prompt or dialog has run, and now waits for the person.
5. **Confirm and hand off.** Confirm what a tool can confirm (`visual-qa`), then `handoff` with what the person should look at or decide.

## Common jobs

| The person asks | Do |
| --- | --- |
| Open this file (absolute path to a `.fchem`, a chemistry file, or a `.svg`, `.png`, `.pdf` or `.eps` FormChem exported) | `run_command {id: "open-recent", params: {path}}`; a structure file becomes a new unsaved drawing |
| Draw or insert a structure from SMILES | Use `draw_from_smiles` (`drawing`): it places the structure in free space and answers with its SMILES, InChIKey and a picture. `run_command {id: "insert-smiles", params: {smiles}}` still works when the person wants it in the middle of the view and selected, so the next selection command acts on it; the answer names the new fragment ids |
| Insert a ring, amino acid, sugar, protecting group, reagent or glassware | `run_command {id: "insert-template", params: {id: "[template id]"}}`: one undo step, centred in view at the drawing's bond length, selected; without `id` it opens the library for the person. Ids such as `benzene`, `l-alanine` come from the engine's `GET /api/templates` |
| Draw by atoms; place an arrow, a caption or text | The edit tools do it by id (`edit-by-id`): `add_atom`, `add_bond`, `add_arrow`, `add_text`. Shapes, brackets and tables have no tool and no drawing command (insert-arrow, insert-shape and insert-table only pick the person's tool): ask the person |
| Draw from a name | Use `draw_from_name` (`names-and-spectra`). `run_command {id: "insert-name", params: {name}}` inserts it the window's way (centred like a template, selected); without `name` it opens Structure from Name for the person. `copy-name` puts the selection's name on the person's clipboard |
| Spectrum commands: edit, pick peaks, integrate, link a peak, y axis, export, predict, refresh | Prefer the spectrum and NMR tools (`names-and-spectra`). The commands remain for what they add: `link-peak-to-atoms {object, peak, fragment, atoms}` (no tool links), `open-spectrum {path}` (inserts a file into the open drawing), `spectrum-y-mode {object, mode}`, `edit-spectrum` (opens the Spectrum editor for the person), `nmr-refresh` (with a predicted spectrum selected) |
| Show it in 3D, change the 3D style or surface, put a 3D view on the page, save a 3D picture | Build and measure with the 3D tools (`three-d`). Then `view-3d` (opens the 3D View on the selection), `style-wire`, `style-stick`, `style-ballstick`, `style-spacefill`, `style-cartoon`, `surface-none`, `surface-vdw`, `surface-sas`, `surface-ses`, `surface-esp` (on only while the 3D View is open), `insert-3d-view` (a 3D object beside the selected structure), `export-3d-png {transparent}` and `export-gltf` (saved for the person). `export-3d-file {format, all}` saves MOL, SDF, PDB or XYZ for the person; `export_3d` gives the agent the text |
| Show the database, a view of it, its dialogs, or the notebook to the person | Work with the database tools (`databases`). Then `show-databases`, `db-view-table`, `db-view-gallery`, `db-view-form`, `db-view-plot`, `db-view-notebook`, `db-search {text}`, `db-import {path}`, `db-export`, `database-fields`, `database-settings` (the person's dialogs); `nb-sign-entry` asks the person to sign and is never run in their place |
| Copy a live structure for another Form app, open a library item for editing, HELM text of a drawn peptide, show the Structure Library or the Structure Summary, change the element colours | Library and HELM tools first (`library-and-biopolymers`). Then `copy-live-structure`, `open-live-structure {id, from}`, `copy-helm`, `structure-library {tab}`, `a11y-describe`, `element-palette-high-contrast` and its two siblings |
| Show me the demos, an example to start from | `run_command {id: "demos"}` (Help > Demos, 0.13.0): Home at its five demos (aspirin, the two-step aspirin synthesis, the enantiomers, cholesterol in 3D, benzocaine with its 1H NMR). The person clicks one to open a new unsaved copy; then the drawing tools reach it like any drawing (`list_open_documents`) |
| Stack or group objects | `bring-front`, `bring-forward`, `send-backward`, `send-back`, `group`, `ungroup` on the selection; off with "Select something on the canvas first" when nothing is selected |
| Anything about the reaction in the drawing | Load `reactions` |
| Undo the last change | `run_command {id: "undo"}`: one transaction, whoever made it |
| Tidy or lay out the structure | `clean-structure` (bond lengths and angles, keeps place and stereo) or `layout-structure` (fresh 2D coordinates): they act on the selection, or on every structure on the page when nothing is selected. Right after `insert-smiles` they act on the inserted structure |
| Delete, duplicate, flip, rotate, align, distribute | `select-all` (or the structure `insert-smiles` just selected), then `delete`, `duplicate`, `flip-horizontal`, `flip-vertical`, `rotate-90`, `align-*`, `distribute-h` or `distribute-v`. They are off with "Select something on the canvas first" when nothing is selected |
| Save | `save`; a drawing never saved before asks the person for a name, so say so in the handoff |
| Check the structure | The `validate` tool returns the issues with codes and ids (`visual-qa`); `check-structure` opens the Check Structure panel for the person |
| Show the formula, masses or properties | `get_structure` gives formula and masses and `compute_properties` every value with its method (`visual-qa`, `structure-analysis`); `show-analysis` or `compute-properties` opens the Analysis panel with the isotope pattern for the person |
| Stereo, hydrogens, abbreviations, query features, R-groups | Load `structure-analysis` for the commands and the tools that read the result |
| Bring a file's structures into the open drawing | `run_command {id: "import", params: {path: "[absolute path]"}}`: chemistry files (molfile, SD, RXN, RD, SMILES, CXSMILES, SMARTS, InChI, CML, CDXML, CDX), `.fchem` drawings and pictures FormChem exported; lands in free space, selected, one undo step; an SD file brings at most 50 structures and the answer says what came in. `open-recent {path}` opens a file as its own drawing instead |
| Save a picture or a chemistry file | `export-png`, `export-svg`, `export-pdf`, `export-eps`, `export-cdxml`, `export-mol`, `export-smiles` (whole page), or `export-picture` (the dialog: scope, resolution, background, scale). In the desktop app each shows the person's save dialog; in a browser it downloads. The agent does not receive the file: say where the person will find it, and that pictures keep the drawing inside so they reopen editable |
| Print | `print`: the system print dialog for the person; the page at real size, or the selection in its place |
| Put the structure on the person's clipboard | `copy-smiles`, `copy-cxsmiles`, `copy-molfile`, `copy-inchi`, `copy-inchikey`, `copy-smarts`, `copy-svg`, `copy-png`, `copy-cdxml` (the selection, or the page); `copy` writes the drawing, SMILES and a picture at once. To read SMILES, a molfile or another format yourself, use `get_structure` or `convert` instead |
| Make a structure larger or smaller on the sheet | `scale-selection {percent: 150}` or `{bond_length: 20}` (with `labels: false` to keep line widths and fonts), `scale-up`, `scale-down` (10 percent, exact inverses); the selection, or every structure on the page about its own centre. `zoom-in` only changes the view: never use zoom when the person wants the drawing larger |
| Remove salts, neutralise, pick the tautomer | `standardise {steps: ["salts", "neutralise"]}` (steps: cleanup, normalise, salts, largest, reionise, neutralise, tautomer, isotopes, stereo, strip_h); without `steps` the dialog opens for the person |
| Grid, snapping, dark page | `grid-type {type}` (lines, dots, crosses, isometric, isometric-dots, hex, hex-dots), `grid-spacing {value, unit}` (a number or "bond"), `grid-settings {...}`, `snap-to-grid {on}`, `show-grid {on}`, `dark-page {on}`; `scope: "default"` changes the default for new drawings. The grid is saved with the drawing; the dark page is a screen choice and never reaches exports |

## Rules

- One command per call, one undo step per changing command. Do not chain undo calls to "clean up" after a mistake without telling the person.
- Never work around an off command by running others that approximate it.
- A prompt, a file chooser or a save dialog belongs to the person: run the command, then ask them in a question handoff.
- Paths are absolute; relative paths are refused.

## Gate

- [ ] Every command run was found in `list_commands` first, with its params read.
- [ ] No result was reported that the command's answer did not state; prompts left to the person were named in a handoff.
- [ ] Off commands were reported with their reason, never retried.

## Owned resources

- `references/command-catalogue.md`: the commands that touch drawings, their params, which act on the selection, the ones still off and what no command does yet. Open before planning drawing work.
