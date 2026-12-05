# FormChem

FormChem is the chemical structure drawing suite of the FormAI family: local-first, no account, on macOS, Windows and Linux. It runs in the browser or as a Tauri desktop app, with a local engine that holds every document, and an MCP server so Claude Code, Codex, Cursor or Antigravity can work in the same window you see.

FormChem is in development. 0.1.0 is the family skeleton (dispatcher, engine, window, desktop shell, CI) and 0.2.0 the family shell (title bar, menus, Home, Preferences, the terminal and agent dock, extensions, Help and updates). 0.3.0 added documents and the RDKit chemistry engine, 0.4.0 the drawing canvas, its tools and hover keys, and the Analysis panel, 0.5.0 reactions and annotations: arrows and the other drawn objects, reaction perception, atom mapping, balance and stoichiometry, the template library, Find and rulers, and 0.6.0 stereo, queries and analysis: CIP labels and enhanced stereo, abbreviations, query structures and R-groups, calculated properties with their methods, the structure check and the isotope pattern. 0.7.0 is formats and exchange: chemistry files in and out with a report of what each format loses, pictures (PNG, SVG, PDF, EPS) that open again as the drawing, printing, the clipboard, Standardise and a command line for whole files, plus what the first desktop test asked for: a fast start on macOS, a clearer 2D layout, the dark page, resizing on the sheet and grids. 0.8.0 is agents: 42 MCP tools with which an agent makes and opens drawings, draws structures and reaction schemes from SMILES or molfiles, edits them atom by atom by id, reads them back and checks its work with a picture from the window's own renderer, each change one undo step, plus Agent Activity with undo and Stop, and an agent token for the HTTP endpoint. 0.9.0 is names, predictions and spectra: chemical names read into structures and written for them, offline with FormChem's own dictionary, systematic parser and round-trip-checked namer; 1H and 13C NMR spectra predicted by FormChem's own increment method, each value with its method and version; JCAMP-DX spectra opened as spectrum objects with peaks, integrals and multiplets linked to atoms in the Spectrum editor; and ten more agent tools (52). 0.10.0 is 3D: structures built in 3D from the drawing with their stereo checked, conformer searches, minimisation and dihedral scans with the force field and version beside each energy, measurements, surfaces with ESP, a 3D View panel and 3D views placed on the page, PDB and mmCIF files opened as proteins with their ligands, ligands extracted as structures, PNG, glTF and 3D structure exports, and eight more agent tools (60). 0.11.0 is databases and the lab notebook: structure databases in one `.fcdb` SQLite file with your own fields, registration with duplicate rules, exact, substructure, similarity, formula and field search, hit lists and saved queries, table, gallery, form and plot views, SD, SMILES and CSV import and export, notebook entries with schemes, stoichiometry, products and signing, `./formchem db`, eleven more agent tools (71), and a new app icon. 0.12.0 is family integration: live structures that keep their drawing inside when copied into other Form apps and come back editable, a shared structure library every Form app reads, a bar when a file changes on disk, keyboard and screen reader access with spoken atoms and a structure summary, high-contrast and colour-blind safe element colours, peptides and nucleic acids in HELM, xtb and CREST run when you have installed them, `./formchem edit-live`, and six more agent tools (77). Desktop builds, file associations, demos and the manual come next.

| Page | What it covers |
| --- | --- |
| [Getting Started](Getting-Started) | Install, boot, your first structure, the dispatcher commands, ports and the data folder |
| [Drawing](Drawing) | The tools, the hover keys, drawing with the keyboard alone, and styles |
| [Grid and Page](Grid-and-Page) | The dark page, grid types and snapping, rulers, and making structures larger or smaller on the sheet |
| [Annotations](Annotations) | Arrows, symbols, brackets, shapes, tables, TLC plates, orbitals, pictures, captions, arranging and grouping, templates, Find and rulers |
| [Reactions](Reactions) | Reaction schemes, roles, atom mapping, balance, stoichiometry, RXN and reaction SMILES |
| [Stereo and Queries](Stereo-and-Queries) | CIP labels, enhanced stereo groups, wedges, abbreviations, query atoms and bonds, substructure search, SMARTS, R-groups and Markush structures |
| [Analysis](Analysis) | Calculated properties with their methods, the isotope pattern, Copy Analysis and Check Structure |
| [Names](Names) | Structure from Name, pasting a name, the Name section and Copy Name, what names are read and refused |
| [Spectra and NMR](Spectra-and-NMR) | JCAMP-DX spectra, the Spectrum editor, peaks, integrals and links to atoms, predicted 1H and 13C NMR |
| [3D](3D) | The 3D View, Build 3D from 2D, conformers, minimising, dihedral scans, measuring, surfaces, 3D views on the page, PDB and mmCIF files, ligands, 3D exports, and xtb and CREST |
| [Databases](Databases) | Structure databases: the workspace, fields, Add to Database and duplicates, search, hit lists, saved queries, the plot, import and export |
| [Lab Notebook](Lab-Notebook) | Notebook entries with scheme, stoichiometry, procedure, products and files; search, signing and export |
| [Biopolymers](Biopolymers) | Peptides and nucleic acids from HELM and back, and FormChem's own monomers |
| [Live Structures](Live-Structures) | Copy as Live Structure, the shared Structure Library, editing again from a sibling app, and the file changed bar |
| [Accessibility](Accessibility) | Keyboard focus on atoms and bonds, what is spoken, Describe Structure, element colours |
| [Formats and Export](Formats-and-Export) | Opening chemistry files and the import report, File > Import, exporting pictures that keep the drawing inside, exporting chemistry files, printing |
| [Clipboard](Clipboard) | Copy, Cut, Paste and Paste Special, Copy As, what goes on the clipboard and what each platform can do |
| [Command Line](Command-Line) | Converting files and folders, properties to CSV and pictures of every record, with standardising and the failure report, `./formchem db` for databases and `./formchem edit-live` |
| [Agents](Agents) | The MCP server and its 77 tools, drawing directly and from names and HELM, NMR, spectrum, 3D and xtb, database, notebook and library tools, agent configs, the agent token, skills, consent and Stop |
| [Agent Activity](Agent-Activity) | Every call agents made with undo for the latest one, the editing chip with Stop, and the call log |
| [Terminal](Terminal) | The terminal and agent dock |
| [Extensions](Extensions) | Form extensions in FormChem |
| [Project Format](Project-Format) | The `.fchem` document |
| [Architecture](Architecture) | The engine, the live channel and the window |
| [Desktop](Desktop) | The Tauri shell, the engine folder on macOS and the sidecar elsewhere, startup |
| [Development](Development) | Repo rules, verification and commits |
| [Releasing](Releasing) | Version bumps, compile branches and formcompiler |

These pages are the source of truth in the repository under `.docs/wiki/`. Edit them there; the wiki workflow publishes them.
