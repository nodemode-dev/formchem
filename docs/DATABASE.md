# FormChem databases and notebooks

The contract for structure databases and lab notebook entries (from 0.11.0): the `.fcdb` file, its tables, the query language, the engine routes, and the rules every writer keeps. The engine (`backend/app/services/database/`, `backend/app/services/notebook/`) and the window (`frontend/src/engine/database-api.ts`) implement exactly this file. When code disagrees with it, this file wins and the code is the bug.

## Contents

- The .fcdb file
- Tables
- Records and fields
- Structures, keys and fingerprints
- Registration and duplicates
- The query language
- Hit lists and saved queries
- Import and export
- Notebook entries and signing
- Locking and read-only mode
- Routes
- Agent tools and the command line
- Versioning

## The .fcdb file

A FormChem database is one SQLite 3 file with the extension `.fcdb`. It opens in any SQLite browser and every table and column name is plain English. It holds compounds, the person's own fields, attachments, hit lists, saved queries, form layouts, notebook entries and an audit log, so moving the one file moves everything.

- Journal mode is `DELETE` (not WAL), so the file is never split into `-wal` and `-shm` files while closed. `foreign_keys` is on for every connection.
- `PRAGMA application_id` is `0x46434442` ("FCDB") and `PRAGMA user_version` is the format version (1).
- Text is UTF-8. Times are seconds since the Unix epoch as REAL (UTC). JSON columns hold compact JSON text.
- New databases go to `FORMCHEM_DATA_DIR/Databases/` unless the person picks a folder. The Home list of databases is the `databases` list of `library.json` (`path`, `name`, `opened`, `count`).

## Tables

| Table | Holds |
| --- | --- |
| `meta` | `key TEXT PRIMARY KEY`, `value TEXT`. Keys: `format` (`formchem-database`), `format_version` (1), `title`, `description`, `created`, `app_version`, `rules` (JSON, below) |
| `compounds` | one row per registered structure (below) |
| `fields` | the person's own fields, one row each |
| `field_values` | `compound`, `field`, `num REAL`, `txt TEXT`; primary key `(compound, field)`, both cascade on delete |
| `attachments` | `id`, `compound` (or NULL), `entry` (or NULL), `name`, `mime`, `size`, `sha256`, `data BLOB` (stored) or `path TEXT` (referenced), `created` |
| `hitlists` | `id INTEGER PRIMARY KEY`, `name`, `query` (JSON or NULL), `created`, `saved` (0 or 1) |
| `hitlist_items` | `hitlist`, `compound`, `rank INTEGER`, `score REAL` (similarity or NULL); primary key `(hitlist, compound)` |
| `queries` | saved queries: `id`, `name`, `folder` (a `/`-separated path, `""` for the top), `query` (JSON), `created`, `last_run`, `last_count` |
| `forms` | `id`, `name`, `style` (`single`, `double`, `card`, `custom`), `layout` (JSON), `is_default` |
| `entries` | notebook entries (below) |
| `entry_versions` | `id`, `entry`, `at`, `reason` (`signed`, `edited-after-signing`), `content` (JSON), `hash` |
| `entry_compounds` | `entry`, `compound`, `role` (`reactant`, `reagent`, `product`), `sample TEXT`; primary key `(entry, compound, role)` |
| `audit` | `id`, `at`, `actor` (`person`, `import`, `agent:[client name]`), `action`, `target` (a uid or NULL), `detail` (JSON) |
| `thumbs` | `compound`, `size`, `svg`; cache only, any reader may drop it |

`records` is a view the engine recreates whenever fields change: one row per compound with `uid`, `smiles`, `formula`, `mw` and one column per field, named by the field's label. It exists so a generic SQLite browser shows a readable table; FormChem never reads it.

### compounds

| Column | Type | Meaning |
| --- | --- | --- |
| `id` | INTEGER PRIMARY KEY | row id, internal |
| `uid` | TEXT UNIQUE | stable public id: `c` plus 10 characters `[a-z0-9]`; every route, hit list export and agent uses it |
| `number` | INTEGER UNIQUE | the registration number the person sees (1, 2, 3, never reused) |
| `batch` | INTEGER | batch of this structure, 1 for the first registration |
| `parent` | TEXT | uid of the first batch when this row is a later batch, else NULL |
| `molfile` | TEXT | the structure, molfile V2000, V3000 only when V2000 cannot hold it (enhanced stereo, more than 999 atoms) |
| `smiles` | TEXT | canonical isomeric SMILES (RDKit) |
| `inchi`, `inchikey` | TEXT | standard InChI and InChIKey |
| `skeleton` | TEXT | first block of the InChIKey (connectivity only), for exact search that ignores stereo |
| `parent_key` | TEXT | InChIKey of the standardised parent (salts stripped, neutralised, largest fragment), for duplicate checks |
| `formula` | TEXT | Hill formula |
| `mw`, `exact_mass` | REAL | average and monoisotopic mass |
| `heavy_atoms` | INTEGER | heavy atom count |
| `fp` | BLOB | Morgan fingerprint, radius 2, 2048 bits, packed little-endian (256 bytes), for similarity |
| `sfp` | BLOB | RDKit pattern fingerprint, 2048 bits (256 bytes), for substructure screening |
| `counts` | TEXT | element counts as JSON (`{"C": 9, "H": 8, "O": 4}`), for formula search |
| `created`, `modified` | REAL | times |

Indexes: `inchikey`, `skeleton`, `parent_key`, `formula`, `mw`.

## Records and fields

A record is a compound row plus its field values. Field types:

| `type` | Stored in | Notes |
| --- | --- | --- |
| `integer`, `real` | `num` | `unit` and `digits` (significant figures shown) |
| `text`, `richtext` | `txt` | no length limit; rich text is the notebook's plain markup (below) |
| `datetime` | `num` | seconds since the epoch |
| `boolean` | `num` | 0 or 1 |
| `choice` | `txt` | one of `choices` |
| `multichoice` | `txt` | JSON list, each one of `choices` |
| `structure`, `reaction` | `txt` | molfile, or RXN text for a reaction |
| `image`, `file` | `num` | an `attachments.id` |
| `link` | `txt` | the uid of another record |
| `computed` | `num` or `txt` | the engine fills it from `computed` (a descriptor key from `GET /api/analysis/properties`: `clogp`, `tpsa`, `hbd`, `hba`, `rotatable`, `rings`, `aromatic_rings`, `fsp3`, `mr`, `charge`) whenever the structure changes; never written by a person |

A field row: `id`, `name` (a key, `[a-z][a-z0-9_]{0,63}`, never changes), `label`, `type`, `unit`, `digits`, `choices` (JSON list), `computed`, `position`, `width`, `hidden`. The built-in columns (`number`, `uid`, `structure`, `formula`, `mw`, `exact_mass`, `smiles`, `inchikey`, `created`, `modified`) are not field rows and their names are reserved.

## Structures, keys and fingerprints

Every write of a structure goes through one function, `services/database/chem.py` `register_values(molblock)`, which sanitises with RDKit and fills every chemistry column above. A structure RDKit refuses is not stored; the caller gets the reason. Fingerprints are recomputed only by that function. A reader that needs a fingerprint the row does not have (an old row, a dropped column) recomputes and writes it back.

## Registration and duplicates

`meta.rules` holds the duplicate rules: `{"stereo": "match" | "ignore", "salts": "strip" | "keep", "on_duplicate": "ask" | "new" | "batch" | "existing"}`. Default `{"stereo": "match", "salts": "strip", "on_duplicate": "ask"}`.

Adding a structure looks for duplicates by `parent_key` when salts are stripped, else `inchikey`; with stereo ignored it compares `skeleton` instead (of the parent when salts are stripped). On a duplicate with `ask`, the add route answers 409 with the duplicates and the person (or agent) chooses: `existing` opens the existing record, `batch` adds a new batch of it (same `number`, next `batch`, `parent` set), `new` registers it anyway under a new number.

## The query language

A query is JSON. A node is either a group or a term:

```json
{ "op": "and", "terms": [
    { "kind": "substructure", "structure": { "smiles": "c1ccccc1" } },
    { "kind": "number", "field": "mw", "cmp": "<=", "value": 300 },
    { "op": "not", "terms": [ { "kind": "formula", "formula": "N0" } ] } ] }
```

`op` is `and`, `or` or `not` (`not` takes one term). Terms:

| `kind` | Keys | Matches |
| --- | --- | --- |
| `exact` | `structure`, `stereo` (`match`, `ignore`), `salts` (`strip`, `keep`), `charges` (`match`, `ignore`), `tautomers` (`match`, `ignore`) | identity on the chosen key |
| `substructure` | `structure` (`smiles`, `molfile` or `smarts`), `chirality` (bool) | screened by `sfp`, confirmed by RDKit substructure match |
| `similarity` | `structure`, `threshold` (0 to 1, default 0.7) | Tanimoto on `fp`; each hit carries its `score`; results sorted by score |
| `formula` | `formula`, `mode` (`contains`, `exact`) | element counts; grammar below |
| `mass` | `field` (`mw`, `exact_mass`), `min`, `max` | inclusive range |
| `text` | `field`, `match` (`contains`, `starts`, `word`, `equals`, `regex`), `value`, `case` (bool) | text fields and `smiles`, `uid`, `formula` |
| `number` | `field`, `cmp` (`<`, `<=`, `=`, `>=`, `>`, `between`), `value`, `value2` | numeric fields, `number`, `batch`, `mw`, `exact_mass`, `heavy_atoms` |
| `date` | `field` (or `created`, `modified`), `from`, `to` | inclusive; either end may be absent |
| `choice` | `field`, `any` (list) | a choice or multichoice field holding any of the values |
| `empty` | `field`, `empty` (bool) | the field has no value, or has one |
| `hitlist` | `id` | members of a hit list |

A `structure` is `{"smiles": ...}`, `{"molfile": ...}` or `{"smarts": ...}` (substructure only). The window sends the selection or the whole drawing as a molfile.

Formula grammar: element symbols each followed by a count or a range, `C6-8H*N1O0-2`. A missing count means 1, `*` means any number, `0` means none, `a-b` an inclusive range, `a-` at least a. `exact` requires that no other element is present; `contains` allows others.

A search runs over the whole database, or within a hit list when `within` is given. Raising a similarity threshold never adds hits.

## Hit lists and saved queries

Every search makes a hit list (`saved` 0, named from the query, for example "Substructure c1ccccc1"). The engine keeps the newest 20 unsaved hit lists per database and deletes older ones. Saving a hit list sets `saved` 1 and a name. Hit lists combine by `union`, `intersect` and `difference` into a new hit list; the result keeps the rank order of the first list and drops scores.

A saved query stores a query node and a folder path; running it updates `last_run` and `last_count` and makes a hit list. A plot lasso or any selection of records becomes a hit list through the selection route.

## Import and export

Import reads SD files (V2000 and V3000), RD files, SMILES files (one structure per line, optional name after a space or tab), CSV and TSV with a structure column (SMILES or InChI, detected), and `.fchem` documents (each fragment; reactions are not imported, because a compound row holds one molecule). It is streaming and cancellable, runs as a job, and never stops on a bad record: the job's `report` lists each failed record's number (1-based in the file) and reason, and its `notes` what was left out of records that were stored: a value its field cannot hold, or a field that is in no mapping (`record` 0). Text may be UTF-8, UTF-16 or the Windows code page 1252. Every field of an SD, RD or CSV file is listed, whichever record it first appears in. Codes with leading zeros or more than 15 digits are detected as text. In a number field `1,200` is 1200 and `1,5` is 1.5; when a column holds a value such as `1,5`, its other commas are decimal too, and anything else with a comma is left out with a note. Modes:

- `new`: every good record becomes a new compound (duplicates follow `rules.on_duplicate`, with `ask` read as `new`).
- `append`: the same, the name the import dialog shows for an existing database.
- `merge`: a record whose key matches an existing compound updates that compound's mapped fields; the rest are appended. The key is `structure` (the duplicate rules) or a field name.

A preview (`dry_run`) reads the whole file without writing and answers the counts that would be added, updated and failed, so the dialog shows them before commit. The mapping is `{source column or SD tag: field name | "" (skip) | "+label" (create a new field with this label, type detected)}`.

Export writes the current hit list, a list of uids, or the whole database to SD (V2000, or V3000 when asked), SMILES (`smiles` then tab then `number`), or CSV (structure as SMILES or InChI, chosen fields as columns). An SD round trip into a new database keeps every InChIKey and every scalar field.

## Notebook entries and signing

An entry is one experiment. `entries` columns:

| Column | Meaning |
| --- | --- |
| `id`, `uid` | `uid` is `n` plus 10 characters `[a-z0-9]` |
| `number` | the entry number the person sees (1, 2, 3) |
| `title`, `author`, `created`, `modified`, `date` | `date` is the experiment date the person chose (seconds) |
| `template` | the template it started from (`blank`, `reaction`, `analysis`, `purification`), informational |
| `scheme` | a FormChem `document.json` holding the reaction scheme (one page), or NULL |
| `procedure`, `observations` | plain markup: paragraphs separated by blank lines, `- ` bullets, `**bold**`, `*italic*`, nothing else |
| `products` | JSON list of `{ "compound": uid or null, "name", "sample", "mass_g", "yield_pct", "purity_pct", "notes" }` |
| `tags` | JSON list of strings |
| `status` | `open`, `signed`, or `modified` (changed after signing) |
| `signed_at`, `signed_by`, `signed_hash` | set by signing |

The stoichiometry of an entry is computed from its scheme by the existing reaction services, never stored.

The content hash is SHA-256 (hex) over the canonical JSON (sorted keys, no spaces, UTF-8) of `{uid, number, title, author, date, scheme, procedure, observations, products, tags, attachments}`, where `attachments` is the sorted list of the entry's attachment `sha256` values. Signing stores the hash, the time and the name, and writes an `entry_versions` row with reason `signed` and the full content. Any later change to a signed entry sets `status` to `modified`, writes an `entry_versions` row `edited-after-signing` with the content as it was signed (once per signing), and keeps `signed_hash`; the window shows "Modified after signing". Signing again records a new signed version.

Entry search covers title, procedure, observations, tags and sample ids (text), and the scheme (substructure over the scheme's fragments).

An entry exports as a self-contained HTML file (pictures inline as SVG, attachments listed with their hashes) and as JSON (`{"format": "formchem-entry", "format_version": 1, ...}` with the content above, the hash and the versions).

## Locking and read-only mode

The engine opening a database for writing creates `[file].lock` beside it holding `{"pid", "host", "app": "formchem", "opened"}`. A second engine (another FormChem, or the same file opened twice) finding a live lock opens the database read-only and says so; a lock whose process is gone on the same host is stale and is taken over. Read-only databases refuse every write route with 423. Closing the database (or engine exit) removes the lock.

## Routes

All routes need the window key, reads included because records hold private data; agents reach databases through the MCP tools (below), which need the agent token, not through these routes. The two picture routes (thumbnails and attachments), which the window loads through image and link tags that cannot send a header, also take the view key as the query parameter `k`: `GET /api/window/view-key` (window key required) answers `{key, param}`, and that key opens only those two routes. `{db}` is the open database's handle (`g` plus 8 characters), returned by create and open. Writes answer the changed record, entry or hit list.

| Method and path | Body or query | Answer |
| --- | --- | --- |
| `GET /api/databases` | | `{open: [Info], known: [{path, name, opened, count, exists}]}` |
| `POST /api/databases` | `{path?, title}` | `Info` of the new, open database |
| `POST /api/databases/open` | `{path, adopt?}`; with `adopt: true` the path must be an `.fcdb` just sent to the uploads route, and it moves into the Databases folder first (a browser window has no paths) | `Info` |
| `POST /api/databases/{db}/close` | | `{closed: true}` |
| `GET /api/databases/{db}` | | `Info`: `{db, path, title, description, count, readonly, rules, fields, forms, entries}` |
| `PATCH /api/databases/{db}` | `{title?, description?, rules?}` | `Info` |
| `POST /api/databases/{db}/fields` | `Field` without `id` | `Field` |
| `PATCH /api/databases/{db}/fields/{name}` | label, type, unit, digits, choices, computed, position, width, hidden; a type change converts values between number and text storage and drops them to or from `computed` | `Field` |
| `DELETE /api/databases/{db}/fields/{name}` | | `{deleted: name}` |
| `GET /api/databases/{db}/records` | `hitlist`, `offset`, `limit` (max 500), `sort`, `desc` | `{total, rows: [Row]}` |
| `GET /api/databases/{db}/records/{uid}` | | `Record` (with `molfile` and `attachments`) |
| `POST /api/databases/{db}/records` | `{structure, values?, on_duplicate?}` | `Record`, or 409 `{detail, duplicates: [Row]}` with `duplicates` at the top level |
| `PATCH /api/databases/{db}/records/{uid}` | `{structure?, values?}` | `Record` |
| `POST /api/databases/{db}/records/delete` | `{uids}` | `{deleted: n}` |
| `GET /api/databases/{db}/records/{uid}/thumb.svg` | `size` (64 to 512), `theme` (dark or light, default dark), `v` (the record's `modified`, for caching), `k` (view key) | SVG |
| `POST /api/databases/{db}/records/{uid}/attachments` | multipart `file`, or `{path, link: true}` | `Attachment` |
| `GET /api/databases/{db}/attachments/{id}` | | the bytes |
| `POST /api/databases/uploads` | multipart `file` (the browser window, which has no paths) | `{path}`: a copy under `Databases/.uploads/`, deleted after 24 hours |
| `POST /api/databases/{db}/import/preview` | `{path, format?}` | `{format, count, columns: [{name, type, sample}], mapping}` |
| `POST /api/databases/{db}/import` | `{path, format?, mode, key?, mapping, dry_run?}` | `Job` |
| `GET /api/databases/jobs/{job}` | | `Job`: `{job, state (running, done, failed, cancelled), read, added, updated, failed, report: [{record, reason}], dry_run}` |
| `POST /api/databases/jobs/{job}/cancel` | | `Job` |
| `POST /api/databases/{db}/export` | `{format, path?, hitlist?, uids?, fields?, v3000?, structure_as?}` | `{path, written, skipped, url?}`; without `path` the file goes to `Databases/.exports/` and `url` serves it once for a browser download |
| `GET /api/databases/downloads/{name}` | | the exported file, then it is deleted |
| `POST /api/databases/{db}/search` | `{query, within?, name?}` | `HitList` plus `{took_ms, screened}` |
| `GET /api/databases/{db}/hitlists` | | `[HitList]` |
| `PATCH /api/databases/{db}/hitlists/{id}` | `{name?, saved?}` | `HitList` |
| `DELETE /api/databases/{db}/hitlists/{id}` | | `{deleted: id}` |
| `POST /api/databases/{db}/hitlists/combine` | `{a, b, op, name?}` | `HitList` |
| `POST /api/databases/{db}/hitlists/from-selection` | `{uids, name?}` | `HitList` |
| `GET /api/databases/{db}/queries` | | `[SavedQuery]` |
| `POST /api/databases/{db}/queries` | `{name, folder, query}` | `SavedQuery` |
| `PATCH /api/databases/{db}/queries/{id}` | `{name?, folder?, query?}` | `SavedQuery` |
| `DELETE /api/databases/{db}/queries/{id}` | | `{deleted: id}` |
| `POST /api/databases/{db}/queries/{id}/run` | `{within?}` | `HitList` |
| `GET /api/databases/{db}/plot` | `x`, `y` (field names or built-ins), `hitlist?` | `{points: [[uid, x, y]], x_label, y_label}`; `y` absent gives `[uid, x]` |
| `GET /api/databases/{db}/forms` | | `[Form]` |
| `PUT /api/databases/{db}/forms/{id}` | `Form` | `Form` |
| `POST /api/databases/{db}/forms/generate` | `{style, name?}` | `Form` |
| `GET /api/databases/{db}/entries` | `q?`, `substructure?` (SMILES), `offset`, `limit` | `{total, rows: [EntryRow]}` |
| `POST /api/databases/{db}/entries` | `{title, template?, author?, date?}` | `Entry` |
| `GET /api/databases/{db}/entries/{uid}` | | `Entry` with `stoichiometry`, `attachments`, `versions` (ids, at, reason) and `hash_method` |
| `PATCH /api/databases/{db}/entries/{uid}` | any content field | `Entry` |
| `POST /api/databases/{db}/entries/{uid}/sign` | `{by}` | `Entry` |
| `GET /api/databases/{db}/entries/{uid}/versions/{id}` | | `{content, hash, at, reason}` |
| `POST /api/databases/{db}/entries/{uid}/attachments` | as record attachments | `Attachment` |
| `POST /api/databases/{db}/entries/{uid}/export` | `{format: html or json, path?, picture?}`; `picture` is an SVG of the scheme drawn by the window | `{path}`; without `path` the file goes to `Databases/.exports/` |
| `POST /api/databases/{db}/entries/{uid}/export/download` | `{format: html or json, picture?}` | the file as a download (browser window) |
| `GET /api/databases/{db}/entries/{uid}/scheme.fchem` | | the scheme as a `.fchem` package, for Edit Scheme |

A `Form` is `{id, name, style, is_default, items: [{kind, field?, label?, x, y, w, h}]}` with `kind` one of `structure`, `field`, `label`, `frame`, `picture`, `check`, `button` (`action`: a command id), `subform` (`field`: a link field), in points on a 600 point wide canvas. Generating a form for any number of fields lays them out without overlap.

The engine broadcasts `{"t": "database", "db", "change": "records" | "fields" | "hitlists" | "queries" | "forms" | "entries" | "info", "uids"?}` to every client (`hub.broadcast_all`) on the live WebSocket after every write, so every window and agent view stays current.

## Agent tools and the command line

MCP tools (from 0.11.0): `db_list`, `db_create`, `db_open`, `db_import`, `db_search`, `db_get_record`, `db_add_record`, `db_update_record`, `db_export`, `nb_add_entry`, `nb_search`. Every write is logged in `audit` with `actor` `agent:[client name]` and in Agent Activity.

The command line: `./formchem db create|info|import|search|export`, the same services the routes use.

## Versioning

`format_version` 1 from 0.11.0. A newer file opens read-only with a message naming the version it needs. A change to any table, column or JSON shape here raises the version, updates this file, the engine and the window in the same change, and adds a migration in `services/database/schema.py`.
