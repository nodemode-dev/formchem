# Changelog

Versions follow `v*.*.*` with dots. Dates are US Eastern.

## 0.5.0 · 2026-12-03

Reactions and annotations: draw a scheme with arrows, plus signs and conditions, and FormChem reads it as a reaction, maps its atoms, checks its balance and works out the amounts.

### New

- Reaction arrows of every kind: forward, equilibrium (also unbalanced), reversible, resonance, retrosynthetic, no-go, dashed, plain, fragmentation and dissociation, with full, half, open or hollow heads at either end. `Shift` snaps the angle to 15 degrees and `Alt` draws the arrow's other kind.
- Electron-pushing and fishhook arrows start on an atom, a lone pair or a bond and end on an atom, a bond or between two atoms where a new bond forms. They bulge away from the structure and follow it when it moves.
- Plus, equals and adduct dot signs that snap to the centre line of the structure beside them.
- Round, square and curly brackets. A bracket dragged around a repeat unit with two crossing bonds is labelled `n`; double-click a bracket to change its label.
- Rectangles, rounded rectangles, ellipses, polygons, lines and smooth polylines, with dashes, solid or gradient fills, opacity and shadows.
- Tables, TLC plates with lanes, spots and Rf values (click a plate to add a spot), and s, p, d, dz2, sp, sigma and pi orbitals that can sit on an atom.
- Insert > Image places a PNG, JPEG, GIF, WebP or SVG picture; it is saved inside the `.fchem` file.
- Captions attach to a structure and move with it; `Ctrl`-click with the caption tool adds the next compound number in bold.
- The selection tool shows handles: drag an arrow's ends or its bend, a line's points, or the eight handles of a box to resize it.
- Arrange has Bring to Front, Bring Forward, Send Backward, Send to Back, Group (`Ctrl+G`) and Ungroup (`Ctrl+Shift+G`). A click on a member selects its group; `Alt`-click or a double-click reaches the member.
- Reaction > Perceive Reactions reads the reactants, products, reagents and conditions from where they sit around each arrow, including schemes of several steps.
- Map Atoms numbers the reactant atoms onto the product atoms and marks the bonds broken, formed and changed; Clear Atom Mapping removes the numbers.
- Check Balance shows the element, charge and mass balance of a step and suggests coefficients or a missing co-product such as water or HCl; Balance Reaction applies the coefficients.
- The Stoichiometry panel (View or Reaction > Stoichiometry Panel): type a mass, a volume with its density, a solution's concentration, equivalents or a scale, and read the moles, the limiting reagent, the theoretical yield and the percent yield. Insert Stoichiometry Table puts the grid on the page, and inserting it again refreshes the same table.
- Copy a reaction as reaction SMILES or RXN, export it to a file, and Insert Reaction from Clipboard to lay out a pasted reaction as a drawn scheme. RXN files and CML or CDXML files with a reaction open as drawn schemes, with their conditions line kept.
- A template library of 206 original templates in nine categories (rings, polycycles, heterocycles, amino acids, sugars, nucleotides, protecting groups, reagents and solvents, glassware), from Insert > Template and the Templates section on Home. Your own templates go in the `templates` folder of the FormChem data folder.
- Edit > Find (`Ctrl+F`) searches text, captions, table cells, atom labels, abbreviations, element symbols, formulas such as `C2H6O` and SMILES. `Enter` or `F3` steps through the matches, and Replace (`Ctrl+Alt+F`) changes text, captions and table cells; Replace All is one undo step.
- View > Show Rulers shows rulers along the top and left of the canvas in the drawing's units (click the corner to switch between pt, mm, cm and in). Drag a guide out of a ruler, drag it back to remove it, or use Clear Guides.
- Agents get four reaction tools: `perceive_reactions`, `map_reaction`, `export_reaction` and `reaction_stoichiometry`.

### Improved

- The tool rail has new groups with their own icons: Arrows (`W`), Symbols (`P`), Brackets (`K`), Shapes (`G`), Table, TLC, Image and Orbitals (`O`).
- Arrows, lines and outlined shapes are picked by what is drawn, so a click near a curved arrow no longer grabs it from far away.
- Every new menu item, tool name, panel and message is translated into all 25 languages. The headings of a stoichiometry table drawn on the page stay in English, because they are part of the drawing.

### Fixed

- A drawing opened from Home stayed blank until the pointer moved over the canvas.

### Known issues

- Set Reaction Roles arrives in 0.6.0; until then Perceive Reactions sets the roles from the drawing.
- When a structure is the product of one step and the reactant of the next, mapping the second step replaces the first step's map numbers.
- The balance check counts reactants and products only, so a step whose atoms come from a reagent drawn above the arrow reads as unbalanced.
- A `.smi` file holding reaction SMILES does not open as a reaction; paste its text with Insert Reaction from Clipboard.
- `Enter` does not finish a polyline; double-click or click its first point.
- Templates land in the middle of the view and can overlap what is there, and cannot yet be fused onto an atom or a bond. Insert > Image puts the picture's corner, not its centre, in the middle of the view.

### Under the hood

- Every drawn object kind goes through one registry in the renderer, and a change of stacking order moves only the nodes whose place changed.
- The engine reads reactions with RDKit and maps atoms with Indigo. The window and the engine work out stoichiometry by one rule: a typed scale wins over the limiting reagent's own amount.
- The chemistry the engine sends after each change now carries the balance check of every reaction step.
- The reaction routes, the stoichiometry rules and the template format are documented beside the drawing format.

## 0.4.0 · 2026-12-02

You can draw. FormChem now has its drawing canvas, so structures can be built with the mouse and the keyboard and look ready for a journal.

### New

- A tool rail at the left with selection and lasso, bonds (single, double, triple, wedge, hash, wavy, bold, dashed, dative, aromatic), chains, rings from three to eight atoms and benzene, atom labels, text, the eraser, the hand and zoom.
- Click to add a bond, drag to set its angle (it snaps to 15 degrees; hold Alt for any angle), click a bond to change its order, drop on an atom to join, and click a ring onto a bond to fuse it.
- Hover keys: point at an atom and type an element (C, N, O, S, Cl and so on), + or - for a charge, a digit for a chain of that length, or Shift and a digit for a ring; point at a bond and press 1, 2 or 3 for its order, or w and h for wedge and hash.
- Keyboard-only drawing: Tab moves between structures, the arrow keys move between atoms, and Enter then an arrow grows a bond.
- Drawings are drawn in the 1996 journal style by default, with the label fonts bundled so they look the same everywhere. Other styles can be chosen in Preferences > Drawing, with your own bond length, line widths and label size.
- Select, move, rotate with the handle, flip, rotate by 90 degrees, align, distribute, duplicate and delete, each one undo step.
- Structure > Clean Up straightens bonds and angles; Lay Out redraws the selected structures; Check Structure lists valence problems and warnings with links that select the atoms.
- R and S, E and Z labels can be shown on the drawing, atoms can be coloured by element, and valence problems are marked in red.
- Right-click menus for atoms, bonds, the selection and the page.
- The Analysis panel follows the selection.
- Agents can insert a structure from SMILES directly, and `get_context` lists the open drawings.

### Changed

- The title bar keeps room for the drawing's title at 1280 px and narrower windows; the brand name and button labels fold to icons first.

### Under the hood

- The canvas only changes the parts of the drawing that moved, so editing stays smooth on large drawings.
- The label fonts, Arimo and Tinos, are bundled under the SIL Open Font License 1.1.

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
