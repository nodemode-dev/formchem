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
