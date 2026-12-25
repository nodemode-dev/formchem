# FormChem formats and exchange

How FormChem reads and writes chemistry files and pictures, what each format keeps and loses, the report items that say so, and the HTTP routes behind File > Open, File > Export, File > Import and the clipboard, built from 0.7.0. FormChem's own `.fchem` file is defined in [FORMAT.md](FORMAT.md), which wins over this page; the command line that converts whole files is in [CLI.md](CLI.md).

## Contents

- Where the code lives
- The formats
- What each format keeps
- Pictures and the drawing inside them
- 3D files (0.10.0)
- Databases (0.11.0)
- HELM and live structures (0.12.0)
- Opening files from the system (0.13.0)
- The parity pass (0.14.0)
- Reports
- HTTP API
- The window
- Round trips
- Known limits

## Where the code lives

The engine code is in `backend/app/services/chem/`: `formats.py` (the table of formats), `report.py` (report items), `io.py` (readers), `writers.py` (writers), `cdxio.py` (CDXML and CDX through Indigo), `rdfio.py` (RD files), `cml.py` (CML) and `stream.py` (record by record reading for batch work). Pictures are in `backend/app/services/pictures/` (`fonts.py`, `svgdraw.py`, `pdf.py`, `eps.py`) and `backend/app/services/embedded_source.py`. The routes are in `backend/app/routers/chem.py`, `documents.py`, `files.py` and `pictures.py`. In the window, `frontend/src/app/picture.ts` builds pictures, `embedded-source.ts` carries the drawing inside them, `save-file.ts` saves every exported file and `export-commands.ts` holds the File > Export commands. The reasons for each choice are in `backend/HASHOUT_LOG.md` entries 106 to 121 and `frontend/HASHOUT_LOG.md` entries 169 to 179.

## The formats

One table in `formats.py` describes every format. The window's list of what a format will lose before saving and the report after saving both read it, so they agree.

| Id | Name | Extensions | Read | Write | Several structures | Reactions |
| --- | --- | --- | --- | --- | --- | --- |
| `molfile` | MDL molfile, V2000 or V3000 chosen by the drawing | `.mol`, `.mdl` | yes | yes | merged into one | no |
| `molfile3000` | MDL molfile V3000 | `.mol` | yes | yes | merged into one | no |
| `sdf` | SD file | `.sdf`, `.sd` | yes | yes | one record each | no |
| `rxn` | MDL reaction file | `.rxn` | yes | yes | the first step | yes |
| `rdf` | RD file | `.rdf`, `.rd` | yes | yes | one record each | yes, every step |
| `smiles` | SMILES | `.smi`, `.smiles` | yes | yes | one line each | as reaction SMILES |
| `cxsmiles` | CXSMILES | `.cxsmi`, `.cxsmiles` | yes | yes | one line each | as reaction SMILES |
| `rsmiles` | Reaction SMILES | `.smi`, `.rsmi` | yes | yes | steps only | yes |
| `smarts` | SMARTS | `.sma`, `.smarts` | yes | yes | one line each | no |
| `inchi` | InChI | `.inchi` | yes | yes | one line each | no |
| `inchikey` | InChIKey | `.txt` | no | yes | one line each | no |
| `cml` | Chemical Markup Language | `.cml` | yes | yes | yes | yes, several |
| `cdxml` | CDXML drawing | `.cdxml` | yes | yes | yes | yes |
| `cdx` | CDX drawing (binary) | `.cdx` | yes | yes | yes | yes |

Aliases accepted wherever a format id is: `mol` and `mdl` (molfile), `v3000` (molfile3000), `sd`, `rd`, `smi`, `cxsmi`, `sma`, `rxnv3000` (rxn) and `reaction_smiles` (rsmiles). Options: the molfile family takes `version` (`auto`, `v2000` or `v3000`) and CXSMILES takes `coords` (write the coordinates). Any file may be gzip-compressed when it is read by the command line.

A molfile switches to V3000 by itself when the drawing has more than 999 atoms or bonds, AND or OR stereo groups, query features, R-groups, or dative or hydrogen bonds; the report says why with a `v3000` item. Forcing V2000 strips the stereo groups first. The molfile chiral flag is written only when the structure says `chiral: "absolute"` (FORMAT.md), so another program may read unflagged stereo as relative.

## What each format keeps

What a format cannot hold is listed by feature in `GET /api/formats` (`loses`, plus `loses_v2000` for the molfile family):

| Format | Loses |
| --- | --- |
| molfile, molfile3000 | text, drawing objects, positions on the page, data fields, reaction roles, styles, quadruple and ionic bonds; V2000 also loses enhanced stereo, queries, R-groups and hydrogen bonds (from 0.14.0 abbreviations are kept as superatom Sgroups) |
| sdf | text, drawing objects, positions, reaction roles, styles, quadruple and ionic bonds; V2000 records also lose enhanced stereo, queries, R-groups and hydrogen bonds |
| rxn | text, drawing objects, positions, data, every step after the first, styles, quadruple and ionic bonds; V2000 as above |
| rdf | text, drawing objects, positions, styles, quadruple and ionic bonds; V2000 as above |
| smiles, rsmiles | text, drawing objects, positions, coordinates, enhanced stereo, wavy bonds, queries, R-groups, generic labels, abbreviations, data, the singlet state of a radical, zero-order, hydrogen and ionic bonds, conditions, styles |
| cxsmiles | text, drawing objects, positions, wavy bonds, queries, R-groups, abbreviations, data, the singlet state of a radical, ionic bonds, conditions, styles (it keeps enhanced stereo, labels and, with `coords`, coordinates) |
| smarts | text, drawing objects, positions, coordinates, enhanced stereo, R-groups (written as any atom), abbreviations, data, reaction roles, styles |
| inchi | everything but the structure: text, drawing objects, positions, coordinates, enhanced stereo, queries, R-groups, abbreviations, data, names, map numbers, reaction roles, styles, and the drawn tautomer and charge placement (InChI normalises them) |
| inchikey | everything except a hashed identity |
| cml | text, drawing objects, positions, enhanced stereo, wavy and crossed bonds, queries, R-groups, abbreviations, map numbers, dative, zero-order, hydrogen and ionic bonds, styles |
| cdxml, cdx | R-groups, data, names, map numbers, quadruple, ionic and zero-order bonds, the bond length (Indigo writes 30); CDX also loses radicals, generic labels that are an element symbol or a query letter (Ar, X, R), colours and fonts. From 0.14.0 CDXML keeps text fonts, sizes, faces and colours, atom and bond colours, and abbreviations |

More about the formats that need it:

- **SD files** are read with FormChem's own record splitter, so data fields are kept, V2000 and V3000 records can be mixed and a record that fails is skipped and counted. On writing, each structure is one record with its name in the header and its `data` as fields, and R-group members stay inside their scaffold's V3000 record.
- **RXN**: the title line becomes the step's name and the comment line its conditions. Only the first step is written; RD files and CML keep every step.
- **RD files** hold reaction (`$RFMT`) and molecule (`$MFMT`) records with data fields; a field whose name ends in CONDITIONS is read as the step's conditions, and each written step carries `RXN:CONDITIONS`.
- **SMILES and CXSMILES** files are one structure per line, `SMILES name`; a line with two `>` is a reaction. A double bond that could be E or Z and has no geometry in the SMILES, InChI or name is drawn crossed and noted (`stereo_unknown`), so it stays undefined (0.19.1). Query structures cannot be written as plain SMILES (`query_refused`); use SMARTS or a V3000 molfile.
- **SMARTS** files are `.sma` lines with optional names. Chirality in SMARTS is drawn as wedges on reading and written so that it reads back the same.
- **InChI** files are lines of `InChI=... name`. Amides that InChI hands back as iminols are drawn as amides again.
- **CML**: molecules with or without a namespace, `propertyList` as data, `label` for R and pseudo atoms, and reactions that refer to molecules by `ref` (several reactions and a `conditionList` included). The writer uses the same dialect.
- **CDXML and CDX** go through Indigo 1.49 and its document JSON: structures, arrows (mapped to FormChem arrow types), plus signs and text with bold, italic, underline, subscript, superscript and size come in; reaction steps are worked out from where things sit. On writing, structures, arrows, plus signs and text go out. See Known limits for what Indigo cannot carry.

Documents read at most 1000 records of a file; the command line and the stream reader read any number.

## Pictures and the drawing inside them

File > Export writes pictures from the document model, never from the screen, so the dark page, the selection and the grid never reach them.

| Format | What it is | Labels | The drawing inside |
| --- | --- | --- | --- |
| SVG | vector, sized in points | text, with WOFF subsets of Arimo and Tinos embedded as `@font-face`; programs that ignore them fall back to Arial, Helvetica or Times | `<metadata id="formchem-source">` holding `<fc:source xmlns:fc="https://formai.tools/ns/formchem/1" type="application/x-formchem+json" encoding="base64">` |
| PNG | 72 to 600 dpi (300 by default), transparent or white, with a pHYs chunk giving the exact dpi | drawn | an uncompressed iTXt chunk with the keyword `application/x-formchem+json` |
| PDF | PDF 1.7, one page, vector | glyph outlines, plus an invisible text layer so the labels can be searched and copied | an embedded file `drawing.fchem.json` (`/AFRelationship /Source`), stored uncompressed |
| EPS | Level 2 EPSF-3.0 with a tight bounding box, vector | glyph outlines | `%FormChemSource:` comment lines of base64 |

The drawing inside a picture is a plain document.json (FORMAT.md) holding one page and only the exported objects, with `meta.embedded = { "scope": "page" | "selection" | "structure", "from": "<document id>" }`. Pictures placed in the drawing are drawn into the export but left out of the embedded drawing, because their bytes are not carried. File > Open reads `.svg`, `.png`, `.pdf` and `.eps` files that hold a drawing and opens it as a new drawing with the file name as its title; the same drawing pastes back from the clipboard. "Keep the editable drawing inside the file" in the export dialog turns it off.

Scope is Whole page (everything on the page, cropped to the drawing plus the margin, 6 pt by default), Selection (partly selected structures keep only the selected atoms and the bonds between them) or Each structure (one file per structure, named after the structure's name or the drawing's title and a number). Scale is a percent of real size: at 100 percent one point of the drawing is one point in the file. Gradients become their mean colour in PDF and EPS, and EPS has no transparency; a warning says so.

## 3D files (0.10.0)

Structure files with 3D coordinates are read by the 3D services (`backend/app/services/three_d/`), not by the formats table, because what they become is a 3D object or a conformer rather than a 2D drawing. The details are in [3D.md](3D.md).

| Format | Extensions | In | Out |
| --- | --- | --- | --- |
| PDB | `.pdb`, `.ent` | File > Open (a new drawing), File > Import and 3D > 3D Structure File... (into the open drawing), dropped on Home: one 3D object over the file kept byte for byte, cartoon for a protein, ligands as ball and stick, waters hidden, the primary ligand focused | the original file (Export 3D Structure on the model), or a structure's conformers as PDB with MODEL records |
| mmCIF | `.cif`, `.mmcif` | as PDB | the original file |
| SD file with 3D coordinates | `.sdf`, `.sd` | File > Open, File > Import, 3D > 3D Structure File...: one structure per record with a 2D layout and the record's coordinates as its conformer (method `file`) | Export 3D Structure: every conformer as a record with `FORMCHEM_ENERGY`, `FORMCHEM_METHOD` and `FORMCHEM_CONFORMER` data fields, every hydrogen written |
| Molfile with 3D coordinates | `.mol`, `.mdl` | as SD | Export 3D Structure: the shown conformer, V2000 (V3000 above 999 atoms), every hydrogen written |
| XYZ | `.xyz` | not read | Export 3D Structure: the shown conformer, or every conformer as frames |
| glTF binary | `.glb` | not read | 3D > Export 3D View as glTF: atoms and bonds of the 3D View as one mesh in element colours, 1 Å = 1 cm |

An SD or MOL file is read for 3D when its first record has z coordinates that are not all zero and the file holds at most 200 records; any other SD or MOL file goes through the 2D reader as before, and its 3D coordinates are flattened (`coordinates_flattened`). PDB and mmCIF files are read up to 64 MB. The PNG of the 3D View is a plain picture of the view, opaque or transparent, without the drawing inside.

Report items of 3D files:

| Code | Severity | Meaning |
| --- | --- | --- |
| `structure_3d` | info | the PDB or mmCIF model placed as a 3D object, with its atoms, chains, ligands and hidden waters |
| `conformers_kept` | info | the file's 3D coordinates kept as the conformers of its structures |
| `pdb_bad_lines`, `cif_bad_rows` | warn | ATOM or HETATM lines, or `atom_site` rows, with unreadable coordinates were skipped |
| `cif_asymmetric_unit` | warn | a small-molecule CIF read in its unit cell; symmetry mates are not generated |
| `flat_record` | warn | an SD record with 2D coordinates only; no conformer was kept |
| `hydrogens_placed` | warn | hydrogens missing from the file were placed from the geometry |
| `not_sanitised` | warn | a record with valence problems, read without sanitising |
| `record_failed` | error | a record could not be read and was skipped |

## Databases (0.11.0)

A structure database is one SQLite 3 file with the extension `.fcdb` (`application_id` `0x46434442`, format version 1, DELETE journal), defined table by table in [DATABASE.md](DATABASE.md); how to use it is in [DATABASES.md](DATABASES.md). File > Open, Home's Open and a drop on Home send an `.fcdb` to the database workspace, never to the drawing importer. Any SQLite browser reads it; its `records` view shows one readable row per compound. Each stored structure is kept as a V2000 molfile (V3000 when V2000 cannot hold it), with canonical SMILES, InChI, InChIKey, formula and masses beside it.

Database import and export use their own code (`backend/app/services/database/imports.py`, `exports.py`), not File > Import and Export, because they read and write records with fields rather than a drawing:

| Format | Extensions | Import | Export |
| --- | --- | --- | --- |
| SD file | `.sdf`, `.sd` (and `.gz`) | each record, V2000 or V3000; data items become columns, the title line a `name` column | the stored molfile with an empty title line and every field with one value as a data item under its label; V3000 when asked |
| RD file | `.rdf`, `.rd` | each molecule record with its data items | not written |
| SMILES file | `.smi`, `.smiles` | one structure per line, a name after a space or tab | `SMILES`, a tab and the registration number per line |
| CSV, TSV | `.csv`; `.tsv`, `.tab`, `.txt` | a header row; the structure column is found by its header (`smiles`, `canonical_smiles`, `isomeric_smiles`, `smiles_string`, `structure`, `inchi`, `std_inchi`, `standard_inchi`) or by 80 percent of the sampled values reading as SMILES or InChI | CSV only: `SMILES` (or `InChI`), `number` and the chosen fields by label |
| Molfile, InChI | `.mol`; `.inchi` | one structure each, or one per line | not written |
| FormChem drawing | `.fchem` | each structure (reactions are not imported) | not written |

Column types are detected for the mapping (text, integer, real, datetime). A bad record is skipped and listed in the import report with its number in the file (1-based) and a plain reason, RDKit's own words in brackets, for example "an atom has more bonds than its valence allows (RDKit: Explicit valence for atom # 0 C, 5, is greater than permitted)"; there are no report codes, because the report is per record, not per drawing. An SD export imported into a new database keeps every InChIKey and every scalar field value; structure, reaction, image and file fields are not exported.

A notebook entry exports as one HTML file (self-contained: the scheme as inline SVG, pictures as data URIs, print rules) or as JSON with `"format": "formchem-entry"`, `"format_version": 1`, the content, its SHA-256 hash and every version, so each hash can be recomputed; see [DATABASE.md](DATABASE.md).

## HELM and live structures (0.12.0)

HELM is not in the format table: it is read and written through its own dialog, command and routes, because it describes monomers rather than atoms and a structure goes back to HELM only when it reads back the same ([HELM.md](HELM.md)).

| Direction | How | What it takes or gives |
| --- | --- | --- |
| HELM in | Insert > Biopolymer from HELM..., `POST /api/helm/parse`, the agent tool `draw_from_helm` | HELM version 2 text: PEPTIDE, RNA and CHEM simple polymers, inline SMILES monomers, connections; the result is an ordinary fragment of atoms, laid out by FormChem's scored 2D layout |
| HELM out | Edit > Copy As > Copy as HELM, `POST /api/helm/from-structure` | HELM text for peptides and nucleic acids FormChem's 55 monomers cover, with their connections; copied only when it reads back to the same InChIKey, otherwise refused with the reason |

A live structure is a structure that other Form apps keep as a picture with the FormChem drawing inside ([LIVE-STRUCTURES.md](LIVE-STRUCTURES.md); the contract is [LIVE_STRUCTURES.md](LIVE_STRUCTURES.md)). Its pieces use the formats on this page:

| Piece | Format |
| --- | --- |
| `Library/items/[id].svg` | an SVG picture with the drawing inside, as in "Pictures and the drawing inside them" above (FormChem's subset fonts when the window drew it; an RDKit picture with the same `formchem-source` metadata when an agent added the item without a window) |
| `Library/items/[id].png` | a PNG 512 pixels wide with the drawing in its iTXt chunk |
| `Library/items/[id].mol` | a molfile (V2000, V3000 when needed), or an RXN file for a reaction |
| the live structure object | JSON with `"format": "formai-structure"`, `"format_version": 1`, the id, revision, name, SMILES, InChIKey, the SVG text, the molfile and the size in points |
| the clipboard | Copy as Live Structure: the object as `web application/x-formai-structure+json` (browsers allow custom types only with the `web ` prefix), `image/svg+xml`, `image/png`, `text/html` (an `img` with the SVG as a data URL and the object's base64 in `data-formai-structure`), `text/plain` (SMILES) and FormChem's own drawing |

Because the item SVG and PNG are pictures with the drawing inside, File > Open reads them and dropping them on the canvas inserts their drawing, like any FormChem picture. A drawing opened as a live structure saves to its library item; Save As writes an ordinary `.fchem`.

## Opening files from the system (0.13.0)

In the desktop app a file you double-click, open with FormChem or send to it while it runs opens as File > Open opens it: the same 30 extensions (`OPENABLE` in `src-tauri/src/main.rs`, `OPEN_EXTENSIONS` in `frontend/src/app/documents.ts`), the same import report, a drawing for structure and picture files, a drawing with the spectrum for JCAMP-DX, a drawing with the 3D object for PDB and mmCIF, and the database workspace for `.fcdb`. These types are registered with the system:

| Extension | Role | MIME type |
| --- | --- | --- |
| `.fchem` | Editor (FormChem's own) | `application/x-formchem` |
| `.fcdb` | Editor (FormChem's own) | `application/x-formchem-database` |
| `.mol`, `.sdf`, `.rxn` | Viewer, Alternate | `chemical/x-mdl-molfile`, `chemical/x-mdl-sdfile`, `chemical/x-mdl-rxnfile` |
| `.cdxml`, `.cdx` | Viewer, Alternate | `chemical/x-cdxml`, `chemical/x-cdx` |
| `.smi` | Viewer, Alternate | `chemical/x-daylight-smiles` |
| `.pdb`, `.cif`, `.mmcif` | Viewer, Alternate | `chemical/x-pdb`, `chemical/x-cif`, `chemical/x-mmcif` |
| `.jdx`, `.jcamp` | Viewer, Alternate | `chemical/x-jcamp-dx` |

Viewer with rank Alternate puts FormChem in Open With without taking the type from the program that owns it. On Linux the `.deb` and `.rpm` install a MIME package that recognises `.fchem` by its zip entry and `.fcdb` by its SQLite application id, so both are typed even without their extension. `.helm` is not registered: FormChem reads HELM notation, not HELM files. Document icons per platform are on the wiki's Desktop page.

## The parity pass (0.14.0)

- **Text encodings**: every text file is read with one decoder: a byte order mark (UTF-32, UTF-16), then UTF-16 without a mark (told by the zero bytes), then UTF-8, Windows-1252 and Latin-1, never with replacement marks. A molfile with an accented name read the same from nine encodings and line-ending variants. SD streaming, batch and database import still read UTF-8 with replacement marks.
- **FASTA** (`.fasta`, `.fa`, and pasted `>` records): protein, DNA and RNA records become HELM and are drawn as atoms, one structure per record, up to 300 residues and 20 records; B, J, O, U, X and Z are refused by name. The report says the records were drawn as atoms (`fasta_as_atoms`, information).
- **Abbreviations in molfiles**: labels are written as superatom (SUP) Sgroups in V2000, V3000, SD and RXN files and read back as labels when the Sgroup's atoms match the library entry of its label, so the chemistry cannot change; otherwise the atoms stay expanded (`abbreviations_kept`, `abbreviations_contracted`, information). OMe and Ph round-trip as labels through V2000, V3000 and CDXML. Polymer SRU Sgroups are still not read into brackets.
- **Text labels in molfiles** (0.19.1): a label with no structure (MeOH, Linker, Ar, X) is an `R` atom with the label as its alias in V2000 and as a one-atom superatom Sgroup in V3000, so every reader can open the file and no label turns into an element. An alias on a real atom of a file is kept beside its element. A singlet radical is written and read with the MDL code 1, a triplet with 3.
- **CDXML styling**: fonts and colours used by text runs go into the colour and font tables, label and caption fonts point at fonts that exist, free text runs keep font, size, face and colour, and atom and bond colours are written and read. A hand-written CDXML with bold Times, italic Arial, coloured text, a 7 pt subscript and coloured atoms and bonds kept every run and the SMILES through open, save, open. Binary CDX still goes through Indigo alone.
- **Query structures**: plain SMILES and CXSMILES of a structure with query features are refused everywhere (derived data, the convert route with 422, Copy), with `query_smiles_refused` naming the atoms and bonds.
- **Pictures**: Export Picture writes PNG from 72 to 1200 dpi, TIFF (LZW), JPEG (quality 90, white background), WebP and one-bit line art (PNG or TIFF), SVG with text as text or as outlines (no text elements, the drawing still inside), PDF/A-2b and EPS, with a transparent background by default. TIFF, JPEG and WebP cannot carry the drawing. PDF/A-2b leaves the editable drawing out, because PDF/A-2 allows only PDF/A attachments, and says so; it was checked with qpdf and pdfinfo, not veraPDF. WebKit cannot write WebP from a canvas, so WebP is refused in the macOS and Linux desktop apps with a message. Two SVG exports of the same drawing are byte for byte the same.
- **Print**: File > Print... opens a dialog with paper (the drawing's page, Letter or A4), scale (fit, 100 percent or custom), tiling with 10 pt overlap up to 64 sheets, crop marks, a preview and the page header and footer. It prints the current page.
- **Clipboard**: Copy adds a molfile (or RXN) flavour and the molfile inside the HTML picture as `data-molfile`; on paste a molfile flavour wins over plain SMILES text. Chromium drops the custom flavour, so there the molfile reaches other programs inside the HTML picture only.
- **Agents**: `export_helm` writes HELM, `isotope_pattern`, `standardise` and `balance_reaction` are typed tools (see [AGENTS.md](AGENTS.md)).

`POST /api/pictures/convert` also takes `"format": "pdfa"` (PDF/A-2b) and `"svg"` (the SVG with its text turned into outlines).

## Reports

Every reader and writer returns report items of one shape:

```json
{ "code": "enhanced_stereo_lost", "count": 2, "text": "2 enhanced stereo groups (AND, OR) are not stored in SMILES; the centres are written as plain stereo.",
  "severity": "warn", "atoms": ["a3", "a7"], "bonds": [], "objects": ["f1"] }
```

`code` is stable, so a program can act on it; `text` is a short English sentence; `count` is how many things the item covers; `atoms`, `bonds` and `objects` are present when known. Severity is `info` for routine changes, `warn` for real loss and `error` for a record or structure that failed. Items are merged by code and sorted error, warn, info, at most 200.

Import codes (File > Open, File > Import, paste, `POST /api/chem/parse`):

| Code | Severity | Meaning |
| --- | --- | --- |
| `record_failed` | error | a record could not be read and was skipped |
| `parse_failed` | error | part of the file could not be read |
| `structure_problem` | warn | valence or aromaticity problems, kept as drawn |
| `valence_fixed` | warn | atoms had their valence or hydrogen count adjusted |
| `stereo_unknown` | warn | stereocentres or double bonds of unknown configuration |
| `cannot_kekulise` | warn | aromatic systems that could not be kekulised |
| `unknown_label` | warn | labels that are not elements or known abbreviations |
| `sgroups_dropped` | warn | Sgroups (brackets, data or superatoms) that were not read |
| `unsupported_object` | warn | drawing objects of kinds FormChem does not read |
| `coordinates_generated` | info | structures without 2D coordinates got a layout |
| `coordinates_flattened` | info | 3D coordinates flattened to 2D |
| `rescaled` | info | a drawing scaled to the document's bond length |
| `styles_dropped` | info | fonts, colours and line breaks of text approximated |
| `abbreviations_expanded` | info | abbreviations read as their full structures |
| `inchi_normalised` | info | InChI normalised the tautomer or charges |
| `bond_length_changed`, `reaction_layout` | info | routine layout notes |
| `left_out` | warn | File > Import read only the first `limit` records; the count says how many were left out |
| `pages_left_out` | warn | File > Import inserted only the first page with content of a drawing |
| `pictures_left_out` | warn | pictures inside an embedded drawing could not be carried over |

Export codes (File > Export, Copy As, `GET /api/documents/{id}/export`, `POST /api/chem/export`):

| Code | Severity | Meaning |
| --- | --- | --- |
| `text_dropped`, `graphics_dropped` | warn | text, arrows, plus signs and other objects the format does not store |
| `enhanced_stereo_lost` | warn | AND and OR groups written as plain stereo |
| `query_lost` | warn | query features not stored |
| `rgroups_lost` | warn | R-group definitions not stored; R-group atoms written as any atoms |
| `data_dropped`, `maps_dropped` | warn | data fields or atom map numbers not stored |
| `labels_lost` | warn | generic labels (Ar, X, text on an atom) written as any atoms |
| `radicals_lost`, `singlets_lost` | warn | radicals not stored (CDX), or a singlet that reads back as a triplet |
| `special_bonds_lost` | warn | quadruple bonds written as triple, and dative, zero-order, hydrogen or ionic bonds written as the nearest kind the format has |
| `unknown_stereo_lost` | warn | wavy or crossed bonds written without their mark |
| `names_dropped`, `styles_dropped` | info | structure names or styles not stored |
| `reactions_dropped` | warn | reaction steps written as separate structures |
| `steps_dropped` | warn | RXN holds one step; the others are not written |
| `structures_dropped` | warn | structures outside the reaction are not written to RXN |
| `conditions_dropped` | warn | reaction SMILES has no place for the conditions text |
| `query_refused` | warn | a query structure cannot be written as SMILES |
| `components_split` | warn | a salt or mixture written to CDXML reads back as one structure per part |
| `arrow_straightened` | warn | a curved arrow written straight to CDXML or CDX |
| `coordinates_dropped` | info | the format keeps no coordinates; a layout is made on reading |
| `molfile_merged` | info | several structures written as one molfile; use SD to keep them apart |
| `v3000` | info | written as V3000, and why |
| `tautomer_normalised` | info | InChI may give back a different tautomer |
| `inchi_unavailable`, `inchi_failed`, `inchi_warning` | warn, error, warn | the InChI library could not write a structure, or warned |
| `smarts_any_atom`, `smarts_bond_simplified`, `smarts_chirality`, `smarts_opaque`, `smarts_rgroups`, `smarts_stereo_groups` | warn | what SMARTS could not express exactly |
| `report_truncated` | info | the report was too long for the response header; ask with `as=json` |

The window shows warn and error items after an export, and after opening a file from another program it shows a short note with a Details panel listing every item; the file on disk is never changed. The report of an opened file is kept in `meta.imported.report` until the drawing is saved as `.fchem`.

## HTTP API

Every POST needs the window key header (`x-formchem-window-key`), like every other POST in the engine; GETs do not.

### GET /api/formats

```json
{ "formats": [ { "id": "molfile", "name": "MDL molfile", "extensions": [".mol", ".mdl"], "mime": "chemical/x-mdl-molfile",
                 "read": true, "write": true, "binary": false, "multi": false, "reactions": false,
                 "scopes": ["document", "page", "selection", "fragments"],
                 "options": { "version": ["auto", "v2000", "v3000"] },
                 "loses": [ { "code": "text", "text": "Text and captions" } ],
                 "loses_v2000": [ { "code": "enhanced_stereo", "text": "Enhanced stereo groups (AND, OR, ABS)" } ] } ],
  "features": { "text": "Text and captions" }, "engine": "rdkit 2025.09.3" }
```

### GET /api/documents/{id}/export

Query: `format` (an id or alias), `scope` (`page` by default, `selection` or `document`), `page` (a page id; default the first page), `ids` (comma-separated object ids for `selection`; groups are expanded and atom ids are refused with a 422 naming the id), `options` (URL-encoded JSON such as `{"version":"v3000"}` or `{"coords":true}`) and `as` (`bytes` by default, or `json`).

- `as=bytes` answers the file body with `Content-Type` set to the format's mime (`; charset=utf-8` for text), `Content-Disposition: attachment` with `filename` and `filename*`, and `X-FormChem-Filename` (URL-encoded), `X-FormChem-Format` (the format actually written, so a molfile that switched says `molfile3000`) and `X-FormChem-Report` (URL-encoded JSON list, at most 8 KB, else one `report_truncated` item), all listed in `Access-Control-Expose-Headers`.
- `as=json` answers `{ "format", "filename", "mime", "binary", "text" | null, "base64" | null, "report": [...] }`.
- The suggested filename is the structure's name when the scope holds exactly one named structure, else the drawing's title, made safe, plus the format's first extension.
- Errors: 404 for an unknown document; 422 `{ "detail": { "message", "report" } }` for an unknown format or scope, nothing to write, a query written as plain SMILES, or Indigo refusing (CDX of a query).

### POST /api/chem/export

```json
{ "format": "sdf", "fragments": [ { "kind": "fragment", "atoms": {}, "bonds": {} } ], "objects": {}, "reactions": [],
  "expansions": {}, "options": {}, "name": "Aspirin" }
```

`fragments` is a list or a map by id, validated like `/api/chem/convert`; `objects` (arrows, plus signs, text) and `reactions` (page reaction records) are optional. The answer is the `as=json` shape above.

### POST /api/chem/parse

Body `text` and an optional `format`, `bond_length` and `origin`, as before 0.7.0, or `base64` instead of `text` for binary data: CDX is recognised by its `VjCD0100` signature when no format is given. New format ids are `rdf` and `smarts`. The answer gains `report` (import report items), `reactions` (every step when there is more than one) and `objects` (arrows, plus signs and text read from CDXML or CDX).

### POST /api/documents/open and /api/documents/upload

As before, plus `report` when the file was imported from another format; `warnings` (strings) stays and holds the report texts. Both also open `.svg`, `.png`, `.pdf` and `.eps` pictures that carry a FormChem drawing, and refuse one that does not with a 400 whose message says it "has no FormChem drawing inside".

### POST /api/documents/import

Reads a file for File > Import without opening it as a drawing: nothing is added to the open drawings, the recent list or the Imports folder.

```json
{ "path": "/Users/me/data/three.sdf", "bond_length": 14.4, "limit": 50 }
```

Send JSON with an absolute `path`, or a multipart field `file` with `?bond_length=&limit=` in the query. `bond_length` (1 to 500) is the target drawing's, so the structures arrive at its size; `limit` (1 to 1000, default 50) caps the records read. The answer is `{ "name", "format", "document", "media", "keep_style", "structures", "report", "warnings" }`: `document` is a document.json holding the structures laid out as a table, `media` the bytes of placed pictures of a `.fchem` file as data URLs, and `keep_style` says whether the window should keep the file's look (FormChem drawings and pictures) or use the target's (chemistry files). Chemistry files, `.fchem` files and pictures that carry a drawing are accepted, up to 50 MB; a relative or missing path is a 400. The window inserts the document through the clipboard's paste plan, as one undo step per file.

### POST /api/files/write

The desktop window shows the native save dialog and asks the engine to write the file, because the window cannot.

```json
{ "path": "/Users/me/Desktop/Aspirin.svg", "text": "<svg ...>", "picked": true }
```

Send `text` (written as UTF-8) or `base64`. The answer is `{ "path", "bytes" }`. The engine refuses a relative path, a folder that does not exist, a folder as the target, a file over 200 MB, an extension outside its list (pictures `.svg`, `.svgz`, `.png`, `.pdf`, `.eps`, `.ps`; chemistry `.mol`, `.mdl`, `.sdf`, `.sd`, `.rxn`, `.rdf`, `.rd`, `.smi`, `.smiles`, `.cxsmi`, `.cxsmiles`, `.sma`, `.smarts`, `.inchi`, `.key`, `.cml`, `.cdxml`, `.cdx`, `.helm`, `.xyz`, `.mol2`, `.pdb`; data `.txt`, `.csv`, `.tsv`, `.json`, `.jdx`, `.dx`), and any path outside the home folder unless `picked` is true, which the window sends only for a path the person chose in a save dialog. `.fchem` files go through the drawing's own save path. The write is atomic and replaces a file that is there; with `"exists": "number"` the new file takes a free name instead (`Aspirin (2).svg`), and `path` in the answer says which. Agents on `/mcp` do not hold the window key and cannot call it.

### POST /api/files/taken

`{ "paths": ["/Users/me/out/A.svg", "/Users/me/out/B.svg"], "picked": true }` answers `{ "taken": [...] }` with the paths that exist already. The window asks it before it writes several files into a folder. The rules for a path are those of `/api/files/write`.

### Pictures

- `GET /api/pictures/capabilities` answers `{ "formats": ["eps", "pdf"], "fonts": true }`; `fonts` is false when fontTools is missing.
- `POST /api/pictures/fonts` with `{ "faces": [ { "family": "Arimo", "bold": false, "italic": false, "text": "OHN" } ] }` answers WOFF subsets as base64 and lists the faces it could not find in `missing`.
- `POST /api/pictures/convert` with `{ "format": "pdf" | "eps", "svg": "<svg ...>", "source": "<document json>" | null, "title": "..." }` answers `{ "base64", "mime", "warnings" }`.

## The window

- **File > Open** reads every format above, pictures that carry a drawing and `.fchem`. A file from another program opens as a new, unsaved drawing, with the import report.
- **File > Import...** brings the structures, reactions and objects of one or more files (chemistry files, `.fchem` drawings and pictures that carry a drawing) into the drawing that is open, in free space to the right of or below what is there, selected, as one undo step per file, with the import report. An SD file brings at most 50 structures, laid out in a table, and the report says how many were left out; File > Open reads the whole file. Agents pass `path`.
- **File > Export** has Export Picture... (the dialog: format, scope, resolution, background, scale, margin and "Keep the editable drawing inside the file", remembered between exports), Export as PNG..., SVG..., PDF..., EPS..., CDXML..., Molfile... and SMILES..., and Print.... In the desktop app each one shows the native save dialog (Each structure asks for a folder, and when files with these names are there already it asks whether to replace them or keep both; Cancel writes nothing); in a browser it downloads.
- **Edit > Copy As** writes SMILES, CXSMILES, Molfile, InChI, InChIKey, SMARTS, SVG, PNG or CDXML to the clipboard, and **Paste** reads every text format above. The clipboard is described in the wiki page Clipboard.
- Agents run the same through `run_command`: `export-png`, `export-svg`, `export-pdf`, `export-eps`, `export-picture`, `export-cdxml`, `export-mol`, `export-smiles`, `print`, the `copy-*` commands and `paste-special`.

## Round trips

A corpus of fourteen drawings (benzene, aspirin, caffeine, L-alanine, Taxol, sodium acetate, tetramethylammonium, chloroform-d, an AND group pair, an atom-list query, a Markush scaffold with two R1 members, an esterification with a conditions text, a two-step oxidation scheme, and a drawing with text, a curved arrow and a plus sign) was exported to every format and read back, comparing atoms and bonds, stereo and CIP labels, enhanced stereo, charges, isotopes, queries, R-groups, names, data, text, arrows and steps. "ok" means nothing was lost; every loss is named by a report item (code in brackets).

| Drawing | molfile | sdf | rdf | smiles | cxsmiles | smarts | inchi | cml | cdxml, cdx |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| benzene, aspirin, caffeine, L-alanine, charged, isotope, Taxol | ok | ok | ok | ok (coordinates_dropped) | ok | ok | names (names_dropped) | ok | names |
| sodium acetate | ok | ok | ok | ok | ok | ok | names | ok | one structure per ion (components_split), names |
| AND group | ok (V3000) | ok | ok | groups lost (enhanced_stereo_lost) | ok | groups lost (smarts_stereo_groups) | groups lost | groups lost | names |
| atom-list query | ok (V3000) | ok | ok | refused (query_refused) | refused | ok | refused (inchi_unavailable) | query lost (query_lost) | CDXML names; CDX refused by Indigo |
| Markush R1 | ok (V3000) | ok | ok | R-groups lost (rgroups_lost) | R-groups lost | R as any atom (smarts_rgroups) | refused for the scaffold | R-groups lost | members lost |
| esterification with conditions | merged, arrow and text lost | reaction and text lost | ok | conditions lost (conditions_dropped) | conditions lost | reaction and text lost | reaction and text lost | ok | ok |
| two-step scheme | merged (molfile_merged) | steps lost (reactions_dropped) | ok | ok | ok | steps lost | steps lost | ok | ok |
| text, curved arrow, plus | text and graphics lost (text_dropped, graphics_dropped) | same | same | same | same | same | same | same | arrow written straight (arrow_straightened) |

RXN keeps the esterification whole and the first step of the scheme (steps_dropped); it refuses drawings without a reaction. Pictures were checked separately: Taxol and the esterification exported as SVG, PNG, PDF and EPS reopen with the same object, atom and bond ids, no coordinate change, the same wedges and the same reaction steps.

Timings on a two-core Linux machine: the whole corpus to every format and back in about 3 s; Taxol from SMILES, CXSMILES or InChI in about 0.13 s each; 10,000 SD records to SMILES through the stream reader in 0.73 s, against about 11 s through the drawing reader, which is why batch work uses the stream reader (see CLI.md).

## Known limits

- CDXML and CDX go through Indigo, which does not carry colours, fonts (it writes Arial and Times), the bond length (it writes 30), line breaks in text (read back as spaces), curved arrows (written straight), shapes, brackets, tables, TLC plates and images, structure names and data, or R-group members on reading. Query structures cannot be written as CDX. Only files written by Indigo were tested, not files from the program that made the format.
- Enhanced stereo is lost in CML, SMILES, InChI and SMARTS, conditions in SMILES, and every step after the first in RXN: these are limits of the formats. Abbreviations are written as their full structures in every format but `.fchem`, the molfile family and CDXML (0.14.0). Axial chirality (M and P, 0.14.0) has no notation in SMILES, InChI or V2000 and FormChem writes none to V3000 or CXSMILES; an information note says so.
- Export works on one page at a time; there is no single export of every page. EMF is not written.
- From 0.9.0 a chemical name pasted as text opens Structure from Name with its structure (see [NAMES.md](NAMES.md)); a name the engine cannot read still becomes a text object. JCAMP-DX spectra (`.jdx`, `.dx`, `.jcamp`) open and import as spectrum objects, not structures; they are described in [SPECTRA.md](SPECTRA.md). From 0.10.0 PDB and mmCIF files open as 3D objects and 3D SD and MOL files keep their coordinates as conformers (above, and [3D.md](3D.md)); XYZ and glTF are written, not read, and mmCIF is written back only as the original file. From 0.11.0 `.fcdb` files open as databases, and database import and export (above) read and write records with fields, not drawings. From 0.12.0 HELM is read and written only through its dialog, Copy as HELM and its routes (there is no `.helm` file type and no HELM in `./formchem convert`), and the molfile flavour of Copy as Live Structure is dropped by browsers.
- EPS was checked by reopening its drawing, not by drawing it in a PostScript viewer.
- In the desktop app the engine writes where the window says the person chose; it cannot prove a save dialog produced the path, and relies on the window key and its list of extensions.
