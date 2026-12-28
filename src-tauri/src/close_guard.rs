use std::collections::HashSet;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager, WebviewWindow, Window, WindowEvent};

pub const QUIT: &str = "app-quit";
const ASKED: &str = "formchem://close-asked";
const ANSWER_LIMIT: Duration = Duration::from_secs(8);

#[derive(Default)]
pub struct CloseGuard {
    ready: Mutex<HashSet<String>>,
    asked: Mutex<Option<Instant>>,
}

#[tauri::command]
pub fn close_guard(app: AppHandle, window: WebviewWindow, action: String) -> Result<(), String> {
    let guard = app.state::<CloseGuard>();
    match action.as_str() {
        "ready" => {
            guard.ready.lock().unwrap().insert(window.label().to_string());
        }
        "heard" => *guard.asked.lock().unwrap() = None,
        "front" => {
            let _ = window.unminimize();
            let _ = window.set_focus();
        }
        "quit" => app.exit(0),
        _ => return Err(format!("close_guard: no action {action}")),
    }
    Ok(())
}

pub fn forget(app: &AppHandle, label: &str) {
    let guard = app.state::<CloseGuard>();
    if guard.ready.lock().unwrap().remove(label) {
        *guard.asked.lock().unwrap() = None;
    }
}

fn ask(app: &AppHandle, label: &str) -> bool {
    let guard = app.state::<CloseGuard>();
    if !guard.ready.lock().unwrap().contains(label) {
        return false;
    }
    let mut asked = guard.asked.lock().unwrap();
    if asked.is_some_and(|at| at.elapsed() > ANSWER_LIMIT) {
        return false;
    }
    asked.get_or_insert_with(Instant::now);
    app.emit_to(label, ASKED, ()).is_ok()
}

pub fn on_event(window: &Window, event: &WindowEvent) {
    let app = window.app_handle();
    match event {
        WindowEvent::CloseRequested { api, .. } => {
            let last = !app.webview_windows().keys().any(|label| label != "splash" && label != window.label());
            if last && ask(app, window.label()) {
                api.prevent_close();
            }
        }
        WindowEvent::Destroyed => forget(app, window.label()),
        _ => {}
    }
}

pub fn quit(app: &AppHandle, window: Option<WebviewWindow>) {
    if !window.is_some_and(|window| ask(app, window.label())) {
        app.exit(0);
    }
}
