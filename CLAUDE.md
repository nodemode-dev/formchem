# FormChem for Claude Code

Two jobs happen in this repo: drawing chemistry with FormChem, and developing FormChem itself.

## Drawing with FormChem

The FormChem MCP server runs at http://127.0.0.1:8220/mcp, configured in .mcp.json; HTTP requests need the agent token (`./formchem agents token`; `./formchem agents install` writes it into the configs, and the stdio transport `./formchem mcp` sends it itself). Start the app with `./formchem` so changes appear live in the window. It has 77 tools. Changing tools make the window ask the person the first time unless you were started from FormChem's own dock, and the person can Stop an agent from the title bar.

Since 0.8.0 agents draw directly: `get_context` or `list_open_documents` first; `draw_from_smiles` (reaction SMILES draws a scheme) and `draw_from_molfile` place a structure in free space as one undo step and answer with ids, SMILES, InChIKey, formula and a picture; `get_atoms` names atoms and bonds by id for the edit tools (`add_atom`, `add_bond`, `set_charge`, `set_atom`, `set_stereo`, `replace_substructure`, `delete`, `move`, `scale`, `align`, `clean_layout`, `add_arrow`, `add_text`, `add_reaction`), each one undo step; check your work with `render`, `get_structure` and `validate`; `convert` and `batch_convert` match `./formchem convert` and `batch`. Since 0.9.0 `draw_from_name` and `name_structure` read and write names offline, `predict_nmr` and `predict_spectrum` predict 1H and 13C NMR, and `open_spectrum`, `spectrum_data`, `spectrum_peaks`, `spectrum_pick_peaks`, `spectrum_integrate` and `spectrum_export` work with JCAMP-DX spectra. Since 0.10.0 `build_3d` builds a structure in 3D (check that its answer says every stereo label was kept), `conformers_3d`, `minimise_3d`, `scan_dihedral` and `measure_3d` work on its conformers with the force field and version beside each number, `open_3d_structure` opens PDB, mmCIF, SDF and MOL files, `extract_ligand` turns a bound ligand into a structure, and `export_3d` writes MOL, SDF, PDB or XYZ; an edit to a structure's atoms or bonds drops its conformers. Since 0.11.0 `db_list`, `db_create` and `db_open` reach structure databases (`.fcdb` files), `db_import` fills one (try `dry_run` first and read the failed-record report), `db_search` searches by substructure, similarity (read each hit's score), exact match or a query node and leaves a hit list the person sees, `db_get_record`, `db_add_record` (a duplicate is refused until you choose `on_duplicate`) and `db_update_record` work on records, `db_export` writes SD, SMILES or CSV, and `nb_add_entry` and `nb_search` keep lab notebook entries, which only the person signs. Since 0.12.0 `library_list`, `library_add` and `live_structure_object` reach the shared structure library that every Form app reads, `draw_from_helm` draws a peptide or nucleic acid from HELM (bad HELM is refused with the character where reading stopped), and `xtb_optimise` and `crest_conformers` run xtb and CREST only when the person has installed them (FormChem never ships them; quote the program, version, method and solvent with every energy). Reaction tools, analysis tools, the window's own commands (`list_commands`, `run_command`), Form extensions and `handoff` (with `question` when you need the person's input) are there too. Every call shows in the window's Agent activity panel.

Load the skill `.claude/skills/formchem-harness` for using the app. For work on the codebase itself, load `.claude/skills/formchem-skillset`. The document format is `docs/FORMAT.md`; the database and notebook contract is `docs/DATABASE.md`; the shared structure library and live structure contract for sibling apps is `docs/LIVE_STRUCTURES.md`. `run_command demos` shows Home's five demos; `POST /api/demos/{id}/open` opens one as a new unsaved drawing.

## Developing FormChem

- Engine: backend/ (FastAPI, Python 3.12, venv at backend/venv). Frontend: frontend/ (vanilla TypeScript, Vite on 5220 with host false). Desktop: src-tauri/.
- Edits are surgical, one region at a time, by hand; no scripted edits, codemods or patch files. Near-zero comments: rationale goes in frontend/HASHOUT_LOG.md and backend/HASHOUT_LOG.md.
- No tests unless the owner asks for them in words.
- Engine data: every data file the engine reads lives under `backend/app/data/` and is found relative to the services folder (`Path(__file__).resolve().parents[1] / "data"` from `services/`, `parents[2]` one level deeper), never from the working folder or the repository root. `build_app` and `setup/freeze_backend(.bat)` bundle the whole folder at `app/data` in the frozen engine, so a new file there ships with no setup change; a file read any other way is missing in the desktop app (until 0.13.0 names and HELM failed there for this reason).
- Desktop file types: a type FormChem opens from the system is listed in `OPENABLE` (src-tauri/src/main.rs), `OPEN_EXTENSIONS` (frontend/src/app/documents.ts), and, when associated, `bundle.fileAssociations`, `src-tauri/Info.plist` and `src-tauri/linux/ai.nodemode.formchem.xml`; keep them in step.
- No emoji, no em dashes in markdown, icons are inline currentColor SVG in ui/icons.ts, z-index only from tokens.css.
- Zero DOM flash: patch nodes, never rebuild a live container; verify under 4x CPU and network throttling.
- Skills: every skill or sub-skill under `.claude/skills` or `.agents/skills` is authored and repaired through the god-tier-skill-creator pipeline, and its validator (`scripts/validate_skill.py`) must report zero FAIL before a hand-back. After any edit to a skill or to `TOOLS` in `backend/app/routers/mcp.py`, run `./formchem agents sync` and commit the mirror.
- Commits: Conventional Commits `type(scope): summary (x.y.z)` with a body, version bump commit last. Identity `nodemode-ai <mackin@nodemode.ai>`, with no attribution lines of any kind.

## Clean-room rule

- FormChem is written only from the clean-room specifications kept in the owner's planning sidecar. They are the only description of the commercial suite it replaces that anyone building FormChem reads.
- Never open, run, decompile or read the private documentation of that suite, and never use its binaries or private APIs.
- Never copy its names, icons, templates, style sheets, sample files, splash screens or text. Describe what a feature does in FormChem's own words.
- Its file formats are read and written from their public specifications and open implementations only.

## Trademarks, copyright and licences

- Other vendors' product names appear only to name a file format. Never as a FormChem command, menu, panel, template, style or agent tool name, and never as "like X" in UI text or READMEs.
- Never copy vendor help, tooltip or documentation text; link to vendor pages instead of quoting them. Never bundle vendor icons, templates, document styles or fonts.
- Every new dependency, binary, model, font or data file gets a row in `NOTICE.md` first, before it is used.
- GPL stays outside the distributed bundle, AGPL nowhere, LGPL only as a separate program the person installs or downloads, never linked. MPL files unedited; CC BY credited, CC BY-SA only unmodified, CC NC and ND never.
- Code or data with non-commercial terms never ships.
