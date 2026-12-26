# FormChem for Android

The Android app is the same window and the same engine as the desktop app. Chaquopy runs the engine's Python inside the app on 127.0.0.1; an Android WebView shows the window. It installs on Android 14 (API 34) and newer, `arm64-v8a`.

RDKit and Indigo, the chemistry libraries behind structure perception, layout, names, conversion, search, NMR prediction and 3D building, have no Android build: neither PyPI nor Chaquopy's package index publishes one. They are not in the APK. The engine starts without them, and every feature that needs them answers "Not available on Android" in plain words; drawing on the canvas, pages, text, arrows, saving and opening `.fchem` drawings and the Chat with a model provider work. 3D viewing uses WebGL2 in the WebView.

The core chemistry runs in the window instead, through RDKit.js (`@rdkit/rdkit` 2026.9.3, BSD-3-Clause), whose WebAssembly file the frontend build bundles; nothing is fetched at run time. `frontend/src/io/api.ts` sends `/api/chem/parse`, `derive`, `convert`, `export` and `layout` and `/api/analysis/properties` and `substructure` to `frontend/src/engine/rdkit-window.ts` when `window.__FORM_PLATFORM__.os` is `android`, and the document client fills the engine's empty identifiers, formula and masses from it. MOL, SDF and SMILES files shared from other apps are read the same way: the engine refuses them, so the window asks `Files.readText` for the text of the copy in `Inbox` and opens it as a new drawing. A request it does not cover (reactions, InChI, CML or CDX input, V3000 query features) goes on to the engine, which answers "Not available on Android". On a computer nothing changes and the module is never loaded.

## Build

From the repository root:

```bash
setup/build_android [VERSION]    # release-dist/formchem-VERSION-android-arm64.apk
```

It needs Java 17, the Android SDK (`ANDROID_SDK_ROOT`), Node 22, Python 3.13 as `python3.13` and Rust with the `aarch64-linux-android` target (for pydantic-core); the NDK 28.2.13676358 is installed unless `NDK_HOME` names one. Versions: AGP 8.13.2, Kotlin 2.2.21, Chaquopy 17.2.0, Gradle 8.14.3, Python 3.13 in the app. FormChem runs no other program on Android, so nothing is fetched from formai-binaries.

Before Gradle, the build starts the staged engine on this computer with `setup/android_start_check`, with only the Android packages, twice, the second time with what a killed app leaves behind. It also runs alone and in CI.

The APK is signed with the family's release key when `FORMAI_ANDROID_KEYSTORE`, `FORMAI_ANDROID_KEYSTORE_PASSWORD`, `FORMAI_ANDROID_KEY_ALIAS` and `FORMAI_ANDROID_KEY_PASSWORD` are set (`FORMCHEM_ANDROID_*` and `FORMPDF_ANDROID_*` work as fallbacks), with Android's debug key otherwise.

## What is here

| File | Role |
| --- | --- |
| `app/src/main/java/ai/nodemode/formchem/MainActivity.kt` | the WebView, the window key and `window.__FORM_PLATFORM__` before the page's scripts, the kept settings, files in and out, `form-resume` on return, the reason and Try again when the engine did not start, the Termux bridge for the page |
| `Engine.kt` | unwraps the secrets key, starts `formchem_android.start` once, publishes the engine to `EngineProvider`, clears it when the engine stops |
| `Files.kt` | `content:` files copied into the data folder's `Inbox` with a 1 GiB cap; `readText` hands a MOL, SDF or SMILES file there (up to 64 MiB) to the window as text through the bridge's `readText`, so RDKit.js reads it when the engine cannot; saving a file or a whole folder out through Android's sheets |
| `Termux.kt`, `EngineProvider.kt`, `SecretKey.kt` | the family's shared files, unchanged except the package line |

## The page's bridge

`window.FormchemAndroid` answers through `window.__formchemAndroidDone(token, text)`:

- `save(token, path, name, mime)`: Android's save sheet, then a copy. Answers the final name, or '' after a cancel or a failure (a failure shows its own message).
- `saveFolder(token, path)`: Android's folder sheet, then a copy of the folder. Answers `{"files", "of", "name"}`, or '' after a cancel.
- `readText(token, path)`: the text of a shared MOL, SDF or SMILES file.
- `termuxProbe`, `termuxAllow`, `termuxStart`: the Termux tab.

A path must be inside FormChem's data folder; files made in the window go to its `Outbox` first through `POST /api/android/outbox`. The shell sends the event `form-resume` when the person comes back, and `form-platform` when the form factor or keyboard changed. The WebView's usage statistics are turned off in the manifest.

## Form factors

The window reads `window.__FORM_PLATFORM__ = {os: "android", form}`: `desktop` on a window at least 1024 dp wide with a mouse or touchpad (DeX, Chromebook-class and large-screen Android), `tablet` at least 600 dp wide, `phone` otherwise. Desktop mode is the desktop layout; tablet is the same layout touch-sized; phone is one column, with the Analysis panel over the canvas. The full menu row shows on every form factor and scrolls sideways when narrow.

## Not on Android

RDKit and Indigo features that RDKit.js in the window does not cover, xtb and CREST, the dock's terminal tabs, Claude Code as a chat engine and the agent programs' Install commands each say so in the app. Claude Code, Codex, OpenCode and Grok Build run in Termux, started from the dock's Termux tab; Ollama is reached by its address from the dock's Ollama tab.
