# Menus

Every menu FormChem shows, in order, with every command as it is labelled, read from `frontend/src/app/menus.ts` and the command modules. Keys are in parentheses (`Mod` is `Cmd` on macOS, `Ctrl` elsewhere). A greyed command says why when you point at it. Part of the [User Manual](User-Manual).

## File

Home (`Alt+Mod+H`) · New Drawing (`Mod+N`) · Open... (`Mod+O`) · Open Recent · New Database... · Open Database... · Databases (`Shift+Mod+D`) · New Window · Close Window · Close Drawing (`Mod+W`) · Save (`Mod+S`) · Save As... (`Shift+Mod+S`) · Save a Copy... · Save as Template to Library... · Import... · Export · Page Setup... · Print... (`Mod+P`) · Preferences... (`Mod+,`)

**Export** has Export as PNG..., TIFF..., JPEG..., WebP..., SVG..., PDF..., EPS..., then Export as CDXML..., Molfile..., SMILES..., then Export 3D Structure....

## Edit

Undo (`Mod+Z`) · Redo (`Shift+Mod+Z`, `Mod+Y`) · Undo Agent Changes Since... · Save Undo History with the File · Cut (`Mod+X`) · Copy (`Mod+C`) · Copy As · Copy Name · Paste (`Mod+V`) · Paste Special... (`Shift+Mod+V`) · Duplicate (`Mod+D`) · Delete (`Delete`, `Backspace`) · Select All (`Mod+A`) · Select Reaction Scheme · Switch Between Selection and Last Tool (`Alt+Mod+Tab`) · Find... (`Mod+F`) · Find Next (`F3`) · Find Previous (`Shift+F3`) · Replace... (`Alt+Mod+F`) · Find Substructure...

**Copy As** has Copy as SMILES, CXSMILES, Molfile, InChI, InChIKey, SMARTS, HELM, then SVG, PNG, Copy as Live Structure, then CDXML.

## View

Zoom In (`Mod+=`) · Zoom Out (`Mod+-`) · Zoom to Fit (`Mod+0`) · Actual Size (`Mod+1`) · Interface Size (Zoom In, Zoom Out, Actual Size) · Focus Structure (`Alt+Mod+A`) · Describe Structure (`Alt+Mod+S`) · Next Atom (`Alt+Mod+]`) · Previous Atom (`Alt+Mod+[`) · Element Colours (Standard, High contrast, Colour-blind safe) · Pages · Grid · Dark Page · Show Rulers · Smart Guides · Clear Guides · Show Stereochemistry · Show Enhanced Stereo Groups · Show Query Features · Analysis Panel · Stoichiometry Panel · Terminal and Claude Code (`` Mod+` ``) · New Terminal · Claude Code (`` Shift+Mod+` ``) · Chat with Claude (`Alt+Mod+J`) · Find a Command... (`Shift+Mod+P`)

**Pages** has New Page, Duplicate Page, Delete Page, Move Page Earlier, Move Page Later, Next Page (`Mod+PageDown`), Previous Page (`Mod+PageUp`), Page Setup... and Fit Page to Drawing. **Grid** has Show Grid, Snap to Grid, Snap Atoms to Grid, the grid kinds (lines, dots, crosses, isometric, isometric dots, hexagonal, hexagonal dots) and Grid Settings....

## Insert

Structure from SMILES... · Structure from Name... · Biopolymer from HELM... · Template... · Glassware... · Text · Arrow · Shape · Table · Image... · Symbol (Heat, Light, Arrow-Equals) · Spectrum from File... · Insert 3D View · 3D Structure File...

## Format

Document Style... · Style (Apply Style to Document..., Apply Style to Selection..., Export Style..., Import Style...) · Object Style... · Colour... · Text · Label Position · Table · TLC Plate

**Text** has Edit Text with Formatting, Bold (`Mod+B`), Italic (`Mod+I`), Underline (`Mod+U`), Subscript, Superscript, Plain Text, Formula Style, Align Text Left, Centre, Right, Justify, and Line Spacing.... **Label Position** has Automatic, Hydrogens Before (H2N), Hydrogens After (NH2), Centre Label, Hydrogens Above and Hydrogens Below. **Table** has Edit Table Cell, Add Table Row, Add Table Column and Auto-Grow Table. **TLC Plate** has Add TLC Lane, Duplicate TLC Lane, Delete TLC Lane, Label TLC Lane, Show Rf Values and TLC Rf Values.

## Structure

Clean Up Structure (`Shift+Mod+K`) · Lay Out Structure · Expand Abbreviation · Contract Abbreviation... · Add Explicit Hydrogens · Remove Explicit Hydrogens · Assign Wedges · Enhanced Stereo · Query · Define Abbreviation... · Atoms · Join Atoms (`Shift+Mod+J`) · Fixed Bond Length · Check Structure · Standardise... · Compute Properties · Add to Database · Star Structure · Flip Horizontal · Flip Vertical · Flip Keeps Wedges

**Enhanced Stereo** sets the abs, AND and OR groups and clears them. **Query** has Atom List..., the query bond kinds, Clear Bond Query, Define R-Group..., Enumerate R-Groups..., Copy as SMARTS and Export SMARTS.... **Atoms** has Atom Properties..., Periodic Table... (`Shift+Mod+E`), Show Atom Numbers, Circled Charges and Lone Pairs as Bars.

## Reaction

Add Reaction Arrow · Perceive Reactions · Set Reaction Roles... · Map Atoms · Clear Atom Mapping · Check Balance... · Balance Reaction · Space Reaction · Space Reaction, Repeat Structure at Wraps · Fit Arrows to Conditions · Conditions as Footnotes · Set Atom Map Number... · Reacting Centre (formed, broken, order changed, stereo changed, unchanged, none) · Stoichiometry Panel · Insert Stoichiometry Table · Insert Reaction from Clipboard · Copy Reaction As (Copy Reaction SMILES, Copy Reaction as RXN) · Export Reaction (Export Reaction SMILES..., Export Reaction as RXN...)

## Arrange

Bring to Front (`Shift+Mod+]`) · Bring Forward (`Mod+]`) · Send Backward (`Mod+[`) · Send to Back (`Shift+Mod+[`) · Align (Left, Center, Right, Top, Middle, Bottom) · Distribute Horizontally · Distribute Vertically · Rotate (Rotate 90 Degrees Clockwise, Rotate 90 Degrees Counter-clockwise, Rotate by Angle...) · Scale... · Scale Up 10% (`Alt+Mod+=`) · Scale Down 10% (`Alt+Mod+-`) · Scale Labels and Text with Structures · Group (`Mod+G`) · Ungroup (`Shift+Mod+G`) · Integral Group · Renumber Compounds

## Analysis

Show Analysis · Compute Properties · Copy Analysis · Predict 1H NMR Spectrum · Predict 13C NMR Spectrum · Refresh Predicted Spectrum · Spectrum (Edit Spectrum..., Pick Peaks, Integrate, Link Peak to Atoms, Unlink Peak, Transmittance or Absorbance, Export Spectrum...)

## 3D

3D View (`Mod+3`) · Insert 3D View · 3D Structure File... · Open from PDB by ID... · Extract Ligand... · Build 3D from 2D · Minimise Energy · Repair Hydrogens in 3D · Conformers... · Cancel Conformer Search · Dihedral Scan... · Measure in 3D · Rotate Bond in 3D · Energy Terms · Surface Area and Volume · Optimise with xtb... · Conformer Search with CREST... · Display · Surface · Export 3D View as PNG... · Export 3D View as glTF... · Export 3D Structure...

**Display** has the styles Wire, Stick, Ball and Stick, Space Filling and Cartoon, then Colour 3D By..., Atom Labels in 3D..., Show Hydrogen Bonds, Binding Site and Orthographic Projection. **Surface** has none, van der Waals, solvent accessible, solvent excluded and ESP.

## Database

Databases (`Shift+Mod+D`) · New Database... · Open Database... · Close Database · Add to Database · Search Database · Advanced Search... · Save Query... · Combine Hit Lists... · Import Records... · Export Records... · View As (Table, Gallery, Form, Plot, Notebook) · Notebook (Notebook, New Notebook Entry..., Sign Notebook Entry..., Export Notebook Entry..., Save Scheme to Entry) · Fields... · Database Settings...

## Window

Next Window · Structure Library... · Abbreviation Library... · Periodic Table · Constants and Units... · Agents and MCP... · Agent Activity

## Extensions

The commands of the extensions you installed, or, when there are none, Extensions Panel, Reload Extensions and Manage in FormPortal ([Agents and the Chat](Manual-Agents-and-Chat)).

## Help

FormChem Help (`F1`) · What's New · Keyboard Shortcuts (**Mod+/**) · Demos · FormChem on GitHub · Report an Issue... · Check for Updates... · System Info · About FormChem

## Commands only in Find a Command

Install Claude Code, Install Codex, Install OpenCode, Install Grok Build, Install Cursor, Install Antigravity and Install Ollama run the program's official installer in a dock tab. Every tool on the rail is also a command (for example Selection, Bonds, Rings).
