# Databases and the notebook

Structure databases and the lab notebook live in one `.fcdb` file, an SQLite file that any SQLite browser can open. Copying the file copies its records, fields, files, hit lists, saved queries, forms and notebook. Part of the [User Manual](User-Manual); the developer's pages are [Databases](Databases) and [Lab Notebook](Lab-Notebook).

On Android databases open, but database chemistry (registration, structure search, similarity) says "Not available on Android".

## Making and opening a database

- File > New Database... makes one in the `Databases` folder of the data folder unless you choose a place.
- File > Open Database... opens one. Double-clicking an `.fcdb` file opens it too (desktop app).
- File > Databases (`Shift+Mod+D`) shows and hides the database workspace. Database > Close Database closes it.

## Views

Database > View As: Table, Gallery, Form, Plot and Notebook, all sharing one selection. The table sorts, resizes, hides and freezes columns, edits a field in place and loads records as you scroll.

## Fields and adding records

- Database > Fields... adds text, numbers with units, dates, yes or no, choices, structures, files, links to other records, and computed descriptors that name their method.
- Structure > Add to Database registers what you drew.
- Database > Database Settings... decides what counts as a duplicate (stereo matched or ignored, salts stripped or kept). A duplicate offers Open Existing, Add as New Batch or Add Anyway.

## Searching

- The search bar takes names, ids, formulas such as `C6-8N1`, and SMILES.
- Structure, beside the search bar, searches with your drawing: exact, substructure, or Tanimoto similarity with scores.
- Database > Advanced Search... combines terms in All of, Any of and None of groups.
- Every search becomes a hit list in the left column that you can keep, export or combine (Combine Hit Lists...). Save Query... keeps a query in a folder.

## Import and export

- Database > Import Records... reads SD, RD, SMILES, CSV and TSV with a column mapping. Check shows the counts first; the report lists every bad record with its reason.
- Database > Export Records... writes SD, SMILES or CSV, of everything or of a hit list.

## The notebook

Every database holds a lab notebook.

1. Database > Notebook > New Notebook Entry... starts an entry with a title, a date, your name and a template (Blank, Reaction, Analysis or Purification).
2. Draw the reaction in a drawing and press New Scheme from Drawing (or Database > Notebook > Save Scheme to Entry). The stoichiometry fills in from the scheme.
3. Write the procedure and observations: blank lines, `- ` bullets, `**bold**` and `*italic*` work.
4. Add products with sample id, mass, yield and purity, and link each to its record.
5. Tag the entry and attach files (up to 50 MB each, kept with their SHA-256).
6. Database > Notebook > Sign Notebook Entry... records your name, the time and a SHA-256 hash of the content. A later change marks the entry "Modified after signing", and the signed version stays readable.
7. Database > Notebook > Export Notebook Entry... writes a self-contained HTML page or JSON with the hashes.

The notebook view finds entries by words and by a substructure of their scheme. Agents can add and find entries but never sign them.

## When a database opens read-only

Another FormChem has it open; a lock file sits beside it. Close it there. A lock left by a process that has gone is taken over.
