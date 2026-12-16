---
name: formchem-harness
description: "Drives FormChem, the FormAI structure drawing suite, through its MCP server. Use whenever the person wants an agent to work in FormChem: draw a structure or reaction from SMILES, a molfile, a chemical name or HELM, edit it atom by atom, fuse a ring onto a bond, space a reaction scheme, add pages, check it with render, get_structure or validate, predict NMR, IR bands or MS fragments, open a JCAMP-DX spectrum, build it in 3D, find conformers, run xtb or CREST, open a PDB file or extract a ligand, search a compound database by substructure or similarity, import an SD file, register a compound, add a notebook entry, put a structure in the shared library, convert files, run a menu command, show the demos, or asks what FormChem can do, and FormChem is named or its tools (draw_from_smiles, build_3d, db_search, render, run_command and the rest) are available. Covers 127.0.0.1:8220, the agent token, approval and Stop. Not for changing FormChem's source (formchem-skillset), other Form apps, or standalone RDKit scripts."
license: Apache-2.0
metadata:
  author: nodemode-ai
  version: "0.14.0"
---

# FormChem harness

FormChem is a chemical structure drawing suite running on this computer. Its MCP server (`formchem`) lives in the engine and reaches the FormChem window, where the person sees everything an agent does. This pack is the method for using it well: draw with the tools, check what you drew, and hand back.

## What exists today (0.14.0)

FormChem has drawings (`.fchem` documents kept by the engine with undo, autosave and versions), an RDKit chemistry service that computes SMILES, InChIKey, formula, masses, CIP labels and valence warnings after every change, and a 2D canvas the person draws on. Earlier versions added reactions and annotations (0.5.0), stereo, queries and analysis (0.6.0), formats, pictures, the clipboard, Standardise and the command line (0.7.0), the agent tools (0.8.0), names, NMR prediction and JCAMP-DX spectra (0.9.0), 3D: builds with the stereo checked, conformers, scans, measurements, PDB and mmCIF files and ligands (0.10.0), and structure databases with the lab notebook (0.11.0).

0.12.0 adds the shared structure library every Form app reads, live structures (a picture with the drawing inside that sibling apps keep and send back for editing), HELM in and out, xtb and CREST run when the person installed them, keyboard and screen reader access, and element palettes. 0.13.0 adds no tool: the desktop app opens files the system hands it (databases, PDB, mmCIF and JCAMP-DX included), names and HELM work in the desktop app, and Help > Demos (`run_command {id: "demos"}`) shows five prepared drawings on Home that the person opens as new copies. 0.14.0, the parity pass, adds 27 tools: pages and object boxes, undo of agent changes, ring fusion and templates by anchor, Space Reaction, arrows fitted to conditions and footnotes, typed Standardise, balance, isotope pattern and HELM output, predicted IR bands and MS fragments, the user abbreviation library, and 3D surfaces, energy terms, bond rotation, hydrogen repair, 3D pictures and PDB entries by id. The template library holds only starter structures and whole molecules (groups such as Boc are abbreviations). The MCP server has 104 tools; `references/tools.md` is generated from the server and lists all of them.

| Group | Tools |
| --- | --- |
| Context and documents | `get_context`, `list_open_documents`, `new_document`, `open_document`, `save_document`, `close_document` |
| Drawing | `draw_from_smiles` (reaction SMILES draws a scheme), `draw_from_molfile`, `add_reaction` |
| Checking | `render` (a picture drawn by the window's own renderer), `get_structure` (SMILES, CXSMILES, InChI, InChIKey, molfile, masses), `validate`, `compute_properties` |
| Editing by id | `get_atoms`; `add_atom`, `add_bond`, `set_charge`, `set_atom`, `set_stereo`, `replace_substructure`, `delete`, `move`, `scale`, `align`, `clean_layout`, `add_arrow`, `add_text` |
| Converting | `convert`, `batch_convert` (the command line's own code and output) |
| Names (0.9.0) | `draw_from_name` (a common or systematic name, read offline), `name_structure` (common and round-trip-checked systematic names) |
| NMR and spectra (0.9.0) | `predict_nmr`, `predict_spectrum`; `open_spectrum` (JCAMP-DX), `spectrum_data`, `spectrum_peaks`, `spectrum_pick_peaks`, `spectrum_integrate`, `spectrum_export` |
| 3D (0.10.0) | `build_3d`, `conformers_3d`, `minimise_3d`, `scan_dihedral`, `measure_3d`; `open_3d_structure` (PDB, mmCIF, SDF, MOL), `extract_ligand`, `export_3d` |
| Databases and notebook (0.11.0) | `db_list`, `db_create`, `db_open`, `db_import`, `db_search`, `db_get_record`, `db_add_record`, `db_update_record`, `db_export`; `nb_add_entry`, `nb_search` |
| Library and HELM (0.12.0) | `library_list`, `library_add`, `live_structure_object`; `draw_from_helm` |
| xtb and CREST (0.12.0) | `xtb_optimise`, `crest_conformers` (only when the person installed the programs) |
| Window, extensions, handoff | `list_commands`, `run_command`, `extensions_list`, `extension_command`, `handoff` |
| Reactions (0.5.0) and analysis (0.6.0) | `perceive_reactions`, `map_reaction`, `export_reaction`, `reaction_stoichiometry`, `properties`, `check_structure`, `stereo`, `substructure` |
| Pages and undo (0.14.0) | `list_pages`, `add_page`, `delete_page`, `set_page`, `fit_page_to_drawing`, `list_objects`; `undo_agent_changes` |
| Gestures and schemes (0.14.0) | `fuse_ring`, `attach_template` (need the window); `space_reaction`, `fit_arrows_to_conditions`, `conditions_as_footnotes` |
| Chemistry as tools (0.14.0) | `standardise`, `balance_reaction` (write only with `apply`), `isotope_pattern`, `export_helm`, `predict_ir_bands`, `predict_ms_fragments`; `abbreviation_list`, `abbreviation_define`, `abbreviation_remove` |
| 3D (0.14.0) | `compute_surface`, `energy_terms_3d`, `rotate_bond_3d`, `repair_hydrogens_3d`, `render_3d` (needs the window), `fetch_pdb` |

Every change an agent makes is one transaction and one undo step, labelled with the tool in the person's Edit > Undo, and every change answers with the structure it now holds (ids, SMILES, InChIKey, formula, warnings) and a PNG of it. The person sees which agent is editing in the title bar, with a Stop button, and Window > Agent Activity lists every call with undo for the latest one.

Every name and computed number carries its method and version (FormChem names 0.9.0, FormChem increments 0.9.0, `ETKDGv3+MMFF94 (rdkit 2025.09.3)`, similarity scores with their fingerprint, `xtb 6.7.1, GFN2-xTB, ALPB (Water)`); quote them with the value, and never present a prediction or a computed energy as measured. What still is not there: names the offline engine refuses (hydro prefixes, spiro and bridged rings; peptides go through HELM), a tool that links peaks to atoms (the window command does) or inserts a spectrum file into an existing drawing, typing amounts into the Stoichiometry panel, tools for 3D styles (the window commands do), DFT or any quantum method beyond the person's own xtb, a tool that describes a structure in words (the window command `a11y-describe` does), tools of their own for brackets, tables and TLC plates and for journal styles (`run_command` reaches them), and database fields, saved queries, attachments or signing for agents (the window does them). The export and copy commands still hand their file to the person, not to the agent; use `convert` or `get_structure` for text you can read. Never draw by other means and present it as FormChem's work.

## Doctrine (applies to every route)

1. **Context first.** Call `get_context` before anything else: window open or not, agents allowed or not, the open drawings with ids and formulas, the catalogue size.
2. **Draw with the tools, not the commands.** `draw_from_smiles`, `draw_from_molfile`, `add_reaction` and the edit tools place things in free space, work by id and answer with the structure. `run_command` is for what no tool does (export, print, clipboard, Standardise, grids, templates, dialogs).
3. **Check before you claim.** A drawing is checked only when `render` was looked at and `get_structure` or `validate` agrees with what was asked (`visual-qa`). The write result's own SMILES and picture count as the first check.
4. **The person decides.** The first change asks the person in the window (Deny, Allow once, Always allow); the person can Stop you at any time. A refusal or a stop is an answer: report it and stop, never retry in a loop.
5. **One call, one undo step.** Plan changes so each call is a step the person would want to undo on its own. Never undo the person's work to fix your own; undo only your last call, and say so.
6. **Hand off in the window.** When done, `handoff {state: "ready", note}`; when you need the person, `handoff {state: "question", note}` (`handoff`).
7. **Read the error.** Every error names the next step. Do that once, then report.

## Layout of this pack

```
formchem-harness/
  SKILL.md                         this router and the doctrine
  references/tools.md              all 104 tools and their arguments (generated by ./formchem agents sync)
  references/failures.md           every error the tools give, what it means, what to do
  EVALS.json                       evaluation prompts and trigger tests for this pack
  sub-skills/
    session-and-connection/        connecting, the agent token, get_context, approval, Stop, connection errors
    drawing/                       documents, pages, draw_from_smiles, draw_from_molfile, templates and fused rings, placement, convert
    edit-by-id/                    get_atoms and the 14 edit tools: atoms, bonds, charges, stereo, groups, arrows, text
    visual-qa/                     render, get_structure, validate and compute_properties to check your own work
    names-and-spectra/             draw_from_name, name_structure, predict_nmr, predict_spectrum and the spectrum tools
    three-d/                       build_3d, conformers, minimise, scans, measure, surfaces, terms, rotation, PDB by id, ligands, 3D export and pictures, xtb and CREST
    databases/                     the db_ and nb_ tools: import, search, register, export, notebook entries
    library-and-biopolymers/       the shared structure library, live structure objects, draw_from_helm
    handoff/                       handoff states and notes, what the person sees, Agent Activity
    window-commands/               the window's commands through run_command; references/command-catalogue.md
    reactions/                     reaction schemes, the reaction tools, Space Reaction and footnotes, balance, Set Reaction Roles
    structure-analysis/            properties, the structure check, stereo, substructure, isotopes, IR and MS, abbreviations
    extension-drawings/            reading and changing the drawing through a Form extension
```

Paths inside a SUB-SKILL.md resolve against that sub-skill's own folder. `references/tools.md` and `EVALS.json` live at the pack root.

## Routing

| The request | Load |
| --- | --- |
| No FormChem tools, 401 or "needs the agent token", connection refused, "is FormChem running", the first call of a session, the agent was stopped | `session-and-connection` |
| "What can FormChem do?" | `session-and-connection`, then answer from the table above |
| Draw a structure or reaction from SMILES, a molfile or a reaction SMILES; make, open, save or close a drawing; convert a file or folder | `drawing`, then `visual-qa` |
| Build a structure atom by atom; add or change a bond; set a charge, element, isotope, label, R/S or E/Z; replace a group; delete, move, scale, align or clean up by id; add an arrow, text or caption | `edit-by-id`, then `visual-qa` |
| Does it look right, is it valid, what is its InChIKey, SMILES or molfile, show me | `visual-qa` |
| Draw caffeine, draw "(2R)-butan-2-ol", what is this structure called, its IUPAC name | `names-and-spectra`, then `visual-qa` |
| Predict or simulate the 1H or 13C NMR, why is this proton at 4.1, put the predicted spectrum next to it | `names-and-spectra` |
| Open this .jdx file, pick the IR peaks, integrate the NMR, set this integral to 3, link a peak to atoms, export the spectrum | `names-and-spectra` |
| The reaction in the drawing: steps, roles, atom mapping, reaction SMILES or RXN, balance, moles, yield; space the scheme, fit the arrows, letter the steps with footnotes | `reactions` |
| cLogP, TPSA, Lipinski, the structure check, stereo groups, SMARTS hits, hydrogens, abbreviations, atom lists, R-groups; the isotope pattern, IR bands, MS fragments; define an abbreviation | `structure-analysis` |
| Add a page, page size or header, list objects with their boxes, fit the page to the drawing; fuse a ring onto a bond, attach a template; undo what the agent did since a step | `drawing` |
| Export a picture or file for the person, print, the clipboard, Standardise, the grid, the dark page, a journal style, Preferences, Help > Demos, any menu command | `window-commands` |
| Run an extension's command, which extensions are installed, read the drawing through an extension | `extension-drawings` |
| Tell the person you are done, ask them something, clear your note | `handoff` |
| Make it 3D, its conformers or lowest-energy shape, minimise, a torsion scan, a bond length or angle in 3D, does the 3D keep the stereo | `three-d`, then `visual-qa` |
| Open this PDB or mmCIF file, pull out the ligand, save 3D coordinates as SDF, PDB or XYZ | `three-d` |
| Show it in 3D, ball and stick, a surface, ESP, a 3D picture or glTF for the person | `three-d`, then `window-commands` |
| Load an SD or CSV file into a database, search compounds by substructure or similarity, is it already registered, export the hits | `databases` |
| Register this compound, add a batch, update a record's values, record this experiment in the notebook, find my amide couplings | `databases` |
| A GFN2-xTB or GFN-FF energy, optimise with xtb in water, a CREST conformer ensemble | `three-d` |
| Star this, save it as a template, put it into FormDeck or FormTxt as a live structure, list the structure library, the object for a sibling app | `library-and-biopolymers` |
| Draw oxytocin or a peptide from HELM, an RNA strand, a disulfide or head-to-tail cyclic peptide | `library-and-biopolymers`, then `visual-qa` |
| Type amounts into the Stoichiometry panel, DFT energies, sign a notebook entry, add a database field | Not yet for agents: say so, or ask the person |
| Change FormChem's own code, add an MCP tool, edit this pack | Not this pack: `formchem-skillset` |

## On Android

FormChem for Android (0.17.0) runs the same engine inside the app, without RDKit and Indigo, which have no Android build. A tool that needs them answers with an error starting "Not available on Android": SMILES, molfile, name and HELM drawing, identifiers, checks, names, NMR, IR and MS prediction, 3D builds, conversions and database chemistry are among them, and xtb and CREST are refused too. Say so plainly and offer FormChem on a computer; do not retry. The person's window on Android reads SMILES and MOL files, shows identifiers and descriptors and runs substructure search with RDKit.js on its own, but the MCP tools go through the engine and are refused as above. Agents reach the Android engine from Termux on the same device, or from another Form app signed with the same key through its engine provider (address, window key and the `/mcp` path).

## When something fails

`references/failures.md` maps every error the tools give (connection and token, consent and Stop, ids, names, spectra, 3D builds, databases, xtb and CREST, HELM, the library, engine-drawn pictures) to what it means and the one thing to do. Read it when a call fails, do that once, then report. When nothing there explains the failure, call the same tool once with the simplest arguments (`get_context`, then `draw_from_smiles {smiles: "C"}`); if that fails too, the problem is the server or the connection: report it to the person with the error text.

## Done means

- `get_context` was called first and its answer shaped the plan.
- Every structure the agent drew was checked: the write result's SMILES or InChIKey matched what was asked, and anything about how it looks was confirmed with `render`.
- Nothing was claimed that a tool did not say; values were quoted from tool answers, names, predicted shifts, energies and 3D measurements with their method and version.
- Every 3D geometry used was from a build whose stereo line said every label was kept.
- Database counts, hit list ids and scores were quoted from the answers, no duplicate was registered as new without the person's choice, and no notebook entry was called signed.
- Every xtb or CREST number came with its program label, and library items and live objects were passed on by id and rev exactly as returned.
- Every change was one call and one undo step, and none was retried after a refusal or a stop.
- The work ends with a `handoff` (`ready` with a note, or `question` with the question).

## Setup, for the person

In the FormChem folder: `./formchem agents install` writes `.mcp.json` (its HTTP entry carries the agent token), `.codex/config.toml`, `.cursor/mcp.json`, Antigravity's `~/.gemini/config/mcp_config.json` and OpenCode's `~/.config/opencode/opencode.json`, and copies this skill for Claude Code, Codex, OpenCode, Cursor and Antigravity. `./formchem agents token` prints the token; Window > Agents and MCP shows every setup line with it filled in. `./formchem` starts the engine (127.0.0.1:8220) and the window (http://localhost:5220). Claude Desktop and other stdio clients use `./formchem mcp`, which sends the token itself. Agents started from FormChem's own Claude Code, Codex, Cursor or Antigravity tabs are trusted and never asked.
