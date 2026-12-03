# Reactions

From 0.5.0 FormChem reads a drawn scheme as a reaction: which structures react, which are reagents, what the conditions are. It can then map the atoms, check the balance and work out the amounts. Everything here is in the Reaction menu, and every change it makes is one undo step. The engine side, with every route, is [`docs/REACTIONS.md`](https://github.com/nodemode-dev/formchem/blob/main/docs/REACTIONS.md).

## Draw the scheme

1. Draw or insert the structures (Insert > Structure from SMILES, a template, or the drawing tools).
2. Pick the arrow tool (`W`, or Reaction > Add Reaction Arrow) and drag from the reactants towards the products. `Shift` snaps to 15 degrees; `Alt` draws the arrow's other kind (an equilibrium becomes unbalanced, a forward arrow dashed).
3. Put plus signs between structures with the symbol tool (`P`); a plus snaps to the centre line of the structure beside it.
4. Put reagents above or below the arrow, as structures or text (`T`), for example "reflux, 2 h".

Several arrows in a row make a multi-step reaction: the product of one step is the reactant of the next.

## Perceive Reactions

Reaction > Perceive Reactions reads every reaction arrow on the page and stores its steps:

| Role | Where it sits |
| --- | --- |
| Reactants | before the arrow's tail, within 2.5 bond lengths of the arrow's line |
| Products | after the arrow's head, within the same distance |
| Reagents | between the tail and the head, within 1.5 bond lengths of the arrow |
| Conditions | text in that same band |

The nearest structure on each side takes the role; the next one joins it only across a plus sign or a gap under one bond length. Captions never take a role. Resonance, electron-pushing, fishhook, plain, fragmentation and dissociation arrows are not reaction steps; a retrosynthetic arrow reads from right to left.

Running it again keeps the same reaction ids, your amounts and coefficients, and changes nothing when nothing moved. Steps read from a reaction file keep the roles the file gave, and so do steps whose roles you set by hand.

## Set Reaction Roles

When perception reads a role wrongly (water drawn after the arrow that should count as a reagent, a catalyst structure on the line), select the structures or text and choose Reaction > Set Reaction Roles.... The dialog lists the step's members and the selected objects, one row each with a role: Reactant, Product, Agent, Condition or None. Apply changes them as one undo step and marks the step's roles as set by hand, so Perceive Reactions keeps them from then on. Coefficients and stoichiometry amounts of an object that left its side are removed in the same step. Structures, text, captions, groups, pictures, shapes and tables can take a role; the arrow cannot. The command works on the step touching the selection, and perceives the page first when it has no step. Agents run it without the dialog: `run_command {id: "set-reaction-roles", params: {role: "agent", objects: [...]}}`.

## Map Atoms

Reaction > Map Atoms numbers each reactant atom with the product atom it becomes and marks the bonds that break, form or change order (it perceives first when the page has no step yet). The toast says whether every atom was mapped. Clear Atom Mapping removes the numbers and marks. Map numbers show next to the atoms.

A command acts on the step whose arrow or structures you selected, or the first step on the page.

## Check and balance

Reaction > Check Balance... opens a dialog with the count of each element on both sides, the charge and the mass. When the step is not balanced it suggests coefficients (such as 2 A + B) or a missing co-product such as water or HCl. Balance Reaction, or the Balance button in the dialog, writes the coefficients. Reagents drawn above the arrow are not counted.

A resonance arrow between two structures that are not resonance forms (different formula, charge or skeleton) shows a warning.

## Stoichiometry

View > Stoichiometry Panel (also in the Reaction menu) opens a grid under the canvas for the selected step:

- Type a mass, or a volume with its density, or a volume with a solution's concentration, or equivalents, for each reactant and reagent; purity and a molecular weight of your own (for a salt or hydrate) are optional.
- Or type a scale in mmol for the reaction.
- The grid shows moles, equivalents, masses and volumes, marks the limiting reagent, and gives the theoretical yield. Type the isolated mass of the product for the percent yield.

What you type is stored in the drawing; everything else is worked out. Typing a mass, a volume or equivalents for a component replaces the other two for that component, and a scale and the limiting reagent's own amount replace each other, so there is always one source for each number. Reaction > Insert Stoichiometry Table puts the grid on the page as a table under the reaction; inserting it again refreshes the same table.

Example: 1.00 g benzoic acid with 1.2 equiv thionyl chloride at 1.64 g/mL gives 8.19 mmol and 9.83 mmol, so 0.713 mL of thionyl chloride.

## Copy, export, paste and open

- Reaction > Copy Reaction As > SMILES or RXN puts the step on the clipboard, with its map numbers.
- Reaction > Export Reaction writes a `.rxn` or reaction SMILES file; the RXN keeps the title and the conditions line.
- Reaction > Insert Reaction from Clipboard lays out pasted reaction SMILES or an RXN as a drawn scheme with an arrow, plus signs and the conditions under the arrow.
- File > Open opens `.rxn` files, and CML or CDXML files holding a reaction, as drawn schemes.

Coefficients have no place in reaction SMILES or RXN and are left out.

## For agents

Four MCP tools: `perceive_reactions`, `map_reaction` (with `mode: "clear"` to remove a mapping), `export_reaction` and `reaction_stoichiometry`. The first two change the drawing and ask you first, like any agent change. See [Agents](Agents).

## Known limits

- A structure that is the product of one step and the reactant of the next has one set of map numbers; mapping the second step replaces the first step's numbers.
- A step whose atoms come from a reagent drawn above the arrow reads as unbalanced.
- A `.smi` file with reaction SMILES does not open as a reaction; paste its text with Insert Reaction from Clipboard.
- Perception reads top-level objects only (a group counts as one) and reads a bent arrow by its ends.
