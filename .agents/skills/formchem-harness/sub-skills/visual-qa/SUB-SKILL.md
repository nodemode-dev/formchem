---
name: visual-qa
description: "Checks what the person sees in FormChem when the agent cannot see the window: reading command states from list_commands, confirming a command ran, undo availability as evidence of a change, extension states and the derived values an extension returns, asking the person to look with a question handoff, and the render and validation tools that arrive in 0.8.0. Use after running a command or extension, when the person says something looks wrong, or before saying a drawing change worked."
---

# Visual QA

## Purpose

Never claim a visible result you did not confirm. In 0.6.0 an agent still has no picture of the window and no render tool (it arrives in 0.8.0). Confirm through what the tools report (the reaction tools print the steps, map numbers and amounts they found; `stereo`, `check_structure` and `properties` read the chemistry after a command), and ask the person for the rest.

## What you can confirm today

| Question | How |
| --- | --- |
| Did the command run? | `run_command` returned without `isError`; its text is the window's answer |
| Is a toggle on (show-grid, menus-in-window)? | `list_commands {id}`: `checked` in the entry, when the window reports it |
| Is a command available? | `list_commands`: `off now` means not available; the catalogue comes from the window |
| Is an extension usable? | `extensions_list`: state ready, needs-permission or refused (with the reason) |
| Is the window there? | `get_context`: Window line |
| Did a drawing change land? | The command's answer, then `list_commands {id: "undo"}`: on means the active drawing has a step to undo (the catalogue can lag a moment) |
| Is a drawing open? | `list_commands {id: "save"}`: on only while one is open |
| What structure is in the drawing, and is it valid? | Only through an extension that returns `document.read` values: its SMILES, InChIKey, formula and `valence_errors` for the current revision (`extension-drawings`) |

The catalogue is mirrored from the window when it opens and when commands change; right after a command, a second `list_commands {id}` shows the state the window last sent.

## What you cannot confirm today

How the window looks: the drawing on the canvas, layout, theme, a dialog's contents, the Analysis panel's values, whether a panel is in the way. For those, post `handoff {state: "question", note}` asking the person to look ("Does the Analysis panel show C9H8O4 for the new structure?") and wait for their answer in the conversation.

## From 0.8.0

The agent drawing tools add `render` (an image of an object, a selection or the page), `get_structure` and `validate`, so an agent can check its own drawing. Until then never describe a drawing as checked or as looking right on the strength of a command's answer alone.

## Procedure

1. Act (`run_command`, `extension_command`).
2. Read the result text. An error ends the check: report it.
3. Confirm the state with `list_commands {id}` or `extensions_list` when the question is a state.
4. For anything only the eye can judge, ask the person with a question handoff.
5. Report what was confirmed and what the person was asked to look at.

## Gate

- [ ] Every "it worked" in the reply rests on a tool result.
- [ ] Anything visual that no tool confirms was put to the person, not assumed.
