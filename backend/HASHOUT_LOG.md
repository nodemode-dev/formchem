# backend HASHOUT_LOG

Living log for the FormChem engine and its setup scripts, _v0.1.0. It follows the family template (formdeck's engine), so many reasons here are about what was kept, what was dropped, and why. The code carries almost no comments; the reasons live here, anchored by file and symbol. Read the map and the TOC first.

## Org navi map

```
backend/formchem_engine.py   frozen and dev entry: ports, selfcheck, window key line, uvicorn
backend/app/main.py          app, middleware order, discovery file (engine.json), routers, static dist
backend/app/core/            config.py (ports, data dirs, settings store), local_guard.py, window_key.py, seal.py,
                             startup.py, runtime.py, ids.py
backend/app/routers/         system (health, version, capabilities, settings, window key and ticket), live (WebSocket)
backend/app/services/        hub.py (client and agent table), bridge.py (window tools over the live channel)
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
