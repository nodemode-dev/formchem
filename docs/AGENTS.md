# FormChem for agents

From 0.8.0 an agent draws in FormChem directly. The engine's MCP server has 60 tools: it opens and makes drawings, draws structures and reaction schemes from SMILES, molfiles or (from 0.9.0) chemical names, builds and edits them atom by atom by id, reads every structure back in machine form and names it, checks its own work with a picture drawn by the window's own renderer, predicts 1H and 13C NMR spectra, opens JCAMP-DX spectra and picks their peaks and integrals, (from 0.10.0) builds 3D conformers, minimises, scans and measures them, opens PDB, mmCIF and 3D SD files, extracts ligands and exports 3D files, and converts files with the same code as the command line. The person watches every change land in the FormChem window, can undo any agent call in one step, and can stop an agent at any time.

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
- Where the code lives
- Known limits

## Connecting

| Transport | Address | Credentials |
| --- | --- | --- |
| HTTP (Streamable HTTP) | `http://127.0.0.1:8220/mcp` (`FORMCHEM_PORT`, else `engine.json` in the data folder, else 8220) | `Authorization: Bearer <agent token>` on every POST and DELETE |
| stdio | `./formchem mcp` (`setup/mcp_stdio.py`), which relays to HTTP and starts the engine when it is not running | none to set: it reads the token file itself |
| FormChem's own agent tabs | the Claude Code, Codex, Cursor and Antigravity tabs of the dock | a per-tab token the tab sends (`x-formchem-inapp`); never asked for consent |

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

`doc` when given; else the only open drawing; else the drawing the FormChem window shows; else the tool asks for `doc` (an id from `list_open_documents`). `draw_from_smiles`, `draw_from_molfile`, `draw_from_name`, `add_atom` and `add_reaction` make a new drawing when none is open, show it in the window, and close it again when their input cannot be read (`draw_from_name` refuses an unread name before any drawing is made). `open_spectrum` always opens a new drawing. `open_3d_structure` opens into the drawing chosen by the rule above, makes one when none is open, and closes that new drawing again when the file cannot be read. The 0.9.0 NMR and spectrum tools and the 0.10.0 3D tools follow the same rule as the 0.8.0 tools. The 0.5.0 and 0.6.0 tools (the reaction and analysis tools) still need `doc` when several drawings are open.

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

### Window commands, extensions and handoffs

| Tool | Arguments | Result |
| --- | --- | --- |
| `list_commands` | `text?`, `group?`, `id?`, `limit?` | the window's command catalogue (id, label, group, what it does, params, whether it is on now) |
| `run_command` | `id`, `params?`, `confirm?` | runs one command in the window as the person's click would; one undo step for a changing command |
| `extensions_list` | none | the Form extensions found, their state and commands |
| `extension_command` | `id`, `command`, `args?` | runs an extension's command in the window |
| `handoff` | `state?` (`working`, `ready`, `question`, `clear`), `note?` | shows where the agent's work stands in the window; without a state, lists the handoffs |

The commands reach what the drawing tools do not: export and print (the person picks where to save), the clipboard, Standardise, the grid and dark page, templates, the chemistry commands and dialogs.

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

## Where the code lives

| Path | What it holds |
| --- | --- |
| `backend/app/routers/mcp.py` | the server: `TOOLS`, `MUTATING`, the `t_` handlers, `call_tool`, the token check, `INSTRUCTIONS` and `GUIDE` |
| `backend/app/services/names/`, `routers/names.py` | the name engine registry, the offline engine and the names routes behind `draw_from_name` and `name_structure` |
| `backend/app/services/nmr/`, `routers/nmr.py` | the increment predictor and the predicted spectrum object behind `predict_nmr` and `predict_spectrum` |
| `backend/app/services/spectra/`, `routers/spectra.py` | the JCAMP-DX reader, data, peaks, integrals and export behind the spectrum tools |
| `backend/app/services/three_d/`, `routers/three_d.py` | building, conformers, minimisation, scans, measurements, structure files, ligands and 3D export behind the 3D tools |
| `backend/app/services/agent_out.py` | the write result, `render` through the window and its engine fallback, free space |
| `backend/app/services/agent_draw.py` | structures and reaction schemes from text as one set of ops |
| `backend/app/services/agent_edits.py` | the edit tools as pure builders `fn(doc, args) -> (ops, info)` |
| `backend/app/services/agent_convert.py` | convert and batch through `services/batch.py` |
| `backend/app/services/agent_log.py`, `routers/agent_activity.py` | the call log and its routes |
| `backend/app/core/agent_token.py` | the agent token |
| `frontend/src/app/agent-window.ts` | the `render`, `selection` and `show` window tools |
| `frontend/src/app/agent-activity.ts`, `ui/agent-activity.ts`, `ui/agent-chip.ts`, `canvas/agent-marks.ts` | Agent activity, the editing chip and the marks |
| `setup/mcp_stdio.py`, `setup/agents.py` | the stdio relay, `./formchem agents install`, `sync` and `token` |

The reasons behind these choices are in `backend/HASHOUT_LOG.md` (entries 133 to 164 for the 0.8.0 tools, 165 to 198 for names, NMR and spectra, 199 to 222 for 3D) and `frontend/HASHOUT_LOG.md` (187 to 200, 201 to 221, and 222 to 244).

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
- No tight-binding method (xtb, CREST): every energy is a force-field energy.
