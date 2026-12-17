# Reactions and annotations

How to draw reaction schemes and the arrows, brackets, shapes, tables and other objects around structures. Part of the [User Manual](User-Manual); the developer's pages are [Reactions](Reactions) and [Annotations](Annotations). On Android reactions say "Not available on Android" ([Android and touch](Manual-Android)).

## Drawing a reaction

1. Draw the reactants.
2. Press `W` (Arrows), or choose Reaction > Add Reaction Arrow, and drag an arrow after them.
3. Draw the products after the arrow. Put plus signs (`P`, Symbols) between structures.
4. Put reagents and conditions above and below the arrow, as structures or as text (`T`).
5. Several arrows in a row make a multi-step scheme.

Or paste one: Reaction > Insert Reaction from Clipboard reads reaction SMILES, RXN and RD.

## Reaction commands

| Command | What it does |
| --- | --- |
| Perceive Reactions | Reads every arrow on the page into steps with reactants, products, reagents and conditions. Running it again changes nothing that did not move. |
| Set Reaction Roles... | Sets the role of the selected objects by hand when perception read one wrongly. Roles you set by hand are kept. |
| Map Atoms, Clear Atom Mapping | Numbers each reactant atom with the product atom it becomes and marks the bonds that break, form or change; Clear removes them. |
| Check Balance..., Balance Reaction | Compare the atoms on both sides and suggest coefficients. |
| Space Reaction | Puts a scheme on one line with even gaps and its arrows stretched to their conditions; on a narrow page it wraps with a dog-leg line. Space Reaction, Repeat Structure at Wraps repeats the structure at the wrap instead. |
| Fit Arrows to Conditions | Stretches arrows to their conditions. |
| Conditions as Footnotes | Letters each step (a), (b) and moves its conditions into one footnote under the scheme. |
| Set Atom Map Number..., Reacting Centre | Number atoms by hand, and mark a bond as formed, broken, changed in order or stereo, or unchanged. |
| Stoichiometry Panel, Insert Stoichiometry Table | Open the grid under the page, or put it on the page as a table. |
| Copy Reaction As, Export Reaction | Reaction SMILES and RXN on the clipboard or in a file. |

The canvas draws a badge on each arrow: a green tick when the step is balanced and fully mapped, amber with the mapped count otherwise.

## Stoichiometry

Reaction > Stoichiometry Panel (also in View) opens a grid under the page. For each reactant type a mass, a volume with density, a concentration, equivalents or purity; set the scale in mmol and the isolated mass. FormChem works out the moles, the limiting reagent, the theoretical yield and the yield. For 65 common solvents and reagents the density comes from FormChem's own table when you leave it empty. Copy the grid as text, save it as CSV, or use Insert Stoichiometry Table to place it on the page.

## Arrows, symbols and brackets

- **Arrows** (`W`): fifteen kinds, among them the Electron-pushing arrow and the Fishhook arrow. A curved arrow's ends attach to atoms, lone pairs and bonds and follow them when you move the structure.
- **Symbols** (`P`): Plus sign, Adduct dot, Equals sign and the others in the flyout. Insert > Symbol adds Heat, Light and Arrow-Equals.
- **Brackets** (`K`): Round brackets, Square brackets and Curly braces. A structure inside repeat-unit brackets shows its polymer formula in the Analysis panel.

## Shapes, tables, TLC plates and orbitals

- **Shapes** (`G`): Rectangle, Rounded rectangle, Ellipse, Polygon, and Line and polyline. Format > Object Style... sets stroke, fill, gradient, opacity and shadow.
- **Tables** (Insert > Table, or the Text tool's flyout): edit cells on the canvas, `Tab` to the next cell; Format > Table adds rows and columns and turns on Auto-Grow Table.
- **TLC plates** (the Text tool's flyout): drag spots, `Alt`-drag to duplicate, `Shift`-drag to resize. Format > TLC Plate adds, duplicates, deletes and labels lanes and shows Rf values.
- **Orbitals** (`O`): orbital lobes from the tool's flyout; Format > Object Style... sets their fill and phase.
- **Images and captions**: Insert > Image... places a picture; captions follow the structure they belong to, and Arrange > Renumber Compounds renumbers compound numbers.

## Arranging

Arrange > Align, Distribute, Rotate, Group, Ungroup and the stacking order work on any mix of structures and objects. Group (`Mod+G`) keeps objects together; Integral Group makes a group that is always moved whole.
