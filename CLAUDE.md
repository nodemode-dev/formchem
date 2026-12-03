# FormChem for Claude Code

Two jobs happen in this repo: drawing chemistry with FormChem, and developing FormChem itself.

## Drawing with FormChem

The FormChem MCP server runs at http://127.0.0.1:8220/mcp, configured in .mcp.json. Start the app with `./formchem` so changes appear live in the window. It has six tools: `get_context`, `list_commands`, `run_command`, `extensions_list`, `extension_command` and `handoff` (with `question` when you need the person's input). Changing tools (`run_command`, `extension_command`, `handoff`) make the window ask the person unless you were started from FormChem's own dock.

FormChem 0.4.0 draws. `get_context` lists the drawings open in the window (id, title, path, unsaved changes, revision, fragment count, formula). Change them with `run_command` and the window's own commands, after `list_commands`: `insert-smiles {"smiles": "..."}` adds a structure (selected, one undo step), `open-recent {"path": "/abs/file.mol"}` opens a drawing or structure file, and `select-all`, `delete`, `duplicate`, the flips, `rotate-90`, align, distribute, `clean-structure`, `layout-structure`, `check-structure`, zoom, `undo`, `redo` and `save` act on the active drawing and its selection. Form extensions with the document permission read and change drawings by id. Dedicated drawing tools for agents (atoms and bonds by id, reading SMILES and InChIKey, rendering, conversion) arrive in 0.8.0; commands of later versions are listed as off.

Load the skill `.claude/skills/formchem-harness` for using the app. For work on the codebase itself, load `.claude/skills/formchem-skillset`. The document format is `docs/FORMAT.md`.

## Developing FormChem

- Engine: backend/ (FastAPI, Python 3.12, venv at backend/venv). Frontend: frontend/ (vanilla TypeScript, Vite on 5220 with host false). Desktop: src-tauri/.
- Edits are surgical, one region at a time, by hand; no scripted edits, codemods or patch files. Near-zero comments: rationale goes in frontend/HASHOUT_LOG.md and backend/HASHOUT_LOG.md.
- No tests unless the owner asks for them in words.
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
