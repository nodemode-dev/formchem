---
name: android-providers-menus
description: "FormChem 0.17.0's suite work: the Android app (android/, setup/build_android, formchem_android.py, the RDKit and Indigo stand-ins and available(), RDKit.js chemistry in the Android window through rdkit-window.ts), the shared key store (form_secrets.py, SecretKey.kt), the language model provider setting and the Chat's provider mode (providers.py, chat/engine.py, chat-panel.ts), OpenCode, Ollama and Grok Build in the agent dock, Termux on Android, and the titlebar and menus per platform (titlebar.rs, caption-buttons.ts, the boot script). Use when any of these changes or misbehaves."
---

# Android, providers, keys, dock and menus

## Purpose

Keep FormChem in step with the family contracts (CONTRACTS.md C1 to C5, C9, C10) without changing its look: one Android shell copied from FormPDF, one key store copied from the family, one provider setting shared by every Form app, one dock module that is never edited, and one command list feeding every menu.

## File map

| Area | Files |
| --- | --- |
| Android shell | `android/` (`MainActivity.kt`, `Engine.kt`, `Files.kt`, `FormchemApp.kt`, the shared `Termux.kt`, `EngineProvider.kt`, `SecretKey.kt`), `setup/build_android`, `setup/android_wheels.py`, `setup/notices_android.py`, `backend/requirements_android.txt` |
| Android engine | `backend/formchem_android.py` (start, alive, stop, `window_script`, the stand-ins), `backend/app/core/native.py` (`available()`), `backend/app/core/android.py` (refusals), `services/window_store.py` (kept settings, `PUT /api/window/store`), `services/outbox.py` (`POST /api/android/outbox`), `setup/android_start_check` |
| Android window | `frontend/src/ui/android.ts` (the bridge: `save`, `saveFolder`, `readText`, Termux), `ui/touch.ts`, `io/live.ts` (`onReturn`, `onReopen`, `form-resume`), `ui/termux.ts`, `ui/ollama-tab.ts`, `styles/android.css`, `app/save-file.ts`, `app/system-open.ts` |
| Android chemistry in the window | `frontend/src/engine/rdkit-window.ts` (RDKit.js, `@rdkit/rdkit`), `io/api.ts` `IN_WINDOW`, `engine/client.ts` `derivedIn`, `app/documents.ts` `openInWindow`, `app/import-files.ts`, `ui/android.ts` `readOnDevice` with `Files.readText` for files shared from other apps |
| Keys | `backend/app/services/form_secrets.py` (shared, never edited), `services/keys.py` |
| Providers | `backend/app/services/providers.py`, `services/chat/engine.py`, `services/chat/providers.py` (`Responses`), `routers/chat.py`, `frontend/src/ui/chat-panel.ts` |
| Dock | `frontend/src/dock-adapter.ts`, `backend/app/services/agent_extra.py`, `agent_programs.py`, `claude_code.py`, `setup/agents.py` |
| Titlebar and menus | `src-tauri/src/titlebar.rs`, `main.rs` `chrome()`, `frontend/index.html` boot script, `ui/caption-buttons.ts`, `ui/titlebar-mode.ts`, `ui/native-menu.ts`, `app/menus.ts` |

## Rules

1. The shared files (`form_secrets.py`, `Termux.kt`, `EngineProvider.kt`, `SecretKey.kt`, the dock module and `agent_lookup.py`) are copied unchanged except a Kotlin package line. Extra agent programs are registered at run time in `agent_extra.py`.
2. A module-level RDKit or Indigo call is guarded with `available("rdkit")` from `app/core/native.py`, or the Android engine does not start. A feature that needs them raises through the stand-in and the engine answers 501 with "Not available on Android". On Android the window answers parse, derive, convert, export, layout, properties and substructure itself with RDKit.js, in the engine's response shapes, and passes anything it does not cover on to the engine; keep `IN_WINDOW` in `io/api.ts` and `ROUTES` in `rdkit-window.ts` in step, and never load the module on a computer.
3. Keys: `keys.start()` before any read; a key that cannot be opened raises `SecretsError` and is shown, never read as absent. Provider keys are `provider:[id]`; a key goes only to its provider's address, and never over plain http off the device.
4. The Chat's modes are `connected`, `claudecode` and `providers`; the old `anthropic`, `openai` and `ollama` settings and keys move into `providers` on first read. OpenCode picks Responses for `gpt-` models, Messages for Anthropic-compatible ones, chat completions otherwise.
5. macOS never draws a menu bar in a window: `has-native-menus` is set in the boot script. Linux and Windows open without decorations and FormChem's titlebar holds the menus; Linux's Use the desktop's titlebar is read in `titlebar.rs` when a window is built. On Android the full menu row shows and scrolls sideways; it is not folded.
6. Every new string goes through `t()` and into a keys part with all 25 languages; `./formchem i18n check` passes.
7. A module the engine loads at its start imports only what `backend/requirements_android.txt` lists. On Android `sys.platform` is "android", hard links are refused, NumPy is 1.26 and the app is killed without notice, so a lock from the same host is stale.
8. A new export goes through `saveFile` or `saveFiles` in `app/save-file.ts` and speaks after the answer, with the name in it. A browser download is dropped by a WebView.
9. A popup or field on touch forms does not close when only the window's height changes (the keyboard); use `closeUnlessKeyboard` and `reach` from `ui/touch.ts`.

## Gate

- `python3 setup/i18n_tool.py check` passes; `npx tsc --noEmit` is clean; `cargo check` in `src-tauri` passes.
- `setup/android_start_check` passes (Python 3.13 with only the Android packages; `ANDROID_CHECK_PYTHON` names a ready one).
- `cd android && ./gradlew :app:compileReleaseKotlin` compiles (the pip step needs `setup/build_android`'s wheels).
