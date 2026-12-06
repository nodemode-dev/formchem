# FormChem dependency graph

Which module may import which. Read it before adding an import across folders; an arrow that is not here is a new dependency and needs a reason in the HASHOUT log.

```text
frontend commands/registry.ts -> nothing (DOM free; the cli and workers may import it)
engine/model.ts, engine/ops.ts -> nothing (pure, DOM free; the contract)
chem/                         -> engine/model.ts only (pure, no t(), no DOM)
engine/client.ts, session.ts  -> model, ops, client-api, io/api, io/live
canvas/render                 -> canvas/types.ts, engine/model, engine/ops (own geom, valence, rings); table.ts
                                 also chem/stoich.ts; marks-layer.ts also canvas/marks-options.ts
engine/analysis-api.ts        -> io/api, model, ops; the only caller of /api/analysis
canvas/tools                  -> canvas/types.ts, engine/model, engine/ops, canvas/geom.ts
canvas/view.ts, ui/tool-rail  -> canvas/types.ts, hit.ts, selection.ts, ui/dom, ui/icons, i18n
io/                           -> registry only for the catalogue mirror
ui/, dock-adapter, extensions -> io, ui/dom, ui/icons, i18n
app.ts                        -> everything; the composition root (wiring only)
backend services/model.py, ops.py -> nothing (pure; the contract)
services/store.py             -> model, ops, package, history, importers, hub; chem.derive imported lazily
services/chem/                -> rdkit, indigo, model (never the store or routers)
backend routers               -> core, services (hub, bridge, library, store, chem, terminal, formext_host)
mcp.py                        -> commands, extensions, consent, claude_code, bridge, hub, agent_token; agent_* lazily
services/agent_*.py           -> store, bridge, chem (agent_edits pure); agent_log hooks AFTER_CHANGE
app/picture.ts                -> canvas/render (a fresh renderer off screen), never the live canvas view
app/clip-*.ts, import-files   -> engine/model, ops, the export and parse routes; one paste plan (clip-data.ts)
services/chem/writers, stream -> formats, report, io, rdkit, indigo (never the store)
services/batch.py, app/cli.py -> chem/stream, records, standardise, depict, props (never routers or the store)
services/pictures/            -> fontTools and the bundled fonts only
services/names, nmr, spectra -> rdkit, numpy, chem (never routers); nmr registers its hook in spectra.source.PREDICTORS
services/three_d             -> rdkit, numpy, chem (never routers); store.apply_now runs three_d.stale
services/database, notebook  -> sqlite3, rdkit, numpy, chem (never routers or the document store)
services/helm, xtb, describe -> rdkit, chem (xtb also three_d); xtb starts programs only as separate processes
services/demos.py            -> model; store and hub lazily (never routers); its data only from data/demos relative to services
canvas/a11y                  -> canvas view and render, ui/a11y-announcer; installed before mountCanvas
ui/view3d-lib.ts              -> 3dmol by dynamic import only (nothing 3D at startup)
app/system-open.ts           -> ui/dom only; app.ts passes it the open function
demos/                       -> frontend/src as is, through Vite shims (io/api.ts becomes an offline stand-in)
window-only abilities         -> reach the engine as window tools over /api/live (bridge.window_call)
desktop shell                 -> frozen engine (formchem_engine.py) -> serves frontend/dist
```

The window reaches the engine only through `frontend/src/io/api.ts` (REST with the window key) and `io/live.ts` (`/api/live`). The engine never imports frontend code. A document change travels one way: a tool or command commits a transaction through the document client, the engine validates and applies it, then broadcasts `tx` and later `derived` to every window, which patches its mirror and its SVG.
