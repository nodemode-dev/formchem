# FormChem for agents

From 0.8.0 an agent draws in FormChem directly. The engine's MCP server has 104 tools: it opens and makes drawings, draws structures and reaction schemes from SMILES, molfiles or (from 0.9.0) chemical names, builds and edits them atom by atom by id, reads every structure back in machine form and names it, checks its own work with a picture drawn by the window's own renderer, predicts 1H and 13C NMR spectra, opens JCAMP-DX spectra and picks their peaks and integrals, (from 0.10.0) builds 3D conformers, minimises, scans and measures them, opens PDB, mmCIF and 3D SD files, extracts ligands and exports 3D files, (from 0.11.0) creates, imports into, searches and exports structure databases and keeps lab notebook entries in them, (from 0.12.0) keeps structures in the shared structure library every Form app reads, hands out live structure objects, draws peptides and nucleic acids from HELM and runs xtb and CREST when the person has installed them, (from 0.14.0) lists and sets up pages, lists objects with their boxes, takes back agent changes since a chosen step, fuses rings and attaches templates, spaces reaction schemes, fits arrows and turns conditions into footnotes, predicts IR bands and MS fragments, standardises, balances, gives isotope patterns, writes HELM, edits the user abbreviation library and in 3D gives surfaces, energy terms, bond rotation, hydrogen repair, pictures of the 3D view and PDB entries by id, and converts files with the same code as the command line. The person watches every change land in the FormChem window, can undo any agent call in one step, and can stop an agent at any time.

This page is the reference for agent authors and for anyone wiring a client. The generated list of every argument is `.claude/skills/formchem-harness/references/tools.md` (`./formchem agents sync` writes it from the server); how to set a client up step by step is in the wiki's Agents page.

## Contents

- Connecting
- The agent token
- Asking the person, and Stop
- One call, one undo step
- What a write returns
- Which drawing a tool uses
- The tools
- Errors
- The agent call log
- Example: draw aspirin and check it
- Example: build acetic acid atom by atom
- Example: a name, its names and its NMR (0.9.0)
- Example: ethanol in 3D, and a ligand from a PDB file (0.10.0)
- Example: a database search and a notebook entry (0.11.0)
- Example: the library, HELM and xtb (0.12.0)
- Example: pages, a spaced scheme and agent undo (0.14.0)
- Where the code lives
- Known limits

## Connecting

| Transport | Address | Credentials |
| --- | --- | --- |
| HTTP (Streamable HTTP) | `http://127.0.0.1:8220/mcp` (`FORMCHEM_PORT`, else `engine.json` in the data folder, else 8220) | `Authorization: Bearer <agent token>` on every POST and DELETE |
| stdio | `./formchem mcp` (`setup/mcp_stdio.py`), which relays to HTTP and starts the engine when it is not running | none to set: it reads the token file itself |
| FormChem's own agent tabs | the Claude Code, Codex, Cursor, Antigravity and Grok tabs of the dock | a per-tab token the tab sends (`x-formchem-inapp`); never asked for consent |

Protocol versions 2026-07-28 and 2025-11-25 are spoken; 2025-06-18, 2025-03-26 and 2024-11-05 are accepted. The engine listens on loopback only and refuses requests whose Host or Origin is not local. `./formchem agents install` writes the configs for Claude Code (`.mcp.json`, with the token), Codex (`.codex/config.toml`), Cursor (`.cursor/mcp.json`) and Antigravity (`~/.gemini/config/mcp_config.json`), and installs the skills.

## The agent token

Before 0.8.0 any program on the computer could call the HTTP endpoint. From 0.8.0 `POST /mcp` and `DELETE /mcp` answer only a request that carries one of: `Authorization: Bearer <agent token>`, a live in-app tab token, or the window key. Anything else gets:

```
HTTP/1.1 401 Unauthorized
www-authenticate: Bearer realm="FormChem"

{"jsonrpc": "2.0", "id": null, "error": {"code": -32001, "message": "FormChem's MCP endpoint needs the agent token: send the header Authorization: Bearer <token>, the token being the one line in agent-token in FormChem's data folder. Run ./formchem agents install in the FormChem folder to write it into your agent's config, or use the stdio transport (./formchem mcp), which sends it itself."}}
```

- The token is one line in `agent-token` in the data folder (`~/formchem`, or `FORMCHEM_DATA_DIR`), 32 random bytes, readable by the owner only. The engine creates it at start, or `./formchem agents install` does, whichever runs first.
- `./formchem agents token` prints it. The Agents dialog (Window > Agents and MCP) shows the setup lines with it filled in.
- To change it, delete the file and restart the engine (a replaced file is picked up without a restart), then run `./formchem agents install` again.
- The `.mcp.json` files that install writes hold the token. Keep them out of version control; FormChem's own `.gitignore` does.
- If a client that worked with 0.7.0 stops connecting, run `./formchem agents install` again, or add the header to its FormChem entry.

```
$ curl -s -o /dev/null -w '%{http_code}\n' -X POST http://127.0.0.1:8220/mcp -H 'Content-Type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"ping"}'
401
$ curl -s -X POST http://127.0.0.1:8220/mcp -H "Authorization: Bearer $(./formchem agents token)" -H 'Content-Type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"ping"}'
{"jsonrpc": "2.0", "id": 1, "result": {}}
```

## Asking the person, and Stop

Reading never asks. The first change an outside agent makes asks the person in the FormChem window: Deny, Allow once (that call only) or Always allow (for every outside agent, until the person changes it). Only the window can change the choice, and the engine seals the saved value with a key in the system keychain.

| Tool | Asks the person |
| --- | --- |
| `get_context`, `list_open_documents`, `render`, `get_structure`, `validate`, `compute_properties`, `get_atoms`, `list_commands`, `extensions_list`, `export_reaction`, `reaction_stoichiometry`, `properties`, `check_structure`, `stereo`, `substructure` | never |
| `new_document`, `open_document`, `save_document`, `close_document`, `draw_from_smiles`, `draw_from_molfile`, the 14 edit tools, `run_command`, `extension_command`, `perceive_reactions`, `map_reaction` | the first time |
| `convert` | only with `output` outside the system's temporary folder |
| `batch_convert` | unless its output folder is inside the temporary folder |
| `handoff` | only with a `state` |
| `db_list`, `db_search`, `db_get_record`, `nb_search` | never |
| `db_create`, `db_open`, `db_add_record`, `db_update_record`, `nb_add_entry` | the first time |
| `db_import` | unless `dry_run` is true |
| `db_export` | only with a `path` outside the system's temporary folder |
| `library_list`, `live_structure_object` | never |
| `library_add`, `draw_from_helm`, `xtb_optimise`, `crest_conformers` | the first time |

While an agent changes the drawing the person is looking at, the title bar shows "[agent] is editing" with a Stop button. Stop refuses every further call of that agent name, reads included, with a sentence that tells the agent to ask the person to allow it again; it also withdraws Always allow, so every outside agent is asked again on its next change. A call already running when Stop is pressed finishes. The person lets the agent in again from Agent activity (Allow again); its next change asks first. Stops last until the engine restarts. Agents are known by the MCP `clientInfo` name (or the in-app tab's name), so two sessions with one name stop together.

## One call, one undo step

Every tool that changes a drawing applies exactly one transaction, with origin `agent` and the agent's name, so one Edit > Undo in the window (or one Undo in Agent activity) removes the whole call, whatever it did: a 13-atom structure, a reaction scheme of eight objects, or one charge. Calls never merge with each other or with the person's edits. The undo label names the tool: Draw from SMILES, Draw from Molfile, Draw Reaction from SMILES, Add atom, Add bond, Set charge, Set atom, Set stereo, Replace substructure, Delete, Move, Scale, Align, Lay Out Structure, Clean Up Structure, Add arrow, Add text, Add reaction. A call that changes nothing says so and adds no undo step.

## What a write returns

Every draw and edit tool, and `open_document`, answers with the structure it now holds and a picture of it, so the agent can check its work without another call:

```
content:
  {type: "text", text: "<what was done> (rev N, one undo step).\n- <id> \"<name>\": <formula> · <SMILES> · <InChIKey> · <n> atoms\nPicture: W x H PNG drawn by the window."}
  {type: "image", mimeType: "image/png", data: "<base64>"}
structuredContent:
  doc        the drawing id
  rev        its revision after the call
  changed    true when a transaction landed
  undo       "one step", or null when nothing changed
  objects    per touched object: id, kind, atoms, bonds, smiles, cxsmiles, inchikey, formula, mw, warnings, valence_errors
             (a group lists its fragments; a deleted id has gone: true)
  image      renderer ("window" or "engine"), mime, width, height, warnings
  ...        the tool's own fields: new (draw), edit and label (edit tools), created and shown, notes, reaction
```

The values come from the engine's derived cache after the transaction, never echoed from the input. The picture is the touched objects at up to 640 x 480 pixels. If no picture can be made the image is left out and the text says why; the write still stands.

## Which drawing a tool uses

`doc` when given; else the only open drawing; else the drawing the FormChem window shows; else the tool asks for `doc` (an id from `list_open_documents`). `draw_from_smiles`, `draw_from_molfile`, `draw_from_name`, `add_atom` and `add_reaction` make a new drawing when none is open, show it in the window, and close it again when their input cannot be read (`draw_from_name` refuses an unread name before any drawing is made). `open_spectrum` always opens a new drawing. `open_3d_structure` opens into the drawing chosen by the rule above, makes one when none is open, and closes that new drawing again when the file cannot be read. The 0.9.0 NMR and spectrum tools and the 0.10.0 3D tools follow the same rule as the 0.8.0 tools. The 0.5.0 and 0.6.0 tools (the reaction and analysis tools) still need `doc` when several drawings are open. The database tools of 0.11.0 work on a database, not a drawing: `db` is a handle from `db_list`, `db_create` or `db_open` and may be left out when exactly one database is open; `nb_add_entry` and `nb_search` always need it. Of the 0.12.0 tools, `draw_from_helm`, `xtb_optimise` and `crest_conformers` follow the drawing rule above, and `draw_from_helm` makes a drawing when none is open. `library_add` takes `smiles`, or `doc`, which may be left out only when exactly one drawing is open. `library_list` and `live_structure_object` need no drawing.

Coordinates are points, x to the right and y down, on the page; the default bond length is 14.4 points. Ids are the ones the tools return (`fragment`, `atom`, `bond`, `arrow` and so on); they never change while the object exists.

## The tools

Arguments with `?` are optional. The full argument notes are in the generated tools reference.

### Context and documents

| Tool | Arguments | Result |
| --- | --- | --- |
| `get_context` | none | version, `window`, `windows`, `agentsAllowed`, `agentsBlocked`, `inapp`, `documents`, `drawingTools: true`, `drawingFrom`, `commands` (catalogue size), `handoff` |
| `list_open_documents` | none | `documents` (`id`, `title`, `path`, `dirty`, `rev`, `fragments`, `formula`), `active` (the drawing the window shows), `window` |
| `new_document` | `title?` | `doc`, `title`, `shown`; the drawing shows in the window |
| `open_document` | `path` (absolute: `.fchem`, molfile, SD, RXN, RD, SMILES, CXSMILES, CML, CDXML, CDX, InChI, or a picture FormChem exported with its drawing) | a write result of the objects on the first page, with `opened`, `title`, `shown`, `objectsOnPage` and the import `warnings`; a file already open is not opened twice |
| `save_document` | `doc?`, `path?` (absolute; `.fchem` added) | `doc`, `saved` (the path), `rev`, `bytes`. With no path and no file yet it saves to a free name in the Drawings folder. It never writes over another existing file |
| `close_document` | `doc?` | `doc`, `closed`. A drawing with unsaved changes is not closed |

### Drawing

| Tool | Arguments | Result |
| --- | --- | --- |
| `draw_from_smiles` | `smiles` (SMILES, CXSMILES or reaction SMILES; one structure per line), `doc?`, `x?`, `y?` (top-left in points), `name?` | a write result with `new` (the new object ids), `created`, `shown`, `notes`, and `reaction` for a scheme |
| `draw_from_molfile` | `molfile` (V2000 or V3000, or SD records, with line breaks), `doc?`, `x?`, `y?` | as above; the file's own coordinates are kept at the drawing's bond length |
| `add_reaction` | `reaction_smiles`, `doc?`, `x?`, `y?`, `page?` | a write result of the scheme's objects; the reaction step is recorded with its roles |

Structures are laid out with FormChem's scored 2D layout and placed in free space: right of the page's content, top aligned, two bond lengths clear, when it fits the page width; otherwise below it at the left. A page that holds an arrow always grows downwards, so a new structure never lands after an arrow where it would read as a product. With `x` and `y` the drawing goes exactly there, and a note says when it overlaps something. A reaction SMILES (`reactants>agents>products`) draws the structures, plus signs and an arrow with the agents above it, exactly as Insert Reaction does.

### Checking

| Tool | Arguments | Result |
| --- | --- | --- |
| `render` | `doc?`, `scope?` (`object`, `selection` or `page`; default `object` with ids, else `page`), `ids?`, `format?` (`png` or `svg`), `width?`, `height?` (16 to 8192 px), `dpi?` (18 to 1200, default 144) | an image block (PNG) or the SVG text, and `doc`, `scope`, `ids`, `format`, `renderer`, `width`, `height`, `warnings` |
| `get_structure` | `doc?`, `object?` (a fragment or group id), `selection?` (true: what the person selected) | `fragments`: per fragment `id`, `name`, `atoms`, `bonds`, `smiles`, `cxsmiles`, `inchi`, `inchikey`, `formula`, `mw`, `exact_mass`, `mz` (charged only), `elemental_analysis`, `warnings`, `molfile`, `molfile_version`; `more` when over 200 |
| `validate` | `doc?`, `object?` | the structure check per fragment (issues with `code`, `severity`, `text`, `atoms`, `bonds`, `fix`) and `valid` (no errors, every fragment read) |
| `compute_properties` | `doc?`, `object?` | per fragment the Analysis panel's properties, each with `method` (the RDKit call) and `note` |

With a window open, `render` is drawn by the window with the same renderer as File > Export, in the person's display preferences, arrows, plus signs, text and brackets included, on white. With no window, or when the window does not answer within 25 seconds, the engine draws the structures in the journal style and leaves out arrows and text; `renderer` and the text always say which. The molfile of `get_structure` is V2000 unless the structure needs V3000 (more than 999 atoms or bonds, AND or OR stereo groups, queries, R-groups, dative or hydrogen bonds). `validate` and `compute_properties` are the same checks as `check_structure` and `properties`, which stay for agents written against 0.6.0.

### Editing by id

| Tool | Arguments | What it does |
| --- | --- | --- |
| `get_atoms` | `doc?`, `object?` | per fragment `id`, `page`, `formula`, `smiles`, `inchikey`; per atom `id`, `element`, `x`, `y`, `charge`, isotope, label, radical, `h` (implicit hydrogens), `cip`, `bonds`; per bond `id`, `a`, `b`, `order`, `stereo`, `cip`. Reads only |
| `add_atom` | `element` (symbol, or `*`), `bond_to?`, `order?` (1, 2, 3, 1.5 or single, double, triple, aromatic), `fragment?`, `x?`, `y?`, `doc?` | adds one atom; bonded, it sits at the bond length in the freest direction (a zigzag for chains, the widest gap at a branch) |
| `add_bond` | `atom1`, `atom2`, `order?` (also 4, dative, zero, hydrogen, ionic), `stereo?` (`none`, `wedge`, `hash`, `hollow`, `wavy`, `either`), `doc?` | bonds two atoms; on two bonded atoms it sets that bond's order and wedge; atoms of two fragments join into one. The narrow end of a wedge is at `atom1` |
| `set_charge` | `atom`, `charge` (-15 to 15), `doc?` | sets the formal charge; hydrogens follow the valence |
| `set_atom` | `atom`, `element?`, `isotope?` (0 for natural), `label?`, `radical?` (`none`, `doublet`, `singlet`, `triplet`), `doc?` | changes one atom; a new element drops the label, hydrogen count and isotope, as the window's element menu does |
| `set_stereo` | `atom` or `bond`, `label` (R, S, E or Z), `doc?` | R or S rewrites that centre's wedges; E or Z mirrors the smaller side of a chain double bond. Fails with the reason when it cannot |
| `replace_substructure` | `smarts`, `replacement` (SMILES, with `*` for the attachment if needed), `object?`, `all?`, `doc?` | replaces matches as RDKit ReplaceSubstructs does; untouched atoms keep their ids and places, and a difference from RDKit's own result is reported |
| `delete` | `ids` (atoms, bonds, objects), `doc?` | deletes as the window's Delete does: an atom takes its bonds, an emptied fragment and an emptied group go |
| `move` | `ids`, `dx?`, `dy?`, `doc?` | moves atoms and objects by points; anchored captions follow |
| `scale` | `ids?`, `percent?` (5 to 2000) or `bond_length?`, `labels?`, `doc?` | makes structures larger or smaller on the sheet, each about its own centre (all of them without ids); `labels` scales line widths, labels and text too |
| `align` | `ids`, `mode` (`left`, `centre`, `right`, `top`, `middle`, `bottom`, `distribute_h`, `distribute_v`), `doc?` | lines up two or more objects, or spaces three or more evenly |
| `clean_layout` | `objects?`, `mode?` (`clean` or `layout`), `doc?` | Clean Up or Lay Out with the scored layout; flips wedges the new geometry would invert; reports the layout score before and after (0 is best) |
| `add_arrow` | `from`, `to?` ([x, y] or an object, atom or bond id), `kind?` (15 arrow types, default `forward`), `bend?`, `head?`, `tail?`, `page?`, `doc?` | adds an arrow; object ends stop half a bond length outside the object, atom and bond ends are anchored (electron pushing) |
| `add_text` | `text`, `x?`, `y?`, `style?` (`plain`, `formula`, `bold`, `italic`), `size?`, `align?`, `below?` (an id to caption), `page?`, `doc?` | adds text; `formula` writes subscripts; `below` makes a caption that moves with its structure |

Every edit tool answers with a write result whose `edit` field says what it did (the new atom and bond ids, what was replaced, the score before and after, and so on). Text above or below a reaction arrow becomes the step's conditions once `perceive_reactions` runs; text with `formula` set counts as conditions too.

### Converting

| Tool | Arguments | Result |
| --- | --- | --- |
| `convert` | `input` (structure text, or the absolute path of a file), `from?`, `to` (`smiles`, `cxsmiles`, `sdf`, `molfile`, `inchi`, `inchikey`, `cml`, `rxn`, `rsmiles`, `fchem`), `output?` (absolute path), `v3000?`, `standardise?` (`default` or step names) | `text` (the converted text, up to 2 MB) or `written_to`, with `records`, `written`, `failed`, `warned`, `seconds`, `format_in`, `format_out`, `standardised`, and `rows` of failed records (at most 50) |
| `batch_convert` | `input_dir`, `to`, `output_dir?` (default `converted` inside the input folder), `standardise?`, `recursive?`, `v3000?` | per file the same summary, the totals, `seconds` and `report` (the path of `formchem-batch-report.csv` when any record failed) |

Both run the code behind `./formchem convert` and `./formchem batch` ([CLI.md](CLI.md)), so the output is byte for byte the same. Neither writes over an existing file or into a folder that already holds files. A long batch answers when it is done; there is no progress stream.

### Names (0.9.0)

| Tool | Arguments | Result |
| --- | --- | --- |
| `draw_from_name` | `name` (a common or systematic name, up to 300 characters), `doc?`, `x?`, `y?`, `label?` (the new structure's name; default the name read) | the `draw_from_smiles` write result, its text starting with how the name was read, plus `read`: `smiles`, `inchikey`, `confidence`, `method` (`dictionary` or `systematic parser`), `engine`, `version`, `warnings` |
| `name_structure` | `smiles?`, or `doc?` with `object?` (a fragment or group id) or `selection?` (true: what the person selected); default every fragment | `doc` and `structures`: per structure `id`, `smiles`, `names` (each `text`, `kind` trivial or systematic, `confidence`, `method`), `engine`, `version`, `inchikey`, `warnings`, and `reason` when there is no name. Reads only |

Names are read offline by FormChem's own engine: its dictionary of 629 common names first, then its systematic parser. Confidence is `high` for a dictionary hit or a full parse with one reading, `medium` when a locant had to be assumed or the name has two readings (the warning says which), and the name is refused otherwise, with the character where reading stopped. Inverted index names and D- or L- outside the dictionary are refused rather than guessed. A systematic name from `name_structure` comes from the rule-based namer and is listed only when it parses back to the same standard InChIKey; otherwise the answer gives the reason. Prefer `draw_from_smiles` when you know the SMILES. How names work and what they cover: [NAMES.md](NAMES.md).

### NMR prediction (0.9.0)

| Tool | Arguments | Result |
| --- | --- | --- |
| `predict_nmr` | `doc?` with `object?` (a fragment id; may be left out when the drawing has one), or `smiles`; `nucleus?` (`1H`, `13C` or `both`, default `1H`), `frequency?` (MHz, default 400 for 1H and 100 for 13C) | the journal line and the warnings as text; `signals` (each `shift`, `count`, `atoms`, `hydrogens`, `class`, `confidence`, `uncertainty`, `multiplicity`, `j`, `couplings`, `terms`, `label`, `method`, `version`), `atoms` (per fragment atom id), `journal`, `warnings`, `method`, `version`; with `both`, a `1H` and a `13C` part. Reads only |
| `predict_spectrum` | `object` (a fragment id), `doc?`, `nucleus?` (`1H` or `13C`), `frequency?`, `x?`, `y?` | adds one spectrum object beside the structure (one undo step, "Predict 1H NMR Spectrum"): `doc`, `id`, `rev`, `object` (with `source.predicted` naming the fragment, method, version and frequency, and its multiplets and integrals or peaks linked to atoms), `journal`, `warnings` |

The method is FormChem increments 0.9.0, FormChem's own additive rules with no shift database; its accuracy and limits are in [SPECTRA.md](SPECTRA.md). The spectrum object stores only its settings and links; `spectrum_data` reads its points, computed from the structure on every call.

### Spectra (0.9.0)

| Tool | Arguments | Result |
| --- | --- | --- |
| `open_spectrum` | `text` (the JCAMP-DX file, starting with `##TITLE=`), or `base64`, or `path` (absolute, `.jdx`, `.dx` or `.jcamp`); `name?` (a file name for the title) | a new drawing with one spectrum object per data block, shown in the window: `doc`, `title`, `spectra` (each `id`, `technique`, `nucleus`, `name`), `shown`, `report` |
| `spectrum_data` | `doc?`, `object?` (may be left out when the drawing has one spectrum), `from?`, `to?` (in the x unit), `points?` (16 to 2000, default 200), `y_mode?` (`transmittance` or `absorbance`) | `technique`, `nucleus`, `kind` (`continuous`, `sticks` or `fid`), `title`, `frequency`, `x`, `y`, `n`, `total`, `decimated`, `range`, `full`, `direction`, `view`, `axis`, `y_mode`, `y_modes`, `report`, `method`, `predicted`. Reads only |
| `spectrum_peaks` | `doc?`, `object?`, `detect?` (true: also run the peak picker), `from?`, `to?` | `peaks`, `integrals`, `multiplets` with their ids and atom links; with `detect`, `detected` and `already` (found but not added). Reads only |
| `spectrum_pick_peaks` | `doc?`, `object?`, `from?`, `to?`, `max?` (default 50), `threshold?` (NMR floor), `prominence?`, `replace?` | adds the peaks found as one undo step ("Pick Peaks"): `rev`, `peaks`, `skipped` (already there), `y_mode` |
| `spectrum_integrate` | `doc?`, `object?`, and `from` with `to` (ppm), or `ranges` (several `[from, to]` pairs), or `id` (an existing integral); `value?` | adds or renormalises NMR integrals as one undo step ("Integrate"): `rev`, `integrals` (each `from`, `to`, `value`), `scale` |
| `spectrum_export` | `doc?`, `object?`, `format?` (`jdx` or `csv`), `original?` (with `jdx`: the imported file untouched) | the file as text, with `name` and `format`. Reads only |

`direction: decreasing` means the largest x is at the left edge (IR and Raman wavenumber, NMR shift), as the window draws it. Peaks are minima in transmittance and maxima otherwise, MS sticks above 1 percent of the base peak, NMR lines above six times the noise. A value on an integral rescales every integral of the spectrum. `open_spectrum` cannot insert a spectrum into an existing drawing; the window's Insert > Spectrum from File can. File support and the spectrum object: [SPECTRA.md](SPECTRA.md).

### 3D (0.10.0)

`object` is a fragment id, or a 3D object bound to one, and may be left out when the drawing has one structure. `method` is `MMFF94` (default), `MMFF94s` or `UFF`; UFF is used, with a note saying why, when MMFF94 has no parameters. Atoms are fragment atom ids from `get_atoms`; a hydrogen is `a1:h0` (the first hydrogen of `a1`).

| Tool | Arguments | Result |
| --- | --- | --- |
| `build_3d` | `doc?`, `object?`, `minimise?` (default true), `method?` | one conformer built from the 2D drawing (ETKDGv3 with a fixed seed, then the force field), stored as one undo step ("Build 3D"): `object`, `rev`, `conformer` (`id`, `energy`, `method`, `converged`), `report` (`stereo` with `expected`, `found`, `kept`, `lost`; `clashes`; `minimise`; `warnings`; `timing_ms`; `atoms`; `engine`; `method`). The text says whether every stereo label was kept |
| `conformers_3d` | `doc?`, `object?`, `n?` (1 to 1000, default 50), `window?` (kcal/mol, default 10), `keep?` (1 to 200, default 10), `method?` | replaces the conformers with those kept, the lowest shown, as one undo step ("Conformers"): `conformers` (each `id`, `energy`, `relative`, `method`, `converged`, `rmsd_to_lowest`, `population`), `active`, `report` (`embedded`, `within_window`, `kept`, `temperature`, `warnings`) |
| `minimise_3d` | `doc?`, `object?`, `conformer?` (default the shown one), `method?` | minimises and replaces that conformer as one undo step ("Minimise"); a structure without one is built first: `conformer`, `report` (`energy_before`, `energy_after`, `rms_gradient`, `converged`, `fallback`, `stereo`, `built`) |
| `scan_dihedral` | `atoms` (four bonded atom ids in a row), `doc?`, `object?`, `start?` (default -180), `end?` (180), `step?` (10), `method?`, `store?` (default false) | a relaxed scan: `points` (each `angle`, `measured`, `energy`, `relative`, `converged`), `minimum`, `maximum`, `method`, `engine`, `warnings`; the text gives the barrier. Reads only, unless `store` keeps one conformer per angle as one undo step ("Dihedral scan") |
| `measure_3d` | `atoms` (two to four), `doc?`, `object?`, `conformer?` | `kind` (`distance`, `angle`, `dihedral`), `value`, `unit` (Å or °), `atoms`, `conformer`, `method`. Reads only |
| `open_3d_structure` | `path` (absolute: `.pdb`, `.ent`, `.cif`, `.mmcif`, `.sdf` or `.mol`), `doc?`, `as?` (`model`, default for PDB and mmCIF, or `fragment`, default for SDF and MOL), `x?`, `y?` (default free space) | one undo step ("Open 3D structure"). A model: `object` (the model3d: cartoon for a protein, ligands ball and stick, waters hidden, the primary ligand focused), `media`, `format`, `summary` (`atoms`, `chains`, `ligands` with `key`, `waters`, `warnings`); SDF and MOL: `fragments`, each with the file coordinates as its conformer. Also `created` and `shown` |
| `extract_ligand` | `doc?`, `object?` (the model3d; may be left out when the drawing has one), `ligand?` (`A:ATP:301` or a het code; default the primary ligand) | a structure beside the model as one undo step ("Extract ligand"): `fragment`, `ligand`, `bonds` (`template` or `perceived`), `smiles`, `warnings` |
| `export_3d` | `doc?`, `object?`, `format?` (`mol`, `sdf` default, `pdb`, `xyz`), `conformer?` (an id or `all`; default `all` for sdf, else the shown one), `output?` (absolute path of a new file) | the text with every hydrogen, `format`, `count`, `conformer`, `filename`; with `output`, `written` instead. Never writes over an existing file |

The 3D tools answer with the method and the engine version (`rdkit 2025.09.3`) next to every energy and measurement. `build_3d` compares the CIP labels read back from the 3D coordinates with the drawing's and says which were kept; check that line before using the geometry. A later edit to a structure's atoms or bonds removes its conformers in the same undo step (moves do not), so build again after editing. `extract_ligand` takes bond orders from a table of 30 common ligands and otherwise infers them from the geometry, and the answer says "inferred from the geometry"; check such a ligand's SMILES. `build_3d`, `conformers_3d`, `minimise_3d`, `open_3d_structure` and `extract_ligand` ask the person the first time; `scan_dihedral` only with `store: true`, `export_3d` only with an `output` outside the temporary folder. Methods, limits and the routes behind the tools: [3D.md](3D.md).

### Databases and the notebook (0.11.0)

A database is one `.fcdb` file (see [DATABASES.md](DATABASES.md) and the contract [DATABASE.md](DATABASE.md)). Records are known by `uid` (`c` plus 10 characters), entries by `uid` (`n` plus 10 characters). A structure is `smiles` or `molfile`. Rows carry `uid`, `number`, `batch`, `smiles`, `formula`, `mw`, field `values` and, after a similarity search, `score`.

| Tool | Arguments | Result |
| --- | --- | --- |
| `db_list` | none | `open` (handle, title, path, count, read-only and why, fields) and `known` (path, name, count, whether the file exists) |
| `db_create` | `title`, `path?` (absolute; default the Databases folder) | the new, open database's Info (`db`, `path`, `title`, `count`, `readonly`, `rules`, `fields`, `forms`, `entries`) |
| `db_open` | `path` (absolute `.fcdb`) | Info; opened read-only, with the reason, when another FormChem holds the file |
| `db_import` | `path` (absolute), `db?`, `format?` (`sdf`, `rdf`, `smiles`, `csv`, `tsv`, `fchem`), `mode?` (`new`, `append`, `merge`), `key?` (`structure` or a field name, for merge), `mapping?` (left out: the detected mapping), `dry_run?`, `wait?` (seconds, 0 to 600, default 60) | the Job: `state`, `read`, `added`, `updated`, `failed`, `report` (each `record` and `reason`; the text shows the first 10), `seconds`; a job still running is reported with its id |
| `db_search` | `db?`, `smiles?` with `mode?` (`substructure` default, `similarity` with `threshold?` 0 to 1, default 0.7, or `exact`) and `smarts?`, or `query?` (a query node of DATABASE.md); `within?` (hit list id), `name?`, `limit?` (default 20, at most 100) | the hit list (`id`, `name`, `count`, `took_ms`, `screened`, `methods`) and its first `rows`; the person sees it in the window's hit lists |
| `db_get_record` | `uid`, `db?` | the record: number, batch, SMILES, InChIKey, formula, masses, `molfile`, field values, attachments |
| `db_add_record` | `smiles` or `molfile`, `db?`, `values?` (by field name), `on_duplicate?` (`ask`, `existing`, `batch`, `new`) | the record; with a duplicate and no `on_duplicate`, an error listing the duplicates (`structuredContent` `{detail, duplicates}`) and the three choices, and nothing added |
| `db_update_record` | `uid`, `db?`, `smiles?` or `molfile?`, `values?` | the record; computed fields follow the new structure |
| `db_export` | `format` (`sdf`, `smiles`, `csv`), `db?`, `path?` (absolute; default FormChem's export folder), `hitlist?`, `uids?`, `fields?`, `v3000?`, `structure_as?` (`smiles` or `inchi`, for CSV) | `path`, `written`, `skipped` |
| `nb_add_entry` | `db`, `title`, `template?` (`blank`, `reaction`, `analysis`, `purification`), `date?` (YYYY-MM-DD), `author?`, `procedure?`, `observations?` (the notebook's markup), `tags?`, `products?` (each `compound` uid, `name`, `sample`, `mass_g`, `yield_pct`, `purity_pct`, `notes`), `reaction?` (reaction SMILES or RXN) or `doc?` (an open drawing whose first page becomes the scheme) | `uid`, `number`, `title`, `date`, `status` (`open`), `hash`, `products` and the `stoichiometry` computed from the scheme with its method |
| `nb_search` | `db`, `query?` (every word must appear in the title, procedure, observations, tags or sample ids), `substructure?` (SMILES or SMARTS against every structure of each entry's scheme), `limit?` (default 20, at most 200) | `total` and rows (`number`, `uid`, `title`, `date`, `status`, `tags`), newest first; `method` with a substructure |

Every write is recorded in the database's `audit` table as `agent:[client name]` and in Agent activity. Every search, also an agent's, becomes a hit list the person sees (the newest 20 unkept are kept), which is why `db_search` reads but leaves a trace. Agents never sign entries: an agent's entry stays open for a person to read and sign. `nb_add_entry` checks the products and their record uids before it writes, so a refused call adds nothing. A read-only database refuses every write with the reason. Bad records never stop `db_import`; read the report and fix or skip those records. Before relying on a similarity hit, read its `score`; before relying on an exact search, know the database's rules (stereo and salts) from `db_open` or `db_list`.

### The structure library, HELM and xtb (0.12.0)

The shared structure library is the folder every Form app reads ([LIVE_STRUCTURES.md](LIVE_STRUCTURES.md) is its contract, [LIVE-STRUCTURES.md](LIVE-STRUCTURES.md) the person's page). Items are known by `id` (`s` plus 10 lower-case letters or digits). HELM is described in [HELM.md](HELM.md), xtb and CREST in [3D.md](3D.md).

| Tool | Arguments | Result |
| --- | --- | --- |
| `library_list` | `kind?` (`favourite`, `recent`, `template`, `live`) | `folder` and `items` (each `id`, `name`, `kinds`, `kind`, `smiles`, `inchikey`, `formula`, `mw`, `rev`, `svg`, `mol`, `png`, `modified`), `method`; the text lists the first 40. Reads only |
| `library_add` | `smiles`, or `doc?` with `ids?` (objects of the drawing's page; default the whole first page), `name?`, `kinds?` (default `["favourite"]`) | `item`; the engine draws the pictures with the FormChem drawing inside. A structure already in the library gains the new kind instead of a copy; a `live` add is always a new item |
| `live_structure_object` | `id` | the object a sibling app stores: `format` (`formai-structure`), `format_version`, `id`, `rev`, `app`, `name`, `kind`, `smiles`, `inchikey`, `svg` (with the drawing inside), `molfile`, `width`, `height`. Reads only |
| `draw_from_helm` | `helm`, `doc?`, `x?`, `y?` (default free space), `name?` (default the HELM, shortened) | the new structure as one undo step ("Draw from HELM"), with its ids, SMILES, InChIKey, formula, average and monoisotopic mass with their method and version, and a picture. Bad HELM is refused with the character where reading stopped |
| `xtb_optimise` | `doc?`, `object?`, `method?` (`gfn2` default or `gfnff`), `charge?`, `uhf?`, `solvent?` (`none` or one of the 24 ALPB keys such as `water`, `dmso`, `ch2cl2`), `single_point?`, `scope?` (`shown` or `all`), `level?` (`crude` to `extreme`, default `normal`), `conformer?`, `threads?`, `limit?` (seconds, default 600) | waits for xtb, then stores the result as the structure's conformers as one undo step ("xtb optimisation" or "xtb single point"): total energy in hartree and kcal/mol, HOMO-LUMO gap, whether it converged, and the program, version, method and solvent |
| `crest_conformers` | `doc?`, `object?`, `method?`, `charge?`, `uhf?`, `solvent?`, `ewin?` (kcal/mol, default 6), `keep?` (1 to 200, default 20), `threads?`, `limit?` (seconds, default 3600) | waits for CREST, then replaces the conformers with the ensemble, the lowest shown, as one undo step ("CREST conformers"): relative energies, Boltzmann populations at 298.15 K, and the program, version, method and solvent |

`library_add`, `draw_from_helm`, `xtb_optimise` and `crest_conformers` ask the person the first time; `library_list` and `live_structure_object` never ask. xtb and CREST are LGPL programs FormChem does not include or download: when the person has not installed them, the two tools say where to get them and change nothing. A charge and unpaired-electron count that cannot match the electrons is refused before anything runs. CREST can run for minutes to hours; set `limit` to what you can wait for. An edit to the structure while a job runs ends the job and leaves the drawing as it was. No MCP tool opens a live structure for editing; `run_command` with `open-live-structure` and `{id, from}` does it in the window, as the deep link and `./formchem edit-live` do.

### Pages, objects, schemes, analysis and 3D (0.14.0)

Twenty-seven tools joined in 0.14.0. Every one that writes is one undo step labelled with the tool, like the others.

| Tool | Arguments | Result |
| --- | --- | --- |
| `list_pages` | `doc?` | the pages in order: number, id, name, size in points (or auto), orientation, margins, header, footer and object count. Reads only |
| `add_page` | `doc?`, `after?`, `paper?`, `orientation?` | an empty page after `after` (default the last), with that page's size, margins, header and footer unless given |
| `delete_page` | `doc?`, `page` | deletes the page and its objects; the last page is refused |
| `set_page` | `doc?`, `page?`, `width?`, `height?`, `paper?`, `orientation?`, `auto?`, `margins?`, `header?`, `footer?`, `name?`, `all?` | changes the page setup: size 36 to 5000 pt or a paper and orientation, auto-grow, margins, header and footer with `{page}`, `{pages}`, `{file}`, `{date}` |
| `fit_page_to_drawing` | `doc?`, `page?` | shrinks the page to the drawing plus the margin and moves the drawing to the top left margin |
| `list_objects` | `doc?`, `page?`, `kind?` | the page's objects, top level first, with id, kind, name, parent group, hidden and locked flags and the bounding box in points. Reads only |
| `undo_agent_changes` | `doc?`, `step?` | without `step`, lists the agent steps still on the undo stack (newest first, with how many steps going back would undo, the person's included); with `step`, undoes everything back to before it, each step an ordinary undo the person can redo |
| `fuse_ring` | `bond`, `size?`, `benzene?` | fuses a ring onto a drawn bond on the emptier side through the window's `fuse-ring` command; answers the new atom ids. Needs a window |
| `attach_template` | `id`, `atom?`, `bond?`, `x?`, `y?` | places a template (ids from `GET /api/templates`): on an atom it attaches, on a bond it fuses, else it lands at `x`, `y`. Needs a window |
| `space_reaction` | `doc?`, `page?`, `reaction?`, `wrap?` (points), `wrap_mode?` (`dogleg` or `repeat`), `stretch?` (default true) | lays a perceived scheme out in one row with even gaps, arrows horizontal and stretched to their conditions, wrapping when it passes `wrap` |
| `fit_arrows_to_conditions` | `doc?`, `page?`, `step?` | lengthens arrows so their agents and conditions fit, moving what follows along |
| `conditions_as_footnotes` | `doc?`, `page?`, `reaction?` | letters each step (a), (b) above its arrow and moves the conditions into one footnote under the scheme |
| `predict_ir_bands` | `smiles?`, `doc?`, `object?` | characteristic IR bands by functional group (textbook ranges, indicative). Reads only |
| `predict_ms_fragments` | `smiles?`, `doc?`, `object?` | indicative EI fragment ions with their neutral losses. Reads only |
| `standardise` | `smiles?`, `doc?`, `objects?`, `steps?`, `apply?` | the window's Standardise steps; previews unless `apply` is true (never writes for SMILES) |
| `balance_reaction` | `smiles?`, `doc?`, `reaction?`, `step?`, `coefficients?`, `apply?` | the Balance Reaction solver's coefficients and co-product hints; writes them only with `apply` |
| `isotope_pattern` | `formula?`, `smiles?`, `doc?`, `objects?`, `threshold?` | every peak's neutral mass, m/z and abundance; a charge may follow a space (`SO4 2-`). Reads only |
| `export_helm` | `smiles?`, `molfile?`, `doc?`, `object?` | HELM version 2 for a peptide, nucleic acid or linker, refused when it would not read back. Reads only |
| `abbreviation_list` | `label?`, `filter?` | the abbreviation library, built-in and user entries. Reads only |
| `abbreviation_define` | `label`, `smiles` (one `*`, or `[*:1]`, `[*:2]` for ordered points), `reversed?`, `category?`, `prefer?`, `replace?` | adds an entry to the person's `abbreviations.json`; the canvas uses it at once |
| `abbreviation_remove` | `label` | removes a user entry; built-in entries are refused |
| `compute_surface` | `doc?`, `object?`, `conformer?`, `probe?`, `solvent?`, `resolution?` | van der Waals, solvent-accessible and solvent-excluded areas (Å²) and volumes (Å³), the SES area labelled an estimate. Reads only |
| `energy_terms_3d` | `doc?`, `object?`, `conformer?`, `method?` | the force-field energy split into terms that add up to the total (MMFF94; UFF gives the total). Reads only |
| `rotate_bond_3d` | `doc?`, `object?`, `conformer?`, `atoms`, `value?`, `angle?`, `side?`, `method?` | four atoms and `value` set a dihedral, two atoms and `angle` turn by that much; the smaller side moves and ring bonds are refused |
| `repair_hydrogens_3d` | `doc?`, `object?`, `conformer?`, `method?` | adds missing and removes extra hydrogens without moving a heavy atom |
| `render_3d` | `doc?`, `object?`, `width?`, `height?`, `transparent?`, `display?`, `surface?`, `labels?`, `hbonds?` | a PNG of the 3D model drawn by the window's 3D View. Needs a window |
| `fetch_pdb` | `doc?`, `id`, `format?` | downloads an RCSB PDB entry by its four-character id (the id is sent to files.rcsb.org) and opens it as a 3D object |

These ask the person the first time, as the other writing tools do: `fuse_ring`, `attach_template`, `space_reaction`, `fit_arrows_to_conditions`, `conditions_as_footnotes`, `add_page`, `delete_page`, `set_page`, `fit_page_to_drawing`, `undo_agent_changes` with a `step`, `abbreviation_define`, `abbreviation_remove`, `rotate_bond_3d`, `repair_hydrogens_3d` and `fetch_pdb`, and `standardise` and `balance_reaction` with `apply`. The rest never ask. Agents reach Space Reaction's window form, the Document Style presets (`apply-style-document {"preset": "large-screen"}`), brackets, tables and TLC plates through `run_command`.

### Window commands, extensions and handoffs

| Tool | Arguments | Result |
| --- | --- | --- |
| `list_commands` | `text?`, `group?`, `id?`, `limit?` | the window's command catalogue (id, label, group, what it does, params, whether it is on now) |
| `run_command` | `id`, `params?`, `confirm?` | runs one command in the window as the person's click would; one undo step for a changing command |
| `extensions_list` | none | the Form extensions found, their state and commands |
| `extension_command` | `id`, `command`, `args?` | runs an extension's command in the window |
| `handoff` | `state?` (`working`, `ready`, `question`, `clear`), `note?` | shows where the agent's work stands in the window; without a state, lists the handoffs |

The commands reach what the drawing tools do not: export and print (the person picks where to save), the clipboard, Standardise, the grid and dark page, templates, the chemistry commands and dialogs.

From 0.13.0 `run_command {"id": "demos"}` (Help > Demos) shows Home at its five demos: aspirin, aspirin in two steps with its mechanism, the alanine and ibuprofen enantiomers, cholesterol in 3D and benzocaine with its predicted 1H NMR. No MCP tool opens a demo; `GET /api/demos` lists them and `POST /api/demos/{id}/open` (window key) opens one as a new unsaved drawing, which the drawing tools then reach like any other.

### Reactions and analysis (0.5.0 and 0.6.0)

`perceive_reactions {doc?, page?}` and `map_reaction {doc?, reaction?, step?, mode?}` write; `export_reaction {doc?, reaction?, step?, format?}`, `reaction_stoichiometry {doc?, reaction?, step?}`, `properties {doc?, object?}`, `check_structure {doc?, object?, query?}`, `stereo {doc?, object?}` and `substructure {doc?, smarts or query_object, objects?, chirality?, max_hits?}` read. They are described in [REACTIONS.md](REACTIONS.md) and [ANALYSIS.md](ANALYSIS.md).

### Resource

`formchem://guide` (text/markdown): what exists in this version, the tools, asking the person and the errors. The server's `instructions` say the same in short.

## Errors

A tool that cannot act answers `isError: true` with one sentence that names the next step, such as "No drawing is open. draw_from_smiles or new_document makes one; open_document {path} opens a file.", "Several drawings are open and no window shows one of them; give doc, an id from list_open_documents.", "The person did not allow agents to edit drawings in FormChem. Ask them to allow it in the FormChem window, then retry." or "The person stopped [agent]'s access to FormChem from the window. Tell them what you were about to do and ask them to allow you again (Agent Activity, in the Window menu), then retry." Do the step once, then report; never retry a refusal in a loop.

## The agent call log

Every tool call, from HTTP, stdio, the in-app tabs or the window's own chat, passes through one function in the engine (`call_tool`) and is logged: agent, tool, an argument summary, start time, duration, status (`running`, `ok`, `error`, `refused`), whether it writes, the drawing, the transaction and the objects it touched, and the first line of its answer. In the summary strings are clipped at 48 characters, a molfile shows as its line count and anything that looks like a token, secret, password, API key or cookie shows as `(hidden)`. A call that runs a window command gets the transaction the window sends for it during the call or within 1.5 seconds after.

| Route | Needs the window key | What it does |
| --- | --- | --- |
| `GET /api/agents/calls?limit=&agent=` | no | the log, newest first, with `undoable` (drawing id to the call on top of its undo stack), `agents`, `stopped`, `cap` and `file` |
| `POST /api/agents/calls/clear` | yes | empties the log in memory (the files stay; running calls stay) |
| `POST /api/agents/calls/{id}/undo` | yes | undoes that call while it is still the latest step of its drawing, else 409 |
| `POST /api/agents/stop {agent}` | yes | stops an agent and withdraws Always allow |
| `POST /api/agents/allow {agent}` | yes | lets a stopped agent in again |
| `GET /api/agents/token` | yes | `token`, `header`, `value` and `file`, for the Agents dialog |

The live socket sends `agentCall {call}` when a call starts, ends and gets a transaction, `agentUndoable {doc, call}` when the undoable call of a drawing changes, `agentAccess {agent, state, stopped}` and `agentCallsCleared {kept}`. The engine keeps the newest 400 calls in memory and appends each finished call as one JSON line to `Agent log/<start>-<pid>.jsonl` in the data folder (rotated at 1 MB, three older parts, the newest 20 engine sessions kept).

In the window, Window > Agent Activity shows the log, and the title bar chip shows the call in progress (see the wiki's Agent Activity page).

## Example: draw aspirin and check it

The exit criterion of 0.8.0, recorded through `./formchem mcp` against a running window (images cut to their length):

```
> {"jsonrpc": "2.0", "method": "tools/call", "params": {"name": "draw_from_smiles", "arguments": {"smiles": "CC(=O)Oc1ccccc1C(=O)O", "name": "aspirin"}}, "id": 3}
< {"content": [{"type": "text", "text": "Drew the SMILES in dgka5nssq (a new drawing): 1 new object (rev 1, one undo step).\n- f0880vzr9 \"aspirin\": C9H8O4 · CC(=O)Oc1ccccc1C(=O)O · BSYNRYMUTXBXSQ-UHFFFAOYSA-N · 13 atoms\nPicture: 171 x 134 PNG drawn by the window."},
               {"type": "image", "data": "(7048 characters of base64)", "mimeType": "image/png"}],
   "structuredContent": {"doc": "dgka5nssq", "rev": 1, "changed": true, "undo": "one step",
     "objects": [{"id": "f0880vzr9", "kind": "fragment", "atoms": 13, "bonds": 13, "smiles": "CC(=O)Oc1ccccc1C(=O)O", "cxsmiles": "CC(=O)Oc1ccccc1C(=O)O",
                  "inchikey": "BSYNRYMUTXBXSQ-UHFFFAOYSA-N", "formula": "C9H8O4", "mw": 180.159, "warnings": [], "name": "aspirin"}],
     "image": {"renderer": "window", "mime": "image/png", "width": 171, "height": 134, "warnings": []},
     "created": true, "shown": true, "notes": [], "new": ["f0880vzr9"]}}

> {"name": "render", "arguments": {"ids": ["f0880vzr9"]}}
< "PNG of the object (f0880vzr9) of dgka5nssq, 171 x 134, drawn by the FormChem window's own renderer, as the person sees it." + the image

> {"name": "get_structure", "arguments": {"object": "f0880vzr9"}}
< f0880vzr9 "aspirin": C9H8O4 · 13 atoms
    SMILES CC(=O)Oc1ccccc1C(=O)O
    CXSMILES CC(=O)Oc1ccccc1C(=O)O
    InChI InChI=1S/C9H8O4/c1-6(10)13-8-5-3-2-4-7(8)9(11)12/h2-5H,1H3,(H,11,12)
    InChIKey BSYNRYMUTXBXSQ-UHFFFAOYSA-N
    MW 180.159 · monoisotopic 180.042259
    Molfile (V2000): ...
```

With a fresh data folder the person clicked Allow once in the consent box for the draw call, and that was the only click. The window showed the new drawing with the chip "[agent] just edited" and the aspirin outlined for a moment; Agent activity listed get_structure, render and draw_from_smiles; one `Ctrl+Z` in the window removed the aspirin (rev 2, no fragments) and marked the draw row Undone. Before handing back, `validate {object: "f0880vzr9"}` starts its answer with "Valid: no errors." or names each error with its atom ids.

## Example: build acetic acid atom by atom

Edit tools by id, in the same drawing (each answer also carries a window-drawn PNG):

```
> add_atom {"element": "C"}
< Added C atom awkeofqrr to fragment f4d5o29ev, as a new fragment (rev 3, one undo step).
  - f4d5o29ev: CH4 · C · VNWKTOKETHGBQD-UHFFFAOYSA-N · 1 atom
> add_atom {"element": "C", "bond_to": "awkeofqrr"}
< Added C atom ak684b952 to fragment f4d5o29ev, bonded to awkeofqrr by single bond bez8fahca (rev 4, one undo step).
  - f4d5o29ev: C2H6 · CC · OTMSDBZUPAUEDD-UHFFFAOYSA-N · 2 atoms
> add_atom {"element": "O", "bond_to": "ak684b952"}
< Added O atom ajqlc4you to fragment f4d5o29ev, bonded to ak684b952 by single bond bneehnipa (rev 5, one undo step).
  - f4d5o29ev: C2H6O · CCO · LFQSCWFLJHTTHZ-UHFFFAOYSA-N · 3 atoms
> add_atom {"element": "O", "bond_to": "ak684b952", "order": 2}
< Added O atom a0xo059aq to fragment f4d5o29ev, bonded to ak684b952 by double bond bh0hegvkw (rev 6, one undo step).
  - f4d5o29ev: C2H4O2 · CC(=O)O · QTBSBXVTEAMEQO-UHFFFAOYSA-N · 4 atoms
> set_charge {"atom": "ajqlc4you", "charge": -1}
< Charge of ajqlc4you: 0 -> -1 (rev 7, one undo step).
  - f4d5o29ev: C2H3O2- · CC(=O)[O-] · QTBSBXVTEAMEQO-UHFFFAOYSA-M · 4 atoms
```

Five calls, five undo steps: Undo in Agent activity five times walked back through CC(=O)O, CCO, CC and C to an empty page, and every row ended Undone. The same flow can be written with `add_bond` (ethanol plus an O at `x, y`, then `add_bond {atom1: "<C2>", atom2: "<O>", order: 2}`), and `get_atoms` lists the ids when an agent has lost them.

## Example: a name, its names and its NMR (0.9.0)

From the integration run, in process as an in-app agent (so no consent question). The names, journal lines and values are as recorded; the surrounding text follows the handlers' format, shortened with "...":

```
> draw_from_name {"name": "2-methylpropan-1-ol"}
< Read "2-methylpropan-1-ol" by systematic parser (high confidence, formchem names 0.9.0) as ... then the draw_from_smiles answer, one undo step
> draw_from_name {"name": "benzoic acdi"}
< isError: Could not read the name: ... Check the spelling and locants, or use draw_from_smiles.
> name_structure {"smiles": "CC(=O)Oc1ccccc1C(=O)O"}
< aspirin (trivial, dictionary, high); 2-(acetyloxy)benzoic acid (systematic, rule-based namer, round-trip checked, high) [formchem 0.9.0]
> predict_nmr {"smiles": "CCOC(C)=O", "nucleus": "both"}
< 1H NMR (400 MHz, predicted, FormChem increments 0.9.0): δ 4.10 (q, J = 7.0 Hz, 2H), 2.05 (s, 3H), 1.25 (t, J = 7.0 Hz, 3H).
  13C NMR (100.6 MHz, predicted, FormChem increments 0.9.0): δ 171.0, 59.8, 20.2, 13.8.
```

`predict_spectrum {object}` on the drawn ethyl acetate added one spectrum object as one undo step; `open_spectrum` of an IR JCAMP-DX file followed by `spectrum_pick_peaks` added 2984, 1742, 1446, 1373, 1241, 1048, 938, 848 and 636; `spectrum_integrate` with `from` 1.4, `to` 1.0 and `value` 3 on an ethanol 1H spectrum, then 3.8 to 3.55, gave 1.9869 for the CH2.

## Example: ethanol in 3D, and a ligand from a PDB file (0.10.0)

From the integration run, in process as an in-app agent. The values are as recorded; the surrounding text follows the handlers' format, with ids shortened to `f...`, `c...` and `o...`:

```
> draw_from_smiles {"smiles": "CCO"}
> build_3d {}
< Built 3D for f...: conformer c..., -1.34 kcal/mol, ETKDGv3+MMFF94 (rdkit 2025.09.3), 9 atoms with hydrogens; no stereocentres or stereo double bonds; 0 clashes. One undo step (rev ...).
> measure_3d {"atoms": ["<C2>", "<O>"]}
< Distance <C2>-<O> of f...: 1.42 Å (conformer c..., MMFF94).
> scan_dihedral {"atoms": ["<C1>:h0", "<C1>", "<C2>", "<O>"], "step": 60}
< Scanned ... of f...: 7 points, minimum at ... degrees, barrier 3.56 kcal/mol at ... degrees, MMFF94 (rdkit 2025.09.3); nothing stored.
> open_3d_structure {"path": "/.../gasfk-ligands.pdb"}
< Opened gasfk-ligands.pdb (pdb) into ... as 3D object o...: ... atoms, chain A protein 5 residues; ligands A:BEN:301, A:TYL:302; 3 waters (hidden). One undo step (rev ...).
> extract_ligand {"ligand": "A:BEN:301"}
< Extracted ligand A:BEN:301 of o... as fragment f...: N=C(N)c1ccccc1 (bond orders from the template table). One undo step (rev ...).
```

The C-C bond measured 1.515 Å. `minimise_3d`, `conformers_3d` (one conformer kept: ethanol's rotamers differ only in hydrogens) and `export_3d` as XYZ text and as an SD file ran in the same session, and Agent activity listed every call with the agent's name, each changing call one undo step.

## Example: a database search and a notebook entry (0.11.0)

From the integration run over HTTP with the agent token, on a database of 9,997 records imported from an SD file, with one notebook entry made in the window. The counts and timings are as recorded; the text follows the handlers' format, with handles, uids and the method strings shortened to `...`:

```
> db_list {}
< g... "Compounds": 9997 records, ...; /.../Databases/Compounds.fcdb
> db_search {"smiles": "c1ccccc1"}
< Hit list ... "Substructure c1ccccc1": 2218 records in 99.5 ms, ... screened. Methods: substructure: ...
  - c... #1 ...
  Showing 20 of 2218; db_export {hitlist: ...} writes them all.
> nb_search {"db": "g...", "substructure": "NC=O"}
< 2 notebook entries match substructure NC=O.
  ...
> nb_search {"db": "g...", "query": "AC-001"}
< 2 notebook entries match text 'AC-001'.
> db_add_record {"smiles": "..."}
< (refused: the call needs the person's approval and no window was open to ask)
```

`db_add_record` is a writing tool, so an outside agent's first call asks the person in the window; with no window open it was refused, as designed. In the scratch runs before integration, `db_import` of a 5 record SD file with one broken record answered "added 4, failed 1" with the record's number and reason, a duplicate `db_add_record` listed the existing record and, called again with `on_duplicate: "batch"`, added batch 2, and `nb_add_entry` from `OC(=O)c1ccccc1.NC>>CNC(=O)c1ccccc1` answered the stoichiometry with MW 122.123, 31.058 and 135.166.

## Example: the library, HELM and xtb (0.12.0)

From the integration run over HTTP with the agent token, the window open and agents allowed; xtb and CREST were stand-in programs that write the documented output files, not the real programs. Values are as recorded; the text follows the handlers' format with ids shortened to `...`, and the parts not recorded are `...`:

```
> tools/list
< 77 tools (104 from 0.14.0)
> library_add {"smiles": "Oc1ccccc1", "name": "Phenol"}
< Added to the structure library for ...: s... Phenol [favourite] C6H6O, 94.113 g/mol rev 1. Average mass by FormChem perceive and mass.average_mass with RDKit 2025.09.3.
> live_structure_object {"id": "s..."}
< Live structure object s... rev 1 (Phenol): 6,566 characters of SVG with the drawing inside and a 19-line molfile.
> draw_from_helm {"helm": "PEPTIDE1{G.G}$$$$"}
< ... InChIKey YMAWOPBAYDPSLA-UHFFFAOYSA-N ...
> draw_from_helm {"helm": "PEPTIDE1{A.X}$$$$"}
< (refused at character 12: X is not a PEPTIDE monomer FormChem knows.)
> xtb_optimise {"solvent": "water"}
< ... -11.39210563 Eh (-7148.65 kcal/mol), HOMO-LUMO gap 12.846 eV ... xtb 6.7.1, GFN2-xTB, ALPB (Water)
> crest_conformers {"keep": 2}
< ... 2 of 3 conformers kept ... 62.5 % ...
> xtb_optimise {"uhf": 1}
< (refused: the unpaired electrons do not match the electron count)
```

The refusals are paraphrased. Without a window open, the four asking tools refuse with the message that asks the person to open FormChem, as designed.

## Example: pages, a spaced scheme and agent undo (0.14.0)

A figure for a paper, in calls (results summarised from the phase 14 checks, which ran the tools in process; the exact answer text was not recorded):

1. `add_page {"paper": "A4", "orientation": "landscape"}` adds a page of 841.89 x 595.28 pt after the last one.
2. `draw_from_smiles` places the reactants and products on it, `add_reaction` and `perceive_reactions` make the step.
3. `space_reaction {}` puts the scheme on one line with even gaps and stretches the arrow to its conditions; `conditions_as_footnotes {}` letters the steps and moves the conditions under the scheme.
4. `fit_page_to_drawing {}` shrinks the page to the drawing plus its margin (156 x 56 pt for a small test drawing) for a single-figure file, and `list_objects {}` gives every object's box to check that nothing overlaps.
5. `undo_agent_changes {}` lists the agent steps still on the undo stack with how many steps each would take back; `undo_agent_changes {"step": "x..."}` goes back to before one of them (in the check, 4 steps: 3 by the agent and 1 by the person in between), and the person can redo all of it.

## Where the code lives

| Path | What it holds |
| --- | --- |
| `backend/app/routers/mcp.py` | the server: `TOOLS`, `MUTATING`, the `t_` handlers, `call_tool`, the token check, `INSTRUCTIONS` and `GUIDE` |
| `backend/app/services/names/`, `routers/names.py` | the name engine registry, the offline engine and the names routes behind `draw_from_name` and `name_structure` |
| `backend/app/services/nmr/`, `routers/nmr.py` | the increment predictor and the predicted spectrum object behind `predict_nmr` and `predict_spectrum` |
| `backend/app/services/spectra/`, `routers/spectra.py` | the JCAMP-DX reader, data, peaks, integrals and export behind the spectrum tools |
| `backend/app/services/three_d/`, `routers/three_d.py` | building, conformers, minimisation, scans, measurements, structure files, ligands and 3D export behind the 3D tools |
| `backend/app/services/agent_db.py`, `agent_notebook.py` | the eleven database and notebook tools; `mcp.py` walks them through `AGENT_MODULES` |
| `backend/app/services/database/`, `services/notebook/` | the database and notebook services the tools and the routes share |
| `backend/app/services/agent_library.py`, `agent_helm.py`, `agent_xtb.py` | the six 0.12.0 tools, also walked through `AGENT_MODULES` |
| `backend/app/services/live_structures.py`, `services/helm/`, `services/xtb/` | the library, HELM and xtb services behind them |
| `backend/app/services/agent_pages.py`, `agent_abbrev.py`, `agent_standardise.py`, `agent_balance.py`, `agent_isotopes.py`, `agent_helm_out.py`, `services/three_d/agent.py` | the 0.14.0 tool modules in `AGENT_MODULES`; `fuse_ring`, `attach_template`, the three scheme tools and the IR and MS tools are handlers in `mcp.py` itself |
| `backend/app/services/agent_out.py` | the write result, `render` through the window and its engine fallback, free space |
| `backend/app/services/agent_draw.py` | structures and reaction schemes from text as one set of ops |
| `backend/app/services/agent_edits.py` | the edit tools as pure builders `fn(doc, args) -> (ops, info)` |
| `backend/app/services/agent_convert.py` | convert and batch through `services/batch.py` |
| `backend/app/services/agent_log.py`, `routers/agent_activity.py` | the call log and its routes |
| `backend/app/core/agent_token.py` | the agent token |
| `frontend/src/app/agent-window.ts` | the `render`, `selection` and `show` window tools |
| `frontend/src/app/agent-activity.ts`, `ui/agent-activity.ts`, `ui/agent-chip.ts`, `canvas/agent-marks.ts` | Agent activity, the editing chip and the marks |
| `setup/mcp_stdio.py`, `setup/agents.py` | the stdio relay, `./formchem agents install`, `sync` and `token` |

The reasons behind these choices are in `backend/HASHOUT_LOG.md` (entries 133 to 164 for the 0.8.0 tools, 165 to 198 for names, NMR and spectra, 199 to 222 for 3D, 223 to 255 for databases and the notebook, with the tools in 248 and 254, 256 to 278 for the library, HELM and xtb, with the tools in 276, and 288 to 330 for 0.14.0, with the tools in 303, 318, 319, 328 and 329) and `frontend/HASHOUT_LOG.md` (187 to 200, 201 to 221, 222 to 244, 245 to 276, 277 to 300, and 311 to 352).

## Known limits

- The reaction and analysis tools of 0.5.0 and 0.6.0 still need `doc` when several drawings are open.
- Read-only calls show no drawing in Agent activity.
- `draw_from_name` reads FormChem's dictionary and the common systematic classes; hydro prefixes, spiro and bridged parents, peptide and sugar systematic names are refused, and a misspelt name is refused from its first character rather than at the misspelt word. `name_structure` gives no systematic name for salts, unlisted ring systems and stereocentres outside the parent chain.
- `open_spectrum` opens a new drawing; there is no tool that inserts a spectrum file into an existing drawing.
- After the structure behind a predicted spectrum changes, its curve follows at once but its links move only with the window's Refresh Predicted Spectrum; no agent tool refreshes yet. The window command `nmr-refresh` does (`run_command`), and it is on while a predicted spectrum is selected or open in the Spectrum editor.
- Agents cannot type amounts into the Stoichiometry panel. The export and copy commands hand their file to the person; use `convert` for text the agent can read.
- `perceive_reactions` lists the conditions below an arrow before those above it.
- Not run for 0.8.0: the macOS desktop app, and real Claude Code or Codex clients (the tools were checked with the stdio transport, curl and a browser window). The ten 0.9.0 tools and the eight 0.10.0 tools were checked in process only, as an in-app agent.
- There is no tool to choose the shown conformer, add a surface or style a 3D object; `run_command` with `style-ballstick`, `surface-vdw` and the other 3D commands does it while the 3D View is open. `export_3d` writes chemistry files; the PNG and glTF exports of the view are window commands that hand their file to the person.
- xtb and CREST run only when the person has installed them, and `xtb_optimise` and `crest_conformers` were checked with stand-in programs, not the real ones.
- The database tools have no way to add or change fields, save or combine hit lists, run saved queries, plot, or attach files, and the notebook tools cannot change, sign or export an entry; the window does these (and `run_command` reaches its database commands, such as `db-search` with `text`). `db_import` and `db_export` take paths, not uploads.
- Not run for 0.11.0: the consent prompt of `db_add_record` and `nb_add_entry` with a window open, and the tools through `./formchem mcp` (they ran over HTTP with curl and in scratch runs).
- There is no tool to describe a structure in words (the window's Describe Structure) or to delete or rename library items. From 0.14.0 `export_helm` writes a drawing back to HELM.
- Not run for 0.12.0: real xtb and CREST, a sibling app reading what `live_structure_object` returns, and the tools through `./formchem mcp` (they ran over HTTP with curl).
- `fuse_ring`, `attach_template` and `render_3d` need a window, because they run the window's own commands and 3D View. The perceive tool does not stretch arrows; call `space_reaction` or `fit_arrows_to_conditions` after it.
- Brackets, tables and TLC plates have no tools of their own; `run_command` reaches their commands.
- Not run for 0.14.0: `fuse_ring`, `attach_template`, `render_3d` and `fetch_pdb` with a live agent (the tools were defined and the others called in process), and the consent prompt for the new writing tools.
