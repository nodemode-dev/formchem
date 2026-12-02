# Changelog

Versions follow `v*.*.*` with dots. Dates are US Eastern.

## 0.3.0 · 2026-12-02

Drawings are real documents now, with a chemistry engine behind them. The drawing canvas itself arrives in 0.4.0.

### New

- New, Open, Save, Save As, Save a Copy, Close and Open Recent work. A drawing is saved as a `.fchem` file, and a new drawing goes to the Drawings folder unless you choose another place.
- Open `.mol`, `.sdf`, `.rxn`, `.smi`, `.cml` and `.cdxml` files from File > Open or by dropping them on Home; each opens as a new drawing.
- Insert > Structure from SMILES adds a structure to the drawing.
- The Analysis panel shows the formula, exact mass, molecular weight, m/z and elemental analysis of the drawing, and the status bar shows its formula.
- Undo and redo for every change, one step per action, shared by the window and connected agents.
- Autosave every 60 seconds by default, the last 20 saved versions of each drawing kept, and drawings left open by a crash offered for recovery.
- FormChem asks whether to save changes before a drawing closes, and marks a drawing with unsaved changes in the title bar.
- Extensions can now read the open drawing and change it, each change one undo step.

### Under the hood

- The engine checks every structure with RDKit: hydrogens, valence problems, aromatic rings, R and S, E and Z, canonical SMILES, InChI and InChIKey, masses and isotope patterns. 2D layout uses CoordGen.
- The `.fchem` format is documented in `docs/FORMAT.md`.

## 0.2.0 · 2026-12-02

FormChem now has the full FormAI family shell. Drawing arrives in 0.3.0, so the chemistry menus are shown but greyed out.

### New

- Home opens at start: a greeting, a "Start from a structure" card you can drop a structure file on, and your recent drawings, templates and databases, with a side bar you can resize or hide.
- Twelve menus (File, Edit, View, Insert, Structure, Reaction, Arrange, Analysis, 3D, Window, Extensions, Help). A long menu stays under the menu bar, takes at most three quarters of the window, scrolls, and shows a small pill at its bottom while more rows are below.
- On macOS the menus live in the system menu bar; View > Menus in Window brings them back into the window.
- The top-right buttons of the family: Undo, Redo, Settings, Find a Command, Chat with Claude, Terminal and Claude Code, Agents, Analysis and Export.
- Preferences with General, Interface, Drawing, Chemistry, 3D, Files, Network and Plugins. The Network page lists everything that could go online, and all of it is off until you turn it on.
- The terminal and agent dock: a shell, Claude Code, Codex, Cursor and Antigravity tabs, and a Chat tab. An outside agent asks once in the window before it changes anything.
- Agents can connect over MCP at `http://127.0.0.1:8220/mcp` or with `./formchem mcp`; `./formchem agents install` sets up Claude Code, Codex, Cursor and Antigravity.
- Form extensions installed from FormPortal show in the Extensions menu and panel.
- Help, Keyboard Shortcuts, What's New, System Info, Report an Issue and About FormChem.
- The interface is translated into 25 languages besides English.

### Under the hood

- Two skill packs teach agents to drive FormChem and to work on its code; both pass the god-tier-skill-creator checks.

## 0.1.0 · 2026-12-02

The first version of FormChem. It starts, shows its window and connects to its engine, but it does not draw anything yet.

### New

- FormChem opens a window with the FormAI family look: a title bar, an empty canvas area and a status bar that says whether the engine is connected.
- The desktop app starts its own engine, shows a splash until the window is ready, and on macOS draws the title bar over the window frame with the traffic lights in place.
- Seventeen family themes, with an accent colour and intensity you can change. The choice is shared with the other Form apps, so changing it in one changes it in all.
- The interface is ready for 26 languages. The text is not translated yet, so every language shows English for now.
- Install, boot and build from the command line: `./formchem install`, `./formchem boot` for the window and engine together, and `./formchem desktop build` for the desktop app, each with a Windows `.bat` twin.
- The README, the wiki pages and the licence notices (`NOTICE.md` and `THIRD-PARTY-NOTICES.txt`) are in place.

### Under the hood

- The engine is a Python service that checks every request is from this computer and from the app's own window, and carries RDKit 2025.9.3 and Indigo 1.49.0 for the chemistry work that comes next.
- `.fchem` and the common chemistry file types (`.mol`, `.sdf`, `.rxn`, `.cdxml`, `.cdx`, `.smi`) are registered with the desktop app. Opening them does nothing yet.
