---
name: handoff
description: "Hands work back to the person in the FormChem window with the handoff tool: the states working, ready, question and clear, writing the note, listing current handoffs, and what the person sees. Use when an agent finishes a task in FormChem, needs the person to decide something, is still working on a long task, or wants to remove its note."
---

# Handoff

## Purpose

Tell the person where your work stands, in the place they are looking: the FormChem window. A chat reply can scroll away; a handoff stays until you clear it or post another.

## The tool

`handoff {state?, note?}`

| state | Means | note |
| --- | --- | --- |
| `working` | You are still on it | Optional: what you are doing |
| `ready` | Done, for the person to look at | One line: what to look at |
| `question` | You need the person's input | Required: the one thing to decide |
| `clear` | Remove your handoff | Ignored |
| none | List every agent's current handoff | Not used |

One handoff per agent: a new state replaces your previous one. Notes are cut at 400 characters; keep them to one line.

A handoff with a state changes what the person sees, so the first one from an outside agent asks the person in the window (Deny, Allow once, Always allow). Agents in FormChem's own tabs are never asked. With no window open the handoff is kept and the person sees it when they open a window.

## Writing the note

- Say what changed or what to decide, not what you are: "Preferences open on the Agents section" beats "I am done".
- A question asks one thing with the choices: "Allow the Molecule Tools extension its network permission, or leave it off?"
- No emoji, no markdown, no links the person cannot click.

## In 0.2.0

There is no document yet, so a handoff is about the shell: a command you ran, an extension you ran, or a request you could not do ("Drawing arrives in 0.3.0; nothing was drawn"). From 0.3.0 handoffs will be able to point at documents.

## Procedure

1. Finish the work, or reach the point where you need the person.
2. `handoff {state: "ready", note}` or `handoff {state: "question", note}`.
3. Say the same in one sentence in your reply.
4. When the person has answered a question, `handoff {state: "clear"}` or post the next state.

## Gate

- [ ] The last call of the task is a handoff, or the reply says why there is none (a refusal, no window).
- [ ] A question handoff has a note that asks exactly one thing.
