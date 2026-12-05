# FormChem extensions

FormChem is a host for the Form Extension Contract, API 1 (the `formai-package` extensions FormPortal installs and form.ext makes). This page is the FormChem part of that contract as of FormChem 0.12.0: what `document.read` returns, what `document.apply` and `app.run` accept, which events FormChem sends, and where extensions show up. The protocol itself (messages, permissions, consent, errors) is the contract's and is not repeated here.

| Part | Where |
| --- | --- |
| Resolver, manifest checks and safe file serving (kit, vendored unchanged) | `backend/app/services/formext_host.py` |
| Routes under `/api/extensions` | `backend/app/routers/extensions.py` |
| Host bridge (kit, vendored unchanged): sandboxed frames, JSON-RPC, permissions, consent, timeouts | `frontend/src/extensions/host-bridge.ts` |
| FormChem's side: the handlers below, the Extensions menu, panel and commands | `frontend/src/extensions/host.ts` (`mountExtensions`) |

- Product id: `formchem`
- API: `"1"` (`host.hello` answers `{ product: "formchem", app: "formchem", appVersion, api: "1", ... }`)
- `minimum_app`: the first FormChem with the host is 0.2.0

A manifest for FormChem says `"product": "formchem"` and `"api": "1"`, and should say `"minimum_app": "0.2.0"` or newer: `"0.3.0"` for one that reads or changes drawings, and the release that brought a command it runs through `app.run` (for example `"0.9.0"` for `insert-name`, `"0.11.0"` for `db-search`, `"0.12.0"` for `insert-helm`).

## The document

The document an extension reads and changes is the drawing that is active in the window (databases and notebook entries are not reachable through `document.read`; agents reach them through the MCP database tools), in the shape [FORMAT.md](FORMAT.md) defines for `document.json`: pages, the `objects` map (fragments with their `atoms` and `bonds` maps, text, arrows and the other kinds), styles and metadata, all addressed by id. What the engine computes (SMILES, InChI, formula, masses, implicit hydrogens, valence errors) is the derived cache FORMAT.md describes, never part of the document.

## document.read

`document.read { what? }` needs the `document` permission. Every answer starts with the same fields:

```json
{ "product": "formchem", "id": "d4k2m9x0a", "title": "Aspirin", "rev": 12, "dirty": true, "path": "/Users/me/formchem/Drawings/Aspirin.fchem",
  "page": "p8f3k2m1q", "writable": true, "mode": "edit", "what": "all", "format": "formchem", "format_version": 1 }
```

- `id`, `title`, `rev` (the engine revision the window has reached), `dirty` and `path` (null until saved) describe the drawing.
- `page` is the id of the page extensions work on: always the drawing's first page.
- `writable` is `true` and `mode` is `edit` while a drawing is open.

`what` (default `"all"`) chooses the rest:

| `what` | Adds |
| --- | --- |
| `all` | `document`: the whole document.json, and `derived` when the engine's derived cache matches `rev` |
| `page` | `pages` (the one page), `objects` (the objects on it, group children included) and `derived` for its fragments |
| `selection` | `selection: { objects: [], atoms: [], bonds: [] }`, which in 0.12.0 is still always empty: the canvas selection is not handed to extensions yet |
| `json` | `json`: document.json as text |

Any other `what` answers -32602. With no drawing open the answer is `{ "product": "formchem", "page": null, "writable": false, "mode": "view", "what": ... }`, so check `writable` and `page` before offering to change anything.

## document.apply and app.run

`document.apply { label, ops: [{ command, args }] }` commits every op, in order, as one transaction: one undo step labelled `label`. Each `{ command, args }` is one FORMAT.md op: `command` is `set`, `ins`, `del` or `move` and `args` holds the op's other fields, or `command` is `op` and `args` is the whole op:

```json
{ "label": "Add a methyl", "ops": [
  { "command": "set", "args": { "path": ["objects", "f1", "atoms", "a9"], "value": { "id": "a9", "element": "C", "x": 140.4, "y": 96 } } },
  { "command": "set", "args": { "path": ["objects", "f1", "bonds", "b9"], "value": { "id": "b9", "a": "a1", "b": "a9", "order": 1 } } }
] }
```

The answer is `{ applied, results: [{ tx, ops }] }` with the transaction id. Paths may name list items by `{ "id": ... }` and may leave out what the engine fills in for undo (`old`, `index`, `from`). A list that is not of this shape answers -32602; a change the drawing refuses (the FORMAT.md validation rules: a bond to a missing atom, a reused id, a protected root key) answers -32004 with the first reason, and nothing changes. With no drawing open the call answers -32004 ("the document is not writable").

`app.run { command, args }` runs one command of the window's command registry and answers with its result (the command's own sentence, or `"done"`). A command that changes the drawing makes the same undo step it makes from the menu, so Edit > Undo takes it back at once. (The host can label that step with the extension's name through the `step` wiring of `mountExtensions`; 0.12.0's window does not pass it, so the step keeps the command's own label.)

`app.commands {}` lists everything `app.run` accepts: `[{ id, title, group, mutates, description?, args? }]`, where `args` is the command's parameters in JSON Schema style (`type`, `required`, `enum`, `min`, `max`, `description`). It is FormChem's own command catalogue, the same one the command palette, `./formchem cli list` and the MCP tool `list_commands` show.

A command acts on the window exactly as the person's click would. FormChem refuses (-32004) a command it does not have, one that is not available right now (disabled, for example a structure command with nothing selected), one marked risky (it cannot be undone; none is in 0.12.0), and the extension commands themselves (`ext:<id>:<command>`, `ext-panel`, `ext-reload`, `ext-manage`). Arguments that do not match the command's parameters answer -32602: an unknown name, a missing required value, the wrong type, a value outside `enum`, `min` or `max`.

In 0.12.0 the catalogue holds 312 commands, 106 of which change the drawing. Most commands run without arguments, as the menu item does (a command that needs a value then opens its dialog); `grid-type`, `grid-spacing`, `set-stereo-group` and `open-live-structure` require theirs. These take arguments:

| Command | Args | What it does |
| --- | --- | --- |
| `insert-smiles` | `smiles` | adds the structure to the middle of the view |
| `insert-name` | `name` | adds the structure a name reads to (FormChem's own offline reader) |
| `insert-helm` | `helm` | adds a peptide or nucleic acid from HELM |
| `insert-template` | `id` | adds a template from the library of 206 |
| `import` | `path` | adds a chemistry file's contents to the open drawing |
| `open-recent` | `path` | opens a drawing |
| `show-grid`, `snap-to-grid`, `dark-page` | `on` | shows, hides or toggles (without `on`) |
| `grid-type` | `type`, `scope` | `lines`, `dots`, `crosses`, `isometric`, `isometric-dots`, `hex` or `hex-dots`, for the drawing or (`scope` `default`) for new drawings |
| `grid-spacing` | `value`, `unit`, `scope` | a number in `pt`, `mm`, `cm` or `in`, or `"bond"` for the bond length |
| `grid-settings` | `type`, `spacing`, `unit`, `major`, `strength`, `scope` | any of these at once |
| `scale-selection` | `percent`, `bond_length`, `labels` | makes the selection larger or smaller on the sheet |
| `standardise` | `steps` | the Standardise steps, as `./formchem convert --steps` lists them |
| `set-reaction-roles` | `role`, `objects` | sets the role (`reactant`, `product`, `agent`, `condition` or `none`) of the objects, by default the selection |
| `set-stereo-group`, `set-query-bond` | `kind`, `n`; `query` | enhanced stereo groups and query bonds on the selection |
| `copy-name` | `kind` | copies the name of the selected structure |
| `predict-nmr-1h`, `predict-nmr-13c` | `object`, `frequency` | places a predicted spectrum beside the structure |
| `open-spectrum` | `path` | opens a JCAMP-DX file as a spectrum object |
| `edit-spectrum`, `nmr-refresh` | `object` | opens the Spectrum editor; refreshes a predicted spectrum |
| `pick-peaks`, `integrate` | `object`, `from`, `to`, and `threshold`, `replace` or `value` | peak picking and integrals on a spectrum |
| `link-peak-to-atoms`, `unlink` | `object`, `peak`, `fragment`, `atoms` | links between peaks and atoms |
| `spectrum-y-mode` | `object`, `mode` | transmittance or absorbance |
| `export-spectrum` | `object`, `format`, `original`, `path` | writes a spectrum file |
| `conformers` | `n`, `window`, `method` | a conformer search on the selected structure |
| `measure-3d` | `atoms` | a distance, angle or dihedral in the 3D View |
| `extract-ligand` | `ligand` | turns a ligand of a protein into a structure |
| `export-3d-file`, `export-3d-png` | `format`, `all`; `transparent` | 3D exports |
| `xtb-optimise` | `method`, `single_point`, `charge`, `uhf`, `solvent`, `level`, `limit` | xtb, when it is installed |
| `crest-conformers` | `method`, `charge`, `uhf`, `solvent`, `ewin`, `keep`, `limit` | CREST, when it is installed |
| `structure-library` | `tab` | opens the Structure Library on a tab |
| `library-save-template` | `name` | saves the selection as a template in the library |
| `open-live-structure` | `id`, `from` | opens a live structure for editing |
| `db-search` | `text` | searches the open database |
| `db-import` | `path` | imports records into the open database |
| `nb-export-entry` | `format` | exports the open notebook entry |

`app.commands` gives the exact list and parameters for the running version.

## Events

FormChem sends `ext.event` to every open extension frame (panels and running headless commands):

| `name` | `data` | When |
| --- | --- | --- |
| `document.changed` | `{ id, title, rev, dirty }` | the active drawing changed (a person, an agent, undo or redo), at most every 120 ms |
| `document.opened` | `{ id, title, rev, dirty }` | a drawing became the active one in the window |

`document.changed` names the revision only; call `document.read` for the drawing itself. The contract's `selection.changed` (the selected atoms, bonds and objects, at most every 120 ms) is in the host's list of events but 0.12.0's window never sends it, so an extension that follows the selection has to poll `document.read`.

`ext.theme` follows the appearance (theme, accent, light or dark, and other Form apps when they share the theme): `mode` is `dark` or `light`, and `tokens` holds:

| Token | From FormChem's |
| --- | --- |
| `--bg` | `--bg-primary` |
| `--panel` | `--bg-node` |
| `--field` | `--bg-tertiary` |
| `--text` | `--text-primary` |
| `--muted` | `--text-secondary` |
| `--accent` | `--accent-color` |
| `--border` | `--border-color` |
| `--radius` | `--radius` |

## Files and network

| Method | In FormChem |
| --- | --- |
| `files.open` | yes: the file picker; `accept` filters it; at most 200 MB together |
| `files.save` | yes: the save dialog in the desktop app, the browser's save picker otherwise; a browser without a save picker asks you to confirm the name in a FormChem dialog and saves into your downloads folder |
| `net.fetch` | yes: through FormChem's engine, `https://` addresses on the internet only (no addresses on this computer or the local network), up to 50 MB, 30 s, no redirects |

`storage.get` and `storage.set` keep up to 256 KB per extension in the window's storage.

## Where extensions appear

- **Extensions menu** (top level, between Window and Help): one item per contributed command as `Name: Title`, then Extensions Panel, Reload Extensions and Manage in FormPortal.
- **Extensions panel**: the panel on the right of the window, beside the Analysis panel. One row per extension with its name, version, source (Catalogue, File, Development), permission chips and state (Ready, Needs Permission, Refused with the reason), Open buttons for its panels and, for a development extension, its folder. Reload Extensions and Manage in FormPortal sit at the bottom.
- **Contributed panels**: a `dock` panel opens as a tab in the Extensions panel, beside the Extensions tab, titled with the extension's name and the panel title; a `dialog` panel opens as a FormChem dialog.
- **Command palette** (Find a Command, Shift+Mod+P) lists every contributed command, as do `./formchem cli list` and the MCP tool `list_commands`, with ids `ext:<id>:<command>`.
- **Agents**: the MCP tools `extensions_list` and `extension_command { id, command, args }`, and the CLI `./formchem cli extensions` and `./formchem cli extension <id> <command> [key=value ...]`. Consent is asked in the window, as for a click. Without a window, `extensions_list` answers from the engine's own reading of the two files (`live: false`), and `extension_command` says that a window must be open, because extensions run only in the window.
- **Preferences > Plugins**: Manage Extensions opens FormPortal, as Extensions > Manage in FormPortal does.

Before an extension may read or change anything, FormChem asks once in a dialog that lists its permissions. The answer is kept per extension id, version and permission set, so a new version that asks for more is asked again.

## Running an extension

FormChem reads FormPortal's root and, under it, `extensions/formchem/enabled.json` (written by FormPortal) and `extensions/formchem/dev.json` (written by form.ext). The root is `FORMPORTAL_ROOT` when it is set, else:

| OS | FormPortal root |
| --- | --- |
| macOS | `~/Library/Application Support/studio.formai.portal` (or the older `dev.formai.portal` when only that one exists) |
| Windows | `%LOCALAPPDATA%\FormPortal` |
| Linux | `$XDG_DATA_HOME/formportal`, or `~/.local/share/formportal` |

FormChem checks both files every 2 s while the window has focus, and on Reload Extensions, and changes only the rows that changed.

**From a folder (development).** form.ext's Run in App writes `dev.json`. By hand:

```json
{
  "format": "formext-dev-extensions",
  "format_version": 1,
  "product": "formchem",
  "extensions": [{ "id": "my-extension", "path": "/absolute/path/to/my-extension", "added": "2026-12-02T10:00:00Z" }]
}
```

The folder holds `manifest.json` with `"format": "formai-package"`, `"format_version": 1`, `"product": "formchem"` and `"api": "1"`. Edit the files and choose Extensions > Reload Extensions (or reopen the panel) to load them again.

**From FormPortal.** FormPortal installs a `.formpkg`, unpacks it and lists it in `enabled.json`; FormChem picks it up within 2 s. Extensions > Manage in FormPortal opens `formai://extensions?product=formchem`.

The files are served from `GET /api/extensions/files/{id}/{version}/{path}` on FormChem's own address, with the contract's headers (CSP, `nosniff`, `no-store`, CORS). `GET /api/extensions` lists what FormChem found, and `GET /api/extensions/stamp` answers the two files' times so the window reads the list again only when one changed.

## Why an extension is refused

The Extensions panel shows a refused extension with its reason (`check` in `formext_host.py`). FormChem refuses one whose:

- `manifest.json` is missing, is not valid JSON, or is not `"format": "formai-package"` with `"format_version": 1`
- `id` differs from the id FormPortal or `dev.json` gave it, or `product` is not `formchem`
- `version` differs from FormPortal's (a development extension takes the manifest's) or is not `x.y.z`
- `api` is not `"1"`, or that declares `native` (native extensions are not supported)
- `permissions` name one outside `document`, `files-read`, `files-write`, `network`, `models` and `native-code`
- `minimum_app` is newer than the running FormChem
- `entry.ui` is missing while it contributes panels or commands, or points outside the package

Panels and commands with an id that is not lower-case letters, digits and hyphens (up to 32), or with no title, are left out without refusing the extension. A panel's `location` is `dock` (a tab in the Extensions panel) unless it says `dialog`.
