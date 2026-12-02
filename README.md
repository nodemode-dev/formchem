<p align="center"><img src="assets/app-icon/formchem-256.png" width="128" height="128" alt="FormChem icon: a white hexagon with a ring inside it on an orange to violet rounded square"></p>

<h1 align="center">FormChem</h1>

<p align="center">
  <b>Chemistry; the structure drawing suite of the FormAI family.</b><br>
  The family shell on a local engine, growing release by release into a drawing suite for molecules and reactions,<br>
  with an MCP server so an agent works in the same window you see. Local-first, no account.</p>

<p align="center">
  <img alt="version 0.3.0" src="https://img.shields.io/badge/version-0.3.0-eef0f4?style=flat-square">
  <img alt="TypeScript and Vite" src="https://img.shields.io/badge/TypeScript-Vite-3178c6?style=flat-square&logo=typescript&logoColor=white">
  <img alt="Python and FastAPI" src="https://img.shields.io/badge/Python-FastAPI-009688?style=flat-square">
  <img alt="macOS, Windows, Linux" src="https://img.shields.io/badge/macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-native-2f7bf5?style=flat-square">
  <img alt="License: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-3a3a3a?style=flat-square">
  <img alt="Status: in development" src="https://img.shields.io/badge/status-in%20development-d69e2e?style=flat-square">
</p>

<p align="center">
  <a href="https://formai.tools/download/?utm_source=github"><b>Download FormChem on formai.tools</b></a> · <a href="#run-it-from-source">Run it from source</a>
</p>

<p align="center">
  <a href="#features">Features</a> · <a href="#built-for-agents">Agents</a> · <a href="#extensions">Extensions</a> · <a href="#under-the-hood">Under the hood</a> · <a href="#run-it-from-source">Run from source</a>
</p>

<br>

## Features

FormChem 0.2.0 is the FormAI family shell on a local engine: it looks and behaves like the other apps before the first bond is drawn.

<table>
  <tr>
    <td width="33%" valign="top"><h3>Home</h3>Start, Recent, Templates, Databases and Trash in one overlay, opened from the brand in the title bar, with a hero you can drop a structure file on.</td>
    <td width="33%" valign="top"><h3>Preferences</h3>One dialog with a section rail for General, Interface, Drawing, Chemistry, 3D, Files, Network and Plugins, kept by the engine between launches.</td>
    <td width="33%" valign="top"><h3>Menus</h3>Twelve menus in the window with full keyboard use and right-click menus, or on macOS the native menu bar with a Menus in Window switch.</td>
  </tr>
  <tr>
    <td width="33%" valign="top"><h3>Find a Command</h3>One palette over the single command catalogue that also feeds the menus, the keyboard map and the agents. Commands for later versions show as off.</td>
    <td width="33%" valign="top"><h3>Terminal and agent dock</h3>Shell, Claude Code, Codex, Cursor and Antigravity tabs and a Chat pane, with a question before an outside agent changes anything.</td>
    <td width="33%" valign="top"><h3>Form extensions</h3>Extensions installed by FormPortal run in a sandboxed frame from the Extensions menu and panel, and ask before they read a document.</td>
  </tr>
  <tr>
    <td width="33%" valign="top"><h3>MCP server</h3>Six tools over HTTP and stdio let Claude Code, Codex, Cursor and Antigravity read the window's commands and run them as you would.</td>
    <td width="33%" valign="top"><h3>26 interface languages</h3>The window follows your language across English and 25 others; a string not yet translated shows in English.</td>
    <td width="33%" valign="top"><h3>Help and updates</h3>About, Keyboard Shortcuts, System Info, Report an Issue and Check for Updates, with the choice to skip a version.</td>
  </tr>
</table>

### Coming next

- The `.fchem` document format and the chemistry engine
- A drawing canvas for structures, bonds, rings and labels
- Reactions, arrows and annotations
- Stereochemistry, query structures and analysis
- Reading and writing the common chemical file formats
- Names, predicted spectra and spectrum viewing
- 3D models of molecules
- A local structure database with search

## Built for agents

The engine's MCP server drives the same command catalogue as the window through six tools: `get_context`, `list_commands`, `run_command`, `extensions_list`, `extension_command` and `handoff`. Reading is always open; the window asks before an outside agent changes anything. The chemistry tools arrive with the chemistry.

```sh
./formchem agents install    # writes .mcp.json, .codex/config.toml, .cursor/mcp.json and Antigravity's ~/.gemini/config/mcp_config.json, installs the skills
./formchem cli list          # the window's command catalogue; run needs the window open and counts as an outside agent (it asks there)
./formchem mcp               # MCP server on stdio for Claude Code, Codex, Cursor and Antigravity
```

See [`AGENTS.md`](AGENTS.md).

## Extensions

FormChem hosts Form extensions (Form Extension Contract, API 1): FormPortal installs them, form.ext runs them from a folder while you make them. They appear in the Extensions menu, the Extensions panel and the command palette, run in a sandboxed frame, and ask before they read or change a document. Agents reach them with the MCP tools `extensions_list` and `extension_command` or `./formchem cli extensions`.

## Under the hood

- **Engine:** a FastAPI service holds every document; each change is a JSON op with an inverse, broadcast to every window and agent. RDKit and Indigo are the chemistry core.
- **Window:** vanilla TypeScript and Vite, with an inline-SVG icon set and no UI framework.
- **Desktop:** a Tauri 2 shell around the same window, with the engine frozen as a sidecar.
- **Format:** `.fchem` is a zip package around `document.json`, to be specified in `docs/FORMAT.md` before the engine model is written.

## Run it from source

Prefer it in your browser, or want to contribute? Run the web UI straight from this repo.

**Requires:** Python 3.12+ and Node 20.19+.

```sh
git clone git@github.com:nodemode-dev/formchem.git
cd formchem
./formchem install   # backend venv and frontend packages
./formchem           # web UI at http://localhost:5220
```

`./formchem desktop dev` opens the desktop window instead. On Windows use `formchem.bat install` and `formchem.bat`. The engine listens on `127.0.0.1:8220` (MCP at `/mcp`); `FORMCHEM_DATA_DIR` moves the data folder from `~/formchem`.

> [!IMPORTANT]
> **Status:** in development, and the repository is private until the first release. This version is the family skeleton and shell: Home, Preferences, menus, the dock and extensions work, and there is no chemistry drawing yet. Nothing is built or released for download yet.

**Contributing:** branch from `main`, keep changes to source here, and leave packaging and releases to FormCompiler. See [`CONTRIBUTING.md`](CONTRIBUTING.md), [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md), [`.docs/BRANCHING.md`](.docs/BRANCHING.md) and [`AGENTS.md`](AGENTS.md). Report security issues privately as [`SECURITY.md`](SECURITY.md) describes.

## Repository

| Path | What it is |
|---|---|
| `backend/` | FastAPI engine: documents, live channel, terminal dock, extensions, MCP |
| `frontend/` | Vanilla TypeScript and Vite window: shell, menus, Home, Preferences, dock |
| `setup/` | Install, boot, build, freeze and agent setup scripts |
| `src-tauri/` | Desktop shell and the engine sidecar |

Docs: [`.docs/wiki`](.docs/wiki) · Agents: [`CLAUDE.md`](CLAUDE.md), [`AGENTS.md`](AGENTS.md) · Contributing: [`.docs/BRANCHING.md`](.docs/BRANCHING.md)

<br>

---

## Maintainers

| Maintainer | Role |
|---|---|
| [@nodemode-ai](https://github.com/nodemode-ai) | Owner |
| [@gbarnai](https://github.com/gbarnai) | Co-owner |

Code owners are set in [`.github/CODEOWNERS`](.github/CODEOWNERS).

## License

FormChem is licensed under the Apache License 2.0 ([`LICENSE`](LICENSE), SPDX `Apache-2.0`). Copyright 2026 NodeAgentc, Inc. Third-party notices: [`NOTICE.md`](NOTICE.md).

<sub>Other vendors' product names appear only to name file formats. FormChem is an independent project and is not affiliated with or endorsed by them.</sub>
