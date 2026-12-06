---
name: formchem-harness
description: "Drives FormChem, the FormAI family's chemical structure drawing suite, through its MCP server. Use whenever the person wants an agent to work in FormChem: draw a structure or reaction from SMILES, a molfile, a chemical name or HELM, edit it atom by atom, check it with render, get_structure or validate, predict a 1H or 13C NMR spectrum, open a JCAMP-DX spectrum, build it in 3D, find conformers, run xtb or CREST, open a PDB file or extract a ligand, search a compound database by substructure or similarity, import an SD file, register a compound, add a notebook entry, put a structure in the shared library, convert files, run a menu command, show the demos, or asks what FormChem can do, and FormChem is named or its tools (draw_from_smiles, build_3d, db_search, library_add, draw_from_helm, render, run_command and the rest) are available. Covers 127.0.0.1:8220, the agent token, approval and Stop. Not for changing FormChem's source (formchem-skillset), other Form apps such as FormDeck, or standalone RDKit scripts."
license: Apache-2.0
metadata:
  author: nodemode-ai
  version: "0.13.0"
---

# FormChem harness

FormChem is a chemical structure drawing suite running on this computer. Its MCP server (`formchem`) lives in the engine and reaches the FormChem window, where the person sees everything an agent does. This pack is the method for using it well: draw with the tools, check what you drew, and hand back.

## What exists today (0.13.0)

FormChem has drawings (`.fchem` documents kept by the engine with undo, autosave and versions), an RDKit chemistry service that computes SMILES, InChIKey, formula, masses, CIP labels and valence warnings after every change, and a 2D canvas the person draws on. Earlier versions added reactions and annotations (0.5.0), stereo, queries and analysis (0.6.0), formats, pictures, the clipboard, Standardise and the command line (0.7.0), the agent tools (0.8.0), names, NMR prediction and JCAMP-DX spectra (0.9.0), 3D: builds with the stereo checked, conformers, scans, measurements, PDB and mmCIF files and ligands (0.10.0), and structure databases with the lab notebook (0.11.0).

0.12.0 adds the shared structure library every Form app reads, live structures (a picture with the drawing inside that sibling apps keep and send back for editing), HELM in and out, xtb and CREST run when the person installed them, keyboard and screen reader access, and element palettes. 0.13.0 adds no tool: the desktop app opens files the system hands it (databases, PDB, mmCIF and JCAMP-DX included), names and HELM work in the desktop app, and Help > Demos (`run_command {id: "demos"}`) shows five prepared drawings on Home that the person opens as new copies. The MCP server has 77 tools; `references/tools.md` is generated from the server and lists all of them; the library and HELM tools are in `sub-skills/library-and-biopolymers` and the xtb tools in `sub-skills/three-d`.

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

Every change an agent makes is one transaction and one undo step, labelled with the tool in the person's Edit > Undo, and every change answers with the structure it now holds (ids, SMILES, InChIKey, formula, warnings) and a PNG of it. The person sees which agent is editing in the title bar, with a Stop button, and Window > Agent Activity lists every call with undo for the latest one.

Every name and computed number carries its method and version (FormChem names 0.9.0, FormChem increments 0.9.0, `ETKDGv3+MMFF94 (rdkit 2025.09.3)`, similarity scores with their fingerprint, `xtb 6.7.1, GFN2-xTB, ALPB (Water)`); quote them with the value, and never present a prediction or a computed energy as measured. What still is not there: names the offline engine refuses (hydro prefixes, spiro and bridged rings; peptides go through HELM), a tool that links peaks to atoms (the window command does) or inserts a spectrum file into an existing drawing, typing amounts into the Stoichiometry panel, tools for 3D styles and surfaces (the window commands do), DFT or any quantum method beyond the person's own xtb, a tool that returns HELM text or describes a structure in words (window commands `copy-helm` and `a11y-describe` do), and database fields, saved queries, attachments or signing for agents (the window does them). The export and copy commands still hand their file to the person, not to the agent; use `convert` or `get_structure` for text you can read. Never draw by other means and present it as FormChem's work.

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
  references/tools.md              all 77 tools and their arguments (generated by ./formchem agents sync)
  EVALS.json                       evaluation prompts and trigger tests for this pack
  sub-skills/
    session-and-connection/        connecting, the agent token, get_context, approval, Stop, connection errors
    drawing/                       documents, draw_from_smiles, draw_from_molfile, add_reaction, placement, convert
    edit-by-id/                    get_atoms and the 14 edit tools: atoms, bonds, charges, stereo, groups, arrows, text
    visual-qa/                     render, get_structure, validate and compute_properties to check your own work
    names-and-spectra/             draw_from_name, name_structure, predict_nmr, predict_spectrum and the spectrum tools
    three-d/                       build_3d, conformers, minimise, scans, measure, PDB files, ligands, 3D export, xtb and CREST
    databases/                     the db_ and nb_ tools: import, search, register, export, notebook entries
    library-and-biopolymers/       the shared structure library, live structure objects, draw_from_helm
    handoff/                       handoff states and notes, what the person sees, Agent Activity
    window-commands/               the window's commands through run_command; references/command-catalogue.md
    reactions/                     reaction schemes, the four reaction tools, Set Reaction Roles
    structure-analysis/            properties, the structure check, stereo, substructure and the chemistry commands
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
| The reaction in the drawing: steps, roles, atom mapping, reaction SMILES or RXN, balance, moles, yield | `reactions` |
| cLogP, TPSA, Lipinski, the structure check, stereo groups, SMARTS hits, hydrogens, abbreviations, atom lists, R-groups | `structure-analysis` |
| Export a picture or file for the person, print, the clipboard, Standardise, a template, the grid, the dark page, Preferences, Help > Demos, any menu command | `window-commands` |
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

## When something fails

| What you see | Meaning | Do |
| --- | --- | --- |
| No FormChem tools at all | The MCP server is not connected in this client | Ask the person to run `./formchem agents install` in the FormChem folder, start FormChem with `./formchem`, then restart the client |
| 401, or "needs the agent token" | An HTTP setup without the 0.8.0 token | Ask the person to run `./formchem agents install` again, or to add `Authorization: Bearer` and the output of `./formchem agents token` to the client's FormChem entry; stdio (`./formchem mcp`) needs nothing |
| Connection refused | The engine is not running | Ask the person to run `./formchem` or open the app; the stdio entry starts the engine itself |
| "did not allow agents" or "blocked agents" | The person answered Deny, or blocked agents in Preferences | Stop and tell the person what you wanted to do |
| "The person stopped [agent]'s access" | The person pressed Stop | Stop working. Tell them what you were about to do; they can Allow again in Agent Activity |
| "Several drawings are open and no window shows one" | No `doc` and no active drawing | Call `list_open_documents` and pass `doc` |
| "Could not read the SMILES" or "the molfile" | The text does not parse; no drawing was left behind | Fix the text once, or ask the person |
| An edit error naming an id | A stale or wrong atom, bond or object id | Call `get_atoms` once and use the ids it returns |
| "already exists" from `save_document` or `convert` | Agent tools never write over a file | Choose a new path, or ask the person to save over it in the window |
| "has unsaved changes" from `close_document` | Only the person may discard changes | `save_document` first, or ask the person |
| "is not available right now" | A window command is off (nothing selected, nothing to undo, a later version) | Do not retry; tell the person the reason it gives |
| "Could not read the name" | The offline engine refused it (spelling, an inverted index name, D- or L- outside the dictionary, an impossible locant); nothing was drawn | Fix an obvious spelling once; else write the SMILES, use `draw_from_smiles` and say so |
| `confidence: medium` on a name | A locant was assumed or the name has two readings | Quote the note and say what was drawn; ask if it matters |
| `names: []` with a reason | No dictionary entry and the namer cannot name it, or the round trip failed | Report the reason; do not invent a systematic name |
| "is not a spectrum" or "has none" from a spectrum tool | Wrong id, or the drawing holds no spectrum | `open_spectrum` or `predict_spectrum` first; pass `object` from its answer |
| Predicted links stale after an edit | The curve follows the structure, the marks do not | Ask the person for Refresh Predicted Spectrum, or `run_command {id: "nmr-refresh"}` with that spectrum selected |
| "stereo changed: lost ..." from `build_3d` | The 3D structure is not the drawn isomer | Do not use the geometry; check the wedges (`stereo`, `get_atoms`) and report it |
| `unspecified_stereo` or `uff_fallback` note on a build | Centres without wedges were built as one arbitrary isomer; or MMFF94 had no parameters and UFF ran | Pass the note on with the numbers |
| "No 3D coordinates yet" or "has no conformer" | The structure was never built, or an edit dropped its conformers | `build_3d`, then retry |
| "The structure changed while 3D was being computed" (409) | Someone edited the structure during the build | Retry once; if it repeats, the person is editing: ask them |
| `extract_ligand` refuses, or answers "inferred from the geometry" | The object is not a PDB or mmCIF model; or the ligand is outside the template table | Pass the model's `o...` id from `open_3d_structure`; say the bond orders were inferred and show the SMILES |
| "No database is open" or "Several databases are open" | No handle given | `db_list`, then `db_open {path}` or pass `db` |
| `db_add_record` error listing duplicates | The structure is there by the database's stereo and salts rules | Show the matches; call again with the `on_duplicate` the person chooses |
| "open read-only" or 423 on a write | Another FormChem or `./formchem db` holds the file | Report the reason; read and search only |
| `failed` records in a `db_import` job | Bad records were skipped, the rest imported | Pass on each record number and reason |
| xtb or CREST "was not found" from `xtb_optimise` or `crest_conformers` | The person has not installed it, or its path is wrong; FormChem never ships it | Tell the person where to get it (the answer says); do not retry |
| "unpaired electrons" or parity refusal from an xtb tool | Charge and `uhf` cannot match the electron count | Fix `charge` or `uhf` once from the structure, or ask |
| An xtb job "timeout" or "failed" with the last lines | The time limit stopped it, or the program failed | Pass on the last lines; offer a larger `limit` or GFN-FF |
| `draw_from_helm` refused "at character N" | Unknown monomer, mixture, BLOB or a typo | Fix an obvious typo once; else inline SMILES for the monomer, or report |
| "has no item" from a library tool | Wrong id, or the item was deleted | `library_list`, then use an id it returns |
| `renderer: "engine"` in a picture | No window answered; the engine drew the structures only | Fine for checking structures; say arrows and text were not drawn, or ask the person to open the window |

When a call keeps failing in a way this table does not explain, call the same tool once with the simplest arguments (`get_context`, then `draw_from_smiles {smiles: "C"}`). If that fails too, the problem is the server or the connection, not the plan: report it to the person with the error text.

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

In the FormChem folder: `./formchem agents install` writes `.mcp.json` (its HTTP entry carries the agent token), `.codex/config.toml`, `.cursor/mcp.json` and Antigravity's `~/.gemini/config/mcp_config.json`, and copies this skill for Claude Code, Codex, Cursor and Antigravity. `./formchem agents token` prints the token; Window > Agents and MCP shows every setup line with it filled in. `./formchem` starts the engine (127.0.0.1:8220) and the window (http://localhost:5220). Claude Desktop and other stdio clients use `./formchem mcp`, which sends the token itself. Agents started from FormChem's own Claude Code, Codex, Cursor or Antigravity tabs are trusted and never asked.
