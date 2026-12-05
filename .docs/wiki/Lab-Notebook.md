# Lab Notebook

From 0.11.0 every [database](Databases) holds a lab notebook: one entry per experiment, with its reaction scheme, stoichiometry, procedure, observations, products and files, kept in the same `.fcdb` file as the compounds. The full guide is [`docs/DATABASES.md`](https://github.com/nodemode-dev/formchem/blob/main/docs/DATABASES.md).

## An entry in four steps

1. Open a database and choose Database > Notebook > New Notebook Entry... (or New Entry in the Notebook view). Give a title, the experiment date and your name, and pick a template: Blank, Reaction, Analysis or Purification.
2. Draw the reaction in a drawing and press New Scheme from Drawing; the stoichiometry table fills in from the scheme.
3. Write the procedure and observations, add products with their sample id, mass, yield and purity, and link each to its record in the database.
4. Sign Notebook Entry... when the experiment is written up.

## What an entry holds

| Part | Notes |
| --- | --- |
| Scheme | the first page of a drawing; Edit Scheme opens it on the canvas with a Save to Entry bar |
| Stoichiometry | computed from the scheme every time (formula, MW, role, amount, equivalents) with its method; never typed |
| Procedure, Observations | paragraphs separated by blank lines, `- ` bullets, `**bold**` and `*italic*`, with a preview |
| Products | name, sample, mass, yield, purity, notes, and a link to the product's record |
| Tags | separated by commas |
| Files | stored up to 50 MB, or linked by path in the desktop app, each with its SHA-256 |

Text saves a moment after you stop typing; other fields save when they change.

## Finding entries

The Notebook view lists entries newest first. The search box finds words in the title, procedure, observations, tags and sample ids (every word must appear); the substructure search finds entries whose scheme contains a structure, for example `NC=O` for amide couplings.

## Signing

Sign records your name, the time and a SHA-256 hash of the entry's content, including the hashes of its files, and keeps that content as a signed version. A change after signing marks the entry "Modified after signing"; the signed version stays as it was and opens read-only from the versions list. Sign Again records a new signed version. Agents can add entries but never sign them.

## Exporting

Export Notebook Entry... writes a self-contained HTML page (scheme picture, stoichiometry, text, products, files with their hashes, the signature and any "Modified after signing" banner; it needs no network and prints as shown) or JSON with the content, its hash and every version, so the hashes can be checked later.

## Not yet

- Entries hold no spectra or grid of their own; attach spectra as files.
- Printing the HTML export, Link File and the save dialog in the desktop app were not tried for 0.11.0.

See also [Databases](Databases) and [Agents](Agents) (`nb_add_entry`, `nb_search`).
