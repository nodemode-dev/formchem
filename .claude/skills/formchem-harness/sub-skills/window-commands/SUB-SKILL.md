---
name: window-commands
description: "Works on FormChem drawings through run_command, the only way an agent changes the window before the drawing tools of 0.8.0: finding commands with list_commands, opening a .fchem or structure file by path with open-recent, inserting a structure with insert-smiles, undo and redo, select-all, clean-structure, layout-structure, flips, zoom and the Analysis panel, reading params and off-now states, and telling the person what only they can do. Use when the person asks an agent to open, insert, tidy, undo or save something in FormChem, or asks which drawing commands exist."
---

# Window commands

## Purpose

Do drawing work in FormChem with the commands the person has, honestly. `run_command` runs one command in the window exactly as the person's click would, so whatever a command does for the person it does for the agent, prompts included. The agent cannot type into a prompt in the window, cannot see the canvas and cannot draw atoms one by one.

## Procedure

1. **Context.** `get_context`: a window must be open for any command to run.
2. **Look it up.** `list_commands {text: "[words]"}` or `list_commands {id: "[id]"}`. Read three things: `off now` (not available in this build or right now, with the reason), `params` (the only arguments it accepts), and `mutates` (one undo step in the drawing). `references/command-catalogue.md` maps the commands that touch drawings; the catalogue is the authority when they differ.
3. **Run it once.** `run_command {id, params}`. Pass `params` only when the catalogue lists them; otherwise the window answers "takes no parameters". A risky command needs `confirm: true`, and only after the person agreed.
4. **Read the answer.** "ran in the window" means the click happened. "is not available right now: [reason]" means off: report the reason, do not retry. A command that opens a prompt or dialog has run, and now waits for the person.
5. **Confirm and hand off.** Confirm what a tool can confirm (`visual-qa`), then `handoff` with what the person should look at or decide.

## Common jobs

| The person asks | Do |
| --- | --- |
| Open this file (absolute path to a `.fchem`, `.mol`, `.sdf`, `.smi`, `.cml`, `.cdxml`) | `run_command {id: "open-recent", params: {path}}`; a structure file becomes a new unsaved drawing |
| Draw or insert a structure from SMILES | `list_commands {id: "insert-smiles"}`. If it lists a SMILES parameter, pass it. If not, run it and post `handoff {state: "question", note: "Paste [SMILES] into the SMILES prompt and press Insert"}`; never claim the structure was drawn until the person confirms |
| Draw from a name, a molfile text or by atoms | No command does this before 0.8.0. Offer SMILES through `insert-smiles`, or a file through `open-recent` |
| Undo the last change | `run_command {id: "undo"}`: one transaction, whoever made it |
| Tidy or lay out the structure | `select-all`, then `clean-structure` or `layout-structure`, when the catalogue lists them on |
| Save | `save`; a drawing never saved before asks the person for a name, so say so in the handoff |
| Check the structure | `check-structure` is off until 0.6.0. The Analysis panel (`toggle-analysis`) shows formula and masses to the person; an extension can read valence errors (`extension-drawings`) |
| Show the formula or masses | `toggle-analysis` opens the panel for the person; the agent cannot read the values through commands |

## Rules

- One command per call, one undo step per changing command. Do not chain undo calls to "clean up" after a mistake without telling the person.
- Never work around an off command by running others that approximate it.
- A prompt, a file chooser or a save dialog belongs to the person: run the command, then ask them in a question handoff.
- Paths are absolute; relative paths are refused.

## Gate

- [ ] Every command run was found in `list_commands` first, with its params read.
- [ ] No result was reported that the command's answer did not state; prompts left to the person were named in a handoff.
- [ ] Off commands were reported with their reason, never retried.

## Owned resources

- `references/command-catalogue.md`: the commands that touch drawings, their params, the ones still off and what no command does yet. Open before planning drawing work.
