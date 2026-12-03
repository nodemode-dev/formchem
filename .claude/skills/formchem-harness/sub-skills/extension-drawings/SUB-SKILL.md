---
name: extension-drawings
description: "Reads and changes the open FormChem drawing through a Form extension, the one route before 0.8.0 that gives an agent the structure itself: extensions_list and extension_command, an extension's document permission, document.read (the document, its derived SMILES, InChIKey, formula, masses and valence errors), document.apply (FORMAT.md ops as one undo step), app.run, and the document events. Use when the person wants an agent to read atoms, bonds or computed values from the drawing, change it by id, or check valence through an installed or folder extension."
---

# Extension drawings

## Purpose

Use an extension as the agent's hands on the drawing until FormChem has its own drawing tools (0.8.0). An extension with the `document` permission sees the active drawing as `document.json` plus the engine's derived chemistry, and can commit FORMAT.md ops as one undo step. The agent reaches it only by running the extension's own commands with `extension_command`; the agent cannot call `document.read` or `document.apply` directly.

## Preconditions

- A window is open with a drawing active (`get_context`: the Window line, and the Documents lines list the open drawings).
- `extensions_list` shows an extension in state `ready` (or `needs-permission`, which the person answers the first time) whose commands do what is needed. FormPortal installs extensions; form.ext runs one from a folder. Building or installing one is the person's choice, not the agent's.

## What an extension sees

- `document.read {what: "all"}`: a head (`id`, `title`, `rev`, `dirty`, `path`, `page`, `writable`, `mode`, `format`, `format_version`), the whole `document`, and `derived` when the engine's cache matches `rev`. `what` may also be `page`, `selection` or `json`.
- `derived.fragments[fid]`: `smiles`, `cxsmiles`, `inchi`, `inchikey`, `formula`, `mw`, `exact_mass`, `mz` (charged only), `elemental_analysis`, `implicit_h`, `valence_errors` (`{atom, valence, allowed}`), `aromatic_rings`, `warnings` (`{code, atoms, bonds, text}`). From 0.6.0 the `check_structure` tool returns the full structure check by code and id (`structure-analysis`); the derived cache stays the way to read InChIKey and valence errors inside an extension.
- With no drawing open: `writable: false`, `page: null`. Check both before offering a change.

## What an extension can change

- `document.apply {label, ops}` commits FormChem ops (`set`, `ins`, `del`, `move` on paths into document.json, records addressed by id) as one transaction with one undo step named `label`. A refused change (a bond to a missing atom, a reused id) answers -32004 with the first reason, and nothing changes.
- Coordinates are points, x right, y down, 14.4 pt default bond length; ids are new random ids, never reused.
- `app.run {command, args}` runs a window command as one undo step labelled with the extension's name.
- Events: `document.changed` and `document.opened` with `{id, title, rev, dirty}`; `selection.changed` once the canvas selection is wired.

## Procedure

1. `extensions_list`; pick the extension and command by their stated purpose. Never invent an id or command.
2. `extension_command {id, command, args}`. The person is asked to allow the extension the first time.
3. Report the extension's answer as the extension's, with the values it returned (SMILES, InChIKey, valence errors). Name the revision when it is given.
4. If no suitable extension exists, say so and offer what the commands can do (`window-commands`); do not compute chemistry elsewhere and present it as FormChem's.

## Gate

- [ ] The extension and command came from `extensions_list`.
- [ ] Every value reported came from the extension's answer, with its revision when given.
- [ ] A change made through an extension was one undo step, and the person was told how to undo it.
