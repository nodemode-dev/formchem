---
name: formats-and-export
description: "FormChem's exchange layer from 0.7.0: the formats table (formats.py), report items (report.py), the readers (io.py, cdxio.py through Indigo's KET JSON, rdfio.py, cml.py) and writers (writers.py), the export, parse, import and file write routes, picture export (picture.ts offscreen, PNG rasterising, the engine's own PDF and EPS writer with fontTools), the drawing embedded in SVG, PNG, PDF and EPS, the shared save path, print, the import report and File > Import. Use when a file opens wrong or loses something, an export report is missing or wrong, a format is added, a picture export looks different from the canvas, a picture will not reopen as a drawing, saving fails in the desktop app, or File > Import places or limits files wrongly."
---

# Formats and export

## Purpose

Move drawings in and out of FormChem without losing anything silently. Every reader and writer says what it changed or left out with a report item, every picture carries the drawing so it opens again, and the desktop shell saves through one guarded path. `docs/FORMATS.md` in the repository is the public description; this file is the developer's map.

## File map

| Path | Role |
| --- | --- |
| `backend/app/services/chem/formats.py` | `TABLE` (one record per format: id, name, extensions, mime, read, write, binary, multi, reactions, options, `loses`, `loses_v2000`), `FEATURES`, `ALIASES`, `get`, `by_extension`, `loses`, `describe` (served by `GET /api/formats`) |
| `chem/report.py` | `item(code, count, text, severity, atoms, bonds, objects)`, `collect` (merge by code, drop `INTERNAL`, sort error, warn, info, cap 200), `SEVERITY`, `TEXTS` |
| `chem/io.py` | `read_text`, `read_file`, `read_bytes` returning `ParseResult` (fragments, objects, reaction, reactions, warnings, report); `MAX_RECORDS = 1000` for documents; CDX sniffed by `VjCD0100` |
| `chem/writers.py` | `export_document(doc, fmt, scope, page, ids_, options)`, `export_fragments(...)`, `Exported`, `ExportError`; `LOSS_CODES`, `LOSS_TEXTS`, `note_annotations`; molfile V3000 switching |
| `chem/cdxio.py`, `chem/rdfio.py`, `chem/cml.py` | CDXML and CDX through Indigo 1.49 and its KET document; RD files; CML in the dialect the reader accepts |
| `backend/app/services/embedded_source.py` | `extract`, `from_svg`, `from_png`, `from_pdf`, `from_eps`, `open_picture`; `MIME = "application/x-formchem+json"` |
| `backend/app/services/pictures/` | `fonts.py` (fontTools subsets, Arimo instanced to 400 and 700, glyph outlines), `svgdraw.py` (export SVG to a display list), `pdf.py`, `eps.py` |
| `backend/app/services/importers.py` | `import_file` (File > Open) and `read_for_insert`, `grid`, `_left_out` (File > Import) |
| `backend/app/routers/chem.py`, `routers/documents.py`, `routers/files.py`, `routers/pictures.py` | `GET /api/formats`, `POST /api/chem/export`, `POST /api/chem/parse` (text or base64); `GET /api/documents/{id}/export`, `POST /api/documents/import`, open and upload; `POST /api/files/write`; `/api/pictures/capabilities`, `fonts`, `convert` |
| `frontend/src/app/picture.ts` | `pictureSvg` (fresh renderer on a hidden stage, content layers only), `picturePng`, `pngSize` |
| `frontend/src/app/embedded-source.ts` | `subsetDocument`, `sourceText`, `embedInSvg`, `embedInPng`, `extractSource` |
| `frontend/src/app/save-file.ts` | `saveFile`, `saveFiles`: native dialog plus `/api/files/write` in the shell, a Blob download in a browser |
| `frontend/src/app/export-commands.ts`, `ui/export-dialog.ts`, `app/print.ts`, `styles/print.css` | File > Export commands and dialog, Print |
| `frontend/src/ui/import-report.ts`, `app/import-files.ts` | The import report toast and panel; File > Import through the clipboard's paste plan and `freeSpot` |

## Rules

- **One table.** A format's capabilities and losses live in `formats.TABLE` only. The window's "will lose" list and the writers' report both read it; never hard-code a format list in the window.
- **Report, never hide.** Every loss or change on reading or writing is a report item with a stable code, a count, a sentence and a severity (`info` routine, `warn` loss, `error` failure). A new code gets a `SEVERITY` entry when it is not `warn`, a row in `docs/FORMATS.md`, and an i18n key for its sentence as the window renders it.
- **Pictures come from the model.** `pictureSvg` renders the document subset with a fresh renderer off screen. Never read the live canvas, its computed style or `data-page-dark`: the dark page filter, the selection, the grid and valence warnings must never reach an export.
- **The embedded drawing is a plain document.json** with one page, the exported objects and `meta.embedded`, under `application/x-formchem+json`, the same payload the clipboard carries. Image bytes are not carried. Readers in both languages must find it: SVG metadata (base64), PNG iTXt (uncompressed), PDF `/EmbeddedFile` stored uncompressed, EPS `%FormChemSource:` lines.
- **Writing files from the shell** goes through `saveFile` and `POST /api/files/write`: window key, absolute path, existing folder, an extension from `SUFFIXES`, atomic write, 200 MB; outside the home folder only with `picked: true` from a dialog. `.fchem` stays on the store's save path. Never add a route that writes where an agent on `/mcp` could point it.
- **Indigo is a bridge, not a source.** CDXML and CDX go through Indigo's KET JSON; FormChem's code, names and samples come from public specifications only (`clean-room`). Do not test against files made by the commercial program unless the owner supplies them.
- **Freeze both paths.** fontTools loads table modules by tag, so `--collect-submodules fontTools` must be in `setup/freeze_backend`, its `.bat` twin and `build_app`'s own freeze. Without fontTools, `/api/pictures/capabilities` says `fonts: false` and PDF and EPS lose their text.
- **Documents read at most 1000 records**, File > Import 50 by default; batch work uses the stream reader (`command-line`).
- **One picture path (0.14.0).** Every picture goes through `fe/app/picture.ts` `pictureFile`; TIFF (FormChem's own LZW writer), one-bit PNG and the JPEG density patch live in `picture-raster.ts`, so no encoder dependency is added. SVG, PNG, PDF and EPS keep the drawing; TIFF, JPEG, WebP and PDF/A-2b cannot (PDF/A-2 allows only PDF/A attachments). SVG outlines (`services/pictures/svgout.outline_text`) work on the SVG text itself, so the rest stays byte for byte; WebKit cannot encode WebP, so it is refused there. Export Picture starts from Preferences > Files every time and keeps its height for every format. Full-page pictures and print draw the page header and footer (`PictureOptions.furniture`).
- **Print is a dialog (0.14.0).** `app/print.ts` `PrintDialog` and `printLayout`: paper, scale, tiling with 10 pt overlap up to 64 sheets, crop marks, a preview whose sheet nodes are reused, never rebuilt. One page at a time (PARITY A-13.4).
- **Reading and round trips (0.14.0).** `io._decode` is the one text decoder (BOMs, BOM-less UTF-16, UTF-8, Windows-1252, Latin-1; never replacement marks); FASTA becomes HELM and then atoms (`io._read_fasta`, 300 residues, 20 records); abbreviations are written as SUP Sgroups and read back as labels only when the atoms canonicalise to the library entry; CDXML styling is added after Indigo by `cdxio._restyle` (fonts, sizes, faces, colours, atom and bond colours; binary CDX untouched). Copy adds a molfile flavour and `data-molfile` in the HTML (`clip-system.ts`). Reasons: `backend/HASHOUT_LOG.md` 320 to 324, `frontend/HASHOUT_LOG.md` 339 to 342.

## Adding a format

1. Add its record to `formats.TABLE` (and an alias if people type it), with every feature it cannot hold in `loses`.
2. Write the reader in `io.py` (or its own module) returning a `ParseResult` with report items, and the writer in `writers.py` that counts what it leaves out from the scope.
3. Add the extension to `OPEN_EXTENSIONS` (app/documents.ts), `STRUCTURE_ACCEPT` (ui/home.ts), `importers.FORMATS` and, if the desktop may save it, `files.SUFFIXES`.
4. Round-trip a corpus outside the repository (benzene, Taxol, an AND group, an atom-list query, a Markush scaffold, a two-step scheme, text and a curved arrow): export, read back, compare canonical and isomeric SMILES, CIP labels and CXSMILES; every difference must be named by a report item.
5. Update `docs/FORMATS.md` and the HASHOUT log.

## Gate

- [ ] The round trip above names every loss; nothing differs silently.
- [ ] An SVG, PNG, PDF and EPS export of Taxol reopens through File > Open with the same atom ids and coordinates; dark page on and off give byte-identical SVG and PNG.
- [ ] `qpdf --check` (or pypdf) reads the PDF and its attachment; `pdftotext` finds the labels.
- [ ] `backend/venv/bin/python setup/notices.py --check` passes after any dependency change.
