# Databases and the lab notebook

How to keep compounds in a FormChem structure database and experiments in its lab notebook, from 0.11.0: the database workspace, its views, fields, registration and duplicates, search, hit lists, saved queries, the plot, import and export, notebook entries and signing, the agent tools, the command line and the limits. The file, its tables, the query language and the routes are defined in [DATABASE.md](DATABASE.md), which wins over this page.

## Contents

- A database is one file
- The workspace
- Views
- Fields
- Adding structures, duplicates and batches
- Searching
- Hit lists
- Saved queries
- The plot
- Importing records
- Exporting records
- Record details and files
- Read-only databases
- The lab notebook
- Signing an entry
- Exporting an entry
- Agents
- The command line
- Limits
- Where the code lives

## A database is one file

A FormChem database is one SQLite file with the extension `.fcdb`. It holds the compounds, your fields and their values, attached files, hit lists, saved queries, forms, notebook entries and a log of every change, so copying or backing up the one file keeps everything. Any SQLite browser opens it: the `records` view shows one readable row per compound with its number, SMILES, formula, mass and every field under its label.

New databases go to the `Databases` folder of FormChem's data folder unless you choose a folder. Home's Databases list shows the databases you opened with their record count; a database whose file has moved is greyed.

## The workspace

File > New Database... asks for a title (and, in the desktop app, a folder). File > Open Database... lists the databases FormChem knows beside a path box; the desktop app also has a file chooser. A browser window can open an `.fcdb` file through File > Open or by dropping it on Home: the file is copied into the Databases folder first, because a browser window has no file paths. File > Databases (`Shift+Mod+D`) shows and hides the workspace.

The workspace fills the window. The left column lists the open databases, the hit lists and the saved queries; the toolbar holds the database's title and record count, the search bar, the view switcher, Import, Export, Add Structure and a gear menu (Settings, Fields, Advanced Search, Save Query, Combine Hit Lists, New Notebook Entry). Home's button returns to Home. Close Database closes the file; hiding the workspace keeps it open.

Keys inside the workspace: arrows, Page Up and Page Down, Home and End move the current record (Shift extends the selection), `Mod+A` selects every record, Delete asks before deleting the selected records, Enter opens the record's details, F2 edits its first field, Escape clears the selection.

## Views

All views show the same records (the whole database, or the current hit list) and share one selection.

- Table: one row per record with its picture. Click a header to sort (ascending, descending, back to registration order), drag a header edge to resize, use the column picker to show or hide columns (SMILES and InChIKey are hidden at first), and the header menu to freeze the columns up to the one clicked. Double-click a field value to edit it in place (a list for choices, a date picker, a toggle for yes or no); Enter or Tab saves, Escape cancels, and a value the field cannot take is refused with the reason. Records load as you scroll, so a database of any size opens at once.
- Gallery: a tile per record with the structure and two captions you choose.
- Form: one record at a time on a form. Previous record and Next record page through the records; edits save on Enter or when you leave the box. Generate Form makes a single-column, two-column or card form that lists every visible field, and keeps it current when fields change.
- Plot: see "The plot" below.
- Notebook: see "The lab notebook" below.

Every computed number names its method and the RDKit version in its column header's tooltip.

## Fields

Database > Fields... adds, renames, orders, hides and deletes your fields. Types:

| Type | Holds |
| --- | --- |
| Text, Rich text | text of any length; rich text uses the notebook's markup |
| Whole number, Number | a number, with a unit and the significant figures shown |
| Date and time | a date and time |
| Yes or no | a tick |
| Choice, Several choices | one, or several, of a list you give |
| Structure, Reaction | a structure or a reaction |
| Image, File | an attached file |
| Link to a record | another record of the same database |
| Computed from the structure | a descriptor FormChem fills from the structure: cLogP, TPSA, hydrogen bond donors and acceptors, rotatable bonds, rings, aromatic rings, fraction sp3, molar refractivity or formal charge |

A computed field is the same calculation as the Analysis panel's, names its method, and follows every change of the structure; you cannot type into it. Built-in columns (number, uid, structure, formula, MW, exact mass, SMILES, InChIKey, created, modified) are always there.

## Adding structures, duplicates and batches

Structure > Add to Database (in a drawing) adds the selected structure, or the whole page when nothing is selected, to the open database. Every record gets a registration number (1, 2, 3 and so on), which is never given out again after a delete, and a uid (`c` and ten characters) that never changes.

Database > Database Settings... sets the duplicate rules:

- Stereo: matched (the enantiomers are different compounds) or ignored.
- Salts: stripped (a hydrochloride is the same compound as its free base) or kept.
- On a duplicate: ask, register a new compound, add a new batch, or use the existing record.

With "ask", adding a structure that is already there opens a dialog with the matching records (up to 24 pictures, and the count): Open Existing shows one, Add as New Batch keeps its number with the next batch number (the Batch column, hidden at first, shows it), Add Anyway gives it a new number.

## Searching

Type in the search bar and press Enter to search names, ids, formulas, SMILES and every text field; a number also finds that registration number, and a formula such as `C6-8N1` searches formulas.

Structure, beside the search bar, searches with the selection in your drawing (or the whole drawing):

- Exact: the same compound, with stereo, salts, charges and tautomers matched or ignored (the database's rules by default).
- Substructure: every record that contains the drawn structure; chirality can be required.
- Similarity: Tanimoto similarity on Morgan fingerprints (radius 2, 2048 bits) at or above a threshold from 0 to 1 (0.7 by default). Each hit carries its score and the list is sorted by it. Raising the threshold never adds hits.

Database > Advanced Search... builds a query from terms in All of, Any of and None of groups, nested as deep as needed. Terms: exact, substructure (also SMARTS), similarity, formula (`C6-8H*N1O0-2`: a count or a range per element, `*` any number, `0` none; Contains allows other elements, Exact does not), mass (average or monoisotopic, a range), text (contains, starts with, whole word, equals or a regular expression, with or without case), number (`<`, `<=`, `=`, `>=`, `>` or between), date (a range), choice (any of the values), empty or not, and member of a hit list. Search within the current hit list narrows it. The builder keeps Search off until every term is complete and names the one that is not.

## Hit lists

Every search becomes a hit list in the left column, named from its query ("Substructure c1ccccc1 and mw <= 300") and showing its count. FormChem keeps the newest 20 hit lists you did not keep and deletes older ones. On a hit list you can:

- Keep it, so it stays, and rename it (F2).
- Export its records.
- Delete it (Delete asks first).
- Combine two (Database > Combine Hit Lists...): union, intersection or difference, as a new hit list in the order of the first.

All records, at the top of the list, leaves the hit list. A selection of records, or a lasso in the plot, becomes a hit list too.

## Saved queries

Database > Save Query... stores the current query under a name in a folder (`Projects/Aromatics`). The Saved Queries section shows the folders as a tree with each query's last count and run time; click one to run it again (a new hit list named after it), and rename, move or delete it from its menu.

## The plot

The Plot view draws a histogram of one numeric field or built-in (Sturges bins), or a scatter of two, over the current hit list or the whole database. A scatter can show a least-squares line with its slope, intercept and R squared, and colour the points by a third field. Records missing a value are counted, not drawn. Drag a rectangle or a lasso to select points (on a point too), then Hit List from Selection (or Enter) makes them a hit list.

## Importing records

Database > Import Records... (or Import in the toolbar) reads:

| File | Structures from |
| --- | --- |
| SD file (`.sdf`, `.sd`), V2000 and V3000 | each record; data items become columns, the title line a `name` column |
| RD file (`.rdf`, `.rd`) | each molecule record |
| SMILES file (`.smi`) | one per line, a name after a space or tab |
| CSV and TSV | the SMILES or InChI column, found by its header or its contents |
| FormChem drawing (`.fchem`) | each structure in it (reactions are not imported) |

The dialog shows the columns with their detected types. Map each to an existing field, to a new field, or skip it. Then choose a mode:

- New (an empty database) or Append: every good record becomes a new record; duplicates follow the database's rules, with "ask" read as "register anyway".
- Merge: a record that matches an existing one, by structure (the duplicate rules) or by a field you name, updates that record's mapped fields; the rest are added.

Check counts what would be added, updated and failed without writing anything. Import runs in the background with a progress line; Stop ends it part way and keeps what was imported. A bad record never stops an import: the report lists each failed record with its number in the file and a plain reason (RDKit's own words follow in brackets), then notes on values and fields that were left out of records that did import, and Copy Report copies it.

Numbers may use a point or a comma: `1,200` is read as 1200 and `1,5` as 1.5, and one value such as `1,5` makes every comma of that column a decimal one. IDs with leading zeros stay text, so `000290` keeps its zeros.

## Exporting records

Database > Export Records... writes the current hit list, the selected records or the whole database to:

- SD (V2000, or V3000 when chosen): every field with a single value becomes a data item under its label, so importing the file into a new database rebuilds the same fields and values.
- SMILES: the SMILES, a tab and the registration number.
- CSV: the structure as SMILES or InChI and the fields you choose.

The desktop app saves where you choose; a browser window downloads the file.

## Record details and files

Enter or a double-click opens a record: its picture, number, batch and identifiers with copy buttons, every field, and its files. Add File stores a file up to 50 MB in the database; the desktop app can link a larger file by its path instead (only the path and its SHA-256 are kept). Open in Drawing opens the structure as a new drawing.

## Read-only databases

A database that another FormChem (or the command line) has open opens read-only, and the toolbar says why. You can browse, search, plot and export; adding, editing, importing and saving queries are off. A database written by a newer FormChem also opens read-only and names the version it needs. When the other FormChem closes, open the database again to write to it.

## The lab notebook

Notebook entries live in the database, beside its compounds. Database > Notebook > Notebook (or the Notebook view) shows the entries newest first, with a search box for words (title, procedure, observations, tags and sample ids; every word must appear) and a substructure search over each entry's scheme.

New Notebook Entry... asks for a title, the experiment date and an author, and starts from a template: Blank, Reaction, Analysis or Purification (the last three start the procedure and observations with headings). An entry holds:

- The reaction scheme: New Scheme from Drawing takes the first page of the open drawing; Edit Scheme opens the scheme as a drawing with a bar offering Save to Entry and Back to Notebook.
- The stoichiometry, computed from the scheme every time it is shown (formula, MW, role, amount, equivalents), with its method. It is never typed in.
- Procedure and observations in a simple markup: paragraphs separated by blank lines, `- ` bullets, `**bold**` and `*italic*`, with a preview.
- Products: name, sample id, mass, yield and purity, and a link to the product's record in the database, so the record knows which entries made it.
- Tags and attached files (stored up to 50 MB, or linked by path in the desktop app).

Text saves a moment after you stop typing; other fields save when they change.

## Signing an entry

Sign Notebook Entry... records your name, the time and a SHA-256 hash of the entry's content (title, author, date, scheme, procedure, observations, products, tags and the hashes of its files) and keeps a copy of that content as a signed version. The entry shows Signed with the start of its hash.

Any change after signing (a word, a product, a new file) marks the entry "Modified after signing" and keeps the signed version unchanged; the versions list shows it, and it opens read-only. Sign Again records a new signed version. Agents never sign entries.

## Exporting an entry

Export Notebook Entry... (or Export HTML and Export JSON on the entry) writes:

- HTML: one self-contained file with the scheme as a picture, the stoichiometry with its method, the text, the products, the files listed with their hashes (pictures shown inline), the signature and, when there is one, the "Modified after signing" banner. It needs no network and prints as it shows.
- JSON: the content, its hash, the status and every version with its content (`format: formchem-entry`), so anyone can recompute each hash.

## Agents

Eleven MCP tools reach databases and the notebook: `db_list`, `db_create`, `db_open`, `db_import`, `db_search`, `db_get_record`, `db_add_record`, `db_update_record`, `db_export`, `nb_add_entry` and `nb_search`. A search by an agent appears as a hit list in your window. Every write by an agent is recorded in the database's log as `agent:[name]` and in Agent Activity, and the writing tools ask for your approval the first time. Arguments, answers and consent are in [AGENTS.md](AGENTS.md).

## The command line

`./formchem db create`, `info`, `import`, `search` and `export` work on a database without the window, through the same code; see [CLI.md](CLI.md). A database open in the app opens read-only from the command line, and the other way round.

## Limits

- Speed: on a small shared test machine, 10,000 SD records imported in about 34 s, and a benzene substructure search of 100,000 records took about half a second once FormChem had built its structure cache for that database (1.4 to 1.9 s for the first search). Similarity and formula searches of 100,000 records took 0.1 s and under 0.01 s.
- Files attached in the database are limited to 50 MB each; link larger ones (desktop app).
- The notebook has no spectra or grid of its own yet; attach spectra as files.
- `.fchem` imports take the structures, not the reactions.
- While the workspace is open it covers the in-window menu bar; the toolbar and gear menu carry the commands.
- Record values, hit list names, saved query names and entry titles show as typed in every language; RDKit's own messages stay in English.
## Where the code lives

| Path | What it holds |
| --- | --- |
| `backend/app/services/database/` | the file, store, registration, fields, forms, records, files, pictures, jobs, import, export, query, search, hit lists, saved queries, plot and `dbcli.py` (the command line) |
| `backend/app/services/notebook/` | templates, the content hash, schemes, products, entries, files, markup and export |
| `backend/app/routers/databases.py`, `db_search.py`, `notebook.py` | the routes of DATABASE.md |
| `backend/app/services/agent_db.py`, `agent_notebook.py` | the eleven agent tools |
| `frontend/src/engine/database-api.ts` | the window's client for the database routes |
| `frontend/src/ui/database/`, `ui/database-find/`, `ui/notebook/` | the workspace and its views and dialogs; search, hit lists, import, export and the plot; the notebook |
| `frontend/src/app/database-commands.ts` | the database commands and Add to Database |

The reasons behind each choice are in `backend/HASHOUT_LOG.md` entries 223 to 255 and `frontend/HASHOUT_LOG.md` entries 245 to 276.
