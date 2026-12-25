# Live structures and the structure library

How to put a FormChem structure into another Form app so it stays editable, how the shared structure library works, and what changes when a file you have open changes on disk, from 0.12.0. The second half is for people who build a sibling app: what to read in [LIVE_STRUCTURES.md](LIVE_STRUCTURES.md), the contract, which wins over this page.

## Contents

- What a live structure is
- Copying a live structure
- The Structure Library
- Editing a live structure again
- Pasting and dropping into FormChem
- When a file changes outside FormChem
- Agents and the command line
- For sibling app authors
- Limits
- Where the code lives

## What a live structure is

A live structure is a picture of a structure that carries the whole FormChem drawing inside it, plus an id in the shared structure library. A Form app such as FormDeck, FormTxt or form.md shows the picture like any other; when you want to change the structure, FormChem opens it as a drawing, and saving writes a new picture with a higher revision number, which the sibling app picks up. The drawing travels inside the sibling's document, so the structure is never lost, even on a computer where the library has never seen it.

## Copying a live structure

Select a structure (or nothing, for the whole page) and choose Edit > Copy As > Copy as Live Structure. FormChem:

1. adds the structure to the library with the Live and Recent kinds and gives it an id such as `s7jkf0w3t10`;
2. draws its picture as SVG and as a 512 pixel wide PNG, both with the FormChem drawing inside;
3. puts on the clipboard the picture, an HTML picture carrying the live structure object, the SMILES as text and FormChem's own drawing.

The toast says "Copied [name] as a live structure". Paste into the sibling app as you would paste a picture. Pasting back into FormChem gives the editable structure.

## The Structure Library

Window > Structure Library... opens the library in four tabs:

| Tab | What is in it |
| --- | --- |
| Favourites | Structures you starred with Structure > Star Structure |
| Recent | Structures you copied as live structures or inserted from the library; the newest 50 are kept |
| Templates | Structures you saved with File > Save as Template to Library... (FormChem asks for a name) |
| Live | Structures placed in another Form app as live structures |

The search box matches the name, formula, SMILES and tags. Pick a tile and choose Insert (place it on the page), Open (open it in its own drawing), Copy as Live Structure, Unstar or Delete (the Delete key works too). Starring a structure that is already in the library adds the Favourites kind to that item instead of making a second one; an item that loses its last kind is removed with its files. Each tile names the item's formula and average mass with the method that computed them.

The library is plain files in FormChem's data folder, so it lives on your computer only:

```
~/formchem/Library/
  library.json          the list of items
  items/[id].svg        the picture with the drawing inside
  items/[id].png        the same picture as PNG
  items/[id].mol        the structure as a molfile (an RXN file for a reaction)
```

(`FORMCHEM_DATA_DIR/Library/` when you set `FORMCHEM_DATA_DIR`.) It is a different file from `~/formchem/library.json`, which lists your recent drawings and databases.

## Editing a live structure again

A sibling app asks FormChem to edit a live structure in one of three ways: the link `formai://formchem/edit?id=[id]` (the desktop app registers the `formai` scheme), the command `./formchem edit-live [id]`, or opening the item's SVG file. FormChem opens the structure in a new drawing. Beside the title it shows "Live structure from [app]"; the tooltip names the item and its revision.

- Save (`Mod+S`) asks for no path. It writes the item's picture and molfile, raises its revision by one and says "Saved [name] as live structure revision [n]". The sibling app shows the new picture.
- Closing the drawing with unsaved changes and choosing Save saves the item the same way.
- Save As makes an ordinary `.fchem` copy; the live link stays with the drawing you had open.
- Asking for a structure that is already open brings that drawing to the front.
- A live structure that came from another computer is added to your library with its own id and revision. A copy with a lower revision than your library's never overwrites your newer edit.

## Pasting and dropping into FormChem

- Paste a live structure, or a FormChem picture copied from any app, and the drawing inside is inserted.
- Drop a FormChem picture (SVG or PNG file), a live structure or an HTML picture from a browser onto the canvas, and it is inserted where you dropped it. Hold Alt while dropping, or drop with no drawing open, to open it as a drawing of its own.
- A picture without a FormChem drawing inside is refused with "[file] has no FormChem drawing inside."

## When a file changes outside FormChem

FormChem checks the files of your open drawings once a second. When one changes on disk (another program saved it, or a sync service brought a new copy), a bar appears over the canvas: "[name] changed on disk outside FormChem." Choose:

- Reload: the file on disk replaces the drawing, as one step you can undo. If you had unsaved changes the bar says that Reload discards them.
- Keep Mine: your version stays and is marked unsaved, so the next save writes over the outside change. FormChem keeps a copy of the other version in `Versions`.

Saving without answering the bar asks first: Save Anyway writes over the file and keeps a copy of the other version in `Versions`, Reload shows the other version, and Save As writes yours to another file.

When the file was moved or deleted the bar says so and Reload is off. FormChem's own saves never show the bar, and the canvas does not move when the bar appears.

## Agents and the command line

- `./formchem edit-live ID`, `./formchem edit-live --object FILE` and `--from APP` open a live structure in the running FormChem; see [CLI.md](CLI.md).
- Agents use `library_list`, `library_add` (asks you the first time) and `live_structure_object`; see [AGENTS.md](AGENTS.md).

## For sibling app authors

Read [LIVE_STRUCTURES.md](LIVE_STRUCTURES.md) in this order:

1. "The live structure object": the JSON your app stores in its own document. Draw `svg` as the picture; keep the whole object, because its SVG carries the FormChem drawing.
2. "The clipboard flavour": what Copy as Live Structure puts on the clipboard. In a browser window the object is on the clipboard as `web application/x-formai-structure+json` (browsers allow custom types only with that prefix) and inside the HTML flavour as the `data-formai-structure` attribute (base64 of the JSON) on the `img` element; the molfile flavour is dropped by browsers, so read the molfile from the object.
3. "The shared library folder" and "library.json": read-only for you. Ignore items whose files are missing and fields you do not know (FormChem writes `method` and `used` too).
4. "Editing from a sibling app": prefer the deep link, then `formchem edit-live`, then opening the SVG. Send `&from=[YourApp]` with the link, or `--from` on the command line, so the person sees who asked.
5. "Updates back to the sibling": watch `items/[id].svg` for the ids your open documents hold and compare `rev`.
6. "Without FormChem": show the picture and offer the molfile.

Every file in the folder is written to a temporary file and renamed into place, `library.json` last, so you never read half a file.

## Limits

- No sibling app has been run against this yet: the folder, the object and the clipboard were checked against the contract only.
- In the browser, other apps see the HTML picture and the images.
- Reaction items have a code path (RXN file, reaction SMILES) that has not been exercised.
- The library holds pictures and molfiles only; there is no sync between computers other than the object inside the sibling's document.

## Where the code lives

| Path | What |
| --- | --- |
| `backend/app/services/live_structures.py` | the Library folder, items, pictures, live drawings, adoption, `edit-live` |
| `backend/app/services/file_watch.py` | outside changes to open drawings, Reload and Keep Mine |
| `backend/app/routers/structures.py` | `/api/structures` and `/api/files/watch` |
| `backend/app/services/agent_library.py` | the three agent tools |
| `frontend/src/app/live-structures.ts` | the client, Copy as Live Structure, Star, templates, live Save, drops, deep links |
| `frontend/src/ui/library-dialog.ts` | the Structure Library dialog |
| `frontend/src/ui/file-changed-bar.ts` | the bar over the canvas |
