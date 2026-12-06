---
name: reactions
description: "FormChem's reaction code: perception of roles around reaction arrows (services/chem/geometry.py, reactions.py), Indigo atom mapping (mapping.py), balance and co-product suggestions (balance.py), stoichiometry in the engine (stoich.py) and the window (frontend/src/chem/stoich.ts, stoich-ops.ts, ui/stoich-panel.ts), reaction SMILES and RXN export and scheme import (rxnio.py, scheme.py, importers.py), the routes in routers/reactions.py, the derived reactions slot, the four MCP reaction tools, and the Reaction menu (app/reaction-commands.ts, engine/reactions-api.ts). Use when a step gets the wrong roles, a mapping or balance is wrong, the stoichiometry panel and the drawn grid disagree, an RXN round trip loses something, or a reaction route or command is added."
---

# Reactions

## Purpose

Keep one reading of a drawn reaction across the engine, the window and agents. The engine computes roles, mapping, balance and exchange formats from the drawing and writes them as ordinary transactions; the window computes stoichiometry for instant display by the same rules. Hands back changed modules with their contract text in `docs/FORMAT.md` and `docs/REACTIONS.md` in step.

## Preconditions

Read `docs/FORMAT.md` (Reactions on a page, the table `stoich` rule, the derived cache) and `docs/REACTIONS.md` (rules, routes, shapes). Load `document-format` before building ops by hand and `clean-room` before any new reaction feature.

## File map

| Path | Role |
| --- | --- |
| `backend/app/services/chem/geometry.py` | `object_box` for every kind (text by a 0.55 em per character estimate), `Frame(tail, head)` with `along`, `across`, `project` |
| `chem/reactions.py` | `REACTION_ARROWS`, the constants `BAND_BONDS` 1.5, `ROW_BONDS` 2.5, `END_BONDS` 0.5, `JOIN_BONDS` 1.0; `infer_step`, `perceive_page`, `perceive_ops`, `preview`, `find_step`, `ReactionError` (422) and `NotFound` (404) |
| `chem/mapping.py` | `map_ops(doc, step, mode, centres)` (`discard`, `keep`, `alter`), `clear_ops`; the order search and scoring |
| `chem/balance.py` | `check`, `solve` (exact fractions), co-product candidates, `resonance`, `coefficient_ops` |
| `chem/stoich.py` | `compute(doc, reaction, step, derived)`, `grid`, `table_ops`, unit formatting at three significant figures |
| `chem/rxnio.py`, `chem/scheme.py` | export to `smiles`, `rxn`, `rxnv3000`; import and layout of reaction SMILES, RXN, CML and CDXML as a scheme (`insert_ops`) |
| `chem/derive.py` `reaction_checks` | the derived `reactions` slot: step id to balance check, at most 64 steps |
| `backend/app/routers/reactions.py` | every reaction route; `_commit` returns `{changed, tx, rev}` |
| `backend/app/routers/mcp.py` | `t_perceive_reactions`, `t_map_reaction`, `t_export_reaction`, `t_reaction_stoichiometry`, `_apply` |
| `frontend/src/chem/stoich.ts`, `chem/stoich-ops.ts` | the window's only stoichiometry computation (`computeStoich`, `stepFor`, `averageMass`) and the ops for one typed cell |
| `frontend/src/ui/stoich-panel.ts`, `styles/stoich.css` | the panel in row 2 of `.fc-workspace` |
| `frontend/src/canvas/render/table.ts` | draws a `stoich` table live from `computeStoich` |
| `frontend/src/engine/reactions-api.ts`, `app/reaction-commands.ts` | the typed route client and the Reaction menu commands |
| `frontend/src/chem/reaction-roles.ts`, `ui/roles-dialog.ts` | Set Reaction Roles (0.6.0): `reactionRoleOps` moves changed ids between role lists, sets `explicit: true` and drops coefficients and `stoich` entries that no longer fit, in one transaction; `canTakeRole` (fragments, text, captions, groups, images, shapes, tables, never the arrow); the keyed roles dialog. Window-side, no engine route |

### Scheme layout, marks and stoichiometry extras (0.14.0)

| Path | Role |
| --- | --- |
| `chem/scheme.py` `space_reaction`, `stretch_ops`, `footnote_ops`, `_Spacer` | Space Reaction (equal gaps on the first arrow's centre line, wrap with `dogleg` or `repeat`), arrow stretch to the widest follower plus 2 x 7.2 pt moving everything past the head, step letters and the footnote text; `layout_steps` puts conditions at the arrow tail with `w` the arrow length |
| `routers/reactions.py` `_space`, `/api/chem/densities`, `/ir-bands`, `/ms-fragments` | the space, stretch and footnote routes (window boxes in `boxes`, else `geometry.object_box`); stretch runs on perceive unless `stretch: false` |
| `data/densities.json`, `chem/stoich.py` `density_lookup` | 65 neat liquids matched by InChIKey; used when no density or concentration is typed (`density_source`) |
| `fe/canvas/tools/transform.ts` `arrowFollowers`, `keepConditionsCentred` | agents and conditions move with their arrow in the same draft; the end-handle drag in `select.ts` keeps them centred |
| `fe/canvas/render/marks-reaction.ts`, `app/reaction-commands.ts` `setReactionMarkSource` | reacting-centre marks, coefficients over 1, the arrow badge (live canvas only, never in exports) |
| `fe/ui/stoich-panel.ts` `stoichGrid` | the table density as placeholder, written with the amount; copy as TSV and save as CSV |
| `routers/mcp.py` `t_space_reaction`, `t_fit_arrows_to_conditions`, `t_conditions_as_footnotes` | the agent tools over the same functions, one agent undo step each |

Rules: stretching happens at Perceive, Space Reaction and Fit Arrows, never per keystroke (roles are recomputed only by Perceive), and MCP `perceive_reactions` does not stretch. Wrapped steps get `explicit: true`. A footnote sits at least 2 bond lengths under the shaft so a later Perceive never reads it as a condition, and an existing (a) label is reused. The window's grid maths reads only typed densities, so the panel writes the table value with the amount in one transaction. Reasons: `backend/HASHOUT_LOG.md` 304 to 307, `frontend/HASHOUT_LOG.md` 343, 344, 346. Gate additions: Space Reaction gaps 14.4, 14.4, 7.2, 7.2 with centres within 0.1 pt; a 30 pt arrow drag moves its condition 30 pt in one undo step; a second Space or footnote run writes nothing; 1.00 g benzoic acid gives 0.713 mL thionyl chloride with no density typed.

## Laws

- **One reading of stoichiometry.** The engine's `stoich.py` and the window's `chem/stoich.ts` follow the same precedence: `scale_mmol` is the reference when present, else the limiting reagent's typed amount over its equiv, else the first amount; typed amounts beat typed equivalents. Never add a third computation; the renderer's own copy was deleted for disagreeing. Only typed values are stored, and the window's write rules (mass, volume or equiv replaces the other two; scale and the limiting reagent's amount replace each other) keep the two readings equal.
- **Roles from geometry, kept when explicit.** Perception never touches a step with `explicit: true` (set by Set Reaction Roles, an agent's `set-reaction-roles {role, objects}`, or a reaction file); re-running keeps ids and writes nothing when equal. A change to a distance constant is a contract change in FORMAT.md.
- **Routes are transactions.** A changing route builds ops on a copy and applies them with `STORE.apply`, returning `{changed, tx, rev}` and broadcasting the tx with the caller's `client`; no change means `changed: false` and no undo step. Agents go through `_apply` with origin `agent`.
- **Map numbers are atom data.** `Atom.map` and `Bond.reacting` are the only places mapping lives, so chained steps share the numbers of a shared structure.
- **Exchange keeps what the format can carry.** Kekulise RXN, keep reaction SMILES aromatic, put conditions on RXN line 4, report what is dropped as a warning code.

## Procedure

1. Reproduce with a scratch engine (`FORMCHEM_PORT=[port] FORMCHEM_DATA_DIR=[scratch]`) and the route from `docs/REACTIONS.md`; the esterification (acetic acid + ethanol, H2SO4 above the arrow, ethyl acetate + water) and the two-step benzoic acid to N-ethylbenzamide scheme are the reference drawings.
2. Change the service, then the route or tool, then the window client, in that order; a new answer field goes into `docs/REACTIONS.md`, a stored field into FORMAT.md, `model.ts` and `model.py` together.
3. Log the reason in `backend/HASHOUT_LOG.md` or `frontend/HASHOUT_LOG.md` (entries 63 to 76 and 125 to 131 hold the current ones).

## Gate

- [ ] Esterification: perceive gives reactants acetic acid and ethanol, agent H2SO4, conditions text; a second perceive answers `changed: false`; map gives `complete`, one bond broken and one formed; check is balanced.
- [ ] AC11.1: 1.00 g benzoic acid, 1.2 equiv thionyl chloride at 1.64 g/mL gives 8.19 mmol, 9.83 mmol, 0.713 mL in the route, the panel and the drawn grid. AC11.2: 1000 mg of 1151 mg theoretical is 86.9 %.
- [ ] An RXN exported and imported again keeps roles, map numbers and the conditions text.
- [ ] `backend/venv/bin/python -m compileall -q backend/app` and `cd frontend && npx tsc --noEmit` are clean; after any MCP change `./formchem agents sync --check` passes.

## Hands back

The changed modules, the contract text updated in the same change, and the gate results.

## Owned resources

None of its own: the rules and routes are in `docs/REACTIONS.md` at the repository root, which this file points to instead of copying.
