<p align="center"><img src="assets/app-icon/formchem-256.png" width="128" height="128" alt="FormChem icon: a white hexagon with a ring inside it on an orange to violet rounded square"></p>

<h1 align="center">FormChem</h1>

<p align="center">
  <b>Chemistry; the structure drawing suite of the FormAI family.</b><br>
  The family shell on a local engine, growing release by release into a drawing suite for molecules and reactions,<br>
  with an MCP server so an agent works in the same window you see. Local-first, no account.</p>

<p align="center">
  <img alt="version 0.7.0" src="https://img.shields.io/badge/version-0.7.0-eef0f4?style=flat-square">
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
  <a href="#features">Features</a> · <a href="#built-for-agents">Agents</a> · <a href="#extensions">Extensions</a> · <a href="#under-the-hood">Under the hood</a> · <a href="#run-it-from-source">Run from source</a>
</p>

<br>

## Features

FormChem draws structures and reactions: draw on the canvas with the mouse or the keyboard, annotate with arrows, brackets, shapes, tables and TLC plates, and the chemistry engine checks every change, reads reaction schemes, maps their atoms, works out the amounts, labels stereochemistry and computes properties with the method behind each number. Drawings go out as chemistry files and as pictures that open again as the drawing, through the clipboard to other programs, and whole files convert on the command line.

<table>
  <tr>
    <td width="33%" valign="top"><h3>Drawings</h3><code>.fchem</code> documents kept by the engine, with undo per drawing (one step per gesture, command or agent call), autosave, Save, Save As, Save a Copy and Recent on Home. Files from other programs open as new drawings with a report of anything that changed on the way in, or File > Import adds them to the open drawing.</td>
    <td width="33%" valign="top"><h3>Canvas and tools</h3>A tool rail with selection and lasso, ten bond kinds, chains, benzene and rings of 3 to 8, atom labels, text, eraser, hand and zoom. Structures render in the 1996 journal style with bundled Arimo, and the canvas patches only what changed.</td>
    <td width="33%" valign="top"><h3>Hover keys</h3>Point at an atom or a bond and press a key: elements and two-letter symbols, charges, radicals, chains of 1 to 9 carbons, rings, phenyl, bond orders, wedges, hashes and double-bond placement. Arrow keys and Enter draw without the mouse.</td>
  </tr>
  <tr>
    <td width="33%" valign="top"><h3>Chemistry engine</h3>RDKit in the engine works out canonical SMILES, CXSMILES, InChI, InChIKey, formula and masses after each change, flags valence problems on the canvas, and powers Clean Up, Lay Out, Standardise and Check Structure. The 2D layout scores several candidates and swings crowded groups apart, so Taxol's labels no longer touch.</td>
    <td width="33%" valign="top"><h3>Analysis panel</h3>Formula, masses, m/z and elemental analysis, plus cLogP, TPSA, molar refractivity, donors, acceptors, rotatable bonds and the rule of five, each with its method, and the isotope pattern with adduct m/z. Copy Analysis takes it all as text.</td>
    <td width="33%" valign="top"><h3>Arrange and style</h3>Duplicate, delete, flip, rotate, align and distribute the selection; Drawing preferences set the default style and its bond length, widths and label size; element colours, carbon labels and stereo labels on request.</td>
  </tr>
  <tr>
    <td width="33%" valign="top"><h3>Reactions</h3>Perceive Reactions reads reactants, products, reagents and conditions around each arrow, multi-step schemes included. Atom mapping with reacting bonds, balance checks with suggested coefficients, and reaction SMILES and RXN in and out.</td>
    <td width="33%" valign="top"><h3>Annotations</h3>Fifteen arrow types and anchored electron-pushing arrows, plus signs, brackets, shapes, lines, tables, TLC plates, orbitals, pictures and attached captions, with handles, stacking order and groups.</td>
    <td width="33%" valign="top"><h3>Stoichiometry and templates</h3>A stoichiometry panel for moles, equivalents, the limiting reagent and yields, insertable as a table, and 206 original templates from rings to glassware. Find and rulers with guides.</td>
  </tr>
  <tr>
    <td width="33%" valign="top"><h3>Stereochemistry</h3>CIP labels from the new rules (R, S, r, s, E, Z), enhanced stereo groups (abs, AND, OR) and the chiral flag, Assign Wedges, and abbreviations from a library of 106 that contract and expand without losing an atom.</td>
    <td width="33%" valign="top"><h3>Queries and R-groups</h3>Atom lists, generic atoms and query bonds drawn as tags, Find Substructure by selection or SMARTS, SMARTS and V3000 query molfiles, and R-group definitions with Markush enumeration.</td>
    <td width="33%" valign="top"><h3>Structure check</h3>A panel of errors, warnings and notes with a code each, from valence and charges to wedges, overlaps and R-group gaps. Click a row to select its atoms, or fix wedges and abbreviations in one step.</td>
  </tr>
  <tr>
    <td width="33%" valign="top"><h3>Chemistry files</h3>Molfile V2000 and V3000, SD, RXN, RD, SMILES, CXSMILES, reaction SMILES, SMARTS, InChI and InChIKey, CML, CDXML and CDX in and out, each export with a report of exactly what the format could not keep.</td>
    <td width="33%" valign="top"><h3>Pictures and print</h3>PNG up to 600 dpi, SVG with embedded font subsets, PDF and EPS, for the page, the selection or each structure, with the editable drawing kept inside so the picture opens again as the drawing. Print at real size.</td>
    <td width="33%" valign="top"><h3>Clipboard</h3>Copy puts the drawing, SMILES and a picture on the clipboard at once; Copy As picks SMILES, CXSMILES, Molfile, InChI, InChIKey, SMARTS, SVG, PNG or CDXML; Paste reads all of them back, and Paste Special lets you choose.</td>
  </tr>
  <tr>
    <td width="33%" valign="top"><h3>Command line</h3><code>./formchem convert</code>, <code>batch</code>, <code>descriptors</code> and <code>render</code> work on whole files and folders (10,000 SD records to SMILES in about a second and a half), with optional standardising and a report of every record that failed.</td>
    <td width="33%" valign="top"><h3>Dark page and grids</h3>A dark drawing page, on by default, that keeps element colours readable and never reaches exports. Line, dot, cross, isometric and hexagonal grids with their own spacing, kept per drawing, and Snap to Grid.</td>
    <td width="33%" valign="top"><h3>Size on the sheet</h3>Drag a corner handle, or use Arrange > Scale, Scale Up and Scale Down, to make structures larger or smaller on the page by percent or bond length, with their labels and line widths or without.</td>
  </tr>
  <tr>
    <td width="33%" valign="top"><h3>MCP server</h3>Fourteen tools over HTTP and stdio: agents see the open drawings with their formulas, run the same commands as the menus, perceive, map, export and measure reactions, and read properties, structure checks, stereo and substructure hits.</td>
    <td width="33%" valign="top"><h3>The family shell</h3>Home, Preferences, twelve menus with full keyboard use (those that do not fit fold into More menus), Find a Command, the terminal and agent dock, Help and updates, in 26 interface languages.</td>
    <td width="33%" valign="top"><h3>Form extensions</h3>Extensions installed by FormPortal run in a sandboxed frame from the Extensions menu and panel, and ask before they read or change a drawing.</td>
  </tr>
</table>

### Coming next

- Drawing tools for agents: atoms and bonds by id, rendering and conversion (0.8.0)
- Names, predicted spectra and spectrum viewing
- 3D models of molecules
- A local structure database with search

## Built for agents

The engine's MCP server drives the same command catalogue as the window through `get_context`, `list_commands`, `run_command`, `extensions_list`, `extension_command` and `handoff`, plus four reaction tools (`perceive_reactions`, `map_reaction`, `export_reaction`, `reaction_stoichiometry`) and four analysis tools (`properties`, `check_structure`, `stereo`, `substructure`). Reading is always open; the window asks before an outside agent changes anything. `get_context` lists the open drawings with their formulas, and `run_command insert-smiles {"smiles": "c1ccccc1O"}` puts a structure on the canvas as one undo step. The 0.7.0 commands run the same way: exports and Print, Copy As, Standardise, Scale, Dark Page and the grid commands. Dedicated drawing tools for agents arrive in 0.8.0.

```sh
./formchem agents install    # writes .mcp.json, .codex/config.toml, .cursor/mcp.json and Antigravity's ~/.gemini/config/mcp_config.json, installs the skills
./formchem cli list          # the window's command catalogue; run needs the window open and counts as an outside agent (it asks there)
./formchem mcp               # MCP server on stdio for Claude Code, Codex, Cursor and Antigravity
```

See [`AGENTS.md`](AGENTS.md).

## Extensions

FormChem hosts Form extensions (Form Extension Contract, API 1): FormPortal installs them, form.ext runs them from a folder while you make them. They appear in the Extensions menu, the Extensions panel and the command palette, run in a sandboxed frame, and ask before they read or change a document. Agents reach them with the MCP tools `extensions_list` and `extension_command` or `./formchem cli extensions`.

## Under the hood

- **Engine:** a FastAPI service holds every document; each change is a JSON op with an inverse, broadcast to every window and agent. RDKit and Indigo are the chemistry core.
- **Window:** vanilla TypeScript and Vite, with an inline-SVG icon set and no UI framework.
- **Desktop:** a Tauri 2 shell around the same window, with the engine frozen by PyInstaller. On macOS it ships as a folder inside the app, so nothing is unpacked at launch (the one-file engine it replaces made the app take about 30 seconds to open); on Linux and Windows it is still a one-file sidecar.
- **Pictures:** built from the drawing off screen, never from the canvas; PDF and EPS come from FormChem's own writer, with fontTools for the label fonts.
- **Format:** `.fchem` is a zip package around `document.json`, specified in [`docs/FORMAT.md`](docs/FORMAT.md), which both the engine and the window implement.

## Run it from source

Prefer it in your browser, or want to contribute? Run the web UI straight from this repo.

**Requires:** Python 3.12+ and Node 20.19+.

```sh
git clone git@github.com:nodemode-dev/formchem.git
cd formchem
./formchem install   # backend venv and frontend packages
./formchem           # web UI at http://localhost:5220
```

`./formchem desktop dev` opens the desktop window instead. On Windows use `formchem.bat install` and `formchem.bat`. The engine listens on `127.0.0.1:8220` (MCP at `/mcp`); `FORMCHEM_DATA_DIR` moves the data folder from `~/formchem`.

> [!IMPORTANT]
> **Status:** in development, and the repository is private until the first release. This version draws, checks and analyses structures and reactions, with stereochemistry, query structures and calculated properties, and from 0.7.0 reads and writes the common chemistry files, exports pictures, prints, copies and pastes, and converts files on the command line; agent drawing tools, names, spectra and 3D come in later versions. The 0.7.0 desktop app has not been run on a Mac yet. Nothing is built or released for download yet.

**Contributing:** branch from `main`, keep changes to source here, and leave packaging and releases to FormCompiler. See [`CONTRIBUTING.md`](CONTRIBUTING.md), [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md), [`.docs/BRANCHING.md`](.docs/BRANCHING.md) and [`AGENTS.md`](AGENTS.md). Report security issues privately as [`SECURITY.md`](SECURITY.md) describes.

## Repository

| Path | What it is |
|---|---|
| `backend/` | FastAPI engine: documents, chemistry, reactions and analysis, file formats and pictures, the conversion command line, templates, live channel, terminal dock, extensions, MCP |
| `frontend/` | Vanilla TypeScript and Vite window: the drawing canvas and tools, export, print and clipboard, shell, menus, Home, Preferences, dock |
| `setup/` | Install, boot, build, freeze, convert and agent setup scripts |
| `src-tauri/` | Desktop shell; it starts the engine folder on macOS and the engine sidecar elsewhere |

Docs: [`.docs/wiki`](.docs/wiki) · Formats: [`docs/FORMATS.md`](docs/FORMATS.md) · Command line: [`docs/CLI.md`](docs/CLI.md) · Agents: [`CLAUDE.md`](CLAUDE.md), [`AGENTS.md`](AGENTS.md) · Contributing: [`.docs/BRANCHING.md`](.docs/BRANCHING.md)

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
