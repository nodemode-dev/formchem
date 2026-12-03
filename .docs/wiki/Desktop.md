# Desktop

The desktop app is a thin Tauri 2 shell around the same window, with the engine frozen by PyInstaller into a sidecar named `formchem-engine`. The shell shows a splash, starts the engine with `FORMCHEM_PORT=0` and `FORMCHEM_PORT_PREFER=8221`, reads the real port from the engine, reveals the window when the page is ready, and stops the engine on exit.

| Source path | What lives there |
| --- | --- |
| `src-tauri/src/main.rs` | Sidecar start, splash and reveal, single instance, the Windows job object that ends the engine with the app, the macOS overlay title bar with the traffic lights inset |
| `src-tauri/tauri.conf.json` | Identity `ai.nodemode.formchem`, windows, bundle targets, `externalBin`, the updater endpoint |
| `src-tauri/capabilities/` | Window permissions |
| `src-tauri/flatpak/` | The Flatpak manifest and `ai.nodemode.formchem.metainfo.xml` |
| `setup/freeze_backend` | PyInstaller build of `backend/formchem_engine.py`, named `formchem-engine-<target triple>` |
| `build_app`, `build_app.bat` | Freeze the engine and build the desktop bundle on this machine |

## Contract

- The sidecar name in `externalBin` and in `main.rs` stays `formchem-engine`.
- The title bar on macOS is the overlay style: the traffic lights sit over the window's own title bar, which carries `data-tauri-drag-region`.
- The updater reads `https://dl.formai.studio/formchem/updates/latest.json`; the public key in the repository stays empty, because formcompiler holds the key pair.
- Nothing GPL goes into the frozen engine.
- Signing identities are held by formcompiler; local builds are unsigned.

Run it from source with `./formchem desktop dev`; `./formchem desktop build` makes a local bundle. Released builds come only from formcompiler (see [Releasing](Releasing)).

## Building on this machine

`./build_app` (or `build_app.bat` on Windows) builds the desktop app from a fresh checkout in one step and writes everything it does to `build_app.log`. In order it checks and prepares:

| Step | What it checks or does |
| --- | --- |
| System | macOS: the Xcode Command Line Tools; Linux: WebKitGTK 4.1 and the build packages |
| Python | 3.12 or newer (it tries `python3.14`, `python3.13`, `python3.12`, then `python3`); an older venv is recreated |
| Node.js | 20.19 or newer |
| Rust | rustc and cargo from the same install (rustup expected), building for this machine's architecture |
| Notices | `THIRD-PARTY-NOTICES.txt` must exist (`python3 setup/notices.py` after `./formchem install`) |
| Engine packages | `backend/requirements*.txt` into `backend/venv`, reinstalled when the files or Python change |
| Window packages | `npm ci` in `frontend/`, rerun when `package-lock.json` or Node change |
| Tauri CLI | `frontend/node_modules/.bin/tauri` must exist, and its major.minor must equal the `tauri` crate's in `src-tauri/Cargo.lock`; each `@tauri-apps/plugin-*` package must share major.minor with its `tauri-plugin-*` crate |
| Build | the window (`npm run build`), the engine frozen by PyInstaller with the window, the notices and the template library, a `--selfcheck` of the frozen engine, then the Tauri bundle (`.app` and `.dmg` on macOS, `.deb`, `.rpm` or AppImage on Linux) |

**The Tauri CLI pin.** `@tauri-apps/cli` is a dev dependency in `frontend/package.json`, pinned at 2.12.6 because the `tauri` crate in `Cargo.lock` is 2.12.7: the CLI's major.minor must always equal the crate's, so a crate update to 2.13 needs the CLI at 2.13 in the same change. Before 0.6.0 package.json did not list the CLI at all and the build stopped with "the Tauri CLI did not install"; the message now names package.json. With the pin, the owner's `./build_app` on macOS (Apple silicon, Python 3.14) built the app. `./formchem desktop check` runs the same version comparison without building.

`--reinstall` reinstalls both package sets, `--clean` removes earlier build output, `--bundles` picks the bundle kinds and `--config` merges an extra Tauri config (formcompiler's contract mode).
