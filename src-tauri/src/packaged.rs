use std::path::PathBuf;

const ENGINE: &str = if cfg!(windows) { "formchem-engine.exe" } else { "formchem-engine" };

pub fn engine_folder() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?;
    [dir.join("../Resources/engine"), dir.join("engine")]
        .into_iter()
        .map(|folder| folder.join(ENGINE))
        .find(|program| program.is_file())
}
