# Getting Started

## Requirements

Python 3.12 or later, Node 20.19+ or 22.12+, and for desktop builds Rust with the Tauri toolchain. `./formchem doctor` checks them, the backend venv and its packages, and whether ports 5220 and 8220 are free.

## Install and boot

```
./formchem install      # backend venv and frontend packages
./formchem              # engine on 127.0.0.1:8220, app on http://localhost:5220
```

Windows: `formchem.bat install`, then `formchem.bat`. One-click installers: `formchem_oc_install` and `formchem_oc_install.bat`.

## Commands

| Command | What it does |
| --- | --- |
| `./formchem` or `./formchem boot` | engine and app together |
| `./formchem backend`, `./formchem frontend` | one half only |
| `./formchem build`, `./formchem serve` | build the frontend, serve it from the engine (preview on 5221) |
| `./formchem install-desktop`, `./formchem desktop dev`, `./formchem desktop build` | the Tauri desktop app |
| `./formchem freeze` | freeze the engine into the desktop sidecar |
| `./formchem i18n check`, `scan`, `export`, `import` | the interface languages: gaps, new strings, CSV out and in |
| `./formchem counts` | lines of code per language |
| `./formchem doctor`, `./formchem clean` | checks, cleanup |
| `./formchem mcp` | the MCP server over stdio |
| `./formchem agents install`, `./formchem agents sync` | agent configs and skills |
| `./formchem cli list`, `describe`, `run`, `batch` | the window's command catalogue from a terminal; `run` needs the window open |
| `./formchem claude` | Claude Code in this terminal with FormChem's MCP tools attached |

Each command has a `formchem.bat` twin on Windows.

## Ports and folders

The engine listens on 127.0.0.1:8220 (`FORMCHEM_PORT`), the Vite app on localhost:5220. The desktop shell starts the engine on a free port and prefers 8221. The data folder is `~/formchem` (`FORMCHEM_DATA_DIR`); it holds `settings.json`, `library.json` (Home's lists), `commands-catalogue.json` and, while the engine runs, `engine.json`.
