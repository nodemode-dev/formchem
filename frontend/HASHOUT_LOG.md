# frontend HASHOUT_LOG

Living log for the FormChem frontend and its desktop shell (src-tauri), _v0.1.0. It follows the family template (formdeck's window and formvis's title bar), so most reasons here are about what was kept, what was dropped, and why. The code carries almost no comments; the reasons live here, anchored by file and symbol. Read the map and the TOC first.

## Org navi map

```
src/main.ts                 entry: theme and language init, then startApp
src/app.ts                  composition root: shell hosts, title bar, drag regions, live socket, command clicks
src/commands/registry.ts    CommandRegistry and the commands singleton (DOM-free)
src/io/                     api.ts (REST), window-key.ts (key and ticket), live.ts (LiveClient)
src/ui/                     dom.ts, icons.ts, brand.ts, themes.ts, toast.ts
src/i18n/                   index.ts, keys/part00.json, locales/<code>/part00.json (26 languages)
src/styles/                 tokens.css (the only z-index source), base.css, shell.css
public/                     favicon.svg, manifest.webmanifest, splash.html
index.html                  pre-paint script: theme, overlay title bar, native menus, dock reservation
src-tauri/src/             main.rs (windows, chrome), traffic_lights.rs, reveal.rs, engine_start.rs
src-tauri/                  tauri.conf.json, capabilities, Info.plist, entitlements.plist, flatpak/
assets/                     formchem_mark.svg, icon_src/build.py, icon set
```

## TOC

1. Dependencies are the template's, nothing more · package.json
2. System fonts first, no web font · styles/tokens.css, index.html
3. Seventeen family themes · ui/themes.ts, index.html
4. One z-index scale and the shell tokens · styles/tokens.css
5. base.css is split out of tokens.css · styles/base.css
6. The app grid has three rows, the dock adds a fourth later · styles/shell.css, app.ts
7. Title bar layout and native menus · styles/shell.css, index.html
8. Overlay title bar and drag regions · index.html, app.ts, styles/tokens.css
9. The window key contract · io/window-key.ts
10. A generic live client · io/live.ts
11. The registry is DOM-free · commands/registry.ts
12. app.ts registers no commands · app.ts
13. Language storage and the empty locale files · i18n/index.ts, i18n/locales
14. The mark is inline and unique per call · ui/brand.ts
15. Vite: loopback only, strict ports, one proxy · vite.config.ts
16. Shell windows are built through chrome() · src-tauri/src/main.rs
17. Traffic lights are placed on both axes · src-tauri/src/traffic_lights.rs
18. The splash stays until the page is ready · src-tauri/src/reveal.rs, frontend/public/splash.html
19. The shell commands that remain · src-tauri/src/main.rs
20. Loopback only, and the engine handshake · src-tauri/src/engine_start.rs, tauri.conf.json, capabilities
21. File associations and the chemical mime types · tauri.conf.json
22. Entitlements, Info.plist and the Flatpak · src-tauri/entitlements.plist, Info.plist, flatpak/
23. Icons are drawn from the mark · assets/icon_src/build.py

## 1. Dependencies are the template's, nothing more · _v0.1.0 (package.json)

Runtime dependencies are @tauri-apps/api 2.12.1, @xterm/xterm 6.0.0 and @xterm/addon-fit 0.11.0 (the dock terminal in phase 2). Dev dependencies are typescript 7.0.2 and vite 8.3.5. All are pinned exactly as formdeck pins them, so one family upgrade moves every app together. There is no @tauri-apps/cli and no `tauri` script: the build scripts call the CLI themselves, and adding it later means @tauri-apps/cli 2.12.1 plus the script. `npm audit --audit-level=low` reports no vulnerabilities, and package-lock.json carries version 0.1.0 in both fields.

## 2. System fonts first, no web font · _v0.1.0 (styles/tokens.css, index.html)

The font stacks lead with system fonts (-apple-system, SF Pro, then Inter, Segoe UI, system-ui), so no web font is fetched and nothing can swap after first paint. That is why index.html has no font preload links. The cost is that Linux without Inter shows the system face. If the owner wants bundled Inter and JetBrains Mono, add @fontsource/inter 5.3.0 and @fontsource/jetbrains-mono 5.3.0 (both OFL-1.1) with formdeck's fonts.css, and a preload for the two weights used above the fold.

## 3. Seventeen family themes · _v0.1.0 (ui/themes.ts THEMES, index.html PROFILES and LIGHT)

formdeck has 16 profiles; the survey's "17" counted its interface line. To give FormChem the 17 the plan asks for, the 17th is formvis's `nineties` (labelled 90s, light), the next family theme in formvis and formVFX order. It is in `THEMES` and in both tables of the pre-paint script, so choosing it paints right on first frame. The default is `studio` with accent `#f97316`. The shared key `nodemode_ui_settings` is unchanged, and `watchSharedTheme()` follows the storage event, so changing the theme in another Form app restyles this one live.

## 4. One z-index scale and the shell tokens · _v0.1.0 (styles/tokens.css)

The whole formdeck z scale is kept, and `--z-toast: 3000` moved into the scale block so no raw number is left anywhere. formdeck's `--fd-9` to `--fd-18` became `--fc-9` to `--fc-18`, and `--fd-titlebar-h` became `--fc-titlebar-h` (44px). New tokens are `--fc-status-h` (28px; formdeck derived it from a slide token that is dropped), `--fc-handle`, `--fc-sel`, `--fc-guide`, `--fc-pasteboard`, and `--fc-stage-min-w` and `--fc-stage-min-h`, which reserve the canvas size so the stage never grows when the canvas mounts. Slide-only tokens (strip, props, notes, thumb, tabs, options) and the leftover `--cv-*` block are not carried. Density classes are `html.fc-density-compact` and `html.fc-density-comfortable`.

## 5. base.css is split out of tokens.css · _v0.1.0 (styles/base.css)

formdeck keeps the reset and the shared floating-surface rules inside tokens.css. Here tokens.css holds only variables, and base.css holds the reset, body font, `[hidden]`, `.icon`, reduced motion, `#overlay-root` (fixed, at the menu z token, pointer-events none with children auto), `#toast-root`, `.fc-toast` and the glass rule for `.fc-menu, .fc-dd-pop, .fc-flyout, .fc-search-pop, .fc-pop`. The split lets a later stylesheet be checked for raw z-index numbers by looking at one file. Toasts keep formdeck's order, oldest at the bottom.

## 6. The app grid has three rows, the dock adds a fourth later · _v0.1.0 (styles/shell.css, app.ts)

`.fc-app` rows are title bar, workspace and status. The terminal dock agent adds its row the way formdeck's terminal.css does: `:root[data-ft-dock="open"] .fc-app { grid-template-rows: var(--fc-titlebar-h) minmax(0,1fr) var(--ft-dock-h) var(--fc-status-h) }` plus the right-side variant, and mounts with `dock.mount(shell().root, shell().status)`. The workspace is a grid of stage column and panel; the panel has width 0 until the Analysis panel exists, and the stage has a dot grid and a reserved minimum size. `startApp()` is idempotent and returns the mount hosts (`ShellHosts`), so later modules mount into named hosts instead of querying the DOM.

## 7. Title bar layout and native menus · _v0.1.0 (styles/shell.css, index.html)

The title bar grid is brand, menubar, document slot, title tools. `.has-native-menus` hides the menubar and drops to three columns, formdeck's rule. index.html sets that class before first paint unless localStorage `formchem.menusInWindow` is '1' (formdeck's key renamed), so the bar never reflows when the setting is read. The dock reservation also reads `formchem.dock`; formdeck's old `formdeck_dock_*` fallbacks are dropped. The document title input `.fc-doc-title` is mounted hidden, because there is no document yet, and phase 2 shows it with `setHidden`.

## 8. Overlay title bar and drag regions · _v0.1.0 (index.html, app.ts, styles/tokens.css, styles/shell.css)

On macOS under Tauri the title bar is an overlay: the page row is 38px and the traffic lights sit in it. The pre-paint script adds `has-overlay-titlebar` to `<html>` for that case, so the row is never 44px first and 38px after. `--traffic-w` is 0 by default and 64px under that class, and the bar's left padding is `calc(var(--traffic-w) + var(--space-2))`, which gave 72px in the emulated check. Tauri only drags when the pressed element itself carries `data-tauri-drag-region`, so app.ts puts it on `.fc-titlebar`, `.fc-menubar`, `.fc-doc-slot` and `.fc-title-tools` and not on buttons, which stay clickable. A phase 2 module that adds a non-interactive wrapper inside the bar must add the attribute to it too.

## 9. The window key contract · _v0.1.0 (io/window-key.ts)

The window proves itself to the engine with header `X-Formchem-Window-Key`, kept in sessionStorage `formchem-window-key` and read first from the injected global `window.__FORMCHEM_WINDOW_KEY`. `POST /api/window/key` and `POST /api/window/ticket` are formdeck's endpoints. The module patches `window.fetch` for same-origin `/api/*` and `/mcp` so no caller can forget the header. The backend guard and the desktop shell must use exactly these names. `ui-settings.ts` (formdeck's mirror of localStorage to `/api/settings`) is not ported; the Preferences work in phase 2 may want it.

## 10. A generic live client · _v0.1.0 (io/live.ts LiveClient)

formdeck's LiveClient knows decks. This one is generic: the path is `/api/live?ticket=...`, it sends `{t:'hello', kind:'window', name}` on open, records `clientId` from the engine's own hello, and reconnects with backoff from 250ms doubling to 5s. While offline it queues every message except hello, sub, unsub and ping, so a command sent during a reconnect is not lost and a stale subscribe is not replayed twice. `onStatus` calls its handler at once with the current state, so the status bar can show "Connecting to the engine" without a flash of the wrong state.

## 11. The registry is DOM-free · _v0.1.0 (commands/registry.ts)

`CommandRegistry` takes a `KeyLike` instead of a KeyboardEvent and finds macOS through a guarded `navigator` check, so the command line tool or a worker can import it. `register(...defs)` throws on a duplicate id and returns an unregister function. Key combos are written `Mod+,` style: `formatKeys` shows glyphs on macOS and Ctrl+ elsewhere, and `acceleratorOf` turns Mod into CmdOrCtrl for Tauri menus. `catalogue()` is what `api.mirrorCommands` posts to `/api/commands/catalogue` so agents see the same list as the menus.

## 12. app.ts registers no commands · _v0.1.0 (app.ts)

No command is registered in phase 1, so phase 2 never meets a "duplicate command" error. The brand carries `data-cmd="home"` and does nothing until someone registers `home`. Clicks on any `[data-cmd]` inside #app run the command if it exists, and the window keydown calls `commands.dispatch(e)` except while typing without Mod. The shell has a single `startApp()` entry and floating UI goes to `#overlay-root`, a direct child of body, never inside the grid.

## 13. Language storage and the empty locale files · _v0.1.0 (i18n/index.ts, i18n/keys/part00.json, i18n/locales)

The storage key is `formchem_lang` (underscore, as formdeck's `formdeck_lang` was). There are 26 languages: English plus 25 locale folders, each with `part00.json` equal to `{}`. Values are keyed by the index of the English string, as in formdeck, so the translation pass fills the files without touching code. The skip list for `i18n_tool` is formdeck's with the `fc-` prefix; the slide-only classes `.fd-strip-scroll` and `.fd-notes-text` are dropped. `setLanguage(code)` stores and reloads, which avoids a half-translated window.

## 14. The mark is inline and unique per call · _v0.1.0 (ui/brand.ts brandMark)

`brandMark(size, label)` returns inline SVG with class `fc-mark`, and its gradient id is `fc-mark<N>-g`, unique per call. Two marks on one page (title bar and Home, later) would otherwise share an id, and the second would paint with the first's gradient or none when the first is hidden. `PRODUCT_NAME` is 'FormChem'. Icons stay inline `currentColor` SVG in `ui/icons.ts`: the map is formdeck's 210 names, byte for byte, with `icon(name, size)` falling back to `info`. No icon library is used. formvis's caption icons are not in the map; add them if Windows and Linux custom caption buttons are ever built.

## 15. Vite: loopback only, strict ports, one proxy · _v0.1.0 (vite.config.ts)

`server.host` is false, the dev port is 5220 and the preview port 5221, both with `strictPort`, so a busy port is an error and never a silent move to a port the engine's CORS list does not allow. `/api` is proxied to 127.0.0.1:8220 with `ws: true`, which also carries the live socket, and `/mcp` is proxied the same way, formdeck's shape. tsconfig adds `resolveJsonModule` for the locale files and includes vite.config.ts in the check.

## 16. Shell windows are built through chrome() · _v0.1.0 (src-tauri/src/main.rs chrome)

Every app window (main and `doc-N`) goes through one `chrome()` helper: on macOS `TitleBarStyle::Overlay` with `hidden_title(true)`, title "FormChem", minimum size 980x640 (formdeck's MIN_LOGICAL), the reveal background, and an `on_page_load(Finished)` that places the traffic lights. An app-wide `on_window_event` places them again on Resized, Focused, ThemeChanged and ScaleFactorChanged for every window except the splash. Windows and Linux keep native decorations for now. Title changes go through the `set_window_title` command, not `document.title` alone, because AppKit relays the title bar out after a title change and moves the lights. Only parse-checked with rustfmt; no cargo build was run.

## 17. Traffic lights are placed on both axes · _v0.1.0 (src-tauri/src/traffic_lights.rs)

Ported from formvis: left inset 14, row height 38, and the placement is applied again after 120 ms (`SETTLE`). Tao's own `traffic_light_position` is not used, because it sizes the title bar container to the button height plus y and only moves buttons sideways, and it re-applies itself on every draw. This code sizes the container to the whole 38px row and sets each button's origin on both axes, so the lights sit centred in the same row the page draws. It uses objc2-foundation 0.3 for `NSRect`, macOS only.

## 18. The splash stays until the page is ready · _v0.1.0 (src-tauri/src/reveal.rs, frontend/public/splash.html)

The splash stays until the page calls `app_ready` and at least 2.6 seconds have passed since launch, with a 20 second fallback reveal. On macOS and Linux the main window is created visible at alpha 0, because a hidden webview stops animation frames and the page would never reach its first frame. `revealApp()` in `ui/dom.ts` invokes `app_ready` with `{ bg: [r,g,b] | null }` after the first real frame, so the window background matches the theme. The splash page defines `window.formchemSplashDone()`; the shell calls it, then waits 220 ms for the bar to finish. The splash is transparent, 360x200, with corners rounded in Rust on macOS.

## 19. The shell commands that remain · _v0.1.0 (src-tauri/src/main.rs)

Kept from formdeck: `system_fonts` (labels and text annotations may use installed fonts), `open_window` (labels `doc-N`, cascaded 28px), `print_window` and `app_ready`. Dropped: `open_presenter`, `swap_presenter` and `monitor_count`, which exist only for the slide show. Added from formvis: `set_window_title`. Files to open arrive at launch as repeated `?open=<path>` parameters, and later through `window.__formchemOpen(paths)`, retried every 250 ms for 15 seconds until the page defines it. `formchem://window-closed` is emitted with the label on every window Destroyed.

## 20. Loopback only, and the engine handshake · _v0.1.0 (src-tauri/src/engine_start.rs, tauri.conf.json, capabilities)

`loopback_url` and the capability accept only `http://127.0.0.1:*`; formdeck also accepted localhost, but a single spelling is easier to audit. The shell starts the sidecar `formchem-engine` with `FORMCHEM_PORT=0`, `FORMCHEM_PORT_PREFER=8221`, `FORMCHEM_WINDOW_KEY_STDOUT=1` and `FORMCHEM_SHELL_PID`, reads the address `http://127.0.0.1:<port>` and the line `formchem-window-key: <key>` from stdout, and never shows lines containing `window-key` in the failure dialog. Exit code 2 means another engine holds the data folder. The log is `<data>/Logs/formchem-engine.log`. Only `FORMCHEM_DATA_DIR` and `~/formchem` are read; formdeck's legacy folder names are gone, and so is its `#[cfg(test)]` module.

## 21. File associations and the chemical mime types · _v0.1.0 (src-tauri/tauri.conf.json)

`.fchem` is the Editor with mime `application/x-formchem`. `.mol`, `.sdf`, `.rxn`, `.cdxml`, `.cdx` and `.smi` are Viewer, rank Alternate, so FormChem is offered but never takes the default from a dedicated chemistry app. Their mime types are the registered chemical ones: chemical/x-mdl-molfile, chemical/x-mdl-sdfile, chemical/x-mdl-rxnfile, chemical/x-cdxml, chemical/x-cdx and chemical/x-daylight-smiles. The bundle category is Productivity, because no family app uses a science category and the family apps use Productivity, GraphicsAndDesign, Video and Utility; the Linux deb section is `science`. AppImage `bundleMediaFramework` is false and deb and rpm carry no gstreamer recommends, since FormChem plays no media.

## 22. Entitlements, Info.plist and the Flatpak · _v0.1.0 (src-tauri/entitlements.plist, Info.plist, flatpak/)

entitlements.plist has only the two hardened-runtime exceptions the frozen engine needs (formvis's set); formdeck's audio-input and camera entitlements are dropped because FormChem uses neither. Info.plist keeps only `NSSupportsAutomaticGraphicsSwitching`, so the app stays on the integrated GPU, and has no camera, microphone or local network strings. The Flatpak drops `--socket=pulseaudio` (no sound) and keeps `--share=network` and `--filesystem=home`. The metainfo carries one release line, 0.1.0 dated 2026-12-02, and the homepage `https://formai.tools/download/?utm_source=github`. Cargo.lock was made with `cargo generate-lockfile` and resolves tauri 2.12.7, tauri-build 2.7.6, tauri-plugin-updater 2.14.1, tauri-plugin-shell 2.6.0, wry 0.57.4 and objc2-app-kit 0.3.2.

## 23. Icons are drawn from the mark · _v0.1.0 (assets/icon_src/build.py, assets/formchem_mark.svg)

`build.py` renders the mark with cairosvg and writes ICO and PNG with Pillow and its own ICNS writer, as formdeck's build.py does, so no npm registry call is needed. The full rasters are the mark as drawn with its own margin of 4 of 64. The macOS variant crops to the tile, draws it 824px on a 1024px canvas (100px margin, the family's Apple grid margin) with a drop shadow, and builds icon.icns from it; icon.ico (16 to 256) comes from the full mark. formdeck ships no Windows Square logo files, so none are made. cairosvg (LGPL-3.0-or-later) and Pillow (MIT-CMU) are build-time only, used in a throwaway venv, and are never shipped. The `--web` flag also writes the favicon and touch icons into frontend/public; it was not run, so those rasters are not made yet and the manifest points at favicon.svg.
