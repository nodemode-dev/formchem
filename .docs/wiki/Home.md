# FormChem

FormChem is the chemical structure drawing suite of the FormAI family: local-first, no account. You draw structures and reactions, FormChem works out what they are (properties, names, stereo, predicted spectra, 3D), and keeps them in drawings, structure databases and a lab notebook on your own computer. It runs in the browser or as a Tauri desktop app on macOS, Windows and Linux, and since v0.17.0 as an Android app, with a local engine that holds every document and an MCP server so Claude Code, Codex, OpenCode, Cursor, Antigravity or Grok Build can work in the same window you see.

**Current version:** v0.19.1 · **Stack:** Python 3.12 and FastAPI engine with RDKit and Indigo, vanilla TypeScript and Vite window, Tauri 2 desktop shell, Kotlin and Chaquopy Android shell · **Platforms:** macOS, Windows, Linux, Android (experimental), web (from the source folder)

## Status at a glance

| Area | State |
| --- | --- |
| Drawing, reactions, annotations, pages, styles | Stable, in daily use since v0.14.0 |
| Analysis, stereo, queries, names, NMR prediction, spectra | Stable |
| 3D, databases, lab notebook, live structures, HELM | Stable on the desktop |
| xtb and CREST | Working, **checked with stand-in programs only** |
| Agents and MCP (104 tools, per-tool consent since v0.15.0) | Stable |
| Chat model providers, OpenCode and Ollama in the dock (v0.17.0) | Working, **in testing** |
| Desktop app on Linux | Built and run under Xvfb for v0.13.0 |
| Desktop app on macOS and Windows | Built by formcompiler; running it has **no recorded check** in this repository |
| Own title bar on Windows and Linux (v0.17.0) | Working, **in testing** |
| Android app (v0.17.0, starts since v0.19.0) | **Experimental**: no device test recorded; RDKit and Indigo features say "Not available on Android" |
| iPad | **Not built** |
| Tests | `backend/tests` (MCP contract), run in CI; no window tests |

## History

| Version | What it brought |
| --- | --- |
| v0.1.0, v0.2.0 | The family skeleton (dispatcher, engine, window, desktop shell, CI) and the family shell (title bar, menus, Home, Preferences, the terminal and agent dock, extensions, Help and updates) |
| v0.3.0, v0.4.0 | Documents and the RDKit chemistry engine; the drawing canvas, its tools and hover keys, and the Analysis panel |
| v0.5.0, v0.6.0 | Reactions and annotations; stereo, queries and analysis |
| v0.7.0 | Formats and exchange: files in and out with a loss report, pictures that open again as the drawing, printing, the clipboard, Standardise, the command line, a fast start on macOS, the dark page and grids |
| v0.8.0 | Agents: 42 MCP tools, Agent Activity with undo and Stop, the agent token |
| v0.9.0 | Names, NMR predictions and JCAMP-DX spectra (52 tools) |
| v0.10.0 | 3D: builds, conformers, minimisation, scans, surfaces, PDB and mmCIF (60 tools) |
| v0.11.0 | Structure databases and the lab notebook (71 tools) |
| v0.12.0 | Family integration: live structures, the shared library, accessibility, HELM, xtb and CREST (77 tools) |
| v0.13.0 | Desktop, release and docs: files from the system, document icons, demos, `docs/PARITY.md` |
| v0.14.0 | The parity pass, the last phase of the plan (104 tools; below) |
| v0.15.0 | Agents only with the person's say: the one-time window code, a fresh agent key each start, agent folders, per-tool consent |
| v0.16.0 | The suite release: Grok Build as the fifth agent program, Install buttons in the dock, 26 themes, Interface Size, the AppImage applications-menu entry, Windows start-up fixes |
| v0.17.0 | Android, model providers for the Chat, OpenCode and Ollama in the dock, FormChem's own title bar on Windows and Linux, macOS menus only in the system menu bar |
| v0.17.1 | The Android build downloads its Python runtime reliably again |
| v0.18.0 | `formchem-engine run mcp` for installed copies, a Windows start that cannot hang on a system question, the dock tour once, the Chat settings without a password store prompt, the Cocoa theme |
| v0.18.1 | Right-click no longer opens the browser's menu |
| v0.19.1 | Questions before unsaved work is lost, recovered drawings on Home, typed labels read as the group they name, files and database imports that come through whole |
| v0.19.0 | FormChem starts on Android, with exports through Android's save sheet, settings that last, touch reach and a window that catches up after time in the background |

v0.14.0 in detail, as the parity pass and the last phase of the plan: Space Reaction with conditions that follow their arrow, stretched arrows, footnotes and wrapping, reacting-centre marks and an arrow badge; journal styles applied to a drawing you already have, per-character text formatting, butt caps and mitred joins; ring and template fusion by clicking, new bond and ring tools, selection drill-down and smart guides; condensed labels as chemistry, a 221-entry abbreviation library, atom and bond properties on hover keys and atom numbers; several pages with Page Setup, headers and footers, table and TLC editing, and undo that restores the selection and takes back agent changes; pictures up to 1200 dpi, TIFF, JPEG, WebP, SVG outlines and PDF/A with a Print dialog; predicted 1H, 13C, IR and MS tables, CIAAW weights, seven adducts, found elemental analysis and polymer formulas; 3D energy terms, constraints, surfaces, bond rotation, proteins by PDB id and crystal packing; a periodic table and a constants window; a template library of whole molecules only; and 27 more agent tools (104). `docs/PARITY.md` now has every v1 row Full (443) or a written decision (117). All fourteen phases of the plan are built.

## Where to go

**User Manual**, for the person using FormChem: [[User-Manual]] (the overview), then [[Manual-Getting-Around]], [[Manual-Menus]], [[Manual-Drawing]], [[Manual-Reactions-and-Annotations]], [[Manual-Chemistry]], [[Manual-Databases-and-Notebook]], [[Manual-Files-and-Export]], [[Manual-Agents-and-Chat]], [[Manual-Android]], [[Manual-Keyboard]] and [[Manual-Tasks]]. The repository's one-page manual is `docs/MANUAL.md` (it describes v0.14.0).

**Developer pages:**

| Page | What it covers |
| --- | --- |
| [Getting Started](Getting-Started) | Install, boot, your first structure, the dispatcher commands, ports and the data folder |
| [Drawing](Drawing) | The tools and ring and template gestures, the hover keys and key conflicts, selecting and transforming, drawing with the keyboard alone, journal styles and text formatting |
| [Grid and Page](Grid-and-Page) | The dark page, grid types and snapping, rulers, and making structures larger or smaller on the sheet |
| [Annotations](Annotations) | Arrows, symbols, brackets, shapes, tables, TLC plates, orbitals, pictures, captions, arranging and grouping, templates, Find and rulers |
| [Reactions](Reactions) | Reaction schemes, Space Reaction, footnotes and wrapping, roles, atom mapping and reacting centres, balance, stoichiometry with the density table, RXN and reaction SMILES |
| [Templates](Templates) | The library of whole molecules, the Template tool that attaches and fuses, glassware, and your own templates |
| [Printing and pages](Printing-and-Pages) | Several pages, Page Setup, headers and footers, Fit Page to Drawing, and the Print dialog |
| [Keyboard Shortcuts](Keyboard-Shortcuts) | Every bound key (unchanged since v0.14.0), the hover keys, and the keys the browser or system keeps |
| [Stereo and Queries](Stereo-and-Queries) | CIP labels, enhanced stereo groups, wedges, abbreviations, query atoms and bonds, substructure search, SMARTS, R-groups and Markush structures |
| [Analysis](Analysis) | Calculated properties with their methods, adducts and the isotope pattern, found elemental analysis, predicted spectra tables, Copy Analysis and Check Structure |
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
| [Agents and MCP](Agents-and-MCP) | The MCP server and its 104 tools, the transports, the dock and the Chat's providers, how Claude Code, Codex, OpenCode, Cursor, Antigravity and Grok Build connect, the agent token, skills, consent and Stop |
| [Agent Activity](Agent-Activity) | Every call agents made with undo for the latest one, the editing chip with Stop, and the call log |
| [Terminal](Terminal) | The terminal and agent dock |
| [Extensions](Extensions) | Form extensions in FormChem |
| [Project Format](Project-Format) | The `.fchem` document |
| [Architecture](Architecture) | The engine, the live channel and the window |
| [Desktop](Desktop) | The Tauri shell, the title bar per platform, the engine folder on macOS and the sidecar elsewhere, startup, opening files from the system, file associations and document icons per platform, deep links and start-up failures |
| [Android](Android) | The APK: how it is built with Chaquopy and formcompiler's Android extra, RDKit.js in the window, what works and what does not, saving through ACTION_CREATE_DOCUMENT, Termux |
| [Troubleshooting](Troubleshooting) | The doctor and desktop check, start-up failures, window and agent problems, refused extensions, build stops, Android, and their fixes |
| [Development Workflow](Development-Workflow) | Repo rules, CI, commits and the branch model |
| [Releasing](Releasing) | The release flow through formcompiler, the version sites, formcompiler's contract as it runs and what the frozen engine carries |

The branch model, pull requests and tags are in `.docs/BRANCHING.md`.

## Editing this wiki

The source of truth is `.docs/wiki/` in this repository. Edit pages there on a `docs/*` branch and merge through a pull request. The `wiki` workflow (`.github/workflows/wiki.yml`) publishes the folder to the GitHub wiki on every push to main that touches it; direct edits in the GitHub wiki UI are overwritten by the next publish. The GitHub wiki must have one page created by hand once before the first publish, because the workflow pushes to a wiki repository that exists only after that.

Changing a subsystem's contract means updating its page in the same pull request.

Formatting rules for every page: no emoji, and no em dash (use the interpunct `·`, a comma, a colon or parentheses). Versions are written `vX.Y.Z` with dots; times are US Eastern.
