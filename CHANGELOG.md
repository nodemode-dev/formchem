# Changelog

Versions follow `v*.*.*` with dots. Dates are US Eastern.

## 0.1.0 · 2026-12-02

The first version of FormChem. It starts, shows its window and connects to its engine, but it does not draw anything yet.

### New

- FormChem opens a window with the FormAI family look: a title bar, an empty canvas area and a status bar that says whether the engine is connected.
- The desktop app starts its own engine, shows a splash until the window is ready, and on macOS draws the title bar over the window frame with the traffic lights in place.
- Seventeen family themes, with an accent colour and intensity you can change. The choice is shared with the other Form apps, so changing it in one changes it in all.
- The interface is ready for 26 languages. The text is not translated yet, so every language shows English for now.
- Install, boot and build from the command line: `./formchem install`, `./formchem boot` for the window and engine together, and `./formchem desktop build` for the desktop app, each with a Windows `.bat` twin.
- The README, the wiki pages and the licence notices (`NOTICE.md` and `THIRD-PARTY-NOTICES.txt`) are in place.

### Under the hood

- The engine is a Python service that checks every request is from this computer and from the app's own window, and carries RDKit 2025.9.3 and Indigo 1.49.0 for the chemistry work that comes next.
- `.fchem` and the common chemistry file types (`.mol`, `.sdf`, `.rxn`, `.cdxml`, `.cdx`, `.smi`) are registered with the desktop app. Opening them does nothing yet.
