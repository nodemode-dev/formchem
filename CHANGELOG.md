# Changelog

Versions follow `v*.*.*` with dots. Dates are US Eastern.

## 0.6.0 · 2026-12-03

Stereo, queries and analysis: FormChem now reads and edits stereochemistry in depth, draws query structures and R-groups, and computes properties, structure checks and isotope patterns with the method behind every number.

### New

- (R) and (S), (r) and (s), and (E) and (Z) labels are worked out by the engine with the new CIP rules, including pseudo-asymmetric centres and isotopes such as a CHD centre. View > Show Stereochemistry draws them under the atom or beside the bond.
- Enhanced stereo groups: Structure > Enhanced Stereo puts the selected centres into an absolute, AND or OR group, and Stereo Group... opens a small popover with the group number and the groups already in the drawing. View > Show Enhanced Stereo Groups labels them abs, and1 or or2, in colour if you like. The chiral flag (absolute, relative or racemic) shows under the structure.
- Structure > Assign Wedges redraws the wedges and hashes of the stereocentres the way the chemistry reads them, with one wedge per centre placed on a bond outside the ring where possible.
- Abbreviations: a library of 106 (alkyl, aryl, protecting groups, silyl and sulfonyl groups, functional groups). Contract Abbreviation... turns the selected group into a label such as CO2H or OTs, picked from the library or typed, and Expand Abbreviation puts the atoms back where they were, with their old ids. Your own abbreviations go in `abbreviations.json` in the FormChem data folder.
- Add Explicit Hydrogens and Remove Explicit Hydrogens, spread into the open space around each atom. Hydrogens that carry stereo, an isotope, a charge or a map number are kept.
- Query structures: Atom List... picks elements from a periodic table, as "any of these" or "none of these". The Query menu and the atom and bond right-click menus set any atom (A), any heteroatom (Q), any halogen (X), any metal (M), aromatic or aliphatic, unsaturated, substitution and ring bonds as drawn, and query bonds (any, single or double, single or aromatic, double or aromatic, in a ring or in a chain). Query features are drawn as small purple tags (View > Show Query Features).
- R-groups and Markush structures: Define R-Group... turns an atom into R1, R2 and so on, with its members, occurrence (such as 1, 1-3 or >0), rest H and an if-then condition. Enumerate R-Groups... lists every structure the definition stands for, with its SMILES and formula, and copies them.
- Edit > Find Substructure... finds a SMARTS pattern, or the atoms you selected, in every structure on the page and selects the matches. Copy as SMARTS and Export SMARTS write the selection or a query structure as SMARTS.
- The Analysis panel has a Properties section: formula, molecular weight, exact mass, m/z, elemental analysis, cLogP, TPSA, molar refractivity, H-bond donors and acceptors, rotatable bonds and the Lipinski rule of five. Hover a row to see the method behind it, such as Crippen's cLogP with its typical error. Agents also get rings, fraction Csp3, stereocentres and the Veber rules.
- The isotope pattern of the selection is drawn as a stick plot in the Analysis panel, with the monoisotopic mass and the m/z of [M+H]+, [M+Na]+ and [M-H]-. Copy Analysis puts every value with its method and the peaks on the clipboard.
- Check Structure opens a panel that lists errors, warnings and notes with a code for each (valence, unusual charges, misplaced or ambiguous wedges, undefined stereocentres and double bonds, overlapping atoms, crossing bonds, unusual bond lengths, uncommon isotopes, R-group gaps and more). Click a row to select its atoms; Fix repairs wedges or expands an abbreviation as one undo step; Check Again keeps the list in place.
- Reaction > Set Reaction Roles... lists the members of the selected step and the selected structures and text, each with a role (reactant, product, agent, condition or none). Apply changes the roles as one undo step and marks them as set by hand, so Perceive Reactions keeps them.
- Molfiles in V3000 carry query atoms and bonds, enhanced stereo groups and R-group definitions in and out.
- Agents get four analysis tools: `properties`, `check_structure`, `stereo` and `substructure`. The new chemistry commands (hydrogens, abbreviations, wedges, stereo groups, atom lists, R-groups, reaction roles, SMARTS) also run through `run_command`.

### Improved

- The stereo and query marks find the free side of an atom and turn aside when a neighbouring label is in the way.
- Every new menu item, dialog, panel and message is translated into all 25 languages.

### Changed

- The Structure menu now holds the abbreviation, hydrogen, wedge, Enhanced Stereo and Query commands. Show Stereochemistry moved to the View menu, and Compute Properties and Copy Analysis are in the Analysis menu.
- Check Structure is a panel that stays open while you work instead of a dialog.
- The Analysis panel's formula, masses and elemental analysis now come from the engine, with their methods; they are worked out only while the panel is open.
- A molfile whose chiral flag is 0 opens with its stereocentres absolute, as most drawing programs and databases mean it, rather than as a racemate.

### Fixed

- The desktop build stopped with "the Tauri CLI did not install", because the window's packages never listed the Tauri CLI. It is now pinned at 2.12.6, matching the Tauri crate 2.12, and the message says what to check. With the pin, `./build_app` built the desktop app on macOS (Apple silicon, Python 3.14).
- `./build_app` left the template library out of the engine it froze, so Insert > Template was empty in a desktop app built that way.
- Sodium and other metal cations in salts, such as Na+, were reported as valence errors.
- Query atoms (A, Q, X, M and atom lists) and a bare `*` attachment point were reported as unknown labels.
- The Analysis panel's formula counted deuterium as hydrogen.

### Known issues

- Allene axial chirality and atropisomers (such as a hindered biaryl) are not perceived, so they get no label.
- Link nodes and variable attachment (a substituent on any position of a ring) are not built yet.
- A SMARTS pattern with aromatic atoms brought in as a drawing shows its ring with single bonds, although it matches aromatic rings.
- In the desktop app Export SMARTS copies the SMARTS to the clipboard instead of saving a file, until the file formats arrive in 0.7.0.
- The macOS native menu with the new Structure and View items was not run in this build.
- Enumerate R-Groups can count more structures than it lists, because the count is taken before duplicates and if-then conditions are removed.

### Under the hood

- Enhanced stereo groups and the chiral flag go into RDKit with the structure, so SMILES, CXSMILES and the derived cache carry them.
- The engine has new analysis routes under `/api/analysis` (properties, CIP, structure check, stereo groups, wedges, abbreviations, hydrogens, SMARTS, substructure search, V3000 query molfiles, Markush enumeration and the isotope pattern). Each command that changes the drawing returns one transaction for the window to commit as one undo step. They are documented in `docs/ANALYSIS.md`.
- The canvas draws stereo, enhanced group and query marks through one keyed layer, so a change patches only its own marks.
- The drawing format gains SMARTS atom queries, R-group attachment atoms, the expansion's library source and the chemistry of the chiral flag.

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
