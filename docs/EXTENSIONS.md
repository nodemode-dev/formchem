# FormChem extensions

FormChem is a host for the Form Extension Contract, API 1 (the `formai-package` extensions FormPortal installs and form.ext makes). This page is the FormChem part of that contract: what `document.read` returns, what `document.apply` and `app.run` accept, which events FormChem sends, and where extensions show up. The protocol itself (messages, permissions, consent, errors) is the contract's and is not repeated here.

- Product id: `formchem`
- API: `"1"` (`host.hello` answers `{ product: "formchem", app: "formchem", appVersion, api: "1", ... }`)
- `minimum_app`: the first FormChem with the host is 0.2.0

A manifest for FormChem says `"product": "formchem"` and `"api": "1"`, and should say `"minimum_app": "0.2.0"` or newer.

## The document today

FormChem 0.2.0 is the family shell: it has no drawing model yet. The drawing model arrives in 0.3.0, and this page will then gain the structure format, the `what` values and the op formats. Until then the document is read-only and empty for extensions.

## document.read

`document.read { what? }` needs the `document` permission. In 0.2.0 every `what` answers the same shape, with `what` echoed back (`"all"` when it is omitted):

```json
{ "product": "formchem", "page": null, "writable": false, "mode": "view", "what": "all" }
```

- `page` is `null`: no drawing is open to extensions.
- `writable` is `false` and `mode` is `view`: changes are refused.

An extension written now should check `writable` and `page` before it offers to change anything, so it keeps working when 0.3.0 fills them in.

## document.apply and app.run

`document.apply { label, ops: [{ command, args }] }` is refused with -32004 ("the document is not writable") in 0.2.0, after the contract's own check that `ops` is a list of `{ command, args }` (-32602 otherwise). From 0.3.0 it runs every op in order as one undo step labelled `label`.

`app.run { command, args }` runs one command of the window's command registry and answers with its result (the command's own sentence, or `"done"`). A command that changes something is one undo step labelled with the extension's name, so Edit > Undo takes it back at once.

`app.commands {}` lists everything `app.run` accepts: `[{ id, title, group, mutates, description?, args? }]`, where `args` is the command's parameters in JSON Schema style (`type`, `required`, `enum`, `min`, `max`, `description`). It is FormChem's own command catalogue, the same one the command palette, `./formchem cli list` and the MCP tool `list_commands` show.

A command acts on the window exactly as the person's click would. FormChem refuses (-32004) a command it does not have, one that is not available right now (disabled, or one of the commands that arrive in a later release), one marked risky (it cannot be undone), and the extension commands themselves (`ext:<id>:<command>`, `ext-panel`, `ext-reload`, `ext-manage`). Arguments that do not match the command's parameters answer -32602.

Commands that work in 0.2.0:

| Command | Args | What it does |
| --- | --- | --- |
| `toggle-analysis` | | shows or hides the Analysis panel |
| `show-grid` | | shows or hides the drawing grid |
| `command-palette` | | opens Find a Command |
| `view-terminal` | | shows or hides the terminal dock |
| `new-terminal` | | opens another terminal tab |
| `agent-chat` | | opens the agent chat |
| `shortcuts` | | shows the keyboard shortcuts |
| `help` | | opens Help |

`app.commands` gives the exact list and parameters for the running version.

## Events

FormChem sends `ext.event` to every open extension frame (panels and running headless commands):

| `name` | `data` | When |
| --- | --- | --- |
| `document.changed` | the drawing and its revision | the open drawing changed, at most every 120 ms |
| `selection.changed` | the selected atoms, bonds and objects | the selection changed, at most every 120 ms |
| `document.opened` | the drawing's id and title | another drawing was opened in the window |

None of them fire in 0.2.0, because there is no drawing yet. Their `data` is fixed in 0.3.0 together with the document format.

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
- **Agents**: the MCP tools `extensions_list` and `extension_command { id, command, args }`, and the CLI `./formchem cli extensions` and `./formchem cli extension <id> <command> [key=value ...]`. Consent is asked in the window, as for a click.

Before an extension may read or change anything, FormChem asks once in a dialog that lists its permissions. The answer is kept per extension id, version and permission set, so a new version that asks for more is asked again.

## Running an extension

FormChem reads FormPortal's root and, under it, `extensions/formchem/enabled.json` (written by FormPortal) and `extensions/formchem/dev.json` (written by form.ext). The root is `FORMPORTAL_ROOT` when it is set, else:

| OS | FormPortal root |
| --- | --- |
| macOS | `~/Library/Application Support/studio.formai.portal` |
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
