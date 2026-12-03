---
name: edit-by-id
description: "Builds and changes FormChem drawings atom by atom with the 0.8.0 edit tools: get_atoms for the ids, add_atom (freest direction, zigzag), add_bond (also changes an existing bond and joins fragments), set_charge, set_atom, set_stereo (R/S by wedges, E/Z by geometry), replace_substructure (SMARTS to SMILES, RDKit cross-check), delete, move, scale, align, clean_layout, add_arrow (electron pushing anchors) and add_text (captions, formula text, conditions). Use when the person asks an agent to build a structure from atoms, change one atom or bond, make it a carboxylate, set R or S, swap a chlorine for a hydroxyl, tidy, move, resize or line up structures, or draw arrows and labels in FormChem."
---

# Edit by id

## Purpose

Change exactly what was asked and nothing else. Every edit tool works on ids from the drawing, applies one transaction (one undo step labelled with the tool), works with or without the window, and answers with the structure it now holds and a picture. Hands back the ids touched, the structure after the edit, and a handoff.

## Preconditions

`get_context` has been called and the drawing is known (`doc`, or the only or shown drawing). Ids come from `get_atoms`, from a draw tool's answer or from an earlier edit's answer, never from a guess: they are random strings such as `a8p3gd9dy`, and an atom id is not a fragment id.

## Reading the ids

`get_atoms {doc?, object?}` lists per fragment its id, page, formula, SMILES and InChIKey; per atom the id, element, x and y in points (y down), charge, isotope, label, implicit hydrogens `h`, CIP label and bond ids; per bond the id, the two atom ids `a` and `b`, the order, the wedge and E or Z. It reads only and never asks the person. Call it again after a few edits rather than tracking ids in your head: each edit answer also names the new atom and bond ids in `edit`.

## The tools

| Goal | Call | What to know |
| --- | --- | --- |
| Start a structure | `add_atom {element}` | a new fragment in free space (or at `x`, `y`); makes a drawing when none is open |
| Grow a chain or branch | `add_atom {element, bond_to, order?}` | placed at the bond length in the freest direction: a zigzag for chains, the widest gap at a branch, straight on for triple bonds and cumulated double bonds |
| Close a ring, make a double bond | `add_bond {atom1, atom2, order}` | on two bonded atoms it changes that bond's order and wedge instead; atoms of two fragments join into one |
| Wedge or hash | `add_bond {atom1, atom2, stereo: "wedge" or "hash"}` | the narrow end is at `atom1`, the stereocentre |
| Charge | `set_charge {atom, charge}` | hydrogens follow the valence (CC(=O)O to CC(=O)[O-]) |
| Element, isotope, label, radical | `set_atom {atom, element?, isotope?, label?, radical?}` | a new element drops the label, hydrogen count and isotope, as the window's element menu does |
| R or S, E or Z | `set_stereo {atom, label: "R" or "S"}` or `{bond, label: "E" or "Z"}` | R/S rewrites that centre's wedges; E/Z mirrors the smaller side of a chain double bond; refuses with the reason when the atom is not a stereocentre or the bond is in a ring |
| Swap a group | `replace_substructure {smarts, replacement, object?, all?}` | the first match only unless `all`; the replacement's first atom (or the atom on its `*`) takes the outside bonds; untouched atoms keep ids and places; a difference from RDKit's ReplaceSubstructs is reported |
| Remove | `delete {ids}` | atoms take their bonds, an emptied fragment or group goes; reaction steps are left for `perceive_reactions` to redo |
| Move | `move {ids, dx?, dy?}` | points, y down; captions follow their structure |
| Larger or smaller on the sheet | `scale {ids?, percent or bond_length, labels?}` | changes the drawing, not the view; without ids every structure scales about its own centre |
| Line up | `align {ids, mode}` | left, centre, right, top, middle, bottom, distribute_h, distribute_v |
| Tidy | `clean_layout {objects?, mode?}` | `clean` keeps place and shape, `layout` lays out fresh; answers the layout score before and after (0 is best) |
| Arrow | `add_arrow {from, to?, kind?, bend?}` | ends are [x, y] or ids; object ends stop outside the object; atom and bond ends anchor (electron pushing with `curved` or `fishhook`) |
| Text and captions | `add_text {text, x?, y?, below?, style?}` | `below: [id]` makes a caption that moves with it; `style: "formula"` writes subscripts; text above or below a reaction arrow becomes conditions |
| A whole scheme | `add_reaction {reaction_smiles}` | see `drawing` |

## Workflow: build acetic acid atom by atom

1. `add_atom {element: "C"}`: answer names the atom (say `a1`) and the fragment.
2. `add_atom {element: "C", bond_to: "a1"}`: `a2`, SMILES CC.
3. `add_atom {element: "O", bond_to: "a2"}`: `a3`, SMILES CCO.
4. `add_atom {element: "O", bond_to: "a2", order: 2}`: SMILES CC(=O)O, formula C2H4O2.
5. Check the SMILES in the last answer against what was asked, look at its picture (`visual-qa`), hand off.

For the acetate ion add `set_charge {atom: "a3", charge: -1}`: CC(=O)[O-], InChIKey QTBSBXVTEAMEQO-UHFFFAOYSA-M. Each call is its own undo step, so the person can step back through the build.

## Rules

- **Read the answer, then act.** Each answer gives the SMILES after the edit. If it is not what you meant, fix it with the next edit or remove your own last call; do not stack guesses.
- **Prefer the drawing tools for whole molecules.** Atom by atom is for edits and for teaching; `draw_from_smiles` lays out a whole structure better and in one step.
- **Ids are per drawing.** Pass `doc` when several drawings are open; an id from another drawing is an error, not a match.
- **Arrangement edits do not change chemistry.** After `move`, `scale`, `align` or `clean_layout` the SMILES must be unchanged; `clean_layout` flips any wedge the new geometry would invert, so the CIP labels stay. Compare the SMILES before and after and report a difference.
- **Refusals are reasons.** "is not a stereocentre", "both fragments are used by a reaction", "no match" are answers to relay, not obstacles to work around.

## Gate

- [ ] Every id used came from `get_atoms` or an earlier answer in this session.
- [ ] The SMILES after the last edit is what the person asked for, quoted from the answer.
- [ ] Each change was one call; the reply says how many undo steps it took.

## Hands back

The fragment id, the atom and bond ids touched, the final SMILES, formula and InChIKey as FormChem returned them, and a ready handoff.

## Owned resources

None of its own. `references/tools.md` at the pack root holds every argument and the 15 arrow kinds; `visual-qa` checks the result.
