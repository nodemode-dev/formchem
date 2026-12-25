#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod browser_menu;
mod close_guard;
#[cfg(target_os = "linux")]
mod desktop_entry;
mod engine_start;
mod packaged;
mod reveal;
#[cfg(target_os = "linux")]
mod system_wayland;
mod titlebar;
mod traffic_lights;
mod ui_scale;
#[cfg(windows)]
mod win_job;
mod window_store;

use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder, WindowEvent, Wry};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;
use tauri_plugin_updater::UpdaterExt;

struct Backend(Mutex<Option<CommandChild>>);
struct Pending(Mutex<Vec<String>>);
struct KeyScript(Mutex<String>);

const TITLE: &str = "FormChem";
const DOC_PREFIX: &str = "doc-";
const FALLBACK_LOGICAL: (f64, f64) = (1323.0, 860.0);
const MIN_LOGICAL: (f64, f64) = (980.0, 640.0);
const SCREEN_FRACTION: f64 = 0.9;
const CASCADE_LOGICAL: f64 = 28.0;
#[cfg(target_os = "linux")]
const DESKTOP: desktop_entry::Spec = desktop_entry::Spec {
    id: "ai.nodemode.formchem",
    name: "FormChem",
    comment: "Chemical structure drawing: molecules, reactions, spectra and 3D, with agents in the same window.",
    categories: "Science;Chemistry;Education;",
};
const OPENABLE: [&str; 30] = [
    "fchem", "fcdb", "mol", "mdl", "sdf", "sd", "rxn", "rdf", "rd", "smi", "smiles", "cxsmi", "cxsmiles", "sma", "smarts", "inchi", "cml",
    "cdxml", "cdx", "pdb", "ent", "cif", "mmcif", "jdx", "dx", "jcamp", "svg", "png", "pdf", "eps",
];
static NEXT_WINDOW: AtomicUsize = AtomicUsize::new(1);

type EngineStep = Result<CommandEvent, Option<engine_start::Wait>>;
type Builder<'a> = WebviewWindowBuilder<'a, Wry, AppHandle>;

fn kill_backend(handle: &AppHandle) {
    if let Some(child) = handle.state::<Backend>().0.lock().unwrap().take() {
        #[cfg(windows)]
        win_job::end();
        let _ = child.kill();
    }
}

fn start_limit(late: &tauri::async_runtime::Sender<EngineStep>, limit: std::time::Duration, wait: Option<engine_start::Wait>) {
    let late = late.clone();
    std::thread::spawn(move || {
        std::thread::sleep(limit);
        let _ = late.blocking_send(Err(wait));
    });
}

fn engine_failed(handle: &AppHandle, failure: engine_start::Failure, tail: &engine_start::Tail) {
    let text = engine_start::message(&failure, &tail.lines(), engine_start::engine_log().as_deref());
    eprintln!("formchem: {text}");
    if let Some(splash) = handle.get_webview_window("splash") {
        let _ = splash.hide();
    }
    handle
        .dialog()
        .message(text)
        .title(engine_start::APP)
        .kind(MessageDialogKind::Error)
        .blocking_show();
    close_splash(handle);
    kill_backend(handle);
    std::process::exit(1);
}

fn close_splash(handle: &AppHandle) {
    if let Some(splash) = handle.get_webview_window("splash") {
        let _ = splash.close();
    }
}

fn openable(path: &std::path::Path) -> bool {
    path.is_file()
        && path
            .extension()
            .and_then(|ext| ext.to_str())
            .map(|ext| OPENABLE.contains(&ext.to_ascii_lowercase().as_str()))
            .unwrap_or(false)
}

fn system_paths<I: IntoIterator<Item = String>>(args: I, cwd: &std::path::Path) -> Vec<String> {
    args.into_iter()
        .filter_map(|arg| {
            if arg.starts_with("file://") {
                arg.parse::<tauri::Url>().ok().and_then(|url| url.to_file_path().ok())
            } else {
                Some(std::path::PathBuf::from(arg))
            }
        })
        .map(|path| if path.is_absolute() { path } else { cwd.join(path) })
        .filter(|path| openable(path))
        .map(|path| path.to_string_lossy().into_owned())
        .collect()
}

fn doc_window(handle: &AppHandle) -> Option<tauri::WebviewWindow> {
    handle.get_webview_window("main").or_else(|| {
        let mut docs: Vec<(usize, tauri::WebviewWindow)> = handle
            .webview_windows()
            .into_iter()
            .filter_map(|(label, window)| label.strip_prefix(DOC_PREFIX).and_then(|n| n.parse().ok()).map(|n| (n, window)))
            .collect();
        docs.sort_by_key(|(n, _)| *n);
        match docs.iter().position(|(_, window)| window.is_focused().unwrap_or(false)) {
            Some(at) => Some(docs.swap_remove(at).1),
            None => docs.pop().map(|(_, window)| window),
        }
    })
}

fn hand_over(handle: &AppHandle, paths: Vec<String>) {
    if paths.is_empty() {
        return;
    }
    match doc_window(handle) {
        Some(window) => {
            let list = serde_json::to_string(&paths).unwrap_or_else(|_| "[]".into());
            let _ = window.eval(&format!(
                "(function f(n){{if(window.__formchemOpen)window.__formchemOpen({list});else if(n<60)setTimeout(function(){{f(n+1)}},250)}})(0)"
            ));
            let _ = window.set_focus();
        }
        None => handle.state::<Pending>().0.lock().unwrap().extend(paths),
    }
}

struct FoundUpdate(Mutex<Option<tauri_plugin_updater::Update>>);

#[derive(serde::Serialize)]
struct UpdateReport {
    status: &'static str,
    version: Option<String>,
    message: String,
    notes: Option<String>,
}

fn updater_configured(handle: &AppHandle) -> bool {
    handle
        .config()
        .plugins
        .0
        .get("updater")
        .and_then(|updater| updater.get("pubkey"))
        .and_then(|key| key.as_str())
        .is_some_and(|key| !key.is_empty())
}

fn update_report(status: &'static str, version: Option<String>, message: String) -> UpdateReport {
    UpdateReport { status, version, message, notes: None }
}

#[tauri::command]
async fn check_for_update(app: AppHandle) -> UpdateReport {
    if !updater_configured(&app) {
        return update_report("unconfigured", None, "This build has no update key configured, so it cannot check for updates.".into());
    }
    let updater = match app.updater() {
        Ok(updater) => updater,
        Err(err) => return update_report("failed", None, format!("Could not start the update check: {err}")),
    };
    match updater.check().await {
        Ok(Some(update)) => {
            let version = update.version.clone();
            let notes = update.body.clone().filter(|text| !text.trim().is_empty());
            if let Ok(mut slot) = app.state::<FoundUpdate>().0.lock() {
                *slot = Some(update);
            }
            let mut report = update_report("available", Some(version.clone()), format!("Version {version} is available."));
            report.notes = notes;
            report
        }
        Ok(None) => update_report("current", None, format!("{TITLE} is up to date.")),
        Err(err) => update_report("failed", None, format!("Could not check for updates: {err}")),
    }
}

#[tauri::command]
async fn install_update(app: AppHandle) -> Result<(), String> {
    if !updater_configured(&app) {
        return Err("This build has no update key configured, so it cannot install updates.".into());
    }
    let update = app
        .state::<FoundUpdate>()
        .0
        .lock()
        .ok()
        .and_then(|mut slot| slot.take())
        .ok_or_else(|| "No update is waiting; check for updates again.".to_string())?;
    let bytes = update.download(|_, _| {}, || {}).await.map_err(|err| format!("Could not install the update: {err}"))?;
    #[cfg(windows)]
    kill_backend(&app);
    update.install(bytes).map_err(|err| format!("Could not install the update: {err}"))?;
    kill_backend(&app);
    app.restart()
}

fn loopback_url(raw: &str) -> Result<tauri::Url, String> {
    let url: tauri::Url = raw.parse().map_err(|_| format!("not a URL: {raw}"))?;
    if url.scheme() == "http" && url.host_str() == Some("127.0.0.1") {
        Ok(url)
    } else {
        Err(format!("not a loopback URL: {raw}"))
    }
}

fn chrome<'a>(handle: &AppHandle, builder: Builder<'a>) -> Builder<'a> {
    #[cfg(target_os = "macos")]
    let builder = builder.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true);
    builder
        .decorations(titlebar::decorated(handle))
        .initialization_script(titlebar::script(handle))
        .initialization_script_for_all_frames(browser_menu::FRAMES)
        .title(TITLE)
        .min_inner_size(MIN_LOGICAL.0, MIN_LOGICAL.1)
        .accept_first_mouse(true)
        .enable_clipboard_access()
        .visible(reveal::BUILD_VISIBLE)
        .background_color(reveal::BACKGROUND)
        .on_page_load(|window, payload| {
            ui_scale::apply(window.as_ref());
            match payload.event() {
                tauri::webview::PageLoadEvent::Started => close_guard::forget(window.app_handle(), window.label()),
                tauri::webview::PageLoadEvent::Finished => traffic_lights::place(&window.as_ref().window()),
            }
        })
}

#[tauri::command]
fn system_fonts() -> Vec<String> {
    let mut db = fontdb::Database::new();
    db.load_system_fonts();
    let mut names: Vec<String> = db
        .faces()
        .flat_map(|face| face.families.iter().map(|(name, _)| name.trim().to_string()))
        .filter(|name| !name.is_empty() && !name.starts_with('.'))
        .collect();
    names.sort_by_key(|name| name.to_lowercase());
    names.dedup_by(|a, b| a.eq_ignore_ascii_case(b));
    names
}

#[tauri::command]
async fn open_window(app: AppHandle, window: tauri::WebviewWindow, url: String) -> Result<(), String> {
    let target = loopback_url(&url)?;
    let label = format!("{DOC_PREFIX}{}", NEXT_WINDOW.fetch_add(1, Ordering::SeqCst));
    let scale = window.scale_factor().unwrap_or(1.0);
    let (width, height) = window
        .inner_size()
        .map(|size| (size.width as f64 / scale, size.height as f64 / scale))
        .unwrap_or(FALLBACK_LOGICAL);
    let mut builder = chrome(&app, WebviewWindowBuilder::new(&app, &label, WebviewUrl::External(target)))
        .initialization_script(app.state::<KeyScript>().0.lock().unwrap().clone())
        .inner_size(width, height);
    if let Ok(at) = window.outer_position() {
        builder = builder.position(at.x as f64 / scale + CASCADE_LOGICAL, at.y as f64 / scale + CASCADE_LOGICAL);
    }
    let built = builder.build().map_err(|e| e.to_string())?;
    traffic_lights::place(&built.as_ref().window());
    reveal::conceal_extra(&built);
    Ok(())
}

#[cfg(target_os = "linux")]
#[tauri::command]
fn desktop_entry_status(app: AppHandle, state: tauri::State<'_, desktop_entry::DesktopEntry>) -> desktop_entry::Status {
    desktop_entry::status(&app, &state, &DESKTOP)
}

#[cfg(target_os = "linux")]
#[tauri::command]
fn desktop_entry_set(app: AppHandle, on: bool) -> Result<desktop_entry::Outcome, String> {
    desktop_entry::set_enabled(&app, &DESKTOP, on)
}

#[cfg(not(target_os = "linux"))]
#[tauri::command]
fn desktop_entry_status() -> serde_json::Value {
    serde_json::json!({ "outcome": "none", "appimage": false, "enabled": false, "path": "" })
}

#[cfg(not(target_os = "linux"))]
#[tauri::command]
fn desktop_entry_set(on: bool) -> serde_json::Value {
    let _ = on;
    serde_json::json!({ "outcome": "none", "appimage": false, "enabled": false, "path": "" })
}

#[tauri::command]
async fn print_window(app: AppHandle, label: String) -> Result<(), String> {
    let window = app
        .get_webview_window(&label)
        .ok_or_else(|| format!("no window labeled {label}"))?;
    window.print().map_err(|e| e.to_string())
}

fn open_main(handle: &AppHandle, port: u16, key_script: String) {
    let mut url: tauri::Url = format!("http://127.0.0.1:{port}").parse().expect("loopback url");
    let waiting: Vec<String> = handle.state::<Pending>().0.lock().unwrap().drain(..).collect();
    if !waiting.is_empty() {
        let mut query = url.query_pairs_mut();
        for path in &waiting {
            query.append_pair("open", path);
        }
    }
    let (width, height) = handle
        .primary_monitor()
        .ok()
        .flatten()
        .map(|monitor| {
            let size = monitor.size();
            let scale = monitor.scale_factor();
            ((size.width as f64 / scale) * SCREEN_FRACTION, (size.height as f64 / scale) * SCREEN_FRACTION)
        })
        .unwrap_or(FALLBACK_LOGICAL);
    let built = chrome(handle, WebviewWindowBuilder::new(handle, "main", WebviewUrl::External(url)))
        .initialization_script(window_store::script(handle, &format!("http://127.0.0.1:{port}")))
        .initialization_script(key_script)
        .inner_size(width, height)
        .center()
        .build();
    let Ok(main) = built else {
        engine_failed(handle, engine_start::Failure::Window, &engine_start::Tail::default());
        return;
    };
    reveal::conceal(&main);
    traffic_lights::place(&main.as_ref().window());
    let focus = main.clone();
    main.on_window_event(move |event| {
        if let WindowEvent::DragDrop(tauri::DragDropEvent::Drop { .. }) = event {
            let _ = focus.set_focus();
        }
    });
}

fn main() {
    #[cfg(target_os = "linux")]
    system_wayland::use_system_wayland();
    reveal::mark_launch();
    let builder = tauri::Builder::default();
    #[cfg(target_os = "linux")]
    let builder = builder.manage(desktop_entry::DesktopEntry::default());
    let app = builder
        .plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            hand_over(app, system_paths(argv.into_iter().skip(1), std::path::Path::new(&cwd)));
            if let Some(window) = doc_window(app).or_else(|| app.get_webview_window("splash")) {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .invoke_handler(tauri::generate_handler![
            system_fonts,
            open_window,
            print_window,
            check_for_update,
            install_update,
            traffic_lights::set_window_title,
            reveal::app_ready,
            desktop_entry_status,
            desktop_entry_set,
            ui_scale::ui_scale_get,
            ui_scale::ui_scale_set,
            titlebar::titlebar_get,
            titlebar::titlebar_set,
            window_store::window_store_set,
            close_guard::close_guard
        ])
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .on_window_event(|window, event| {
            close_guard::on_event(window, event);
            if window.label() != "splash"
                && matches!(event, WindowEvent::Resized(_) | WindowEvent::Focused(_) | WindowEvent::ThemeChanged(_) | WindowEvent::ScaleFactorChanged { .. })
            {
                traffic_lights::place(window);
            }
            if let WindowEvent::Destroyed = event {
                let _ = window.app_handle().emit("formchem://window-closed", window.label());
            }
        })
        .manage(Backend(Mutex::new(None)))
        .manage(Pending(Mutex::new(Vec::new())))
        .manage(FoundUpdate(Mutex::new(None)))
        .manage(KeyScript(Mutex::new(String::new())))
        .manage(close_guard::CloseGuard::default())
        .setup(|app| {
            #[cfg(target_os = "linux")]
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                let _ = app.deep_link().register_all();
                desktop_entry::sync(app.handle(), &DESKTOP);
            }
            let handle = app.handle().clone();
            reveal::round_splash(&handle);
            let engine = match packaged::engine_folder() {
                Some(program) => Ok(app.shell().command(program)),
                None => app.shell().sidecar("formchem-engine").map_err(|_| engine_start::Failure::Missing),
            };
            let started = engine.and_then(|engine| {
                engine
                    .env("FORMCHEM_PORT", "0")
                    .env("FORMCHEM_PORT_PREFER", "8221")
                    .env("FORMCHEM_WINDOW_KEY_STDOUT", "1")
                    .env(engine_start::SHELL_ENV, std::process::id().to_string())
                    .spawn()
                    .map_err(|err| engine_start::Failure::NotStarted(err.to_string()))
            });
            let (mut rx, child) = match started {
                Ok(pair) => pair,
                Err(failure) => {
                    std::thread::spawn(move || engine_failed(&handle, failure, &engine_start::Tail::default()));
                    return Ok(());
                }
            };
            #[cfg(windows)]
            win_job::hold_pid(child.pid());
            app.state::<Backend>().0.lock().unwrap().replace(child);
            let cwd = std::env::current_dir().unwrap_or_default();
            let from_args = system_paths(std::env::args().skip(1), &cwd);
            app.state::<Pending>().0.lock().unwrap().extend(from_args);

            tauri::async_runtime::spawn(async move {
                let pattern = regex::Regex::new(r"http://127\.0\.0\.1:(\d+)").unwrap();
                let key_pattern = regex::Regex::new(r"formchem-window-key: ([A-Za-z0-9_-]{32,})").unwrap();
                let (tx, mut events) = tauri::async_runtime::channel::<EngineStep>(64);
                let late = tx.clone();
                tauri::async_runtime::spawn(async move {
                    while let Some(event) = rx.recv().await {
                        if tx.send(Ok(event)).await.is_err() {
                            break;
                        }
                    }
                    let _ = tx.send(Err(None)).await;
                });
                start_limit(&late, engine_start::Wait::Address.limit(), Some(engine_start::Wait::Address));
                let mut port: Option<u16> = None;
                let mut key: Option<String> = None;
                let mut waiting = false;
                let mut stopped = false;
                let mut tail = engine_start::Tail::default();
                let mut failure = engine_start::Failure::Stopped(None);
                while let Some(step) = events.recv().await {
                    let text = match step {
                        Ok(CommandEvent::Stdout(bytes)) => {
                            let text = String::from_utf8_lossy(&bytes).into_owned();
                            if key.is_none() {
                                key = key_pattern.captures(&text).map(|found| found[1].to_string());
                            }
                            text
                        }
                        Ok(CommandEvent::Stderr(bytes)) => String::from_utf8_lossy(&bytes).into_owned(),
                        Ok(CommandEvent::Terminated(ended)) => {
                            failure = engine_start::Failure::Stopped(ended.code);
                            stopped = true;
                            start_limit(&late, engine_start::EXIT_WAIT, None);
                            continue;
                        }
                        Ok(_) => continue,
                        Err(None) => break,
                        Err(Some(_)) if stopped => break,
                        Err(Some(engine_start::Wait::Address)) if port.is_some() => continue,
                        Err(Some(wait)) => {
                            failure = engine_start::Failure::TimedOut(wait);
                            break;
                        }
                    };
                    for line in text.lines() {
                        tail.push(line);
                    }
                    if port.is_none() {
                        port = pattern.captures(&text).and_then(|found| found[1].parse::<u16>().ok());
                    }
                    if port.is_some() && key.is_some() {
                        break;
                    }
                    if port.is_some() && !waiting {
                        waiting = true;
                        start_limit(&late, engine_start::Wait::Key.limit(), Some(engine_start::Wait::Key));
                    }
                }
                drop(late);
                let key_script = match (&key, port) {
                    (Some(value), Some(found)) => format!(
                        "if (window.location.origin === {:?}) {{ window.__FORMCHEM_WINDOW_KEY = {:?}; }}",
                        format!("http://127.0.0.1:{found}"),
                        value
                    ),
                    _ => String::new(),
                };
                *handle.state::<KeyScript>().0.lock().unwrap() = key_script.clone();
                match port.filter(|_| key.is_some()) {
                    Some(found) => open_main(&handle, found, key_script),
                    None => engine_failed(&handle, failure, &tail),
                }
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("tauri app should build");

    app.run(|handle, event| match event {
        RunEvent::Exit => kill_backend(handle),
        RunEvent::MenuEvent(event) if event.id() == close_guard::QUIT => close_guard::quit(handle, doc_window(handle)),
        #[cfg(any(target_os = "macos", target_os = "ios"))]
        RunEvent::Opened { urls } => {
            let paths = urls
                .into_iter()
                .filter_map(|url| url.to_file_path().ok())
                .filter(|path| openable(path))
                .map(|path| path.to_string_lossy().into_owned())
                .collect();
            hand_over(handle, paths);
        }
        _ => {}
    });
}
