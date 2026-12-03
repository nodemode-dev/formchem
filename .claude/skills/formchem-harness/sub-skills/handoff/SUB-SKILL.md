---
name: handoff
description: "Hands work back to the person in the FormChem window with the handoff tool: the states working, ready, question and clear, writing a note that names the drawing, the object ids and the undo steps, listing current handoffs, and what the person sees alongside it (the editing chip with Stop, Agent Activity with undo for the latest call). Use when an agent finishes a task in FormChem, needs the person to decide something, is still working on a long task, was stopped, or wants to remove its note."
---

# Handoff

## Purpose

Tell the person where your work stands, in the place they are looking: the FormChem window. A chat reply can scroll away; a handoff stays until you clear it or post another. Hands back one short note the person can act on.

## The tool

`handoff {state?, note?}`

| state | Means | note |
| --- | --- | --- |
| `working` | You are still on it (a long batch, a multi-step scheme) | Optional: what you are doing |
| `ready` | Done, for the person to look at | One line: what to look at and how to undo |
| `question` | You need the person's input | Required: the one thing to decide |
| `clear` | Remove your handoff | Ignored |
| none | List every agent's current handoff | Not used |

One handoff per agent: a new state replaces your previous one. Notes are cut at 400 characters; keep them to one line. A handoff with a state changes what the person sees, so the first one from an outside agent asks the person in the window, like any change. With no window open the handoff is kept and shows when they open one.

## What the person already sees

While your calls change the drawing in front of them, the title bar shows "[agent] is editing", then "[agent] just edited" for three seconds, with Stop; what each call changed is outlined for a moment; Window > Agent Activity lists every call with its arguments, result, duration and Undo on the latest one. The handoff adds what those cannot: what the work was for, whether it is finished, and what you need.

## Writing the note

- Name the drawing (its title, or its id when it is Untitled) and what changed, with the numbers that matter: "Aspirin drawn in Untitled (C9H8O4, InChIKey BSYNRYMUTXBXSQ-UHFFFAOYSA-N); one undo step."
- Count the undo steps when there were several: "Acetic acid built in 4 steps (4 undo steps, or Undo in Agent Activity)."
- Say what you checked: "Checked with render and validate: no issues."
- A question asks one thing with the choices: "Save over /data/aspirin.fchem, or keep it as a new file?"
- No emoji, no markdown, no links the person cannot click, never the agent token.

## Procedure

1. Finish the work and check it (`visual-qa`), or reach the point where you need the person.
2. `handoff {state: "ready", note}` or `handoff {state: "question", note}`.
3. Say the same in one sentence in your reply.
4. When the person has answered a question, `handoff {state: "clear"}` or post the next state.

## When you were refused or stopped

A Deny, or "The person stopped [agent]'s access", ends the work: every further call, a handoff included, is refused. Say in the chat what you were about to do and that the person can allow you again (Agent Activity, Allow again), and stop.

## Gate

- [ ] The last call of the task is a handoff, or the reply says why there is none (a refusal, a stop, no window).
- [ ] A ready note names the drawing, what changed and how to undo it; a question note asks exactly one thing.

## Hands back

The note as posted, and the same sentence in the reply.

## Owned resources

None.
