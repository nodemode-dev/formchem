# Getting Started

This page is for running FormChem from its source folder, and for getting the desktop app and the Android APK. The person's side of installing is in the [User Manual](User-Manual); how the desktop shell is put together is on [Desktop](Desktop), and the Android app on [Android](Android).

## Download

- **Desktop app.** Released builds are listed at https://formai.tools/download/ and on formcompiler's release page as `formchem-vX.Y.Z` (https://github.com/nodemode-dev/formcompiler/releases): a `.dmg` for macOS 12 or newer, an `.msi` and an NSIS `.exe` for Windows 10 and 11, and a `.deb`, an `.rpm` and an AppImage for Linux. Until a release is published there, build the app yourself (below); the result is the same app, unsigned.
- **Android.** The same release carries `formchem-X.Y.Z-android-arm64.apk`, built by formcompiler's experimental Android extra. It installs on Android 14 or later on an arm64 device; allow installs from your browser or file manager when Android asks. The APK is new in v0.17.0 and has not been checked on a device by this repository's CI; see [Android](Android) for what works there and what does not.

## Requirements

Python 3.12 or later, Node 20.19+ or 22.12+, and for desktop builds Rust with the Tauri toolchain. `./formchem doctor` checks them, the backend venv and its packages, and whether ports 5220 and 8220 are free.

## Install and boot

```
./formchem install      # backend venv and frontend packages
./formchem              # engine on 127.0.0.1:8220, app on http://localhost:5220
```

Windows: `formchem.bat install`, then `formchem.bat`. One-click installers: `formchem_oc_install` and `formchem_oc_install.bat`.

On macOS and Linux the commands above are the same; on Windows every `./formchem` command has a `formchem.bat` twin.

## Build

| What | macOS and Linux | Windows |
| --- | --- | --- |
| The window, served by the engine | `./formchem build`, then `./formchem serve` | `formchem.bat build`, then `formchem.bat serve` |
| The desktop app, in one step | `./build_app` (writes `build_app.log`) | `build_app.bat` |
| The desktop app, step by step | `./formchem install-desktop`, then `./formchem desktop build` | `formchem.bat install-desktop`, then `formchem.bat desktop build` |
| The Android APK (Linux or macOS host) | `setup/build_android [VERSION]`, which writes the APK as release-dist/formchem-VERSION-android-arm64.apk | not supported |

`./formchem desktop check` checks the desktop toolchain without building. The Android build needs Java 17, the Android SDK, Node 22, Python 3.13 and Rust with the `aarch64-linux-android` target ([Android](Android)). Run heavy builds one at a time on a shared machine.

## Draw your first structure

Aspirin, with the mouse and a few keys:

1. On Home, press **New drawing**. Home closes and the canvas opens with the tool rail on the left.
2. Press `R` (the benzene tool) and click the middle of the page: a benzene ring.
3. Press `B` (the single bond tool) and click a ring atom: a bond grows out of it. Click the new end atom to grow the chain; add two short branches the same way (one for the acetyl group, one for the acid).
4. Point at an atom without clicking and press `O`: it becomes oxygen. Point at a bond and press `2`: it becomes double. Do this for the ester oxygen, the two carbonyls and the acid oxygens.
5. Open the Analysis panel (title bar or View > Analysis Panel): formula C9H8O4, molecular weight 180.16, exact mass 180.0423 and the elemental analysis. The formula also sits in the status bar.
6. Structure > Clean Up Structure tidies bond lengths and angles in one undo step. `Ctrl+S` (`Cmd+S` on macOS) saves; a new drawing asks for a name.

Faster: copy `CC(=O)Oc1ccccc1C(=O)O` and press `Ctrl+V` on the canvas, or use Insert > Structure from SMILES. Molfile, SDF, RXN, SMILES, InChI, CML, CDXML and CDX files open from File > Open or by dropping them on Home, PDB and mmCIF files open there as 3D objects, and Ctrl+3 shows a structure in 3D after 3D > Build 3D from 2D ([3D](3D)), and File > Export saves PNG, SVG, PDF and EPS pictures that open again as the drawing ([Formats and Export](Formats-and-Export)). The page is dark by default; View > Dark Page turns it off ([Grid and Page](Grid-and-Page)). [Drawing](Drawing) lists every tool and hover key, and how to draw with the keyboard alone.

## A database in three steps

1. File > New Database..., type a title and press Create. The database workspace opens with the empty database (an `.fcdb` file in the `Databases` folder of the data folder).
2. Database > Import Records..., choose an SD, SMILES, CSV or TSV file, look over the column mapping, press Check for the counts, then Import. When it ends, the report lists any bad records with their reasons.
3. Draw a benzene ring in a drawing (File > Databases, `Ctrl+Shift+D`, switches back and forth), select it, then click Structure beside the search bar and choose Substructure. The hits become a hit list in the left column; Database > Export Records... writes them to an SD file.

[Databases](Databases) covers fields, duplicates, the plot and saved queries, and [Lab Notebook](Lab-Notebook) the notebook entries that live in the same file.

## Without a mouse

`Alt+Ctrl+A` (`Option+Cmd+A` on macOS) puts the keyboard focus on the drawing. On an empty drawing press Enter for a carbon, then Enter and an arrow key for each new bond, and type `O` on an atom to make it oxygen; every step is spoken by your screen reader. `Alt+Ctrl+S` (`Option+Cmd+S`) describes the whole structure. [Accessibility](Accessibility) has the keys and the element colours.

## Connect an agent

Claude Code, Codex, OpenCode, Cursor, Antigravity, Grok Build or any MCP client can draw in the window you have open:

1. Start FormChem (`./formchem`, or the desktop app).
2. In the FormChem folder run `./formchem agents install`. It writes the configs for Claude Code (`.mcp.json`), Codex, Cursor, Antigravity and OpenCode, which read the agent key FormChem writes at each start, and installs the FormChem skill so the agent knows the tools. For another client, use `./formchem mcp` as a stdio server, which sends the key itself.
3. Restart the agent and ask it, for example: "Draw aspirin in FormChem and check it."
4. The first time it uses a changing tool, the window asks you: Deny, Allow once or Always allow (for that tool, until FormChem restarts). Window and extension commands, and files outside the folders agents may use, are asked every time.

The agent calls `draw_from_smiles`: the structure appears in a new drawing, the title bar shows "[agent] just edited" with Stop, and what it drew is outlined for a moment. It then checks its work with `render` (a picture drawn by the window) and `get_structure` (SMILES, InChIKey, molfile). `Ctrl+Z` undoes the whole call in one step; Window > Agent Activity lists every call with undo for the latest one. [Agents and MCP](Agents-and-MCP) lists the tools and [Agent Activity](Agent-Activity) the panel.

An agent connected over HTTP before v0.15.0 had the key copied into its config; run `./formchem agents install` again so it reads the key FormChem writes at each start.

## Commands

| Command | What it does |
| --- | --- |
| `./formchem` or `./formchem boot` | engine and app together |
| `./formchem backend`, `./formchem frontend` | one half only |
| `./formchem build`, `./formchem serve` | build the frontend, serve it from the engine (preview on 5221) |
| `./formchem install-desktop`, `./formchem desktop dev`, `./formchem desktop build` | the Tauri desktop app |
| `./formchem freeze` | freeze the engine for the desktop app (a folder in src-tauri/engine on macOS, made by the freeze and not committed; a one-file sidecar elsewhere) |
| `./formchem convert`, `batch`, `descriptors`, `render` | convert structure files and folders, write properties to CSV, draw every record ([Command Line](Command-Line)) |
| `./formchem db create`, `info`, `import`, `search`, `export` | structure databases without the window ([Command Line](Command-Line)) |
| `./formchem edit-live ID` | open a live structure from the shared library in the running FormChem ([Command Line](Command-Line)) |
| `./formchem i18n check`, `scan`, `export`, `import` | the interface languages: gaps, new strings, CSV out and in |
| `./formchem counts` | lines of code per language |
| `./formchem doctor`, `./formchem desktop check`, `./formchem clean` | checks, the desktop toolchain, cleanup ([Troubleshooting](Troubleshooting)) |
| `./formchem mcp` | the MCP server over stdio |
| `./formchem agents install`, `./formchem agents sync`, `./formchem agents token` | agent configs with the agent token, and skills; print the token |
| `./formchem cli list`, `describe`, `run`, `batch` | the window's command catalogue from a terminal; `run` needs the window open |
| `./formchem claude` | Claude Code in this terminal with FormChem's MCP tools attached |

Each command has a `formchem.bat` twin on Windows.

## Ports and folders

The engine listens on 127.0.0.1:8220 (`FORMCHEM_PORT`), the Vite app on localhost:5220. The desktop shell starts the engine on a free port and prefers 8221. The data folder is `~/formchem` (`FORMCHEM_DATA_DIR`), shared by the desktop app and the source folder; it holds `Drawings`, `Autosave` and `Versions` (drawings saved without a chosen place, recovery copies, and the last 20 saved versions of each), `Logs` (`formchem-engine.log`), settings.json, library.json (Home's lists), commands-catalogue.json, `agent-token` (v0.8.0), the `Agent log` folder (v0.8.0), the `Databases` folder (v0.11.0; new databases, and the short-lived `.uploads` and `.exports` copies of a browser window), the `Library` folder (v0.12.0; the shared structure library other Form apps read, [Live Structures](Live-Structures)) and, while the engine runs, engine.json. These are files in the data folder, not in the repository.
