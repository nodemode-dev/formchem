# FormChem manual

FormChem draws chemical structures and reactions, works out what they are, and keeps them in drawings, databases and a lab notebook on your own computer. It has no account and sends nothing anywhere unless you turn it on. This manual takes you from installing it to every part of the window, and links to the specialised pages where a topic has one. It describes FormChem 0.14.0.

In this manual `Mod` means `Cmd` on macOS and `Ctrl` on Windows and Linux, and `Alt` is `Option` on macOS. Menu paths are written File > Save. Every menu item is also in Find a Command (`Shift+Mod+P`).

## Contents

- [Install and first launch](#install-and-first-launch)
- [Home](#home)
- [Drawing](#drawing)
- [Reactions](#reactions)
- [Stereochemistry and queries](#stereochemistry-and-queries)
- [Analysis](#analysis)
- [Formats](#formats)
- [Export and printing](#export-and-printing)
- [The clipboard](#the-clipboard)
- [Names](#names)
- [NMR and spectra](#nmr-and-spectra)
- [3D](#3d)
- [Databases](#databases)
- [The notebook](#the-notebook)
- [Live structures and the library](#live-structures-and-the-library)
- [Accessibility](#accessibility)
- [HELM](#helm)
- [xtb and CREST](#xtb-and-crest)
- [Agents](#agents)
- [Extensions](#extensions)
- [Preferences](#preferences)
- [The command line](#the-command-line)
- [Where files live](#where-files-live)
- [Troubleshooting](#troubleshooting)
- [Keyboard shortcuts](#keyboard-shortcuts)

## Install and first launch

FormChem runs two ways: as a desktop app, or from its source folder in your browser. Both use the same window and the same engine (a local program that holds your drawings and does the chemistry), and both keep your files in the same data folder, `~/formchem` (see [Where files live](#where-files-live)).

### The desktop app

Released builds come from [formai.tools](https://formai.tools/download/). Until the first release is published there, build the app yourself as the README's [Build it yourself](../README.md#build-it-yourself) section describes (`./build_app` on macOS and Linux, `build_app.bat` on Windows); the result is the same app, unsigned.

| System | What you get | Install |
| --- | --- | --- |
| macOS 12 or newer | `FormChem.app` and a `.dmg` | Open the `.dmg` and drag FormChem to Applications. A build you made on this Mac opens straight away; a copy you moved from another Mac may need Control-click > Open the first time, because local builds are not signed. |
| Windows 10 or 11 | an `.msi` and an `.exe` installer (NSIS) | Run either installer. WebView2, which the window needs, is part of Windows 11 and of current Windows 10. |
| Linux | a `.deb`, an `.rpm` and an AppImage | `sudo apt install ./FormChem_*.deb`, `sudo dnf install ./FormChem-*.rpm`, or make the AppImage executable and run it. The app needs WebKitGTK 4.1, which the `.deb` and `.rpm` pull in. |

**First launch.** A small splash appears while the app starts its engine. The engine picks a free port on `127.0.0.1` (it prefers 8221), tells the app its address and hands over a key that only this window gets, and the window opens on Home. The engine starts in about half a second on Linux; on macOS the engine ships unpacked inside the app so nothing has to be unpacked at launch, and the splash stays at least 2.6 seconds. If the engine cannot start, a message says why (its program is missing, another copy holds the data folder, it stopped with a code, or it did not answer within 90 seconds), with its last lines and the path of its log, `~/formchem/Logs/formchem-engine.log`. See [Troubleshooting](#troubleshooting).

**Opening files.** Double-clicking a `.fchem` drawing opens it in FormChem, and double-clicking a `.fcdb` database opens it in the database workspace. FormChem also offers itself in Open With for `.mol`, `.sdf`, `.rxn`, `.cdxml`, `.cdx`, `.smi`, `.pdb`, `.cif`, `.mmcif`, `.jdx` and `.jcamp` files, without taking them over from the program that owns them: structure files open as drawings, PDB and mmCIF files as drawings with their 3D model, and spectra as drawings with the spectrum. While FormChem is running, a file you open from the system goes to the window that is already open and comes to the front; a second copy of the app does not start. `.fchem` and `.fcdb` files show FormChem's document icons in Finder, in Explorer after the `.exe` installer (the `.msi` gives them the app icon), and in Linux file managers after the `.deb` or `.rpm`; an AppImage cannot register file types or icons by itself. `formai://formchem/...` links from the other Form apps open FormChem as well ([Live structures and the library](#live-structures-and-the-library)).

**Quitting.** Closing the last window asks about unsaved drawings, then ends the engine with the app. On Windows the engine is tied to the app so that it ends even if the app is stopped from the Task Manager.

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
- **Recovered drawings**: shown only when FormChem ended before changes were saved ([Saving](#saving)).
- **Unsaved drawings**: shown only when a drawing with unsaved changes is still open in FormChem, but not in this window, for example after you closed its window. Open brings it here.
- **Recent drawings**: the drawings you opened or saved, newest first. See all shows every one.
- **Demos**: five prepared drawings with a preview each: aspirin, aspirin in two steps with its curved-arrow mechanism, the alanine and ibuprofen enantiomers with R and S labels, cholesterol in 3D with three conformers, and benzocaine with its predicted 1H NMR spectrum. Click one to open it as a new drawing; your changes stay in the copy until you save it somewhere. Help > Demos brings you here. Three more demos run in a browser with nothing installed: open `demos/drawing/index.html`, `demos/reactions/index.html` or `demos/3d/index.html` from the source folder.
- **Templates**: 260 whole molecules to start from, in ten categories (starter structures, heterocycles, polycyclic aromatics, amino acids, sugars, nucleobases and nucleosides, common drugs, natural products, reagents and catalysts, solvents), searchable by name, tag or InChIKey; click one to insert it into the open drawing, or into a new one when none is open. The library holds only starter structures and whole, real molecules; groups such as Boc live in the abbreviation library, and glassware is under Insert > Glassware....
- **Databases**: your structure databases ([Databases](#databases)).
- **Trash**: drawings you deleted from Home wait here until you restore them or delete them for good.
- **Agents**: how to connect Claude Code, Codex, Cursor, Antigravity or Grok ([Agents](#agents)).
- **Local only**: a reminder that your drawings stay on this computer. Preferences opens below it.

The rail folds to icons with the handle on its edge.

## Drawing

A drawing opens with the tool rail on the left, the page in the middle and, when you open it, the Analysis panel on the right. The title bar carries the menus, the drawing's name with a dot while it has unsaved changes, Undo and Redo, Preferences, the panel buttons and Export. The status bar shows whether the engine is ready and the formula of what is drawn. Every gesture, hover key or command is one undo step (`Mod+Z`; Redo is `Shift+Mod+Z` or `Mod+Y`).

### Tools

Press a tool's letter with the pointer away from atoms and bonds, or click it on the rail; `Shift` with the letter steps to the next tool in that group, and holding or right-clicking a rail button opens its flyout.

| Key | Tool | What it does |
| --- | --- | --- |
| `V`, `L` | Selection, Lasso | select, move, rotate (the round handle) and scale (the corner handles) |
| `B` | Bonds | single, double, triple, quadruple, wedge, hashed wedge, hollow wedge, plain hashed, wavy, bold, dashed, dative, crossed double, aromatic; a click grows a bond until the atom is full, and a double-click on a bond cycles single, double, triple |
| `C` | Chain | drag out a zig-zag chain; type digits while dragging to set its length |
| `R` | Rings | benzene, cyclopentadiene, rings of 3 to 8 and two chairs; click a bond to fuse, an atom for a spiro ring, drag from an atom to turn the ring, `Mod`+click for benzene with a circle, `Shift`+click to swap a ring's Kekule form. The Template tool sits in this group: pick a template and click an atom to attach it or a bond to fuse it |
| `A` | Atom Label | type a label: elements, charges, abbreviations such as OMe or CO2H |
| `T` | Text | text blocks, and tables, TLC plates, images and captions in its flyout |
| `W`, `P`, `K`, `G`, `O` | Arrows, Symbols, Brackets, Shapes, Orbitals | the annotation tools ([Annotations](../.docs/wiki/Annotations.md)) |
| `E` | Eraser | click or drag across what to remove |
| `H`, `Z` | Hand, Zoom | pan (or hold `Space` with any tool); zoom in, `Alt`-click to zoom out |

Zoom with `Mod` and the wheel, or View > Zoom In (`Mod+=`), Zoom Out (`Mod+-`), Zoom to Fit (`Mod+0`) and Actual Size (`Mod+1`). Right-click an atom, a bond or the paper for its own menu.

### Hover keys

Point at an atom or a bond without clicking and press a key: `O`, `N`, `S` and the other element letters change the atom (`L` is chlorine, `Shift+B` bromine, two letters within 600 ms make a two-letter symbol), `1` to `9` grow a carbon chain, `Shift+3` to `Shift+8` a ring, `Alt+B` a phenyl, `+` and `-` the charge, `.` a radical; on a bond `1`, `2`, `3` set the order, `W` and `H` wedge and hash, `C`, `L`, `R` place a double bond. From 0.14.0: `'` shows or hides the atom number, `/` opens Atom Properties (or Bond Properties on a bond), `=` opens the abbreviation picker, and `Enter` with nothing under the pointer reopens the last label at the last atom; while you type two letters a tip shows which element you have so far. While the pointer rests on an atom or bond its hover keys win over the tool letters, and the status bar says so; Help > Keyboard Shortcuts lists the hover keys and every key that clashes. The whole table is on the wiki's [Drawing](../.docs/wiki/Drawing.md#hover-keys) page.

### Drawing with the keyboard

Click the page once (or `Tab` to it) and press `Enter`: a keyboard cursor lands on the first atom, or places a carbon on an empty page. Arrow keys follow bonds; `Enter` then an arrow adds a bond in that direction; every hover key works on the atom or bond under the cursor; the context-menu key or `Shift+F10` opens its menu; `Escape` leaves. View > Focus Structure (`Alt+Mod+A`) does the same from anywhere and speaks each step ([Accessibility](#accessibility)).

### Structures without drawing

Insert > Structure from SMILES, Structure from Name ([Names](#names)), Biopolymer from HELM ([HELM](#helm)), Template... (the 260 molecules) and Glassware...; the periodic table picker (Structure > Atoms > Periodic Table..., `Shift+Mod+E`) sets the atom tool's element and keeps your recent elements; Paste of any structure text ([The clipboard](#the-clipboard)); File > Open or File > Import... for chemistry files ([Formats](#formats)).

### Tidy and arrange

Structure > Clean Up Structure (`Shift+Mod+K`) tidies bond lengths and angles near what you drew, and Lay Out Structure draws it afresh with FormChem's layout, which tries several layouts and keeps the one with the fewest touching labels and crossing bonds; afterwards a note says whether any new overlap appeared. Structure > Join Atoms (`Shift+Mod+J`) merges two selected atoms of different structures, and Fixed Bond Length and Flip Keeps Wedges are switches there. Arrange has the stacking order (`Mod+]`, `Mod+[`, with `Shift` for front and back), align, distribute, Rotate (90 degrees either way, or by an angle), Group (`Mod+G`), Ungroup (`Shift+Mod+G`) and Integral Group, Renumber Compounds, and Scale... with Scale Up 10% (`Alt+Mod+=`) and Scale Down 10% (`Alt+Mod+-`) to make structures larger or smaller on the sheet. Edit has Duplicate (`Mod+D`), Find (`Mod+F`, `F3`, `Shift+F3`) and Replace (`Alt+Mod+F`). With the selection tool a second click on a group selects inside it and `Escape` goes back up, a triple-click selects the whole group or reaction scheme, `Alt`+click on an atom sets the point a rotation turns about, `Shift` rotates freely, and the arrow keys nudge 1 pt (`Alt` 10 pt, `Shift` 0.1 pt). View > Smart Guides lines up shapes and text as you drag them.

### The page, grids and styles

The page is dark by default (View > Dark Page); exports, printing and copies always keep the real colours. View > Grid picks lines, dots, crosses, isometric or hexagonal grids and Grid Settings...; the grid starts hidden. Snap to Grid snaps shapes, arrows and text, and atoms too when Snap Atoms to Grid is also on (hold `Alt` to place freely). View > Show Rulers adds rulers and guides. New drawings take their style from Preferences > Drawing: Journal standard (1996), Journal variant B, Large screen or New document, with your own bond length, line widths and label size on top.

Format > Document Style... shows the drawing's nine style values in the unit you choose, with terminal methyls as Me, the allene dot, vertical labels and the circle options. Apply to Document rescales every structure about its own centre to the style's bond length; Apply to Selection gives just the selection a different style; Export Style... and Import Style... carry a style as a `.fcstyle` file. Format also has Object Style... (stroke, fill, gradient, opacity, shadow, orbital fill and phase), Colour... (the emphasis red first), Text (bold `Mod+B`, italic `Mod+I`, underline `Mod+U`, subscript, superscript, normal, formula, alignment and Line Spacing...) and Label Position. Texts and captions open in the formatted editor, where those keys work on the selected characters; `Enter` finishes and `Shift+Enter` starts a new line.

**Pages.** A drawing can have several pages, shown as tabs in the strip under the canvas: View > Pages and the strip's menu add, duplicate, delete and move pages, and `Mod+PageDown` and `Mod+PageUp` step through them. File > Page Setup... sets the size and orientation of one page or all, poster tiles, an auto-grow canvas, the margins and a header and footer with `{page}`, `{pages}`, `{file}` and `{date}`; Fit Page to Drawing shrinks a page to the drawing plus its margin. Tables are edited on the canvas (`Tab` to the next cell; auto-grow adds rows), and TLC spots drag, duplicate with `Alt`, resize with `Shift` and delete, with lane labels and Rf values kept. More on the wiki's [Drawing](../.docs/wiki/Drawing.md) and [Grid and Page](../.docs/wiki/Grid-and-Page.md) pages.

### Saving

File > Save (`Mod+S`) writes a `.fchem` drawing; a new drawing asks for a name. Save As (`Shift+Mod+S`) and Save a Copy work as usual. Closing the last window, quitting and Restart and update ask about each drawing with unsaved changes: Save, Don't Save or Cancel. While a drawing has unsaved changes the engine keeps a recovery copy in the `Autosave` folder, first a few seconds after the first change and then every 60 seconds (Preferences > General), and every save is also kept in `Versions` (the last 20 per file). When FormChem ends before you save, Home lists the copies under Recovered drawings the next time, each with Open and Discard; opening the file itself asks whether you want the saved file or the recovered copy. The format is specified in [FORMAT.md](FORMAT.md).

## Reactions

Draw the reactants, a reaction arrow (`W`, or Reaction > Add Reaction Arrow) and the products, with plus signs (`P`) between structures and reagents or conditions above and below the arrow, as structures or text. Several arrows in a row make a multi-step scheme. Or paste a reaction: Reaction > Insert Reaction from Clipboard reads reaction SMILES, RXN and RD.

- **Perceive Reactions** reads every arrow on the page into steps with reactants, products, reagents and conditions. Running it again changes nothing that did not move. When it reads a role wrongly, select the objects and use **Set Reaction Roles...**; roles you set by hand are kept.
- **Map Atoms** numbers each reactant atom with the product atom it becomes and marks the bonds that break, form or change; Clear Atom Mapping removes them.
- **Check Balance...** and **Balance Reaction** compare the atoms on both sides and suggest coefficients.
- **Space Reaction** puts a scheme on one line with even gaps and its arrows stretched to their conditions; on a page too narrow it wraps onto the next row with a dog-leg line (or, with Space Reaction, Repeat Structure at Wraps, by repeating the structure). Conditions and reagents move with their arrow and stay centred while you drag an arrow end; **Fit Arrows to Conditions** stretches arrows by themselves, and Perceive Reactions does it too. **Conditions as Footnotes** letters each step (a), (b) and moves its conditions into one footnote under the scheme.
- **Set Atom Map Number...** numbers the selected atoms by hand, and **Reacting Centre** marks a bond as formed, broken, changed in order or stereo, or unchanged. The canvas draws those marks, coefficients before their species, and a badge on the arrow: a green tick when the step is balanced and fully mapped, amber with the mapped count otherwise.
- **Stoichiometry Panel** (Reaction or View) opens a grid under the page: type a mass, volume with density, concentration, equivalents or purity for each reactant, the scale in mmol and the isolated mass, and it works out the moles, the limiting reagent, the theoretical yield and the yield. For 65 common solvents and reagents the density comes from FormChem's table when you leave it empty. Copy the grid as text or save it as CSV. Insert Stoichiometry Table puts it on the page as a table.
- **Copy and export**: reaction SMILES, RXN (V2000 or V3000) and the other reaction forms are under Reaction's Copy and Export submenus.
- **Annotations**: fifteen arrow kinds, including curved electron-pushing arrows anchored to atoms and bonds, plus brackets, shapes, tables, TLC plates, orbitals and captions ([Annotations](../.docs/wiki/Annotations.md)).

The wiki's [Reactions](../.docs/wiki/Reactions.md) page covers each command, and [REACTIONS.md](REACTIONS.md) the engine side.

## Stereochemistry and queries

View > Show Stereochemistry labels stereocentres (R), (S), (r), (s) and double bonds (E), (Z) by the CIP rules, and from 0.14.0 atropisomer and allene axes (M), (P) from their wedges. Structure > Assign Wedges redraws wedges the way the chemistry reads them. Enhanced stereo groups (abs, AND, OR) and the chiral flag are set from the Structure menu or an atom's right-click menu, and View > Show Enhanced Stereo Groups shows them under the labels.

Abbreviations such as OMe, Boc or Ph (a library of 221 with amino acid residues, nucleobases and ligands) contract and expand without losing an atom (Structure > Expand Abbreviation and Contract Abbreviation...). Typed condensed labels such as CH2CH2OH, HOCH2, (CH2)3CH3 or C(O)NHMe become chemistry too, and a molecular formula typed on an atom stays text with a note. Structure > Define Abbreviation... adds your own from a selection or SMILES, and Window > Abbreviation Library... browses, previews and removes them. Query structures use atom lists (Structure > Atom List...), generic atoms (A, Q, X, M), query bonds and R-groups (Define R-Group..., Enumerate R-Groups...), drawn as purple tags; Edit > Find Substructure... searches the page by selection or SMARTS. See the wiki's [Stereo and Queries](../.docs/wiki/Stereo-and-Queries.md) page and [ANALYSIS.md](ANALYSIS.md).

## Analysis

The Analysis panel (the Analysis button in the title bar, View > Analysis Panel or Analysis > Show Analysis) follows the selection, or the whole page when nothing is selected:

- **Name**: the common and systematic names, each with how it was found ([Names](#names)).
- **Properties**: formula, molecular weight (CIAAW 2024 standard atomic weights), exact mass, m/z, elemental analysis, cLogP, tPSA, molar refractivity, H-bond donors and acceptors, rotatable bonds, the rule of five, Veber and Ghose, and the InChIKey with a note on what InChI cannot tell apart. A structure with repeat-unit brackets shows its polymer formula, such as (C2H4)n. Hover a row to read its method; every number names where it comes from.
- **Elemental analysis: found**: type the values you measured; each shows its difference from the calculated value, flagged when it is over 0.4.
- **Isotope pattern**: the pattern as sticks, the monoisotopic mass and the m/z of [M+H]+, [M+Na]+, [M+K]+, [M+NH4]+, [M-H]-, [M+Cl]- and [M+HCOO]-.
- **Predicted spectra**: 1H and 13C peak tables in journal style (13C with its DEPT-135 phase) with a solvent choice that adds only the solvent's residual and water peaks and a journal line to copy, characteristic IR bands by functional group, and indicative EI fragment ions with their neutral losses.

The panel's Copy buttons, and Analysis > Copy Analysis, put the values with their methods on the clipboard as text. Structure > Check Structure opens a panel of errors, warnings and notes with a code each; click a row to select its atoms, or Fix to repair wedges, abbreviations and a pentavalent nitrogen (drawn charge-separated). Structure > Standardise... cleans salts, charges, functional groups and tautomers with a preview. The rows and methods are listed on the wiki's [Analysis](../.docs/wiki/Analysis.md) page.

## Formats

File > Open (`.fchem` and the files below) opens a file as a new drawing; dropping a file on Home does the same. File > Import... adds a file's contents to the drawing you have open instead, in free space beside what is there.

| Kind | Files |
| --- | --- |
| Structures | MDL molfile V2000 and V3000 (`.mol`), SD (`.sdf`, up to 1000 records on opening), SMILES and CXSMILES (`.smi`), SMARTS, InChI, CML, CDXML and CDX |
| Reactions | RXN, RD (`.rdf`), reaction SMILES, CML schemes; a reaction opens as a drawn scheme |
| Pictures | SVG, PNG, PDF and EPS files that FormChem exported open again as the drawing inside them |
| Sequences | FASTA (`.fasta`, `.fa`, or pasted) opens as peptide, DNA or RNA structures |
| 3D | PDB and mmCIF open as a 3D object; SD and molfiles with 3D coordinates keep them as a conformer ([3D](#3d)) |
| Spectra | JCAMP-DX (`.jdx`, `.dx`, `.jcamp`) opens as a spectrum object ([NMR and spectra](#nmr-and-spectra)) |

A file from another program opens as a new, unsaved drawing. When something was lost or changed on the way in (fonts approximated, a record that could not be read, stereo of unknown configuration), a note says so with Details. The file on disk never changes. Every format, what it keeps and what it loses is in [FORMATS.md](FORMATS.md).

## Export and printing

File > Export (also the Export button in the title bar) writes pictures and chemistry files:

- **Pictures**: PNG (72 to 1200 dpi, or one-bit line art), TIFF, JPEG, WebP, SVG (labels as text, with embedded subsets of the Arimo and Tinos label fonts, or as outlines), PDF, PDF/A-2b for archives, and EPS, for the whole page, the selection or each structure as its own file, with a transparent (the default) or white background, at a scale and margin you choose. Export Picture... opens the dialog with every choice; Preferences > Files sets the default resolution and background. TIFF, JPEG and WebP cannot carry the drawing, and PDF/A leaves it out.
- **The drawing inside**: with "Keep the editable drawing inside the file" on (the default), the picture carries the drawing, so File > Open or Paste on the picture gives you the drawing back to edit.
- **Chemistry files**: Export as CDXML..., Molfile... and SMILES..., and every format above through the reaction and 3D menus, agents and the command line. Each export says what the format could not keep, for example enhanced stereo in SMILES or text in a molfile.

Pictures are drawn from the drawing, never from the screen: the dark page, the grid and the selection never show in them. In the desktop app every export shows the system's save dialog; in a browser the file downloads.

File > Print... (`Mod+P`) opens the Print dialog: paper (the page's own size, Letter or A4), scale (fit, 100 percent or your own), tiling across several sheets with crop marks, and a preview; the page's header and footer are printed with it. It prints the current page, or only the selection when there is one. More on the wiki's [Formats and Export](../.docs/wiki/Formats-and-Export.md) page.

## The clipboard

Edit > Copy (`Mod+C`) puts the selection (or the whole page when nothing is selected) on the clipboard as a FormChem drawing, SMILES or reaction SMILES text and PNG and SVG pictures that carry the drawing, plus a molfile for other chemistry programs, as far as the system allows, so a word processor gets a picture, a text editor gets SMILES and FormChem gets the drawing back. Edit > Copy As picks one form: SMILES, CXSMILES, Molfile, InChI, InChIKey, SMARTS, HELM, SVG, PNG, a live structure or CDXML. Edit > Copy Name copies the structure's name.

Edit > Paste (`Mod+V`) reads all of these back, and molfile, SDF, RXN, InChI, CDXML and CML text, a chemical name, or a picture; plain text that is none of these becomes a text object. Paste Special... (`Shift+Mod+V`) lets you choose the form. Cut (`Mod+X`) copies and deletes in one undo step. What each system's clipboard can carry is on the wiki's [Clipboard](../.docs/wiki/Clipboard.md) page.

## Names

FormChem reads and writes chemical names on your computer, with no lookup service.

- **Insert > Structure from Name...** reads a name as you type and shows the structure, the confidence (High, Medium with a note on what was assumed, or Not read with the reason) and the method: the dictionary of 629 common names (aspirin, THF, L-alanine, Taxol) or the systematic IUPAC parser ((2R)-butan-2-ol, ethyl propanoate). Enter draws it. Pasting a name onto the page does the same.
- **The Name section** of the Analysis panel names what you drew: a common name from the dictionary, and a systematic name only when that name reads back to the same structure. Edit > Copy Name copies it.
- Preferences > Network > Look up names online is off by default; it would send the name you type to a public compound database.

The coverage, the refusals and the engine are in [NAMES.md](NAMES.md) and the wiki's [Names](../.docs/wiki/Names.md) page.

## NMR and spectra

**Measured spectra.** File > Open a JCAMP-DX file (IR, Raman, UV-Vis, MS or 1D NMR, every compression form) for a new drawing with one spectrum per block, or Insert > Spectrum from File... to add it to the open drawing. The file is kept byte for byte inside the drawing. Double-click a spectrum (or Analysis > Spectrum > Edit Spectrum...) for the Spectrum editor: zoom and pan, pick peaks, integrate, switch transmittance and absorbance, and export a fresh JCAMP-DX file, CSV or the original. Select a peak, integral or multiplet and press Link to Atoms, then click its atoms; afterwards hovering an atom lights its peaks and hovering a peak lights its atoms.

**Predicted NMR.** Select a structure and choose Analysis > Predict 1H NMR Spectrum or Predict 13C NMR Spectrum. The spectrum lands beside the structure, titled with the method, version and frequency, with multiplets, J values and integrals linked to the atoms. The method is FormChem's own increment scheme (no shift database); on molecules it was not tuned on it is off by 0.09 ppm on average for 1H and 1.1 ppm for 13C, and each shift carries a confidence and an uncertainty. Edit the structure and Analysis > Refresh Predicted Spectrum brings the peaks up to date.

The wiki's [Spectra and NMR](../.docs/wiki/Spectra-and-NMR.md) page has the editor's tools, and [SPECTRA.md](SPECTRA.md) the file support and the prediction method.

## 3D

Select a structure and choose 3D > 3D View (`Mod+3`): a panel floats over the drawing, follows the selection and can be moved and resized. Press Build 3D (or 3D > Build 3D from 2D): FormChem embeds the structure keeping every wedge and double bond as drawn, minimises it with MMFF94, and checks each stereocentre from the 3D model (Taxol keeps 11 of 11).

| In the panel | What it does |
| --- | --- |
| Wire, Stick, Ball and Stick, Space Filling, Cartoon | the style (Cartoon for proteins); Preferences > 3D sets the default |
| Surface list, ESP | van der Waals, solvent accessible and solvent excluded surfaces, coloured by charge with ESP |
| Minimise and the force field list | MMFF94, MMFF94s or UFF, with the energy before and after |
| Conformers... | a conformer search within an energy window, with energies and populations; click one to show it |
| Scan... | a relaxed dihedral scan with the energy plot, its minimum and barrier |
| Measure | click two, three or four atoms for a distance, angle or dihedral |
| Download | PNG, transparent PNG or glTF |

From 0.14.0 the panel's side column has tabs. **Conformers** has the table (kcal or kJ, temperature, RMSD, a dihedral, play, export of the ticked rows); the search takes a seed, threads and up to 5000 and can be cancelled. **Measure** keeps live measurements and a slider that turns a bond (ring bonds are refused). **Energy** minimises only what you selected in 2D, with fixed atoms and constraints, and splits the energy into force-field terms. **Surface** gives areas and volumes with a solvent probe. **Model** has colour schemes, trace and ribbon, labels, hydrogen bonds, the binding site, model frames, alternate locations and assemblies. A live link rebuilds 3D after you edit in 2D; 3D > Repair Hydrogens in 3D fixes hydrogens without moving heavy atoms; 3D > Open from PDB by ID... downloads an entry after asking; small-molecule CIF files open packed with their symmetry. PNG exports take any size, and stereo pairs.

3D > Insert 3D View places a 3D view on the page that keeps its angle and style. 3D > 3D Structure File... (also in Insert, or File > Open) opens PDB and mmCIF files as a protein in cartoon with the ligand in focus and waters hidden; 3D > Extract Ligand... turns a ligand into a structure you can edit. 3D > Export 3D Structure... writes MOL, SD, PDB or XYZ with every hydrogen. Every energy names its force field and version. The spin button turns the model and stops when your system asks for reduced motion. See the wiki's [3D](../.docs/wiki/3D.md) page and [3D.md](3D.md); xtb and CREST are under [xtb and CREST](#xtb-and-crest).

## Databases

A structure database is one `.fcdb` file, an SQLite file that any SQLite browser can open; copying the file copies its records, fields, files, hit lists, saved queries, forms and notebook. File > New Database... makes one in the `Databases` folder of the data folder unless you choose a place, File > Open Database... opens one, and File > Databases (`Shift+Mod+D`) shows and hides the workspace.

- **Views**: Table, Gallery, Form, Plot and Notebook (Database > View As), sharing one selection. The table sorts, resizes, hides and freezes columns, edits a field in place and pages records in as you scroll, so 10,000 records scroll without a stall.
- **Fields**: Database > Fields... adds text, numbers with units, dates, yes or no, choices, structures, files, links to other records and computed descriptors that name their method.
- **Adding**: Structure > Add to Database registers what you drew. Database > Database Settings... decides what counts as a duplicate (stereo matched or ignored, salts stripped or kept), and a duplicate offers Open Existing, Add as New Batch or Add Anyway.
- **Searching**: the search bar takes names, ids, formulas such as `C6-8N1` and SMILES; Structure beside it searches with your drawing (exact, substructure or Tanimoto similarity with scores). Database > Advanced Search... combines terms in All of, Any of and None of groups. Every search becomes a hit list in the left column that you can keep, export or combine (Combine Hit Lists...); Save Query... keeps a query in a folder.
- **Import and export**: Database > Import Records... reads SD, RD, SMILES, CSV and TSV with a column mapping, a Check for the counts and a report of every bad record; Export Records... writes SD, SMILES or CSV, of everything or a hit list.

The full guide is [DATABASES.md](DATABASES.md), and the file is specified in [DATABASE.md](DATABASE.md). `./formchem db` does the same without the window ([The command line](#the-command-line)).

## The notebook

Every database holds a lab notebook. Database > Notebook > New Notebook Entry... starts an entry with a title, a date, your name and a template (Blank, Reaction, Analysis or Purification). Draw the reaction in a drawing and press New Scheme from Drawing: the stoichiometry fills in from the scheme and names its method. Write the procedure and observations (blank lines, `- ` bullets, `**bold**` and `*italic*`), add products with their sample id, mass, yield and purity and link each to its record, tag the entry, and attach files (up to 50 MB each, with their SHA-256).

Sign Notebook Entry... records your name, the time and a SHA-256 hash of the content and keeps that version; a later change marks the entry "Modified after signing" and the signed version stays readable. Export Notebook Entry... writes a self-contained HTML page or JSON with the hashes. The notebook view finds entries by words and by a substructure of their scheme. Agents can add and find entries but never sign them. See the wiki's [Lab Notebook](../.docs/wiki/Lab-Notebook.md) page.

## Live structures and the library

**The Structure Library** (Window > Structure Library..., or Insert) holds Favourites, Recent, Templates and Live structures in a plain folder of SVG, PNG and molfiles, `~/formchem/Library`, which every Form app reads without FormChem running. Structure > Star Structure adds the selection to Favourites, File > Save as Template to Library... adds a template, and the library inserts, opens or copies any item.

**Live structures.** Edit > Copy As > Copy as Live Structure (or the same button in the library) puts a structure on the clipboard as a picture with the FormChem drawing inside, for FormDeck, FormTxt or form.md. The other app opens it in FormChem again with a `formai://formchem/edit` link or `./formchem edit-live`; when you save, FormChem writes the new picture back to the library with a higher revision and the other app picks it up. No path is asked.

**Files changed on disk.** When a drawing's file changes outside FormChem, a bar offers Reload or Keep Mine. Saving before you answer asks whether to save anyway, reload or save under another name, and the version you write over is kept in `Versions`.

[LIVE-STRUCTURES.md](LIVE-STRUCTURES.md) is the guide, and [LIVE_STRUCTURES.md](LIVE_STRUCTURES.md) the contract for sibling apps.

## Accessibility

Everything can be drawn and read from the keyboard. View > Focus Structure (`Alt+Mod+A`) puts the focus ring on the drawing: `Tab` and `Shift+Tab` walk the atoms in reading order, an arrow moves to the bonded atom in that direction, `Mod` or `Alt` with an arrow moves to the bond, `Space` selects, `Enter` then an arrow draws a new bond, and the hover keys change the focused atom or bond. View > Next Atom and Previous Atom are `Alt+Mod+]` and `Alt+Mod+[`.

Each move is spoken through your screen reader ("Oxygen. 1 hydrogen. Single bond to Carbon. Not in a ring. Atom 3 of 3."). View > Describe Structure (`Alt+Mod+S`) speaks and shows the formula, name, charge, ring systems, functional groups and stereocentres, each with its method, with a Copy button.

Element colours (Preferences > Interface, or View > Element Colours) are Standard, High contrast (every element at 7:1 or more on white) or Colour-blind safe (the Okabe-Ito colours); they apply to the canvas, pictures and copies when Colour atoms by element is on. Dialog controls show a 2 pixel keyboard outline, and swatches and tool buttons are at least 24 pixels. On many European Windows keyboards `Ctrl+Alt` is AltGr, so use the View menu or Find a Command for Next Atom and Previous Atom there. See [ACCESSIBILITY.md](ACCESSIBILITY.md).

## HELM

Insert > Biopolymer from HELM... reads a peptide or nucleic acid written in HELM as you type, showing the structure, the number of monomers, the formula and masses with their method, or the character where reading stopped. Try `PEPTIDE1{G.G}$$$$` (glycylglycine) or `RNA1{R(A)P.R(U)}$$$$`. Disulfides, lactam bridges and rings are read; mixtures, BLOBs and repeat ranges are refused with the reason. Edit > Copy As > Copy as HELM writes a drawn peptide or nucleic acid back to HELM, only when that HELM reads back to the same structure. FormChem's 55 monomers are written from textbook structures: the 20 amino acids and their D forms, common unnatural residues, caps, ribose, deoxyribose, phosphate and the five bases. See [HELM.md](HELM.md).

## xtb and CREST

FormChem runs the tight-binding programs xtb and CREST when you have installed them; it never includes or downloads them (they are LGPL-3.0 programs from the Grimme group, at github.com/grimme-lab/xtb and github.com/crest-lab/crest, or conda-forge). Preferences > 3D > Tight-Binding Programs shows the version and path FormChem found for each, takes a path when a program is not on your PATH, and sets the threads per job.

- **3D > Optimise with xtb...**: GFN2-xTB or GFN-FF, the charge, unpaired electrons, an ALPB solvent or the gas phase, and an optimisation or a single point. The result becomes the structure's conformer, with the energy in hartree and kcal/mol, the HOMO-LUMO gap and a label naming the program, its version, the method and the solvent.
- **3D > Conformer Search with CREST...**: the same settings plus the energy window and how many conformers to keep. Conformers whose stereo no longer matches the drawing are left out and counted.

Each run is one undo step. xtb and CREST were checked with stand-in programs only; see the wiki's [3D](../.docs/wiki/3D.md#xtb-and-crest) page.

## Agents

Claude Code, Codex, Cursor, Antigravity, Grok or any MCP client can work in the window you have open, through FormChem's MCP server: 104 tools that make and open drawings, set up pages, space reaction schemes, draw from SMILES, molfiles, reaction SMILES, names and HELM, edit atom by atom, read structures back, render what you see, predict NMR, work on spectra, build in 3D, run xtb and CREST, search and fill databases, add notebook entries, keep the structure library, convert files and run every menu command.

**Connecting.** From the source folder:

```sh
./formchem agents install   # .mcp.json (Claude Code), .codex/config.toml, .cursor/mcp.json and Antigravity's
                            # ~/.gemini/config/mcp_config.json, here and in the folder you ran it from, plus the skills
./formchem agents token     # the token for the HTTP endpoint (Authorization: Bearer <token>)
./formchem mcp              # the MCP server over stdio, for Claude Desktop and other clients
./formchem claude           # Claude Code in this terminal with FormChem's tools attached
```

The HTTP endpoint is `http://127.0.0.1:8220/mcp` (the desktop app's own port when you use the app) and needs the agent token; stdio needs none. Window > Agents and MCP... shows the setup lines with the token filled in, for any other client. The `.mcp.json` files hold the token, so keep them out of version control. Restart the agent and ask, for example, "Draw aspirin in FormChem and check it."

**Asking you first.** Reading is always allowed. The first time an outside agent wants to change something, the window asks: Deny, Allow once, or Always allow all outside agents; Preferences > Plugins > Outside Agents turns the permission off again, and only the window can change it. While an agent edits, the title bar shows its name with a Stop button. Every call is one undo step labelled with the tool, and Window > Agent Activity lists every call with undo for the latest one.

**In the window.** View > Terminal and Claude Code (`` Mod+` ``) opens the dock with terminals and a Claude Code tab (`` Shift+Mod+` ``); View > Chat with Claude (`Alt+Mod+J`) opens the chat panel; Preferences > Plugins finds the Claude Code, Codex, Cursor, Antigravity and Grok programs or takes their paths.

Every tool with its arguments and results is in [AGENTS.md](AGENTS.md); the wiki's [Agents](../.docs/wiki/Agents.md) and [Agent Activity](../.docs/wiki/Agent-Activity.md) pages cover the configs and the panel.

## Extensions

FormChem hosts Form extensions (Form Extension Contract, API 1). FormPortal installs them and form.ext runs them from a folder while you make them; FormChem picks them up within 2 seconds. They appear in the Extensions menu (between Window and Help), the Extensions panel beside the Analysis panel, and Find a Command. Each runs in a sandboxed frame and asks once, listing its permissions, before it reads or changes a drawing, opens or saves files or reaches the internet; a new version that asks for more is asked again. Extensions > Manage in FormPortal (also in Preferences > Plugins) opens FormPortal. A refused extension shows its reason in the panel. For authors: [EXTENSIONS.md](EXTENSIONS.md).

## Preferences

File > Preferences... (`Mod+,`, or the gear in the title bar) opens a dialog with a rail of sections. Move it by its top bar; it opens where you left it.

| Section | What it sets |
| --- | --- |
| General | save drawings automatically, and how often (10 to 3600 seconds, 60 by default); Reset All Preferences... |
| Interface | theme and accent (shared with the other Form apps on this device), the dark page, element colours, language (26) and density; on macOS, whether the menus sit in the window or the system menu bar |
| Drawing | the default style, bond length, line and bold widths, label size; whether labels and text scale with structures; colour atoms by element and carbon labels; the default grid, its spacing, major lines, strength and snapping |
| Chemistry | valence warnings, implicit hydrogens, stereo labels, aromatic rings as alternating bonds or a circle, and expanding abbreviations on paste |
| 3D | the default display, force field (MMFF94 or UFF) and quality; the xtb and CREST programs and threads |
| Files | the default export resolution, keeping the editable drawing in exported pictures, a transparent background |
| Network | what may leave this computer, each off by default: looking up names online, checking for updates at start, fetching optional tools |
| Plugins | outside agents' permission, Show agent dock tour again, Manage Extensions, the Claude Code program and folder, the Codex, Cursor, Antigravity and Grok programs, and the update check |

## The command line

The `./formchem` dispatcher in the source folder (`formchem.bat` on Windows) runs FormChem's tools without the window:

| Command | What it does |
| --- | --- |
| `./formchem convert IN OUT` | converts a structure file between SD, SMILES, CXSMILES, InChI, molfile, RXN, CML, CDXML, CDX and `.fchem`, with optional standardising (`--standardise`) and a report of every record that failed (`--errors FILE`) |
| `./formchem batch DIR --to FMT` | converts every structure file in a folder, with `formchem-batch-report.csv` |
| `./formchem descriptors IN --csv OUT` | calculated properties of every record as CSV, each column naming its method |
| `./formchem render IN --out DIR` | one picture per record in the journal style (SVG, or PNG at 300 dpi) |
| `./formchem db create`, `info`, `import`, `search`, `export` | structure databases without the window |
| `./formchem edit-live ID` | opens a live structure from the library in the running FormChem |
| `./formchem cli list`, `describe`, `run` | the window's command catalogue; `run` needs the window open and asks there |
| `./formchem doctor`, `install`, `build`, `serve`, `desktop dev`, `desktop build` | checks, installs and builds |

`./formchem help` lists everything. A run never stops on a bad record; it exits 1 only when nothing was written. Speeds, formats and exit codes are in [CLI.md](CLI.md).

## Where files live

Everything FormChem keeps is in one data folder: `~/formchem` (on Windows `%USERPROFILE%\formchem`), or the folder `FORMCHEM_DATA_DIR` names. The desktop app and `./formchem` from the source folder use the same one, so only one of them can run on it at a time.

| In the data folder | What it holds |
| --- | --- |
| `Drawings/` | drawings saved without a chosen place |
| `Autosave/`, `Versions/` | recovery copies of unsaved drawings, and the last 20 saved versions of each drawing |
| `Imports/` | copies of files a browser window opened, so the engine can read them |
| `Databases/` | new `.fcdb` databases (and a `.lock` beside each open one) |
| `Library/` | the shared structure library: `library.json` and `items/` with an SVG, PNG and molfile per item |
| `templates/` | templates you saved |
| `Logs/` | `formchem-engine.log` (rotated at 1 MB, three kept) and, when the engine runs without a console (the Windows app), `formchem-engine-errors.log` |
| `Agent log/` | every agent call, for Agent Activity |
| `Agent/`, `Chat/` | the folder Claude Code starts in, and the chat panel's conversations |
| `settings.json` | the engine's preferences |
| `library.json` | Home's recent drawings and lists |
| `abbreviations.json` | abbreviations you added |
| `agent-token` | the token for the HTTP MCP endpoint |
| `commands-catalogue.json` | the window's command list, for `./formchem cli` and agents |
| `engine.json`, `engine.lock` | the running engine's address, and the lock that keeps a second engine off the folder |

Choices that belong to one window (the dark page, the grid, panel positions) are kept in the window's own storage. The theme and accent are shared with the other Form apps on the device. Extensions live in FormPortal's folder ([EXTENSIONS.md](EXTENSIONS.md#running-an-extension)).

## Troubleshooting

**The desktop app says it could not start.** The message names the reason and the log, `~/formchem/Logs/formchem-engine.log`:

- *its engine program is missing*: install the app again.
- *another copy of its engine holds its data folder*: another FormChem (the app, or `./formchem` from the source folder) is running on the same data folder. Quit it, or give one of them its own folder with `FORMCHEM_DATA_DIR`. An engine left running without its app is stopped by the next start.
- *it waited 90 seconds*, or *its engine stopped with code ...*: read the last lines in the message and the log, then run `./formchem doctor` if you have the source folder, and report it with Help > Report an Issue....

**The window stays blank or says the engine is not ready.** In the browser, check that `./formchem` is still running in its terminal. The engine accepts one browser window per run: for a second one, stop and start it again.

**A port is in use.** `./formchem doctor` says which. Set `FORMCHEM_PORT` for the engine; the window's port 5220 is fixed while developing.

**An agent cannot connect, or says no window is open.** Start FormChem first. After an update, run `./formchem agents install` again so the configs carry the current token (`./formchem agents token` prints it). An agent that changes nothing may have been denied: Preferences > Plugins > Outside Agents.

**The 3D View stays empty.** It needs WebGL. In a browser, turn on hardware acceleration; on Linux, install your GPU's Mesa drivers.

**Optimise with xtb says the program was not found.** Preferences > 3D > Tight-Binding Programs shows whether xtb and CREST were found; give their paths there.

**A database opens read-only.** Another FormChem has it open (a `.lock` file sits beside it). Close it there; a lock left by a process that is gone is taken over.

**`.fchem` files do not show FormChem's icon on macOS.** `./build_app` registers the app it built; Finder may need a relaunch (Option+right-click Finder in the Dock, Relaunch).

**Building the app fails.** `./build_app` writes everything to `build_app.log` and stops with the reason. The usual ones: the Xcode Command Line Tools are missing (`xcode-select --install`); Rust came from Homebrew instead of rustup (`brew uninstall rust`, then https://rustup.rs); WebKitGTK 4.1 is missing on Linux (the script offers to install it); the Tauri CLI and the `tauri` crate differ in major.minor; `THIRD-PARTY-NOTICES.txt` is missing (`python3 setup/notices.py`). `./formchem desktop check` checks the toolchain without building.

**Something else.** Help > System Info shows the versions and folders; Help > Report an Issue... opens the issue page. Preferences > General > Reset All Preferences... puts every preference back without touching drawings or the library.

## Keyboard shortcuts

Every command of the window's command registry that has keys, as the running 0.14.0 window lists them (78 of its 422 commands; the registry is `frontend/src/commands/registry.ts`, filled by `app/commands-shell.ts`, `ui/tool-rail.ts` and the other `*-commands.ts` modules). `Mod` is `Cmd` on macOS and `Ctrl` on Windows and Linux; `Alt` is `Option` on macOS. Help > Keyboard Shortcuts (`Mod+/`) shows the same list in the window, with the macOS symbols. The hover keys and the keyboard cursor are in [Drawing](#drawing) and [Accessibility](#accessibility).

| Group | Command | Keys | Id |
| --- | --- | --- | --- |
| File | Home | `Alt+Mod+H` | `home` |
| File | New Drawing | `Mod+N` | `new-document` |
| File | Open... | `Mod+O` | `open` |
| File | Close Drawing | `Mod+W` | `close-document` |
| File | Save | `Mod+S` | `save` |
| File | Save As... | `Shift+Mod+S` | `save-as` |
| File | Print... | `Mod+P` | `print` |
| File | Preferences... | `Mod+,` | `preferences` |
| Edit | Undo | `Mod+Z` | `undo` |
| Edit | Redo | `Shift+Mod+Z`, `Mod+Y` | `redo` |
| Edit | Cut | `Mod+X` | `cut` |
| Edit | Copy | `Mod+C` | `copy` |
| Edit | Paste | `Mod+V` | `paste` |
| Edit | Paste Special... | `Shift+Mod+V` | `paste-special` |
| Edit | Duplicate | `Mod+D` | `duplicate` |
| Edit | Delete | `Delete`, `Backspace` | `delete` |
| Edit | Select All | `Mod+A` | `select-all` |
| Edit | Find... | `Mod+F` | `find` |
| Edit | Find Next | `F3` | `find-next` |
| Edit | Find Previous | `Shift+F3` | `find-previous` |
| Edit | Replace... | `Alt+Mod+F` | `replace` |
| Tools | Switch Between Selection and Last Tool | `Alt+Mod+Tab` | `toggle-select-tool` |
| Text | Bold | `Mod+B` | `text-bold` |
| Text | Italic | `Mod+I` | `text-italic` |
| Text | Underline | `Mod+U` | `text-underline` |
| Structure | Clean Up Structure | `Shift+Mod+K` | `clean-structure` |
| Structure | Join Atoms | `Shift+Mod+J` | `join-atoms` |
| Structure | Periodic Table... | `Shift+Mod+E` | `periodic-table-tool` |
| Page | Next Page | `Mod+PageDown` | `next-page` |
| Page | Previous Page | `Mod+PageUp` | `previous-page` |
| View | Zoom In | `Mod+=` | `zoom-in` |
| View | Zoom Out | `Mod+-` | `zoom-out` |
| View | Zoom to Fit | `Mod+0` | `zoom-fit` |
| View | Actual Size | `Mod+1` | `zoom-100` |
| View | Focus Structure | `Alt+Mod+A` | `a11y-focus-structure` |
| View | Describe Structure | `Alt+Mod+S` | `a11y-describe` |
| View | Next Atom | `Alt+Mod+]` | `a11y-next-atom` |
| View | Previous Atom | `Alt+Mod+[` | `a11y-previous-atom` |
| View | Terminal and Claude Code | `` Mod+` `` | `view-terminal` |
| View | Claude Code | `` Shift+Mod+` `` | `claude-code` |
| View | Chat with Claude | `Alt+Mod+J` | `agent-chat` |
| View | Find a Command... | `Shift+Mod+P` | `command-palette` |
| Arrange | Scale Up 10% | `Alt+Mod+=` | `scale-up` |
| Arrange | Scale Down 10% | `Alt+Mod+-` | `scale-down` |
| Arrange | Bring to Front | `Shift+Mod+]` | `bring-front` |
| Arrange | Bring Forward | `Mod+]` | `bring-forward` |
| Arrange | Send Backward | `Mod+[` | `send-backward` |
| Arrange | Send to Back | `Shift+Mod+[` | `send-back` |
| Arrange | Group | `Mod+G` | `group` |
| Arrange | Ungroup | `Shift+Mod+G` | `ungroup` |
| 3D | 3D View | `Mod+3` | `view-3d` |
| Database | Databases | `Shift+Mod+D` | `show-databases` |
| Help | FormChem Help | `F1` | `help` |
| Help | Keyboard Shortcuts | `Mod+/` | `shortcuts` |
| Tools | Selection | `V` | `tool-select` |
| Tools | Selection: Next Tool | `Shift+V` | `tool-select-next` |
| Tools | Lasso | `L` | `tool:lasso` |
| Tools | Bonds | `B` | `tool-bond` |
| Tools | Bonds: Next Tool | `Shift+B` | `tool-bond-next` |
| Tools | Chain | `C` | `tool-chain` |
| Tools | Rings | `R` | `tool-ring` |
| Tools | Rings: Next Tool | `Shift+R` | `tool-ring-next` |
| Tools | Atom Label | `A` | `tool-atom` |
| Tools | Text | `T` | `tool-text` |
| Tools | Text: Next Tool | `Shift+T` | `tool-text-next` |
| Tools | Arrows | `W` | `tool-arrow` |
| Tools | Arrows: Next Tool | `Shift+W` | `tool-arrow-next` |
| Tools | Symbols | `P` | `tool-symbol` |
| Tools | Symbols: Next Tool | `Shift+P` | `tool-symbol-next` |
| Tools | Brackets | `K` | `tool-bracket` |
| Tools | Brackets: Next Tool | `Shift+K` | `tool-bracket-next` |
| Tools | Orbitals | `O` | `tool-orbital` |
| Tools | Orbitals: Next Tool | `Shift+O` | `tool-orbital-next` |
| Tools | Shapes | `G` | `tool-shape` |
| Tools | Shapes: Next Tool | `Shift+G` | `tool-shape-next` |
| Tools | Eraser | `E` | `tool-eraser` |
| Tools | Hand | `H` | `tool-hand` |
| Tools | Zoom | `Z` | `tool-zoom` |

Tool letters work when the pointer is not on an atom or bond; on one, its hover keys win. Holding `Space` pans with any tool, `Mod` with the wheel zooms, and `Escape` closes a menu or dialog or leaves the keyboard cursor. The arrow keys nudge the selection 1 pt (`Alt` 10 pt, `Shift` 0.1 pt) unless the keyboard cursor is in a structure. `Mod+J` belongs to the terminal dock, so Join Atoms is `Shift+Mod+J`; in a browser tab the browser keeps `Mod+N`, `Mod+W` and `Shift+Mod+J`, which work in the desktop app, and the system may keep `Alt+Mod+Tab`.
