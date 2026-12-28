# Development Workflow

Engine: `backend/` (FastAPI, Python 3.12, its venv made by `./formchem install` in backend/venv, not committed). App: `frontend/` (vanilla TypeScript and Vite on port 5220 with `host: false` and `strictPort`, no framework). Desktop: `src-tauri/`. The `formchem-skillset` skill in `.claude/skills/` maps the codebase for agents working on it.

## Repo rules

- **Clean room.** FormChem is written only from the owner's clean-room specifications. Never open, run, decompile or read the private documentation of the commercial suite it replaces, and never copy its names, icons, templates or text.
- **Surgical edits.** Change one region at a time, by hand. No scripted rewrites, codemods, patch files or wholesale file rewrites.
- **Near-zero comments.** No comments in code except where truly unavoidable, no commented-out code. The reason behind a non-obvious decision goes in the HASHOUT log of the area it touches (`frontend/HASHOUT_LOG.md`, `backend/HASHOUT_LOG.md` or `android/HASHOUT_LOG.md`) as a short entry anchored by file and symbol.
- **Versions with dots.** Versions are written `X.Y.Z` in version files and `vX.Y.Z` in prose and tags, always with dots.
- **Commit identity.** nodemode-ai's own work is authored and committed as nodemode-ai, and the owner's `fpush` signs it when the pull request is opened. A contributor, and any chat or agent working for one, commits under the contributor's own name and GitHub email, and nobody else's commits are re-authored, re-signed, squashed or rebased.
- **No tests** unless the owner asks for them in words.
- **No emoji, no em dashes**, in code, UI text or markdown. Use commas, colons or parentheses.
- **Icons** are inline `currentColor` SVG from `frontend/src/ui/icons.ts`. No icon libraries.
- **z-index** only through the tokens in `frontend/src/styles/tokens.css`. Floating UI goes in `#overlay-root`.
- **Zero DOM flash.** Mount structure once and patch nodes; never rebuild a live container to change one node. Reserve space for async content. No theme or font flash at first paint.
- **Throttled verification.** Every UI change is checked in a browser under 4x CPU slowdown and network throttling for flashes, layout shift and focus loss before it lands.
- **Skills.** Every skill or sub-skill under `.claude/skills` or `.agents/skills` is authored and repaired through the god-tier-skill-creator pipeline, and its validator must report zero FAIL before a hand-back. `./formchem agents sync --check` fails when the mirror, the generated tool list or the vendored dock module drift.
- **Licences.** Every new dependency gets a `NOTICE.md` row first. GPL outside the bundle, AGPL nowhere, LGPL only as a separate program, non-commercial code or data never.

## CI

`.github/workflows/ci.yml` runs on every pull request and on pushes to main and `compile_v*` (runs on main and compile branches are never cancelled, because formcompiler releases a commit only when this workflow passed on it). Five jobs:

| Job | What it checks |
| --- | --- |
| frontend | `npm ci`, `npm audit --audit-level=low`, `npm run build` (which type-checks first) |
| backend | `pip install -r requirements.txt`, compile every module, `formchem_engine.py --selfcheck`, the pytest suite in `backend/tests`, `setup/agents.py sync --check`, then boot the engine and probe `/api/health` and `/api/version` |
| android-engine | on Python 3.13 with only the Android packages, `setup/android_start_check`: the Android engine starts twice and its routes answer |
| notices | `setup/notices.py --check`: third-party notices cover what ships |
| scripts | `bash -n` on every shell script, no em dash in tracked Markdown, no emoji in tracked text |

`.github/workflows/wiki.yml` publishes `.docs/wiki` to the GitHub wiki on a push to main that touches it. Nothing in CI builds the desktop app or the Android APK; formcompiler does ([Releasing](Releasing)).

## Commits

Conventional Commits with the version in the summary, `type(scope): summary (x.y.z)`, and a body. The version bump is the last commit of every series. Work happens on short branches from main (`feat/`, `fix/`, `docs/`, `chore/`), and pull requests merge with a merge commit, never squashed. The branch model, tags (`v*.*.*`, with dots) and protection settings are in `.docs/BRANCHING.md`; releases are on the [Releasing](Releasing) page.
