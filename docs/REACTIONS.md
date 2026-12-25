# FormChem reactions

How the engine reads reaction schemes, maps atoms, checks balance, works out stoichiometry and exchanges reactions as reaction SMILES and RXN, built from 0.5.0. What a drawing stores (`page.reactions`, a step's `coefficients` and `stoich`, `Atom.map`, `Bond.reacting`) is defined in [FORMAT.md](FORMAT.md), which wins over this page; this page describes the services behind the Reaction menu, the Stoichiometry panel and the agent tools, and their HTTP routes.

## Contents

- Where reactions live
- Perception
- Atom mapping
- Balance
- Stoichiometry
- Reaction SMILES and RXN
- HTTP API
- Agent tools
- The window
- Known limits

## Where reactions live

A page lists its reactions in `page.reactions`; each reaction has ordered `steps`, and each step names its `arrow` and the object ids of its `reactants`, `products`, `agents` and `conditions`, with `explicit`, optional `coefficients` and optional `stoich`. The engine code is in `backend/app/services/chem/`: `geometry.py` (boxes and the arrow frame), `reactions.py` (perception and step lookup), `mapping.py`, `balance.py`, `stoich.py`, `rxnio.py` (export) and `scheme.py` (import and layout). The routes are in `backend/app/routers/reactions.py`.

## Perception

Perception reads every reaction arrow on a page and writes the steps it finds. Distances are measured in the arrow's own frame (along the shaft from the tail, and across it), so tilted and vertical arrows follow the same rules, and they are given in bond lengths of the drawing's style.

| Rule | Value |
| --- | --- |
| Agents and conditions | centre between the tail and the head, within 1.5 bond lengths of the shaft |
| Reactants and products | reach within 2.5 bond lengths of the shaft's line; may overlap the tail or head by 0.5 bond lengths |
| Joining | walking away from the arrow, the nearest structure takes the role; the next joins only across a plus sign or a gap under 1 bond length; a step stops at another arrow |
| Text | captions never take a role; text in the band is a condition; text with `formula: true` may be a reactant or product |
| Arrow kinds | forward, equilibrium, unbalanced equilibrium, reversible, no-go and dashed arrows are steps; a retrosynthetic arrow swaps the sides; resonance, curved, fishhook, arc, plain, fragmentation and dissociation arrows are not steps |
| Direction | an arrow with `head: none` and a head at its tail points backwards |

Steps whose products are the reactants of another step chain into one reaction, ordered by chain depth and then by arrow position; separate arrows are separate reactions, ordered top to bottom and left to right. Only top-level page objects are considered (a group counts as one object) and a bent arrow is read by its chord.

Running perception again keeps reaction and step ids (matched by arrow), keeps `coefficients` and `stoich` for the ids still in the step, and writes nothing when the result equals what is stored. A step with `explicit: true` (set by the person, an agent, or read from a reaction file) is kept as it is, even when its arrow is gone; the summary reports it as stale. The whole change is one transaction labelled "Perceive reactions".

### Setting roles by hand

From 0.6.0 Reaction > Set Reaction Roles... changes roles where perception read them wrongly, such as water drawn after the arrow that should be an agent. It acts on the step touching the selection (perceiving first when the page has no step) and lists one row per step member and per selected object, each with a role: reactant, product, agent, condition or none. Fragments, text, captions, groups, images, shapes and tables can take a role; the step's own arrow cannot. Apply is one transaction labelled "Set Reaction Roles", built in the window (`frontend/src/chem/reaction-roles.ts`, `reactionRoleOps`): each changed object moves out of every role list and into its new one, only the lists that differ are set, `explicit` becomes true so later perception keeps the step, and `coefficients` entries for objects no longer reactants or products, and `stoich` components, `limiting` and `product` that no longer fit, are removed in the same transaction. Undo restores the lists and `explicit`. Agents run it without the dialog: `run_command {id: "set-reaction-roles", params: {role: "agent", objects: ["o..."]}}` (`objects` defaults to the selection).

## Atom mapping

Mapping numbers reactant atoms onto product atoms (`Atom.map`) with Indigo's automapper and marks bonds of the step's fragments with `reacting` (`broken`, `formed`, `order`). Modes:

| Mode | What it does |
| --- | --- |
| `discard` (default) | ignores existing numbers; tries up to 24 molecule orders within 6 seconds and keeps the mapping with the fewest unmapped atoms, then the fewest bond edits, then the fewest hydrogen moves, then improves it by swapping same-element product atoms |
| `keep` | keeps the drawn numbers and maps the rest, once, in drawn order |
| `alter` | starts from the drawn numbers and lets the mapper change them, once, in drawn order |
| `clear` | removes every map number and reacting mark of the step's fragments (the DELETE route) |

Numbers are renumbered 1 to n in reactant order. Reacting marks are computed from the mapping; a bond with an unmapped end gets none. Agents are not mapped, and atoms inside abbreviations get no number (warning `abbreviations_unmapped`). The answer gives `quality`: `complete`, or `partial: n unmapped atoms`.

## Balance

The check counts the reactants and products of a step (not its agents), each times its coefficient, by element symbol (isotopes merged), with total charge and average mass on each side. When the step is not balanced the engine solves the element and charge conservation equations exactly; a unique positive solution with every coefficient at most 50 becomes a coefficient suggestion. Otherwise it tries adding up to two common co-products (water, HCl, HBr, CO2, SO2, N2, H2, NaCl) and suggests the combination with the smallest coefficient sum. Balancing writes the coefficients into the step; a coefficient of 1 is stored as absent.

For each resonance arrow the check compares the nearest structure on each side: a different formula or charge gives the warning `resonance_formula`, a different heavy-atom skeleton gives `resonance_connectivity`.

The derived cache carries the check of every step (at most 64) under its top-level `reactions` slot, so a window shows balance without asking.

## Stoichiometry

Only what the person typed is stored in `step.stoich`; everything else is computed. The rules, shared by the engine (`services/chem/stoich.py`) and the window (`frontend/src/chem/stoich.ts`):

1. A component's moles come from a typed mass (with purity and molecular weight), a volume with density, or a volume with concentration. A typed amount wins over typed equivalents, which then only warn (`equiv_mismatch`) when they differ by more than 1 percent.
2. The reference amount, which stands for 1 equivalent, is `scale_mmol` when present, and the reactant it is read for (the one named by `limiting`, else the first without an amount) takes it. Otherwise it is an amount divided by its `equiv` (default 1): that of the reagent named by `limiting`; else of the reactant with the fewest moles per coefficient among those with an amount and no typed `equiv`; else of any reactant with an amount; else of the first agent with one.
3. The limiting reagent is `limiting` when it names a reactant or agent; otherwise the reactant with the fewest moles per coefficient, amounts from `equiv` included.
4. Amounts implied by `equiv` are the reference times `equiv`; masses and volumes follow from the molecular weight, density or concentration.
5. The theoretical yield of `product` (default the first product) is the limiting moles divided by the limiting coefficient times the product coefficient; the percent yield uses `isolated_mg`, or a product's own typed `mass_mg`.
6. The molecular weight is the component's typed `mw`, else the derived `mw` (summed over a group's fragments).

The window never leaves two references behind: typing an amount on the component the reference is read from removes `scale_mmol`, typing `scale_mmol` removes that component's typed amounts, and typing one of `mass_mg`, `volume_ml` or `equiv` removes the other two from that component.

Checked values: 1.00 g benzoic acid with 1.2 equiv thionyl chloride at 1.64 g/mL gives 8.19 mmol, 9.83 mmol and 0.713 mL; 1000 mg isolated of 1151 mg theoretical is 86.9 %.

A table with `stoich: {reaction, step}` is a stoichiometry grid. The engine's refresh (`POST .../stoich-table`) writes its `rows` with the columns Compound, Formula, Role, MW, Equiv, Amount, Mass, Volume, Isolated, Yield, at three significant figures, mass and amount switching unit at 1 (mg, g, kg; µmol, mmol, mol) and volume at 0.1 mL; it adds a table under the step the first time and rewrites the same table, keeping its row ids, afterwards. The panel's Insert Stoichiometry Table writes seven columns of its own (Component, Role, MW, Equiv, mmol, Mass, Volume) in the window's language and refreshes such a table itself, so its columns stay; a table with the engine's ten columns is refreshed by the engine.

## Reaction SMILES and RXN

Export (`GET .../export?format=`):

| Format | Writes |
| --- | --- |
| `smiles` | reaction SMILES `reactants>agents>products` with map numbers, aromatic lower case |
| `rxn` | MDL RXN V2000: line 2 the reaction or drawing title, line 4 the conditions text, kekulised molecules with map numbers in the atom block |
| `rxnv3000` | RXN V3000, with the reacting marks as RXCTR (broken or formed 4, order changed 8, unchanged 2, centre and stereo 1) |

Coefficients have no place in either format and are dropped with the warning `coefficient_dropped`; reaction SMILES drops text conditions with `conditions_dropped`.

Import reads reaction SMILES, RXN V2000 and V3000, and CML or CDXML holding a reaction (`format` may be given as `smiles`, `rsmiles`, `rxn`, `rxnv3000`, `cml` or `cdxml`, or left out to detect it). The scheme is laid out on one centre line: 1 bond length between structures and plus signs, 0.5 between the arrow ends and the structures, agents above the arrow, the RXN conditions line as text under it, and the arrow at least 4 bond lengths long and as wide as what sits on it plus 7.2 pt each side. Structures that take no role go one row below. The step is written with `explicit: true`. File > Open lays out reaction files the same way.

## HTTP API

`{STEP}` stands for `/api/documents/{doc_id}/reactions/{reaction_id}/steps/{step_id}`. POST and DELETE routes need the window key (`x-formchem-window-key`), like every changing route of the engine.

A changing route answers `{changed, tx, rev, ...}`: `tx` is the applied transaction, broadcast on the live socket like any other, or null with `changed: false` when nothing changed (no undo step is recorded). Bodies may carry `client` (the live client id, echoed in the broadcast) and `origin` (`user` by default, or `system`). Errors: 404 `{detail}` for an unknown drawing, page, reaction or step; 422 `{detail}` for bad input; 409 `{detail: {message, errors}}` when the engine refuses the transaction; 413 for text over 20 MB.

| Route | Body or query | Answer |
| --- | --- | --- |
| `GET /api/documents/{doc_id}/reactions` | | `{rev, pages: [{page, reactions}]}` |
| `GET /api/documents/{doc_id}/reactions/preview` | `?page=` | `{rev, pages: [{page, reactions, steps, explicit, stale, changed}]}`: what perception would write; nothing changes |
| `POST /api/documents/{doc_id}/reactions/perceive` | `{page?, client?}` | `{changed, tx, rev, summary: [{page, reactions, steps, explicit, stale, changed}], pages: [{page, reactions}]}` |
| `POST {STEP}/map` | `{mode?: "discard", "keep" or "alter", centres?: true}` | `{changed, tx, rev, mapping: {mode, mapped, unmapped, orders_tried, quality, centres: {broken, formed, order}, warnings}}` |
| `DELETE {STEP}/map` | `?centres=true&client=` | `{changed, tx, rev, mapping: {mode: "clear", cleared}}` |
| `GET {STEP}/export` | `?format=rxn` (default), `rxnv3000` or `smiles` | `{format, text, warnings, engine}` |
| `POST {STEP}/export` | `{format?, path}` (absolute path) | the same plus `path`: the file was written there |
| `POST /api/chem/reactions/import` | `{text, format?, bond_length?, origin?: [x, y]}` | `{format, objects, reaction: {id, steps}, warnings}`; no drawing changes, ids are fresh but not checked against any drawing |
| `POST /api/documents/{doc_id}/reactions/import` | `{text, format?, page?, origin?}` | `{changed, tx, rev, page, format, objects: [ids], reaction, warnings}`; placed under the page's content unless `origin` is given |
| `GET /api/documents/{doc_id}/reactions/check` | `?page=` | `{rev, pages: [{page, steps: [{reaction, ...check}], resonance: [warning]}]}` |
| `GET {STEP}/check` | | `{rev, reaction, step, balanced, species, elements, charge, mass, suggestion, warnings}` |
| `POST {STEP}/balance` | `{coefficients?: {oid: 1 to 999}}` | `{changed, tx, rev, coefficients, check}`; without `coefficients` applies the suggestion (422 when there is none) |
| `GET {STEP}/stoich` | | `{rev, reaction, step, scale_mmol, reference_mmol, limiting, limiting_source, rows, yield, warnings}` |
| `POST {STEP}/stoich-table` | `{at?: [x, y]}` | `{changed, tx, rev, table, stoich}` |

The check's parts: `species` is `[{id, role, coefficient, formula, mw, charge}]`; `elements` is `[{element, left, right, diff}]`; `charge` and `mass` are `{left, right, diff}`; `suggestion` is null, `{coefficients: {oid: n}}` or `{co_products: [{add: [{name, smiles, coefficient}], coefficients}]}`.

A stoichiometry row is `{id, role, label, formula, mw, mw_source, coefficient, purity_pct, density_g_ml, conc_m, equiv_entered, equiv, mmol, mass_mg, volume_ml, source, actual_mg, limiting, yield_pct}`, where `source` is `mass`, `volume`, `solution` or `equiv` and a product's `mmol` and `mass_mg` are theoretical. `limiting_source` is `entered` or `computed`; `yield` is `{product, theoretical_mmol, theoretical_mg, isolated_mg, percent}`.

Transaction labels: "Perceive reactions", "Map atoms", "Clear mapping", "Insert reaction", "Balance reaction" and "Stoichiometry grid". Amounts, coefficients and hand-set roles are written by the window with ordinary transactions on the step's path (`["pages", {"id": p}, "reactions", {"id": r}, "steps", {"id": s}, "stoich"]` and `... "coefficients"`); setting roles by hand ("Set Reaction Roles") sets `explicit: true` and the role lists in one transaction.

## Agent tools

The MCP server has four reaction tools (`backend/app/routers/mcp.py`); each takes `doc` (a drawing id from `get_context`, which may be left out when one drawing is open) and finds the step by `reaction` and `step` ids, or the first one.

| Tool | Kind | What it does |
| --- | --- | --- |
| `perceive_reactions {doc?, page?}` | approval-gated | runs perception and lists reactions and steps, marking steps set by hand |
| `map_reaction {doc?, reaction?, step?, mode?}` | approval-gated | maps one step; `mode: "clear"` removes the mapping |
| `export_reaction {doc?, reaction?, step?, format?}` | read-only | the step as reaction SMILES or RXN (V2000 or V3000) |
| `reaction_stoichiometry {doc?, reaction?, step?}` | read-only | rows, limiting reagent, yields and the balance check |

## The window

The Reaction menu calls these routes: Perceive Reactions, Set Reaction Roles (window-side, see Perception), Map Atoms (which perceives first when the page has no step), Clear Atom Mapping, Check Balance (a dialog with the suggestion and a Balance button), Balance Reaction, Stoichiometry Panel and Insert Stoichiometry Table, Insert Reaction from Clipboard, Copy Reaction As SMILES or RXN, and Export Reaction. A command acts on the step whose arrow or roles touch the selection, else the first step on the page. The Stoichiometry panel computes in the window by the rules above and asks the engine only for molecular weights it lacks.

## Known limits

- Map numbers live on atoms, so a structure that is the product of one step and the reactant of the next carries one set; mapping the second step overwrites the first step's numbers.
- Balance and the grid ignore agents, so a step whose atoms come from a reagent drawn above the arrow reads as unbalanced with no suggestion.
- A `.smi` file holding reaction SMILES opens as plain SMILES and fails; paste it as a reaction instead.
- The written grid rows refresh only when the grid is inserted again; the window draws the live grid with seven columns, the engine writes ten.
- Perception reads only top-level objects and treats a bent arrow by its chord.
