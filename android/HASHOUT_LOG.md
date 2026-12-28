# HASHOUT_LOG · android

Decisions and removed code for the Android shell, newest last.

## v0.17.0 · FormChem for Android (CONTRACTS.md C5, C9)

- The shell is FormPDF's layout as FormRig 0.17.0 carries it (the closest app: a Python engine under Chaquopy with the same window key handover), with FormChem's names, its engine entry `formchem_android.start` and its file types. `applicationId` is `ai.nodemode.formchem`, formcompiler's `catalog.identifier`; minSdk 34, targetSdk and compileSdk 35, `arm64-v8a` only.
- `Termux.kt`, `EngineProvider.kt` and `SecretKey.kt` are `/home/claude/sprint/shared/` byte for byte except the package line. The manifest declares no custom permission: the provider `${applicationId}.engine` is exported and answers only callers signed with the same key; `<queries>` names Termux and launcher apps.
- `Engine.kt`: `FormSecretKey.load(context, "formchem-secrets")` first; a `SecretKeyError` stops the start and `MainActivity` shows its message as it is (nothing makes a new key or deletes the wrapped one). The key is handed to Python in the process and zeroed after. On success the provider publishes the address, the window key and the MCP path `/mcp`; a failed start, `stop()` (the activity finishing) and an engine thread that ends (a watch every 2 s through `formchem_android.alive`) all call `EngineProvider.clear()`.
- The window key reaches the page the way the desktop shell gives it: a document-start script for the engine's origin only sets `window.__FORMCHEM_WINDOW_KEY`, which `io/window-key.ts` already reads and removes.
- VIEW and SEND take only `content:` URIs, for FormChem's own types and the chemistry types its Linux MIME package names (MOL, SDF, RXN, SMILES, CML, CDX, CDXML, PDB, CIF, mmCIF, JCAMP-DX). Pictures (PNG, SVG, PDF, EPS) are left out on Android so FormChem does not offer itself for every picture. `Files.bringIn` copies into `<data>/Inbox` with a 1 GiB cap; the page gets the copied file's path through `window.__formchemOpen`, the desktop's hand-over hook. Any other scheme is refused before the copy.
- Saving out: the page asks `FormchemAndroid.save(token, path, name, mime)` for a file inside FormChem's data folder; Android's save sheet picks the place and the file is copied there.
- RDKit and Indigo: checked against Chaquopy's index for Python 3.13 (https://chaquo.com/pypi-13.1/) on 2026-12-15; neither is there, and neither publishes an Android wheel on PyPI. Building RDKit (C++ with Boost) for Android is out of reach of this sprint's build, so both are left out under C5's `available()` rule. A later release could bring RDKit's own WebAssembly build into the window instead.
- No program is run from the APK and none is bundled (FormSlot is not bundled in FormChem), so `useLegacyPackaging` stays false and `setup/build_android` fetches nothing from formai-binaries.
- `setup/build_android` has five steps: the window, pydantic-core's wheel, the staged engine with the window, the notices, Gradle. `setup/android_wheels.py` is FormRig's with pydantic-core only. `setup/notices_android.py` lists the runtime, the shell's libraries and every Python package installed for Android with their texts, then appends the desktop `THIRD-PARTY-NOTICES.txt` for the window's npm packages.
- Removed code: none (new folder).

## v0.17.1 · The Chaquopy runtime has a second source and a pinned hash

- The first suite release built every Android app at once, and Maven Central answered the shared download of Chaquopy's arm64-v8a runtime with 429 Too Many Requests, so the pydantic-core build stopped. `setup/android_wheels.py` `target()` now tries Maven Central and then Google's mirror of it, which serves the same file, and accepts the zip only when its SHA-256 matches the pin for CHAQUOPY_PYTHON 3.13.16-0, so a second source cannot bring in a different runtime.
- Removed code: `TARGET_URL`, replaced by `TARGET_URLS` and `TARGET_SHA256`.

## v0.19.0 · The app starts, saves folders and says why a start failed

- The start failed on every device (issue 19, backend entry 381). `Engine.kt` also kept the failed answer for the life of the process, so opening the app again showed the old error. Only a good start is kept now, and `stop()` clears the answer a second time on the main thread, so a start that ended just before it cannot leave a dead address.
- A failed start shows its reason as text the person can select and scroll, with Try again. Try again calls `formchem_android.start` in the same process, so that function must leave nothing behind when it fails.
- `saveFolder(token, path)` opens Android's folder sheet and copies a whole folder. It answers `{"files", "of", "name"}`, or '' when cancelled. `Files.insideFolder` takes any folder below the data folder but not the data folder itself, which holds the keys and settings.
- `save` shows a toast when the copy fails and nothing when the person cancels. The type for the sheet comes from the name's ending, because Android adds an ending of its own when the type and the ending disagree (`x.smi.txt`).
- `window_script()` (backend entry 383) is asked for on the Python thread for each new WebView and added before `loadUrl`. A script added after `loadUrl` comes too late for the first page.
- `onResume` sends `form-resume` to the page (frontend entry 394). `WebView.onResume` and `onPause` are in `onStart` and `onStop`, not in `onResume` and `onPause`, so the page keeps running beside another app in split screen.
- `pointer()` leaves out every device that is also a touch screen or a pen: a pen screen names itself a mouse, and a tablet with one got the desktop layout. `reform()` compares the whole platform script, since a keyboard can come and go without the form changing.
- A download that no code took over shows a sentence and writes a log line without the query. A WebView drops such a download silently, which is how lost exports went unseen.
- The manifest has `android.webkit.WebView.MetricsOptOut`: Android's WebView can send usage statistics to Google, and nothing about a person's use leaves a Form app.
- The app shares no file with other apps, so no FileProvider was added.
- Not run on a device or an emulator from this repository: the Kotlin compiled, and the window ran against a stand-in shell in Chrome.
- Open: if Android drops the activity while a save sheet is up, the document it made stays empty. If the engine dies while the window is open, the window is not loaded again until the next start of the activity.
- Removed code: the `form` field, replaced by `told`.
