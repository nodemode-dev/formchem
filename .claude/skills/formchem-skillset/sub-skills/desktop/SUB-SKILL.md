---
name: desktop
description: "FormChem's Tauri 2 desktop shell: tauri.conf.json and tauri.macos.conf.json, the Rust entry point and its modules (engine start from the macOS engine folder or the sidecar, packaged.rs, splash-to-window reveal, macOS traffic lights, the Windows job object, clipboard access), the frozen engine formchem-engine built with PyInstaller (a flattened one-folder on macOS, one file elsewhere), the Tauri CLI pin, the updater and the desktop scripts, the engine's bundled data folder (app/data), file associations and document icons, files the system hands the app (system-open.ts), and the demos (Home's demos under backend/app/data/demos, browser demos under demos/). Use when the desktop app is slow to open or will not start, the engine fails or keeps running, a frozen build misses a module or data file, a double-clicked file does not open, a file type or icon changes, a demo is added or rebuilt, the title bar or traffic lights are wrong, the splash hangs, or a desktop build or updater setting changes."
---

# Desktop

## Purpose

Wrap the same window and engine in a native app: a thin Rust shell that starts the frozen engine (a folder inside the app on macOS, a sidecar elsewhere), reveals the window without a flash, and stops the engine with the app.

## File map

| Path | Role |
| --- | --- |
| `src-tauri/tauri.conf.json` | productName FormChem, identifier `ai.nodemode.formchem`, `externalBin binaries/formchem-engine`, bundle resources (LICENSE, NOTICE.md, THIRD-PARTY-NOTICES.txt), updater endpoint `https://dl.formai.studio/formchem/updates/latest.json`; the version formcompiler reads |
| `src-tauri/tauri.macos.conf.json` | macOS only: `externalBin: []` and the resource `"engine": "engine"`, so `src-tauri/engine` lands in `Contents/Resources/engine` |
| `src-tauri/src/packaged.rs` | `engine_folder()`: `[exe dir]/../Resources/engine/formchem-engine` (the bundle) or `[exe dir]/engine/formchem-engine` (`tauri dev`), else None and the shell uses the sidecar |
| `src-tauri/src/main.rs` | App setup, windows, commands (`app_ready` among them); `.enable_clipboard_access()` in `chrome()`; starts the engine folder through `shell().command(program)` or the sidecar with `FORMCHEM_PORT=0`, `FORMCHEM_PORT_PREFER=8221` and `FORMCHEM_WINDOW_KEY_STDOUT=1`, reads `formchem-window-key: ` from its stdout and injects `__FORMCHEM_WINDOW_KEY` into the page |
| `src-tauri/src/engine_start.rs` | Start helpers: waits for the address and the key, `FORMCHEM_SHELL_PID`, the data folder and engine log path, the failure sentence shown to the person |
| `src-tauri/src/reveal.rs` | Splash to window: the page calls `app_ready` with its background colour once painted; the splash closes after `window.formchemSplashDone()` |
| `src-tauri/src/traffic_lights.rs` | macOS overlay title bar: traffic lights placed in the 38 px title row |
| `src-tauri/src/win_job.rs` | Windows job object so the engine dies with the app |
| `src-tauri/Cargo.toml`, `Cargo.lock`, `capabilities/`, `entitlements.plist`, `flatpak/` | Crate, permissions, macOS entitlements, Flatpak manifest (installs the MIME package and document icons from the deb) and AppStream metainfo (`provides/mediatype`, release lines) |
| `src-tauri/Info.plist` | Merged over Tauri's generated plist: `CFBundleDocumentTypes` with `CFBundleTypeIconFile`, `UTExportedTypeDeclarations` with `UTTypeIconFile` (0.13.0) |
| `src-tauri/linux/formchem.desktop`, `ai.nodemode.formchem.xml` | Desktop entry template (`Exec=... %U`) and the shared-mime-info package, both installed by the deb and rpm (0.13.0) |
| `src-tauri/windows/hooks.nsh`, `tauri.windows.conf.json` | NSIS post-install hook pointing FormChem Document and FormChem Database at their `.ico`; the Windows resources (0.13.0) |
| `src-tauri/icons/documents/`, `assets/icon_src/build.py` | `.fchem` and `.fcdb` document icons (PNG 16 to 512, `.ico`, `.icns`), written by `document_icon` from the owner's masters (0.13.0) |
| `src-tauri/src/close_guard.rs` | Holds the last window's close and macOS's own Quit item (`app-quit`) until the page answered through the `close_guard` command (`ready`, `heard`, `front`, `quit`); 8 seconds without `heard` lets the next one through (0.19.1) |
| `frontend/src/app/system-open.ts` | `registerSystemOpen(open, shown)`: reads `?open=` once, defines `window.__formchemOpen`, opens paths in order through `docs.openPath`; Tauri only (0.13.0) |
| `backend/app/services/demos.py`, `routers/demos.py`, `data/demos/` | Home's demos: the manifest, five drawings, previews drawn as SVG, `GET /api/demos`, `POST /api/demos/{id}/open` as a fresh unsaved copy (0.13.0) |
| `frontend/src/ui/home-demos.ts` | `mountHomeDemos` (reserved slots keyed by id), `openDemo`; Help > Demos calls `home.showDemos()` (0.13.0) |
| `demos/` (`shared/`, `drawing/`, `reactions/`, `3d/`) | Offline browser demos on the window's code, each with README, CREDITS and HASHOUT_LOG; `demos/tsconfig.json` type-checks them (0.13.0) |
| `backend/formchem_engine.py` | Frozen engine entry; `--selfcheck`; `MODULES` (fastapi, uvicorn, keyring, rdkit, indigo) |
| `setup/freeze_backend`, `setup/install_desktop`, `setup/desktop_dev`, `setup/desktop_build`, `setup/desktop_check`, `build_app` (each with a `.bat` twin) | Freeze, toolchain, dev run, build, checks |
| `setup/lib.sh` | `fc_engine_folder` (copy to `src-tauri/engine`, flatten, sign, `--selfcheck`), `fc_flatten_engine`, `fc_sign_engine`; shared by `freeze_backend` and `build_app` |

## Rules

- The window is the same `frontend/dist`; desktop-only behaviour is detected (`inTauri()`), never forked into a second UI.
- macOS: overlay title bar with a hidden title; the pre-paint boot sets `has-overlay-titlebar` and `has-native-menus` so the row never jumps from 44 to 38 px and no menu bar is ever drawn in a window. Linux and Windows: no decorations, FormChem's own titlebar with the menus, caption buttons and resize edges (`ui/caption-buttons.ts`); Linux's Use the desktop's titlebar is read by `src-tauri/src/titlebar.rs` when each window is built (`has-desktop-titlebar`).
- The engine is `formchem-engine` everywhere: the sidecar (plus the target triple in `src-tauri/binaries/`) on Linux and Windows, the program inside `src-tauri/engine` on macOS. RDKit and Indigo are collected whole and fontTools' submodules collected when freezing.
- **Engine data lives under `backend/app/data/` and is read relative to the services folder** (`Path(__file__).resolve().parents[1] / "data"` from `services/`, `parents[2]` one level deeper). `build_app`, `setup/freeze_backend` and `freeze_backend.bat` bundle the whole folder at `app/data`, so a new data file ships with no setup change. Never read data from the working folder or the repository root (only `services/templates.py` keeps its older `templates` resource path): the 0.10.0 to 0.12.0 desktop apps carried only `data/templates`, so names knew no common names and every HELM call failed (backend entry 279).
- A frozen module or a folder outside `backend/app/data` must still be added to `setup/freeze_backend`, its `.bat` twin and `build_app`'s own PyInstaller call, which runs separately: entries 98 and 117 of the backend log record two misses of this kind.

## The one-folder engine on macOS

A PyInstaller one-file engine unpacks everything (several hundred MB, over 400 libraries) into a new temporary folder at every launch, and macOS scans each new library again: the owner's app took about 30 seconds to open. On macOS the engine is frozen `--onedir`, copied to `src-tauri/engine` and shipped as a resource, so it is unpacked once, at install (on Linux the frozen start went from 1.5 s to 0.55 s; not yet measured on a Mac). Rules:

- **Flatten before bundling.** A bundle resource may hold no symbolic links and no `.framework`: `fc_flatten_engine` replaces links with copies and `_internal/Python.framework` with a plain `_internal/Python`. `desktop_check` fails on a folder with either, or without the program.
- **Sign every Mach-O** when `APPLE_SIGNING_IDENTITY` is set (PyInstaller's `--codesign-identity` plus `fc_sign_engine` for what it left); releases are signed by formcompiler.
- **Pipes under pipefail** use `grep ... >/dev/null`, never `grep -q`, because an early exit turns a match into a failure.
- On macOS `cargo check`, `cargo build` and `tauri dev` need `src-tauri/engine`; `desktop_dev` freezes when it is missing. `clean` and `build_app --clean` remove it; `.gitignore` lists it.
- Linux and Windows stay one-file until a real bundle test: Linux packages put resources in `/usr/lib/FormChem/` away from the program, so `engine_folder` would need a third place.
- The splash floor `SPLASH_MIN` (2.6 s, `reveal.rs`) runs alongside the engine start; lower it only together with the bar animation in `public/splash.html`.
- Releases are built by formcompiler from `tauri.conf.json`; do not hand-build release artifacts.
- Do not run cargo build, tauri build or pyinstaller on a shared or small machine unless the task says so.

## The Tauri CLI pin

`@tauri-apps/cli` is a pinned dev dependency in `frontend/package.json` (2.12.6). The rule: its major.minor equals the `tauri` crate's in `src-tauri/Cargo.lock` (2.12.7), and each `@tauri-apps/plugin-*` package shares major.minor with its `tauri-plugin-*` crate; bump them together in one change, with `package-lock.json`. Tauri refuses to build across minor versions. Until 0.6.0 package.json did not list the CLI, so `npm ci` installed no `tauri` binary and `./build_app` stopped with "the Tauri CLI did not install"; with the pin, the owner's `./build_app` on macOS arm64 (Python 3.14) built the app.

`build_app` checks in order: the system (Xcode Command Line Tools, or WebKitGTK 4.1 on Linux), Python 3.12 or newer, Node 20.19 or newer, one Rust install matching the machine, `THIRD-PARTY-NOTICES.txt`, the engine and window packages (reinstalled when their lock or the toolchain changes), the Tauri CLI binary and the version rule above, then builds the window, freezes the engine with the window, the notices, `backend/app/data/templates` at `templates` and `backend/app/data` at `app/data` (`--add-data`, the same as `setup/freeze_backend`), runs the frozen engine's `--selfcheck` (on macOS through `fc_engine_folder` in a subshell that sources `setup/lib.sh`), and bundles. A data file under `backend/app/data` ships through `app/data`; anything else the frozen engine reads must be added to both `build_app` and `setup/freeze_backend` (and its `.bat`), or the desktop app ships without it.

## Files from the system and file associations

The shell turns launch arguments (Linux, Windows), `RunEvent::Opened` (macOS) and second launches (the single-instance plugin) into absolute paths with `system_paths` (relative paths join the working folder, `file://` becomes a path), keeps those whose extension is in `OPENABLE`, and passes them as `?open=` at launch or through `window.__formchemOpen` later. `registerSystemOpen` opens them one at a time through `docs.openPath`, the Open Recent path, so an `.fcdb` reaches the database workspace; `shown` (`dbws.hide`) runs after a drawing opens so it comes to the front. Before 0.13.0 no page code read either channel and nothing opened.

- A type lives in five places, kept in step by hand: `OPENABLE` (`main.rs`), `OPEN_EXTENSIONS` (`app/documents.ts`), and when associated `bundle.fileAssociations`, `Info.plist` and the MIME package.
- FormChem's own types (`.fchem`, `.fcdb`) are Editor with their own MIME type and exported UTI; every other type is Viewer, rank Alternate, so FormChem never takes it from its owner. Do not associate a type the engine cannot open (`.helm` is out); `.dx` and `.ent` open when handed over but are not associated.
- Document icons per platform: macOS through `Info.plist` and the `.icns` resources; deb and rpm through hicolor `mimetypes` icons named `ai.nodemode.formchem.document` and `.database` (the app-id prefix is what Flatpak exports); NSIS through `hooks.nsh`. The MSI has no hook (app icon), and an AppImage cannot register types or icons at all.
- The desktop entry keeps `%U`, not `%F`, so `formai://` links reach the deep link plugin.
- `./formchem desktop check` fails early when a document icon, the MIME package or the desktop entry is missing; add any new bundled file there too.

## Demos

Two kinds, both new in 0.13.0. **In the app:** `backend/app/data/demos/demos.json` lists id, file, title, description and kind; each drawing is plain FormChem JSON that `model.validate` accepts, and opening one makes a copy with a fresh id, no path and not dirty, so the shipped file is never written. To add one, bake the drawing with the engine (a scratch script, outside the repository), add its manifest row, and check `GET /api/demos` lists it with no error; Home picks it up with no window change. **In the browser:** `demos/[name]/` builds with `cd frontend && npx vite build --config ../demos/[name]/vite.config.ts` (under the heavy lock); `demos/shared/vite-base.ts` swaps `io/api.ts` for `offline-api.ts`, drops locales and `/fonts/`, stubs Tauri and 3Dmol, and emits one IIFE so the page runs from `file://`. Never edit `frontend/src` to suit a demo; check from `file://` with the network blocked and keep each built folder under 6 MB.

## Gate

- [ ] `./formchem desktop check` passes (rustc and cargo agree, Tauri CLI readable, CLI and crate share major.minor).
- [ ] The desktop dev run opens the window without a white flash and the engine answers `/api/health` on its port.
- [ ] Quitting the app ends the engine process on every platform touched.
- [ ] On macOS: `src-tauri/engine` has the program, no symbolic link and no `.framework`, and `otool -L` finds nothing linking `Python.framework`.
- [ ] A new data file is under `backend/app/data` and read relative to the services folder; in a built app Structure from Name draws caffeine, HELM draws `PEPTIDE1{G.G}$$$$` and Home shows the five demos.
- [ ] A changed file type is in all five places, and a file of that type opens at launch and when sent to the running app.
