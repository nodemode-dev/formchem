# Releasing

FormChem builds nothing for release in its own repository. formcompiler (nodemode-dev/formcompiler) builds, signs and drafts every release from its registry entry for FormChem. This repository's job is to land a version bump on main with CI green. formcompiler releases a commit only when `ci.yml` passed on that exact commit, and it holds the Apple and Windows signing identities, the updater key and the Android release key (`FORMAI_ANDROID_*`); none of them live here.

## Cutting a release

1. **The work.** Work branches land on main through pull requests merged with a merge commit, never squashed ([Development Workflow](Development-Workflow), `.docs/BRANCHING.md`).
2. **The changelog.** Add the release's section to `CHANGELOG.md`, newest first, dated in US Eastern time, with Added, Changed, Fixed and Known limitations written for the people who use the app.
3. **The release commit.** Bump the version in one commit, `chore(release): X.Y.Z`, the last of the series. The v0.17.1 release commit (`git show --stat 0d93efc1`) changed these, and every release changes the same set: `CHANGELOG.md`, `README.md` (the version badge and the `Live - vX.Y.Z` badge), `backend/app/__init__.py`, `frontend/package.json`, `frontend/package-lock.json` (both fields), `frontend/src/version.ts`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json` (the version file formcompiler and the Android build read) and a new release line in `src-tauri/flatpak/ai.nodemode.formchem.metainfo.xml`.
4. **The pull request.** The owner's `fpush` signs the commits, opens the pull request and merges it with a merge commit when CI passes.
5. **The build.** The owner runs `formai-build`. It offers FormChem when the version on main is new and, once confirmed, creates or moves `compile_vX.Y.Z` to main's head and starts formcompiler. Nobody pushes a compile branch by hand; formcompiler's watch also runs every hour.
6. **The builds.** formcompiler builds macOS, Windows and Linux bundles with the frozen engine, writes the updater's latest.json when the signing key is set, and runs the experimental Android extra, `setup/build_android "$FORMCOMPILER_VERSION"` on ubuntu-24.04 with Node 22, Python 3.13, Java 17 and Rust for `aarch64-linux-android`, which uploads the APK from release-dist ([Android](Android)). An experimental extra that fails does not block the release.
7. **Publish.** Check the draft release `formchem-vX.Y.Z` on formcompiler's release page, then publish it.

## Versions

A version is `X.Y.Z` with dots, written `vX.Y.Z` in prose and tags. The last number runs 0 to 9, then the middle number rises. Each development phase was one minor version, from v0.1.0 (the family skeleton) and v0.2.0 (the family shell) to v0.12.0 (family integration); v0.13.0 is desktop, release and docs, and v0.14.0, the parity pass, the last phase of the plan. v0.15.0 is agent consent, v0.16.0 the family suite release, v0.17.0 Android and model providers, and v0.17.1 the Android build fix. What each brought is on [Home](Home) and in `CHANGELOG.md`.

## The registry

formcompiler reads apps/formchem.json in its own repository: contract mode, CLI `formchem`, version file `src-tauri/tauri.conf.json`, checks `ci.yml`, the `android` extra (experimental) and `catalog.project_extensions` (`.fchem` and, from v0.13.0, `.fcdb`). That entry is its own pull request in formcompiler, never part of a FormChem pull request. The contract subcommands formcompiler calls are `./formchem install`, `./formchem install-desktop` and `./formchem desktop build --config <file>`.

## The contract as it runs

The same three steps were run on Linux from a clean checkout for v0.12.0, as formcompiler runs them (not run again for later versions):

```sh
./formchem install
./formchem install-desktop
./formchem desktop build --config '{"bundle":{"linux":{"rpm":{"compression":{"type":"none"}}}}}'
```

- `install` makes the backend venv (backend/venv, not committed) with the engine's packages and installs the window's npm packages.
- `install-desktop` adds PyInstaller to the venv, stops with the next step if Rust or WebKitGTK is missing, installs the Tauri CLI if needed and runs `./formchem desktop check`, which also fails early on a missing document icon, MIME package or desktop entry.
- `desktop build` builds the window, freezes the engine (one file on Linux and Windows, a flattened folder on macOS) and passes `--config` to `tauri build`. The extra config above only turns off rpm compression, which keeps the rpm step short. It wrote the `.deb`, `.rpm` and AppImage under src-tauri/target/release/bundle/ in about 7 minutes on that machine; the installed app started under Xvfb, its engine answered `/api/health` and Home rendered.
- On Windows formcompiler runs `call formchem.bat install`, `call formchem.bat install-desktop` and `call formchem.bat desktop build --config <file>`, each followed by `if errorlevel 1 exit /b 1`; it passes the extra config as a file, because inline JSON does not survive cmd quoting. `desktop build` there builds the window, freezes a one-file engine without a console, checks it with `--selfcheck` and bundles the `.msi` and the NSIS `.exe`. On macOS the engine folder is signed with `APPLE_SIGNING_IDENTITY` when formcompiler sets it; a release that provides a certificate without that identity would leave the engine with ad hoc signatures, which notarization refuses.

**The frozen engine's data.** The frozen engine carries the built window, the notices, the template library and, from v0.13.0, all of `backend/app/data` at app/data inside the frozen engine: the names dictionary, the HELM monomers, the demo drawings and anything added there later, each read relative to the services folder. The v0.10.0 to v0.12.0 desktop builds carried only the templates, so names and HELM failed in the app. A check after any build: in the desktop app, Insert > Structure from Name with "caffeine", Insert > Biopolymer from HELM with `PEPTIDE1{G.G}$$$$`, and Help > Demos showing five cards.

**Dates.** The release line in the Flatpak metainfo carries a date; keep it equal to the CHANGELOG heading's date when the version is cut.
