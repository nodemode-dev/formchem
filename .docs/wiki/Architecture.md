# Architecture

```
frontend/  vanilla TypeScript and Vite: engine/ (model, ops, document client, session, reactions-api), chem/ (valence, rings, formula, stoich),
           canvas/ (view, hit testing, tools, render/ with one module per object kind), app/ (menus, shell, canvas, object and reaction commands,
           documents, window tools), ui/ (shell, menus, Home, Preferences, tool rail, Analysis and Stoichiometry panels, template library), dock/, extensions/, styles/
backend/   FastAPI engine: core/ (config, guard, window key, seal), routers/ (system, live, library, commands, documents, chem, reactions, templates,
           terminal, chat, extensions, mcp), services/ (model, ops, store, history, package, importers, templates, chem/ on RDKit and Indigo), data/templates/
src-tauri/ the desktop shell; the frozen engine runs from a folder inside the app on macOS and as a sidecar elsewhere
```

## The engine owns the document

The engine holds every open document in its store (`backend/app/services/store.py`): the document itself, its revision, its file path, whether it has unsaved changes, and its undo and redo stacks. The document model follows `docs/FORMAT.md`, implemented twice and kept in step: `frontend/src/engine/model.ts` and `backend/app/services/model.py`. The window keeps a mirror of each open document and never owns the chemistry.

## The document flow

1. **A gesture becomes a transaction.** While the person drags, the tool shows a local preview: ops applied to the window's mirror only, drawn by the renderer, never sent. When the gesture ends (or a command or hover key runs), the window commits one transaction `{id, label, origin, ops, inverse}` of `set`, `ins`, `del` and `move` ops on JSON paths. One gesture, one command or one agent call is one transaction and one undo step.
2. **The window applies it at once.** `EngineDocumentClient.commit` validates and applies the ops to the mirror, marks the transaction pending and sends it on the live socket (or over HTTP when the socket is down). The person sees the change in the same frame.
3. **The engine applies it for good.** The store normalises the ops, applies them, validates the result (rolling the whole transaction back on any failure), raises the revision, records the inverse for undo, merges a stream of small edits that share a coalescing key, and schedules autosave and version snapshots (`history.py`).
4. **Everyone hears about it.** The engine broadcasts the transaction with the new revision to every window and agent. The sending window drops it from its pending list; other windows apply it to their mirror. After a dropped connection a window resyncs from a snapshot and resends what was still pending.
5. **The derived cache follows.** After each transaction the engine derives the chemistry of the changed fragments in a worker thread with RDKit (`services/chem/derive.py`, cached per fragment): canonical SMILES and CXSMILES, InChI and InChIKey, formula, masses, elemental analysis, implicit hydrogens, valence errors and warnings, plus the balance check of every reaction step. It broadcasts the result keyed by fragment id and revision. It is never saved: it is rebuilt whenever a drawing opens.
6. **The renderer patches.** The canvas (`canvas/render/`) draws in SVG keyed by object, atom and bond id; every object kind (arrows, symbols, brackets, shapes, lines, tables, TLC plates, orbitals, images, captions, groups) goes through one registry, and a change of stacking order moves only the nodes out of place. Ops share structure, so the renderer compares records by reference, re-lays out only the changed atoms and their neighbours, and patches the attributes of the nodes whose drawing changed; it never rebuilds the canvas. Until the derived cache for the current revision arrives, it draws implicit hydrogens and double-bond sides from the window's own tables (`frontend/src/chem/`); then it adopts the engine's values. Hit testing works on the model geometry, not on DOM nodes.

Undo and redo are engine operations: the engine applies the recorded inverse as a new transaction with origin `history` and broadcasts it like any other.

## The live channel

Windows and agents talk to the engine over a WebSocket hub. It carries the connection and the engine's state, document transactions and derived caches, the window's command catalogue, the tool calls an agent makes through the engine (`run_command`, the extension tools), consent questions and answers, and handoff notes. Agents reach drawings through the MCP server: `get_context` reads the store's open documents, and `run_command` runs the window's commands, whose changes travel the same flow as the person's.

## Guarding the engine

The engine binds to 127.0.0.1. A local guard refuses requests whose Host or Origin is not local, and a window key made at each start lets only the FormChem window change settings, use the terminal dock or answer an agent's question. Saved agent choices are sealed with a key in the system keychain.

## The window

Vanilla TypeScript, no UI framework. Every colour, space and z-index comes from `frontend/src/styles/tokens.css`; icons are inline `currentColor` SVG in `frontend/src/ui/icons.ts`. The theme is set before first paint, panels are built once and patched, and anything floating renders into `#overlay-root`.

## Chemistry core

RDKit (structure model, canonical SMILES, InChI, stereo, coordinates) and Indigo (chemical drawing formats) are pinned in `backend/requirements.txt`. The engine's chemistry service (`backend/app/services/chem/`, routes under `/api/chem`) is the authority for sanitising, valence, aromaticity, identifiers, formula and masses, 2D clean-up and layout, and reading SMILES, molfile, SDF, RXN, CML and CDXML. The window only computes what it must draw at once without the engine.

From 0.5.0 the same service reads reactions: perception of roles around the arrows, atom mapping with Indigo, balance, stoichiometry, and reaction SMILES and RXN exchange, under `/api/documents/{id}/reactions` ([`docs/REACTIONS.md`](https://github.com/nodemode-dev/formchem/blob/main/docs/REACTIONS.md)). Each changing reaction route applies one transaction through the store and broadcasts it like any other. The window computes stoichiometry itself for the panel and the drawn grid with the same rules (`frontend/src/chem/stoich.ts`). The template library (`/api/templates`) is data in `backend/app/data/templates` built once and cached, and pictures enter a drawing through `/api/documents/{id}/media`.
