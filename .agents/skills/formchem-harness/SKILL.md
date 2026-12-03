---
name: formchem-harness
description: "Drives FormChem, the FormAI family's chemical structure drawing suite, through its MCP server. Use whenever the person wants an agent to work in FormChem: draw a structure or reaction from SMILES or a molfile, build or edit it atom by atom, set a charge or R/S, replace a group, add arrows or captions, check the drawing with render, get_structure or validate, read its InChIKey, SMILES or molfile, convert files, open or save drawings, run a menu command or extension, perceive or map a reaction, read stoichiometry, get cLogP or TPSA, match SMARTS, hand off, or asks what FormChem can do, and FormChem is named or its tools (draw_from_smiles, render, get_structure, get_atoms, add_atom, run_command, handoff and the rest) are available. Covers 127.0.0.1:8220, the agent token, approval, Stop and Agent Activity. Not for changing FormChem's source (formchem-skillset), other Form apps such as FormDeck, or standalone RDKit scripts."
license: Apache-2.0
metadata:
  author: nodemode-ai
  version: "0.8.0"
---

# FormChem harness

FormChem is a chemical structure drawing suite running on this computer. Its MCP server (`formchem`) lives in the engine and reaches the FormChem window, where the person sees everything an agent does. This pack is the method for using it well: draw with the tools, check what you drew, and hand back.

## What exists today (0.8.0)

FormChem has drawings (`.fchem` documents kept by the engine with undo, autosave and versions), an RDKit chemistry service that computes SMILES, InChIKey, formula, masses, CIP labels and valence warnings after every change, and a 2D canvas the person draws on. Earlier versions added reactions and annotations (0.5.0), stereo, queries and analysis (0.6.0), and formats, pictures, the clipboard, Standardise, the command line, the dark page, scaling and grids (0.7.0).

0.8.0 is the agent release. The MCP server has 42 tools; `references/tools.md` lists every argument and is generated from the server.

| Group | Tools |
| --- | --- |
| Context and documents | `get_context`, `list_open_documents`, `new_document`, `open_document`, `save_document`, `close_document` |
| Drawing | `draw_from_smiles` (reaction SMILES draws a scheme), `draw_from_molfile`, `add_reaction` |
| Checking | `render` (a picture drawn by the window's own renderer), `get_structure` (SMILES, CXSMILES, InChI, InChIKey, molfile, masses), `validate`, `compute_properties` |
| Editing by id | `get_atoms`; `add_atom`, `add_bond`, `set_charge`, `set_atom`, `set_stereo`, `replace_substructure`, `delete`, `move`, `scale`, `align`, `clean_layout`, `add_arrow`, `add_text` |
| Converting | `convert`, `batch_convert` (the command line's own code and output) |
| Window, extensions, handoff | `list_commands`, `run_command`, `extensions_list`, `extension_command`, `handoff` |
| Reactions (0.5.0) and analysis (0.6.0) | `perceive_reactions`, `map_reaction`, `export_reaction`, `reaction_stoichiometry`, `properties`, `check_structure`, `stereo`, `substructure` |

Every change an agent makes is one transaction and one undo step, labelled with the tool in the person's Edit > Undo, and every change answers with the structure it now holds (ids, SMILES, InChIKey, formula, warnings) and a PNG of it. The person sees which agent is editing in the title bar, with a Stop button, and Window > Agent Activity lists every call with undo for the latest one.

What still is not there: drawing from a chemical name (`draw_from_name` waits on a packaging decision; use SMILES), typing amounts into the Stoichiometry panel, 3D (0.10.0). The export and copy commands still hand their file to the person, not to the agent; use `convert` or `get_structure` for text you can read. Never draw by other means and present it as FormChem's work.

## Doctrine (applies to every route)

1. **Context first.** Call `get_context` before anything else: window open or not, agents allowed or not, the open drawings with ids and formulas, the catalogue size.
2. **Draw with the tools, not the commands.** `draw_from_smiles`, `draw_from_molfile`, `add_reaction` and the edit tools place things in free space, work by id and answer with the structure. `run_command` is for what no tool does (export, print, clipboard, Standardise, grids, templates, dialogs).
3. **Check before you claim.** A drawing is checked only when `render` was looked at and `get_structure` or `validate` agrees with what was asked (`visual-qa`). The write result's own SMILES and picture count as the first check.
4. **The person decides.** The first change asks the person in the window (Deny, Allow once, Always allow); the person can Stop you at any time. A refusal or a stop is an answer: report it and stop, never retry in a loop.
5. **One call, one undo step.** Plan changes so each call is a step the person would want to undo on its own. Never undo the person's work to fix your own; undo only your last call, and say so.
6. **Hand off in the window.** When done, `handoff {state: "ready", note}`; when you need the person, `handoff {state: "question", note}` (`handoff`).
7. **Read the error.** Every error names the next step. Do that once, then report.

## Layout of this pack

```
formchem-harness/
  SKILL.md                         this router and the doctrine
  references/tools.md              the 42 MCP tools and their arguments (generated by ./formchem agents sync)
  EVALS.json                       evaluation prompts and trigger tests for this pack
  sub-skills/
    session-and-connection/        connecting, the agent token, get_context, approval, Stop, connection errors
    drawing/                       documents, draw_from_smiles, draw_from_molfile, add_reaction, placement, convert
    edit-by-id/                    get_atoms and the 14 edit tools: atoms, bonds, charges, stereo, groups, arrows, text
    visual-qa/                     render, get_structure, validate and compute_properties to check your own work
    handoff/                       handoff states and notes, what the person sees, Agent Activity
    window-commands/               the window's commands through run_command; references/command-catalogue.md
    reactions/                     reaction schemes, the four reaction tools, Set Reaction Roles
    structure-analysis/            properties, the structure check, stereo, substructure and the chemistry commands
    extension-drawings/            reading and changing the drawing through a Form extension
```

Paths inside a SUB-SKILL.md resolve against that sub-skill's own folder. `references/tools.md` and `EVALS.json` live at the pack root.

## Routing

| The request | Load |
| --- | --- |
| No FormChem tools, 401 or "needs the agent token", connection refused, "is FormChem running", the first call of a session, the agent was stopped | `session-and-connection` |
| "What can FormChem do?" | `session-and-connection`, then answer from the table above |
| Draw a structure or reaction from SMILES, a molfile or a reaction SMILES; make, open, save or close a drawing; convert a file or folder | `drawing`, then `visual-qa` |
| Build a structure atom by atom; add or change a bond; set a charge, element, isotope, label, R/S or E/Z; replace a group; delete, move, scale, align or clean up by id; add an arrow, text or caption | `edit-by-id`, then `visual-qa` |
| Does it look right, is it valid, what is its InChIKey, SMILES or molfile, show me | `visual-qa` |
| The reaction in the drawing: steps, roles, atom mapping, reaction SMILES or RXN, balance, moles, yield | `reactions` |
| cLogP, TPSA, Lipinski, the structure check, stereo groups, SMARTS hits, hydrogens, abbreviations, atom lists, R-groups | `structure-analysis` |
| Export a picture or file for the person, print, the clipboard, Standardise, a template, the grid, the dark page, Preferences, any menu command | `window-commands` |
| Run an extension's command, which extensions are installed, read the drawing through an extension | `extension-drawings` |
| Tell the person you are done, ask them something, clear your note | `handoff` |
| Draw from a name, 3D, type amounts into the Stoichiometry panel | Not yet: say so (names in a later version, 3D in 0.10.0) and offer SMILES, or ask the person |
| Change FormChem's own code, add an MCP tool, edit this pack | Not this pack: `formchem-skillset` |

## When something fails

| What you see | Meaning | Do |
| --- | --- | --- |
| No FormChem tools at all | The MCP server is not connected in this client | Ask the person to run `./formchem agents install` in the FormChem folder, start FormChem with `./formchem`, then restart the client |
| 401, or "needs the agent token" | An HTTP setup without the 0.8.0 token | Ask the person to run `./formchem agents install` again, or to add `Authorization: Bearer` and the output of `./formchem agents token` to the client's FormChem entry; stdio (`./formchem mcp`) needs nothing |
| Connection refused | The engine is not running | Ask the person to run `./formchem` or open the app; the stdio entry starts the engine itself |
| "did not allow agents" or "blocked agents" | The person answered Deny, or blocked agents in Preferences | Stop and tell the person what you wanted to do |
| "The person stopped [agent]'s access" | The person pressed Stop | Stop working. Tell them what you were about to do; they can Allow again in Agent Activity |
| "Several drawings are open and no window shows one" | No `doc` and no active drawing | Call `list_open_documents` and pass `doc` |
| "Could not read the SMILES" or "the molfile" | The text does not parse; no drawing was left behind | Fix the text once, or ask the person |
| An edit error naming an id | A stale or wrong atom, bond or object id | Call `get_atoms` once and use the ids it returns |
| "already exists" from `save_document` or `convert` | Agent tools never write over a file | Choose a new path, or ask the person to save over it in the window |
| "has unsaved changes" from `close_document` | Only the person may discard changes | `save_document` first, or ask the person |
| "is not available right now" | A window command is off (nothing selected, nothing to undo, a later version) | Do not retry; tell the person the reason it gives |
| `renderer: "engine"` in a picture | No window answered; the engine drew the structures only | Fine for checking structures; say arrows and text were not drawn, or ask the person to open the window |

When a call keeps failing in a way this table does not explain, call the same tool once with the simplest arguments (`get_context`, then `draw_from_smiles {smiles: "C"}`). If that fails too, the problem is the server or the connection, not the plan: report it to the person with the error text.

## Done means

- `get_context` was called first and its answer shaped the plan.
- Every structure the agent drew was checked: the write result's SMILES or InChIKey matched what was asked, and anything about how it looks was confirmed with `render`.
- Nothing was claimed that a tool did not say; values were quoted from tool answers.
- Every change was one call and one undo step, and none was retried after a refusal or a stop.
- The work ends with a `handoff` (`ready` with a note, or `question` with the question).

## Setup, for the person

In the FormChem folder: `./formchem agents install` writes `.mcp.json` (its HTTP entry carries the agent token), `.codex/config.toml`, `.cursor/mcp.json` and Antigravity's `~/.gemini/config/mcp_config.json`, and copies this skill for Claude Code, Codex, Cursor and Antigravity. `./formchem agents token` prints the token; Window > Agents and MCP shows every setup line with it filled in. `./formchem` starts the engine (127.0.0.1:8220) and the window (http://localhost:5220). Claude Desktop and other stdio clients use `./formchem mcp`, which sends the token itself. Agents started from FormChem's own Claude Code, Codex, Cursor or Antigravity tabs are trusted and never asked.
