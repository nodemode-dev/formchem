---
name: formchem-harness
description: "Drives FormChem, the FormAI family's chemical structure drawing suite, through its MCP server. Use whenever the person wants an agent to work in FormChem: insert a structure from SMILES or a template, import a file into the drawing, export PNG, SVG, PDF, molfile or SMILES, copy as SMILES, standardise salts, scale a structure, set the grid or dark page, undo, run a menu command or extension, read the open drawing, perceive or map a reaction, read stoichiometry, get cLogP, TPSA or Lipinski, check a structure, read R/S labels, match SMARTS, or asks what FormChem can do, and FormChem is named or its tools (get_context, list_commands, run_command, extensions_list, extension_command, handoff, perceive_reactions, map_reaction, export_reaction, reaction_stoichiometry, properties, check_structure, stereo, substructure) are available. Covers 127.0.0.1:8220, approval, handoff, what waits for 0.8.0. Not for changing FormChem's source (formchem-skillset), other Form apps such as FormDeck, or standalone RDKit scripts."
license: Apache-2.0
metadata:
  author: nodemode-ai
  version: "0.7.0"
---

# FormChem harness

FormChem is a chemical structure drawing suite running on this computer. Its MCP server (`formchem`) lives in the engine and reaches the FormChem window, where the person sees everything an agent does. This pack is the method for using it.

## What exists today (0.7.0)

FormChem 0.7.0 has drawings: `.fchem` documents kept by the engine with undo, autosave and versions, an RDKit chemistry service that computes SMILES, InChIKey, formula, masses, CIP labels and valence warnings after every change, and a 2D canvas where the person draws structures with tools and hover keys. 0.5.0 added reactions and annotations (arrows, brackets, shapes, tables, TLC plates, captions, reaction perception, atom mapping, balance, the Stoichiometry panel, 206 templates, Find and rulers). 0.6.0 adds stereo, queries and analysis: CIP labels and enhanced stereo groups, Assign Wedges, abbreviations, explicit hydrogens, atom lists and query bonds, R-groups and Markush enumeration, substructure search and SMARTS, calculated properties with their methods, the isotope pattern, the Check Structure panel and Set Reaction Roles. 0.7.0 adds formats and exchange: chemistry files in and out with a report of what each format loses (molfile, SD, RXN, RD, SMILES, CXSMILES, SMARTS, InChI, CML, CDXML, CDX), File > Import into the open drawing, PNG, SVG, PDF and EPS pictures that keep the drawing inside, print, the clipboard with Copy As and Paste Special, Standardise, a command line for whole files, and the fixes of the owner's first desktop test: a scored 2D layout, the dark page (on by default), scaling structures on the sheet, grid types with snapping, and menus that fold into More menus. The family shell is still there: Home, menus, Preferences, the palette, the dock, Form extensions and Help.

The MCP server has fourteen tools: `get_context`, `list_commands`, `run_command`, `extensions_list`, `extension_command`, `handoff`, the reaction tools `perceive_reactions`, `map_reaction`, `export_reaction` and `reaction_stoichiometry`, and the read-only analysis tools `properties`, `check_structure`, `stereo` and `substructure`, plus the resource `formchem://guide`. `references/tools.md` lists them with every argument; it is generated from the server.

**What an agent can do with a drawing now.** `get_context` lists the drawings open in the window (id, title, path, unsaved changes, revision, fragment count, formula). Through `run_command`: open a `.fchem` or structure file by absolute path, insert a structure with `insert-smiles {smiles}` (it lands selected) or a template with `insert-template {id}`, undo and redo, save and close, and the canvas commands on the selection: select all, delete, duplicate, flip, rotate 90 degrees, align, distribute, stacking order, group, clean up, lay out and zoom (`window-commands`), plus the chemistry commands (wedges, stereo groups, hydrogens, abbreviations, query features, R-groups), and from 0.7.0 `import {path}` (a file into the open drawing), the exports and `print` (the person picks where to save in the desktop app), the `copy-*` commands, `standardise {steps}`, `scale-selection {percent or bond_length}`, `scale-up`, `scale-down`, `dark-page {on}` and the grid commands. Through the reaction tools: read the steps of a drawn scheme, map its atoms, export it as reaction SMILES or RXN, read its stoichiometry and balance, and set roles with `set-reaction-roles {role, objects}` (`reactions`). Through the analysis tools: properties with their methods, the structure check, CIP labels and stereo groups, and substructure hits by id (`structure-analysis`). Through a Form extension with the document permission: read the drawing with its derived SMILES, InChIKey, formula and valence errors, and change it by id (`extension-drawings`).

**What it cannot do yet.** There are no direct drawing tools: no drawing atoms, bonds, arrows or shapes by call or at a position, no reading the whole structure or its InChIKey back through MCP (the formula in `get_context`, the SMILES and CXSMILES in `stereo` and the other tools' answers are all), no rendering or conversion returned to the agent (the export commands save a file where the person chooses, and the copy commands write the person's clipboard; neither hands the agent the content). They arrive in 0.8.0. Amounts in the Stoichiometry panel are typed by the person; no tool writes them. When the person asks for something only those tools would do, say so plainly and offer the command or extension route. Never draw by other means and present it as FormChem's work.

## Doctrine (applies to every route)

1. **Context first.** Call `get_context` before anything else. It says whether a window is open, whether agents are allowed, which drawings are open and how big the command catalogue is.
2. **Honest about the version.** Only offer what the tools do. A command listed as off in `list_commands` is not available now (a later version, or nothing to act on); do not run it. A command that opens a prompt in the window waits for the person: say so instead of claiming the result.
3. **The person decides.** Commands, extension commands and a handoff with a state ask the person in the window the first time. A refusal is an answer: report it and stop, never retry in a loop.
4. **Hand off, do not announce in chat alone.** When done, `handoff {state: "ready", note}`; when you need the person, `handoff {state: "question", note}`. It shows in their window.
5. **Read the error.** Every error names the next step. Do that once, then report.

## Layout of this pack

```
formchem-harness/
  SKILL.md                         this router and the doctrine
  references/tools.md              the MCP tools and their arguments (generated by ./formchem agents sync)
  EVALS.json                       evaluation prompts and trigger tests for this pack
  sub-skills/
    session-and-connection/        connecting, get_context, the approval question, errors
    window-commands/               drawing work through run_command; references/command-catalogue.md
    reactions/                     the four reaction tools, the Reaction menu commands and Set Reaction Roles
    structure-analysis/            the four analysis tools and the stereo, hydrogen, abbreviation and query commands
    extension-drawings/            reading and changing the drawing through a Form extension
    handoff/                       handoff states, notes, clearing, what the person sees
    visual-qa/                     checking what the person sees without a render tool
```

Paths inside a SUB-SKILL.md resolve against that sub-skill's own folder. `references/tools.md` and `EVALS.json` live at the pack root.

## Routing

| The request | Load |
| --- | --- |
| No FormChem tools, connection refused, "is FormChem running", the first call of a session | `session-and-connection` |
| "What can FormChem do?", open Preferences, show the grid, run a menu command | `session-and-connection`, then `list_commands` and `run_command` |
| Draw or insert a structure from SMILES, insert a template, open a drawing or structure file, undo, save, select all, clean up, group, stacking order, zoom | `window-commands` |
| Import a file into the drawing, export a picture or a chemistry file, print, copy as SMILES or another format, make a structure larger or smaller, standardise, the grid, snapping, the dark page | `window-commands` |
| The reaction in the drawing: its steps, roles, atom mapping, reaction SMILES or RXN, balance, moles, limiting reagent, yield | `reactions` |
| Properties (cLogP, TPSA, Lipinski), a structure check, R or S, stereo groups, a substructure or SMARTS match, hydrogens, abbreviations, atom lists, R-groups | `structure-analysis` |
| Read atoms, bonds, InChIKey or valence errors from the open drawing, change it by id | `extension-drawings` (and `window-commands` when no extension fits) |
| Run an extension's command, which extensions are installed | `session-and-connection`, then `extensions_list` and `extension_command` |
| Tell the person you are done, ask them something, clear your note | `handoff` |
| Check what the person sees, did the command work, which commands are on | `visual-qa` |
| Draw atom by atom, place an arrow or shape, hand the agent a rendered image or a converted file, 3D, names | Not yet: say the drawing tools arrive in 0.8.0 (3D in 0.10.0, names in 0.9.0) and offer what exists: the export commands for the person, or `./formchem convert` in the person's terminal |
| Change FormChem's own code, add an MCP tool, edit this pack | Not this pack: `formchem-skillset` |

## When something fails

| What you see | Meaning | Do |
| --- | --- | --- |
| No FormChem tools at all | The MCP server is not connected in this client | Ask the person to run `./formchem agents install` in the FormChem folder (or approve the server in `/mcp`), start FormChem with `./formchem`, then restart the client |
| Connection refused | The engine is not running | Ask the person to run `./formchem` or open the app; the `formchem-stdio` entry starts the engine itself |
| "No FormChem window is open" | Commands, extensions and the approval question need the window | Ask the person to open FormChem, then retry once |
| "did not allow agents" or "blocked agents" | The person answered Deny, or blocked agents in Preferences | Stop and tell the person what you wanted to do; they can allow it in Preferences |
| "The catalogue is empty" | No window has sent its commands yet | Ask the person to open FormChem, wait a few seconds, call `list_commands` again |
| "No command has the id" | A stale or mistyped id | Use the ids `list_commands {text}` returns |
| "is not available right now" | The window says the command is off: a later version, or nothing to act on (no drawing open, nothing to undo, nothing selected). From 0.7.0 the window decides, so this is never a stale engine copy | Do not retry; tell the person the reason it gives |
| "takes no parameters" | The command does not accept arguments in this build | Run it without `params`; if it prompts, ask the person to fill the prompt |
| "Could not read the SMILES" | `insert-smiles {smiles}` got a string the engine cannot parse; nothing was inserted | Check the SMILES, fix it once, or ask the person |
| "Give the absolute path" or "does not exist" | `open-recent` needs an absolute path to a file that exists | Ask the person for the full path |
| "No reaction arrow has structures before or after it" | The scheme is not drawn where perception reads it | Ask the person to put the structures on the arrow's line and reagents above or below it |
| An error naming `perceive_reactions` | A reaction or step id is unknown or stale | Call `perceive_reactions` once and use the ids it returns |
| "Give smarts, or query_object" or "is not a fragment of this drawing" | `substructure` has no pattern, or the query fragment id is wrong | Pass a SMARTS or a fragment id from the tools' answers |
| An `import` error naming the path, "cannot import", or "holds nothing FormChem can draw" | The path is relative or missing, the kind is not a chemistry file, drawing or picture with a drawing, or the picture carries no drawing | Ask the person for the absolute path of a supported file |
| A fragment slot holding `error` in an analysis answer | The engine could not read that fragment; the others are fine | Report it for that fragment and go on with the rest |

## Done means

- `get_context` was called first and its answer shaped the plan.
- Nothing was claimed that the tools did not do; a structure was called drawn only when a command or extension answer said so, reaction numbers were quoted from the reaction tools, and requests beyond them were answered with "the drawing tools arrive in 0.8.0".
- Every command run returned without `isError`, or its error was reported to the person.
- The work ends with a `handoff` (`ready` with a note, or `question` with the question).

## Setup, for the person

In the FormChem folder: `./formchem agents install` writes `.mcp.json`, `.codex/config.toml` and `.cursor/mcp.json`, the Antigravity config in `~/.gemini/config/mcp_config.json`, and copies this skill for Claude Code, Codex, Cursor and Antigravity. `./formchem` starts the engine (127.0.0.1:8220) and the window (http://localhost:5220). Claude Code alone: `claude mcp add --transport http formchem http://127.0.0.1:8220/mcp`. Agents started from FormChem's own Claude Code, Codex, Cursor or Antigravity tabs are trusted and never asked.
