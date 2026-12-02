# Architecture

```
frontend/  vanilla TypeScript and Vite: app/ (menus, shell commands, window tools), ui/ (shell, menus, Home, Preferences), dock/, extensions/, styles/
backend/   FastAPI engine: core/ (config, guard, window key, seal), routers/ (system, live, library, commands, terminal, chat, extensions, mcp), services/
src-tauri/ the desktop shell; the engine runs as a frozen sidecar
```

## The engine owns the document

The engine holds every open document. Every change will be a JSON op with an inverse, applied by the engine and broadcast to every window and agent; undo applies the inverse. The window renders engine state and dispatches commands, and never owns chemistry logic. The document model follows `docs/FORMAT.md`, written before the model from 0.3.0.

## The live channel

Windows and agents talk to the engine over a WebSocket hub. In 0.2.0 it carries the connection and the engine's state, the window's command catalogue, the tool calls an agent makes through the engine (`run_command`, the extension tools), consent questions and answers, and handoff notes. Documents and ops join it with the format.

## Guarding the engine

The engine binds to 127.0.0.1. A local guard refuses requests whose Host or Origin is not local, and a window key made at each start lets only the FormChem window change settings, use the terminal dock or answer an agent's question. Saved agent choices are sealed with a key in the system keychain.

## The window

Vanilla TypeScript, no UI framework. Every colour, space and z-index comes from `frontend/src/styles/tokens.css`; icons are inline `currentColor` SVG in `frontend/src/ui/icons.ts`. The theme is set before first paint, panels are built once and patched, and anything floating renders into `#overlay-root`.

## Chemistry core

RDKit (structure model, canonical SMILES, InChI, stereo, coordinates) and Indigo (chemical drawing formats) are pinned in `backend/requirements.txt` and installed with the engine from 0.1.0. The chemistry built on them starts in 0.3.0.
