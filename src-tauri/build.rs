const APP_COMMANDS: &[&str] = &["system_fonts", "open_window", "print_window", "check_for_update", "install_update", "set_window_title", "app_ready"];

fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(APP_COMMANDS)))
        .expect("the tauri build step failed");
}
