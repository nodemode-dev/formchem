---
name: desktop
description: "FormChem's Tauri 2 desktop shell: tauri.conf.json and tauri.macos.conf.json, the Rust entry point and its modules (engine start from the macOS engine folder or the sidecar, packaged.rs, splash-to-window reveal, macOS traffic lights, the Windows job object, clipboard access), the frozen engine formchem-engine built with PyInstaller (a flattened one-folder on macOS, one file elsewhere), the Tauri CLI pin, the updater and the desktop scripts. Use when the desktop app is slow to open or will not start, the engine fails or keeps running, a frozen build misses a module or data folder, the title bar or traffic lights are wrong, the splash hangs, or a desktop build or updater setting changes."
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
| `src-tauri/Cargo.toml`, `Cargo.lock`, `capabilities/`, `Info.plist`, `entitlements.plist`, `flatpak/` | Crate, permissions, macOS plist and entitlements, Flatpak manifest and AppStream metainfo |
| `backend/formchem_engine.py` | Frozen engine entry; `--selfcheck`; `MODULES` (fastapi, uvicorn, keyring, rdkit, indigo) |
| `setup/freeze_backend`, `setup/install_desktop`, `setup/desktop_dev`, `setup/desktop_build`, `setup/desktop_check`, `build_app` (each with a `.bat` twin) | Freeze, toolchain, dev run, build, checks |
| `setup/lib.sh` | `fc_engine_folder` (copy to `src-tauri/engine`, flatten, sign, `--selfcheck`), `fc_flatten_engine`, `fc_sign_engine`; shared by `freeze_backend` and `build_app` |

## Rules

- The window is the same `frontend/dist`; desktop-only behaviour is detected (`inTauri()`), never forked into a second UI.
- macOS: overlay title bar with a hidden title; the pre-paint boot sets `has-overlay-titlebar` so the row never jumps from 44 to 38 px. Native menus unless Menus in Window is on.
- The engine is `formchem-engine` everywhere: the sidecar (plus the target triple in `src-tauri/binaries/`) on Linux and Windows, the program inside `src-tauri/engine` on macOS. RDKit and Indigo are collected whole and fontTools' submodules collected when freezing.
- A frozen module or data folder must be added to `setup/freeze_backend`, its `.bat` twin and `build_app`'s own PyInstaller call, which runs separately: entries 98 and 117 of the backend log record two misses of this kind.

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

`build_app` checks in order: the system (Xcode Command Line Tools, or WebKitGTK 4.1 on Linux), Python 3.12 or newer, Node 20.19 or newer, one Rust install matching the machine, `THIRD-PARTY-NOTICES.txt`, the engine and window packages (reinstalled when their lock or the toolchain changes), the Tauri CLI binary and the version rule above, then builds the window, freezes the engine with the window, the notices and `backend/app/data/templates` (`--add-data`, the same as `setup/freeze_backend`), runs the frozen engine's `--selfcheck` (on macOS through `fc_engine_folder` in a subshell that sources `setup/lib.sh`), and bundles. A data folder the engine reads when frozen must be added to both `build_app` and `setup/freeze_backend` (and its `.bat`), or the desktop app ships without it.

## Gate

- [ ] `./formchem desktop check` passes (rustc and cargo agree, Tauri CLI readable, CLI and crate share major.minor).
- [ ] The desktop dev run opens the window without a white flash and the engine answers `/api/health` on its port.
- [ ] Quitting the app ends the engine process on every platform touched.
- [ ] On macOS: `src-tauri/engine` has the program, no symbolic link and no `.framework`, and `otool -L` finds nothing linking `Python.framework`.
