---
name: desktop
description: "FormChem's Tauri 2 desktop shell: tauri.conf.json, the Rust entry point and its modules (engine start, splash-to-window reveal, macOS traffic lights in the overlay title bar, the Windows job object), the frozen engine sidecar formchem-engine built with PyInstaller, the updater, and the desktop scripts. Use when the desktop app will not start, the engine sidecar fails or keeps running, the title bar row or traffic lights are wrong, the splash hangs, or a desktop build or updater setting changes."
---

# Desktop

## Purpose

Wrap the same window and engine in a native app: a thin Rust shell that starts the frozen engine as a sidecar, reveals the window without a flash, and stops the engine with the app.

## File map

| Path | Role |
| --- | --- |
| `src-tauri/tauri.conf.json` | productName FormChem, identifier `ai.nodemode.formchem`, `externalBin binaries/formchem-engine`, bundle resources (LICENSE, NOTICE.md, THIRD-PARTY-NOTICES.txt), updater endpoint `https://dl.formai.studio/formchem/updates/latest.json`; the version formcompiler reads |
| `src-tauri/src/main.rs` | App setup, windows, commands (`app_ready` among them); starts the sidecar with `FORMCHEM_PORT=0`, `FORMCHEM_PORT_PREFER=8221` and `FORMCHEM_WINDOW_KEY_STDOUT=1`, reads `formchem-window-key: ` from its stdout and injects `__FORMCHEM_WINDOW_KEY` into the page |
| `src-tauri/src/engine_start.rs` | Start helpers: waits for the address and the key, `FORMCHEM_SHELL_PID`, the data folder and engine log path, the failure sentence shown to the person |
| `src-tauri/src/reveal.rs` | Splash to window: the page calls `app_ready` with its background colour once painted; the splash closes after `window.formchemSplashDone()` |
| `src-tauri/src/traffic_lights.rs` | macOS overlay title bar: traffic lights placed in the 38 px title row |
| `src-tauri/src/win_job.rs` | Windows job object so the engine dies with the app |
| `src-tauri/Cargo.toml`, `Cargo.lock`, `capabilities/`, `Info.plist`, `entitlements.plist`, `flatpak/` | Crate, permissions, macOS plist and entitlements, Flatpak manifest and AppStream metainfo |
| `backend/formchem_engine.py` | Frozen engine entry; `--selfcheck`; `MODULES` (fastapi, uvicorn, keyring, rdkit, indigo) |
| `setup/freeze_backend`, `setup/install_desktop`, `setup/desktop_dev`, `setup/desktop_build`, `setup/desktop_check`, `build_app` (each with a `.bat` twin) | Freeze, toolchain, dev run, build, checks |

## Rules

- The window is the same `frontend/dist`; desktop-only behaviour is detected (`inTauri()`), never forked into a second UI.
- macOS: overlay title bar with a hidden title; the pre-paint boot sets `has-overlay-titlebar` so the row never jumps from 44 to 38 px. Native menus unless Menus in Window is on.
- The sidecar binary name is `formchem-engine` (plus the target triple in `src-tauri/binaries/`); RDKit and Indigo are collected whole when freezing.
- Releases are built by formcompiler from `tauri.conf.json`; do not hand-build release artifacts.
- Do not run cargo build, tauri build or pyinstaller on a shared or small machine unless the task says so.

## Gate

- [ ] `./formchem desktop check` passes (rustc and cargo agree, Tauri CLI readable).
- [ ] The desktop dev run opens the window without a white flash and the engine answers `/api/health` on its port.
- [ ] Quitting the app ends the engine process on every platform touched.
