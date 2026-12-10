# FormChem live structures and the shared structure library

The contract between FormChem and the other Form apps (from 0.12.0): the shared structure library on disk, the live structure object that a sibling app stores in its own document, the clipboard flavour that carries it, and the ways a sibling asks FormChem to edit one. FormChem implements this file in `backend/app/services/live_structures.py` and `frontend/src/app/live-structures.ts`. Sibling apps read it; FormChem never edits another app's repository or files other than the ones named here.

## Contents

- The shared library folder
- library.json
- The live structure object
- The clipboard flavour
- Editing from a sibling app
- Updates back to the sibling
- Without FormChem
- Routes
- Versioning

## The shared library folder

`FORMCHEM_DATA_DIR/Library/` (by default `~/formchem/Library/`). It is plain files so any Form app can read it without FormChem running:

```
Library/
  library.json          the index (below)
  items/[id].svg        the picture, an SVG with the FormChem source embedded (FORMATS.md, embedded drawings)
  items/[id].mol        the structure as a molfile (V2000, V3000 when needed); an RXN file for a reaction
  items/[id].png        a 512 pixel wide PNG with the source embedded, for apps that cannot place SVG
```

Only FormChem writes the folder. Every write goes to a temporary file in the same folder and is renamed into place, `library.json` last, so a reader never sees half a file. Readers must ignore items whose files are missing.

## library.json

```json
{ "format": "formai-structure-library", "format_version": 1, "updated": "2026-12-05T18:00:00.000Z",
  "items": [
    { "id": "s4k2m9x0qa", "name": "Aspirin", "kinds": ["favourite", "live"], "kind": "structure",
      "smiles": "CC(=O)Oc1ccccc1C(=O)O", "inchikey": "BSYNRYMUTXBXSQ-UHFFFAOYSA-N",
      "formula": "C9H8O4", "mw": 180.159, "rev": 3,
      "svg": "items/s4k2m9x0qa.svg", "mol": "items/s4k2m9x0qa.mol", "png": "items/s4k2m9x0qa.png",
      "width": 171.2, "height": 134.0,
      "created": "2026-12-05T17:40:00.000Z", "modified": "2026-12-05T18:00:00.000Z",
      "tags": [] } ] }
```

- `id` is `s` plus 10 characters `[a-z0-9]`, never reused.
- `kinds` is any of `favourite` (starred by the person), `recent` (copied or inserted lately; FormChem keeps the newest 50), `template` (saved by the person as a template), `live` (placed in a sibling document as a live structure). An item with no kinds left is deleted with its files.
- `kind` is `structure` or `reaction`.
- `rev` starts at 1 and rises by one on every change to the picture or the structure.
- `width` and `height` are the picture's size in points.
- Times are ISO 8601 UTC, as in FORMAT.md.

## The live structure object

A sibling app keeps this JSON object inside its own document, so the document stays self-contained when it moves to another computer:

```json
{ "format": "formai-structure", "format_version": 1,
  "id": "s4k2m9x0qa", "rev": 3, "app": "formchem",
  "name": "Aspirin", "kind": "structure",
  "smiles": "CC(=O)Oc1ccccc1C(=O)O", "inchikey": "BSYNRYMUTXBXSQ-UHFFFAOYSA-N",
  "svg": "<svg ...>...</svg>", "molfile": "...", "width": 171.2, "height": 134.0 }
```

The sibling draws `svg` as the picture. The SVG carries the full FormChem drawing, so the structure is never lost even if the library item is gone.

## The clipboard flavour

Edit > Copy As > Copy as Live Structure puts on the clipboard:

- `application/x-formai-structure+json`: the live structure object above. A browser window writes it as `web application/x-formai-structure+json`, because browsers accept custom types only with the `web ` prefix; the object is always also inside the HTML flavour as a `data-formai-structure` attribute holding the base64 of the JSON on the `img` element;
- `image/svg+xml` and `image/png`: the picture with the embedded source;
- `text/html`: an `img` element with the SVG as a data URL;
- `chemical/x-mdl-molfile` and `text/plain`: the molfile and the SMILES, as for an ordinary copy. Browsers refuse `chemical/x-mdl-molfile`, so from a browser window only the SMILES arrives; read the molfile from the object.

Copying a live structure adds the item to the library with the `live` and `recent` kinds. Dragging a structure out of FormChem does not carry these flavours yet (0.12.0).

## Editing from a sibling app

A sibling asks FormChem to edit a live structure in any of these ways, in this order of preference:

1. The deep link `formai://formchem/edit?id=[id]&from=[App]` (the desktop app registers the `formai` scheme and handles its `formchem` host; `from` is optional).
2. The command line `formchem edit-live [id]`, or `formchem edit-live --object [file]` with the JSON object in a file, each with an optional `--from [App]`.
3. Opening `items/[id].svg` with FormChem (any embedded-source picture opens as an editable drawing).

When the library has no item with that id (the document came from another computer), FormChem creates it from the object's embedded source, keeping the id and rev.

FormChem opens the structure in a drawing marked as a live structure (the title bar names the sibling and shows "Live structure"). Saving that drawing (Cmd or Ctrl+S) does not ask for a path: it writes the library item's SVG, PNG and molfile, raises `rev`, and updates `library.json`. Save As makes an ordinary `.fchem` copy and leaves the live link alone.

## Updates back to the sibling

A sibling that is running watches `items/[id].svg` for the ids its open documents hold and, when the file's `rev` in `library.json` is higher than its own, replaces its object with the new picture, molfile, SMILES and rev (within 2 seconds of the save). A sibling that is not running compares revs the next time it opens the document. FormChem also broadcasts `{"t": "live-structure", "id", "rev"}` on its live WebSocket for in-app extensions.

## Without FormChem

A sibling that finds no FormChem still shows the picture, and offers to save the object's `molfile` as a `.mol` file.

## Routes

| Method and path | Body | Answer |
| --- | --- | --- |
| `GET /api/structures` | `kind?` | `library.json` |
| `POST /api/structures` | `{source: document, name?, kinds, svg?, png?, width?, height?, tags?}` (the window sends the pictures it drew; without them the engine draws them) | the item |
| `PATCH /api/structures/{id}` | `{name?, kinds?, tags?, used?}` | the item |
| `DELETE /api/structures/{id}` | | `{deleted: id}` |
| `GET /api/structures/{id}/object` | | the live structure object |
| `POST /api/structures/open` | `{id}` or `{object}`, `from?` | `{doc, id, rev, from, name}`: the drawing opened for editing (an item already open is brought forward) |
| `POST /api/structures/{id}/save` | `{doc, svg?, png?, width?, height?}` | the item with its new rev |
| `GET /api/structures/links` | | `{links}`: the open live drawings |
| `GET /api/structures/{id}/picture.svg`, `picture.png` | | the item's picture, for tiles |

The routes need the window key. The agent key (`Authorization: Bearer`, from the `agent-token` file the engine writes at each start) may read them with GET and change nothing; agents add items with the `library_add` tool, which asks the person. The picture route takes a signed address from the window, because an `img` element cannot send headers. Items in `library.json` written by FormChem also carry `method` (how formula and mass were computed) and `used` (the last copy, insert or adoption, which orders `recent`). Agent tools `library_list`, `library_add` and `live_structure_object` use the same service.

## Versioning

`format_version` 1 from 0.12.0 for both `library.json` and the object. A reader seeing a higher version reads the fields it knows and leaves the rest; a writer never drops fields it does not know.
