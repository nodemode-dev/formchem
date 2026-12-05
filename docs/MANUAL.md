# FormChem manual

FormChem draws chemical structures and reactions, works out what they are, and keeps them in drawings, databases and a lab notebook on your own computer. It has no account and sends nothing anywhere unless you turn it on. This manual takes you from installing it to every part of the window, and links to the specialised pages where a topic has one. It describes FormChem 0.12.0 and the 0.13.0 desktop work.

In this manual `Mod` means `Cmd` on macOS and `Ctrl` on Windows and Linux, and `Alt` is `Option` on macOS. Menu paths are written File > Save. Every menu item is also in Find a Command (`Shift+Mod+P`).

## Contents

- [Install and first launch](#install-and-first-launch)
- [Home](#home)

## Install and first launch

FormChem runs two ways: as a desktop app, or from its source folder in your browser. Both use the same window and the same engine (a local program that holds your drawings and does the chemistry), and both keep your files in the same data folder, `~/formchem` (see [Where files live](#where-files-live)).

### The desktop app

Released builds come from [formai.tools](https://formai.tools/download/). Until the first release is published there, build the app yourself as the README's "Build it yourself" section describes; the result is the same app, unsigned.

| System | What you get | Install |
| --- | --- | --- |
| macOS 12 or newer | `FormChem.app` and a `.dmg` | Open the `.dmg` and drag FormChem to Applications. A build you made on this Mac opens straight away; a copy you moved from another Mac may need Control-click > Open the first time, because local builds are not signed. |
| Windows 10 or 11 | an `.msi` and an `.exe` installer (NSIS) | Run either installer. WebView2, which the window needs, is part of Windows 11 and of current Windows 10. |
| Linux | a `.deb`, an `.rpm` and an AppImage | `sudo apt install ./FormChem_*.deb`, `sudo dnf install ./FormChem-*.rpm`, or make the AppImage executable and run it. The app needs WebKitGTK 4.1, which the `.deb` and `.rpm` pull in. |

**First launch.** A small splash appears while the app starts its engine. The engine picks a free port on `127.0.0.1` (it prefers 8221), tells the app its address and hands over a key that only this window gets, and the window opens on Home. The engine starts in about half a second on Linux; on macOS the engine ships unpacked inside the app so nothing has to be unpacked at launch, and the splash stays at least 2.6 seconds. If the engine cannot start, a message says why (its program is missing, another copy holds the data folder, it stopped with a code, or it did not answer within 90 seconds), with its last lines and the path of its log, `~/formchem/Logs/formchem-engine.log`. See [Troubleshooting](#troubleshooting).

**Opening files.** Double-clicking a `.fchem` drawing opens it in FormChem. FormChem also offers itself in Open With for `.mol`, `.sdf`, `.rxn`, `.cdxml`, `.cdx` and `.smi` files, without taking them over from the program that owns them. While FormChem is running, a file you open from the system goes to the window that is already open; a second copy of the app does not start. `formai://formchem/...` links from the other Form apps open FormChem as well ([Live structures and the library](#live-structures-and-the-library)).

**Quitting.** Closing the last window ends the engine with the app. On Windows the engine is tied to the app so that it ends even if the app is stopped from the Task Manager.

**Updates.** The app never checks for updates on its own. Help > Check for Updates asks once; Preferences > Network > Check for updates at start makes it ask at every start. An update is downloaded only after you agree, and the app restarts into it. A build you made yourself has no update key and says so; its new versions come from building again.

### From the source folder

You need Python 3.12 or newer and Node 20.19 or newer.

```sh
git clone https://github.com/nodemode-dev/formchem.git
cd formchem
./formchem install    # the engine's Python packages and the window's npm packages
./formchem            # engine on 127.0.0.1:8220, window on http://localhost:5220
```

On Windows use `formchem.bat install` and `formchem.bat`. `./formchem install --lite` leaves out the engine's optional packages. `./formchem doctor` checks Python, Node, the installs and whether the ports are free. Open http://localhost:5220 in Chrome, Edge, Firefox or Safari. The engine accepts one window per run: to use a second browser, restart the engine.

`./formchem build` and `./formchem serve` serve a built window from the engine alone, on one port (`FORMCHEM_PORT`, 8220 by default).

## Home

Home opens at start and with File > Home (`Alt+Mod+H`). It is the place to begin a drawing or come back to one.

- **Start**: New drawing, Open file, and Paste SMILES or name, which opens Structure from SMILES. Drop a chemistry file anywhere on the panel to open it; the chips list what opens (FCHEM, MOL, SDF, RXN, SMILES, CDXML, CDX, CML, CIF, PDB, JDX).
- **Recent drawings**: the drawings you opened or saved, newest first. See all shows every one.
- **Templates**: the 206 templates (rings, polycycles, heterocycles, amino acids, sugars, nucleotides, protecting groups, reagents and solvents, glassware), searchable; click one to insert it into the open drawing, or into a new one when none is open.
- **Databases**: your structure databases ([Databases](#databases)).
- **Trash**: drawings you deleted from Home wait here until you restore them or delete them for good.
- **Agents**: how to connect Claude Code, Codex, Cursor or Antigravity ([Agents](#agents)).
- **Local only**: a reminder that your drawings stay on this computer. Preferences opens below it.

The rail folds to icons with the handle on its edge.
