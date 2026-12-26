# Android

FormChem for Android (new in v0.17.0) is the same window and the same engine as the desktop app, inside one APK. Chaquopy runs the engine's Python in the app on `127.0.0.1`, and an Android WebView shows the window. It installs on Android 14 (API 34) or later, on arm64 (`arm64-v8a`) devices only. RDKit and Indigo, which the desktop engine uses for most of its chemistry, have no Android build, so the Android app does the core chemistry in the window with RDKit.js and says "Not available on Android" for the rest. The app is experimental: formcompiler builds it as an experimental extra, and this repository has no device test for it. The app did not start before v0.19.0 (issue 19).

## Layout

| Path | What lives there |
| --- | --- |
| `android/app/src/main/java/ai/nodemode/formchem/MainActivity.kt` | The WebView, the window key and `window.__FORM_PLATFORM__` set before the page's scripts, files shared or opened from other apps (ACTION_VIEW, ACTION_SEND), the picker (ACTION_OPEN_DOCUMENT), saving a file (ACTION_CREATE_DOCUMENT) or a folder (ACTION_OPEN_DOCUMENT_TREE), the screen with the reason and Try again when the engine did not start, `form-resume` on return, and the page bridge `FormchemAndroid` |
| `android/app/src/main/java/ai/nodemode/formchem/Engine.kt` | Starts `formchem_android` once through Chaquopy, publishes the engine to `EngineProvider`, stops it with the app |
| `android/app/src/main/java/ai/nodemode/formchem/Files.kt` | Copies `content:` files into the data folder's `Inbox` (1 GiB cap), hands MOL, SDF and SMILES text (up to 64 MiB) to the window, and writes a saved file to the place the person picked |
| `android/app/src/main/java/ai/nodemode/formchem/Termux.kt` | The Termux bridge: probe, permission, starting an agent program in a Termux session |
| `android/app/src/main/java/ai/nodemode/formchem/EngineProvider.kt`, `android/app/src/main/java/ai/nodemode/formchem/SecretKey.kt` | The family's shared files: the engine's address for other apps, and the Android Keystore key that seals API keys |
| `android/app/src/main/AndroidManifest.xml` | The activity, and the MIME types FormChem opens: `.fchem`, `.fcdb`, MOL, SDF, RXN, SMILES, CML, CDX, CDXML, PDB, CIF, mmCIF and JCAMP-DX |
| `android/app/build.gradle.kts` | minSdk 34, targetSdk 35, `arm64-v8a`, the Chaquopy plugin and the staged Python |
| `backend/formchem_android.py` | The engine's Android entry point |
| `backend/app/services/window_store.py`, `backend/app/routers/window_store.py` | The window's settings kept between starts |
| `backend/app/services/outbox.py`, `backend/app/routers/outbox.py` | Files made in the window on their way to Android's save sheet |
| `backend/requirements_android.txt` | The engine's packages on Android (no RDKit, no Indigo) |
| `setup/build_android` | The whole build, from the repository root |
| `setup/android_start_check` | Starts the Android engine on a computer with only the Android packages, twice |
| `setup/android_wheels.py`, `setup/notices_android.py` | Wheels built for Android (pydantic-core with Rust) and the APK's notices |
| `frontend/src/ui/android.ts` | The window's side: form factor, the bridge (`saveToDevice`, `saveFolderToDevice`, `readOnDevice`), the GPU check |
| `frontend/src/ui/touch.ts` | Finger reach, and what stays open when the keyboard makes the window shorter |
| `frontend/src/engine/rdkit-window.ts` | RDKit.js in the window, used only when the platform is Android |
| `frontend/src/ui/termux.ts` | The dock's Termux tab |
| `android/README.md`, `android/HASHOUT_LOG.md` | The Android notes and decisions |

## How it is built

```sh
setup/build_android [VERSION]
```

It writes release-dist/formchem-VERSION-android-arm64.apk. VERSION defaults to the one in `src-tauri/tauri.conf.json`. The build needs Java 17, the Android SDK (`ANDROID_SDK_ROOT` or `ANDROID_HOME`), Node 22, Python 3.13 as `python3.13` (Chaquopy's build Python must match the app's) and Rust with the `aarch64-linux-android` target for pydantic-core; it installs NDK 28.2.13676358 unless `NDK_HOME` names one. In order it builds the window, builds the Android wheels with `setup/android_wheels.py`, stages the engine and `backend/requirements_android.txt`, starts that staged engine with `setup/android_start_check` (since v0.19.0; it stops the build when the engine does not start or a route fails), and runs Gradle's `assembleRelease`. Versions: AGP 8.13.2, Kotlin 2.2.21, Chaquopy 17.2.0, Gradle 8.14.3, Python 3.13 in the app. FormChem runs no other program on Android, so nothing is fetched from formai-binaries. Since v0.17.1 the download of the Python runtime tries a second copy of the same file and checks it is exactly the expected one.

The APK is signed with the family's release key when `FORMAI_ANDROID_KEYSTORE`, `FORMAI_ANDROID_KEYSTORE_PASSWORD`, `FORMAI_ANDROID_KEY_ALIAS` and `FORMAI_ANDROID_KEY_PASSWORD` are set (`FORMCHEM_ANDROID_*` and `FORMPDF_ANDROID_*` are read as fallbacks), and with Android's debug key otherwise.

For releases, formcompiler's `android` extra in its registry entry runs `setup/build_android "$FORMCOMPILER_VERSION"` on ubuntu-24.04 with Node 22, Python 3.13, Java 17 and Rust, and uploads the APK to the draft release. The extra is marked experimental: when it fails, the desktop release still goes out ([Releasing](Releasing)). Run a local Android build under the shared build lock on a shared machine; it is a heavy build.

## What works on Android and what does not

| Area | On Android |
| --- | --- |
| Drawing, pages, text, arrows, annotations, styles | Works: the window is the same |
| Saving and opening `.fchem` drawings, opening `.fcdb` databases | Works |
| SMILES, CXSMILES, MOL and SDF in (insert, paste, open, import, shared from other apps) | Works, through RDKit.js in the window |
| 2D layout, Clean Up, canonical SMILES, InChI, InChIKey, formula, masses, elemental analysis, R/S and E/Z, descriptors with Lipinski, Veber and Ghose, substructure search in the drawing, Copy As SMILES, CXSMILES, MOL, SDF, InChI and InChIKey | Works, through RDKit.js |
| Reactions, names, standardising, NMR and spectrum predictions, 3D builds, HELM, database chemistry, similarity search, CML and CDX input, V3000 query features | "Not available on Android" |
| xtb and CREST | Not on Android; they run only on a computer |
| Exporting pictures, molfile, SMILES, style files, notebook entries, database records and extension files | Works, through Android's save sheet |
| Exporting CDXML, SMARTS, RXN, reaction SMILES and spectra | "Not available on Android" |
| Print | Off, with the reason: export a PDF instead |
| 3D viewing | WebGL2 in the WebView |
| The Chat with a model provider | Works; API keys are sealed with the Android Keystore |
| Terminal tabs and Claude Code as the Chat's engine | Not on Android |
| Claude Code, Codex, OpenCode, Grok Build | In Termux on the device, started from the dock's Termux tab |
| Ollama | Reached by its address from the dock's Ollama tab |

None of these rows has a recorded check on a device in this repository.

## Form factors

The window reads `window.__FORM_PLATFORM__ = {os: "android", form}`: `desktop` on a window at least 1024 dp wide with a mouse or touchpad (DeX, Chromebook-class and large-screen Android), `tablet` at least 600 dp wide, `phone` otherwise. Desktop is the desktop layout, tablet the same layout touch-sized, phone one column with the Analysis panel over the canvas. The full menu row shows on every form factor and scrolls sideways when narrow. `frontend/src/ui/android.ts` sets `data-platform`, `data-form` and `data-keys` on the root element so the styles follow.

## Saving

Every export, Save As and Save a Copy goes through Android's sheets; plain Save keeps the drawing inside the app, where Home lists it. The window sends the bytes to the engine's outbox (`POST /api/android/outbox?name=`, a folder inside the app that is emptied at each start), then calls the bridge:

| Bridge method | What it does | What it answers |
| --- | --- | --- |
| `save(token, path, name, mime)` | Android's save sheet, then a copy of the file | the name the file got, or nothing after a cancel or a failure |
| `saveFolder(token, path)` | Android's folder sheet, then a copy of the folder ("Each structure as its own file") | `{"files", "of", "name"}`, or nothing after a cancel |

The notice waits for the answer and uses its name. A cancel says nothing; a failed copy shows a message from the shell. The bridge only answers calls from the engine's own page, for files inside FormChem's data folder.

## Settings and coming back

`localStorage` belongs to one address, and the engine's port can change. The engine takes the port of its last start when it is free, and keeps a copy of the window's settings in `window-store.json` in the data folder. `formchem_android.window_script()` gives the shell a script that puts them back before the page's first script. Keys and tokens are left out of that file.

Android freezes an app in the background and may leave its connection open but dead. The shell sends `form-resume` to the page on return; the page asks the engine for an answer, opens a new connection when none comes within 3 seconds, and loads what changed meanwhile.

## Termux

Claude Code, Codex, OpenCode and Grok Build run on the device inside Termux. The dock's Termux tab asks Termux which agents it has and shows a Start button for each; until Termux is installed and has allowed FormChem to run commands, the tab shows the two setup steps. The Chat tab works without Termux, with a model provider chosen in its settings.

## The contract

1. Anything the window can do without the engine's RDKit must go through `frontend/src/engine/rdkit-window.ts` on Android and leave the desktop path untouched (the module is never loaded on a computer).
2. A feature that cannot run on Android says "Not available on Android" in plain words; it never fails silently.
3. Files leave the app only through ACTION_CREATE_DOCUMENT or ACTION_OPEN_DOCUMENT_TREE; nothing writes to shared storage directly. A new export goes through `saveFile` or `saveFiles`, never a browser download, which a WebView drops.
4. The shared files (`Termux.kt`, `EngineProvider.kt`, `SecretKey.kt`) stay identical to the family's copies except the package line.
5. The version comes from `src-tauri/tauri.conf.json`; there is no Android-only version site.
6. Nothing about a person's use leaves the device: the manifest turns off the WebView's usage statistics (`android.webkit.WebView.MetricsOptOut`).

## Gotchas

- A module the engine loads at its start may import only what `backend/requirements_android.txt` lists. `setup/android_start_check` catches a slip.
- `sys.platform` is "android", not "linux"; hard links are refused; NumPy is 1.26.

- MOL, SDF and SMILES files shared from other apps are refused by the engine (no RDKit), so the window reads their text from `Inbox` and opens them itself; other formats are refused.
- The Android build cannot run on Windows.
- The APK signed with the debug key does not install over one signed with the release key.

## Related

[Architecture](Architecture) · [Agents and MCP](Agents-and-MCP) · [Releasing](Releasing) · [Troubleshooting](Troubleshooting) · [Manual: Android and touch](Manual-Android)
