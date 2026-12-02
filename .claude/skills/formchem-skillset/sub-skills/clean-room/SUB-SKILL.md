---
name: clean-room
description: "The clean-room rule for FormChem: every feature is written only from the clean-room specifications in the owner's planning sidecar, never from the commercial chemistry drawing suite FormChem replaces. Covers what may be read, what may never be opened, run or copied, file formats from public specifications and open implementations, naming and trademarks, and what to do when a request points at the suite. Use before any chemistry feature, file format, command or panel name, icon, template or help text, and whenever someone offers a screenshot, file, binary or document of the commercial suite."
---

# Clean room

## Purpose

Keep FormChem free of anything taken from the commercial suite it replaces. FormChem is written only from the clean-room specifications kept in the owner's planning sidecar; those specifications are the only description of the suite that anyone building FormChem reads.

## Allowed sources

- The clean-room specifications in the owner's planning sidecar (written in FormChem's own words, with requirements and acceptance criteria).
- The owner's `DEV_PLAN.md` for phases and decisions.
- Public specifications of file formats and open implementations with compatible licences (RDKit, Indigo and the others named in `NOTICE.md`).
- The FormAI family repositories (formdeck, formvis and the others) for shell, agent and desktop plumbing.
- General chemistry knowledge from textbooks and public references.

## Never

- Open, run, install, decompile or inspect the commercial suite, its binaries, its private APIs or its private documentation.
- Read its help, tutorials or forum answers that quote its text, to copy them.
- Copy its names for commands, menus, panels, templates or styles; its icons, splash screens, sample files, style sheets, templates or text.
- Work from a screenshot, recording or file of the suite that someone hands over. Decline, and offer to work from the specification instead.
- Name a vendor's product anywhere except to name a file format, and never as "like X" in UI text or READMEs.

## Procedure for a feature

1. Find the requirement in the clean-room specification and its acceptance criteria. If it is not there, stop: the owner adds it to the specification first.
2. Design the behaviour in FormChem's own words and the family's UI conventions.
3. For a file format, work from its public specification and open implementations only, and record the source in the HASHOUT log.
4. Choose names that describe what the feature does, not what the suite calls it.
5. Check `NOTICE.md` for every library, font or data file the feature needs; add the row first.

## When a request points at the suite

Say plainly that FormChem is a clean-room build and that you cannot use the suite's material. Offer the specification-based route. Never comply partly by "only looking" at the material.

## Gate

- [ ] The feature traces to a requirement in the clean-room specification.
- [ ] No name, icon, text or asset came from the commercial suite.
- [ ] File formats cite public specifications or open implementations.
