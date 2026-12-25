# Getting around

This page takes you from installing FormChem to finding your way around its window. Part of the [User Manual](User-Manual).

## Install

| System | What you get | How to install |
| --- | --- | --- |
| macOS 12 or newer | `FormChem.app` in a `.dmg` | Open the `.dmg` and drag FormChem to Applications. A copy built on another Mac may need Control-click > Open the first time. |
| Windows 10 or 11 | an `.msi` and an `.exe` installer | Run either one. The `.exe` also gives `.fchem` and `.fcdb` files their own icons. |
| Linux | a `.deb`, an `.rpm` and an AppImage | `sudo apt install ./FormChem_*.deb`, `sudo dnf install ./FormChem-*.rpm`, or make the AppImage executable and run it. The AppImage adds itself to your applications menu on its first start, and a notice offers Remove. |
| Android 14 or later, arm64 | an `.apk` | See [Android and touch](Manual-Android). |

Released builds are listed at https://formai.tools/download/. To run from the source folder instead: `./formchem install`, then `./formchem`, and open http://localhost:5220 (on Windows, `formchem.bat install` and `formchem.bat`).

## The first start

A small splash shows while FormChem starts its engine, the local program that holds your drawings and does the chemistry. The window then opens on Home. If the engine cannot start, a message says why and names its log, `~/formchem/Logs/formchem-engine.log` ([Troubleshooting](Troubleshooting)). Closing the last window ends the engine too.

FormChem never checks for updates by itself. Help > Check for Updates... asks once; Preferences > Network > Check for updates at start asks at every start. An update downloads only after you agree.

## Home

Home opens at start and with File > Home (`Alt+Mod+H`).

- **Start**: New drawing, Open file, and Paste SMILES or name. Drop a chemistry file anywhere on the panel to open it.
- **Recovered drawings**: shown only when FormChem ended before changes were saved ([Files, export and printing](Manual-Files-and-Export)).
- **Unsaved drawings**: shown only when a drawing with unsaved changes is still open in FormChem, but not in this window. Open brings it here.
- **Recent drawings**: the drawings you opened or saved, newest first. See all shows every one.
- **Demos**: five prepared drawings (aspirin, a two-step aspirin synthesis with its mechanism, alanine and ibuprofen enantiomers, cholesterol in 3D, benzocaine with its predicted 1H NMR). Click one to open a copy. Help > Demos brings you here.
- **Templates**: 260 whole molecules in ten categories, searchable by name, tag or InChIKey.
- **Databases**: your structure databases.
- **Trash**: drawings you deleted from Home, until you restore them or delete them for good.
- **Agents**: how to connect an agent program.

The rail on the left folds to icons with the handle on its edge.

## The window

| Part | Where | What it does |
| --- | --- | --- |
| Title bar | top | The menus (Windows and Linux; on macOS they are in the system menu bar), the drawing's name with a dot while it has unsaved changes, Undo and Redo, Settings (Preferences), the Analysis button, Export, Find a Command, Chat with Claude, Terminal and Claude Code, and Agents. On Windows and Linux it also has minimise, maximise and close; double-click the empty bar to maximise. |
| Tool rail | left | The drawing tools ([Drawing](Manual-Drawing)). Hold or right-click a button for its flyout. |
| Page | middle | The drawing. It is dark by default; View > Dark Page turns that off. Pages show as tabs under it. |
| Analysis panel | right | Name, properties, isotope pattern and predicted spectra of the selection or the page ([Chemistry](Manual-Chemistry)). |
| Stoichiometry panel | under the page | The reaction grid ([Reactions and annotations](Manual-Reactions-and-Annotations)). |
| Agent dock | right or bottom | Chat, terminals and agent programs ([Agents and the Chat](Manual-Agents-and-Chat)). |
| Status bar | bottom | Whether the engine is ready, and the formula of what is drawn. It also says when hover keys are active. |

Right-click an atom, a bond or the paper for its own menu. Find a Command (`Shift+Mod+P`) finds any command by name.

## Preferences

File > Preferences... (`Mod+,`, or the gear in the title bar) opens a dialog with a rail of sections.

| Section | What it sets |
| --- | --- |
| General | Save drawings automatically, and how often (Every, in seconds); Reset All Preferences... |
| Interface | Theme and Accent (shared with the other Form apps on this device), Dark page, Language and Density (Compact, Standard, Comfortable), Interface Size, Element colours (Standard, High contrast, Colour-blind safe), on Linux Title Bar > Use the desktop's titlebar, and for the AppImage Add to the applications menu (AppImage) |
| Drawing | The default style, Bond length, Line width, Bold width, Label font size; Scale labels and text with structures; Colour atoms by element; the default grid (Show grid, Snap to grid, Grid type, spacing, major lines, strength) |
| Chemistry | Show valence warnings, Show implicit hydrogens, Show stereo labels (R/S and E/Z), aromatic rings, Expand abbreviations on paste |
| 3D | The default display, force field and quality; the xtb and CREST programs and threads |
| Files | Default resolution for exports, Embed editable data in exported images, Transparent background |
| Network | What leaves this computer, each off by default: Look up names online, Check for updates at start, Fetch optional tools on first use |
| Plugins | Outside Agents (whether agents may read and edit drawings), Manage Extensions, the Claude Code program and folder, the Codex, OpenCode, Grok Build, Cursor, Antigravity and Ollama programs, and Updates |

**Themes.** 27 themes, seven of them light. New people start on FORM-DARK with FormChem's accent; a theme you chose earlier stays.

**Interface Size.** Preferences > Interface > Interface Size makes the whole window 75, 90, 100, 110, 125 or 150 percent, or any size from 50 to 200 percent. View > Interface Size has Zoom In, Zoom Out and Actual Size. `Mod` with `=`, `-` and `0` still zoom the drawing, not the interface.
