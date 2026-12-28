# Changelog

Versions follow `v*.*.*` with dots. Dates are US Eastern.

## 0.19.1 · 2026-12-25

A fix release: unsaved drawings are no longer lost, typed labels count as the group they name, and files and database imports come through whole.

### Added

- Home lists Recovered drawings after FormChem ended before you saved, each with Open and Discard, and Unsaved drawings that are still open in FormChem but not in this window.
- Export of each structure into a folder asks once when files with the same names are there: Replace, Keep Both or Cancel.

### Changed

- Closing the last window, quitting and Restart and update ask about each drawing with unsaved changes. Before, FormChem ended at once.
- Opening a file that has a newer recovery copy asks which of the two you want. The first copy is written a few seconds after your first change, no longer after a minute.
- Saving asks when another program changed the file, and the version you write over is kept in `Versions`.
- A label FormChem cannot read, such as CHCl3 or Linker, stays as text with a warning and is left out of the formula. Before, its first letter was counted as an element.
- A double bond without E or Z in a SMILES, InChI or name is drawn crossed and stays undefined. Before, it became the E isomer.
- IDs with leading zeros and whole numbers of more than 15 digits are imported as text. `1,5` in a number field is read as 1.5, and `1,200` stays 1200.

### Fixed

- Labels that start with hydrogen or are written the other way round (HO, H2N, HCl, OHC, O2N) count as what they say. Ac, Pr, Np and Ts typed on a bond, or picked from the abbreviation list, give acetyl, propyl, neopentyl and tosyl, not the metals.
- The formula of several structures in the Analysis panel counts what their abbreviations hold.
- A recovery copy was hidden when you opened its file and deleted when you closed it, and two copies of one drawing shared one recovery copy and one set of versions.
- Choosing another language or resetting the preferences removed the open drawings from the window.
- A file opened twice at the same moment became two drawings that wrote over each other, and a change made while a save was finishing had no recovery copy.
- Linux: Save As with a name typed without `.fchem` replaced a drawing of that name without asking.
- Molfiles and SD files with text labels open in other programs and come back with their labels. Ar no longer turns into argon.
- Wavy bonds and wedges come back from V3000, CDXML and CDX files as drawn, 3D molfiles with wedges no longer open as the mirror image, and singlet carbenes stay singlets in molfiles and SD files.
- The export report names radicals, special bonds, wavy bonds, labels and atom map numbers that a format cannot keep.
- SD values that start with a greater-than sign, such as `>98%`, are kept.
- Database import keeps fields that first appear after record 200, reads accented letters, µ and ° from Windows files, and lists values and fields it left out.
- Database search with Match chirality finds E and Z double bonds, and a search inside a drawing no longer takes one for the other.
- Adding structures while an import runs no longer fails now and then. On Windows, a database that is open in another FormChem opens read-only.
- Flip keeps the configuration of centres drawn with hollow wedges, and orbitals turn with it. Fused templates and expanded abbreviations keep the configuration too.
- Joining two structures keeps the stereo groups, data, captions, arrows and reaction roles of the smaller one.
- The stoichiometry panel, its table and the agent tools show the same equivalents. A refreshed table keeps its columns, and a reactant with less than one equivalent counts as the limiting one, so the theoretical yield is right.

## 0.19.0 · 2026-12-25

FormChem starts on Android again, and exports, settings and touch work there. These changes were checked on a computer that imitates Android, not on a phone or tablet.

### Fixed

- Android: FormChem did not start and showed "No module named 'ptyprocess'" ([issue 19](https://github.com/nodemode-dev/formchem/issues/19)).
- Android: exports said they were done but no file arrived. Every export now opens Android's save sheet, and the notice names the file after it was written. Cancelling says nothing.
- Android: the theme, language and panel sizes were forgotten at each start.
- Android: after a while in the background the window stopped following changes. It now catches up when you come back, and an edit made at that moment is not lost.
- Android: a structure database opened read-only after Android had closed the app, integrating a spectrum failed, and an agent could not write a new file.
- Android: menus and table cells no longer close when the keyboard appears, and a label you type stays above it.
- Android: controls in the periodic table, the 3D view, databases, the structure library and the template dialog no longer lie over each other on phones and tablets.
- One window that stopped answering could hold up every change in the others, on every system.

### Added

- Android: when FormChem cannot start, the screen gives the reason and a Try again button.
- Android: Each structure as its own file asks for one folder and puts all the files there.
- Android: molfile and SMILES exports work, made in the window by RDKit.js.
- Android: hold a finger still on the canvas to open its menu.

### Changed

- Android: Save As keeps the drawing in FormChem and then offers Android's save sheet. Save keeps it in FormChem only.
- Android: a tap near an atom, a bond or a handle is enough, and buttons are larger on phones and tablets. A mouse works as before.
- Android: Print is off, as Android gives the window no way to print. Export a PDF and print that.
- Android: the web view that shows FormChem no longer sends usage statistics to Google.

## 0.18.1 · 2026-12-23

A small fix release.

### Fixed

- Right-clicking the window, or an extension's panel in it, no longer opens the browser's menu (Back, Refresh, Save as, Print). Text fields and the terminal keep Cut, Copy and Paste, and FormChem's own right-click menus work as before.

## 0.18.0 · 2026-12-21

FormChem has a safer start on Windows, the agent dock's tour shows once, and agents can reach an installed FormChem with one command.

### Added

- `formchem-engine run mcp` starts FormChem's tools for Claude Desktop and other MCP programs from an installed copy, with no source folder. It lists the tools while FormChem is closed and opens FormChem when a tool needs it. `run mcp --check` prints one line: the version and how many tools there are. From the source folder it is `./formchem run mcp`.
- Preferences, Plugins has Show agent dock tour again.
- The Preferences window can be moved by its top bar and opens where you left it. Up, Down, Home and End move through its sections.
- The Cocoa theme.

### Changed

- The agent dock's tour shows the first time you open the dock and then never again by itself, also when you close the dock in the middle, restart or update. Its button says Skip.
- Opening the Chat settings no longer reads your saved keys from the system's password store. A key is read when its provider is about to be used.
- Home's side panel: double-click its edge, or press Enter on it, to go back to the usual width.
- On Windows the engine is installed as a folder, so it no longer unpacks itself at every start.

### Fixed

- Windows: two ways a start could hang are closed. The engine no longer asks a Windows service (WMI) that may never answer, and nothing it loads or starts can wait on the pipe to its window, which stopped FormWav on one PC. Neither was reported for FormChem.
- The desktop window forgot some of its settings, such as panel sizes, when it started on a different port.
- Preferences reopened at the top with another section marked.

## 0.17.1 · 2026-12-16

A small fix release.

### Fixed

- The Android app builds again: the download of the Python runtime it carries could be turned away by a busy server, which stopped the build. It now tries a second copy of the same file and checks that the file is exactly the expected one.

## 0.17.0 · 2026-12-15

FormChem comes to Android, the Chat talks to the model provider you choose, OpenCode and Ollama join the agent dock beside Grok Build, and on Windows and Linux FormChem draws its own title bar with the menus in it.

### Added

- FormChem for Android, on Android 14 and newer: the same window and engine inside one app, in the desktop layout on a wide window with a mouse, touch-sized on tablets and in one column on phones. It opens FormChem drawings and databases and MOL, SDF, RXN, SMILES, CML, CDX, CDXML, PDB, CIF, mmCIF and JCAMP-DX files shared from other apps, and saves and exports through Android's save sheet. 3D views use WebGL2.
- On Android, the window does the core chemistry itself with RDKit.js, bundled with the app and started the first time it is needed: inserting, pasting, opening and importing SMILES, CXSMILES, MOL and SDF, including files shared from other apps, with a 2D layout, canonical SMILES, InChI and InChIKey, formula, molecular weight, exact mass and elemental analysis, R/S and E/Z labels, the Analysis panel's descriptors with Lipinski, Veber and Ghose, substructure search in the drawing by SMARTS or a drawn query, Lay Out and Clean Up, and Copy As SMILES, CXSMILES, MOL, SDF, InChI and InChIKey. On a computer nothing changes.
- On Android, Claude Code, Codex, OpenCode and Grok Build run in Termux on the device, from the dock's Termux tab, which shows the two setup steps until Termux allows it. The Ollama tab reaches an Ollama server by its address and can make it the Chat's provider.
- Model providers for the Chat: OpenCode, OpenCode Go, Anthropic, OpenAI, xAI, Google, OpenRouter, Ollama, LM Studio, or any OpenAI-compatible provider of your own with a name, address, key and model. Test connection lists a provider's models. OpenCode sends `gpt-` models to its Responses endpoint and Anthropic-compatible models to its Messages endpoint.
- OpenCode and Ollama in the agent dock, with Install buttons, Install commands in the palette and their paths in Preferences. An OpenCode tab is already connected to FormChem; an Ollama tab runs the model chosen for Ollama, and an Ollama server that answers at its address is named in the dock. `./formchem agents install` sets up OpenCode too.
- Windows and Linux: FormChem's own title bar, with its icon, the menus, the drawing's name in the centre, minimise, maximise or restore and close, and resize edges on every side. Double-click the empty bar to maximise.
- Linux: Preferences, Interface, Title Bar, Use the desktop's titlebar opens FormChem in your desktop's own window frame with the menus in a row under it, from the next start.

### Changed

- Grok shows as Grok Build everywhere FormChem names it.
- Your earlier Anthropic, OpenAI-compatible and Ollama settings for the Chat move into the providers list on the first start, with their keys.
- API keys are kept in your system's password store. Where none answers, they are kept in an encrypted file only you can read, with its key in your config folder; on Android, the key is held by the Android Keystore. Keys saved in plain text by earlier versions are sealed at the first start and the plain file removed. A key is sent only to its own provider, and never over plain http to another computer.
- macOS: the menus are only in the system menu bar. Menus in Window is gone.

### Known limitations

- On Android, the engine's RDKit and Indigo are not available, as neither has an Android build. Features the window does not do itself with RDKit.js, such as reactions, names, standardising, predictions, 3D builds, HELM, database chemistry and similarity search, say "Not available on Android". xtb and CREST run only on a computer.

## 0.16.0 · 2026-12-10

FormChem joins the Form family's suite release: Grok is the fifth agent program, a missing program installs from the dock with one click, every program starts on Windows without the command line getting in the way, and the window gains 26 themes and an interface size.

### Added

- Grok (xAI's Grok Build) is the fifth agent program beside Claude Code, Codex, Cursor and Antigravity: a dock tab already connected to FormChem, its path in Preferences, Plugins, and its name everywhere the programs are listed.
- Install buttons: a program that is not on this computer has an Install button in the dock that runs its maker's official installer in a dock tab, with the command shown, and opens the program when it is done. The palette has Install Claude Code, Codex, Cursor, Antigravity and Grok.
- The shared dock 2.3.0 opens on Claude Code when it is installed.
- 26 themes, seven of them light: FORM-DARK, Paper, Mist, Sage, Blossom, Graphite, Dusk, Fjord and Aurora join FormChem's themes. New people start on FORM-DARK with FormChem's family colour, `#f57e95`, now the first accent swatch. If you already chose a theme or accent, it stays exactly as you saved it; the new ones are there to switch to.
- Interface size: Preferences, Interface, Interface Size makes the whole window 75, 90, 100, 110, 125 or 150%, or any size from 50 to 200%, and View, Interface Size has Zoom In, Zoom Out and Actual Size. Ctrl or Cmd with `=`, `-` and `0` keep zooming the drawing. The desktop app applies the size before the window first draws.
- Linux AppImage: on its first start FormChem adds itself, with its icon, to your applications menu and keeps the entry pointing at the file. A notice says so and offers Remove, and Preferences, Interface has Add to the applications menu (AppImage) to turn it off at any time.
- The agent finder 1.2.0 (shared with the Form apps) knows Grok and Cursor's Windows installer.

### Changed

- Text on accent-coloured controls is black or white, whichever reads better on the accent.
- AMOLED Black is black on every surface; FORM-DARK keeps the dark greys AMOLED Black had.
- `./formchem claude` passes its MCP settings to Claude Code in a private file instead of on the command line.

### Fixed

- Windows: Claude Code tabs and Chat no longer fail to start when cmd.exe would refuse their words. The note goes in a file, paths with spaces use their short names, and a first message that cannot be passed is typed into the tab when it is ready. Chat messages still go to Claude Code on standard input.
- Windows: a shell tab starts your shell (COMSPEC, else PowerShell) in its folder even when the path has spaces, with no words for cmd.exe to read.
- Windows: the installer stops a running `formchem-engine.exe` before it replaces or removes files, so it no longer stops with an error when FormChem was open.
- Linux AppImage no longer crashes at start on Wayland desktops; it uses the system's Wayland libraries when present; FORMCHEM_BUNDLED_WAYLAND=1 keeps the AppImage's own copies; deb, rpm and Flatpak are not affected.
- The dock's Install buttons are drawn as FormChem buttons, and a long list of searched folders wraps inside the dock instead of running out of it.

## 0.15.0 · 2026-12-09

Agents reach FormChem only with the person's say. The window claims its key with a one-time code, agents get their own key for each run, files stay in the folders the person grants, and every change an agent asks for is asked about in the window, tool by tool.

### Changed

- The window claims its key with the one-time code in the address FormChem prints in its terminal, or the app hands it over. A second window, or a page that only guessed the address, gets nothing.
- Agents use a key FormChem makes fresh at each start and keeps in `agent-token` in its data folder, readable only by you. It reaches `/mcp` and the few reads the command line needs, and nothing else. Agent configs read it from the file; none hold it.
- Agents read and write in FormChem's `Agent` and `Drawings` folders and the folders you add under Agent folders. Any other file, and any write over an existing file, is asked about every time, with the file named.
- Each changing tool is asked about in the window: Deny, Allow once, or Always for that tool until FormChem restarts. Window and extension commands are asked every time, and a call carrying a password or key never offers Always. With no window open, the change is refused.
- Pictures and live updates in the window load through signed addresses that last half an hour.

### Fixed

- Every tool carries a title, the four hints and a strict argument list; save, close and run_command are marked as the changes they are.

## 0.14.1 · 2026-12-06

The 3D View fills the window. It opened as a small floating panel, which left little room to turn, zoom and pan a molecule; it now opens across the whole window between the title bar and the status bar, and says how to move the model.

### Changed

- 3D > 3D View opens filling the window. The new button in its header, a double-click on its title or Escape turn it back into a floating panel you can drag and resize, and FormChem remembers your choice.
- The tools on the right of the 3D View (conformers, measure, energy, surface, model) hide and show with the button beside it, for a model the full width of the window.
- Zoom In and Zoom Out buttons sit beside Reset View, and a line on the model gives the mouse: drag to rotate; scroll, right-drag or Shift+drag to zoom; middle-drag or Ctrl+drag to pan.

### Fixed

- Panning the 3D model with the middle mouse button on Linux showed "The clipboard holds nothing FormChem can paste."
- With the 3D View open, a structure added to a new, empty drawing left Build 3D greyed out until the structure was selected.

## 0.14.0 · 2026-12-06

The parity pass, the last phase of the plan: FormChem now does what a chemist reaches for daily when drawing for a paper, a lab or a class. Reaction schemes hold together (Space Reaction, conditions that follow their arrow, arrows that stretch to their conditions, step letters with footnotes, wrapping), journal styles apply to a drawing you already have, rings and templates fuse onto the bond or atom you click, labels such as CH2CH2OH and C(O)NHMe become chemistry, and a drawing can have many pages with headers and footers. Pictures leave in the formats journals ask for, the Analysis panel shows predicted 1H, 13C, IR and MS tables, the 3D View gains energy terms, surfaces, bond rotation, crystal packing and proteins by id, and a periodic table and a constants window join the reference tools. The template library was rebuilt as the owner asked: "the templates are only starter molecule structures and whole real molecules, not single parts". Every requirement of the specifications FormChem is measured against is now either met or carries a written decision in `docs/PARITY.md`.

### New

- Reactions: Reaction > Space Reaction lays a scheme out on one centre line with even gaps, and wraps a long scheme onto the next row with a dog-leg line or by repeating the structure (Space Reaction, Repeat Structure at Wraps).
- Reactions: conditions and agents move, rotate and flip with their arrow, stay centred while you drag an arrow end, and arrows stretch to the widest condition when reactions are perceived, spaced, or with Reaction > Fit Arrows to Conditions.
- Reactions: Reaction > Conditions as Footnotes letters each step (a), (b) and moves its conditions into one footnote under the scheme.
- Reactions: Set Atom Map Number... numbers the selected atoms by hand, Reaction > Reacting Centre marks bonds as formed, broken or changed, and the canvas draws those marks, coefficients before their species and a badge on the arrow (a green tick when balanced and mapped, amber with the mapped count otherwise).
- Stoichiometry: a built-in density table for 65 common solvents and reagents fills the density when you enter a mass, volume or equivalents, and the grid copies as text or saves as CSV.
- Analysis: predicted 1H and 13C peak tables in journal style with a DEPT-135 column and a copyable journal line, a solvent choice that changes only the residual and water peaks, characteristic IR bands from functional groups, and indicative EI fragment ions with their neutral losses.
- Analysis: molecular weights use the CIAAW 2024 standard atomic weights and say so; seven adducts ([M+K]+, [M+NH4]+, [M+Cl]- and [M+HCOO]- join the three before); isotope patterns prune at 0.01 percent and take a resolution; Elemental analysis takes your found values and flags differences over 0.4; the InChIKey row explains InChI's limits; Veber and Ghose filters sit beside Lipinski; brackets marked as repeat units give the polymer formula, such as (C2H4)n.
- Stereo: atropisomers and allenes get M and P from their wedges, drawn on the axis and listed in the stereo report.
- Labels: condensed labels such as CH2CH2OH, (CH2)3CH3, HOCH2 and C(O)NHMe become chemistry, a typed molecular formula stays text with its own message, and the abbreviation library has 221 entries with amino acid residues, nucleobases and ligands. Structure > Define Abbreviation... and Window > Abbreviation Library... add, browse and remove your own.
- Atoms and bonds: hover keys `'` (atom number), `/` (Atom Properties or Bond Properties) and `=` (the abbreviation picker); Enter with nothing hovered reopens the last label; a tip shows the pending element while you type two letters; the periodic table picker on `Shift+Mod+E` keeps your recent elements; Circled Charges and Lone Pairs as Bars are menu switches.
- Drawing: quadruple, hollow wedge, plain hashed and crossed double bond tools, cyclopentadiene and two chair rings; Mod+click places benzene with an inscribed circle, Shift+click swaps its Kekule form and dragging from an atom turns the ring; a double-click cycles the bond order; clicks stop at full valence with a hint, and a crowded atom is flagged.
- Templates: picking a template arms the Template tool, so a click on an atom attaches it and a click on a bond fuses it. Insert > Glassware... places the glassware drawings, and Home's Templates search also finds a compound by its InChIKey.
- Selection: a second click drills into a group and Escape goes back up, Arrange > Integral Group keeps a group whole, a triple-click selects the group or the reaction scheme, Alt+click sets the rotation pivot, Rotate 90 Degrees Counter-clockwise and Rotate by Angle..., Flip Keeps Wedges with a status message, Structure > Join Atoms (`Shift+Mod+J`), Fixed Bond Length and Smart Guides as switches, and Clean Up reports any new overlaps.
- Styles: Format > Document Style... shows all nine values of the drawing's style, Apply Style to Document or to Selection rescales every structure about its own centre, and styles export and import as `.fcstyle` files. Texts take bold, italic, underline, subscript, superscript and normal per character, justified alignment and line spacing; Format > Colour... starts with an emphasis red; Renumber Compounds, labels placed left, right, centred, above or below, vertical labels, the allene dot and "Me" for terminal methyls; Insert > Symbol adds heat, light and arrow-equals above an arrow.
- Pages: a drawing can have many pages, shown in a strip under the canvas, with New, Duplicate, Delete and Move Page, File > Page Setup... for size, orientation, poster tiles, auto-grow and a header and footer with page number, page count, file name and date, and Fit Page to Drawing.
- Tables and TLC: table cells are edited on the canvas with Tab and auto-grow; TLC spots drag, duplicate with Alt, resize with Shift and delete, lanes reorder and take labels, and the Rf values are kept with the plate. Format > Object Style... sets stroke, fill, gradient, opacity, shadow and orbital fill and phase.
- Undo: Edit > Undo Agent Changes Since... goes back to before a chosen agent step, undo brings back the selection that went with each step, the history is capped at 200 MB as well as 500 steps, and Save Undo History with the File keeps it in the drawing.
- Pictures: Export Picture writes PNG up to 1200 dpi, TIFF, JPEG, WebP and one-bit line art, SVG with text as outlines and PDF/A-2b for archives, with a transparent background by default. File > Print... has paper, scale, tiling with crop marks, a preview, and the page header and footer.
- Files: FASTA files and pasted FASTA records become peptide, DNA and RNA structures; abbreviations survive molfile, SD, RXN and CDXML as abbreviations; CDXML keeps text fonts, sizes, faces and colours and atom and bond colours; Copy adds a molfile for other chemistry programs.
- 3D: a live link rebuilds 3D after a 2D edit; 3D > Repair Hydrogens in 3D keeps every heavy atom where it is; the conformer search takes a seed, threads and up to 5000, can be cancelled keeping what it found, and its table shows kcal or kJ, temperature, RMSD and a dihedral, plays and exports the ticked rows; minimise the 2D selection only, with fixed atoms and distance, angle and dihedral constraints; energy by force-field term; surface areas and volumes with a solvent picker; bond rotation that refuses ring bonds; rigid scans and CSV; colour schemes, trace and ribbon, labels, hydrogen bonds, orthographic view, PNG at any size and stereo pairs.
- Proteins and crystals: 3D > Open from PDB by ID... (FormChem asks before each download), a model player, alternate locations, biological assemblies, the binding site within 5 Å, and small-molecule CIF packing with symmetry, completed molecules and disorder parts.
- Reference: Window > Periodic Table with sourced element data and isotopes, and Window > Constants and Units... with CODATA 2022 values and a unit converter. Help > About lists the data sources.
- Agents: 104 MCP tools, 27 of them new: page and object tools, undo of agent changes, abbreviations, standardise, balance_reaction, isotope_pattern, export_helm, fuse_ring, attach_template, space_reaction and the other scheme tools, predicted IR bands and MS fragments, and 3D surfaces, energy terms, bond rotation, hydrogen repair, 3D pictures and PDB download. See `docs/AGENTS.md`.
- `docs/PARITY.md` rescored at 0.14.0: 443 of the 560 v1 rows are Full and the other 117 carry a written decision.

### Changed

- Templates: the library holds only starter structures and whole, real molecules (260 named compounds in 10 categories, from cyclohexane to morphine, each checked against its InChIKey). Protecting groups, bare ring skeletons, the generic Haworth rings and linkage fragments are gone: use the abbreviation library for Boc, Fmoc and the like. Glassware moved to Insert > Glassware....
- The grid starts hidden, and atoms snap to it only with View > Grid > Snap Atoms to Grid on.
- Pictures have a transparent background by default; Print opens a dialog before printing.
- Molecular weights follow the CIAAW 2024 table, so some differ from 0.13.0 in the last places (chloroform 119.369, was 119.378).
- The text tool opens texts and captions in the formatted editor; Enter finishes, Shift+Enter starts a new line.
- `Mod+N`, `Mod+O` and `Mod+W` make, open and close drawings, `Shift+Mod+K` runs Clean Up, and `Mod+B`, `Mod+I` and `Mod+U` format a selected text.
- Bond lines end square with mitred joins, and wedge and bold bond ends meet their neighbours.

### Fixed

- Conditions the engine places (agents, imported schemes) start at the arrow's tail and span it; they started at its middle and could run into the product. A scheme row no longer starts with a stray plus sign.
- The 3D dihedral sign follows the IUPAC convention; +60 read as -60 before.
- Azulene counts as two aromatic rings; it counted none.
- Plain SMILES of a structure with query features is refused with the reason; it was written as an ordinary molecule.
- Arrow nudges move 1 pt, 10 pt with Alt and 0.1 pt with Shift (the modifiers were swapped), and they reach the selection after a click on the canvas.
- Files in UTF-16 or UTF-32 open; they were read as garbled text.
- An isotope pattern for a formula written with a spaced charge, such as `SO4 2-`, reads the charge; it read SO42-.
- A label set to centre was drawn as right; a run marked normal in a formula text is no longer subscripted.
- The xtb and CREST dialogs close with Escape while they look for the programs; they stayed open.

### Known issues

- macOS and Windows builds were not made for this release, so nothing in it was seen there.
- `Mod+J` opens the terminal dock, so Join Atoms is on `Shift+Mod+J`. `Alt+Mod+Tab` may be kept by the system; Switch Between Selection and Last Tool works from the menu. In a browser tab the browser keeps `Mod+N` and `Mod+W`.
- Structure > Expand Abbreviation expands labels with one attachment point only.
- CIP labels agree with the published hard validation set for 91.6 percent of its labels; the rest are mostly missing E and Z labels in large rings and cumulenes.
- PDF/A files were checked with qpdf and pdfinfo, not veraPDF. WebP export is refused in WebKit, whose canvas cannot write WebP. In Chromium the molfile reaches other programs inside the HTML picture only.
- Export covers one page at a time, and Print prints the current page.
- Haworth and Fischer drawings carry their stereo by convention only; FormChem reads no stereo from the projection.
- The agent tools fuse_ring, attach_template, render_3d and fetch_pdb, and the Undo Agent Changes dialog, were not tried with a real agent or by hand.

### Under the hood

- The format gains atom `show_number` and `number`, the style values `allene_dot` and `vertical_labels`, and the derived `polymer` field; older drawings open unchanged (`docs/FORMAT.md`).
- New engine services: `condensed` and `abbrev_data` (labels), `ir_bands` and `ms_fragments` (spectra), the 3D `terms`, `rectify`, `rotate`, `surface`, `crystal`, `variants` and `fetch`, scheme spacing, stretching and footnotes, the undo journal and agent undo, and seven agent modules. New data: `atomic_weights.json` (CIAAW 2024), `densities.json`, the 260 templates with their InChIKeys and the glassware catalogue.
- Moving many atoms is one change instead of two per atom, and bond crossings are swept once when many bonds change: nudging a 2,083-atom peptide went from 12.3 s to 0.8 s at 4x CPU throttling.
- No new dependency.
- The 0.13.0 and 0.14.0 strings are translated into all 25 languages in 0.14.0.

## 0.13.0 · 2026-12-06

Desktop, release and docs: the desktop app now opens the files you double-click, open with or send to it, FormChem databases, PDB, CIF, mmCIF and JCAMP-DX files included, and `.fchem` and `.fcdb` files get their own document icons. Home has five prepared demos that open as new drawings, and three demos (drawing, reactions, 3D) open in a browser straight from the folder with nothing installed. The person's manual covers the whole app, the README shows it in screenshots and says how to build it, and a parity document scores FormChem against its specifications row by row. Two faults of the earlier desktop builds are gone: names and HELM work in the app again.

### New

- Desktop: a file you double-click or open with FormChem opens in the window, and a file sent to FormChem while it runs opens in the window already there, brought to the front. Relative paths given on the command line and `file://` links from launchers work too.
- Desktop: `.fcdb` databases open in the database workspace from the system, and FormChem is offered in Open With for PDB, CIF, mmCIF and JCAMP-DX (`.jdx`, `.jcamp`) files, beside MOL, SDF, RXN, CDXML, CDX and SMILES, without taking them over from the program that owns them. Every file type File > Open accepts can be handed over.
- Desktop: `.fchem` and `.fcdb` files show FormChem's document icons, a folded sheet labelled FCHEM and a stacked sheet labelled FCDB, in Finder on macOS, in Explorer after the Windows `.exe` installer, and in Linux file managers after the `.deb` or `.rpm`.
- Linux: the `.deb` and `.rpm` install FormChem's file types, so file managers know `.fchem`, `.fcdb`, MOL, SDF, RXN, CDXML, CDX, SMILES, CIF, mmCIF and JCAMP-DX files by name, and `.fchem` and `.fcdb` by their content as well. The Flatpak carries the same types and icons, and its software centre listing names them.
- Home > Demos shows five prepared drawings with a preview of each: aspirin, aspirin in two steps with its curved-arrow mechanism, the alanine and ibuprofen enantiomers with R and S labels, cholesterol in 3D with three conformers, and benzocaine with its predicted 1H NMR spectrum. Each opens as a new unsaved drawing, so your changes stay in the copy. Help > Demos shows Home at the Demos.
- Browser demos: `demos/drawing`, `demos/reactions` and `demos/3d` open by double-click from the repository with no engine, install or network. Drawing has the tool rail, hover keys, undo, the formula and mass, and SVG and PNG export; reactions has a two-step aspirin scheme with its mechanism and the stoichiometry grid you can edit; 3D shows aspirin, caffeine and cholesterol with styles, surfaces, conformers and measurements.
- The manual, `docs/MANUAL.md`, takes a person from installing FormChem through every part of the window, with every keyboard shortcut and a troubleshooting section, and links the specialised pages. The wiki has Manual and Troubleshooting pages.
- The README shows FormChem in a hero screenshot and a gallery of six, and its Build it yourself section says what `./build_app`, `build_app.bat`, `install`, `install-desktop` and `desktop build` do on each system.
- `docs/PARITY.md` scores FormChem against the three clean-room specifications row by row (684 rows; 286 of the 560 v1 rows Full) and ends with the v1 gaps in the order a chemist would miss them.
- `./formchem desktop check` names a missing document icon or file type file, and the command that makes it, before a build starts.

### Fixed

- Desktop: Structure from Name and pasted names understood only systematic names in the 0.10.0 to 0.12.0 desktop builds (caffeine drew nothing), and every HELM call failed with a server error in 0.12.0. The app now carries the names dictionary, the HELM monomers and the rest of the engine's data; caffeine and `PEPTIDE1{G.G}$$$$` draw in the built app.
- Desktop: files the system handed to FormChem (a double-click, Open With, a file sent to the running app) opened nothing in 0.12.0, because nothing in the window acted on them. They now open as File > Open does; on Linux the desktop entry also passes the file, which Open With left out before.

### Changed

- Help > Demos was a placeholder; it now shows Home's Demos section with the first card focused. Home's Demos section shows the demo cards instead of "Demos arrive with the drawing tools".
- The deb, rpm and installer descriptions and the Flatpak listing name databases, 3D structures and spectra among the files FormChem opens.
- `.helm` files are not associated: FormChem reads HELM from Insert > Biopolymer from HELM... and the agents' tool, not from files.
- `docs/EXTENSIONS.md` and the wiki pages Desktop, Extensions, Getting Started and Project Format describe 0.12.0 as it is.

### Known issues

- macOS and Windows builds were not made for this release: the document icons in Finder and Explorer, the Info.plist merge and the Windows installer hook were read against Tauri's templates, not seen. Only the Linux deb, rpm and AppImage were built and run.
- The Windows `.msi` gives `.fchem` and `.fcdb` the app icon, not the document icons (its installer template has no hook); the `.exe` installer gives the document icons.
- An AppImage cannot register file types or icons on its own; a desktop integration tool that reads its desktop entry adds Open With, but not the icons.
- The Flatpak was not built here.
- The browser demos were run in headless Chromium on Linux only, the 3D demo on software WebGL; Firefox, Safari and a real double-click on each desktop were not tried. The 3D demo leaves out ESP surfaces, which need the engine.
- Reaction conditions placed by the engine (by agents, or in imported schemes) start at the middle of their arrow, so a long condition can run into the product; the drawn conditions in the demos are set to the arrow's width.
- Recent drawings on Home still show a placeholder instead of a picture.

### Under the hood

- New engine service `demos` and routes `GET /api/demos`, `GET /api/demos/{id}/thumbnail.svg` and `POST /api/demos/{id}/open`; the demo drawings live in `backend/app/data/demos/` and the previews are drawn by the engine as SVG. The window gains `ui/home-demos.ts` and `app/system-open.ts`.
- The frozen engine carries all of `backend/app/data` at `app/data`. The desktop shell gains the Linux MIME package and desktop entry, the macOS document types in `Info.plist`, the Windows installer hook and the document icons made by `assets/icon_src/build.py`.
- The browser demos build from the window's own code with an offline stand-in for the engine; no new dependency.
- The new strings (Home's Demos and the demo titles) are in English; their translations come with 0.14.0.

## 0.12.0 · 2026-12-05

Family integration: a structure you copy out of FormChem into another Form app stays a FormChem drawing, and comes back editable. Copy as Live Structure puts the structure on the clipboard with its drawing inside and keeps it in a shared structure library that every Form app can read; a sibling app asks FormChem to edit it again with a `formai://formchem/edit` link or `./formchem edit-live`, and saving writes the new picture back for the sibling. FormChem can now be used from the keyboard alone, speaks every atom and bond it focuses, describes a whole structure in words, and offers high-contrast and colour-blind safe element colours. Peptides and nucleic acids written in HELM become structures and go back to HELM, and xtb and CREST run as programs you install yourself. Agents reach the library, HELM and xtb through six new MCP tools.

### New

- Edit > Copy As > Copy as Live Structure copies the selection (or the page) as a live structure: the clipboard holds the picture as SVG and PNG with the FormChem drawing inside, an HTML picture carrying the live structure object, the SMILES and FormChem's own drawing, and the structure joins the shared structure library with the Live and Recent kinds. Pasting it back into FormChem gives the editable structure.
- The shared structure library is a plain folder, `Library/` in FormChem's data folder (by default `~/formchem/Library/`), with `library.json`, an SVG, a PNG and a molfile per item, so other Form apps read it without FormChem running. Its layout, the live structure object and the clipboard flavour are written down for sibling app authors in `docs/LIVE_STRUCTURES.md`.
- Window > Structure Library... shows the library in four tabs (Favourites, Recent, Templates and Live) with a search box. Insert places an item on the page, Open opens it in its own drawing, and Unstar, Delete and Copy as Live Structure work on the item. Structure > Star Structure adds the selection to Favourites, and File > Save as Template to Library... adds it to Templates; a structure already in the library gains the new kind instead of a second copy. Recent keeps the newest 50.
- Editing a live structure: a sibling app opens it with the link `formai://formchem/edit?id=...` (the desktop app registers the `formai` scheme), with `./formchem edit-live ID`, or by opening the item's SVG. FormChem opens it in a drawing marked "Live structure from" the sibling beside the title. Save (`Mod+S`) asks for no path: it writes the item's picture and molfile and raises its revision, so the sibling can show the new picture. Save As makes an ordinary copy, and closing an unsaved live drawing saves the item. A live structure from another computer is added to the library with its own id and revision.
- Dropping a FormChem picture or a live structure onto the canvas inserts it at the drop point; with Alt held, or with no drawing open, it opens as a drawing of its own.
- When the file of an open drawing changes on disk outside FormChem, a bar over the canvas says so and offers Reload (one undoable step) or Keep Mine (the next save writes over the outside change). FormChem's own saves never show it, and the canvas does not move when it appears.
- Keyboard navigation: View > Focus Structure (`Alt+Mod+A`) puts the keyboard focus on the drawing. Tab and Shift+Tab walk the atoms in reading order, an arrow key moves along the bond nearest its direction, Ctrl, Cmd or Alt with an arrow walks bonds, Space selects, and Enter followed by an arrow draws a new bond, so a structure can be built without a mouse. View > Next Atom and Previous Atom (`Alt+Mod+]` and `Alt+Mod+[`) do the same from the menu. A ring around the focused atom or bond stays readable at any zoom.
- Every move is spoken through the screen reader: the element by name, its charge, hydrogens, isotope, bonds and neighbours, ring size, its R or S label and its place, for example "Oxygen. 1 hydrogen. Single bond to Carbon. Not in a ring. Atom 3 of 3."
- View > Describe Structure (`Alt+Mod+S`) speaks and shows a summary of the drawing: formula, name, charge, ring systems by name (benzene, pyridine, piperidine, purine and 47 others), functional groups from FormChem's own table of 42, and stereocentres with their R or S labels, each with the method that found it. Copy copies the summary.
- Element colours: Standard, High contrast (every element at 7.38:1 or more against white) and Colour-blind safe (Okabe-Ito blue, vermillion, bluish green and reddish purple), chosen in Preferences > Interface or under View > Element Colours. The choice applies before the first drawing appears and to pictures and the clipboard, and switching repaints only the atom colours.
- Insert > Biopolymer from HELM... reads HELM version 2 as you type, marks the character where reading stopped, and shows the structure, the number of monomers, the formula and the average and monoisotopic masses with their method; Insert places it as one undo step. Simple polymers, RNA branches such as `R(A)P`, whole repeat counts, inline SMILES monomers and connections (disulfides, lactam bridges, head-to-tail rings) are read. Oxytocin reads and is laid out in about a tenth of a second.
- Edit > Copy As > Copy as HELM writes peptides and nucleic acids drawn as atoms back to HELM, with their disulfide, lactam and ring connections. HELM is copied only when it reads back to the same structure; anything FormChem cannot match is refused with the reason and the piece's formula.
- HELM monomers are FormChem's own data, written from textbook structures: the 20 amino acids and 19 D forms, Aib, Nle, Orn, Sar, Hyp and pyroglutamate, the acetyl and amide caps, ribose, deoxyribose, phosphate and the five bases (55 in all).
- 3D > Optimise with xtb... and 3D > Conformer Search with CREST... run xtb and CREST on the selected structure when you have installed them: GFN2-xTB or GFN-FF, charge, unpaired electrons, an ALPB implicit solvent from 24, the optimisation level or the energy window, threads and a time limit, with progress, Cancel Job and the program's last lines when a run fails. Results become the structure's conformers as one undo step, with the energy in hartree and kcal/mol, the HOMO-LUMO gap and a label naming the program, its version, the method and the solvent; CREST conformers that lost the drawn stereo are dropped and counted.
- Preferences > 3D > Tight-Binding Programs sets where xtb and CREST are and how many threads they use, and shows what FormChem found: the version and path, a path that does not work, or where to get the program.
- `./formchem edit-live ID`, `--object FILE` and `--from APP` open a live structure in the running FormChem from a terminal or a sibling app. See `docs/CLI.md`.
- The MCP server has 77 tools, 6 of them new: `library_list`, `library_add` and `live_structure_object` for the shared library, `draw_from_helm` for biopolymers, and `xtb_optimise` and `crest_conformers` for tight-binding results. See `docs/AGENTS.md`.

### Exit criteria

Checked in the built window under 4x CPU throttling:

- Aspirin, Copy as Live Structure: the library item (C9H8O4, 180.159) was on disk 0.59 s after the command, with the SVG and PNG flavours, the HTML picture and the live structure object on the clipboard. Pasted into a new drawing it came back as the same 13-atom structure, also when only the live structure flavour was on the clipboard. Opened from the Live tab it showed the Live structure badge; water added and `Mod+S` raised the revision from 1 to 2 in 0.47 s. Pass for FormChem's side; no sibling app was run (see Known issues).
- Keyboard only: ethanol built with Focus Structure, Enter and the arrow keys, every atom spoken, and Describe Structure read "Formula C2H6O. Name: ethanol. Neutral overall. No rings. Functional groups: alcohol. No stereocentres." Pass with the spoken text read from the window; no real screen reader was run.
- Oxytocin from HELM: C43H66N12O12S2, 1007.207 average and 1006.436458 monoisotopic, and Copy as HELM gave back the identical string with its disulfide. Eleven further HELM strings round-tripped to the same InChIKey.
- Zero flash: switching element colours changed only fills (no node added or removed, layout shift 0); the file changed bar left the canvas where it was (layout shift 0); the xtb dialog kept its height and its log in place on every progress update.

### Changed

- The Edit > Copy As submenu gains Copy as HELM and Copy as Live Structure; Insert gains Biopolymer from HELM...; File gains Save as Template to Library...; Structure gains Star Structure; Window gains Structure Library...; 3D gains the xtb and CREST rows; View gains Focus Structure, Describe Structure, Next Atom, Previous Atom and an Element Colours submenu.
- Dialog colour swatches and the custom accent button are 24 pixels, and every dialog control shows a 2 pixel focus outline from the keyboard.
- The engine watches the files of open drawings once a second from the moment it starts.
- The MCP instructions and the workflow describe the library, HELM and xtb tools.

### Known issues

- No sibling app was run: the clipboard, the library folder and the live structure object were checked against `docs/LIVE_STRUCTURES.md` only. Browsers write the live structure flavour under a `web ` prefix and drop the molfile flavour, so other apps read the HTML picture and the images; the desktop app's native clipboard was not tried.
- The `formai://` link was not opened on a real desktop: the deep link plugin was fetched and its code lines checked against its source, but the desktop shell was not compiled on this machine.
- Not verified with a real screen reader (VoiceOver, NVDA or Orca): only the spoken text was read back from the window. Alt with the square brackets may not be typeable where Ctrl+Alt is AltGr; the commands are also in View and the command palette.
- xtb and CREST were not run for real here: FormChem neither includes nor downloads them, and the dialogs, jobs and results were checked with stand-in programs writing the documented files. The Windows process stop and the Windows install folders were not tried.
- HELM: mixtures, BLOBs, hydrogen-bond pairs, repeat ranges and unknown attachment points are refused; inline SMILES in RNA and linker pieces are not written back; inputs near the 2,000 monomer and 20,000 atom limits were not timed.
- Not verified: dropping from Finder or another app onto the desktop window; reaction items in the library; the native menus for the new rows.

### Under the hood

- New engine services: `live_structures` (the library folder, items, pictures, live drawings and `edit-live`), `file_watch`, `describe` (with its ring and functional group tables), the `helm` package (parser, monomers, assembly, writer) and the `xtb` package (discovery, inputs, runner, jobs, output readers, write-back), with routes in `routers/structures.py`, `describe.py`, `helm.py` and `xtb.py`. The agent token may write to `/api/structures` and nothing else.
- The window gains the live structure client and drops, the Structure Library dialog, the file changed bar, the accessibility modules under `canvas/a11y/` with the shared announcer and the Structure Summary, the HELM dialog and commands, and the xtb and CREST dialogs and Preferences section.
- `docs/FORMAT.md` records the program that made an xtb or CREST conformer. New desktop dependency `tauri-plugin-deep-link` 2.6.3 (Apache-2.0 OR MIT) with the crates it brings, listed in `NOTICE.md` and `THIRD-PARTY-NOTICES.txt`.
- Translations of the new strings into all 25 languages. A translated pattern with more fixed words now wins over a more general one (`Could not read the HELM: ...` over `Could not read ...: ...`).
- `./formchem agents sync` reads the agent modules' tools by importing them with the engine's Python, so the generated tool reference and `agents/manifest.json` list all 77 tools.

## 0.11.0 · 2026-12-05

Databases and the lab notebook: FormChem keeps your compounds in structure databases you can search by structure, formula, mass and your own fields, and keeps your experiments in a notebook beside them. A database is one `.fcdb` file (a SQLite file any SQLite browser opens), so moving the file moves everything. Import 10,000 SD records, find the benzene rings among them in a fraction of a second, plot two fields against each other, and export the hits back to SD. Notebook entries hold a reaction scheme with its stoichiometry, the procedure, products linked to their records and files, and can be signed. Agents reach all of it through eleven new MCP tools. FormChem also has a new app icon.

### New

- File > New Database and Open Database, and Home's Databases list, open a full-window database workspace (File > Databases or `Shift+Mod+D` shows and hides it). The left column lists the open databases, the hit lists and the saved queries; the toolbar holds the search bar and the views.
- Views: Table, Gallery, Form, Plot and Notebook, all showing the same records and the same selection. The table pages records in as you scroll, so a 10,000 record database scrolls without waiting; sort by any column, resize, hide and freeze columns, and edit a field value in place (double-click, Enter or Tab saves, Escape cancels). The gallery shows structure tiles with two captions you choose. The form view shows one record at a time on a form laid out for you (Generate Form: single column, two columns or cards).
- Fields are your own columns: text, rich text, whole and real numbers with a unit and significant figures, dates, yes or no, choices, structures, reactions, pictures, files, links to another record, and computed descriptors (cLogP, TPSA, hydrogen bond donors and acceptors, rotatable bonds, rings, fraction sp3 and others) that follow the structure and name their method. Database > Fields... adds, renames, orders, hides and deletes them.
- Structure > Add to Database registers the selected structure (or the page). Duplicates are found by the database's rules (stereo matched or ignored, salts stripped or kept): a dialog shows the matching records and lets you open one, add a new batch of it or register the structure anyway. Registration numbers are never reused.
- Search: type in the search bar for names, ids, formulas and SMILES, or use Structure to search with what you drew: exact (with stereo, salts, charges and tautomers matched or ignored), substructure, or similarity with a Tanimoto threshold (0.7 by default) and a score for every hit. Formula search reads ranges such as `C6-8H*N1O0-2`; mass, number, text, date, choice and empty searches work on every field. Advanced Search builds queries with All of, Any of and None of groups and can search within the current hit list.
- Hit lists: every search becomes a hit list in the left column, named from its query ("Substructure c1ccccc1 and mw <= 300"). Keep the ones you want (the newest 20 others are kept), rename them, export them, and combine two by union, intersection or difference. Saved queries live in folders, show their last count and run again with one click.
- Database > Import Records... reads SD (V2000 and V3000), RD, SMILES, CSV and TSV files (a SMILES or InChI column, found by its header or its contents) and `.fchem` drawings. You see the columns with their detected types, map each to a field or a new field, run a check that counts what would be added, updated and failed, then import as new records, appended records or a merge that updates matching records. A bad record never stops an import: the report lists each one with its number and a plain reason, and Copy Report copies it. Stop ends an import part way.
- Database > Export Records... writes the hit list, the selection or the whole database to SD (V2000 or V3000, every field as a data item), SMILES or CSV (structures as SMILES or InChI). An SD file exported and imported into a new database keeps every InChIKey and every field value.
- The Plot view draws a histogram of one field or a scatter of two, with a least-squares line and its R squared, colour by a third field, and a rectangle or lasso selection that becomes a hit list.
- Record details (Enter or a double-click) show the picture, the identifiers with copy buttons, every field and the record's files: attach files up to 50 MB, or link larger ones by path in the desktop app. Open in Drawing opens the record as a new drawing.
- Database > Database Settings... sets the title, the description and the duplicate rules.
- The lab notebook (Database > Notebook, or the Notebook view) lists entries with text search (title, procedure, observations, tags and sample ids) and substructure search over each entry's scheme. New Notebook Entry... starts from a blank, reaction, analysis or purification template.
- An entry holds a reaction scheme (New Scheme from Drawing, or Edit Scheme to change it on the canvas and Save to Entry), the stoichiometry computed from the scheme with its method, the procedure and observations in a simple markup (paragraphs, bullets, bold, italic) with a preview, products with their sample, mass, yield and purity and a link to the product's record, tags and files.
- Sign Notebook Entry... records the signer, the time and a SHA-256 hash of the entry's content. A change after signing marks the entry "Modified after signing" and keeps the signed version, which opens read-only from the versions list.
- Export Notebook Entry... writes a self-contained HTML file (scheme as a picture, stoichiometry, files listed with their hashes, ready to print) or JSON with the content, the hash and every version, so the hashes can be checked later.
- Databases open by File > Open (desktop and browser) or by dropping an `.fcdb` file on Home. A database another FormChem already has open opens read-only and says why.
- `./formchem db create`, `info`, `import`, `search` and `export` work on databases from the command line, with `--errors` writing the failed records of an import to a CSV file. See `docs/CLI.md`.
- The MCP server has 71 tools, 11 of them new: `db_list`, `db_create`, `db_open`, `db_import`, `db_search`, `db_get_record`, `db_add_record`, `db_update_record` and `db_export` for databases, and `nb_add_entry` and `nb_search` for the notebook. Every write by an agent is recorded with the agent's name, and agents never sign entries. See `docs/AGENTS.md` and `docs/DATABASES.md`.

### Exit criteria

Checked in the built window under 4x CPU throttling:

- 10,000 SD records (3 of them deliberately broken) imported through Import Records... in 34.4 s: 9,997 added, records 1500, 5000 and 8500 reported with plain reasons. Pass.
- A benzene substructure search found 2,218 of the 9,997 records in 145 ms. Pass.
- The hit list exported to SD wrote 2,218 records, and imported into a new database gave 2,218 records. Pass.
- Zero flash: scrolling the table 16,000 pixels reused 25 pooled rows (layout shift 0.0001, from loading rows filling in), the gallery and a 9,997 point scatter plot showed no layout shift. Pass.
- On a 100,000 record database (measured in the engine): benzene substructure in 0.45 to 0.54 s once the structure cache is built (30,769 hits), a similarity search in 0.12 to 0.15 s, a formula range in 6 ms.

### Changed

- New app icon: the macOS, Windows and Linux icons, the title bar mark, Home, About, the favicon and the splash screen all show the new FormChem card.
- The File > Open dialogs and Home's Open list `.fcdb`. File gains New Database, Open Database and Databases; Structure gains Add to Database; a new Database menu holds search, import, export, the views, the notebook, fields and settings. Home's Databases page offers New and Open.
- The MCP instructions and the workflow describe the database and notebook tools.

### Known issues

- Record values, hit list names, saved query names and entry titles are shown as typed, never translated; the engine's value-format errors and RDKit's own messages stay in English.
- The notebook does not hold spectra or a grid yet; an entry carries spectra as attached files.
- Variable attachment and link nodes, moved to this phase, are not drawn yet.
- While the database workspace is open it covers the in-window menu bar; its toolbar and gear menu carry the commands instead.
- Two databases with the same title look alike in the Open Database list; the path shows in its tooltip.
- Not verified: the desktop app's folder and file choosers, Link File and dropping an `.fcdb` on the desktop window (the desktop app has no drop handler; Home's drop area in the browser works); the consent prompt for `db_add_record` and `nb_add_entry` with a window open; live updates between two windows; a read-only database held by a second engine, in the window; scrolling 100,000 records in the window; printing the HTML entry export.
- Search speeds were measured on a small shared machine and not on the reference laptop.

### Under the hood

- New engine packages `services/database/` (schema, store with one transaction per write, registration and keys, fields, forms, records, attachments, thumbnails, jobs, import, export, query, search, hit lists, saved queries, plot, command line) and `services/notebook/` (templates, content hash, scheme, products, entries, attachments, markup, export), with routes in `routers/databases.py`, `routers/db_search.py` and `routers/notebook.py`.
- The window gains the database workspace (`ui/database/`), search, hit lists, import, export and plot (`ui/database-find/`), the notebook (`ui/notebook/`) and one client for the database routes (`engine/database-api.ts`).
- Every database read needs the window key; pictures and files load with a separate view key that opens only those two routes.
- `docs/DATABASE.md` is the contract for the `.fcdb` file, the query language and the routes. The new icon set is sized from the owner's masters in `assets/icon_src/masters`, so `cairosvg` is no longer used. No new dependency.
- Translations of the new strings into all 25 languages. `./formchem agents sync` now lists the tools of the agent modules too, so the generated tool reference has 71 tools.

## 0.10.0 · 2026-12-03

3D: a structure you drew becomes a molecule you can turn. Build 3D from 2D keeps every wedge and double bond as drawn, the 3D View shows it in five styles with surfaces and measurements, conformer searches, minimisation and dihedral scans report energies with their force field and version, and a 3D view placed on the page keeps its angle and style in the drawing. PDB and mmCIF files open as proteins in cartoon with the ligand in focus, and a ligand comes out as an editable structure. Agents reach all of it through eight new MCP tools.

### New

- 3D > 3D View (`Mod+3`) opens a floating panel on the selected structure, or on the selected 3D object on the page, and follows the selection. The viewer is 3Dmol.js 3.0.0, loaded the first time a 3D view opens, so starting FormChem loads none of it. Five display styles (Wire, Stick, Ball and Stick, Space Filling, Cartoon), Reset view, Focus the ligand, and Spin (off, with the reason, when the system asks for reduced motion). The panel follows the theme.
- 3D > Build 3D from 2D makes a 3D conformer of the selected structure as one undo step: ETKDGv3 embedding with a fixed seed, explicit hydrogens, wedges, double-bond geometry and charges kept, then a minimisation with MMFF94 (or MMFF94s or UFF, chosen in the panel; UFF with the reason when MMFF94 has no parameters for an element). The engine then reads the stereo back from the 3D coordinates and compares every CIP label with the drawing; a lost label makes it try again with the next seed. Taxol builds with all 11 of its 11 stereocentres kept and no clashes. The status line names the method and version, for example "Built: ETKDGv3+MMFF94, rdkit 2025.09.3 · -1.34 kcal/mol". Unspecified stereocentres and enhanced stereo groups (the drawn member is built) are named in a warning.
- 3D > Conformers... generates an ensemble (ETKDGv3, near duplicates pruned by heavy-atom RMSD, each minimised) and keeps those within an energy window of the lowest (default 50 generated, 10 kcal/mol, at most 10 kept), as one undo step. The panel lists them with their energy relative to the lowest and their Boltzmann population at 298.15 K; click one to show it. Butan-1-ol keeps 6 from 30.
- 3D > Minimise Energy minimises the shown conformer until the RMS gradient is below 0.01 kcal/mol/Å (or 2000 steps) and reports the energy before and after and whether it converged, as one undo step.
- 3D > Dihedral Scan... runs a relaxed scan of the dihedral of four picked atoms: at each angle the dihedral is held and everything else is minimised, and a plot shows angle against relative energy with the minimum and the barrier. Butane's C-C-C-C scan shows the anti minimum, the gauche minima near plus or minus 65 degrees and the eclipsed maximum at 0 degrees, a barrier of 5.1 kcal/mol with MMFF94. Keep each point as a conformer stores the scan as conformers (one undo step), and clicking a point shows its geometry.
- 3D > Measure in 3D, or the panel's Measure buttons: click two atoms for a distance (ångström, three decimals), three for an angle or four for a signed dihedral (degrees, one decimal). Ethanol's C-O bond reads 1.420 Å after MMFF94. On a 3D object on the page the measurements are kept with it.
- 3D > Surface: van der Waals, solvent accessible (1.4 Å probe), solvent excluded, and ESP-mapped: the surface coloured red to blue by an approximate electrostatic potential from Gasteiger partial charges, with a legend that says so and names the method, version and charge range.
- 3D > Insert 3D View places a 3D object on the page beside the structure (building 3D coordinates first when it has none) and binds the panel to it. Turning, restyling or adding a surface or a measurement writes a new picture of the view, its camera and its style into the drawing as one undo step per burst of changes; the old picture stays on screen until the new one has loaded, so the page never flashes. Double-click the object to open it in the panel again. Exports, print and thumbnails show the 3D object without a 3D renderer.
- 3D > 3D Structure File... and File > Open or Import read PDB (`.pdb`, `.ent`) and mmCIF (`.cif`, `.mmcif`) files with FormChem's own readers. The file becomes a 3D object over the bytes kept unchanged in the `.fchem` package: a protein shows as cartoon with ligands as ball and stick, waters hidden and the main ligand focused, and the import report names the chains, ligands and waters. Human DHFR (1DRF, 186 residues with folate) reads in 37 ms.
- 3D > Extract Ligand... turns a ligand of a PDB or mmCIF model into a 2D structure beside it, as one undo step, with the file coordinates kept as its conformer. Bond orders come from a built-in table of 30 common ligands (ATP, NAG, folate, glycerol and others); any other ligand gets bond orders inferred from its geometry, and the toast says "bond orders inferred". With several ligands a dialog asks which, with the focused one chosen.
- SD and MOL files whose records have 3D coordinates keep them: each record opens or imports as a structure with a 2D layout and the file's coordinates as its conformer, so it shows in 3D without Build 3D.
- Exports: 3D > Export 3D View as PNG (opaque or transparent) and as glTF (binary `.glb`: atoms as spheres and bonds as cylinders in element colours, 1 Å = 1 cm, for 3D viewers, slides and printing), and File > Export > Export 3D Structure... (MDL molfile of the shown conformer, SD file of every conformer with energy and method fields, PDB or XYZ, every hydrogen written; a PDB or mmCIF model saves its original file).
- Conformers follow the graph: an edit to a structure's atoms or bonds (element, charge, isotope, label, hydrogens, bond order, wedge, adding or deleting) removes its conformers in the same undo step, in the engine and in the window, and Undo brings them back. Moving atoms, colours and double-bond placement keep them.
- The MCP server has 60 tools, 8 of them new: `build_3d`, `conformers_3d`, `minimise_3d`, `scan_dihedral` and `measure_3d` for a structure's conformers, `open_3d_structure` for PDB, mmCIF, SDF and MOL files, `extract_ligand`, and `export_3d` for MOL, SDF, PDB or XYZ text. Each answer carries the method and engine version. See `docs/AGENTS.md` and `docs/3D.md`.

### Exit criteria

Checked in the built window under 4x CPU throttling, with Chromium's software WebGL:

- Ethanol drawn in 2D, Build 3D from 2D: shown 1.5 to 2.5 s after the command; Minimise Energy; C-O 1.420 Å from the engine and in the panel (expected 1.41 to 1.44). Pass.
- Taxol (11 stereocentres): built in 0.6 to 2.4 s with 11 of 11 CIP labels kept and 0 clashes. Pass.
- A PDB file with a pentapeptide, acetate and a water: File > Import placed a 3D object in cartoon with acetate in ball and stick and the water hidden, focused on the ligand, the file kept byte for byte (3041 bytes). Pass.
- Startup: the window ready in 0.76 to 1.20 s with no 3D code loaded; the first 3D View loads the panel and 3Dmol.js (581 kB, 170 kB gzip) once. Pass.
- Zero flash: restyling a 3D object on the page swapped its picture straight from the old one to the new one, with no placeholder or empty image in between, and kept one picture in the drawing. Pass.

### Changed

- The File > Open dialogs and Home's Open list `.pdb`, `.ent`, `.cif` and `.mmcif`. The 3D menu holds the whole 3D set with Display and Surface submenus; Insert gains Insert 3D View and 3D Structure File..., and File > Export gains Export 3D Structure....
- The media route of a drawing accepts PDB, mmCIF, SDF and MOL files as well as pictures and JCAMP-DX, which is how an imported structure file reaches the drawing.
- Copy, paste and Duplicate carry conformers and 3D objects, with the conformers' atom keys moved to the new atom ids; picture exports wait for the 3D object's picture.
- The MCP instructions, the `formchem://guide` resource and the workflow describe the 3D tools.
- The desktop app's file write route accepts `.glb`, `.cif`, `.mmcif`, `.ent` and `.jcamp`, so Export 3D View as glTF, saving an mmCIF model's original file and saving a `.jcamp` spectrum work there as they do in the browser (found by reading the code; the desktop save dialog has not been run).

### Known issues

- xtb and CREST are not offered. Plan question Q9 (optional downloads, or only programs the person installs and points to) is unanswered, so the default applies: user-installed by path only, and that path is not built yet. Every energy is a force-field energy.
- The model summary inside the import toast ("3041 atoms; chain A: protein, 5 residues; ligand A:ACT:301; 1 water (hidden)") stays in English in every language; the sentence around it is translated.
- Not verified: the desktop save dialog for the PNG, glTF and 3D structure exports (only the browser download ran); mmCIF in the window (the engine reader was checked with files, the panel was not); very large PDB files through File > Import, which carries the file to the window and back (the limits are 64 MB to read and 50 MB to upload; File > Open has no such round trip); undo of a picture update while the panel is open; the macOS desktop app.
- Surfaces are computed on the main thread, so a surface on a large protein holds the window for a while. ESP needs a structure's charges and is off for PDB and mmCIF models. glTF holds atoms and bonds only, not surfaces or cartoons.
- Measurements on a structure that is not placed as a 3D object last only while the panel is open.
- A 3D change checks that the structure did not change while the engine worked, then applies, without one lock around both; an edit landing in that moment could keep conformers made for the old structure.
- Ligands outside the 30-entry table get bond orders inferred from geometry; check them. Small-molecule CIF files are read in their unit cell without symmetry mates.
- Atropisomers and allene axial chirality, moved to this phase, are still not perceived.
- MMFF94s and UFF were exercised but not compared with reference energies.
- The desktop file associations do not list `.pdb`, `.cif` or `.ent` yet (the Open dialogs do).

### Under the hood

- New engine package `services/three_d/`: `molecule` (fragments to hydrogen-complete molecules, atom labels `a1`, `a1:h0`, `a5:x0`), `forcefield`, `build`, `verify` (stereo from 3D and clashes), `conformers`, `minimise`, `scan`, `measure` (geometry and partial charges), `export`, `structure`, `pdb`, `mmcif`, `molfile3d`, `ligand`, `readers`, `document` (PDB and mmCIF as drawings) and `stale` (the rule that drops conformers, run inside the store's apply).
- New routes in `routers/three_d.py`: `POST /api/documents/{id}/3d/build`, `/conformers`, `/active`, `/minimise`, `/scan`, `/open`, `/extract-ligand`; `GET /3d/measure`, `/charges`, `/molblock`, `/structure`; and `POST /api/3d/parse`.
- The window gains the 3D View panel, the 3Dmol.js wrapper and lazy loader, the Conformers, Dihedral Scan, Export 3D Structure and Extract Ligand dialogs, the model3d page renderer, FormChem's own glTF 2.0 binary writer, the 3D commands, one client for every 3D route (`engine/three-api.ts`) and the stale-conformer rule mirrored from the engine (`engine/stale.ts`).
- New dependency: `3dmol` 3.0.0 (BSD-3-Clause), with its packages `pako` 2.2.0 and 1.0.11 (MIT AND Zlib), `upng-js` 2.1.0, `iobuffer` 5.4.0 and `netcdfjs` 3.0.0 (all MIT). 3Dmol.js incorporates code from GLmol (taken under MIT), Three.js and jQuery (MIT); `NOTICE.md` quotes them and `THIRD-PARTY-NOTICES.txt` holds every licence text. RDKit's ETKDGv3, MMFF94, UFF and Gasteiger code was already shipped.
- `setup/notices.py` crashed on the two `pako` versions; it now reads nested npm packages by their path in the lock file.
- `docs/FORMAT.md` gains the `c` id prefix for conformers, the optional `expanded` and `scan` conformer keys, the `a1:h0` and `a5:x0` atom names, the `file` method, the camera's meaning, `focus.residue`, the snapshot replacement rule and structure files as media.
- Translations of the new strings into all 25 languages.

## 0.9.0 · 2026-12-03

Names, predictions and spectra: FormChem reads chemical names and writes them, offline and with no account, predicts 1H and 13C NMR spectra with its own rules, and opens measured spectra from JCAMP-DX files. Type or paste "aspirin" or "(2R)-butan-2-ol" and the structure is drawn; select a structure and the Analysis panel names it; predict its NMR spectrum and it lands beside the structure with every multiplet linked to its atoms; open an IR or NMR file and pick peaks, integrate and link peaks to atoms in the Spectrum editor. Every name and every predicted number says which method and version made it, and agents reach all of it through ten new MCP tools.

### New

- Insert > Structure from Name reads a name as you type, with a live preview, the formula, a confidence (high, medium or low) and the method that read it (FormChem's dictionary or its systematic parser), and draws it as one undo step. Names are read by FormChem's own offline engine: a dictionary of 629 common names (solvents, reagents, amino acids, sugars and nucleosides, drugs, natural products and everyday organics, each stored with its InChIKey) and a systematic IUPAC parser for chains to C20, rings and 49 ring parents, unsaturation, the common functional groups, esters, salts, amides, nitriles, multipliers to deca and bis to hexakis, functional class names, and R, S, E, Z, cis and trans.
- When a reading had to assume something ("propanol" read as propan-1-ol) or a name has two readings, the confidence drops to medium and the note says what was assumed. A name the engine cannot read is refused with the reason and the character where reading stopped; inverted index names ("Benzene, 1,2-dichloro-"), D- and L- outside the dictionary, impossible valences and locants that do not exist are refused rather than guessed.
- The Analysis panel has a Name section: the common name from the dictionary and the systematic name from FormChem's rule-based namer, each with its method. A systematic name is shown only when it reads back to the same structure (the same standard InChIKey); otherwise the section says why there is none, for example salts and mixtures, ring systems outside the table, or stereocentres outside the parent chain. Edit > Copy Name copies the first name.
- Pasting a chemical name onto the canvas opens Structure from Name already filled in with its structure, so Enter draws it; text that is not a name, or a name the engine cannot read, still pastes as text.
- Analysis > Predict 1H NMR Spectrum and Predict 13C NMR Spectrum add a predicted spectrum beside the selected structure (or the only one on the page), as one undo step. The prediction is FormChem's own increment method (FormChem increments 0.9.0), written for FormChem with no shift database: shifts per atom with a confidence and an uncertainty in ppm, signals grouped by symmetry, first-order multiplets with J values, integrals for 1H, proton-decoupled peaks for 13C, and notes for exchangeable protons, diastereotopic CH2, second-order patterns and amide rotamers. On a held-out set of 17 molecules it was never tuned on, the mean absolute error is 0.092 ppm for 1H and 1.12 ppm for 13C. The title on the page and the Spectrum editor's header name the method, its version and the frequency.
- A predicted spectrum keeps only its settings and its links to the structure; the curve is computed from the structure each time it is drawn. After you change the structure, Analysis > Refresh Predicted Spectrum (also on the spectrum's context menu) moves the multiplets, integrals and peaks to match, as one undo step.
- JCAMP-DX spectra: File > Open of a `.jdx`, `.dx` or `.jcamp` file makes a drawing with one spectrum per data block, and Insert > Spectrum from File adds them to the open drawing. FormChem's own reader handles IR, Raman, UV-Vis, mass spectra and 1D NMR, every compression form (AFFN, PAC, SQZ, DIF, DUP), XYDATA, XYPOINTS, PEAK TABLE, NTUPLES with real and imaginary NMR pages, LINK files with several blocks, shift references and observe frequencies, and checks the file as it reads it, repairing what it can and reporting the rest. The file is kept byte for byte inside the `.fchem` package.
- Spectra are drawn on the page as their technique is read: IR and Raman wavenumber and NMR shift decrease from left to right, UV-Vis wavelength and m/z increase, and the y axis is labelled from the file (Transmittance (%), Absorbance, Relative abundance, Intensity). Spectra zoom with the page and fetch finer data as you zoom in.
- The Spectrum editor (double-click a spectrum, or Analysis > Spectrum > Edit Spectrum) docks beside the canvas with its own plot: wheel zoom, drag to pan, box zoom, pick peaks in a dragged range, click to add or remove a peak, integrate a range and type the value an integral should read (the others follow), switch transmittance and absorbance, show a chosen range on the page, and a list of peaks, integrals and multiplets.
- Peaks, integrals and multiplets link to atoms both ways: Link Peak to Atoms uses the selected atoms or the atoms you click next; hovering an atom lights its peaks in every spectrum on the page, and hovering a peak, an integral or a multiplet lights its atoms.
- Analysis > Spectrum holds Edit Spectrum, Pick Peaks, Integrate, Link Peak to Atoms, Unlink Peak, Transmittance or Absorbance and Export Spectrum (a fresh JCAMP-DX file with its peak table, CSV of every point, or the original file), and a right-click on a spectrum offers the ones that apply to it.
- The MCP server has 52 tools, 10 of them new: `draw_from_name` and `name_structure` for names, `predict_nmr` and `predict_spectrum` for NMR prediction, and `open_spectrum`, `spectrum_data`, `spectrum_peaks`, `spectrum_pick_peaks`, `spectrum_integrate` and `spectrum_export` for spectra. Each answer carries the method, confidence where there is one, engine and version. See `docs/AGENTS.md`, `docs/NAMES.md` and `docs/SPECTRA.md`.

### Changed

- The File > Open dialogs (browser and desktop) and Home's Open list `.jdx`, `.dx` and `.jcamp`.
- The media route of a drawing accepts JCAMP-DX text as well as pictures, which is how an imported spectrum file reaches the drawing.
- Copy and paste carry spectra with their file and give pasted peaks, integrals and multiplets fresh ids.
- The MCP instructions, the `formchem://guide` resource and the workflow describe names, NMR prediction and spectra.

### Fixed

- Canvas text drawn with the class `fc-text` (TLC Rf labels and other captions) took the dialogs' 13 px font size on screen instead of its own; the dialog rule now applies to dialog paragraphs only.

### Known issues

- The namer gives a systematic name for about 56 percent of the dictionary's structures; it refuses rather than guesses for bridged, spiro and unlisted fused rings, salts, S and N oxides, phosphorus and metals, imines and azo compounds, and stereocentres outside the parent chain. The parser does not read hydro prefixes and added hydrogen ("pyridin-2(1H)-one"), multipliers above deca or stereo descriptors inside substituents.
- A misspelt name ("benzoic acdi") is refused from the first character rather than at the misspelt word.
- After a structure edit the predicted curve follows at once, but its multiplets, integrals and peaks move only after Refresh Predicted Spectrum.
- 1H multiplet labels can crowd at the default spectrum size (2.05 (s) and 1.25 (t, J = 7.0) touch for ethyl acetate).
- Predicted spectra are placed inside the page width but not its height; a third prediction on an A4 page can sit below the page.
- The Analysis panel has no NMR table yet (signal rows with the increments behind each shift); predictions show on the page and in the Spectrum editor.
- 2D NMR blocks are listed as not drawn, an NMR FID is shown as acquired without a Fourier transform, and of a GC-MS file only the first scan is drawn. Only synthetic test files were read; vendor files may carry quirks the reader has not met.
- The predicted shifts were measured against typical literature values written from general knowledge, not a cited data set; expect larger errors on crowded or unusual structures, as each atom's confidence and uncertainty say.
- `open_spectrum` opens a file as a new drawing; agents cannot yet insert a spectrum file into an existing drawing (the window's Insert > Spectrum from File can).
- The macOS desktop app was not run for this version; everything was checked in the browser window and through the MCP server in process.

### Under the hood

- New engine packages: `services/names/` (the pluggable name engine protocol and registry, the offline engine, dictionary, lexicon, ring table, parser, builder, stereo and namer), `services/nmr/` (environment, substituent groups, 13C and 1H rules, couplings, simulation, the predictor registry, the spectrum object and its refresh, and an accuracy script), and `services/spectra/` (the JCAMP-DX reader and writer, display, peak picking, integrals and baselines, the spectrum source registry). Data: `data/names/` holds the dictionary in seven files, written for FormChem.
- New routes: `/api/names/to-structure`, `/api/names/to-name`, `/api/names/engines`, `POST /api/documents/{id}/names/insert`, `/api/nmr/predictors`, `/api/nmr/predict`, `POST /api/documents/{id}/nmr/predict-spectrum` and `/nmr/refresh`, `/api/documents/{doc}/spectra/{obj}/data`, `/peaks`, `/integrals`, `/export` and `/api/spectra/parse`.
- The name engine and the NMR predictor are both registries: OPSIN or an online lookup can be registered in front of the offline name engine, and a data-backed NMR predictor in front of the increments, with no change to the routes, the window or the MCP tools.
- The window gains a spectrum object kind with a keyed page renderer and a data cache by zoom level, the atom link layer, the Spectrum editor, and the name, NMR and spectrum commands.
- numpy (BSD-3-Clause) was already installed with RDKit; the engine now imports it directly, so it is pinned at 2.5.5 and listed in `NOTICE.md`, with a section on FormChem's own names and NMR data. No other new dependency.
- `docs/FORMAT.md` says which spectrum files are kept and how (`media/[id].jdx`), that a peak's `y` is in the y mode shown when it was picked, and that normalising one integral rewrites them all.
- Translations of the new strings into all 25 languages.

## 0.8.0 · 2026-12-03

Agents: Claude Code, Codex, Cursor, Antigravity or any MCP client can now draw in FormChem directly. An agent opens and makes drawings, draws structures and reaction schemes from SMILES or molfiles, builds and edits them atom by atom, reads every structure back in machine form, and checks its own work with a picture drawn by the window's own renderer. Every change is one undo step you see as it lands, Agent activity lists every call with undo for the latest one, and Stop in the title bar shuts an agent out.

### New

- The MCP server has 42 tools, 28 of them new in this version, listed with every argument in `docs/AGENTS.md`.
- Drawings: `list_open_documents`, `new_document`, `open_document` (FormChem drawings, chemistry files and pictures that carry a drawing), `save_document` and `close_document`. A drawing an agent makes or opens is shown in the window at once.
- Drawing: `draw_from_smiles` and `draw_from_molfile` lay a structure out with FormChem's scored 2D layout and place it in free space beside or below what is on the page, never on top of it and never after a reaction arrow where it would read as a product. A reaction SMILES (`reactants>agents>products`) draws a whole scheme with its arrow and plus signs, as Insert Reaction does.
- Checking: `render` returns a PNG or SVG of objects, the selection or the page, drawn by the window's own renderer when a window is open, so the agent sees what you see, arrows, text and your display preferences included. `get_structure` returns SMILES, CXSMILES, InChI, InChIKey, a molfile, formula, masses and elemental analysis for one object, your selection or every structure. `validate` runs the structure check and `compute_properties` the Analysis panel's properties, each value with its method.
- Converting: `convert` and `batch_convert` convert text, a file or a whole folder with the same code as `./formchem convert` and `./formchem batch`, so the output is identical, with failed records listed and the CSV report written as the command line writes it.
- Editing by id: `get_atoms` lists every atom and bond of a drawing with its id, and 14 edit tools change the drawing by those ids: `add_atom` (in the freest direction, zigzag for chains), `add_bond`, `set_charge`, `set_atom`, `set_stereo` (R or S on a centre, E or Z on a double bond), `replace_substructure`, `delete`, `move`, `scale`, `align`, `clean_layout`, `add_arrow`, `add_text` and `add_reaction`.
- Every change an agent makes is one transaction and one undo step, labelled in Edit > Undo with the tool's name (Undo Draw from SMILES, Undo Add atom), and every answer to a change carries the structure it now holds (ids, SMILES, InChIKey, formula, warnings) and a picture of it.
- Window > Agent Activity opens a panel with every call agents made, newest first: tool, arguments, duration, status, agent and drawing, with a filter by agent and Clear. Undo on a row undoes that call while it is still the latest step of its drawing, and a click on a row opens the drawing and selects what the call changed.
- While an agent changes the drawing you are looking at, the title bar shows which agent is editing, with Stop, the edge of the canvas lights up and what the call changed flashes for a moment (no animation under reduced motion). Stop refuses that agent's next calls and withdraws Always allow, until you allow it again in Agent activity.
- The agent token: HTTP MCP requests now carry a token, kept in `agent-token` in the data folder and readable by you only. `./formchem agents token` prints it, `./formchem agents install` writes it into the agent configs, and the Agents dialog shows the setup lines with the token filled in.

### Changed

- The HTTP MCP endpoint (`http://127.0.0.1:8220/mcp`) refuses requests without the agent token (401, with a message that says where the token is). If an agent that worked with 0.7.0 stops connecting, run `./formchem agents install` again in the FormChem folder, which writes the token into `.mcp.json`, Codex's, Cursor's and Antigravity's configs, or add the header `Authorization: Bearer` followed by the output of `./formchem agents token` to the client's FormChem entry. Clients that start FormChem over stdio (`./formchem mcp`) and FormChem's own agent tabs need nothing: they send the token themselves.
- The prompt that the chat panel copies for an outside agent says how to send the token.
- The MCP instructions, the `formchem://guide` resource and `get_context` describe the drawing tools; `get_context` reports `drawingTools: true`.

### Fixed

- Water and other lone small molecules were drawn hydrogen last (OH2, SH2, ClH). They are drawn H2O, H2S, HCl, HF and HBr, as chemists write them, and a plus sign next to them no longer lands on their hydrogens.
- A lone `[H+]` (in reaction SMILES such as `CCO.CC(=O)O>[H+]>CC(=O)OCC.O`) got no 2D coordinates and a note that it was drawn as a row of atoms.
- Formula text over a reaction arrow (such as NaOH) was read as an agent; it is read as conditions, as the drawing format says.
- An engine error after a translated "Could not ..." prefix stayed in English; the whole message is translated now, and each Analysis panel warning and each Standardise step detail translates on its own.
- Saving settings from two places at once (Always allow in the agent question while a preference was saved) lost one of the changes.
- An agent call you had undone showed as done again in Agent activity after a later edit.

### Known issues

- The 0.5.0 and 0.6.0 tools (`perceive_reactions`, `map_reaction`, `export_reaction`, `reaction_stoichiometry`, `properties`, `check_structure`, `stereo`, `substructure`) still need `doc` when several drawings are open; the 0.8.0 tools use the drawing the window shows.
- Read-only calls show no drawing in Agent activity.
- `draw_from_name` is not there yet: drawing from a chemical name waits for the open decision on how name to structure ships (question Q7 of the plan). Use SMILES.
- `perceive_reactions` lists the conditions text below an arrow before the text above it.
- Lone ions drawn from a SMILES with several lines (NH3 beside HO-) can sit very close, because that row does not allow for label widths.
- The macOS desktop app was not run for this version, and no real Claude Code or Codex client was connected to it: the agent tools were checked with the stdio transport, curl and a browser window.
- Agents cannot type amounts into the Stoichiometry panel, and the export and copy commands still hand their file to you, not to the agent (`convert` returns text to the agent instead).

### Under the hood

- New engine modules: `services/agent_out.py` (render through the window, the shared write result, placement in free space), `services/agent_draw.py` (structures and reaction schemes as one set of ops), `services/agent_edits.py` (the edit tools as pure document edits), `services/agent_convert.py` (convert and batch through `services/batch.py`), `services/agent_log.py` (the call log), `core/agent_token.py` and `routers/agent_activity.py`.
- New routes: `GET /api/agents/calls`, `POST /api/agents/calls/clear`, `POST /api/agents/calls/{id}/undo`, `POST /api/agents/stop`, `POST /api/agents/allow` and `GET /api/agents/token`; the live socket adds `agentCall`, `agentUndoable`, `agentAccess` and `agentCallsCleared`. Each finished call is kept as a JSON line in `Agent log` in the data folder.
- The window answers three new window tools for the engine: `render`, `selection` and `show`. When no window is open, or it does not answer in 25 seconds, the engine draws the structures itself in the journal style and says so.
- The engine's store tells its services about every applied change, undo and redo, which is how Agent activity knows which call is on top of each drawing's undo stack.
- `docs/FORMAT.md` says plainly that text with `formula` set in an arrow's band is conditions.
- No new dependency.
- Every new menu item, panel and message is translated into all 25 languages.

## 0.7.0 · 2026-12-03

Formats and exchange: FormChem now reads and writes the common chemistry files, exports pictures that open again as editable drawings, copies and pastes in many forms and converts whole files from the command line. It also fixes everything the first desktop test found: the slow start on macOS, the crowded Taxol layout, the overlapping Analysis panel and the clipped menus, and it adds the dark page, resizing on the sheet and a choice of grids.

### New

- File > Export saves pictures as PNG, SVG, PDF or EPS. Export Picture... opens a dialog for the whole page, the selection or each structure as its own file, with the resolution (72 to 600 dpi, 300 by default), a transparent or white background, the scale, the margin and "Keep the editable drawing inside the file". SVG keeps its labels as text with subsets of the label fonts embedded; PDF and EPS draw the labels as outlines, and PDF adds a hidden text layer so the labels can be searched and copied.
- A picture exported with the drawing kept inside opens again as the same drawing through File > Open, with the same structures, wedges, arrows and reaction steps, and pastes back editable.
- File > Print... (`Ctrl+P`, `Cmd+P` on macOS) prints the page, or only the selection in its place on the page, at real size. The dark page never prints.
- Chemistry files in and out: MDL molfile (V2000, and V3000 when the drawing needs it), SD files with their data fields, RXN, RD files, SMILES, CXSMILES, reaction SMILES, SMARTS, InChI, InChIKey (write only), CML, CDXML and CDX. File > Export also has Export as CDXML..., Export as Molfile... and Export as SMILES...
- After a file from another program opens, a short note says what was lost or changed on the way in (such as text that was approximated or a record that could not be read), and Details lists every item with its count. Nothing in the file on disk changes.
- File > Import... brings one or more files (chemistry files, FormChem drawings and pictures that carry a drawing) into the drawing you have open, in free space beside what is there, selected, as one undo step per file. An SD file brings up to 50 structures in a table, and the note says how many were left out.
- The clipboard: Copy (`Ctrl+C`) puts the drawing on the clipboard for FormChem, as SMILES for text editors and as a picture for other programs. Edit > Copy As has SMILES, CXSMILES, Molfile, InChI, InChIKey, SMARTS, SVG, PNG and CDXML. Paste reads FormChem drawings, pictures that carry a drawing, and every text format above, at the pointer, as one undo step. Edit > Paste Special... (`Ctrl+Shift+V`) lists what the clipboard holds and pastes the one you pick.
- Structure > Standardise... cleans up the selected structures, or every structure on the page: normalise functional groups, remove salts and solvents, keep the largest fragment, reionise, neutralise, the canonical tautomer, remove isotopes, stereochemistry or explicit hydrogens. A preview shows the structure before and after, and Apply is one undo step.
- A command line: `./formchem convert` converts a file between formats (10,000 SD records to SMILES in about 1.5 seconds), `./formchem batch` converts a whole folder, `./formchem descriptors` writes the Analysis panel's properties to a CSV file and `./formchem render` draws every record as an SVG or PNG picture. Each one can standardise first, and records that fail are listed with their reason without stopping the run.
- The dark page: the drawing page shows dark with light bonds and labels, on by default, as in FormTxt. View > Dark Page and Preferences > Interface > Page turn it off. Element colours stay recognisable, and exports, printing and copies keep the real colours.
- Resizing on the sheet: drag a corner handle of the selection to make the structures larger or smaller (`Alt` scales about the centre, `Shift` in 10 percent steps). Arrange > Scale... sets a percentage or a bond length, and Scale Up 10% and Scale Down 10% (`Ctrl+Alt+=` and `Ctrl+Alt+-`, `Cmd+Option` on macOS) step it. Line widths, labels and text grow with the structure unless you turn off Arrange > Scale Labels and Text with Structures. Zoom still only changes the view.
- Grids: View > Grid offers lines, dots, crosses, isometric, isometric dots, hexagonal and hexagonal dots, with the spacing (5 mm, 1/4 in, 10 pt, the bond length or any value), a major line every few cells and a faint, normal or strong look. Grid Settings... previews on the page. Each drawing keeps its own grid when saved, and Preferences > Drawing > Grid sets the default for new drawings.
- Snap to Grid puts new bonds, chains, rings, arrows and shapes on grid points, and moves and handle drags follow it. On an isometric or hexagonal grid at the bond length every atom of a chain or a six-membered ring lands on a grid point. Hold `Alt` (`Option`) to place freely.
- Agents can run the new commands through `run_command`: the exports and Print, Copy As and Paste Special, Standardise, Scale, Dark Page, the grid commands and Snap to Grid.

### Improved

- 2D layout tries several layouts of a structure, scores each for atoms and labels that touch or bonds that cross, and then swings crowded substituents apart. Clean Up keeps the result close to what you drew, and SMARTS queries are laid out the same way.
- The Analysis panel's rows wrap instead of cutting values off, and the label always keeps its own column. The m/z row shows [M+H]+ for a neutral molecule and the ion's own m/z for a charged one.
- Menus that do not fit beside the document title fold into a More menus button at the end of the menu row, and the keyboard reaches them as before.
- Duplicate keeps stereo groups, R-groups and reaction steps.
- CDXML and CDX drawings bring their arrows, plus signs and text with them, and a scheme of several reaction steps is laid out as a chain.
- Error toasts, the Lipinski verdict, the structure check counts and similar status text are readable in the light themes.
- Every new menu item, dialog, panel and message is translated into all 25 languages.

### Changed

- On macOS the engine now ships as a folder inside the app (`Contents/Resources/engine`) instead of one file that unpacked itself at every launch.
- Copy as SMARTS moved into Edit > Copy As.
- `Ctrl+C`, `Ctrl+X` and `Ctrl+V` on the canvas copy, cut and paste the drawing. Copy with nothing selected copies the whole page.
- On macOS, Cut, Copy, Paste and Select All in the system Edit menu are the system's own items, so they act on the drawing as well as in text fields. The Linux and Windows desktop windows may now read and write the clipboard from script, which Edit > Paste needs there.
- The British spelling is used throughout: Standardise, Neutralise, Normalise.

### Fixed

- The macOS app took about 30 seconds to open. Its engine was one file that unpacked RDKit, Indigo, numpy and Python, several hundred megabytes and hundreds of libraries, into a new temporary folder at every launch, and macOS checked every unpacked library again each time. On macOS the engine now ships already unpacked as a folder inside the app, so nothing is unpacked at launch. On Linux the same change took the engine's start from 1.5 seconds to 0.55 seconds. This was not yet measured on a Mac: no macOS build was made for this version.
- Text overlapped in the Analysis panel: Elemental analysis and other long values ran into their labels or were cut off at narrow panel widths.
- The Help menu was clipped behind the document title when the window was not wide enough for every menu.
- Escape did not close an open menu while the canvas had the keyboard focus.
- Agents were refused commands right after a keyboard edit (such as Undo after `Ctrl+V`), because the engine still held the state from before the edit.
- Crowded 2D layouts: in Taxol the substituent labels around the taxane core touched each other. Taxol, erythromycin and vancomycin now insert with no touching labels.
- Export SMARTS in the desktop app saves a file instead of copying the SMARTS.
- The m/z row of the Analysis panel showed only a dash.

### Known issues

- The macOS paths were not run for this version: the launch time of the one-folder engine, the signed build, the native save and folder dialogs, printing, the clipboard and the system Edit menu in the macOS app.
- Paste from the canvas right-click menu may still show WebKit's small Paste prompt on macOS, which you have to click; `Cmd+V` and Edit > Paste do not.
- Under the dark page, pictures placed in a drawing that use very saturated light colours (pure yellow, for example) show beige or brick on screen. Exports and printing keep the real colours.
- A PNG that another program put on the clipboard as image data pastes as a plain picture in Chromium-based windows (Windows and browsers), because Chromium strips the embedded drawing. Copying the PNG file itself, or FormChem's own Copy as PNG, keeps it editable.
- Chemical names are not read yet: pasting "aspirin" gives a text object with a note. Name to structure is planned for a later version.
- Bridged polycycles such as morphine still have a bond crossing a ring in the 2D layout, because the layout only moves substituents, not ring systems.
- The engine on Linux and Windows still ships as one file, so it unpacks at every launch (about 1.5 seconds on Linux).
- CDXML and CDX are read and written through Indigo, which does not carry colours, fonts, the bond length, line breaks in text, curved arrows (written straight), structure names and data, or R-group members on reading. Query structures cannot be written as CDX.
- EPS files were checked by reopening them, not by drawing them with a PostScript viewer.
- The command line runs from the source tree; the desktop app does not include it yet.
- 3D View and the other 3D commands arrive in 0.10.0.

### Under the hood

- New engine routes: `GET /api/formats` (every format with what it loses), `GET /api/documents/{id}/export`, `POST /api/chem/export`, `POST /api/documents/import` (reads a file for File > Import without opening it), `POST /api/files/write` (writes a file the window chose), `/api/pictures/fonts` and `/api/pictures/convert`, `/api/analysis/standardise` and `POST /api/commands/state`. `POST /api/chem/parse` also takes base64 for binary files. They are documented in `docs/FORMATS.md`; the command line is in `docs/CLI.md`.
- Import and export report items share one shape (a stable code, a count, a sentence and a severity), so the list of what a format will lose before saving and the report after saving agree.
- PDF and EPS come from FormChem's own small writer in the engine, with fontTools 4.69.1 (MIT) for the font subsets and label outlines; it is the one new dependency. Pictures are drawn from the document model off screen, never from the live canvas, so the dark page cannot reach them.
- Batch conversion reads files record by record through one stream reader and never builds drawings, which is what keeps 10,000 records near a second.
- The window tells the engine which commands are on within about 120 ms of any edit, and the engine no longer refuses a command from its copy: the window decides.
- The drawing format gains the optional `style.grid`. Documents without it open and save unchanged.
- The selection, hover and warning marks moved into their own SVG layer above the drawing, so the dark page filter leaves their colours alone.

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
