<p align="center"><img src="assets/app-icon/formchem-256.png" width="128" height="128" alt="FormChem icon: benzene, an arrow and phenol in white above a row of spectrum peaks, on a blue to violet to orange card in a dark rounded square"></p>

<h1 align="center">FormChem</h1>

<p align="center">
  <b>Chemistry; the structure drawing suite of the FormAI family.</b><br>
  The family shell on a local engine, growing release by release into a drawing suite for molecules and reactions,<br>
  with an MCP server so an agent works in the same window you see. Local-first, no account.</p>

<p align="center">
  <img alt="version 0.14.1" src="https://img.shields.io/badge/version-0.14.1-eef0f4?style=flat-square">
  <img alt="TypeScript and Vite" src="https://img.shields.io/badge/TypeScript-Vite-3178c6?style=flat-square&logo=typescript&logoColor=white">
  <img alt="Python and FastAPI" src="https://img.shields.io/badge/Python-FastAPI-009688?style=flat-square">
  <img alt="macOS, Windows, Linux" src="https://img.shields.io/badge/macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-native-2f7bf5?style=flat-square">
  <img alt="License: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-3a3a3a?style=flat-square">
  <img alt="Status: in development" src="https://img.shields.io/badge/status-in%20development-d69e2e?style=flat-square">
</p>

<p align="center">
  <a href="https://formai.tools/download/?utm_source=github"><b>Download FormChem on formai.tools</b></a> · <a href="#run-it-from-source">Run it from source</a>
</p>

<p align="center">
  <a href="#features">Features</a> · <a href="#gallery">Gallery</a> · <a href="#try-it-without-installing">Demos</a> · <a href="#built-for-agents">Agents</a> · <a href="#extensions">Extensions</a> · <a href="#under-the-hood">Under the hood</a> · <a href="#run-it-from-source">Run from source</a> · <a href="#build-it-yourself">Build it yourself</a>
</p>

<p align="center">
  <img src="assets/screenshots/drawing-analysis.webp" width="100%" alt="The FormChem window in the dark theme: paclitaxel (Taxol) drawn on a dark page with its wedges and hashed bonds, the tool rail on the left, and the Analysis panel on the right showing the name paclitaxel from the dictionary, the formula C47H51NO14, molecular weight 853.92 g/mol, exact mass, m/z, elemental analysis, cLogP, tPSA, donors, acceptors, rotatable bonds, two rule-of-five violations and the isotope pattern">
</p>

<br>

## Features

FormChem draws structures and reactions: draw on the canvas with the mouse or the keyboard, annotate with arrows, brackets, shapes, tables and TLC plates, and the chemistry engine checks every change, reads reaction schemes, maps their atoms, works out the amounts, labels stereochemistry and computes properties with the method behind each number. Drawings go out as chemistry files and as pictures that open again as the drawing, through the clipboard to other programs, and whole files convert on the command line. Names turn into structures and structures into names, offline; 1H and 13C NMR spectra are predicted with the method and version beside every number; and measured spectra open from JCAMP-DX files with their peaks linked to atoms. Structures turn in 3D: built from the drawing with their stereo checked, with conformers, minimisation, dihedral scans, measurements and surfaces, placed on the page as 3D views, and proteins open from PDB and mmCIF files with their ligands. Compounds live in structure databases (one `.fcdb` file each) that you search by structure, formula and your own fields, browse as a table, gallery, form or plot, and fill from or write to SD, SMILES and CSV files, with a lab notebook of signed experiment entries beside them. A structure copied into another Form app stays a FormChem drawing and comes back editable, through a shared structure library every Form app reads. Everything can be drawn and read from the keyboard, with each atom spoken and the whole structure summarised, in element colours that stay apart for low vision and colour blindness. Peptides and nucleic acids come in and go out as HELM, and xtb and CREST run when you have installed them. Agents draw in the same window: they draw and edit structures and reactions, from names and HELM too, predict and read spectra, build in 3D, run xtb, search and fill databases and keep the structure library through 77 MCP tools, check their work with a picture of what you see, and every call is one undo step you can review, undo or stop.

<table>
  <tr>
    <td width="33%" valign="top"><h3>Drawings</h3><code>.fchem</code> documents kept by the engine, with undo per drawing (one step per gesture, command or agent call), autosave, Save, Save As, Save a Copy and Recent on Home. Files from other programs open as new drawings with a report of anything that changed on the way in, or File > Import adds them to the open drawing.</td>
    <td width="33%" valign="top"><h3>Canvas and tools</h3>A tool rail with selection and lasso, fourteen bond kinds, chains, benzene, cyclopentadiene, rings of 3 to 8 and chairs, templates that attach to an atom or fuse onto a bond with a click, atom labels, text, eraser, hand and zoom. Structures render in the 1996 journal style with bundled Arimo, and the canvas patches only what changed.</td>
    <td width="33%" valign="top"><h3>Hover keys</h3>Point at an atom or a bond and press a key: elements and two-letter symbols, charges, radicals, chains of 1 to 9 carbons, rings, phenyl, bond orders, wedges, hashes and double-bond placement. Arrow keys and Enter draw without the mouse.</td>
  </tr>
  <tr>
    <td width="33%" valign="top"><h3>Chemistry engine</h3>RDKit in the engine works out canonical SMILES, CXSMILES, InChI, InChIKey, formula and masses after each change, flags valence problems on the canvas, and powers Clean Up, Lay Out, Standardise and Check Structure. The 2D layout scores several candidates and swings crowded groups apart, so Taxol's labels no longer touch.</td>
    <td width="33%" valign="top"><h3>Analysis panel</h3>Formula, CIAAW 2024 masses, seven adducts and elemental analysis with your found values, plus cLogP, TPSA, molar refractivity, donors, acceptors, rotatable bonds, Lipinski, Veber and Ghose, each with its method, the isotope pattern, polymer formulas, and predicted 1H, 13C, IR and MS tables. Copy Analysis takes it all as text.</td>
    <td width="33%" valign="top"><h3>Arrange and style</h3>Duplicate, flip, rotate by any angle, align and distribute, smart guides and nested groups; journal styles applied to a drawing you already have or a selection, style files, per-character text formatting and an emphasis red.</td>
  </tr>
  <tr>
    <td width="33%" valign="top"><h3>Reactions</h3>Perceive Reactions reads each arrow's reactants, products, reagents and conditions; Space Reaction lines a scheme up and wraps it, conditions follow their arrow, arrows stretch to fit, and steps get footnotes. Atom mapping with reacting centres and a check badge on the arrow, balance with drawn coefficients, and reaction SMILES and RXN in and out.</td>
    <td width="33%" valign="top"><h3>Annotations</h3>Fifteen arrow types and anchored electron-pushing arrows, plus signs, brackets, shapes, lines, tables, TLC plates, orbitals, pictures and attached captions, with handles, stacking order and groups.</td>
    <td width="33%" valign="top"><h3>Stoichiometry and templates</h3>A stoichiometry panel for moles, equivalents, the limiting reagent and yields, insertable as a table, with a density table and CSV export, and 260 whole molecules to start from, plus a glassware gallery. Several pages with headers and footers, Find and rulers with guides.</td>
  </tr>
  <tr>
    <td width="33%" valign="top"><h3>Stereochemistry</h3>CIP labels from the new rules (R, S, r, s, E, Z), enhanced stereo groups (abs, AND, OR) and the chiral flag, Assign Wedges, M and P for atropisomers and allenes, and abbreviations from a library of 221 (with typed labels such as CH2CH2OH read as chemistry) that contract and expand without losing an atom.</td>
    <td width="33%" valign="top"><h3>Queries and R-groups</h3>Atom lists, generic atoms and query bonds drawn as tags, Find Substructure by selection or SMARTS, SMARTS and V3000 query molfiles, and R-group definitions with Markush enumeration.</td>
    <td width="33%" valign="top"><h3>Structure check</h3>A panel of errors, warnings and notes with a code each, from valence and charges to wedges, overlaps and R-group gaps. Click a row to select its atoms, or fix wedges and abbreviations in one step.</td>
  </tr>
  <tr>
    <td width="33%" valign="top"><h3>Chemistry files</h3>Molfile V2000 and V3000, SD, RXN, RD, SMILES, CXSMILES, reaction SMILES, SMARTS, InChI and InChIKey, CML, CDXML and CDX in and out, each export with a report of exactly what the format could not keep.</td>
    <td width="33%" valign="top"><h3>Pictures and print</h3>PNG up to 1200 dpi, TIFF, JPEG, WebP, one-bit line art, SVG with embedded fonts or outlines, PDF, PDF/A and EPS, with the editable drawing kept inside so the picture opens again as the drawing. Print with scale, tiling, crop marks and a preview.</td>
    <td width="33%" valign="top"><h3>Clipboard</h3>Copy puts the drawing, SMILES and a picture on the clipboard at once; Copy As picks SMILES, CXSMILES, Molfile, InChI, InChIKey, SMARTS, SVG, PNG or CDXML; Paste reads all of them back, and Paste Special lets you choose.</td>
  </tr>
  <tr>
    <td width="33%" valign="top"><h3>Command line</h3><code>./formchem convert</code>, <code>batch</code>, <code>descriptors</code> and <code>render</code> work on whole files and folders (10,000 SD records to SMILES in about a second and a half), with optional standardising and a report of every record that failed; <code>./formchem db</code> creates, fills, searches and exports databases.</td>
    <td width="33%" valign="top"><h3>Dark page and grids</h3>A dark drawing page, on by default, that keeps element colours readable and never reaches exports. Line, dot, cross, isometric and hexagonal grids with their own spacing, kept per drawing, and Snap to Grid.</td>
    <td width="33%" valign="top"><h3>Size on the sheet</h3>Drag a corner handle, or use Arrange > Scale, Scale Up and Scale Down, to make structures larger or smaller on the page by percent or bond length, with their labels and line widths or without.</td>
  </tr>
  <tr>
    <td width="33%" valign="top"><h3>Names</h3>Insert > Structure from Name reads "aspirin" or "(2R)-butan-2-ol" offline as you type, from a dictionary of 629 common names or a systematic IUPAC parser, with a confidence and the reason when it refuses. Paste a name to draw it; the Analysis panel names your structure, and a systematic name is shown only when it reads back to the same structure.</td>
    <td width="33%" valign="top"><h3>NMR prediction</h3>Predict 1H and 13C NMR spectra with FormChem's own increment method: shifts with a confidence and an uncertainty, multiplets with J values, integrals, and the increments behind each shift. The spectrum lands beside the structure, linked to its atoms, titled with the method, version and frequency (holdout error 0.09 ppm for 1H, 1.1 ppm for 13C).</td>
    <td width="33%" valign="top"><h3>Spectra</h3>Open IR, Raman, UV-Vis, MS and NMR spectra from JCAMP-DX files in every compression form, kept byte for byte in the drawing. The Spectrum editor zooms, picks peaks, integrates and switches transmittance and absorbance; peaks, integrals and multiplets link to atoms, and hovering one lights the other.</td>
  </tr>
  <tr>
    <td width="33%" valign="top"><h3>3D View</h3>Build 3D from 2D keeps every wedge and double bond as drawn and checks each stereocentre from the 3D model (Taxol keeps 11 of 11). Wire, stick, ball and stick, space filling and cartoon; van der Waals, solvent surfaces with areas and volumes, and ESP; colour schemes, labels and hydrogen bonds; live distances, angles and dihedrals and bond rotation; a live link from 2D; a 3D view placed on the page keeps its angle and style. PNG at any size, stereo pairs and glTF out.</td>
    <td width="33%" valign="top"><h3>Conformers and energies</h3>Conformer searches within an energy window with Boltzmann populations, MMFF94, MMFF94s or UFF minimisation, and relaxed dihedral scans plotted with their barrier, each energy shown with its force field and version. Edit the structure and its conformers go in the same undo step.</td>
    <td width="33%" valign="top"><h3>Proteins and ligands</h3>PDB and mmCIF files, from disk or by PDB id, open as cartoon with the ligand in focus and waters hidden, with models, alternate locations, assemblies and the binding site; small-molecule CIF packs its cell. Extract Ligand turns a ligand into an editable structure with its coordinates; 3D SD files keep theirs. Export as MOL, SD, PDB or XYZ with every hydrogen.</td>
  </tr>
  <tr>
    <td width="33%" valign="top"><h3>Databases</h3>Structure databases in one SQLite file (<code>.fcdb</code>) that any SQLite browser opens: your own fields (numbers with units, dates, choices, files, links and computed descriptors), Add to Database with duplicate rules for stereo and salts, and table, gallery, form and plot views that scroll 10,000 records without a stall. Import SD, RD, SMILES, CSV and TSV with a preview and a report of every bad record; export to SD, SMILES or CSV.</td>
    <td width="33%" valign="top"><h3>Search and hit lists</h3>Exact (stereo, salts, charges and tautomers matched or ignored), substructure, Tanimoto similarity with scores, formula ranges such as <code>C6-8N1</code>, and every field, combined in All of, Any of and None of groups. Each search is a hit list to keep, export or combine; saved queries live in folders. Benzene among 9,997 records in 145 ms.</td>
    <td width="33%" valign="top"><h3>Lab notebook</h3>Experiment entries in the same database: a reaction scheme with its stoichiometry computed, procedure and observations, products linked to their records, files and tags, searchable by words and by substructure. Sign an entry with a SHA-256 hash of its content; a later change shows "Modified after signing" and keeps the signed version. Export as self-contained HTML or JSON.</td>
  </tr>
  <tr>
    <td width="33%" valign="top"><h3>Live structures</h3>Copy as Live Structure puts a structure into FormDeck, FormTxt or form.md as a picture with the FormChem drawing inside. The sibling app opens it in FormChem again with a <code>formai://formchem/edit</code> link or <code>./formchem edit-live</code>; Save writes the new picture back with a higher revision, no path asked.</td>
    <td width="33%" valign="top"><h3>Structure library</h3>Favourites, Recent, Templates and Live structures in a plain folder of SVG, PNG and molfiles that every Form app reads without FormChem running. Star a structure, save a template, insert or open from Window > Structure Library. A bar offers Reload or Keep Mine when a drawing's file changes on disk.</td>
    <td width="33%" valign="top"><h3>Biopolymers</h3>Insert > Biopolymer from HELM reads peptides and nucleic acids as you type, disulfides and rings included, and Copy as HELM writes them back only when the HELM reads back to the same structure. 55 monomers written for FormChem from textbook structures.</td>
  </tr>
  <tr>
    <td width="33%" valign="top"><h3>Keyboard and screen readers</h3>Focus Structure puts the focus on the drawing: Tab walks atoms, arrows follow bonds, Enter and an arrow draw a new bond. Every move is spoken ("Oxygen. 1 hydrogen. Single bond to Carbon."), and Describe Structure reads the formula, name, rings, functional groups and stereocentres.</td>
    <td width="33%" valign="top"><h3>Element colours</h3>Standard, High contrast (every element at 7:1 or more on white) and Colour-blind safe (Okabe-Ito blue, vermillion, bluish green and reddish purple), applied to the canvas, pictures and the clipboard, switched without a flash.</td>
    <td width="33%" valign="top"><h3>xtb and CREST</h3>GFN2-xTB or GFN-FF optimisations and single points with ALPB solvents, and CREST conformer searches, when you have installed the programs: energies in hartree and kcal/mol with the gap and the program's version. FormChem never ships or downloads them.</td>
  </tr>
  <tr>
    <td width="33%" valign="top"><h3>MCP server</h3>104 tools over HTTP (with an agent token) and stdio: agents open and save drawings, draw from SMILES, reaction SMILES, molfiles or names, build and edit atom by atom by id, read structures back as SMILES, InChIKey, molfiles and names, render what you see, validate, predict NMR, open spectra and pick their peaks, build 3D conformers, scan and measure them, open PDB files and extract ligands, create, import into, search and export databases, add and find notebook entries, keep the structure library, draw from HELM, run xtb and CREST, convert files as the command line does, and run every menu command. Agent Activity lists each call with undo and Stop.</td>
    <td width="33%" valign="top"><h3>The family shell</h3>Home, Preferences, twelve menus with full keyboard use (those that do not fit fold into More menus), Find a Command, the terminal and agent dock, Help and updates, in 26 interface languages.</td>
    <td width="33%" valign="top"><h3>Form extensions</h3>Extensions installed by FormPortal run in a sandboxed frame from the Extensions menu and panel, and ask before they read or change a drawing.</td>
  </tr>
</table>

### Gallery

<table>
  <tr>
    <td width="50%" valign="top"><img src="assets/screenshots/reaction-stoichiometry.webp" alt="A reaction scheme on the dark page: salicylic acid plus acetic anhydride, with sulfuric acid over the arrow, giving aspirin plus acetic acid; below it the Stoichiometry panel at 10 mmol scale with masses, equivalents, the limiting reagent, a theoretical yield of 1802 mg and a yield of 81.0 percent"><br><b>Reactions and stoichiometry.</b> A scheme read into roles, with amounts, equivalents and the yield worked out as you type.</td>
    <td width="50%" valign="top"><img src="assets/screenshots/view-3d.webp" alt="The 3D View panel beside a 2D drawing of paclitaxel: the molecule in ball and stick after an MMFF94 conformer search, with the list of conformers and their relative energies in kcal/mol, and the Measure tools for distance, angle and dihedral"><br><b>3D View.</b> Built from the drawing with every stereocentre kept, conformers with their energies, styles, surfaces and measurements.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="assets/screenshots/database.webp" alt="The database workspace showing a structure database of 300 benzamide records as a gallery of structure cards with their numbers and formulas, the open databases, hit lists and saved queries in the left column, and Add Structure, Import and Export in the toolbar"><br><b>Databases.</b> One <code>.fcdb</code> file per database, 300 records imported from an SD file, searched by structure and shown as a gallery, table, form or plot.</td>
    <td width="50%" valign="top"><img src="assets/screenshots/notebook.webp" alt="A lab notebook entry titled Acetylation of salicylic acid with its date, author and tags, the reaction scheme drawn on white, the stoichiometry table computed from the scheme with its method, and the procedure text, with Sign, Export HTML and Export JSON buttons"><br><b>Lab notebook.</b> An experiment entry with its scheme, the stoichiometry computed from it, the procedure, and signing with a SHA-256 hash.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="assets/screenshots/structure-library.webp" alt="The Structure Library dialog with tabs for Favourites, Recent, Templates and Live, showing twelve starred structures from aspirin and caffeine to quinine and vanillin with their formulas, and buttons to copy as a live structure, delete, unstar, open and insert"><br><b>Structure library.</b> Favourites, recent structures, templates and live structures in a plain folder every Form app reads.</td>
    <td width="50%" valign="top"><img src="assets/screenshots/home.webp" alt="FormChem's Home on the dark theme: a greeting, Start from a structure with New drawing, Open file and Paste SMILES or name, the file types it opens, recent drawings, and the Demos section with previews of aspirin, aspirin in two steps, the enantiomers, cholesterol in 3D and benzocaine with its NMR spectrum; the rail lists Templates with 260"><br><b>Home.</b> New drawings, files to open, recent drawings and the five demos, with the 260 whole-molecule templates, Databases, Trash and agent setup in the rail.</td>
  </tr>
</table>

### All fourteen phases are built

0.14.0, the parity pass, is the last phase of the plan. It worked through the gaps [`docs/PARITY.md`](docs/PARITY.md) listed in the order a chemist would miss them, and now every v1 requirement of the specifications FormChem is measured against is either met (443 rows) or carries a written decision saying what FormChem does instead (117 rows):

- Reaction schemes that hold together: Space Reaction, conditions that follow their arrow, stretched arrows, footnotes and wrapping, map numbers and reacting centres by hand, drawn coefficients and a check badge; a density table and CSV from the stoichiometry grid
- Typed condensed labels, a 221-entry abbreviation library you can add to, atom and bond properties on hover keys, atom numbers and a periodic table picker
- Ring and template fusion by clicking, new bond and ring tools, selection drill-down, smart guides and a fixed key map with its conflicts listed; journal styles on an existing drawing and per-character text formatting
- Journal-ready pictures and a Print dialog; FASTA, UTF-16, superatom Sgroups and CDXML styling; atropisomers and allenes, CIAAW weights, adducts and predicted spectra tables; 3D energy terms, constraints, surfaces, bond rotation, proteins by id and crystals; a periodic table and a constants window; pages, table and TLC editing and undo of agent changes; and a template library of whole molecules only
- A performance pass on large documents, a polish pass on dialogs and menus, and the 0.13.0 and 0.14.0 strings in all 25 languages

### Try it without installing

Three demos open by double-click from this repository, with no engine, install or network: [`demos/drawing`](demos/drawing/index.html) (the canvas, tool rail, hover keys, the formula and SVG and PNG export, on aspirin), [`demos/reactions`](demos/reactions/index.html) (a two-step aspirin synthesis with its curved-arrow mechanism and the stoichiometry grid) and [`demos/3d`](demos/3d/index.html) (aspirin, caffeine and cholesterol with styles, surfaces, conformers and measurements). In the app, Help > Demos opens five prepared drawings from Home.

## Built for agents

Claude Code, Codex, Cursor, Antigravity or any MCP client draws in the window you have open. `draw_from_smiles {"smiles": "CC(=O)Oc1ccccc1C(=O)O"}` lays aspirin out in free space on the page and answers with its ids, SMILES, InChIKey, formula and a picture drawn by the window's own renderer; `render`, `get_structure` and `validate` check the work; `get_atoms` and 14 edit tools (`add_atom`, `add_bond`, `set_charge`, `set_stereo`, `replace_substructure`, `move`, `scale`, `add_arrow`, `add_reaction` and more) build and change structures by id; `new_document`, `open_document`, `save_document` and `close_document` handle drawings; `convert` and `batch_convert` give the command line's exact output. From 0.9.0 `draw_from_name {"name": "caffeine"}` draws a name and says how it was read, `name_structure` names what is drawn, `predict_nmr` and `predict_spectrum` give predicted 1H and 13C NMR with their method and version, and `open_spectrum`, `spectrum_data`, `spectrum_peaks`, `spectrum_pick_peaks`, `spectrum_integrate` and `spectrum_export` work on JCAMP-DX spectra. From 0.10.0 `build_3d` builds a structure in 3D and says whether every stereo label was kept, `conformers_3d`, `minimise_3d`, `scan_dihedral` and `measure_3d` give energies and geometry with their force field and version, `open_3d_structure` opens PDB, mmCIF, SDF and MOL files, `extract_ligand` turns a bound ligand into a structure, and `export_3d` writes MOL, SDF, PDB or XYZ. From 0.11.0 `db_list`, `db_create` and `db_open` reach structure databases, `db_import` fills one and reports every bad record, `db_search {"smiles": "c1ccccc1"}` answers a hit list you see in the window too, `db_get_record`, `db_add_record` (which refuses a duplicate until the agent chooses) and `db_update_record` work on records, `db_export` writes SD, SMILES or CSV, and `nb_add_entry` and `nb_search` keep lab notebook entries, which only you sign. From 0.12.0 `library_list`, `library_add` and `live_structure_object` reach the shared structure library and the object a sibling app keeps, `draw_from_helm {"helm": "PEPTIDE1{G.G}$$$$"}` draws a peptide or nucleic acid, and `xtb_optimise` and `crest_conformers` run xtb and CREST when you have installed them. The window's commands (`list_commands`, `run_command`), Form extensions, handoffs and the reaction and analysis tools are there as before.

Every change is one undo step, labelled with the tool in Edit > Undo. Reading is always open; the window asks before an outside agent changes anything, the title bar shows which agent is editing with a Stop button, and Window > Agent Activity lists every call with undo for the latest one. The HTTP endpoint needs the agent token, which `./formchem agents install` writes into the agent configs; stdio clients send it themselves. An agent set up for 0.7.0 over HTTP needs `./formchem agents install` once more.

```sh
./formchem agents install    # writes .mcp.json (with the agent token), .codex/config.toml, .cursor/mcp.json and Antigravity's ~/.gemini/config/mcp_config.json, installs the skills
./formchem agents token      # prints the agent token for HTTP MCP (Authorization: Bearer <token>)
./formchem mcp               # MCP server on stdio for Claude Code, Codex, Cursor, Antigravity and Claude Desktop
./formchem cli list          # the window's command catalogue; run needs the window open and counts as an outside agent (it asks there)
```

Every tool, its arguments and its result: [`docs/AGENTS.md`](docs/AGENTS.md). Instructions for coding agents in this repository: [`AGENTS.md`](AGENTS.md).

## Extensions

FormChem hosts Form extensions (Form Extension Contract, API 1): FormPortal installs them, form.ext runs them from a folder while you make them. They appear in the Extensions menu, the Extensions panel and the command palette, run in a sandboxed frame, and ask before they read or change a document. Agents reach them with the MCP tools `extensions_list` and `extension_command` or `./formchem cli extensions`.

## Under the hood

- **Engine:** a FastAPI service holds every document; each change is a JSON op with an inverse, broadcast to every window and agent. RDKit and Indigo are the chemistry core.
- **Window:** vanilla TypeScript and Vite, with an inline-SVG icon set and no UI framework.
- **Desktop:** a Tauri 2 shell around the same window, with the engine frozen by PyInstaller. On macOS it ships as a folder inside the app, so nothing is unpacked at launch (the one-file engine it replaces made the app take about 30 seconds to open); on Linux and Windows it is still a one-file sidecar. Files the system hands the app open as File > Open does, and the engine carries its whole data folder.
- **Pictures:** built from the drawing off screen, never from the canvas; PDF and EPS come from FormChem's own writer, with fontTools for the label fonts.
- **Agents:** the drawing and edit tools build JSON ops in the engine and apply them as one transaction, so they work with or without a window; pictures for agents come from the window's own renderer over the live channel, with an RDKit fallback when no window is open. One function logs every call for Agent Activity.
- **Names and spectra:** FormChem's own offline name engine, NMR increment predictor and JCAMP-DX reader, each behind a registry so that OPSIN or a data-backed predictor can be added later without changing the window or the tools. No name or shift database is copied; spectrum points are computed on request and never stored in the drawing.
- **3D:** RDKit's ETKDGv3, MMFF94 and UFF in the engine, FormChem's own PDB and mmCIF readers and glTF writer, and 3Dmol.js in the window, loaded only when a 3D view first opens. Conformers live in the drawing and drop in the same undo step when the structure they were built from changes, in the engine and in the window alike.
- **Databases:** one SQLite file per database with plain-English tables, specified in [`docs/DATABASE.md`](docs/DATABASE.md). Searches screen fingerprints held in memory as numpy arrays before RDKit confirms a match, imports and exports run as background jobs in batches, and the window pages records in blocks of 100 into pooled rows, so large tables never rebuild.
- **Family integration:** the shared structure library is plain files written atomically, specified for sibling apps in [`docs/LIVE_STRUCTURES.md`](docs/LIVE_STRUCTURES.md); a live drawing is an ordinary drawing linked to its library item, and the desktop shell registers `formai://` with tauri-plugin-deep-link. HELM is read and written by FormChem's own parser and monomer data, and xtb and CREST (LGPL-3.0) run only as separate programs you install.
- **Format:** `.fchem` is a zip package around `document.json`, specified in [`docs/FORMAT.md`](docs/FORMAT.md), which both the engine and the window implement.

## Run it from source

Prefer it in your browser, or want to contribute? Run the web UI straight from this repo.

**Requires:** Python 3.12+ and Node 20.19+.

```sh
git clone https://github.com/nodemode-dev/formchem.git
cd formchem
./formchem install   # backend venv and frontend packages
./formchem           # web UI at http://localhost:5220
```

`./formchem desktop dev` opens the desktop window instead. On Windows use `formchem.bat install` and `formchem.bat`. The engine listens on `127.0.0.1:8220` (MCP at `/mcp`); `FORMCHEM_DATA_DIR` moves the data folder from `~/formchem`.

> [!IMPORTANT]
> **Status:** in development, in a public repository since 5 December 2026. This version draws, checks and analyses structures and reactions, with stereochemistry, query structures and calculated properties, from 0.7.0 reads and writes the common chemistry files, exports pictures, prints, copies and pastes, and converts files on the command line, from 0.8.0 lets agents draw, edit, check and convert directly, from 0.9.0 reads and writes chemical names, predicts NMR spectra and opens JCAMP-DX spectra, from 0.10.0 builds structures in 3D, searches conformers, opens PDB and mmCIF files and extracts their ligands, from 0.11.0 keeps structure databases and a lab notebook, from 0.12.0 shares live structures and a structure library with the other Form apps, works from the keyboard with spoken atoms, reads and writes HELM, and runs xtb and CREST you install, and from 0.13.0 opens the files the system hands the desktop app (databases, PDB, CIF, mmCIF and JCAMP-DX included) with document icons for `.fchem` and `.fcdb`, carries its whole data folder in the desktop app so names and HELM work there, and comes with demos, the manual and a parity score, and from 0.14.0, the parity pass, lays out reaction schemes, applies journal styles to drawings you have, fuses rings and templates by clicking, reads condensed labels, keeps several pages, exports journal-ready pictures, predicts IR, MS and NMR tables, and adds 3D energy terms, surfaces, proteins by id and crystal packing, a periodic table and 27 agent tools. 0.14.1 is the current release (0.14.0 with a 3D View that fills the window), and with it all fourteen phases of the plan are built. The 0.7.0 to 0.14.0 desktop apps have not been run on a Mac or on Windows yet (the 0.13.0 and 0.14.0 Linux packages were built through formcompiler and run), 0.8.0's agent tools were checked over stdio and HTTP, 0.9.0's and 0.10.0's in process and 0.11.0's and 0.12.0's over HTTP, not yet with a real Claude Code or Codex client, the NMR accuracy figures rest on approximate reference shifts, the 3D View ran on software WebGL only, no sibling app has opened a live structure yet, no real screen reader has been run, and xtb and CREST were checked with stand-in programs only. Nothing is built or released for download yet.

**Contributing:** branch from `main`, keep changes to source here, and leave packaging and releases to FormCompiler. See [`CONTRIBUTING.md`](CONTRIBUTING.md), [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md), [`.docs/BRANCHING.md`](.docs/BRANCHING.md) and [`AGENTS.md`](AGENTS.md). Report security issues privately as [`SECURITY.md`](SECURITY.md) describes.

## Build it yourself

The desktop app builds from this repository on the system it is for. Released builds come from FormCompiler, which signs them; a build you make is unsigned and has no update key.

**macOS and Linux.** `./build_app` (the same as `./formchem desktop build`) does everything from a fresh clone and writes `build_app.log`:

1. Checks the system: the Xcode Command Line Tools on macOS; on Linux WebKitGTK 4.1 and the Tauri build packages, which it offers to install with apt-get (Fedora gets the dnf line). Then Python 3.12+, Node 20.19+, and Rust from rustup, which it offers to install when missing (`--yes` answers for you). It stops when rustc and cargo come from different installs or rustc builds for the wrong architecture.
2. Creates `backend/venv` and installs the engine's packages and PyInstaller (`requirements*.txt`, the macOS files on a Mac), and runs `npm ci` in `frontend/`; both are skipped when nothing changed since the last build (`--reinstall` forces them). It checks that the Tauri CLI and every Tauri plugin share major.minor with their crates in `Cargo.lock`.
3. Builds the window (`npm run build`) and freezes the engine with PyInstaller, with the built window, the notices, the template library and the engine's whole data folder (names, HELM monomers, demos) inside, and RDKit, Indigo and fontTools collected. On macOS the engine is a folder copied to `src-tauri/engine`, flattened so the bundle can carry it and signed when `APPLE_SIGNING_IDENTITY` is set; on Linux it is one file, `src-tauri/binaries/formchem-engine-<target>`, which must pass `--selfcheck`.
4. Bundles with Tauri: `FormChem.app` and a `.dmg` on macOS (registered with Launch Services so `.fchem` and `.fcdb` files show their document icons), a `.deb`, `.rpm` and AppImage on Linux (the `.deb` and `.rpm` install FormChem's file types and document icons), under `src-tauri/target/release/bundle/`. `--bundles`, `--debug`, `--target`, `--clean` and `--config FILE|JSON` (extra Tauri config, as FormCompiler passes it) change that.

The same steps one at a time: `./formchem install` (the venv with the engine's packages, plus the optional ones unless `--lite`, and `npm install`), `./formchem install-desktop` (PyInstaller into the venv, then it stops with the next step if Rust or WebKitGTK is missing, installs the Tauri CLI if needed and runs `./formchem desktop check`), and `./formchem desktop build`.

**Windows.** `build_app.bat` does the same from a fresh clone (`--yes` installs Rust with winget, `--open` opens the output folder), logging to `build_app.log`. Step by step: `formchem.bat install`, `formchem.bat install-desktop` (PyInstaller and the Tauri CLI, then the toolchain check), and `formchem.bat desktop build`, which builds the window, freezes a one-file engine without a console window that must pass `--selfcheck`, and bundles an `.msi` and an NSIS `.exe` installer in `src-tauri\target\release\bundle`.

You need Python 3.12+, Node 20.19+ and Rust everywhere, plus Xcode's Command Line Tools on macOS, WebKitGTK 4.1 on Linux, and WebView2 on Windows (part of Windows 11). The first build compiles several hundred Rust crates. [`.docs/wiki/Desktop.md`](.docs/wiki/Desktop.md) explains the shell and the engine folder, and the manual's [Troubleshooting](docs/MANUAL.md#troubleshooting) and the wiki's [Troubleshooting](.docs/wiki/Troubleshooting.md) list every stop with its fix.

## Repository

| Path | What it is |
|---|---|
| `backend/` | FastAPI engine: documents, chemistry, reactions and analysis, names, NMR prediction and spectra, 3D (conformers, force fields, PDB and mmCIF), structure databases and the lab notebook, the shared structure library and live structures, the file watch, the structure description, HELM, xtb and CREST jobs, file formats and pictures, the conversion command line and edit-live, templates, live channel, terminal dock, extensions, MCP and the agent tools, the agent call log |
| `frontend/` | Vanilla TypeScript and Vite window: the drawing canvas and tools, spectra and the Spectrum editor, the 3D View, the database workspace and the notebook, the Structure Library, keyboard focus and the screen reader announcer, the HELM and xtb dialogs, export, print and clipboard, shell, menus, Home, Preferences, dock |
| `setup/` | Install, boot, build, freeze, convert and agent setup scripts |
| `src-tauri/` | Desktop shell; it starts the engine folder on macOS and the engine sidecar elsewhere, registers the `formai://` link, FormChem's file types and document icons |
| `demos/` | Three offline browser demos (drawing, reactions, 3D) built from the window's code; each opens from its folder with no engine |

Its size, in non-blank lines: about 55,500 of TypeScript, 2,600 of CSS, 42,900 of Python, 804 of Rust (product code, tests excluded, counted by `./formchem counts`; `./formchem counts --check` fails when this line drifts from the code).

Manual: [`docs/MANUAL.md`](docs/MANUAL.md) · Parity with the specifications: [`docs/PARITY.md`](docs/PARITY.md) · Docs: [`.docs/wiki`](.docs/wiki) · Extensions: [`docs/EXTENSIONS.md`](docs/EXTENSIONS.md) · Formats: [`docs/FORMATS.md`](docs/FORMATS.md) · Names: [`docs/NAMES.md`](docs/NAMES.md) · Spectra and NMR: [`docs/SPECTRA.md`](docs/SPECTRA.md) · 3D: [`docs/3D.md`](docs/3D.md) · Databases: [`docs/DATABASES.md`](docs/DATABASES.md) and the contract [`docs/DATABASE.md`](docs/DATABASE.md) · Live structures: [`docs/LIVE-STRUCTURES.md`](docs/LIVE-STRUCTURES.md) and the contract [`docs/LIVE_STRUCTURES.md`](docs/LIVE_STRUCTURES.md) · Accessibility: [`docs/ACCESSIBILITY.md`](docs/ACCESSIBILITY.md) · HELM: [`docs/HELM.md`](docs/HELM.md) · Command line: [`docs/CLI.md`](docs/CLI.md) · Agent tools: [`docs/AGENTS.md`](docs/AGENTS.md) · Agents: [`CLAUDE.md`](CLAUDE.md), [`AGENTS.md`](AGENTS.md) · Contributing: [`.docs/BRANCHING.md`](.docs/BRANCHING.md)

<br>

---

## Maintainers

| Maintainer | Role |
|---|---|
| [@nodemode-ai](https://github.com/nodemode-ai) | Owner |
| [@gbarnai](https://github.com/gbarnai) | Co-owner |

Code owners are set in [`.github/CODEOWNERS`](.github/CODEOWNERS).

## License

FormChem is licensed under the Apache License 2.0 ([`LICENSE`](LICENSE), SPDX `Apache-2.0`). Copyright 2026 NodeAgentc, Inc. Third-party notices: [`NOTICE.md`](NOTICE.md).

<sub>Other vendors' product names appear only to name file formats. FormChem is an independent project and is not affiliated with or endorsed by them.</sub>
