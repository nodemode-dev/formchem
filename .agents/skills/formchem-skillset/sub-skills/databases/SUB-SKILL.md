---
name: databases
description: "FormChem's 0.11.0 structure database and lab notebook code: the engine packages services/database (schema, store, chem.register_values, computed, fields, forms, records, attachments, thumbs, jobs, imports, exports, uploads, info, query, search, hitlists, saved, plot, dbcli) and services/notebook (templates, content hash, scheme, products, entries, export), routers databases.py, db_search.py and notebook.py, agent_db.py and agent_notebook.py, and the window's ui/database (workspace, table, gallery, form, dialogs), ui/database-find (search bar, query builder, hit lists, import, export, plot) and ui/notebook, against the contract docs/DATABASE.md. Use when adding a field type, a query term, an import or export format, a notebook template, a database route or MCP tool, fixing a slow or wrong search, an import report, a duplicate rule, a hit list, a table that flashes, or signing and the entry hash."
---

# Databases

## Purpose

Change FormChem's databases and notebook without breaking the contract: one `.fcdb` SQLite file that any SQLite browser reads, every write in one transaction with an audit row, keys and fingerprints from one function, searches that never add hits as a threshold rises, and a 10,000 record table that never rebuilds. Hands back the change, the checks that prove it and HASHOUT entries.

## Preconditions

`clean-room` loaded (the database and notebook sections of the clean-room specifications). `docs/DATABASE.md` read in full: it is the contract, and when code disagrees with it the code is the bug. `database-api.ts`, `workspace-types.ts` and `services/database/schema.py` are contract files too.

## File map

| Path | Holds |
| --- | --- |
| `services/database/schema.py`, `store.py` | tables, `FORMAT_VERSION`, `migrate`; handles, the lock file, `writing`, `reading`, `next_number`, `audit`, `notify`, `close_all` |
| `database/chem.py`, `computed.py` | `register_values` (keys, formula, masses, counts, both fingerprints); descriptor fields over `chem/props.measure` |
| `database/fields.py`, `forms.py`, `records.py`, `attachments.py`, `thumbs.py`, `info.py` | fields and the `records` view; generated forms; add, update, duplicates, paging; files; themed thumbnails; Info, create, open |
| `database/jobs.py`, `imports.py`, `exports.py`, `uploads.py` | worker jobs; preview, mapping, batches of 250, the report, `plain`; SD, SMILES, CSV and one-time downloads; browser uploads and `adopt` |
| `database/query.py`, `search.py`, `hitlists.py`, `saved.py`, `plot.py` | `normalise`, the formula grammar, `name_of`; the screening cache, `_evaluate`, `run`; hit lists with temp tables when read-only; saved queries; plot points |
| `database/dbcli.py`, `app/cli.py` | `./formchem db` |
| `services/notebook/` | `templates`, `content` (the eleven-key hash), `scheme` (molecules, stoichiometry, pictures), `products`, `entries` (`sign`, `after_change`, `listing`), `attachments`, `markup`, `export` |
| `routers/databases.py`, `db_search.py`, `notebook.py`; `core/window_key.py` `require_view` | thin routes, `GUARD` and `VIEW_GUARD` |
| `services/agent_db.py`, `agent_notebook.py`; `routers/mcp.py` `AGENT_MODULES` | the eleven tools, `mutating`, `call` |
| `frontend/src/engine/database-api.ts` | types and one function per route, `DuplicateError` |
| `frontend/src/ui/database/` | `workspace.ts`, `workspace-types.ts`, `record-source.ts` (blocks of 100), `selection.ts`, `columns.ts`, `table.ts`, `gallery.ts`, `form-view.ts`, `thumbs.ts`, the dialogs; `app/database-commands.ts` |
| `frontend/src/ui/database-find/` | `search-bar.ts`, `query-text.ts`, `query-model.ts`, `term-editor.ts`, `query-builder.ts`, `hitlists.ts`, `queries.ts`, `import-dialog.ts`, `export-dialog.ts`, `files.ts`, `plot.ts`, `plot-math.ts` |
| `frontend/src/ui/notebook/` | `notebook.ts`, `entry-list.ts`, `entry-editor.ts`, `scheme-view.ts`, `notebook-api.ts`, `markup.ts`, `commands.ts` |
| `docs/DATABASE.md`, `docs/DATABASES.md` | the contract; the person's guide. HASHOUT backend 223 to 255, frontend 245 to 276 |

## Laws

1. **One transaction per write.** Every write runs inside `store.writing(db)` (BEGIN IMMEDIATE ... COMMIT under `db.lock`) and calls `store.audit` in it; reads use `store.reading`. The search cache trusts the audit head, so a write without an audit row leaves searches stale. Long work commits in batches, each its own transaction, and registers chemistry outside the lock.
2. **Notify after commit.** `store.notify(db, change, uids)` is called once the transaction committed, never inside it, with the `change` names of DATABASE.md; the window refetches only what it names.
3. **The contract wins.** A table, column or JSON shape change edits DATABASE.md, the engine and `database-api.ts` in one change, raises `FORMAT_VERSION` and adds a step to `schema.migrate`; an older file must still open (read-only when newer).
4. **Fingerprints only through `chem.register_values`.** Stored rows and exact queries are keyed by that one function; never compute an InChIKey, parent key or fingerprint elsewhere.
5. **Search stays monotonic and named.** Raising a similarity threshold never adds hits; every structure result names its method and the RDKit version.
6. **The window never rebuilds.** Rows and tiles are pooled and keyed by uid, records arrive in blocks with stale blocks kept on screen, and a live change refetches only its blocks.
7. **Agents never sign.** Signing is the person's statement; `nb_add_entry` writes open entries only.

## Recipes

### A new field type

1. DATABASE.md's field table, `schema.FIELD_TYPES` and `NUMERIC_TYPES` (with a format version step), and `FieldType` in `database-api.ts`.
2. Engine: `fields._check_spec`, `stores_text`, `coerce` (and its import path `text=True`), `detect`, `rebuild_view`; `exports.text_of` and `NON_SCALAR`; the type groups in `query.py`.
3. Window: `columns.ts` (format, parse, `EDITABLE`), the type list in `fields-dialog.ts`, the import dialog's type names, the term editor's field groups in `database-find/shared.ts`.

### A new query term

1. DATABASE.md's term table first.
2. `query.KINDS` and `_term` (defaults and the 422 naming the bad key), `_term_name` for the hit list name.
3. `search.py`: a mask function in `FIELD_TERMS` or a branch in `_evaluate`, with a `_cost` that keeps structure terms last.
4. Window: `TERM` and `toQuery` in `query-model.ts`, the row in `term-editor.ts`, `describeQuery` in `query-text.ts`; the `_QUERY` description in `agent_db.py`.

### A new import or export format

Import: `imports.FORMATS` and `format_of`, items from `chem/records.py` `iter_records` (streaming, a reason per bad record), `IMPORT_EXTENSIONS` in `files.ts`, the `--format` help in `dbcli.py`, the `format` enum of `db_import`, DATABASE.md and `docs/FORMATS.md`. Export: `exports.FORMATS` and `_write`, the export dialog, `db_export`'s enum, and a round trip into a new database that keeps every InChIKey and value.

### A new notebook template

`templates.NAMES`, `_HEADINGS`, `_OBSERVATIONS` and `LABELS`; `EntryTemplate` and `TEMPLATES` in the notebook window with its label through `t()`; the `template` enum of `nb_add_entry`; DATABASE.md's template list. Headings are plain markup (`**Heading**`), never HTML.

### A database route or MCP tool

A thin route with `GUARD` (or `VIEW_GUARD` for a picture) on a worker thread, `DatabaseError` turned into its status; the function in `database-api.ts`; a tool in `agent_db.TOOLS` or `agent_notebook.TOOLS` with `mutating` deciding consent, writing as `agent:[name]`; then `./formchem agents sync` (its generated `tools.md` reads only mcp.py's own `TOOLS`, so module tools are documented in `docs/AGENTS.md` and the harness `databases` sub-skill).

## Checks

Scratch data folders only (`FORMCHEM_DATA_DIR=[scratch]/data`). Import a 10,000 record SD file with three broken records: 9,997 added and three plain reasons. Benzene substructure equals a brute-force `HasSubstructMatch` on a 2,000 record copy; thresholds 0.3 to 0.9 never rise. A second process opens the file read-only and gets 423 on writes. The table under 4x CPU throttling: layout shift 0 while scrolling, no row nodes added on sort. An entry signed, then changed, keeps one `edited-after-signing` version with the signed hash.

## Gate

- [ ] DATABASE.md, the engine and `database-api.ts` agree; a shape change raised the format version with a migration.
- [ ] Every new write is one transaction with an audit row and a notify after commit.
- [ ] New numbers name their method and version; similarity stays monotonic.
- [ ] The checks above ran on scratch data, and HASHOUT entries are written.

## Hands back

The change, the check output with numbers, and the HASHOUT entries.
