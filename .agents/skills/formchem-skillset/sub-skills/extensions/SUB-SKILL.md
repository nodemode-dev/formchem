---
name: extensions
description: "FormChem as a host of the Form Extension Contract, API 1: the vendored host bridge and engine host module, the FormChem extensions pane and menu, the engine's extensions router (file server, listing, net fetch, file save, agent endpoints), FormPortal's enabled.json and form.ext's dev.json, permissions, and docs/EXTENSIONS.md. Use when an extension does not appear, a permission or API call fails, a new host API surface is added, or the agent tools extensions_list and extension_command change."
---

# Extensions

## Purpose

Let Form extensions installed by FormPortal, or run from a folder by form.ext, add commands and panels to FormChem through the family contract, with the person's consent and without FormChem-specific forks of the kit.

## File map

| Path | Role |
| --- | --- |
| `frontend/src/extensions/host-bridge.ts` | Vendored family postMessage host bridge. Never edited here |
| `frontend/src/extensions/host.ts` | FormChem's host: product `formchem`, the Extensions pane, rows by source (Catalogue, File, Development), permission chips, the `formai://extensions?product=formchem` manage link, contributed commands `ext:<id>:<command>` |
| `frontend/src/styles/extensions.css` | Pane styles from tokens |
| `backend/app/services/formext_host.py` | Vendored engine host: `API = "1"`, id and version rules, MIME table, `PERMISSIONS`, `portal_root()`, reads `enabled.json` and `dev.json` |
| `backend/app/routers/extensions.py` | `/api/extensions`: listing, the file server (exempt from the window key for iframe loads), `fetch` (https only, global addresses), `save`, `manage`, and the agent endpoints `agent_list()` and `agent_command()` |
| `docs/EXTENSIONS.md` | Product id, API, `minimum_app`, the FormChem-specific API surface, where extensions appear |

## Rules

- The product id is `formchem`; a manifest names `"product": "formchem"` and `"api": "1"`.
- FormPortal's root is `FORMPORTAL_ROOT`, else the platform folder; under it `extensions/formchem/enabled.json` and `dev.json`.
- Permissions are the contract's set (document, files-read, files-write, network, models, native-code). In 0.2.0 there is no drawing model: `document.read` answers an empty, read-only document, `document.apply` is refused with -32004, and no document events fire (`docs/EXTENSIONS.md`, "The document today"). The formats are fixed in 0.3.0 with the document format; never fake a document before then.
- Agents reach extensions only through `mcp.py` `extensions_list` (read-only) and `extension_command` (approval-gated), which call `agent_list()` and `agent_command()`; the window asks the person to allow an extension the first time.
- The Extensions menu is a top-level menu between Window and Help: one item per contributed command, then Extensions Panel, Reload Extensions and Manage in FormPortal (shared command ids `ext-panel`, `ext-reload`, `ext-manage`).

## Gate

- [ ] A dev extension listed in `dev.json` appears in the pane and in `extensions_list`.
- [ ] Its command runs from the menu and through `extension_command`, with the consent prompt the first time.
- [ ] `host-bridge.ts` and `formext_host.py` are byte for byte the family's copies.
