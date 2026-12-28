# Repo laws

Each law with the reason it exists and the exact format to follow. They apply to every file in the repository, including markdown, scripts and the `.bat` twins. `CLAUDE.md` at the repo root is the source; this file explains it.

## Contents

- Clean room
- Surgical edits
- Zero DOM flash
- Tokens, icons, z-index
- Comments and the HASHOUT logs
- Typography in text
- Tests
- Dependencies and licences
- Trademarks
- Ports, Vite and the engine
- Commits and versions
- The format contract

## Clean room

FormChem is written only from the clean-room specifications in the owner's planning sidecar. Never open, run, decompile or read the private documentation of the commercial suite FormChem replaces, never use its binaries or private APIs, and never copy its names, icons, templates, style sheets, sample files, splash screens or text. File formats are read and written from their public specifications and open implementations only. Reason: FormChem must be free of any claim that it copies the suite. Details in `sub-skills/clean-room/SUB-SKILL.md`.

## Surgical edits

Change existing files one region at a time with an exact-match edit, after reading the file in the same session. Never pipe source through sed, awk, perl or a Python rewrite, never apply a patch or a diff, never regenerate a file wholesale. New files are written whole, by hand, adapted from the family template. Vendored modules (`frontend/src/dock/`, `frontend/src/extensions/host-bridge.ts`, `backend/app/services/formext_host.py`, `backend/app/services/agent_lookup.py`) are copied byte for byte and never edited; `./formchem agents sync --check` verifies the dock and the agent finder. Reason: scripted and wholesale edits silently clobber concurrent work; one-region edits keep every change reviewable.

## Zero DOM flash

- Mount structure once, then patch nodes with the `ui/dom.ts` helpers: `setText`, `setClass`, `setHidden`, `setDisabled`, `setValue` (skips a focused input), `setStyleVar`, `setHtml(node, html, key)`, `patchList(container, items, {key, create, update})`.
- Never rebuild a live container to change one value.
- Reserve space before async content (`reserve`), swap media after decode (`swapMedia`), progress only after 300 ms (`delayedIndicator`, `pendingClass`).
- The app stays hidden until `revealApp()`; the pre-paint boot in `index.html` sets theme, overlay title bar and native-menu classes before first paint.
Reason: agents act while the person watches; any rebuild shows as flicker, lost focus or a jumping layout. Verify under 4x CPU and network throttling.

## Tokens, icons, z-index

- z-index only through `--z-*` tokens in `frontend/src/styles/tokens.css`. Never a raw number. Floating UI renders into `#overlay-root`, a direct child of body.
- CSS uses tokens and the `fc-` class prefix. Dark is the default; `light-mode.css` flips the variables.
- Icons come from `ui/icons.ts` via `icon(name, size)`: inline SVG, currentColor. A missing icon is added there in the same style. No icon libraries, no emoji as icons.

## Comments and the HASHOUT logs

Code carries near-zero comments and no commented-out code. Each non-obvious decision gets an entry in `frontend/HASHOUT_LOG.md` or `backend/HASHOUT_LOG.md` in the same change, naming the file and symbol, and saying what breaks if it is undone.

## Typography in text

No emoji anywhere: code, UI text, markdown, commit messages. No em dash (U+2014) in markdown or UI text; use a comma, a colon, parentheses, the interpunct or a new sentence. Every user-visible string goes through `t()` from `frontend/src/i18n/index.ts`.

## Tests

No tests, test files, test runners or test folders unless the owner asks for them in words. Checks (`npx tsc --noEmit`, `python -m compileall`, `bash -n`, scratch engines, scratch FastAPI apps under `/tmp`) run outside the repository and leave nothing behind.

## Dependencies and licences

Only what the repo already uses, unless the task names more. Every new dependency, binary, model, font or data file gets a `NOTICE.md` row first, with its licence. GPL stays outside the distributed bundle, AGPL nowhere, LGPL only as a separate program the person installs. Code or data with non-commercial terms never ships.

## Trademarks

Other vendors' product names appear only to name a file format: never as a FormChem command, menu, panel, template, style or agent tool name, and never as "like X" in UI text or READMEs. Never copy vendor help or tooltip text; link instead.

## Ports, Vite and the engine

Window 5220, preview 5221, engine 8220, desktop preferred engine port 8221. Vite keeps `server.host` false, an explicit port and `strictPort: true`. The engine answers only loopback hosts and same-site origins (`LocalGuard`), and every non-read request except `/mcp` and `/api/window/key` needs the window key header `x-formchem-window-key`.

## Commits and versions

```text
type(scope): plain summary (x.y.z)

One or two sentences saying why.
```

Types: feat, fix, chore, docs, build, ci, style, refactor. One coherent change per commit. Eastern time, no Co-Authored-By or other attribution lines. Identity `nodemode-ai` with the email `mackin@nodemode.ai` for nodemode-ai's own work only; working for a contributor, commit under the contributor's own name and GitHub email, and never re-author, re-sign, squash or rebase anyone else's commits. Check `git config user.name` and `git config user.email` before the first commit. The version bump commit `chore(release): x.y.z (x.y.z)` is the last of a series and changes all nine version sites listed in `.docs/BRANCHING.md`.

## The format contract

`docs/FORMAT.md` defines document.json, the `.fchem` package, the derived cache and the ops; `frontend/src/engine/model.ts` with `ops.ts` and `backend/app/services/model.py` with `ops.py` implement it exactly. When code disagrees with the file, the file wins. A format change edits the file and both models in one change, with identical validation error strings. Every document change is a transaction of ops, and one transaction is one undo step: one per gesture, per command and per agent call. Reason: the engine, every window, extensions and agents read the same document, and a field known to one side only is silently dropped or refused by the other. Details in `sub-skills/document-format/SUB-SKILL.md`.
