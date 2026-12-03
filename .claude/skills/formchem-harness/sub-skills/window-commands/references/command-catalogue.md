# Commands that touch a drawing

The window's command registry, as far as it concerns drawings, for FormChem 0.6.0. This page is a map, not the authority: `list_commands` is. A command marked `off now` there is not available in the running build, whatever this page says, and a command that lists `params` there takes exactly those.

## Contents

- Reading the catalogue
- Drawings: open, save, close
- Changing the drawing
- Templates, objects and arrangement
- Reactions
- Stereo, queries and analysis
- The canvas and the view
- Registered but off until a later version
- What no command does yet

## Reading the catalogue

`list_commands {text}` returns rows shaped `id · label · group · [risky] · [off now] · when or description · params {...}`. `list_commands {id}` returns one command in full, including `params`, `checked` for toggles and `enabled`. Commands with `mutates` change the drawing and are one undo step each.

## Drawings: open, save, close

| Command | Params | What it does |
| --- | --- | --- |
| `new-document` | | creates an empty drawing and makes it active (Home closes) |
| `open-recent` | `path` (absolute) | opens that file: a `.fchem` drawing, or a structure file (molfile, SDF, RXN, SMILES, CXSMILES, InChI, CML, cdxml, cdx) imported into a new unsaved drawing; without `path` it shows Home |
| `open` | | shows the file chooser to the person; an agent cannot answer it |
| `save` | | saves the active drawing; a drawing with no file yet asks the person for a name in the browser window |
| `save-as`, `save-copy` | | ask the person where or under what name |
| `close-document` | | closes the active drawing; with unsaved changes the person is asked Save, Don't Save or Cancel |
| `home` | | shows Home |

## Changing the drawing

| Command | Params | What it does |
| --- | --- | --- |
| `insert-smiles` | `smiles` (optional) | with `smiles`: parses it in the engine and adds the structure to the active drawing (a new drawing when none is open), centred in the visible page, selected, as one undo step; the answer reads "Inserted 1 fragment ([id]) into "[title]" ([doc id]) as one undo step". An unreadable string fails with "Could not read the SMILES: [reason]" and inserts nothing. Without `smiles` it opens a SMILES prompt that only the person can fill |
| `undo`, `redo` | | undoes or redoes the last change to the active drawing (one transaction each); off when there is nothing to undo or redo |
| `select-all` | | selects everything on the active page of the canvas; while a text field has focus it selects the field's text |
| `delete` | | removes the selection (bare carbons left behind go with it); keys Delete, Backspace |
| `duplicate` | | copies the selection 10 pt down and right and selects the copy; key Mod+D |
| `flip-horizontal`, `flip-vertical` | | mirror the selection about its centre |
| `rotate-90` | | turns the selection 90 degrees clockwise about its centre |
| `align-left`, `align-center`, `align-right`, `align-top`, `align-middle`, `align-bottom` | | line up the selected objects on that edge or centre |
| `distribute-h`, `distribute-v` | | spread the selected objects evenly |
| `clean-structure` | | tidies bond lengths and angles through the engine's layout service, keeping place and stereochemistry; selected atoms, or every structure on the page when nothing is selected. It refuses when the drawing changed during the call |
| `layout-structure` | | computes fresh 2D coordinates for the structures the selection touches, or every structure on the page |
| `check-structure` | | opens the Check Structure panel for the person (rows that select atoms, Fix, Check Again); the agent gets only "ran in the window", and reads the issues with the `check_structure` tool |
| `insert-text` | | switches the person's canvas to the text tool |

`delete`, `duplicate`, the flips, `rotate-90`, align and distribute act on the canvas selection and are `off now` with "Select something on the canvas first" while nothing is selected. The agent sets the selection only with `select-all` or by inserting (`insert-smiles` and `insert-template` select what they added). Each changing command is one undo step.

## Templates, objects and arrangement

| Command | Params | What it does |
| --- | --- | --- |
| `insert-template` | `id` (optional) | with `id`: inserts that template (fresh ids, the drawing's bond length) centred in the view of the active drawing, or a new one, selected, as one undo step; the engine's `GET /api/templates` lists the 206 ids (`benzene`, `l-alanine` and so on). Without `id` it opens the library for the person |
| `bring-front`, `bring-forward`, `send-backward`, `send-back` | | change the stacking order of the selection within its page or group (Shift+Mod+], Mod+], Mod+[, Shift+Mod+[) |
| `group`, `ungroup` | | group the selection (Mod+G) or ungroup a selected group (Shift+Mod+G) |
| `insert-arrow`, `insert-shape`, `insert-table` | | pick the arrow, rectangle or table tool for the person; nothing is drawn until they drag |
| `insert-image` | | asks the person for a picture file; an agent cannot answer the chooser |
| `insert-text` | | switches the person's canvas to the text tool |

## Reactions

| Command | What it does |
| --- | --- |
| `add-reaction-arrow` | picks the reaction arrow tool for the person |
| `perceive-reactions` | reads the reaction arrows on the page and stores each step's roles (one undo step); the `perceive_reactions` tool does the same and returns the ids |
| `map-atoms`, `clear-mapping` | map or clear the selected or first step; `map_reaction` returns the result |
| `check-reaction` | opens the balance dialog for the person |
| `balance-reaction` | writes the suggested coefficients (one undo step); refused when the check suggests a missing co-product |
| `show-stoichiometry`, `stoichiometry-grid` | open the Stoichiometry panel for the person; insert or refresh the grid table on the page |
| `copy-reaction-smiles`, `copy-reaction-rxn` | put the step on the person's clipboard; `export_reaction` gives the agent the text |
| `export-reaction-smiles`, `export-reaction-rxn` | save the step to a file the person chooses |
| `paste-reaction` | lays out reaction SMILES or RXN from the person's clipboard as a drawn scheme |
| `set-reaction-roles` | params `role` (`reactant`, `product`, `agent`, `condition`, `none`) and `objects` (ids; default the selection): sets their role in the step and marks it as set by hand, one undo step; without `role` it opens the roles dialog for the person |

The step is the one whose arrow or structures are selected, else the first on the page.

## Stereo, queries and analysis

From 0.6.0. They act on the selection, or the page when nothing is selected, and each changing one is one undo step. The analysis tools (`properties`, `check_structure`, `stereo`, `substructure`) return what the panels show; see `structure-analysis`.

| Command | What it does |
| --- | --- |
| `assign-wedges` | asks the engine for wedges and hashes that express the stereocentres unambiguously |
| `set-stereo-group-abs`, `set-stereo-group-and`, `set-stereo-group-or`, `clear-stereo-group` | put the selected centres into abs, a new AND group or a new OR group, or out of every group |
| `set-stereo-group`, `stereo-group-popover` | the Enhanced Stereo submenu and its popover, for the person |
| `add-hydrogens`, `remove-hydrogens` | explicit hydrogens drawn or folded back; some stay (stereo, isotope, charge, map number) |
| `expand-abbreviation` | expands the selected abbreviation atoms, or every abbreviation on the page |
| `contract-abbreviation` | opens the abbreviation dialog for the person's label |
| `set-atom-list` | opens the periodic table dialog for the person |
| `set-query-bond-any`, `set-query-bond-single_or_double`, `set-query-bond-single_or_aromatic`, `set-query-bond-double_or_aromatic`, `clear-query-bond` | query bonds on the selected bonds (list_commands gives the exact ids) |
| `define-rgroup`, `enumerate-markush` | open the R-group and enumeration dialogs for the person |
| `search-substructure` | selects matches of the selected atoms, or asks the person for SMARTS |
| `copy-smarts`, `export-smarts` | SMARTS to the person's clipboard, or a `.sma` file (the desktop app copies instead until 0.7.0) |
| `compute-properties`, `copy-analysis` | open the Analysis panel on the selection; copy its values with methods to the person's clipboard |
| `show-stereo`, `show-stereo-groups`, `show-query-marks` | toggle the CIP labels, the enhanced stereo group labels and the query tags on the canvas |

## The canvas and the view

| Command | What it does |
| --- | --- |
| `zoom-in`, `zoom-out` | zoom the canvas one step in or out (Mod+=, Mod+-) |
| `zoom-fit` | fits the whole page in the view (Mod+0) |
| `zoom-100` | actual size (Mod+1) |
| `show-grid` | toggles the paper grid; the result says whether it is now on |
| `show-analysis` | opens the Analysis panel |
| `find`, `show-rulers` | Edit > Find (next, previous, replace) and View > Show Rulers with guides, for the person |
| `toggle-analysis`, `analysis-panel` | shows or hides the Analysis panel (formula, masses, m/z, elemental analysis from the engine, for the selection or the whole page) |
| `tool-select`, `tool-bond`, `tool-chain`, `tool-ring`, `tool-atom`, `tool-text`, `tool-eraser`, `tool-hand`, `tool-zoom`, `tool:[id]` | pick a drawing tool for the person; they do not draw by themselves |

## Registered but off until a later version

`import`, `print`, `copy-smiles`, `copy-molfile`, `copy-inchi`, `copy-svg` and the whole-drawing `export-png`, `export-svg`, `export-pdf`, `export-cdxml`, `export-mol`, `export-smiles` (0.7.0); `insert-name` (0.9.0); the 3D commands (0.10.0); `demos` (0.13.0). The reaction copy and export commands and `copy-smarts` and `export-smarts` already work. Running one returns "is not available right now: Arrives in [version]". Say so; do not retry.

## What no command does yet

Drawing atoms, bonds, arrows or shapes at given positions, selecting particular atoms or objects, typing stoichiometry amounts, filling the person's dialogs (atom list, R-group, abbreviation label), reading the whole structure back beyond what `get_context` and the analysis tools give (the formula, SMILES and CXSMILES in `stereo`, properties, issues and substructure hits), rendering an image or converting a file without opening it. The direct agent tools for these arrive in 0.8.0. Until then an installed extension with the `document` permission can read and change the drawing (the `extension-drawings` sub-skill of this pack), and the person can read the Analysis panel.
