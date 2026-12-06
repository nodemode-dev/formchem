# Annotations

Everything on the page that is not a structure: arrows, symbols, brackets, shapes, tables, TLC plates, orbitals, pictures and captions, plus arranging and grouping them, the template library, Find and the rulers. All of it arrived in 0.5.0. Each gesture is one undo step, and `Escape` cancels a gesture in progress. How each object is stored is in [`docs/FORMAT.md`](https://github.com/nodemode-dev/formchem/blob/main/docs/FORMAT.md).

## The tools

| Key | Group | Tools | What a click or drag does |
| --- | --- | --- | --- |
| `W` | Arrows | Reaction, equilibrium, retrosynthetic, resonance, no-go, dashed, line, electron-pushing, fishhook | Drag from tail to head; a click places an arrow four bond lengths long. `Shift` snaps to 15 degrees, `Alt` picks the other kind (equilibrium to unbalanced, resonance to reversible, no-go cross to slash, forward to dashed). |
| `P` | Symbols | Plus, equals, adduct dot | Click to place; the sign snaps to the centre line of the structure beside it (`Alt` places it exactly). |
| `K` | Brackets | Round, square, curly | Drag around atoms; a click on a structure brackets all of it. A repeat unit with two crossing bonds is labelled `n`. Double-click a bracket to change its label. |
| `G` | Shapes | Rectangle, rounded rectangle, ellipse, polygon, line and polyline | Drag a box (`Shift` square, `Alt` from the centre) or click for a default size. Lines: drag for a line, or click point by point and double-click (or click the first point) to finish a polyline. |
| | Table | Table | Drag to size: the cell count follows the drag (48 by 18 pt cells); `Shift` styles the first row as a header. |
| | TLC | TLC plate | Drag a plate; it gets one lane per 20 pt of width. Click on a plate to add a spot to the nearest lane at that height (Rf to 0.01). |
| | Image | Image | Choose a PNG, JPEG, GIF, WebP or SVG file; a click places it at its natural size (at most 240 pt), a drag fits it into the box. Also Insert > Image... |
| `O` | Orbitals | p, s, d, dz2, sp, sigma, pi | Click to place, drag to size and turn; dropped on an atom, it stays on that atom. |
| `T` | Text | Text, Caption | `Shift+T` steps to Caption: click a structure to attach its name under it; `Ctrl`-click (`Cmd` on macOS) adds the next compound number in bold. |

Insert > Arrow, Shape and Table pick the same tools.

## Electron-pushing arrows

Start the drag on an atom, on a bond, or (when the atom shows lone pairs) on its lone pair; hold `Ctrl` or `Cmd` at the press to start on the atom itself. End on an atom, a bond, or in the space between two atoms where a new bond forms. The arrow bends 90 degrees away from the structure (`Alt` flips the bulge); the fishhook draws a half head (`Shift` for the other side). Both ends follow their atoms when the structure moves. Hover an atom and press `:` to add lone pairs first.

## Handles

With the selection tool, a single selected object shows its handles: an arrow's tail, head and bend (the round handle), a line's points, or eight handles around a shape, picture, bracket, table or TLC plate. Drag one to reshape; `Shift` snaps arrow ends to 15 degrees and the bend to 15 degree steps. Dragging an anchored arrow end frees it. Pictures keep their proportions; tables scale their columns and rows.

## Captions

A caption belongs to its structure: move the structure and the caption follows; drag the caption and it stays where you put it relative to the structure. Compound numbers count up from the highest number already on the page.

## Arrange and group

| Command | Keys |
| --- | --- |
| Arrange > Bring to Front | `Ctrl+Shift+]` |
| Bring Forward | `Ctrl+]` |
| Send Backward | `Ctrl+[` |
| Send to Back | `Ctrl+Shift+[` |
| Group | `Ctrl+G` |
| Ungroup | `Ctrl+Shift+G` |

Align, distribute, flip and rotate work on objects as on structures. A click on any member of a group selects the whole group; `Alt`-click or a double-click reaches the member. Deleting a group deletes its members. Shapes and pictures are drawn behind structures, so a filled box never hides a label.

## Templates

Insert > Template... opens the library of 260 whole molecules, and Insert > Glassware... the glassware drawings; both are described on the [Templates](Templates) page, with the Template tool that attaches a template to an atom or fuses it onto a bond.

## Find

Edit > Find... (`Ctrl+F`) searches text objects, captions, table cells, atom labels (with their hydrogens, so `OH` also finds `HO`), abbreviations, element symbols, formulas (`C2H6O` finds ethanol and dimethyl ether) and SMILES (compared in canonical form). The bar shows "n of m"; `Enter`, `Shift+Enter`, `F3` and `Shift+F3` step through the matches, and the view pans only when a match is off screen. Match Case narrows the search. Replace (`Ctrl+Alt+F`) changes text objects, captions and table cells and keeps their formatting; Replace All is one undo step. `Escape` closes the bar. Stoichiometry tables bound to a reaction are not searched, because their numbers are worked out rather than stored.

## Rulers

View > Show Rulers shows rulers along the top and left edges of the canvas; they lie over the edges, so turning them on does not move the drawing, and the setting is remembered. They count in the drawing's units; click the corner square to switch between pt, mm, cm and in for this window. Drag out of a ruler to place a guide, drag a guide back onto the ruler to remove it, or use View > Clear Guides. Guides belong to the window and are not saved in the file, and tools do not snap to them yet.

## Not yet

`Enter` does not finish a polyline, and there is no free-form pen tool. Brackets do not tilt for slanted bonds, and a bracket's connectivity and copolymer kinds have no control in the window.

## From 0.14.0

- **Tables**: click a cell with the Table tool, or use Edit Table Cell on its right-click menu, to type in it; `Tab` and `Shift+Tab` move between cells, and with Auto-Grow Table on the column widens and the row grows to fit, and `Tab` past the last cell (or `Enter` in the last column) adds a row, all in one undo step with the text. Add Table Row and Add Table Column are on the same menu. Stoichiometry tables are edited in the Stoichiometry panel instead.
- **TLC plates**: drag a spot to move it (its Rf changes as you drag, across lanes too), `Alt`-drag to copy it, `Shift`-drag to resize it, and `Mod`-click or `Delete` over a spot to remove it; deleting a lane's last spot removes the lane when the plate has another. Drag a lane's origin tick to reorder lanes, and click under a lane to type its label. The plate's right-click menu adds, duplicates and deletes lanes and shows Rf values. The Rf values are kept with the plate for notebooks and agents.
- **Object Style...** (Format menu, or the right-click menu of a shape, line or orbital) sets stroke, dash, colour, fill (solid or a linear gradient), opacity and shadow, and an orbital's fill (filled, hollow, shaded) and phase.
- **Symbols**: Insert > Symbol adds Heat (Δ), Light (hν) and Arrow-Equals above the selected arrow.
- **Selection**: a second click on a selected group selects inside it, `Escape` selects the group around it, a triple-click selects the outermost group or the reaction scheme, and Arrange > Integral Group makes a group that is always moved whole.
