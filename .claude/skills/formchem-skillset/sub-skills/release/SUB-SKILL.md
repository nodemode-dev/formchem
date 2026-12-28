---
name: release
description: "Releasing FormChem: the ten version sites and the version bump commit, CHANGELOG.md, NOTICE.md and the generated THIRD-PARTY-NOTICES.txt, the README size line, CI, compile branches and formcompiler, the agent skills zip and manifest check, and the wiki. Use when cutting a version, when CI fails on notices, counts or agents, when adding a dependency that must be credited, or when preparing a compile branch."
---

# Release

## Purpose

Ship a version that builds the same everywhere, credits every dependency and carries agent skills that match the server. FormChem builds nothing in this repository: formcompiler builds the bundles from a compile branch.

## File map

| Path | Role |
| --- | --- |
| `.docs/BRANCHING.md` | Branches, commit shape, the ten version sites, compile branches, the release flow |
| `CHANGELOG.md` | One section per release, written before the bump |
| `NOTICE.md` | Every dependency, binary, model, font and data file with its licence; a row comes first, before use |
| `setup/notices.py` (`--check`) | Generates `THIRD-PARTY-NOTICES.txt` from installed packages, `package-lock.json` and `Cargo.lock` |
| `setup/line_counts.py` (`--check`) | The README size line |
| `setup/agents.py sync --check` | Tools reference, skills mirror, `agents/manifest.json`, the vendored dock and agent finder |
| `.github/workflows/ci.yml` | Frontend, backend, notices and script jobs |
| `.github/workflows/wiki.yml`, `.docs/wiki/` | The wiki, published from the folder on main |
| `src-tauri/tauri.conf.json` | The version formcompiler reads; updater endpoint and bundle settings |

## The ten version sites

`frontend/package.json`, `frontend/package-lock.json` (both fields), `frontend/src/version.ts`, `backend/app/__init__.py`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json`, the release line in `src-tauri/flatpak/ai.nodemode.formchem.metainfo.xml`, and the version badge and the family's `Live - vX.Y.Z` status badge in `README.md`. All change in one commit, `chore(release): x.y.z (x.y.z)`, which is the last of the series. The last number runs 0 to 9, then the middle number rises.

## Procedure

1. Merge the work branches; run `./formchem doctor` and a throttled pass through the changed UI.
2. `python3 setup/notices.py --check`, `python3 setup/line_counts.py --check`, `python3 setup/agents.py sync --check`; fix what they report in their own commits.
3. Write the `CHANGELOG.md` section in plain words: what the person can now do.
4. Commit the version bump last.
5. Push `compile_vX.Y.Z` from the bump commit; formcompiler builds macOS, Windows and Linux bundles and the skills zip from `.claude/skills`, and refuses a bad pack.

## Rules

- No attribution lines in commits. Identity `nodemode-ai` with the email `mackin@nodemode.ai` for nodemode-ai's own work only; a contributor's commits carry the contributor's own name and GitHub email, a chat's or agent's made for one included, and are never re-authored, re-signed, squashed or rebased.
- A dependency without a `NOTICE.md` row does not ship. GPL stays out of the bundle, AGPL nowhere.
- Do not run tauri build, cargo build or pyinstaller locally for a release; formcompiler builds.

## Gate

- [ ] The three checks above pass.
- [ ] The bump commit touches exactly the ten sites and nothing lands after it.
- [ ] CHANGELOG.md has the section for the version.
