# Drawing

How to draw and tidy structures. Every gesture, hover key or command is one undo step (`Mod+Z`; Redo is `Shift+Mod+Z` or `Mod+Y`). Part of the [User Manual](User-Manual); the developer's view is on [Drawing](Drawing).

## Tools

Press a tool's letter with the pointer away from atoms and bonds, or click it on the rail. `Shift` with the letter steps to the next tool in that group; hold or right-click a rail button for its flyout.

| Key | Tool | What it does |
| --- | --- | --- |
| `V`, `L` | Selection, Lasso | Select, move, rotate (the round handle) and scale (the corner handles) |
| `B` | Bonds | Single, double, triple, quadruple, wedge, hashed wedge, hollow wedge, plain hashed, wavy, bold, dashed, dative, crossed double, aromatic. A click grows a bond until the atom is full; a double-click on a bond cycles single, double, triple |
| `C` | Chain | Drag out a zig-zag chain; type digits while dragging to set its length |
| `R` | Rings | Benzene, cyclopentadiene, rings of 3 to 8 and two chairs. Click a bond to fuse, an atom for a spiro ring, drag from an atom to turn the ring. `Mod`+click gives benzene with a circle, `Shift`+click swaps a ring's Kekule form. The Template tool is in this group: pick a template, then click an atom to attach it or a bond to fuse it |
| `A` | Atom Label | Type a label: elements, charges, abbreviations such as OMe or CO2H |
| `T` | Text | Text blocks, and tables, TLC plates, images and captions in its flyout |
| `W`, `P`, `K`, `G`, `O` | Arrows, Symbols, Brackets, Shapes, Orbitals | The annotation tools ([Reactions and annotations](Manual-Reactions-and-Annotations)) |
| `E` | Eraser | Click or drag across what to remove |
| `H`, `Z` | Hand, Zoom | Pan (or hold `Space` with any tool); zoom in, `Alt`-click to zoom out |

Zoom with `Mod` and the mouse wheel, or View > Zoom In (`Mod+=`), Zoom Out (`Mod+-`), Zoom to Fit (`Mod+0`) and Actual Size (`Mod+1`).

## Hover keys

Point at an atom or a bond without clicking and press a key.

- **On an atom**: `O`, `N`, `S` and the other element letters change the atom (`L` is chlorine, `Shift+B` bromine; two letters within 600 ms make a two-letter symbol). `1` to `9` grow a carbon chain, `Shift+3` to `Shift+8` a ring, `Alt+B` a phenyl. `+` and `-` change the charge, `.` adds a radical. `'` shows or hides the atom number, **/** opens Atom Properties, `=` opens the abbreviation picker.
- **On a bond**: `1`, `2`, `3` set the order, `W` and `H` wedge and hash, `C`, `L`, `R` place a double bond centred, left or right. **/** opens Bond Properties.
- **On nothing**: `Enter` reopens the last label at the last atom.

While the pointer rests on an atom or bond its hover keys win over the tool letters, and the status bar says so. Help > Keyboard Shortcuts lists them all.

## Drawing with the keyboard

Click the page once (or `Tab` to it) and press `Enter`: a keyboard cursor lands on the first atom, or places a carbon on an empty page. Arrow keys follow bonds; `Enter` then an arrow adds a bond in that direction; every hover key works on the atom or bond under the cursor; `Shift+F10` or the context-menu key opens its menu; `Escape` leaves. View > Focus Structure (`Alt+Mod+A`) does the same from anywhere and speaks each step through your screen reader.

## Structures without drawing

- Insert > Structure from SMILES..., Structure from Name..., Biopolymer from HELM..., Template... (260 molecules) and Glassware....
- Structure > Atoms > Periodic Table... (`Shift+Mod+E`) sets the atom tool's element and keeps your recent elements.
- Paste any structure text: SMILES, molfile, InChI, a name ([Files, export and printing](Manual-Files-and-Export)).
- File > Open or File > Import... a chemistry file.

## Tidy and arrange

- **Structure > Clean Up Structure** (`Shift+Mod+K`) tidies bond lengths and angles near what you drew. **Lay Out Structure** draws it afresh and keeps the layout with the fewest touching labels and crossing bonds.
- **Structure > Join Atoms** (`Shift+Mod+J`) merges two selected atoms of different structures. Fixed Bond Length and Flip Keeps Wedges are switches in the same menu.
- **Arrange** has the stacking order, Align, Distribute, Rotate, Group (`Mod+G`), Ungroup (`Shift+Mod+G`), Integral Group, Renumber Compounds, and Scale... with Scale Up 10% (`Alt+Mod+=`) and Scale Down 10% (`Alt+Mod+-`).
- With the Selection tool: a second click on a group selects inside it, `Escape` goes back up, a triple-click selects the whole group or scheme, `Alt`+click on an atom sets the point a rotation turns about, `Shift` rotates freely, and the arrow keys nudge 1 pt (`Alt` 10 pt, `Shift` 0.1 pt).
- View > Smart Guides lines up shapes and text as you drag them.

## The page, grids and styles

- The page is dark by default (View > Dark Page). Exports, printing and copies always keep the real colours.
- View > Grid picks lines, dots, crosses, isometric or hexagonal grids and Grid Settings...; the grid starts hidden. Snap to Grid snaps shapes, arrows and text, and atoms too when Snap Atoms to Grid is on (hold `Alt` to place freely). View > Show Rulers adds rulers and guides.
- New drawings take their style from Preferences > Drawing. Format > Document Style... shows the drawing's style values; Apply Style to Document rescales every structure to the style's bond length; Apply Style to Selection styles only the selection; Export Style... and Import Style... carry a style as a `.fcstyle` file.
- Format > Object Style... sets stroke, fill, gradient, opacity, shadow and orbital fill. Format > Colour... colours the selection. Format > Text and Label Position format texts and atom labels. In a text, `Enter` finishes and `Shift+Enter` starts a new line.

## Pages

A drawing can have several pages, shown as tabs under the canvas. View > Pages and the tab strip's menu add, duplicate, delete and move pages; `Mod+PageDown` and `Mod+PageUp` step through them. File > Page Setup... sets the size and orientation of one page or all, poster tiles, an auto-grow canvas, margins, and a header and footer with `{page}`, `{pages}`, `{file}` and `{date}`. Fit Page to Drawing shrinks a page to the drawing plus its margin.

## Touch

On a touch screen (Android, or a touch laptop) tap a tool, then tap or drag on the page as you would click or drag with a mouse. Hover keys need a keyboard and a pointer that can rest on an atom; without them, select the atom or bond and use the menus (Structure > Atoms > Atom Properties..., Format, Arrange). FormChem has no long-press gesture of its own; whether a long press opens the right-click menu depends on the device. See [Android and touch](Manual-Android).
