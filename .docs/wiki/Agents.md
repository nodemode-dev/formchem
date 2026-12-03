# Agents

FormChem's engine is an MCP server (`backend/app/routers/mcp.py`), over HTTP at `http://127.0.0.1:8220/mcp` and over stdio with `./formchem mcp` (`setup/mcp_stdio.py`, which starts the engine when needed). An agent works in the same window you see.

## Setup

| Client | How |
| --- | --- |
| All at once | `./formchem agents install` writes `.mcp.json`, `.codex/config.toml` and `.cursor/mcp.json`, adds FormChem to Antigravity's `~/.gemini/config/mcp_config.json` and installs the skills |
| Claude Code | `claude mcp add --transport http formchem http://127.0.0.1:8220/mcp` |
| Codex | `[mcp_servers.formchem]` with `url = "http://127.0.0.1:8220/mcp"` in `~/.codex/config.toml` |
| Cursor | `{"mcpServers": {"formchem": {"url": "http://127.0.0.1:8220/mcp"}}}` in `~/.cursor/mcp.json` |

`./formchem agents sync` mirrors `.claude/skills` into `.agents/skills` and writes `agents/manifest.json`; `sync --check` fails on drift.

## Tools

Fourteen tools: `get_context` (version, window, agent access, the open drawings, catalogue size, your last handoff), `list_commands`, `run_command`, `extensions_list`, `extension_command`, `handoff` (working, ready or question, with a note), from 0.5.0 four reaction tools and from 0.6.0 four analysis tools:

| Tool | Kind | What it does |
| --- | --- | --- |
| `perceive_reactions {doc?, page?}` | changes the drawing | reads the reaction arrows and stores each step's reactants, products, agents and conditions (one undo step); steps set by hand are kept; lists reaction and step ids |
| `map_reaction {doc?, reaction?, step?, mode?}` | changes the drawing | maps reactant atoms to product atoms and marks bonds broken, formed and changed (`mode`: `discard`, `keep`, `alter`, or `clear` to remove) |
| `export_reaction {doc?, reaction?, step?, format?}` | reads | a step as reaction SMILES (`smiles`) or RXN (`rxn`, `rxnv3000`) with its map numbers |
| `reaction_stoichiometry {doc?, reaction?, step?}` | reads | moles, equivalents, masses, volumes, the limiting reagent and yields from the amounts in the step, with the balance check |
| `properties {doc?, object?}` | reads | per fragment: formula, MW, exact mass, cLogP, molar refractivity, TPSA (also with S and P), donors and acceptors, rotatable bonds, rings, aromatic rings, fraction Csp3, charge, stereocentres, Lipinski and Veber verdicts and elemental analysis, each with the RDKit method behind it |
| `check_structure {doc?, object?, query?}` | reads | the structure check: issues with a code, a severity (error, warning, info), the atom and bond ids, and the fix the window can run; `query: true` leaves out query-feature notes |
| `stereo {doc?, object?}` | reads | each stereocentre, double bond and axis with its CIP label (R, S, r, s, E, Z, M, P), defined, undefined or unknown, its enhanced stereo group and the CXSMILES |
| `substructure {doc?, smarts or query_object, objects?, chirality?, max_hits?}` | reads | every hit of a SMARTS pattern, or of a fragment of the drawing drawn as the query, with its fragment id and the matched atom and bond ids |

`doc` may be left out when one drawing is open; `reaction` and `step` default to the first, and `object` (absent) means every fragment. `get_context`, `list_commands`, `extensions_list`, `export_reaction`, `reaction_stoichiometry` and the four analysis tools read; `run_command`, `extension_command`, `perceive_reactions`, `map_reaction` and `handoff` with a state change something and go through the consent question. One command catalogue feeds the menus, Find a Command, the keyboard map, `./formchem cli list|describe|run|batch` and the MCP tools, so anything a person can click an agent can run.

## Working on drawings

`get_context` lists every drawing open in the window, oldest first, as text and in `structuredContent.documents`:

```
Documents: 1 open in the window (change them with run_command and the window's commands, write reactions with perceive_reactions and map_reaction, read them with export_reaction, reaction_stoichiometry, properties, check_structure, stereo and substructure; atom and bond tools arrive in 0.8.0)
- d4n2k8q0z "Untitled" (unsaved changes) · rev 1 · 1 fragment · C6H6O · not saved yet
```

Each entry has `id`, `title`, `path`, `dirty`, `rev`, `fragments` and `formula` (the fragments' formulas from the engine's derived cache, or `null` while the engine is still working out the latest revision).

An agent changes drawings with the window's own commands, so every change is one undo step the person sees and can undo:

| Goal | Call |
| --- | --- |
| Add a structure | `run_command {id: "insert-smiles", params: {smiles: "c1ccccc1O"}}`: into the active drawing (a new one when none is open), centred in view, selected; the answer names the new fragment ids |
| Open a file | `run_command {id: "open-recent", params: {path: "/abs/path/file.mol"}}` (a `.fchem`, or a structure file as a new drawing) |
| Tidy or lay out | `clean-structure` or `layout-structure`: the selection, or every structure on the page |
| Arrange the selection | `select-all`, then `delete`, `duplicate`, `flip-horizontal`, `flip-vertical`, `rotate-90`, `align-*`, `distribute-h`, `distribute-v`, `bring-front`, `send-back`, `group`, `ungroup` |
| Insert a template | `run_command {id: "insert-template", params: {id: "benzene"}}`: one undo step, centred in view at the drawing's bond length; `GET /api/templates` lists the ids |
| Reactions | `perceive-reactions`, `map-atoms`, `clear-mapping`, `balance-reaction` through `run_command`, or the four reaction tools above, which also return the results; `check-reaction` and the Stoichiometry panel (`show-stoichiometry`) open for the person |
| Reaction roles | `set-reaction-roles {role, objects}` gives objects a role in the selected step (reactant, product, agent, condition or none) without the dialog |
| Stereo, hydrogens, abbreviations | `assign-wedges`, `set-stereo-group-abs`, `set-stereo-group-and`, `set-stereo-group-or`, `clear-stereo-group`, `add-hydrogens`, `remove-hydrogens`, `expand-abbreviation`, `contract-abbreviation` on the selection; read the result back with `stereo` |
| Queries and R-groups | `set-atom-list`, the `set-query-bond-` commands, `define-rgroup`, `enumerate-markush`, `copy-smarts`; search with the `substructure` tool |
| Check and properties | the `check_structure` and `properties` tools return the issues and values; `check-structure` and `compute-properties` open the panels for the person |
| Import into the drawing (0.7.0) | `run_command {id: "import", params: {path: "/abs/path/three.sdf"}}`: the file's structures, reactions and objects go into the active drawing in free space, selected, one undo step; the answer says what came in. Without `path` the person picks the files |
| Export and print (0.7.0) | `export-png`, `export-svg`, `export-pdf`, `export-eps`, `export-cdxml`, `export-mol`, `export-smiles` (each shows the person's save dialog in the desktop app), `export-picture` (the dialog), `print` |
| Clipboard (0.7.0) | `copy`, `cut`, `paste`, `copy-smiles`, `copy-cxsmiles`, `copy-molfile`, `copy-inchi`, `copy-inchikey`, `copy-smarts`, `copy-svg`, `copy-png`, `copy-cdxml`, `paste-special` |
| Standardise (0.7.0) | `standardise {steps: ["salts", "neutralise"]}` on the selection or the page, one undo step; without `steps` it opens the dialog and waits for the person |
| Size on the sheet (0.7.0) | `scale-selection {percent}` or `{bond_length}` (with `labels: false` to keep the drawing style), `scale-up`, `scale-down`, `scale-labels`; zoom commands only change the view |
| Page and grid (0.7.0) | `dark-page {on}`, `show-grid {on}`, `snap-to-grid {on}`, `grid-type {type}`, `grid-spacing {value, unit}`, `grid-settings {type, spacing, unit, major, strength}`, each with `scope: "default"` to change the default for new drawings instead of this drawing |
| Undo, save | `undo`, `redo`, `save` (a drawing without a file asks the person for a name) |

From 0.7.0 the window tells the engine within about 120 ms which commands are on after every edit, and the engine passes a command to the window rather than refusing it from its own copy, so `undo` or `duplicate` right after the person pressed a key works. A command that is off answers why ("X is not available right now: ...").

To read a drawing in another format without the clipboard, call the engine's export route (`GET /api/documents/{id}/export?format=sdf&as=json`); `GET /api/formats` lists every format with what it loses ([`docs/FORMATS.md`](https://github.com/nodemode-dev/formchem/blob/main/docs/FORMATS.md)). Whole files convert on the command line ([Command Line](Command-Line)).

Form extensions with the document permission read a drawing (with its derived SMILES, InChIKey and valence errors) and apply transactions to it by id. Beyond the reaction and analysis tools, dedicated drawing tools for agents (atoms and bonds by id, reading whole structures back, rendering, conversion through the same runners as the command line) arrive in 0.8.0, the next release. The engine's HTTP routes for reactions, analysis, templates and media are listed in [`docs/REACTIONS.md`](https://github.com/nodemode-dev/formchem/blob/main/docs/REACTIONS.md), [`docs/ANALYSIS.md`](https://github.com/nodemode-dev/formchem/blob/main/docs/ANALYSIS.md), [`docs/TEMPLATES.md`](https://github.com/nodemode-dev/formchem/blob/main/docs/TEMPLATES.md) and [`docs/FORMAT.md`](https://github.com/nodemode-dev/formchem/blob/main/docs/FORMAT.md).

## Consent

Agents can always read. When an outside agent asks to change something, the window asks: Deny, Allow once, or Always allow for that agent name. The app's own command line counts as an outside agent. Only the FormChem window can change the choice, and the engine seals the saved value with a key in the system keychain, so a change made outside the window reads as asking again.

## Skills

`formchem-harness` (using FormChem) and `formchem-skillset` (developing FormChem), in `.claude/skills` and mirrored to `.agents/skills`.
