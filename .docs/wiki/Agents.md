# Agents

FormChem's engine is an MCP server (`backend/app/routers/mcp.py`), over HTTP at `http://127.0.0.1:8220/mcp` and over stdio with `./formchem mcp` (`setup/mcp_stdio.py`, which starts the engine when needed). An agent works in the same window you see.

## Setup

| Client | How |
| --- | --- |
| All at once | `./formchem agents install` writes `.mcp.json` (its HTTP entry carries the agent token), `.codex/config.toml` and `.cursor/mcp.json`, adds FormChem to Antigravity's `~/.gemini/config/mcp_config.json` and installs the skills |
| Claude Code | `claude mcp add --transport http formchem http://127.0.0.1:8220/mcp --header "Authorization: Bearer <token>"` |
| Codex | `[mcp_servers.formchem]` with `url = "http://127.0.0.1:8220/mcp"` and `http_headers = { "Authorization" = "Bearer <token>" }` in `~/.codex/config.toml` |
| Cursor | `{"mcpServers": {"formchem": {"url": "http://127.0.0.1:8220/mcp", "headers": {"Authorization": "Bearer <token>"}}}}` in `~/.cursor/mcp.json` |
| Any stdio client | `./formchem mcp`: no token to set, the transport reads it |

`<token>` is the agent token (next section); the Agents dialog (Window, Agents and MCP) shows these lines with the token filled in.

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

## The agent token

From 0.8.0 the HTTP endpoint (`POST /mcp`, also `DELETE /mcp`) answers only a request that carries one of: `Authorization: Bearer <agent token>`, the token of one of FormChem's own agent tabs (`x-formchem-inapp`), or the window key. Anything else gets `401` with `WWW-Authenticate: Bearer realm="FormChem"` and a JSON-RPC error (code `-32001`) saying where the token is. The engine still listens on loopback only, and the origin check is unchanged.

The token is one line in `agent-token` in the data folder (`~/formchem`, or `FORMCHEM_DATA_DIR`), created by the engine at start or by `./formchem agents install`, whichever runs first, readable by the owner only. `./formchem agents token` prints it. To change it, delete the file and restart the engine, then run `./formchem agents install` again. The stdio transport (`./formchem mcp`) and `./formchem cli` read the file themselves, so stdio clients need no change. The `.mcp.json` files that install writes hold the token: keep them out of version control (FormChem's own `.gitignore` does).

```
$ curl -s -o /dev/null -w '%{http_code}\n' -X POST http://127.0.0.1:8220/mcp -H 'Content-Type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"ping"}'
401
$ curl -s -X POST http://127.0.0.1:8220/mcp -H "Authorization: Bearer $(./formchem agents token)" -H 'Content-Type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"ping"}'
{"jsonrpc": "2.0", "id": 1, "result": {}}
```

## Agent activity

Every tool call, from any transport or from the window's own chat, goes through one place in the engine (`call_tool` in `mcp.py`) and lands in the agent call log (`backend/app/services/agent_log.py`): agent name, tool, an argument summary (secrets hidden, long SMILES clipped, molfiles shown as a line count), start time, duration, status (`ok`, `error` or `refused`), the drawing and the id of the transaction the call produced. The engine keeps the newest 400 calls in memory and appends each finished call as a JSON line to `Agent log/<start>-<pid>.jsonl` in the data folder; a file rotates at 1 MB (three older parts kept) and the newest 20 engine sessions are kept. A call that runs a window command gets the transaction the window sends for it during the call or within 1.5 seconds after.

| Route | What it does |
| --- | --- |
| `GET /api/agents/calls?limit=&agent=` | the log, newest first, with `undoable` (drawing id to the call whose transaction is on top of that drawing's undo stack), the agent names and the stopped agents |
| `POST /api/agents/calls/clear` | empties the in-memory log (the files stay) |
| `POST /api/agents/calls/{id}/undo` | undoes that call when it is still the latest step of its drawing, else `409` |
| `POST /api/agents/stop {agent}` | stops an agent: its next calls are refused and the standing Always allow is withdrawn |
| `POST /api/agents/allow {agent}` | lets a stopped agent in again (its next change asks first) |
| `GET /api/agents/token` | the agent token, for the Agents dialog |

The POST routes and the token route need the window key. The live socket sends `agentCall` when a call starts, when it ends and when its transaction arrives, `agentUndoable` when the undoable call of a drawing changes, `agentAccess` when an agent is stopped or allowed and `agentCallsCleared`.

In the window, Window, Agent Activity opens the panel: calls newest first with tool, arguments, duration, status, agent, drawing and time; a filter by agent; Clear; Undo on the call that is still the latest step of its drawing; and a click on a row opens the drawing, selects what the call changed and flashes it. While a call that changes the active drawing runs, and for three seconds after, the title bar shows a chip with the agent's name, the canvas edge lights up and the objects the call changed are outlined for a moment (no pulsing or fading under reduced motion). The chip's Stop stops that agent.

## Skills

`formchem-harness` (using FormChem) and `formchem-skillset` (developing FormChem), in `.claude/skills` and mirrored to `.agents/skills`.
