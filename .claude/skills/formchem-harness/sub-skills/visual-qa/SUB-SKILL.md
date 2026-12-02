---
name: visual-qa
description: "Checks what the person sees in FormChem when the agent cannot see the window: reading command states from list_commands, confirming a command ran, extension states, asking the person to look with a question handoff, and the render and validation checks that arrive in 0.3.0. Use after running a command or extension, when the person says something looks wrong, or before saying a change worked."
---

# Visual QA

## Purpose

Never claim a visible result you did not confirm. In 0.2.0 an agent has no picture of the window: there is no render tool until 0.3.0. Confirm through what the tools report, and ask the person for the rest.

## What you can confirm today

| Question | How |
| --- | --- |
| Did the command run? | `run_command` returned without `isError`; its text is the window's answer |
| Is a toggle on (show-grid, menus-in-window)? | `list_commands {id}`: `checked` in the entry, when the window reports it |
| Is a command available? | `list_commands`: `off now` means not available; the catalogue comes from the window |
| Is an extension usable? | `extensions_list`: state ready, needs-permission or refused (with the reason) |
| Is the window there? | `get_context`: Window line |

The catalogue is mirrored from the window when it opens and when commands change; right after a command, a second `list_commands {id}` shows the state the window last sent.

## What you cannot confirm today

How the window looks: layout, theme, a dialog's contents, whether a panel is in the way. For those, post `handoff {state: "question", note}` asking the person to look ("Is the grid visible on the canvas now?") and wait for their answer in the conversation.

## From 0.3.0

The chemistry phases add rendering (PNG or SVG of an object, a selection or the page) and validation (valence, charges, stereo, overlapping atoms) so an agent can check its own drawing. Until then do not describe drawings as checked.

## Procedure

1. Act (`run_command`, `extension_command`).
2. Read the result text. An error ends the check: report it.
3. Confirm the state with `list_commands {id}` or `extensions_list` when the question is a state.
4. For anything only the eye can judge, ask the person with a question handoff.
5. Report what was confirmed and what the person was asked to look at.

## Gate

- [ ] Every "it worked" in the reply rests on a tool result.
- [ ] Anything visual that no tool confirms was put to the person, not assumed.
