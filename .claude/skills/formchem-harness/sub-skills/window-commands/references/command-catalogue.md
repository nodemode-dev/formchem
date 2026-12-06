# Commands that touch a drawing

The window's command registry, as far as it concerns drawings, for FormChem 0.13.0 (the commands of 0.7.0, plus `agent-activity` from 0.8.0, which opens Window > Agent Activity for the person, plus the name, spectrum and NMR commands of 0.9.0, the 3D commands of 0.10.0, the database and notebook commands of 0.11.0, the library, live structure, HELM, xtb and accessibility commands of 0.12.0, and Help > Demos of 0.13.0). From 0.8.0 the agent's own tools draw, edit, read back, render and convert; this page covers what the window's commands add. This page is a map, not the authority: `list_commands` is. A command marked `off now` there is not available in the running build, whatever this page says, and a command that lists `params` there takes exactly those.

## Contents

- Reading the catalogue
- Drawings: open, save, close
- Changing the drawing
- Templates, objects and arrangement
- Reactions
- Stereo, queries and analysis
- Import, export, print and the clipboard
- Standardise and size on the sheet
- Names, spectra and NMR prediction
- 3D
- Databases and the notebook
- Library, live structures, HELM, xtb and accessibility
- The canvas, the view and the grid
- Help > Demos (0.13.0)
- The parity pass (0.14.0)
- Registered but off until a later version
- What no command does yet

## Reading the catalogue

`list_commands {text}` returns rows shaped `id · label · group · [risky] · [off now] · when or description · params {...}`. `list_commands {id}` returns one command in full, including `params`, `checked` for toggles and `enabled`. Commands with `mutates` change the drawing and are one undo step each.

## Drawings: open, save, close

| Command | Params | What it does |
| --- | --- | --- |
| `new-document` | | creates an empty drawing and makes it active (Home closes) |
| `open-recent` | `path` (absolute) | opens that file: a `.fchem` drawing, a chemistry file (molfile, SD, RXN, RD, SMILES, CXSMILES, SMARTS, InChI, CML, CDXML, CDX, PDB, mmCIF, JCAMP-DX) imported into a new unsaved drawing with an import report for the person, a picture FormChem exported with its drawing inside, or an `.fcdb` database in the database workspace; the same path the desktop app uses for files the system hands it; without `path` it shows Home |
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
| `duplicate` | | copies the selection 10 pt down and right and selects the copy, with its stereo groups, R-groups and reaction steps; key Mod+D |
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
| `copy-smarts`, `export-smarts` | SMARTS to the person's clipboard, or a `.sma` file the person saves |
| `compute-properties`, `copy-analysis` | open the Analysis panel on the selection; copy its values with methods to the person's clipboard |
| `show-stereo`, `show-stereo-groups`, `show-query-marks` | toggle the CIP labels, the enhanced stereo group labels and the query tags on the canvas |

## Import, export, print and the clipboard

From 0.7.0. Exports and copies act on the selection where the command says so, else the active page; none changes the drawing.

| Command | Params | What it does |
| --- | --- | --- |
| `import` | `path` (absolute, optional) | inserts a chemistry file (from 0.10.0 also PDB and mmCIF, as a 3D object), a `.fchem` drawing or a picture with its FormChem drawing into the active drawing (a new one when none is open), in free space right of or below what is there, selected, one undo step per file, with the import report for the person; an SD file brings at most 50 structures. The answer names what came in. Without `path` the person picks files in a dialog |
| `export-png`, `export-svg`, `export-pdf`, `export-eps` | | save the whole page as a picture with the drawing kept inside (300 dpi PNG by default); the desktop app shows the person's save dialog, a browser downloads |
| `export-picture` | | opens the Export Picture dialog for the person (format, scope, resolution, background, scale, margin) |
| `export-cdxml`, `export-mol`, `export-smiles` | | save the page as CDXML, molfile or SMILES; warn and error report items show to the person |
| `print` | | the print dialog for the person: the page at real size, or the selection in its place (Mod+P) |
| `copy`, `cut`, `paste` | | the drawing on the person's clipboard (the selection, or the whole page for `copy`); `paste` reads it back at the view centre, one undo step |
| `copy-smiles`, `copy-cxsmiles`, `copy-molfile`, `copy-inchi`, `copy-inchikey`, `copy-smarts`, `copy-svg`, `copy-png`, `copy-cdxml` | | one form on the person's clipboard; reactions become reaction SMILES or RXN |
| `paste-special` | | lists what the clipboard holds for the person to choose (Shift+Mod+V) |

The agent never receives the saved file or the clipboard text. To read a structure as text, use `get_structure` (SMILES, CXSMILES, InChI, InChIKey, molfile); for another format `convert`; for a picture `render` (the `drawing` and `visual-qa` sub-skills of this pack).

## Standardise and size on the sheet

| Command | Params | What it does |
| --- | --- | --- |
| `standardise` | `steps` (list, optional) | standardises the selected structures, or every structure on the page together, as one undo step: `cleanup`, `normalise`, `salts`, `largest`, `reionise`, `neutralise`, `tautomer`, `isotopes`, `stereo`, `strip_h`, always in that order; without `steps` it opens the dialog with a preview for the person |
| `scale-selection` | `percent` (5 to 2000) or `bond_length` (1 to 500 pt), `labels` (boolean, optional) | makes the selection, or every structure on the page about its own centre, larger or smaller on the sheet, one undo step; answers "Scaled to 138.9%, bond length 20.0 pt". `labels: false` keeps line widths and fonts. Both `percent` and `bond_length` is an error; no params opens the Scale dialog |
| `scale-up`, `scale-down` | | 10 percent up, or the exact inverse (Alt+Mod+=, Alt+Mod+-) |
| `scale-labels` | | toggles whether labels and text scale with structures (on by default) |

Zoom never changes the drawing; use these when the person wants a structure larger.

## Names, spectra and NMR prediction

From 0.9.0. The MCP tools `draw_from_name`, `name_structure`, `predict_nmr`, `predict_spectrum` and the spectrum tools do most of this with answers an agent can read (`names-and-spectra`); these commands are the window's own route. Spectrum commands take `object` and otherwise use the selected spectrum, then the one open in the Spectrum editor, then the only spectrum on the page.

| Command | Params | What it does |
| --- | --- | --- |
| `insert-name` | `name` (optional) | reads the name offline and inserts the structure like a template, selected, one undo step; without `name` it opens Structure from Name for the person |
| `copy-name` | `kind` (`trivial` or `systematic`, optional) | the selection's name on the person's clipboard (Edit > Copy Name) |
| `predict-nmr-1h`, `predict-nmr-13c` | `object` (fragment id), `frequency` (optional) | a predicted spectrum beside the selected structure, or the only one on the page, one undo step; off with two structures and none selected |
| `nmr-refresh` | `object` (predicted spectrum id, optional) | moves a predicted spectrum's multiplets, integrals or peaks to match an edited structure, one undo step; on only while a predicted spectrum is selected or open in the Spectrum editor |
| `open-spectrum` | `path` (absolute `.jdx`, `.dx` or `.jcamp`, optional) | inserts a file's spectra into the open drawing, one undo step per file; without `path` the person picks a file |
| `edit-spectrum` | `object` | opens the Spectrum editor for the person |
| `pick-peaks` | `object`, `from`, `to`, `threshold`, `replace` (all optional) | picks peaks in the range (default the range shown), one undo step |
| `integrate` | `object`, `from`, `to`, `value` | an NMR integral over the range, one undo step; without `from` and `to` it switches the editor to its integrate tool for the person |
| `link-peak-to-atoms` | `object`, `peak`, `fragment`, `atoms` (list of atom ids) | links a peak, integral or multiplet to atoms of one structure, one undo step; without `atoms` it uses the selected atoms or waits for the person's clicks. The only agent route to atom links |
| `unlink` | `object`, `peak` | removes a mark's atom link, one undo step |
| `spectrum-y-mode` | `object`, `mode` (`transmittance` or `absorbance`; leave out to toggle) | IR, Raman and UV-Vis y axis, one undo step |
| `export-spectrum` | `object`, `format` (`jdx` or `csv`), `original`, `path` (optional) | saves the spectrum for the person, or to `path`; the agent's own copy comes from `spectrum_export` |

## 3D

From 0.10.0, group `3D`. Building, conformers, minimising, scans, measuring, opening and extracting also have MCP tools (`three-d`); prefer them, because they answer with the numbers. The commands add the 3D View panel, its styles and surfaces, and the files saved for the person. Commands marked "while the 3D View is open" are off with "Open the 3D View first" otherwise.

| Command | Params | What it does |
| --- | --- | --- |
| `view-3d` | | opens the 3D View panel on the selected structure or 3D object and follows the selection (Mod+3; checked while open); running it again with no 3D object selected closes it |
| `build-3d` | | builds a conformer of the selected structure with the panel's force field, one undo step (`build_3d` answers with the stereo check) |
| `minimize-3d` | | minimises the shown conformer, one undo step |
| `conformers` | `n` (1 to 1000), `window` (kcal/mol), `method` (`MMFF94`, `MMFF94s`, `UFF`) | a conformer search without the dialog; without `n` it opens the Conformers dialog for the person |
| `dihedral-scan` | | opens the Dihedral Scan dialog on the four atoms picked in the panel, for the person (while the 3D View is open) |
| `measure-3d` | `atoms` (two to four ids: `a1`, `a1:h0`, or PDB serial numbers) | measures in the panel and lists it (kept on a bound 3D object); answers `{kind, value, atoms}`; without `atoms` it switches the panel to picking (while the 3D View is open) |
| `insert-3d-view` | | places a 3D object beside the selected structure (building first when it has no conformer) and binds the panel to it, one undo step |
| `open-3d-structure` | | the person picks a PDB, mmCIF, SDF or MOL file; it is placed as a 3D object or as structures. For an agent, `open_3d_structure {path}` |
| `extract-ligand` | `ligand` (`A:ATP:301` or a het code, optional) | a ligand of the selected (or bound) PDB or mmCIF model as a structure beside it, one undo step; without `ligand` and with several ligands it asks the person |
| `style-wire`, `style-stick`, `style-ballstick`, `style-spacefill`, `style-cartoon` | | the panel's display style; on a bound 3D object the style, picture and camera are saved, one undo step per burst (while the 3D View is open) |
| `surface-none`, `surface-vdw`, `surface-sas`, `surface-ses`, `surface-esp` | | the panel's surface; ESP colours it by approximate Gasteiger charges, off for PDB models (while the 3D View is open) |
| `export-3d-png` | `transparent` (boolean) | saves the 3D View as PNG for the person (while the 3D View is open) |
| `export-gltf` | | saves the 3D View as binary glTF (`.glb`) for the person (while the 3D View is open) |
| `export-3d-file` | `format` (`mol`, `sdf`, `pdb`, `xyz`), `all` (every conformer) | saves the selected structure's 3D coordinates for the person, or a PDB or mmCIF model's original file; without `format` it opens the dialog. For text the agent reads, `export_3d` |

## Databases and the notebook

From 0.11.0, groups `Database` and `Notebook`. Creating, opening, importing, searching, registering, exporting and notebook entries also have MCP tools (`databases`); prefer them, because they answer with the counts, ids and reasons. The commands show the person the database workspace and its dialogs. The search, import, export, plot, query and hit list commands are off until a database is open, and import and save query are off on a read-only one.

| Command | Params | What it does |
| --- | --- | --- |
| `show-databases` | | shows or hides the database workspace (Shift+Mod+D) |
| `new-database`, `open-database`, `close-database` | | the New and Open Database dialogs for the person; close releases the database's lock. For an agent, `db_create` and `db_open` |
| `add-to-database` | | registers the selected structure, or the page as one record, in the current database; a duplicate opens the person's choice dialog. For an agent, `db_add_record` |
| `database-settings`, `database-fields` | | the person's dialogs for the title and duplicate rules, and for fields (no MCP tool changes fields) |
| `db-view-table`, `db-view-gallery`, `db-view-form`, `db-view-plot`, `db-view-notebook` | | shows the workspace in that view |
| `db-search` | `text` (optional) | puts the cursor in the workspace search box; with `text`, runs it as plain text (text fields, uid, formula, SMILES) and shows the hit list. Structure and query searches: `db_search` |
| `db-advanced-search`, `db-save-query`, `db-combine-hitlists` | | the query builder, Save Query and Combine Hit Lists dialogs for the person |
| `db-import` | `path` (absolute, optional) | opens the Import dialog, previewing `path` at once; the person maps and imports. For an agent, `db_import` |
| `db-export` | | opens the Export dialog for the person; for an agent, `db_export` |
| `nb-new-entry` | | the New Notebook Entry dialog; for an agent, `nb_add_entry` |
| `nb-sign-entry` | | asks the person to sign the shown entry with their name; never run it to sign on the person's behalf |
| `nb-export-entry` | `format` (`html` default, or `json`) | saves the shown entry for the person |
| `nb-save-scheme` | | saves the drawing opened with Edit Scheme back into its entry (on only while that drawing is active) |

## Library, live structures, HELM, xtb and accessibility

From 0.12.0. Adding to the library, the live structure object, drawing from HELM and the xtb and CREST runs also have MCP tools (`library-and-biopolymers`, `three-d`); prefer them, because they answer with ids, formulas and energies. The commands add the clipboard, the Structure Library dialog, opening a live drawing, HELM text out, and the person's accessibility views.

| Command | Params | What it does |
| --- | --- | --- |
| `copy-live-structure` | | copies the selection (or the page) as a live structure: the picture with the drawing inside, the object, SMILES and molfile on the clipboard, and adds it to the library as live and recent. For an agent, `library_add {kinds: ["live"]}` and `live_structure_object` |
| `star-structure` | | adds the selection (or the drawing) to the library as a favourite. For an agent, `library_add` |
| `library-save-template` | `name` (asked when left out) | saves the selection (or the drawing) to the library as a template |
| `structure-library` | `tab` (`favourite`, `recent`, `template`, `live`) | opens the Structure Library dialog for the person |
| `open-live-structure` | `id` (required), `from` | opens a library item as a live drawing (the title shows the sibling); the person's Save then raises its rev. Answers "Opened live structure [id] rev [n] as drawing [doc]" |
| `insert-helm` | `helm` (optional) | with `helm`, inserts it as atoms, one undo step; without, opens the Biopolymer from HELM dialog. For an agent, `draw_from_helm` answers with the numbers |
| `copy-helm` | | copies the selected peptide or nucleic acid as HELM, only when it reads back to the same structure; with params from an agent it throws the reason instead of a toast |
| `xtb-optimise` | `method`, `single_point`, `charge`, `uhf`, `solvent`, `level`, `limit` | with params, runs xtb on the selected structure without the dialog and waits; without, the dialog. For an agent, `xtb_optimise` |
| `crest-conformers` | `method`, `charge`, `uhf`, `solvent`, `ewin`, `keep`, `limit` | the same for CREST. For an agent, `crest_conformers` |
| `a11y-focus-structure`, `a11y-next-atom`, `a11y-previous-atom` | | put the keyboard focus ring on the drawing and walk atoms, for the person (Alt+Mod+A, Alt+Mod+], Alt+Mod+[) |
| `a11y-describe` | | speaks and shows the Structure Summary (formula, name, rings, groups, stereo) for the person (Alt+Mod+S) |
| `element-palette-standard`, `element-palette-high-contrast`, `element-palette-colour-blind` | | the element colours on this device (checked items under View > Element Colours) |

## The canvas, the view and the grid

| Command | What it does |
| --- | --- |
| `zoom-in`, `zoom-out` | zoom the canvas one step in or out (Mod+=, Mod+-) |
| `zoom-fit` | fits the whole page in the view (Mod+0) |
| `zoom-100` | actual size (Mod+1) |
| `show-grid` | param `on` (optional): shows or hides the grid in this window; the result says whether it is now on |
| `dark-page` | param `on` (optional): the dark page view on or off (on by default); screen only, never in exports; returns `{on}` |
| `snap-to-grid` | param `on` (optional): new bonds, chains, rings and objects and moves land on grid points |
| `grid-type` | params `type` (`lines`, `dots`, `crosses`, `isometric`, `isometric-dots`, `hex`, `hex-dots`), `scope` (`"default"` for new drawings): one undo step in the drawing |
| `grid-spacing` | params `value` (a number or `"bond"`), `unit` (`pt`, `mm`, `cm`, `in`), `scope` |
| `grid-settings` | params `type`, `spacing`, `unit`, `major` (0 to 50), `strength` (`faint`, `normal`, `strong`), `scope`; no params opens the Grid Settings dialog for the person |
| `grid-lines`, `grid-dots`, `grid-crosses`, `grid-isometric`, `grid-isometric-dots`, `grid-hex`, `grid-hex-dots` | the View > Grid radio items |
| `show-analysis` | opens the Analysis panel |
| `find`, `show-rulers` | Edit > Find (next, previous, replace) and View > Show Rulers with guides, for the person |
| `toggle-analysis`, `analysis-panel` | shows or hides the Analysis panel (formula, masses, m/z, elemental analysis from the engine, for the selection or the whole page) |
| `tool-select`, `tool-bond`, `tool-chain`, `tool-ring`, `tool-atom`, `tool-text`, `tool-eraser`, `tool-hand`, `tool-zoom`, `tool:[id]` | pick a drawing tool for the person; they do not draw by themselves |

## Help > Demos (0.13.0)

| Command | Params | What it does |
| --- | --- | --- |
| `demos` | none | shows Home scrolled to its Demos with the first card focused: Aspirin, Aspirin in two steps (scheme, stoichiometry amounts, curved-arrow mechanism), Enantiomers (L- and D-alanine, (S)- and (R)-ibuprofen with R and S labels), Cholesterol in 3D (three conformers and a 3D view), Benzocaine with its 1H NMR. The person clicks a card to open a new unsaved copy; no command or tool opens one for the agent |

## The parity pass (0.14.0)

The catalogue has 422 commands. Check `list_commands {id}` for each one's params before running it; the rows below are the groups, and the commands act on the selection or the active page like the others.

| Commands | Do |
| --- | --- |
| `new-page`, `duplicate-page`, `delete-page`, `move-page-left`, `move-page-right`, `move-page {to}`, `next-page`, `previous-page`, `go-to-page {page}`, `page-setup`, `fit-page-to-drawing` | pages; `page-setup` with params sets size, orientation, auto-grow, margins, header and footer without the dialog (the `*_page` tools do the same and answer) |
| `document-style`, `apply-style-document {preset, discard_overrides?}`, `apply-style-selection`, `export-style`, `import-style` | journal styles: `apply-style-document {"preset": "large-screen"}` rescales every structure to the preset |
| `object-style`, `set-colour`, `text-bold`, `text-italic`, `text-underline`, `text-subscript`, `text-superscript`, `text-plain`, `text-formula`, `text-align-*`, `text-line-spacing`, `label-position-*`, `renumber-compounds`, `insert-heat`, `insert-light`, `insert-arrow-equals` | object and text formatting on the selection, label position, compound renumbering, heat, light and arrow-equals captions above the selected arrow |
| `space-reaction`, `space-reaction-repeat`, `fit-arrow-to-conditions`, `conditions-as-footnotes`, `set-atom-map-number {map, sequence?}`, `reacting-formed`, `reacting-broken`, `reacting-order`, `reacting-stereo`, `reacting-unchanged`, `reacting-none` | scheme layout and mapping by hand (the scheme tools answer the agent directly) |
| `atom-properties`, `toggle-atom-numbers`, `periodic-table-tool`, `toggle-circled-charges`, `toggle-lone-pair-bars`, `define-abbreviation`, `abbreviation-library` | atom display and the abbreviation library; the dialogs belong to the person |
| `rotate-90-left`, `rotate-by-angle {degrees}`, `flip-keeps-wedges`, `fixed-bond-length`, `smart-guides`, `snap-atoms-to-grid`, `group-integral`, `select-scheme`, `join-atoms`, `fuse-ring {bond, size}`, `attach-template {id, atom?, bond?}`, `toggle-select-tool` | transforms, switches and gestures; `fuse_ring` and `attach_template` tools answer with the new ids |
| `insert-glassware {id}`, `edit-table-cell`, `table-add-row`, `table-add-column`, `table-auto-grow`, `tlc-add-lane`, `tlc-duplicate-lane`, `tlc-delete-lane`, `tlc-lane-label`, `tlc-show-rf`, `tlc-rf-values` | glassware drawings, tables and TLC plates |
| `export-tiff`, `export-jpeg`, `export-webp`, `print` (now a dialog), `save-undo-history`, `undo-agent-changes` | pictures and print hand their file or dialog to the person; `undo_agent_changes` is the agent's own way back |
| `open-pdb-id`, `repair-hydrogens-3d`, `cancel-conformers`, `rotate-bond-3d`, `energy-terms-3d`, `surface-metrics-3d`, `colour-3d`, `labels-3d`, `hbonds-3d`, `binding-site-3d`, `projection-3d`, `periodic-table`, `constants-units` | the 3D View and the reference windows, for the person; the 3D tools answer the agent |

## Registered but off until a later version

None at 0.13.0: `demos` was the last placeholder. Every 0.7.0, 0.9.0 and 0.10.0 placeholder is a working command (`insert-name`, `view-3d`, `build-3d`, `minimize-3d` and `conformers` among them). If a command still answers "is not available right now: Arrives in [version]", say so; do not retry.

## What no command does yet

Selecting particular atoms or objects, typing stoichiometry amounts, and filling the person's dialogs (atom list, R-group, abbreviation label). Drawing atoms, bonds, arrows and text at given positions, reading the structure back, rendering and converting are not commands: the 0.8.0 tools do them (`drawing`, `edit-by-id`, `visual-qa`). Reading a spectrum's points, its peaks or the predicted shifts as data is not a command either: the 0.9.0 tools do it (`names-and-spectra`). Nor is reading conformer energies, a scan profile or a 3D measurement as data, or 3D coordinates as text: the 0.10.0 tools do it (`three-d`). Nor is reading database records, hit list rows or notebook entries as data: the 0.11.0 tools do it (`databases`). Nor is reading library items, live structure objects or xtb energies as data: the 0.12.0 tools do it (`library-and-biopolymers`, `three-d`). Picking atoms in the 3D View, choosing the shown conformer and running a scan from the dialog belong to the person. An installed extension with the `document` permission can also read and change the drawing (`extension-drawings`).
