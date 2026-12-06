---
name: reactions
description: "Works with reactions in FormChem: drawing a scheme from reaction SMILES (draw_from_smiles or add_reaction) or piece by piece with add_arrow and add_text, the four MCP reaction tools (perceive_reactions, map_reaction, export_reaction, reaction_stoichiometry) and the Reaction menu commands: reading the steps of a drawn scheme, mapping atoms, exporting reaction SMILES or RXN, reading moles, equivalents, the limiting reagent and yields, checking balance, inserting a template or a pasted reaction, setting roles by hand with set-reaction-roles, and saying plainly what only the person can do (typing amounts). Use when the person asks an agent about the reaction, the scheme, atom mapping, the stoichiometry or yield, or for a reaction as SMILES or RXN in FormChem."
---

# Reactions

## Purpose

Answer reaction questions from what FormChem computes, not from the agent's own chemistry, and make reaction changes as undo steps the person sees. Hands back reaction and step ids, the engine's answers quoted as numbers, and a handoff naming what changed.

## Preconditions

`get_context` has been called (`session-and-connection`) and lists the drawing. The scheme is drawn: structures, a reaction arrow, plus signs, reagents or conditions text in the band above or below the arrow.

## Drawing a scheme (0.8.0)

- **Whole scheme at once.** `draw_from_smiles {smiles: "CCO.CC(=O)OC>[H+]>CC(=O)OCC.CO"}` or `add_reaction {reaction_smiles}` draws the reactants, plus signs, the arrow with the agents above it and the products, and records the step with its roles, as one undo step. The answer gives the `reaction` id and every object id; no `perceive_reactions` is needed for it.
- **Piece by piece.** Draw each structure with `draw_from_smiles` (they go into free space, growing downwards once an arrow is on the page), then `add_arrow {from: "[reactant id]", to: "[product id]"}`, `add_text {text: "NaOH, H2O", x, y}` above or below the arrow for conditions (formula text counts as conditions too), `add_text {text: "1", below: "[id]"}` for compound numbers, then `perceive_reactions` to record the step. Use `move` or `align` to put the structures on the arrow's line first: perception reads structures within 2.5 bond lengths of the line and reagents within 1.5.
- **Check** the scheme with `render {scope: "page"}` (`visual-qa`): the window draws arrows, plus signs and text; the engine fallback leaves them out.

## Tools and commands

| Goal | Call | Changes the drawing |
| --- | --- | --- |
| Find the steps and their roles | `perceive_reactions {doc?, page?}`: lists every reaction and step id, reactants, products, agents and conditions; steps set by hand say "(set by hand)" and are kept | yes, one undo step; "No change" when nothing moved |
| Map atoms | `map_reaction {doc?, reaction?, step?, mode?}`: `discard` (default) maps from scratch, `keep` keeps drawn numbers, `alter` may change them, `clear` removes them; the answer gives map numbers and bonds broken and formed | yes, one undo step |
| The reaction as text | `export_reaction {doc?, reaction?, step?, format?}`: `smiles`, `rxn` (V2000) or `rxnv3000`, with map numbers | no |
| Amounts and yields | `reaction_stoichiometry {doc?, reaction?, step?}`: rows with mmol, equiv, mass, volume, the limiting reagent, the theoretical and percent yield, and the balance check | no |
| Balance coefficients | `balance_reaction {doc?, reaction?, step?}` previews the coefficients and co-product hints; with `apply: true` it writes them (drawn before each species); `check-reaction` opens the balance dialog for the person | only with `apply` |
| Lay the scheme out (0.14.0) | `space_reaction {page?, reaction?, wrap?, wrap_mode?}`: one centre line, 14.4 pt between a structure and an arrow, 7.2 pt around a plus, arrows stretched to their conditions; `wrap` (points) starts a new row with a `dogleg` line or by `repeat`ing the structure | yes, one undo step |
| Fit arrows (0.14.0) | `fit_arrows_to_conditions {page?, step?}`: each arrow to its widest condition plus 7.2 pt a side, moving what follows. `perceive_reactions` does not stretch; call this or `space_reaction` after it | yes, one undo step |
| Footnotes (0.14.0) | `conditions_as_footnotes {page?, reaction?}`: letters the steps (a), (b) and moves their conditions into one footnote under the scheme; a second call changes nothing | yes, one undo step |
| Insert a template | `attach_template {id, x?, y?}` (or on an atom or bond, see `drawing`); the ids come from the engine's `GET /api/templates`, whole molecules only | yes, one undo step |
| Paste a reaction | `paste-reaction` reads the person's clipboard; an agent cannot fill the clipboard, so it is the person's | yes |
| The grid on the page | `stoichiometry-grid` inserts or refreshes the grid for the selected or first step; `show-stoichiometry` opens the panel for the person | yes for the grid |

`doc` may be left out when one drawing is open; `reaction` and `step` default to the first. The changing tools ask the person the first time like any change. Map numbers by hand and reacting-centre marks are window commands (`set-atom-map-number {value}`, `reacting-formed` and the other `reacting-*` ids, through `run_command` on the selection); the arrow badge they feed is on screen only. Densities for 65 common liquids come from FormChem's table when the person leaves the density empty; say so when you quote a volume.

## Procedure

1. **Context.** `get_context`; name the drawing by title.
2. **Steps first.** `perceive_reactions` before any step-level tool. Keep the reaction and step ids it returns; never guess ids. "No reaction arrow has structures before or after it" means the scheme is not drawn as FormChem reads it (structures within 2.5 bond lengths of the arrow's line, reagents within 1.5 of the arrow): say so and ask the person to move them.
3. **One step at a time.** Pass the ids to `map_reaction`, `export_reaction` or `reaction_stoichiometry`. A step not found names `perceive_reactions` as the next call: run it once, then retry once.
4. **Quote, do not compute.** Report formulas, masses, mmol and yields exactly as the tool printed them, with units. "Not balanced." with a suggestion is the engine's answer; offer `balance-reaction` only when the check suggests coefficients, and say "add the missing co-products first" when it suggests a co-product, which only the person can draw.
5. **Amounts are the person's.** No tool types amounts into the grid. When the answer lacks amounts, ask in a question handoff for the masses, volumes, equivalents or scale to type into the Stoichiometry panel, then read again.
6. **Hand off** what changed ("Mapped step 1 of Esterification: 7 atoms, one C-O bond formed; Undo removes it").

## Rules

- Roles come from geometry unless set by hand. `run_command {id: "set-reaction-roles", params: {role, objects}}` gives the listed object ids (fragments, text, captions, groups, images, shapes or tables; never the arrow) the role `reactant`, `product`, `agent`, `condition` or `none` in the step touching the selection, as one undo step, and marks the step as set by hand so `perceive_reactions` keeps it. Without `role` it opens a dialog for the person. Read the result back with `perceive_reactions` (it lists the step as set by hand). A step read from an RXN file keeps its roles too.
- Reagents drawn above the arrow are not counted in the balance; a step whose atoms come from such a reagent reads as unbalanced. Say that instead of "the reaction is wrong".
- Mapping the second of two chained steps replaces the map numbers of the structure they share. Warn before mapping a second step when the first is already mapped.
- Coefficients are dropped from reaction SMILES and RXN (`coefficient_dropped`); text conditions are dropped from reaction SMILES (`conditions_dropped`). Pass the warnings on.

## Gate

- [ ] Every step-level call used ids returned by `perceive_reactions` in this session.
- [ ] Every number reported came from a tool answer, with its unit.
- [ ] Each changing call was reported with its undo step; no change was retried after a refusal.

## Hands back

Reaction and step ids, the quoted answers, and a ready or question handoff.

## Owned resources

None of its own. `references/tools.md` at the pack root holds the generated arguments of all 42 tools; `drawing` and `edit-by-id` hold the drawing tools; `window-commands` and its `references/command-catalogue.md` hold the Reaction, Insert and Arrange commands.
