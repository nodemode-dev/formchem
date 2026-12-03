# backend HASHOUT_LOG

Living log for the FormChem engine and its setup scripts, _v0.1.0 to _v0.6.0. It follows the family template (formdeck's engine) for 0.1.0 and 0.2.0, from 0.3.0 it records the chemistry engine, the document store and the file format, from 0.5.0 the reaction services (perception, mapping, balance, stoichiometry, reaction exchange), the template library and media, and from 0.6.0 the analysis services (stereo and enhanced stereo, wedges, abbreviations, hydrogens, queries and SMARTS, V3000 query molfiles, Markush, properties, the structure check, the isotope pattern), the analysis router and tools, and the desktop build fixes, so many reasons here are about what was kept, what was dropped, and why. The code carries almost no comments; the reasons live here, anchored by file and symbol. Read the map and the TOC first.

## Org navi map

```
backend/formchem_engine.py   frozen and dev entry: ports, selfcheck, window key line, uvicorn
backend/app/main.py          app, middleware order, discovery file (engine.json), routers, static dist
backend/app/core/            config.py (ports, data dirs, settings store), local_guard.py, window_key.py, seal.py,
                             startup.py, runtime.py, ids.py
backend/app/routers/         system (health, version, capabilities, settings, notices, window key and ticket), live (WebSocket),
                             library, commands, terminal, chat, extensions, mcp, documents (0.3.0, media 0.5.0), chem (0.3.0),
                             reactions (0.5.0), templates (0.5.0), analysis (0.6.0)
backend/app/core/files.py    safe file names and free names for saves and imports (0.3.0)
backend/app/services/        hub.py (client and agent table), bridge.py (window tools over the live channel), library.py,
                             terminal.py, consent.py, claude_code.py, agent_programs.py, agent_lookup.py (vendored),
                             formext_host.py (vendored), chat/
                             model.py, ops.py (the format contract and transactions, 0.3.0), store.py (open documents,
                             undo, derive loop), package.py (.fchem zip), history.py (autosave, versions), importers.py
                             templates.py (the template library, 0.5.0)
backend/app/services/chem/   abbrev, convert, perceive, ids, mass, layout, io, derive (RDKit and Indigo, 0.3.0)
                             geometry, reactions, rxnio, scheme, mapping, balance, stoich (reactions, 0.5.0)
                             stereo, superatom, hydrogens, query, search, v3000, markush, props, check, isotopes (analysis, 0.6.0)
backend/app/data/templates/  206 original templates in nine category files (0.5.0)
docs/FORMAT.md               the document format, the single source for both languages (0.3.0)
docs/REACTIONS.md            reaction perception, mapping, balance, stoichiometry and their routes (0.5.0)
docs/ANALYSIS.md             stereo, queries, R-groups, properties, the structure check, the isotope pattern and their routes (0.6.0)
docs/TEMPLATES.md            the template file format and API (0.5.0)
backend/requirements*.txt    pins for the engine and for the desktop freeze
formchem, formchem.bat       one dispatcher for install, boot, serve, build, desktop, doctor, clean
setup/                       the commands behind the dispatcher, plus notices.py, i18n_tool.py, catalogue.py
build_app, build_app.bat     desktop bundle build, teed to build_app.log
```

## TOC

1. Ports and the data folder are FormChem's own · app/core/config.py
2. The settings store stays in config.py · app/core/config.py, routers/system.py
3. LocalGuard and the window key are kept whole · app/core/local_guard.py, window_key.py, main.py
4. One hub for clients, agents and window tools · services/hub.py, services/bridge.py
5. The live socket takes handlers and leavers · routers/live.py
6. /api/version and /capabilities report the chemistry libraries · routers/system.py, formchem_engine.py
7. RDKit is pinned to 2025.9.3 · requirements.txt, requirements_macos.txt
8. Indigo is pinned to 1.49.0 · requirements.txt
9. Deck-only libraries are not carried · requirements.txt
10. How a router joins the engine · app/main.py
11. One dispatcher, dev is an alias of boot · formchem, formchem.bat, setup/lib.sh
12. install --lite and the optional requirements file · backend/oc_install, setup/install_all
13. The freeze collects RDKit and Indigo whole · setup/freeze_backend, build_app
14. build_app logs everything and tolerates a missing lockfile · build_app, build_app.bat
15. Windows twins for every script · build_app.bat, setup/*.bat, setup/desktop_check.bat
16. The notices generator reads installed packages · setup/notices.py, setup/notices_crates.py
17. i18n_tool paths and the do-not-translate list · setup/i18n_tool.py
18. The command catalogue client and the Claude launcher · setup/catalogue.py, setup/claude_launch.py
19. Settings keys have shapes · routers/system.py PREF_SHAPES, _shaped
20. The library service owns library.json · services/library.py, routers/library.py
21. The router list and the lifespan · app/main.py
22. Terminal sessions are code execution · services/terminal.py, routers/terminal.py
23. The agent finder and program checks are vendored or ported whole · services/agent_lookup.py, agent_programs.py, claude_code.py
24. Consent is asked in the window and sealed in the engine · services/consent.py
25. Chat has four providers and no deck features · routers/chat.py, services/chat/
26. The extensions router and the vendored resolver · routers/extensions.py, services/formext_host.py
27. The MCP server has six tools · routers/mcp.py
28. The approval gate fails closed · routers/mcp.py _gate, _inapp
29. Handoffs live in memory · routers/mcp.py HANDOFFS, live.HANDLERS
30. The command catalogue endpoints · routers/commands.py
31. stdio relay, agents sync and the skill packs · setup/mcp_stdio.py, setup/agents.py, .claude/skills
32. The notices check needs packaging · setup/notices.py, .github/workflows/ci.yml
33. The i18n scanner skips values that are not words · setup/i18n_tool.py
34. Desktop update commands refuse until a key exists · src-tauri/src/main.rs, build.rs
35. Every object lives in one map keyed by id · docs/FORMAT.md, services/model.py
36. Ops carry their own inversion · services/ops.py
37. Python ops mutate and roll back, validation is structural · services/ops.py, services/model.py
38. Derived data is never stored in the document · docs/FORMAT.md, services/store.py
39. The store owns every open document · services/store.py
40. Undo keeps the original transactions · services/store.py
41. A package is a zip with the mimetype first · services/package.py
42. Autosave, versions and recovery · services/history.py
43. Importers scale and lay out foreign coordinates · services/importers.py
44. The documents router and the live transaction messages · routers/documents.py
45. One converter is the only way into RDKit · services/chem/convert.py
46. Abbreviations expand only when the label is not an element · services/chem/abbrev.py
47. Sanitising never throws and valence is a list, not a rule · services/chem/perceive.py
48. Stereo from wedges, CIP from the new labeller · services/chem/convert.py, perceive.py
49. Identifiers and the Hill formula · services/chem/ids.py
50. Masses and the isotope pattern · services/chem/mass.py
51. The derived cache key ignores position · services/chem/derive.py
52. Layout keeps the drawing in place · services/chem/layout.py
53. Readers and writers for the chemical formats · services/chem/io.py
54. The chem router is five routes with strict limits · routers/chem.py
55. The new routers join main.py and the autosave loop starts with the lifespan · app/main.py
56. Imports read through read_file at the drawing's bond length · services/importers.py
57. Saving by name and saving a copy · services/store.py, routers/documents.py
58. Uploads are copied into the data folder first · routers/documents.py
59. The derived cache carries elemental analysis · services/chem/derive.py
60. The skill packs describe what the code does, not the plan · .claude/skills, .agents/skills, agents/manifest.json
61. get_context lists open drawings and says what agents can do today · routers/mcp.py
62. The notices generator reads the flat font layout · setup/notices.py
63. Page geometry for reactions is an estimate in points · services/chem/geometry.py
64. Perception works in the arrow's own frame · services/chem/reactions.py
65. Re-perceiving keeps ids, explicit steps and writes nothing when equal · services/chem/reactions.py perceive_ops
66. Reaction SMILES and RXN from one builder · services/chem/rxnio.py
67. Reaction files open as drawn schemes · services/chem/scheme.py, services/importers.py
68. Mapping tries molecule orders and keeps the best score · services/chem/mapping.py
69. Balance solves exactly and suggests co-products · services/chem/balance.py
70. Stoichiometry: typed amounts win, a typed scale wins over them · services/chem/stoich.py
71. The reactions router: one transaction per changing route · routers/reactions.py
72. Media bytes are held by the session, listed by the window's transaction · routers/documents.py, services/store.py, services/package.py
73. The template library is data, built once and cached · services/templates.py, routers/templates.py, data/templates
74. The derived cache carries each step's balance check · services/chem/derive.py reaction_checks
75. Four reaction tools on the MCP server · routers/mcp.py
76. Wiring the phase 5 routers and the frozen engine · app/main.py, setup/freeze_backend, setup/freeze_backend.bat
77. The generated tools reference carries a contents list · setup/agents.py tools_text
78. Stereo groups and the chiral flag go into RDKit with the molecule · services/chem/convert.py, services/chem/derive.py
79. A molfile chiral flag of 0 reads as absolute · services/chem/convert.py from_mol
80. The stereo report, and the stereo the engine does not perceive · services/chem/stereo.py report, services/chem/perceive.py
81. Wedges are placed by RDKit for the configuration wanted · services/chem/stereo.py rewedge
82. The abbreviation library is data, with the person's file on top · services/chem/abbrev.py
83. Contract and expand keep atom ids · services/chem/superatom.py, routers/analysis.py _ids_of
84. Explicit hydrogens go into the widest gaps and keep the configuration · services/chem/hydrogens.py
85. A query is one RDKit query molecule built from SMARTS primitives · services/chem/query.py query_mol
86. SMARTS in and out · services/chem/query.py to_smarts, from_smarts
87. Substructure hits come back as ids · services/chem/search.py
88. FormChem writes V3000 query molfiles and reads R-group blocks itself · services/chem/v3000.py
89. Markush enumeration and the attachment fallback order · services/chem/markush.py
90. Every property names its method · services/chem/props.py
91. The structure check has codes, severities and named fixes · services/chem/check.py
92. Metal cations are not valence errors · services/chem/perceive.py _valence
93. Query atoms and bare stars are generics, not unknown labels · services/chem/convert.py _query_label, services/chem/v3000.py
94. The isotope pattern is a convolution merged at 0.01 Da · services/chem/isotopes.py
95. The analysis router: a fragment or a document in, one transaction out · routers/analysis.py, app/main.py
96. Four analysis tools on the MCP server · routers/mcp.py
97. build_app names package.json when the Tauri CLI is missing · build_app
98. build_app bundles the template library when it freezes the engine · build_app

## 1. Ports and the data folder are FormChem's own · _v0.1.0 (app/core/config.py)

The window is 5220, the preview 5221, the engine 8220, and the desktop shell prefers 8221 (`DESKTOP_PORT_PREFER`). Only `FORMCHEM_` environment names are read. formdeck also reads the old `FORMSLD_` names and renames an older data folder at start; FormChem has no earlier name, so that code is gone rather than carried as dead weight. The data folder is `~/formchem` or `FORMCHEM_DATA_DIR`. A small `port()` helper reads the port once so the engine and the dev scripts agree. Deck folders, the fonts folder and `MAX_DECK_BYTES` were deck logic and are not here.

## 2. The settings store stays in config.py · _v0.1.0 (app/core/config.py stored_settings, read_settings, write_settings; routers/system.py SETTINGS_KEYS)

formdeck keeps the settings file helpers in config.py and has no separate settings module, so FormChem does the same and phase 2 adds keys without moving code. The POST route only keeps keys listed in `SETTINGS_KEYS`, so a new setting must be added there (and to `seal.sealed` or `seal.LATER` if it holds a secret). `UI_KEY` matches `formchem.` and `formchem_` prefixes plus the shared `nodemode_ui_settings`, which stays as is so every Form app follows one theme.

## 3. LocalGuard and the window key are kept whole · _v0.1.0 (app/core/local_guard.py, window_key.py, seal.py, main.py)

These files are copied from formdeck with only names changed: header `x-formchem-window-key`, env `FORMCHEM_WINDOW_KEY_STDOUT`, stdout line `formchem-window-key: `, keychain service "FormChem" and account "settings-seal". Middleware order is WindowKeyGuard, CORS, then LocalGuard outermost, as in formdeck, so a request from another site or another host is refused before anything else sees it. `EXTENSION_FILES` and the `/mcp` entry in OPEN are kept even though no extension or MCP router exists yet, so the phase 2 routers work without touching the guard. Checked by hand: a foreign Host, a foreign Origin and a cross-site fetch all return 403; the window origin passes.

## 4. One hub for clients, agents and window tools · _v0.1.0 (services/hub.py HUB, services/bridge.py)

formdeck holds its live clients inside the deck STORE. FormChem has no documents yet, so a new `HUB` keeps `clients`, `agents`, `agent_keys`, `seen_agent`, `agent_names`, `broadcast(doc, ...)` and `broadcast_all`. `Client.decks` became `Client.docs`. When the phase 3 document store arrives it should import `HUB` and not keep a second client table, otherwise the MCP agent and the window disagree about who is connected. `bridge.window_call(name, args, doc=None, timeout=60)` is formdeck's bridge on top of `HUB`; `READ_ONLY` is an empty frozenset until window tools exist.

## 5. The live socket takes handlers and leavers · _v0.1.0 (routers/live.py HANDLERS, LEAVERS)

Share guests, snapshots, presence, the show and audience questions are deck features and are removed. What stays is the ticket plus local Origin check, `hello`, `ping`, `away`, `toolResult`, and the window-gone cleanup on disconnect. Instead of editing `handle()` for every later message type, a module registers `HANDLERS[type] = async fn(client, msg)` and `LEAVERS.append(async fn(client))`. `hello` now also clears `away`, because the presence message that did that in formdeck no longer exists.

## 6. /api/version and /capabilities report the chemistry libraries · _v0.1.0 (routers/system.py, formchem_engine.py MODULES)

`/api/version` adds `rdkit` and `indigo` from each module's `__version__`, cached, and null when a library is missing, so the window can say plainly that a feature is unavailable. `/capabilities` reports the same two instead of formdeck's deck file libraries. The frozen engine's `--selfcheck` lists fastapi, uvicorn, keyring, rdkit and indigo in `MODULES`; keyring has no `__version__` and prints "ok", as formdeck does. RDKit reports its own zero-padded month, so the pin 2025.9.3 prints as 2025.09.3.

## 7. RDKit is pinned to 2025.9.3 · _v0.1.0 (requirements.txt, requirements_macos.txt)

The newest RDKit at the time was 2026.9.3, but no release after 2025.9.3 ships a cp312 wheel for macOS x86_64: 2025.9.4 through 2026.9.3 cover only macOS arm64, Linux and Windows. 2025.9.3 is the newest release with cp312 wheels for macOS arm64, macOS x86_64, Windows amd64 and Linux x86_64, checked with the PyPI JSON API and `pip download --only-binary=:all:` for each platform. The choice keeps Intel Macs working. The owner can move to 2026.9.3 and drop Intel Macs, or build RDKit for Intel; that is a decision for later.

## 8. Indigo is pinned to 1.49.0 · _v0.1.0 (requirements.txt)

`epam.indigo` 1.49.0 is the newest and ships py3-none wheels with native libraries for macOS arm64, macOS x86_64, Windows amd64 and Linux x86_64, so all four targets are covered with no source build. The import name is `indigo`, not `epam.indigo`; `indigo.__version__` is "1.49.0". It is Apache-2.0, RDKit is BSD-3-Clause, and both go into NOTICE.md.

## 9. Deck-only libraries are not carried · _v0.1.0 (requirements.txt)

pillow, lxml, python-pptx, python-docx, openpyxl, pypdfium2, pdfplumber, reportlab, pypdf, latex2mathml, fonttools and brotli were deck work and are dropped. What remains is fastapi 0.141.1, uvicorn[standard] 0.53.0, python-multipart 0.0.32, httpx 0.28.1, keyring 25.7.0, ptyprocess 0.7.0 off Windows and pywinpty 3.0.5 on Windows (kept for the phase 2 terminal), plus the two chemistry libraries. A later change that needs one of the dropped libraries adds it back with formdeck's exact version, so the family stays on one pin. `requirements_desktop.txt` keeps pyinstaller 6.22.3, unpinned on macOS as formdeck does.

## 10. How a router joins the engine · _v0.1.0 (app/main.py)

Two routers are mounted: `system` under `/api` and `live` as is. A new router adds its name to the one alphabetical import line from `app.routers`, then an `include_router` after the existing two, in formdeck's form (full paths for terminal, extensions and mcp, `prefix="/api"` for relative ones). Start and stop work goes into `lifespan`: after `_write_discovery()` before `yield`, and before `_clear_discovery()` after it. Modules that must exist in the frozen engine are added to `MODULES` in `formchem_engine.py`. Unported on purpose: core/files.py (atomic writes, needed by the phase 3 document store) and the deck routers and services.

## 11. One dispatcher, dev is an alias of boot · _v0.1.0 (formchem, formchem.bat, setup/lib.sh)

`./formchem <command>` is formdeck's dispatcher with pdf-check, build-deck and templates removed. `dev` is an alias of `boot` because people type both. The shell helpers in `lib.sh` were renamed from `fd_*` to `fc_*` and export `FORMCHEM_ROOT`. The legacy `FORMSLD_` aliasing in lib.sh and the .bat is gone with the old name. `desktop check` now exists in the .bat too through `setup/desktop_check.bat`, a cmd subset of the bash check (rustc and cargo agree, Rust environment warnings, Tauri CLI readable).

## 12. install --lite and the optional requirements file · _v0.1.0 (backend/oc_install, backend/oc_install.bat, setup/install_all)

formdeck passes `--lite` but nothing reads it. Here `oc_install` installs `requirements_optional.txt` when that file exists unless `--lite` is given, so the flag is real the day an optional file appears and harmless until then. On macOS, `oc_install` falls back to `requirements.txt` when `requirements_macos.txt` is missing, and `install_desktop` and `build_app` do the same for the desktop file.

## 13. The freeze collects RDKit and Indigo whole · _v0.1.0 (setup/freeze_backend, setup/freeze_backend.bat, build_app)

PyInstaller is run with `--collect-all rdkit --collect-all indigo`. RDKit has data files and Indigo loads a native library from `indigo/lib` that static analysis does not see, so a plain import scan would ship an engine that fails at first use. formdeck's addins, odp preset and pptx collects are deck work and are gone. The freeze refuses to run without THIRD-PARTY-NOTICES.txt because it is bundled with `--add-data`; formdeck's build_app forgot to bundle it, FormChem's does not. Not run in this phase, so `--collect-all indigo` finding its native library is unverified.

## 14. build_app logs everything and tolerates a missing lockfile · _v0.1.0 (build_app, setup/desktop_check)

The whole run is teed to `build_app.log` with `exec > >(tee ...)` after argument parsing, so `--help` and bad options do not write a log. `--bundles` requires a value. When `src-tauri/Cargo.lock` does not exist yet, the CLI and crate version check is skipped with a message and does not fail; `desktop_check` uses `awk ... || true` for the same reason under `set -e`. npm uses `npm ci` when a lockfile exists and `npm install` otherwise. `setup/desktop_build` execs `./build_app`, so `./formchem desktop build --config <file>` works for formcompiler's contract mode.

## 15. Windows twins for every script · _v0.1.0 (build_app.bat, setup/desktop_build.bat, setup/doctor.bat, setup/clean.bat)

`build_app.bat` takes the bash options (`--debug --bundles --config --target --clean --reinstall --yes`, plus `--open`). Each step's command is written to a temp .cmd and run through PowerShell `Tee-Object -Append` into build_app.log, which avoids cmd quoting of `--config "path"` inside a PowerShell argument; without PowerShell it falls back to plain `call`. `--reinstall` deletes `backend\venv` and `frontend\node_modules` first, `--yes` installs Rust with `winget install Rustlang.Rustup`, and relative `--config` paths resolve against `FORMCHEM_CALLER_DIR`. Inline JSON for `--config` is not supported under cmd; formcompiler passes a file. `setup/desktop_build.bat` forwards every argument to `tauri build`. None of the .bat files were run here (no Windows machine), so the PowerShell tee and the desktop_check parsing are unverified.

## 16. The notices generator reads installed packages · _v0.1.0 (setup/notices.py, setup/notices_crates.py)

THIRD-PARTY-NOTICES.txt is generated from what is installed: Python packages in the venv, npm packages in node_modules and crates in the cargo registry. Python roots are `requirements.txt`, `requirements_macos.txt` and `requirements_optional.txt` (each only if it exists); lines starting with `-` are skipped, because formdeck read `-r` as a package name. The bootloader entry comes from the pyinstaller pin in `requirements_desktop.txt`. Fonts are read only when `frontend/public/fonts/full/<family>/OFL.txt` exists. A missing package-lock.json or Cargo.lock counts as none. `ROOT_CRATE` is `formchem`, so the src-tauri package name must stay `formchem`. `setup/licence_texts/` is not copied: crates that publish no licence file get the note that the published crate carries none, and `--check` does not fail on that.

## 17. i18n_tool paths and the do-not-translate list · _v0.1.0 (setup/i18n_tool.py)

Keys live in `frontend/src/i18n/keys` and locales in `frontend/src/i18n/locales`; the scan skips the `i18n`, `data` and `dock` folders and filters on the `fc-` class prefix. The do-not-translate list keeps formdeck's two code fragments and the Tauri menu ids, and adds `Antigravity`, `Apache License 2.0`, `Apache-2.0` and the four required strings (the copyright line with its dot, the Apache-2.0 copyright string, "by nodemode.ai" and "FormChem"). formdeck's demo deck titles are dropped. If the keys or locales folders are missing, the tool sees no languages, so `check` with no strings passes.

## 18. The command catalogue client and the Claude launcher · _v0.1.0 (setup/catalogue.py, setup/claude_launch.py, setup/line_counts.py)

`catalogue.py` uses formdeck's endpoints (`GET /api/commands`, `GET /api/commands/{id}`, `GET /api/extensions/agent`, and MCP `POST /mcp` tools `run_command` and `extension_command`) under the client name `formchem-cli`, reading `FORMCHEM_URL` and `FORMCHEM_PORT` (default 8220). `claude_launch.py` uses the family agent finder in `backend/app/services/agent_lookup.py` when it exists and otherwise `FORMCHEM_CLAUDE_BIN` or `claude` on PATH; its MCP server name is `formchem` with allowed tools `mcp__formchem`. `line_counts.py --check` passes when README.md is missing or has no product-code line, and counts a folder that does not exist as 0, so the check works before the code exists.

## 19. Settings keys have shapes · _v0.2.0 (routers/system.py PREF_SHAPES, SETTINGS_KEYS, _shaped)

Preferences added 22 engine keys, and `PREF_SHAPES` lists each with its type. `SETTINGS_KEYS` is the old set plus every key in `PREF_SHAPES`, and `_shaped()` runs on write: a value of the wrong type or an unknown enum value is dropped, numbers are clamped to the range, ints are rounded and floats are rounded to 2 places. `autosave`, already a key, is now dropped unless it is a bool. A bad value is therefore ignored rather than stored, so a later phase can read a key without checking it again. The keys, with ranges: autosave (bool) and autosaveInterval (10 to 3600 s); drawStyle (journal1996, journalCompact, presentation, largePrint), bondLength (4 to 72 pt), lineWidth (0.1 to 8), boldWidth (0.5 to 16), labelSize (4 to 48), colorAtoms, carbonLabels (none, terminal, all); valenceWarnings, implicitHydrogens, stereoLabels, aromaticStyle (alternating, circle), expandAbbreviations; display3d (stick, ballStick, spaceFill, wire), forceField (MMFF94, UFF), quality3d (draft, standard, high); exportDpi (72 to 2400), embedEditable, transparentBackground; lookupNames, checkUpdates and fetchTools, which default to false because FormChem sends nothing unless the person turns something on. Only `checkUpdates` is used in 0.2.0; the rest are read by later phases through `config.read_settings()`. `agentsAllowed`, `agentsBlocked` and the agent program paths stay sealed and are written by the window only.

## 20. The library service owns library.json · _v0.2.0 (services/library.py, routers/library.py)

Home's lists come from `library.json` in the data folder: `{recent, templates, databases, trash, updated}`. A recent entry is a path string or `{path, name?, opened?}`, and it is refreshed from disk on every read: the name falls back to the file name, `modified` and `size` come from `stat`, and `exists: false` marks a missing file, which the card shows as "File not found". Unknown entries are skipped on read and dropped on the next write. Writes go to a unique temp file in the data folder, are fsynced and then renamed with `os.replace`, under a module RLock, so a crash leaves the old file whole. `item_id(path)` is the first 12 hex digits of the SHA-1 of the expanded path, so a card keeps its id across runs. `remember(path, name=None)` puts a path first, deduplicated, capped at `RECENT_CAP = 50`; phase 3 calls it on open and save. Routes: GET /api/library, GET /api/library/recent, and POST /api/library/forget with `{ids?, paths?, all?}` (422 when nothing is named). GETs pass the window key guard as reads; forget needs the key, which the window's patched fetch adds. Verified against a scratch data folder: only `library.json` is left behind, with no temp files.

## 21. The router list and the lifespan · _v0.2.0 (app/main.py)

Routers are included in this order: system (prefix /api), chat (prefix /api), library, commands, extensions, terminal, live, mcp. Only chat takes its prefix at include time; the others declare full paths. The path sets do not overlap, so the order is for reading only. `consent` is imported in main.py only so `live.HANDLERS["consentAnswer"]` exists before mcp imports it; importing `mcp` registers the `handoffs` handler too, so main.py must import it. The lifespan follows formdeck: before `yield`, after the discovery file is written, `claude_code.sweep()` and `terminals.bind(loop)`; after `yield`, `await chat_engine.stop_all()`, `terminals.close_all()`, `claude_code.revoke_all()` and then the discovery file is removed. So running chat turns, terminal children and in-app agent tokens all end with the engine. `/mcp` is in `window_key.OPEN`, so agents need no window key. `formchem_engine.py` MODULES was not extended: ptyprocess and httpx are optional there.

## 22. Terminal sessions are code execution · _v0.2.0 (services/terminal.py, routers/terminal.py)

A terminal runs the person's programs, so every route and the stream socket check a loopback Host, an Origin that is absent or local, and the window key (`require_local`). The service is formdeck's with three changes. `base_env` strips `FORMCHEM_INAPP_TOKEN`, `FORMCHEM_WINDOW_KEY` and `FORMCHEM_WINDOW_KEY_STDOUT` from the child's environment (clause 11 of the dock contract), and the in-app token is added back only to its own agent tab. The stream socket ignores input or resize for a terminal that closed in the meantime, where formdeck let a KeyError end the socket. The environment names are `FORMCHEM_TERMINAL`, `FORMCHEM_URL` and `FORMCHEM_MCP_URL`, and the engine URL comes from `config.port()`. Sessions use `ptyprocess` on macOS and Linux and `pywinpty` on Windows. Checked with a TestClient: 403 without the window key, 200 with it, a shell opens, typed input echoes through the socket and DELETE closes it. Windows and the frozen engine were not exercised.

## 23. The agent finder and program checks are vendored or ported whole · _v0.2.0 (services/agent_lookup.py, agent_programs.py, claude_code.py)

`agent_lookup.py` is formdeck's file copied byte for byte (SHA-256 313fcd40..., which is `LOOKUP_HASHES["1.1.0"]`); `setup/agents.py` checks it. `agent_programs.py` has `TOKEN_VAR` `FORMCHEM_INAPP_TOKEN`, the programs codex, cursor-agent and agy, the tab entry name `formchem_tab`, a 60 s status cache, and `ours()` recognises config written with either `formchem` or `formchem_tab`. `claude_code.py` reads the overrides `FORMCHEM_CLAUDE_BIN`, `FORMCHEM_CODEX_BIN`, `FORMCHEM_CURSOR_BIN` and `FORMCHEM_ANTIGRAVITY_BIN`, uses the in-app header `x-formchem-inapp` (`INAPP_HEADER`, `is_inapp`, `inapp_name`), names its MCP entry `formchem_tab` and gives Claude Code tabs `--allowedTools mcp__formchem_tab`. Its child exit event is `formchem_exit`, and `plain_prompt()` strips the "(The person has drawing ...)" suffix the chat adds. The note texts name `get_context`, `list_commands`, `run_command` and the formchem-harness skill, so the tool names in mcp.py must stay in step with them.

## 24. Consent is asked in the window and sealed in the engine · _v0.2.0 (services/consent.py)

When an outside agent asks to change something, `ask(agent_name, summary)` raises one question in a window and waits. `CONSENT_WAIT` is 120 s; answers are deny, once and always (`CONSENT_ALWAYS` is "all"); after a deny the same agent is refused for 120 s; one question runs at a time (a lock); and it retries while a window reloads. When the question is settled it sends `consentGone` with the reason answered, expired or dropped. Always is stored through `config.write_settings({"agentsAllowed": True})`, which seals it. Blocked (`agentsBlocked`) refuses at once; `agentsAllowed`, an in-app agent, or a window that said hello with `agents: true` passes at once. `refusal(agent_name, summary, inapp=False)` returns the sentence to give the agent (formdeck's wording) and `asked(tool_name, args)` builds the "what" summary. Importing the module registers `live.HANDLERS["consentAnswer"]`, so an answer from any window settles the question; the answer is raced against the window's tool reply and the first wins. Both paths were checked over a live socket: a `consentAnswer` of once allows without storing, and a tool reply of allow stores `agentsAllowed`. ask with no window open returns False.

## 25. Chat has four providers and no deck features · _v0.2.0 (routers/chat.py, services/chat/)

Providers are connected (an outside agent reads the chat through the inbox), claudecode (`claude -p --output-format stream-json --verbose --include-partial-messages`, as formdeck), anthropic, openai and ollama; keys exist only for anthropic and openai. formdeck's ideas.py, translate.py and the deck outline in the system prompt are left out as deck features. `services/chat/tools.py` looks `app.routers.mcp` up lazily and uses its `TOOLS`, `Agent` and `call_tool`; the names `chat_inbox` and `chat_reply` are filtered out for model providers (`CHAT_ONLY`). The six MCP tools of entry 27 do not include `chat_inbox` or `chat_reply`, so connected mode queues a message but an outside agent cannot read or answer it yet; the helpers it needs (`convo.wait_for_unread`, `engine.inbox_payload` with the key `doc`, `engine.mark_seen`, `engine.agent_reply`) exist and the tools are to be added to mcp.py. API providers chat without tools when `app.routers.mcp` has none. Real programs and endpoints were not run.

## 26. The extensions router and the vendored resolver · _v0.2.0 (routers/extensions.py, services/formext_host.py)

`formext_host.py` is formdeck's kit copied byte for byte (identical in formvis and formVFX) and never edited. The router carries its own `require_local` (loopback Host, an Origin that is absent or loopback or configured, then the window key), because formdeck imports it from its terminal router; behaviour is the same, and it can be swapped for the terminal router's later. The product is `formchem` and refusal texts say FormChem; the kit's own reasons use the lower case app name, for example "it needs formchem 0.2.0 or newer". `GET /api/extensions/stamp` (taken from formvis; formdeck lacks it) returns the two file times of `enabled.json` and `dev.json`, so the window polls two `stat` calls and fetches the list only when it changed. The agent endpoints keep formdeck's shape with the optional `deck` renamed `doc`. `LocalGuard` exempts GET and HEAD on `/api/extensions/files/` so sandboxed frames (origin `null`) can load their files. Checked with a scratch FormPortal root: a dev.json package lists ready, `minimum_app 0.2.0` is refused on 0.1.0, the entry file is served with the contract's CSP, `../manifest.json` is 404, `/fetch` is 403 without the key and for a non-public address, and `agent_command` with no window answers "No FormChem window is open".

## 27. The MCP server has six tools · _v0.2.0 (routers/mcp.py)

The tools are `get_context`, `list_commands`, `run_command`, `extensions_list`, `extension_command` and `handoff`. Read-only: get_context, list_commands, extensions_list. Approval gated: run_command, extension_command and handoff (`MUTATING` holds the first two, and handoff counts as changing when `state` is given, formdeck's rule). get_context says plainly that there are no documents and that drawing arrives in `DRAWING_FROM = "0.3.0"`, with `drawingTools: false` and `documents: []`. There are no `deck` or `doc` arguments because no documents exist. There are no prompts (formdeck's build-a-deck prompt is deck specific); the server advertises tools and resources, `prompts/list` answers an empty list, and the resource is `formchem://guide`. `_clip` uses the ellipsis character U+2026, as formdeck. The server name is `formchem` and its version is `config.VERSION`. Verified with a TestClient and a real uvicorn: initialize returns a session id, tools/list returns the six tools, cross-site Origin gets 403, GET /mcp 405 and DELETE /mcp 204. Through the wired app, `run_command shortcuts` raised the consent question, Allow once ran it in the window, and `run_command save` answered an error because save is off.

## 28. The approval gate fails closed · _v0.2.0 (routers/mcp.py _gate, _inapp)

An in-app agent (a Claude Code tab launched from the dock, trusted by `claude_code.is_inapp(header)`) skips the question; anyone else goes through `consent.ask`, imported lazily inside the gate. If `app.services.consent` cannot be imported the gate refuses, so a missing module can never open the door. When `ask` returns False the refusal sentence is chosen from `agentsBlocked`, `bridge.window_connected()`, or else "did not allow". The gate runs before argument validation, as in formdeck, so a malformed changing call may prompt once. If `claude_code` cannot be imported nobody counts as in-app. The extension tools are looked up lazily from `app.routers.extensions` and a missing module gives a sentence rather than a crash.

## 29. Handoffs live in memory · _v0.2.0 (routers/mcp.py HANDOFFS, live.HANDLERS["handoffs"])

A handoff (state working, ready or question, with a note, or clear) is kept in `HANDOFFS`, one per agent name, in memory: it belongs to one engine run and is not written to settings. A question needs a note. The engine broadcasts `{t: "handoff", agent, state, note, at}` to every client, and `{t: "agents", names}` when a new agent name initializes. A window sends `{t: "handoffs"}` after connecting and gets `{t: "handoffs", items}` newest first, so a window opened later still shows notes posted while none was open. Importing the router registers that handler, which is the second reason main.py must import `mcp`.

## 30. The command catalogue endpoints · _v0.2.0 (routers/commands.py)

formdeck's module without the deck argument, with `require_local` local to the module. The window posts its catalogue to `POST /api/commands/catalogue` as `{size, missing, commands}` and it is stored as `commands-catalogue.json` in the data folder. `GET /api/commands` and `GET /api/commands/{id}` serve it. New: `POST /api/commands/run` with `{id, params}` (declared before `POST /{cid}`), the `size()` and `unknown()` helpers, and a refusal with a sentence for a catalogue entry with `enabled: false`, which is how commands of later versions say "later". `./formchem cli list`, `describe`, `run` and `batch` use these routes and the MCP tools.

## 31. stdio relay, agents sync and the skill packs · _v0.2.0 (setup/mcp_stdio.py, setup/agents.py, .claude/skills, .agents/skills, agents/manifest.json)

`mcp_stdio.py` is formdeck's relay with FormChem names and port 8220. New: when `FORMCHEM_INAPP_TOKEN` is in the environment it is sent as `x-formchem-inapp` on every request, so a stdio client launched from a FormChem tab is trusted, and the token is removed from the environment of an engine the relay starts. `agents.py` differs from formdeck in four ways. `sync` mirrors only into the repo's `.agents/skills`, because formdeck's sync also wrote into the home folders and had to be cleaned up afterwards; `install` still copies to home, repo and caller targets. `sync` regenerates `.claude/skills/formchem-harness/references/tools.md` from `TOOLS` by reading mcp.py with `ast`, so plain `python3` works and the engine is never imported. `sync --dry-run` is an alias of `--check`. The dock module and agent finder checks pass when the file is absent and compare the hashes when present; `extensions.host_api` is read from `formext_host.py`. There are no legacy skill or server names. Skills: `formchem-harness` (with sub-skills session-and-connection, handoff and visual-qa) and `formchem-skillset` (sub-skills engine, window-shell, menus, dock, extensions, agents, desktop, release, clean-room). After any edit to `TOOLS` or a skill, run `./formchem agents sync` and commit the regenerated tools.md, `.agents/skills` and manifest. `sync --check` on the merged tree reports "agents: in step".

## 32. The notices check needs packaging · _v0.2.0 (setup/notices.py, .github/workflows/ci.yml)

The CI failure on the notices job was a missing `packaging` module, not a missing entry: the fallback for distributions not installed on the runner (pywinpty, pywin32-ctypes, pyinstaller) already existed. The job now installs `packaging` together with backend/requirements.txt, and `notices.py` exits 2 with a sentence instead of a traceback when it is missing. Checked in a fresh Python 3.12 venv with only the backend requirements: a traceback without packaging and "third-party notices cover everything that ships" with it. THIRD-PARTY-NOTICES.txt regenerates byte-identical, because phase 2 added no dependency (xterm was already listed).

## 33. The i18n scanner skips values that are not words · _v0.2.0 (setup/i18n_tool.py)

The scanner that finds new strings treated some code-like values as text, which put 25 junk keys into the first scan. It now skips rgba and color-mix values, `:not(` and attribute selectors, `fill="` and `stroke="` fragments, and `[tag]` console prefixes. With that, `frontend/src/i18n/keys/part01.json` holds the 509 real new strings, and `./formchem i18n check` reports only missing translations in the 25 other languages.

## 34. Desktop update commands refuse until a key exists · _v0.2.0 (src-tauri/src/main.rs check_for_update, install_update, build.rs APP_COMMANDS, capabilities)

Ported from formvis: `check_for_update` returns an `UpdateReport` (`status`, `version`, `message`, `notes`) and keeps the found update in a `FoundUpdate` state; `install_update` installs it. Both refuse while the updater public key in tauri.conf.json is empty, which it is until the first release, so a browser-built or unsigned app can never be told to download code. They are registered in `generate_handler`, in `build.rs` and in the capability (`allow-check-for-update`, `allow-install-update`). The shell's own start-up check and its dialog are gone, so the window's Network switch is the only automatic check. `rustfmt --emit stdout` parses main.rs, but no cargo build was run, so this is uncompiled.

## 35. Every object lives in one map keyed by id · _v0.3.0 (docs/FORMAT.md, services/model.py)

The document is one JSON file and the contract for it is docs/FORMAT.md, shared word for word with the window's model.ts. All objects (fragments, text, arrows and the rest) sit in a top-level `objects` map keyed by id; pages hold `order` (ids, back to front) and groups hold `children`. Atoms and bonds are maps inside a fragment too. The reason is paths: nearly every edit address is plain map keys such as `["objects", fid, "atoms", aid, "x"]`, so no op has to search a list for an id, and z-order is a single `move` in `order`. Bond crossings use an explicit bond `z`, because map order carries no meaning and an undo can put a restored key last. Ids are short random strings, stable for life, and any `set` whose last key is `id` is refused. Bond `bold`, `dashed` and `hashed` are display flags apart from `order`, and a reversed wedge is a swap of `a` and `b` (the narrow end is always `a`), so there is no "reversed" stereo value. TLC spots store `rf`, not y, so resizing a plate never changes an Rf. Label fonts: Arimo for Arial and Helvetica, Tinos for Times.

## 36. Ops carry their own inversion · _v0.3.0 (services/ops.py)

A change is a transaction `{id, label, origin, ops, inverse}` and each op is `set`, `ins`, `del` or `move` on a path (docs/FORMAT.md). The engine normalises every incoming op and stores that form: `set.old`, `ins.index`, `del.index` plus `del.value`, `move.from`. With that, `invert(op)` needs no document, so undo, redo, the window's rollback of a rejected edit and the renderer's patch list all work from the transaction alone. An absent `old` means the key did not exist and JSON `null` is a real value. A path step `{id: x}` matches an object with that id or a string item equal to it, so page `order` and group `children` (lists of id strings) are addressable by id. Coalescing needs the same non-empty `coalesce` key, the same non-history origin and `at` within 1000 ms; the store adds the two conditions only it can see (see 40). Compaction merges sets on one path unless an op in between may overlap, then drops no-op sets.

## 37. Python ops mutate and roll back, validation is structural · _v0.3.0 (services/ops.py, services/model.py)

`apply_transaction` mutates the engine's document in place and, on any failure, rolls back with the inverses and raises `OpError` (`.errors`). The window's TypeScript ops are pure and share structure; the engine's are not, because it holds one document per drawing and copying it per edit would cost more than the rollback. Validation runs on the whole document after each transaction in both languages: ids, containment, bond ends, duplicate bonds, enum values and integer ranges. It is O(atoms + bonds + objects) and only structural. Valence is never a validation error, because a drawing with a pentavalent carbon is still a drawing. The root keys `format`, `format_version`, `id`, `created`, `modified` and `derived` are refused by ops; the store sets `modified` on save. `_is_int` accepts floats with an integral value (as JavaScript's `Number.isInteger` does) and never accepts booleans. The error strings are identical in both languages, which a random fuzz of 400 ops confirmed with zero differences.

## 38. Derived data is never stored in the document · _v0.3.0 (docs/FORMAT.md, services/store.py)

SMILES, InChI, implicit hydrogens, valence errors, CIP labels and masses are a derived cache. It is broadcast on the live socket after each transaction and never written to document.json or the package, and readers drop a `derived` key if they find one. The reason is that the cache is a function of the document and the engine version, so storing it would only let a file disagree with its own structure and make files differ between RDKit releases.

## 39. The store owns every open document · _v0.3.0 (services/store.py)

`Store.apply(doc_id, tx, origin, agent, client)` is async because it broadcasts; the synchronous core is `apply_now`. Origin `history` is refused from outside, because only undo and redo make it. MCP and agents call `await STORE.apply(doc_id, tx, "agent", agent=name)` and catch `OpError`. An empty transaction is accepted without a revision bump or broadcast, and a coalesced merge that compacts to nothing drops its undo step. `dirty` is true after any applied change and false after a save at the same revision; undoing back to the saved state still counts as dirty, which is the safe side. Opening a package whose document id is already open gives the second copy a fresh `d` id, since the store is keyed by id; the file is not touched until saved. One derive loop per document runs in a thread on a deep copy and repeats until it has caught up with the latest revision. The chemistry module is imported lazily on each derive, so a failed import is retried and starts working as soon as it exists.

## 40. Undo keeps the original transactions · _v0.3.0 (services/store.py)

The stacks hold the original transactions (limit 500 per document) and undo applies `ops.undo_of` through `apply_transaction`, so the inverse is validated and a failing inverse leaves the stacks as they were. One undo step is one gesture, one command or one agent call. The `Session.chain` flag is the store's half of the coalescing rule: an edit joins the previous step only when nothing else was applied in between and the previous step was not undone. Undo and redo clear it. Restoring a version is one undoable user transaction that sets every non-protected root key to the version's value (or removes it) and merges the version's media bytes into the session.

## 41. A package is a zip with the mimetype first · _v0.3.0 (services/package.py)

`.fchem` is a zip: `mimetype` first and stored (so a file sniffer reads it at offset 30, as with other document zips), `document.json` as compact UTF-8 JSON deflated, `media/<id><ext>` (images stored, others deflated) and `thumbs/page-<n>.png` only when given (none this turn). The reader refuses a wrong mimetype, a newer `format_version`, a non-FormChem `format` and any validation error, each with a sentence a person can read; it accepts a missing mimetype, ignores unknown entries and wraps zip and zlib damage in `PackageError`. Only the standard library is used (zipfile, zlib).

## 42. Autosave, versions and recovery · _v0.3.0 (services/history.py)

The Preferences dialog stores `autosaveInterval`, while the brief named `autosaveSeconds`; `autosave_settings` reads `autosaveSeconds` first, then `autosaveInterval`, default 60 seconds, clamped to 10..3600, and `autosave: false` turns it off. The loop ticks every 5 seconds and writes only dirty documents whose revision changed; an agent transaction autosaves at once, so an agent's work is on disk before the person looks. Autosave writes `<data dir>/Autosave/<doc id>.fchem` and a `.json` with the original path, so recovery can reopen at that path marked dirty. Save and close delete both; quitting with unsaved work leaves them and they show in recovery next start. Every save copies the package bytes to `<data dir>/Versions/<doc id>/<UTC stamp>.fchem` and keeps 20.

## 43. Importers scale and lay out foreign coordinates · _v0.3.0 (services/importers.py)

An import becomes a new unsaved drawing titled by the file stem, with `meta.imported = {name, format}`, and the source goes to Recent. Missing or clashing ids are replaced, and bonds to missing atoms or duplicate pairs are dropped with a warning. If the median bond length is outside 0.8 to 1.25 of the style's bond length the whole import is scaled to it, which catches Angstrom coordinates. Several fragments are laid out in rows from the top-left margin, two bond lengths apart, each row centred vertically. The parser must hand over coordinates already in page orientation (y down), so the molfile flip is in `chem/convert.py` and not here.

## 44. The documents router and the live transaction messages · _v0.3.0 (routers/documents.py)

Importing the router registers the live handler `HANDLERS["tx"]`, so one include line wires REST and the socket together. A window sends `{t:'tx', doc, tx}` and is always origin `user`; a non-window hub client is origin `agent` with its name. Every client gets `{t:'tx', doc, rev, tx, client, dirty, canUndo, canRedo, merged?, agent?}` where `tx` is the normalised transaction just applied (for a coalesced edit, the new delta and not the merged step), and the sender gets it before its `txAck`, so a window skips a `tx` carrying its own client id. A refusal is `txReject` with the OpError list; over REST it is a 409 with `{detail: {message, errors}}`, and nothing changed. `derived` goes out as its own message, `{t:'derived', doc, rev, derived}`, with every fragment's `rev` set to the document revision, so a window can tell a fresh cache from a stale one. Changing routes need the window key, like every other router.

## 45. One converter is the only way into RDKit · _v0.3.0 (services/chem/convert.py)

`to_mol(frag)` is the single path from a drawing to an RDKit molecule, so every module sees the same atoms. Atoms and bonds are added in sorted id order, so two conversions of the same fragment have identical indices (layout's wedge repair relies on that). Bonds are always added begin = `a`, end = `b`: a wedge's narrow end is RDKit's begin atom and a dative bond points donor to acceptor, as FORMAT.md says. The conformer is page points times 1.5 over the median bond length, with y negated (the page is y down, a molblock y up). `from_mol` reverses it: the median bond becomes the requested length, y is negated and the bounding box's top-left goes to `origin` (default 72, 72). Imports never keep foreign absolute positions, but relative positions inside one import are kept (cdxml components, reaction rows). Radicals: doublet is one unpaired electron, singlet and triplet two; RDKit cannot tell those apart, so two electrons are written back as `triplet`. A pinned `hydrogens` count sets explicit Hs with NoImplicit; `from_mol` sets `hydrogens` only where the default valence model would give a different count, so ordinary imports stay unpinned.

## 46. Abbreviations expand only when the label is not an element · _v0.3.0 (services/chem/abbrev.py)

75 abbreviations map to a SMILES with a `*` attachment and a reversed label. A label expands when the atom has `expansion` (looked up in the document's `expansions`) or when the label is in the table and is not element-like for the atom's element, so `OH`, `NH2`, `H2N`, `CH3`, `D` and `T` stay as the element. `Ac`, `Pr` and `Np` collide with real elements and mean acetyl, propyl and neopentyl even when the element field says the metal; Np only when bonded to exactly one carbon. Expanded atoms take the abbreviation atom's coordinates and are not "drawn": they never appear in implicit H, aromatic rings or CIP maps, and their valence problems become one `abbreviation_valence` warning on the abbreviation atom. An unknown label on `*` becomes a dummy atom with `unknown_label` and is left out of the formula and masses, while generic labels (R, Ar, X, Hal) are shown literally (C6H5R).

## 47. Sanitising never throws and valence is a list, not a rule · _v0.3.0 (services/chem/perceive.py)

`sanitize` runs `DetectChemistryProblems` first, then `SanitizeMol(catchErrors=True)` with the failing steps removed (properties for valence errors, kekulisation for odd aromatic systems), then `UpdatePropertyCache(strict=False)`. A drawing is the person's, and it must never crash the engine or lose atoms because the chemistry is wrong. Valence errors use RDKit's `HasValenceViolation` with radical electrons counted, and each one carries `allowed`, the isoelectronic list (N+ like C, O- like F, C- like N); it is empty for metals, which are never flagged. Neutral N with valence 5 is a `hypervalent` warning, not an error. RDKit turns N(=O)=O into the charge separated form for identifiers only, and that emits `hypervalent` naming the atoms; the drawing is never changed. A pyrrole drawn without its H gives `cannot_kekulise` naming the atoms, and pyridine bound to PdCl2 by a dative bond gives C5H5Cl2NPd with no valence error and no hydrogen on the nitrogen.

## 48. Stereo from wedges, CIP from the new labeller · _v0.3.0 (services/chem/convert.py assign_stereo, perceive.py)

Wedge and hollow are BEGINWEDGE, hash is BEGINDASH, wavy is UNKNOWN; `either` on a double bond is EITHERDOUBLE and the bond is forced to STEREOANY, as is any double bond that touches a wavy bond. Parity comes from `AssignChiralTypesFromBondDirs` on the 2D conformer, E and Z from `DetectBondStereochemistry`, then `AssignStereochemistry(cleanIt=True)`. Hollow wedges are read as solid ones for now. The warnings say what the person drew wrong: `misplaced_wedge`, `conflicting_wedges`, `ambiguous_wedge` (neighbours within 15 degrees of a line, or a wedge in the middle of a T), `unknown_ez`, `undefined_stereocentre`. CIP labels come from `rdCIPLabeler.AssignCIPLabels` (the 2018 rules) with a 250000 iteration cap; an overflow gives `cip_failed` and no labels, because a hang in the engine would freeze every window. RDKit's legacy stereo perception is the 2025.09 default and is used as it is.

## 49. Identifiers and the Hill formula · _v0.3.0 (services/chem/ids.py)

Canonical SMILES and CXSMILES come from RDKit (`CX_ALL_BUT_COORDS` minus atom properties, with the private `fc_id` and `fc_owner` props stripped); the canonical form version is `ENGINE`, and `derive_document` puts it at the top level as `engine`. Only standard InChI is made. Dative, zero, hydrogen and ionic bonds are removed first, because the library rejects them and standard InChI disconnects metals anyway; a dummy atom gives an empty InChI with `inchi_unavailable`. Routine remarks (protons added, salt or metal disconnected) are not reported, others become `inchi_warning`. The Hill formula is our own writer: C, H, then alphabetical (all alphabetical with no carbon), D and T for 2H and 3H placed after H, other isotopes as `[13C]` after their element, the charge appended. One formula per fragment covers all pieces (sodium acetate is C2H3NaO2), and `properties` also returns the per-piece formulas.

## 50. Masses and the isotope pattern · _v0.3.0 (services/chem/mass.py)

No data file: RDKit's periodic table gives every weight, isotope mass and abundance. Average mass uses `GetAtomicWeight` (so O is 15.999 and glucose's oxygen is 53.284 percent, 0.004 off a hand calculation with another table); monoisotopic uses the most abundant isotope (Fe is 56); explicit isotopes use `GetMassForIsotope`. The electron mass is subtracted per positive charge so that `mz` is a real ion mass, and `mz` exists only for charged fragments (absent in the derived cache, null in `/properties`). The isotope pattern is a per-atom convolution binned by nominal mass with intensity-weighted exact masses, pruned at 1e-6 of the running maximum, with peaks under 0.01 percent dropped and the top 10 returned. Bromobenzene gives 156 : 157 : 158 : 159 as 100 : 6.55 : 97.46 : 6.37 and dibromoethane 1 : 2 : 1. Derived keeps `mw` to 4 and `exact_mass` to 6 decimals; the window shows 2 and 4.

## 51. The derived cache key ignores position · _v0.3.0 (services/chem/derive.py)

The key is a sha1 over atom chemistry fields, bond chemistry fields, coordinates relative to the fragment's top-left (rounded to 0.001 pt) and the expansions the fragment uses. So moving a whole fragment, recolouring, relabelling sides, changing z-order or renaming never recompute. It is an LRU of 2048 entries behind a lock, and any engine exception becomes an `engine_error` warning with empty values, so the cache cannot take the derive loop down. Measured on four fragments (13, 14, 254 and 69 atoms): cold 42 ms, warm 2 ms, one edit to the 254-atom fragment 72 ms, translating it 3 ms.

## 52. Layout keeps the drawing in place · _v0.3.0 (services/chem/layout.py)

Layout is CoordGen (`rdCoordGen.AddCoords`) with RDKit's `Compute2DCoords` as the fallback. CoordGen rescales and recentres a coordinate map, so fixed atoms are fed at bond length 1.0 and the result is fitted (rotation plus translation) onto their old positions, after which they are returned exactly as they were. Without fixed atoms the result is fitted onto the old positions of all atoms, so a re-layout keeps its place and rough orientation. `ids` lays out the selection with every other atom fixed. Layout works on the drawn graph (abbreviations as dummies, `expand=False`). `clean` lays out each connected component of the selection on its own and fits it onto its old position allowing a mirror image, and then `restereo` swaps wedge and hash wherever the new geometry flipped a centre, with a `stereo_changed` warning if an E or Z changed. The route returns both coordinates and the stereo swaps, so the window applies them in one transaction and the wedges keep their meaning. L-alanine stays S after `clean` of a jittered copy.

## 53. Readers and writers for the chemical formats · _v0.3.0 (services/chem/io.py)

SDF uses `SDMolSupplier` (indexed, parsed on demand): a record that fails to sanitise is re-read unsanitised with a warning, one that cannot be read is skipped with a warning, data fields go to the fragment's `data` and the title line to `name`, and at most 1000 records are read per call (`truncated`). RXN and reaction SMILES place reactants left, a 4 bond-length gap for the arrow and products right, with agents lifted 3 bond lengths above the gap; the plus signs and the arrow are the window's job (`reaction_arrow`). CML is parsed with ElementTree, namespace-agnostic, in both the element and the array-attribute forms. cdx and cdxml go through Indigo to a V3000 molfile and are split into connected components, because Indigo merges ChemDraw fragments; for cdxml the dropped objects are counted by tag into one `cdxml_dropped` warning, so nothing vanishes silently. The molfile writer writes the drawing's own wedges and not RDKit's re-wedging, uses the title line for the name, switches to V3000 past 999 atoms or bonds (`v3000`), warns `v2000_lossy` for dative and hydrogen bonds, and writes abbreviations expanded (`abbreviations_expanded`). Not built: SMARTS, RDfile, JCAMP, HELM, SUP Sgroups, enhanced stereo groups, query features (ignored with `query_ignored`).

## 54. The chem router is five routes with strict limits · _v0.3.0 (routers/chem.py)

`/api/chem/parse`, `derive`, `layout`, `convert` and `properties` carry full paths, so the router is included without a prefix and sits behind the existing LocalGuard and window key. Bad input is a 422 (fragment shape, bond ends, ids, `bond_length` outside 1 to 500 pt, unknown format or target), text over 20 MB is a 413 and more than 5000 atoms a 422, so a stray paste cannot occupy the engine. Parse accepts an optional `format` and otherwise detects one, and a reaction comes back as `{reactants, products, agents, arrow}` with a suggested arrow. RDKit 2025.9.3 (BSD-3-Clause) and epam.indigo 1.49.0 (Apache-2.0) are the only chemistry libraries and were already pinned in requirements.

## 55. The new routers join main.py and the autosave loop starts with the lifespan · _v0.3.0 (app/main.py)

`documents` and `chem` are included after `library`. The lifespan calls `history.start()` after `terminals.bind(...)` and `await history.stop()` before `_clear_discovery()`; without those lines the loop would start lazily on the first applied transaction, so they only make it start earlier and stop cleanly. The wiring also fixed a call: `store._derive_loop` and `derive_now` now call `derive_document(snap, rev)`, matching the chem signature `derive_document(doc, rev=0, only=None)`. Before that, every fragment came back with revision 0 until `_shape_derived` overwrote it, which hid the mismatch. With `autosaveInterval` set to 10, an edited open drawing had its Autosave files within 17 seconds.

## 56. Imports read through read_file at the drawing's bond length · _v0.3.0 (services/importers.py)

The importer calls `chem.io.read_file(path, bond_length=<style bond length>)` and not `parse_file`. That keeps the reader's warnings (as text) and lays imports out at the drawing's own bond length. `FORMATS` now lists every extension `io.EXTENSIONS` reads (.mdl, .sd, .smiles, .cxsmi, .cxsmiles, .inchi and .cdx were added), so a file the chemistry service can read is never refused by the store's own list. The y axis was already right: `convert.from_mol` negates it, and the atom at the top of a molfile lands at the top of the page.

## 57. Saving by name and saving a copy · _v0.3.0 (services/store.py, routers/documents.py)

With no path and no saved path, or when a `name` is given, a save goes to `<data dir>/Drawings/<safe name or title>.fchem`, using `files.free_name` when that file exists and is not the drawing's own file. A browser has no real path to give, so naming is the only way a browser person can save. `Store.save_copy(doc_id, path=None, name=None)` writes a package under a fresh document id and leaves the path, dirty flag, versions and autosave of the original alone, so a copy can never be mistaken for the drawing. The route is `POST /api/documents/{id}/save` with `{path?, name?, copy?: true}`.

## 58. Uploads are copied into the data folder first · _v0.3.0 (routers/documents.py)

`POST /api/documents/upload` takes a multipart `file` or `files` (window key, 50 MB cap), stores each under `<data dir>/Imports/<safe name>` with a free name, and then opens it with `STORE.open`. A .fchem uploaded from a browser is opened from its Imports copy and saves back there, because the browser never reveals the original path; the desktop shell opens the real path through the Tauri dialog instead. An extension that is not a known chemical or package type is a 400, and a missing window key a 403.

## 59. The derived cache carries elemental analysis · _v0.3.0 (services/chem/derive.py)

Derived fragments now include `elemental_analysis` (`{symbol: percent}` from `mass.elemental_analysis`), so the Analysis panel fills every row from the cache and the window never computes percentages itself. The contract owner added `elemental_analysis?` to `DerivedFragment` in model.ts and to the Derived table of docs/FORMAT.md. The top-level `engine` key that `derive_document` adds beside `doc`, `rev` and `fragments` is still outside FORMAT.md's table.

## 60. The skill packs describe what the code does, not the plan · _v0.4.0 (.claude/skills, .agents/skills, agents/manifest.json)

formchem-skillset gained `document-format`, `chemistry-engine` (with a warning-codes reference that maps 40 codes to the modules that emit them) and `canvas` (with a hover-keys reference that mirrors `HOVER_KEY_MAP`); formchem-harness gained `window-commands` and `extension-drawings`. Both packs went through the god-tier-skill-creator pipeline and its validator reports zero FAIL. The harness states what the code shows at the time, because a skill that promises a command that is off teaches an agent to fail: it tells agents to call `list_commands {id}` first, which gives the parameters and whether the command is on right now, and it quotes the window's real refusal text ("is not available right now: [reason]"). `open-recent {path}` with an absolute path is documented as the agent's file route, since the store imports molfile, SDF, RXN, SMILES, CML, cdxml and cdx into a new unsaved drawing. `agents/manifest.json` lists sub-skills from the folders, so a sync changes it whenever sub-skills are added (five this time). Not run: with-skill versus baseline runs of the evaluations; trigger accuracy was scored by keyword coverage only.

## 61. get_context lists open drawings and says what agents can do today · _v0.4.0 (routers/mcp.py)

The MCP text still said there were no documents. `get_context` now lists each open drawing (id, title, path, unsaved changes, revision, fragment count, formula) from `STORE.sessions`, taking the session lock for each and showing the formula only when the derived cache matches the current revision (otherwise "still being worked out", so an agent never reads a stale formula). `DRAWING_FROM` is 0.8.0: agents change drawings through `run_command` with the window's own commands and through Form extensions until dedicated drawing tools arrive. Telling agents the truth matters here because they act on it without asking.

## 62. The notices generator reads the flat font layout · _v0.4.0 (setup/notices.py)

The bundled fonts sit flat in `frontend/public/fonts` with `Arimo-OFL.txt` and `Tinos-OFL.txt`, but the generator only looked for `fonts/full/<family>/OFL.txt`, so THIRD-PARTY-NOTICES.txt carried no font licences. It now reads both layouts (a `Family-OFL.txt` file and an optional `Family-VERSION` file beside the fonts, or the old folder), and the notices were regenerated with both families. The licence is SIL OFL 1.1: Arimo and Tinos moved from `apache/` to `ofl/` in google/fonts in April 2026, so the Apache-2.0 named in the brief and in the first FORMAT.md is out of date; OFL allows bundling with software as long as the licence and copyright travel with the files.

## 63. Page geometry for reactions is an estimate in points · _v0.5.0 (services/chem/geometry.py)

Perception, layout and the grid need boxes for every object without a renderer. `object_box(doc, oid, style)` covers every kind: fragments from atom positions (`fragment_box`), text by an estimate of 0.55 em per character and 1.2 line height with sub and superscripts at 75 percent (`text_box`), arrows from their ends plus the arc's midpoint when bent (`arrow_box`), groups as the union of their children, and boxed kinds from `x`, `y`, `w`, `h` and `rot`. The estimate errs a little wide, which is the safe side for "is this near the arrow". `Frame(tail, head)` gives `along(p)` and `across(p)` and `project(box) -> (s0, s1, t0, t1)`, the coordinates every perception rule is written in. The window's render/bounds.ts measures the drawn text instead, so the two can differ by a fraction of a character; nothing compares them.

## 64. Perception works in the arrow's own frame · _v0.5.0 (services/chem/reactions.py)

Measuring along the shaft (s from the tail) and across it (t) makes tilted and vertical arrows work with the same rules. The constants are bond lengths of the drawing: `BAND_BONDS = 1.5` (agents and conditions: centre between the ends, within 1.5 of the shaft, from clean-room spec A section 11), `ROW_BONDS = 2.5` (reactants and products reach within 2.5 of the shaft's line), `END_BONDS = 0.5` (an object may overlap an end by half a bond), `JOIN_BONDS = 1.0`. Walking away from the tail (or head), the nearest structure takes the role and the next joins only across a plus sign in the gap or a gap under one bond length, so in A + B -> C + D -> E the second step's reactants are C and D, and a step stops at another arrow. Captions never take a role; text takes one only as conditions in the band, or as a reactant or product when `formula` is true. Resonance, curved, fishhook, arc, plain, fragmentation and dissociation arrows are not steps; a retro arrow swaps the sides; an arrow with `head: none` and a tail head points backwards. Steps whose products are another step's reactants chain into one reaction, ordered by chain depth then arrow position; separate arrows are separate reactions, top to bottom, left to right. Only top-level page objects are looked at (a group is one object) and a bent arrow is read by its chord. FORMAT states the distances.

## 65. Re-perceiving keeps ids, explicit steps and writes nothing when equal · _v0.5.0 (services/chem/reactions.py perceive_ops, preview)

Perception is one `set` of `["pages", {id}, "reactions"]` labelled "Perceive reactions". Running it again keeps reaction and step ids (matched by arrow), keeps `coefficients` and `stoich` filtered to the ids still in the step, and returns no op when the result equals what is stored, so a second run answers `changed: false` and adds no undo step. A step with `explicit: true` is copied verbatim, even when its arrow was deleted (reported in the summary's `stale`), because the person or an agent set it on purpose. `preview` runs the same code without writing, for `GET .../reactions/preview`.

## 66. Reaction SMILES and RXN from one builder · _v0.5.0 (services/chem/rxnio.py)

`build(doc, step)` turns a step into an RDKit ChemicalReaction (groups expand to their fragments, agents included), and `export_step` writes `smiles`, `rxn` (V2000) or `rxnv3000`. RXN line 2 is the reaction or drawing title and line 4 the conditions text, which the importer reads back, so a round trip keeps the conditions. RXN molecules are kekulised like single molfiles, because an aromatic ring came out as bond type 4, which V2000 reserves for queries; reaction SMILES stays aromatic lower case. V3000 writes the `reacting` marks as RXCTR (broken and formed 4, order changed 8, unchanged 2, centre and stereo 1); RDKit has no V2000 writer for them. Coefficients have no place in either format and are dropped with `coefficient_dropped`; text conditions in reaction SMILES are dropped with `conditions_dropped`.

## 67. Reaction files open as drawn schemes · _v0.5.0 (services/chem/scheme.py, services/importers.py)

Imported reactions (RXN, reaction SMILES, CML or CDXML with a reaction) are laid out on one centre line: 1 bond length between structures and plus signs, 0.5 between the arrow ends and the structures, agents above the arrow, the arrow at least 4 bond lengths and as wide as the agents or the conditions text plus 7.2 pt each side. Structures that take no role go one row below. The step is written with `explicit: true`, because the file declared the roles. `importers.import_file` uses `scheme.layout` for reaction files and falls back to rows if layout raises; molecules with no usable coordinates (hydrogen-only species give NaN from `convert.from_mol`) are drawn in a row with a `no_coordinates` warning, the root cause being in `convert._ensure_2d` or `layout.depict`. `POST /api/chem/reactions/import` answers objects with fresh ids not checked against any drawing; `POST /api/documents/{id}/reactions/import` checks them and places the scheme under the page's content (`free_origin`). Not fixed: a `.smi` file holding reaction SMILES does not open, because `io.EXTENSIONS` maps `.smi` to `smiles` and `read_file` never detects `rsmiles`; the fix belongs in chem/io.py (a `>` in the first token).

## 68. Mapping tries molecule orders and keeps the best score · _v0.5.0 (services/chem/mapping.py)

Indigo's automap answer depends on the molecule order, and for the esterification some orders left a whole fragment unmapped. Discard mode therefore tries up to 24 molecule orders within 6 s (aam-timeout 3 s each), scores each by unmapped atoms, then bond edits, then hydrogen moves, keeps the best, and then swaps same-element product atoms while the score drops (up to 80 product atoms, 6 rounds). Keep and alter run once in the drawn order with the drawn numbers loaded. Map numbers are renumbered 1 to n in reactant order. The `reacting` marks (broken, formed, order) are computed from the mapping, not taken from Indigo, and a bond with an unmapped end gets none. AC11.3 holds: the acid's carbonyl carbon maps to the ester carbonyl and one C-O bond is formed (which oxygen ends in water is a tie the score cannot break). Map numbers live on atoms, so a structure that is the product of one step and the reactant of the next carries one set, and mapping the second step overwrites the first. Agents are not mapped, and atoms inside abbreviations get no number (`abbreviations_unmapped`).

## 69. Balance solves exactly and suggests co-products · _v0.5.0 (services/chem/balance.py)

`check(doc, step)` counts reactants and products, not agents (as the clean-room spec does), with their coefficients, by element symbol (isotopes merged), with charge and average mass. `solve(left, right)` solves the element and charge conservation system exactly with fractions; a unique positive solution with every coefficient up to 50 becomes `suggestion.coefficients`, otherwise up to two common co-products (water, HCl, HBr, CO2, SO2, N2, H2, NaCl) are tried and ranked by coefficient sum. `coefficient_ops` writes coefficient 1 as absent. The resonance check (AC11.4) takes the nearest structure on each side of a resonance arrow: a different formula or charge is `resonance_formula`, a different heavy-atom skeleton (all bonds single, no charges, hydrogens or isotopes) `resonance_connectivity`. Known effect: a step whose atoms come from a reagent drawn above the arrow (SOCl2) reads as unbalanced with no suggestion.

## 70. Stoichiometry: typed amounts win, a typed scale wins over them · _v0.5.0 (services/chem/stoich.py)

A typed amount (a mass, a volume with density, or a volume with concentration) wins over typed equivalents, which then only warn (`equiv_mismatch`) when they disagree by more than 1 percent. The reference is `scale_mmol`, else the typed limiting reactant's amount divided by its equiv, else the first reactant or agent with an amount; the window's chem/stoich.ts follows the same order (frontend log 125) and FORMAT states it with the clearing rules that keep the readings equal. Limiting is the typed one when it is a reactant, else the reactant with the fewest mmol per coefficient. Theoretical yield is limiting mmol over its coefficient times the product coefficient; percent yield uses `isolated_mg` for `product` (default the first product) or a product row's own `mass_mg`. Molecular weight is the component's `mw`, else the derived `mw` summed over a group's fragments. The grid (`grid`, `table_ops`) has the columns Compound, Formula, Role, MW, Equiv, Amount, Mass, Volume, Isolated, Yield, three significant figures, mass and amount switching unit at 1 (mg, g, kg; µmol, mmol, mol), volume at 0.1 (0.713 mL), formulas as subscript runs, and column widths from the same 0.55 em estimate. The window draws a live grid of seven columns; FORMAT documents both and a later change should settle on one set. AC11.1 and AC11.2 were checked through the route.

## 71. The reactions router: one transaction per changing route · _v0.5.0 (routers/reactions.py)

Every changing route answers `{changed, tx, rev, ...}`. `tx` is the applied transaction, broadcast on the live socket like any other with the body's `client` echoed, so the window that asked recognises its own change; `tx` is null and `changed` false when nothing changed, so no empty undo step is recorded. `origin` is `user` by default or `system`. Errors: 404 for an unknown drawing, page, reaction or step; 422 for bad input; 409 `{detail: {message, errors}}` when the store refuses the transaction; 413 for text over 20 MB. Mutating routes use the same window-key guard as documents.py. The router copies the document under the session lock, computes on the copy (mapping and reaction import in a worker thread) and commits through `STORE.apply`, so a long mapping never holds the lock. The ops are built from that copy and applied to whatever the document is when they arrive; a route does not check that the revision is unchanged, which is a gap only when the person edits the same step during a mapping. `POST .../export {format, path}` writes the export to an absolute path for the desktop window, which has no file system plugin. The routes and shapes are in docs/REACTIONS.md.

## 72. Media bytes are held by the session, listed by the window's transaction · _v0.5.0 (routers/documents.py, services/store.py add_media, media_bytes, services/package.py sniff_image)

`POST /api/documents/{id}/media` (window key, multipart `file`, 50 MB) does not change document.json. `Store.add_media` keeps the bytes in `Session.media` under a fresh `m` id and answers `{id, media: {name, mime, bytes, w, h, sha256}}`; the window then commits one transaction that sets `media[id]` and adds the image object. Placing a picture is therefore one undo step, and an undo leaves bytes behind that the package writer drops, because it writes only ids listed in `doc.media`. `sniff_image` reads the mime type and pixel size from the bytes themselves (PNG, JPEG SOF, GIF, WebP VP8, VP8L and VP8X; SVG by its opening tag) and anything else is a 415, so the file name never decides the type. `GET /api/documents/{doc_id}/media/{media_id}` serves the bytes with the mime from `doc.media` (else sniffed), `cache-control: private, immutable`, `nosniff` and a `default-src 'none'` CSP, so an SVG opened directly in a tab runs nothing. It is a GET, so the renderer's image elements load it without the window key. Checked: an 80 by 40 PNG gave a media record with w 80, h 40 and sha256, and after save, close and reopen the record was identical and the GET answered 200.

## 73. The template library is data, built once and cached · _v0.5.0 (services/templates.py, routers/templates.py, data/templates)

Templates are JSON per category in the document fragment format, each with one source: `smiles` (laid out once by RDKit through `io.read_text`), `ring` (a generator for flat-bottom regular rings, the orientation of the ring tools) or `objects` (hand-placed objects for Haworth and Fischer projections, chairs, cubane and glassware). RDKit lays out fused, bridged and stereo structures well, but projections and clip art need their exact geometry. All 206 build in about 0.2 s on the first request and are cached until a file's modification time or size changes (`_stamp`); a file over 4 MB is skipped. `fragment(id, bond_length)` answers fresh ids on every call (atoms, bonds, objects, group children, row and lane ids), so the window commits the objects as they come, and scales fragment coordinates from 14.4 pt to the drawing's bond length while shapes and lines keep their size. User templates in `FORMCHEM_DATA_DIR/templates/*.json` merge in with ids prefixed `user-`. Amino acid and nucleoside SMILES were checked with RDKit CIP (L amino acids S, cysteine R; isoleucine 2S,3S; threonine 2S,3R; adenosine 1'R,2'R,3'S,4'R). Haworth and Fischer templates carry no wedges, so the engine sees them without stereo; the skeletal glucose and fructose templates carry it. Everything is original data; docs/TEMPLATES.md is the format.

## 74. The derived cache carries each step's balance check · _v0.5.0 (services/chem/derive.py reaction_checks)

The balance check costs about a millisecond for a two plus two step, so `derive_document` adds a top-level `reactions` slot beside `fragments`: step id to `{balanced, elements, charge, mass, warnings}` (`CHECK_FIELDS`), at most 64 steps (`REACTION_CHECKS`), and a step whose check raises is skipped rather than failing the whole derive. `store._shape_derived` passes extra top-level keys through, so the store needed no change; FORMAT's derived table and `Derived.reactions` in model.ts describe the slot. The suggestion is not in the cache: it is only worth computing when someone asks for it.

## 75. Four reaction tools on the MCP server · _v0.5.0 (routers/mcp.py)

`perceive_reactions` and `map_reaction` change the drawing and are in `MUTATING`, so they go through the approval gate; `export_reaction` and `reaction_stoichiometry` are read-only. They call the same services as the routes and commit through `STORE.apply` with origin `agent` (`_apply`), so an agent's perception or mapping is one undo step the person sees. A tool that cannot find the step names `perceive_reactions` as the next step. `get_context` and the guide's opening still say that dedicated drawing tools arrive in 0.8.0; a sentence there naming the four reaction tools is still to add. `./formchem agents sync` regenerated the tools reference and the manifest with ten tools.

## 76. Wiring the phase 5 routers and the frozen engine · _v0.5.0 (app/main.py, setup/freeze_backend, setup/freeze_backend.bat)

The reactions and templates routers were written on their own branches and never included, so the window got 404 for every reaction and template route until main.py included both after `chem`, before the static mount at `/` (the routers carry full paths, so no prefix). `templates.builtin_dir()` reads `config.resource_dir() / "templates"` when frozen, so both freeze scripts add `backend/app/data/templates` as `templates` data; without it the desktop library would be empty. Not run: pyinstaller, so the frozen sidecar with the template data is unchecked.

## 77. The generated tools reference carries a contents list · _v0.5.0 (setup/agents.py tools_text)

With ten tools, `.claude/skills/formchem-harness/references/tools.md` grew past 100 lines and the god-tier-skill-creator validator warned D4 (a reference file of 100 lines or more needs a `## Contents` section). The file is generated, so a hand edit would be undone by the next sync and fail `sync --check`; `tools_text` now writes `## Contents` after the opening paragraphs, listing the kinds table, every tool section from the TOOLS list and the resource, so the list follows the server as tools are added. Both packs validate with zero FAIL and zero WARN afterwards.

## 78. Stereo groups and the chiral flag go into RDKit with the molecule · _v0.6.0 (services/chem/convert.py _read_groups, apply_groups, groups_from_mol; services/chem/derive.py content_key)

`to_mol` reads `stereo_groups` and `chiral` while it builds the molecule (`_read_groups`), and `apply_groups` turns them into RDKit StereoGroups only after stereo perception, so only real centres are grouped; an atom that is not a centre is dropped from its group and reported as `stereo_group_not_centre`, an atom in two groups as `stereo_group_overlap`. An `and` or `or` group without `n` takes the next free number. `chiral` follows FORMAT: `relative` puts the ungrouped centres into one OR group, `racemic` into one AND group, `absolute` (or absent) leaves them absolute. `from_mol` reads groups back from CXSMILES and V3000 collections (`groups_from_mol`). Because the groups now change CXSMILES, `derive.content_key` includes `FRAGMENT_FIELDS` (`chiral`, `stereo_groups`); without it a regroup kept the cached CXSMILES of the old grouping. RDKit canonicalises enhanced stereo: an OR (or AND) group of one centre writes the same CXSMILES for R and S (`C[C@H](N)C(=O)O |o1:1|` both ways), which is right, since or1 means either enantiomer.

## 79. A molfile chiral flag of 0 reads as absolute · _v0.6.0 (services/chem/convert.py from_mol)

The clean-room spec says a molfile with the chiral flag at 0 holds one AND group (a racemate). PubChem and most drawing programs write 0 for single enantiomers, so following the spec would turn nearly every imported enantiomer racemic. FormChem reads flag 0 as RDKit does: absolute, no groups and no `chiral` field. Flag 1 sets `chiral: "absolute"`. This is a deliberate deviation from the spec. No import warning says so, because the import warnings belong to `io.py`, which this phase did not change.

## 80. The stereo report, and the stereo the engine does not perceive · _v0.6.0 (services/chem/stereo.py report, group_labels; services/chem/perceive.py _cip, not_ez_bonds)

`stereo.report` returns centres, double bonds and axes with their CIP labels from the new labeller (`CIPLabeler`, the same as derived `cip`), a `state` from `FindPotentialStereo` (`defined`, `undefined`, or `unknown` for a wavy or crossed mark), and the group label per defined centre (`abs`, `and<n>`, `or<n>`; ungrouped centres are `abs`). Perception adds two warnings: `stereo_unknown` (a centre on a wavy bond) and `undefined_double_bond` (a stereogenic double bond that is neither specified nor marked crossed or wavy, usually a substituent drawn on the bond's line). `not_ez_bonds` walks cumulated double bonds and keeps only the middle bond of an odd chain, because an allene's two bonds were reported as undefined E/Z double bonds. Not perceived: allene axial chirality (RDKit's SMILES reader drops the extended tetrahedral mark, and 2025.09 has no allene CIP) and atropisomers from a drawing (RDKit perceives them only with the non-legacy stereo perception from molblocks; the engine runs legacy perception, and a wedge at a biaryl axis gives only `misplaced_wedge`). The 14 supported cases of the AC5.3 table (alanine, glyceraldehyde, carvone, ibuprofen, threonine, tartaric acids, 2-butenes, both pentane-2,3,4-triols with r and s, a CHD centre, CHFClBr) were all right through the route and the window.

## 81. Wedges are placed by RDKit for the configuration wanted · _v0.6.0 (services/chem/stereo.py rewedge, _from_3d, _aim)

The parity comes from the drawing, from 3D coordinates (`AssignStereochemistryFrom3D` on an added conformer; abbreviations must be expanded first), or from wanted R or S labels (`_aim` flips the chiral tag and relabels with the new CIP labeller, up to four rounds, because labels can depend on each other). The wedge and hash marks on the chosen centres are cleared and RDKit's `WedgeMolBonds` picks bonds on the 2D conformer: it prefers bonds outside rings, bonds to H and to terminal atoms, one wedge per centre. A wedge whose narrow end must move swaps `a` and `b` in the same transaction. Hollow wedges stay hollow, and wavy and crossed bonds are never touched. The result is perceived again; a centre that still disagrees gives `wedge_mismatch`, a label no flip reaches gives `cip_unreachable`.

## 82. The abbreviation library is data, with the person's file on top · _v0.6.0 (services/chem/abbrev.py library, user_entries, match, PREFERRED)

The built-in table grew from 75 to 106 entries in six categories (alkyl, aryl, protecting group, silyl, sulfonyl, functional), each an attachment SMILES with one `*`. `abbreviations.json` in the data folder adds the person's own, as a list of `{label, smiles, reversed?, category?, prefer?}` or a map of label to the same or to a SMILES string; the SMILES needs exactly one `*` with one bond. User entries win over built-ins, and `"prefer": "abbreviation"` makes a label that is an element symbol read as the abbreviation. The file is re-read when its mtime changes (one stat per lookup), and bad entries are listed in `user_errors` rather than failing the library. A substituent is matched by canonical SMILES with `*` at the attachment and stereo removed; when several labels match, `PREFERRED` picks Pr over nPr, Bu over nBu, Ac over COMe, TBS over TBDMS, CO2H over COOH and Ms over SO2Me. Ac, Pr and Np collide with element symbols (`ELEMENT_COLLISIONS`), so the check reports `label_collides` for them.

## 83. Contract and expand keep atom ids · _v0.6.0 (services/chem/superatom.py contract, expand; routers/analysis.py _ids_of)

Contract keeps the selected atoms with their ids inside the expansion (coordinates relative to the first attachment atom, the outgoing bond along +x, as FORMAT says), deletes them from the fragment, adds one `*` atom with `label` and `expansion` at the first attachment atom's position and re-points the crossing bonds to it, keeping the bond ids. A wedge that started inside is dropped (`stereo_dropped`), and stereo group entries for removed atoms go too. More than one attachment bond needs a typed label. Expand rotates the stored atoms so +x points from the abbreviation atom to its first neighbour, tries both mirror images and keeps the one with fewer clashes (0.6 bond lengths) against the other atoms; a library label with no expansion record is expanded from the template laid out by `convert.from_mol` at the fragment's median bond length. The abbreviation atom's bonds attach to `attach` in order of its bonds by z then id; extra bonds join the last attachment point with `abbreviation_bonds`. `_ids_of` first counted the ids stored inside expansions as taken, so expand renamed every restored atom; expansion-internal ids are not live document ids, so only expansion keys count now and `superatom.expand` still renames on a real clash. Contract then expand of ibuprofen's CO2H gives back the same three ids at the same coordinates (0.000 pt), and in document mode the expansion record is deleted when no other atom uses it.

## 84. Explicit hydrogens go into the widest gaps and keep the configuration · _v0.6.0 (services/chem/hydrogens.py add_hydrogens, remove_hydrogens, directions)

Hydrogens are placed at 0.8 bond lengths (`H_LENGTH`), each new one into the gap with the largest share left (`directions`), so a terminal CH3 fans out at 90 degree steps and a CH2 in a chain gets its two H on the open side. Atoms whose label is element-like (OH, NH2) lose the label and the pinned `hydrogens`. If a centre's CIP label would change, its new H bond becomes a hash (or wedge) with the narrow end on the centre; when that cannot hold it, the reply warns `stereo_changed`. Removal keeps an H with an isotope, charge, map number, query, label, radical, any stereo mark or a bond order other than 1, and one that holds a centre's configuration, found by comparing CIP labels before and after, up to three rounds (`hydrogens_kept`). Adding and removing are each one transaction across every fragment asked for.

## 85. A query is one RDKit query molecule built from SMARTS primitives · _v0.6.0 (services/chem/query.py query_mol, atom_smarts, bond_smarts)

Every atom and bond becomes a SMARTS primitive and the molecule is built from them atom by atom, so search, SMARTS export and the check read one representation. Plain atoms match by element only (no charge, H count or aromaticity constraint unless the atom asks), bonds by drawn order, aromatic bonds as `:`. A list is `[#6,#7]`, a not-list `[!#6&!#7]`, A `!#1`, AH `*`, Q `!#6&!#1`, QH `!#6`, X the halogens, M every element outside a fixed non-metal set (the metalloids B, Si, Ge, As, Sb and Te count as non-metals); `ring_bonds` is `x<n>` (4 means 4 or more), `subst` is `D<n>` (6 or more), "as drawn" (-2) uses the drawing's own count, `unsat` is `$(*=,#,:*)`, `h_min` n is `!H0` to `!H(n-1)`, topology is `@` or `!@`, and the bond queries map through `BOND_QUERY_SMARTS`. Explicit H atoms in a query fold into H counts (`MergeQueryHs`). Chiral tags are copied, so `chirality: true` tells L- from D-alanine.

## 86. SMARTS in and out · _v0.6.0 (services/chem/query.py to_smarts, from_smarts, parse_atom_smarts)

Export writes the query molecule's SMARTS for a fragment or a subset of its atoms; R-group atoms become `*` (`smarts_rgroups`), stereo groups are not expressed (`smarts_stereo_groups`), abbreviations are expanded first, and "as drawn" counts become the drawn number. Import parses each atom's own SMARTS into the query fields where a primitive maps (element, aromatic, list and not-list, the generic classes, `D`, `x`, `!H`, the unsaturation recursion) and keeps anything else (other recursive SMARTS, `R`, exact `H<n>`, valence and so on) whole in `query.smarts`, with `element` from the SMARTS where it names one (`smarts_opaque`). That field is why FORMAT gained `AtomQuery.smarts`: without it an imported pattern lost meaning on the way in. An implicit SMARTS bond becomes order 1 with `single_or_aromatic` (its SMARTS meaning), so an aromatic ring from SMARTS draws as single bonds although it matches aromatic rings; setting order 1.5 when both ends are aromatic would fix the drawing. Layout is `from_mol` on the parsed molecule at the drawing's bond length.

## 87. Substructure hits come back as ids · _v0.6.0 (services/chem/search.py query_from, substructure)

The pattern is SMARTS or a drawn query fragment (`query_mol`); targets are a document's fragments (minus the query fragment) or fragments sent with the call. Matches use RDKit's substructure search with `useChirality` from the `chirality` flag, and each hit is reported as the target's atom and bond ids plus a map from query atom id (or SMARTS atom index as a string) to target atom id, so the window selects hits without any index bookkeeping. `max_hits` defaults to 1000 (`MAX_HITS`) and is capped at 100000; `truncated` says when the list stopped.

## 88. FormChem writes V3000 query molfiles and reads R-group blocks itself · _v0.6.0 (services/chem/v3000.py write, read, _decorate, _read_ctab)

RDKit writes the CTAB and the stereo collections; FormChem then rewrites the atom type (`[C,N]`, `NOT[C,N]`, `A`, `AH`, `Q`, `QH`, `X`, `XH`, `M`, `MH`), appends RBCNT, SUBST, UNSAT, HCOUNT (h_min n as HCOUNT=n, as RDKit reads it), bond types 5 to 8 and TOPO, and inserts RGROUP blocks (RLOGIC with if-then, rest H and occurrence; one CTAB per member with ATTCHPT=1) before M END. `NOT[...]` without a space is the form both RDKit and Indigo read: the spaced form breaks Indigo's reader and a bare spaced form breaks RDKit's. RDKit's molblock reader cannot read RGROUP blocks at all, so `read` splits the blocks itself, gives each CTAB to RDKit with the query types replaced by placeholders, and puts the query fields back by atom and bond order; members come back as their own fragments laid out in rows under the scaffold, with `data.attach` on their attachment atoms. Indigo was used by hand to cross-check the output, not in code. One `v3000_query_lossy` warning names every atom a field could not carry.

## 89. Markush enumeration and the attachment fallback order · _v0.6.0 (services/chem/markush.py describe, member_attachments, _stub_link, enumerate_structures)

`member_attachments(member, declared)` finds where a member attaches, in FORMAT's order: the definition's `attach` entry for that member, then atoms whose `data.attach` is 1 or 2 (what V3000 import writes), then attachment stubs (a `"*"` atom with no label, no `generic` and exactly one bond, in id order), then the member's first atom. A stub stands for the R-group atom, so `_stub_link` resolves it to its neighbour, which bonds to the scaffold, and the stub is left out of the structure; a declared stub resolves the same way. Occurrence accepts `1`, `1-3`, `>0`, `<3` and comma lists; with `rest_h` false only "every site substituted" is enumerated; `if_then` n requires group n filled whenever this one is. Structures are joined with RDKit `molzip` on atom map numbers and deduplicated by canonical SMILES. `count` is the combinatorial total before if-then filtering and deduplication, so it can exceed the listed structures with `truncated` false. Over 100000 (`HARD_LIMIT`) refuses without `force`, and listing stops at `limit` (default 1000) with `enumeration_truncated`.

## 90. Every property names its method · _v0.6.0 (services/chem/props.py compute, ROWS, LIPINSKI, VEBER)

Each row carries `method` (the RDKit call, such as `Crippen.MolLogP`, `rdMolDescriptors.CalcTPSA`, `rdMolDescriptors.CalcNumLipinskiHBD`) and `note` (the method in words, such as "Wildman and Crippen 1999 atom contributions; typical error 0.5 to 0.7 log units"), because a number without its method is not citable. Properties are computed on the identifier molecule (abbreviations expanded, private props and explicit H removed, re-sanitised for ring info); labels and R-groups become dummy atoms and are named in an `incomplete` warning. TPSA counts N and O only (`tpsa`, Ertl's default), with S and P in `tpsa_sp`; both the Lipinski counts and RDKit's refined donor and acceptor counts are given. Lipinski passes with at most one violation, as the rule of five is usually applied; Veber is rotatable bonds at most 10 and TPSA at most 140. Rounding: mw 2, exact mass 4, cLogP, MR and TPSA 2, fraction Csp3 3 decimals. A value RDKit could not compute is null with `property_failed`. Acceptance values: ibuprofen cLogP 3.07, TPSA 37.3, MW 206.28; aspirin TPSA 63.6, HBD 1, HBA 4.

## 91. The structure check has codes, severities and named fixes · _v0.6.0 (services/chem/check.py check, SEVERITY, FIX, SKIP)

The check starts from the derived warnings and valence errors and adds `unusual_charge` (|charge| of 3 or more on a non-metal, carbon at 2 or more, a charged noble gas, F+, an anionic group 1 or 2 metal), `wedge_between_centres`, `ring_double_bond_stereo` (a crossed double bond in a ring under 8), `uncommon_isotope` (a known nuclide with no natural abundance, except the common labels in `COMMON_LABELS`), `crossing_bonds` (skipped over 1500 bonds), `query_feature` (unless the call says the drawing is a query), `label_collides`, and the R-group gaps (`rgroup_undefined`, `rgroup_member_missing`, `rgroup_bonds`, `rgroup_unused`, `rgroup_attachment_guessed`). Each code has one severity (`SEVERITY`: error, warning or info) and issues are sorted errors first. A fixable issue names the analysis command that repairs it in `fix` (`wedges` for the wedge codes, `expand` for abbreviation codes) instead of carrying a transaction, so the fix is computed against the drawing as it is when the person clicks. Derived-only noise (`query_ignored`, the InChI remarks) is left out (`SKIP`), and atoms with `ignore_warnings` drop the issues that name only them.

## 92. Metal cations are not valence errors · _v0.6.0 (services/chem/perceive.py _valence)

RDKit 2025.09 reports `HasValenceViolation` for a bare Na+, so every salt drawn as Na+ and an anion showed a valence error (it predates this phase). For a charged atom the isoelectronic allowed list alone now decides; RDKit's flag still counts for neutral atoms.

## 93. Query atoms and bare stars are generics, not unknown labels · _v0.6.0 (services/chem/convert.py _query_label, _new_atom; services/chem/v3000.py)

An any-atom carrying an atom list or a generic query class was reported as `unknown_label`, and so was a bare `*`, which FORMAT defines as any atom or an attachment point (every R-group member drawn with a stub showed it). Both now count as generics like R or Hal, shown literally in the formula as `[N,O]` or Q. The V3000 writer had listed one lossy warning per aromatic atom and an unknown-label warning per list atom; it now names all lossy atoms in one warning and stays quiet about atoms that are queries by design.

## 94. The isotope pattern is a convolution merged at 0.01 Da · _v0.6.0 (services/chem/isotopes.py from_counts, pattern, parse_formula; routers/analysis.py isotope routes)

Per element, the isotope masses and abundances come from RDKit's periodic table (through `mass.isotopes`), raised to the element count by repeated squaring (`_power`) and convolved element by element (`_convolve`). During convolution peaks within 0.001 Da (`FINE`) are merged and those under 1e-7 of the top (`KEEP`) are pruned, which keeps a 5.7 kDa peptide formula to 7 ms. The result is merged within 0.01 Da (`MERGE`, unit resolution with fine structure folded) and cut under 0.1 percent of the base peak (`THRESHOLD`, adjustable 0 to 100 on the route). Atoms with an isotope set count as one fixed mass. A charge removes the electron mass and divides m/z by |z|. Adducts for a neutral species are [M+H]+ (proton 1.007276), [M+Na]+ (Na minus an electron) and [M-H]-; an ion gets only [M]z with its sign. The formula route reads D and T and a charge suffix such as `+` or `2-`, and limits a pattern to 20000 atoms. Checked: CH2Cl2 M+2 63.92 percent, C6H5Br M+2 97.45, C60 M+1 64.9, ibuprofen 206.1307 (100), 207.1341 (14.34), 208.1367 (1.36). The older `mass.isotope_pattern` (entry 50) is unchanged and still feeds `/api/chem/properties`; the Analysis panel's plot reads the new routes.

## 95. The analysis router: a fragment or a document in, one transaction out · _v0.6.0 (routers/analysis.py source, finish, run; app/main.py)

Every POST takes its structure either stateless (`fragment`, optional `expansions` and `members`) or from an open document (`doc` with `object` or `objects`), in which case expansions and R-group members come from the document and new ids are checked against every id in it. Commands that change the drawing return `tx: {label, ops}` with paths from the document root, for the window to commit as one undo step after checking the fragments did not change while it waited; with `doc` and `apply: true` the engine applies it itself (origin `user`) and adds `applied: {tx, rev}`, and `apply` without `doc` is a 422. Errors match the chem router because the validators are reused (`chem._fragment`, `_expansions`, `_bond_length`, `_num`, `MAX_TEXT`): 422 with a sentence for the person, 404 for an unknown doc or object, 409 when the document refuses, 413 over 20 MB; in a per-fragment read a failing fragment gives `{error}` in its slot instead of failing the call. Routes are async and run chemistry in a worker thread (`asyncio.to_thread`) so `apply` can await the store. The router carries full `/api/analysis/...` paths, so main.py includes it after `reactions` with no prefix.

## 96. Four analysis tools on the MCP server · _v0.6.0 (routers/mcp.py t_properties, t_check_structure, t_stereo, t_substructure, _analysis_source)

`properties`, `check_structure`, `stereo` and `substructure` are read-only and outside `MUTATING`, so they never ask the person; `doc` may be left out when exactly one drawing is open. They reuse the analysis router's source rules through `_analysis_source`, which imports the router lazily so mcp.py does not load RDKit at import. Each answers text lines for the agent plus `structuredContent` with the same JSON as the route. `substructure` without a pattern is an `isError` that names `smarts` or `query_object`. `INSTRUCTIONS`, `WORKFLOW`, `GUIDE` and the `get_context` description now name the reaction and analysis tools and the chemistry commands, which closes the gap noted in entry 75; only the atom and bond tools remain for `DRAWING_FROM` (0.8.0). The server has fourteen tools; `./formchem agents sync` regenerated the tools reference and the manifest.

## 97. build_app names package.json when the Tauri CLI is missing · _v0.6.0 (build_app)

`frontend/package.json` never listed `@tauri-apps/cli` (frontend log 1 recorded that the build scripts would call the CLI themselves), so on a fresh checkout `npm ci` installed no `tauri` binary and `./build_app` stopped on the owner's Mac with "the Tauri CLI did not install; run ./build_app --reinstall", which a reinstall could never fix. The CLI is now a pinned dev dependency (frontend log 133), and the message says the CLI is not in `frontend/node_modules` and to check that package.json lists `@tauri-apps/cli` in devDependencies before `--reinstall`. The check after it is unchanged: the CLI's major.minor must equal the `tauri` crate's in `src-tauri/Cargo.lock` (2.12.6 against 2.12.7 passes), and each `@tauri-apps/plugin-*` package must share major.minor with its `tauri-plugin-*` crate. `setup/install_desktop` and `desktop_check` needed no change; they already ran `npm install` and compared versions.

## 98. build_app bundles the template library when it freezes the engine · _v0.6.0 (build_app freeze)

Entry 76 added `backend/app/data/templates` as `templates` data to `setup/freeze_backend` and its `.bat` twin, but `build_app` runs PyInstaller itself and missed it, so a desktop app built with `./build_app` had an empty template library (`templates.builtin_dir()` reads `config.resource_dir() / "templates"` when frozen). It now passes the same `--add-data`. `build_app.bat` goes through `setup/desktop_build.bat` and `freeze_backend.bat`, so Windows already had it. Not run here (no pyinstaller or Tauri on this machine). The owner ran `./build_app` on macOS arm64 (Python 3.14.6, Node 24.16, Rust 1.97.1) after the CLI pin, and the desktop app built; the frozen engine at runtime (the template library in particular) and the native macOS menu were not reported on.
