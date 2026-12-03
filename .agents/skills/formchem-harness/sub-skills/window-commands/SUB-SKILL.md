---
name: window-commands
description: "Works on FormChem drawings through run_command, the only way an agent changes the window before the drawing tools of 0.8.0: finding commands with list_commands, opening a .fchem or structure file by path with open-recent, inserting a structure with insert-smiles {smiles} or a template with insert-template {id}, undo and redo, select-all, delete, duplicate, flips, rotate-90, align, distribute, stacking order, group and ungroup, clean-structure, layout-structure, check-structure, the 0.6.0 chemistry commands, zoom and the Analysis panel, reading params and off-now states, and telling the person what only they can do. Use when the person asks an agent to open, insert, tidy, arrange, undo or save something in FormChem, or asks which drawing commands exist."
---

# Window commands

## Purpose

Do drawing work in FormChem with the commands the person has, honestly. `run_command` runs one command in the window exactly as the person's click would, so whatever a command does for the person it does for the agent, prompts included. The agent cannot type into a prompt in the window, cannot see the canvas, cannot pick single atoms and cannot draw atoms one by one.

Most canvas commands act on the canvas selection. The agent sets the selection two ways only: `select-all`, or `insert-smiles {smiles}`, which leaves the inserted structure selected. Anything else the person selected stays as they left it, so say what the command will act on.

## Procedure

1. **Context.** `get_context`: a window must be open for any command to run, and the Documents lines list the open drawings with their id, title, unsaved changes, revision, fragment count and formula. Read it again after a change to confirm it (the revision goes up, the formula follows once the engine has worked it out).
2. **Look it up.** `list_commands {text: "[words]"}` or `list_commands {id: "[id]"}`. Read three things: `off now` (not available in this build or right now, with the reason), `params` (the only arguments it accepts), and `mutates` (one undo step in the drawing). `references/command-catalogue.md` maps the commands that touch drawings; the catalogue is the authority when they differ.
3. **Run it once.** `run_command {id, params}`. Pass `params` only when the catalogue lists them; otherwise the window answers "takes no parameters". A risky command needs `confirm: true`, and only after the person agreed.
4. **Read the answer.** "ran in the window" means the click happened. "is not available right now: [reason]" means off: report the reason, do not retry. A command that opens a prompt or dialog has run, and now waits for the person.
5. **Confirm and hand off.** Confirm what a tool can confirm (`visual-qa`), then `handoff` with what the person should look at or decide.

## Common jobs

| The person asks | Do |
| --- | --- |
| Open this file (absolute path to a `.fchem`, `.mol`, `.sdf`, `.smi`, `.cml`, `.cdxml`) | `run_command {id: "open-recent", params: {path}}`; a structure file becomes a new unsaved drawing |
| Draw or insert a structure from SMILES | `run_command {id: "insert-smiles", params: {smiles: "[SMILES]"}}`: one undo step into the active drawing (a new one when none is open), centred in the visible page and selected; the answer names the new fragment ids and the drawing. Then `get_context` for the formula. If `list_commands {id: "insert-smiles"}` lists no `smiles` param (an older build), run it bare and post `handoff {state: "question", note: "Paste [SMILES] into the SMILES prompt and press Insert"}`; never claim the structure was drawn until the person confirms |
| Insert a ring, amino acid, sugar, protecting group, reagent or glassware | `run_command {id: "insert-template", params: {id: "[template id]"}}`: one undo step, centred in view at the drawing's bond length, selected; without `id` it opens the library for the person. Ids such as `benzene`, `l-alanine` come from the engine's `GET /api/templates` |
| Draw from a name, a molfile text or by atoms; place an arrow, a shape or a caption | No command does this before 0.8.0 (the insert-arrow, insert-shape and insert-table commands only pick the person's tool). Offer SMILES through `insert-smiles {smiles}`, a template, or a file through `open-recent` |
| Stack or group objects | `bring-front`, `bring-forward`, `send-backward`, `send-back`, `group`, `ungroup` on the selection; off with "Select something on the canvas first" when nothing is selected |
| Anything about the reaction in the drawing | Load `reactions` |
| Undo the last change | `run_command {id: "undo"}`: one transaction, whoever made it |
| Tidy or lay out the structure | `clean-structure` (bond lengths and angles, keeps place and stereo) or `layout-structure` (fresh 2D coordinates): they act on the selection, or on every structure on the page when nothing is selected. Right after `insert-smiles` they act on the inserted structure |
| Delete, duplicate, flip, rotate, align, distribute | `select-all` (or the structure `insert-smiles` just selected), then `delete`, `duplicate`, `flip-horizontal`, `flip-vertical`, `rotate-90`, `align-*`, `distribute-h` or `distribute-v`. They are off with "Select something on the canvas first" when nothing is selected |
| Save | `save`; a drawing never saved before asks the person for a name, so say so in the handoff |
| Check the structure | The `check_structure` tool returns the issues with codes and ids (`structure-analysis`); `check-structure` opens the Check Structure panel for the person |
| Show the formula, masses or properties | `get_context` gives the formula of each open drawing and the `properties` tool every value with its method (`structure-analysis`); `show-analysis` or `compute-properties` opens the Analysis panel with the isotope pattern for the person |
| Stereo, hydrogens, abbreviations, query features, R-groups | Load `structure-analysis` for the commands and the tools that read the result |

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

- `references/command-catalogue.md`: the commands that touch drawings, their params, which act on the selection, the ones still off and what no command does yet. Open before planning drawing work.
