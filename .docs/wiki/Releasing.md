# Releasing

FormChem builds nothing in its own repository. After the version bump lands on main, push a branch `compile_vX.Y.Z` cut from main's head. formcompiler (`nodemode-dev/formcompiler`) picks it up on its 8-hourly watch or a manual run, builds every target and opens a draft release `formchem-vX.Y.Z` on its release page for review. formcompiler releases a commit only when `ci.yml` passed on that exact commit, and it holds the Apple and Windows signing identities and the updater key.

## Cutting a release

1. Add the release's section to `CHANGELOG.md` and its notes file.
2. Bump the version in all nine places in one commit, `chore(release): X.Y.Z (X.Y.Z)`, the last of the series: `frontend/package.json`, `frontend/package-lock.json` (both fields), `frontend/src/version.ts`, `backend/app/__init__.py`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json`, the release line in `src-tauri/flatpak/ai.nodemode.formchem.metainfo.xml` and the version badge in `README.md`.
3. Push `compile_vX.Y.Z` cut from that commit.
4. formcompiler builds macOS, Windows and Linux bundles with the frozen engine and writes `latest.json` for the updater when the signing key is set.
5. Check the draft release `formchem-vX.Y.Z` on formcompiler's release page, then publish it.

## Versions

A version is `X.Y.Z` with dots. The last number runs 0 to 9, then the middle number rises. Each development phase is one minor version, from 0.1.0 (the family skeleton) and 0.2.0 (the family shell) to 0.12.0 (family integration); 0.13.0 is desktop, release and docs, and 0.14.0, the parity pass, is the last phase of the plan. The phases and what each brought are on [Home](Home) and in `CHANGELOG.md`.

## The registry

formcompiler reads `apps/formchem.json` in its own repository: contract mode, CLI `formchem`, version file `src-tauri/tauri.conf.json`, checks `ci.yml`. That entry is its own pull request in formcompiler, never part of a FormChem pull request. The contract subcommands formcompiler calls are `./formchem install`, `./formchem install-desktop` and `./formchem desktop build --config <file>`.
