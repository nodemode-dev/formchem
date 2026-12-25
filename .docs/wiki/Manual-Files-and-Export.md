# Files, export and printing

Saving, opening, exporting, printing and the clipboard. Part of the [User Manual](User-Manual); the developer's pages are [Formats and Export](Formats-and-Export), [Clipboard](Clipboard) and [Project Format](Project-Format).

## Saving

- **File > Save** (`Mod+S`) writes a `.fchem` drawing. A new drawing asks for a name.
- **File > Save As...** (`Shift+Mod+S`) saves under a new name; **Save a Copy...** writes a copy and keeps working on the original.
- **Closing.** Closing the last window, quitting and Restart and update ask about each drawing with unsaved changes: Save, Don't Save or Cancel. While another window stays open, a closed window's unsaved drawings stay open in FormChem, and Home lists them.
- **Recovery copies.** While a drawing has unsaved changes, the engine keeps a recovery copy in the `Autosave` folder of the data folder, first a few seconds after the first change and then every 60 seconds (Preferences > General sets how often, or turns it off). Every save is also kept in `Versions` (the last 20 per file). When FormChem ends before you save, Home lists the copies under **Recovered drawings** the next time, each with Open and Discard. Opening the file itself asks whether you want the saved file or the recovered copy; the copy stays until you open or discard it.
- **Undo history.** Edit > Save Undo History with the File keeps the undo steps in the drawing.
- **On Android**, every save and export opens Android's save sheet (ACTION_CREATE_DOCUMENT), where you pick the folder and name. Cancelling saves nothing ([Android and touch](Manual-Android)).

## Opening files

File > Open (`Mod+O`) opens a file as a new drawing; dropping a file on Home does the same. File > Import... adds a file's contents to the open drawing instead, in free space.

| Kind | Files |
| --- | --- |
| FormChem | `.fchem` drawings, `.fcdb` databases |
| Structures | Molfile V2000 and V3000 (`.mol`), SD (`.sdf`, up to 1000 records on opening), SMILES and CXSMILES (`.smi`), SMARTS, InChI, CML, CDXML and CDX |
| Reactions | RXN, RD (`.rdf`), reaction SMILES, CML schemes; a reaction opens as a drawn scheme |
| Pictures | SVG, PNG, PDF and EPS files that FormChem exported open again as the drawing inside them |
| Sequences | FASTA (`.fasta`, `.fa`) opens as peptide, DNA or RNA structures |
| 3D | PDB and mmCIF open as a 3D object; SD and molfiles with 3D coordinates keep them |
| Spectra | JCAMP-DX (`.jdx`, `.dx`, `.jcamp`) opens as a spectrum object |

A file from another program opens as a new, unsaved drawing. When something was lost or changed on the way in, a note says so with Details. The file on disk never changes. In the desktop app, double-clicking a `.fchem` or `.fcdb` file opens it in FormChem, and FormChem offers itself in Open With for `.mol`, `.sdf`, `.rxn`, `.cdxml`, `.cdx`, `.smi`, `.pdb`, `.cif`, `.mmcif`, `.jdx` and `.jcamp`.

When a drawing's file changes outside FormChem, a bar offers Reload or Keep Mine. Saving before you answer asks whether to save anyway, reload or save under another name, and the version you write over is kept in `Versions`.

## Exporting

File > Export (or the Export button in the title bar):

- **Pictures**: PNG (72 to 1200 dpi, or one-bit line art), TIFF, JPEG, WebP, SVG (labels as text or as outlines), PDF, PDF/A-2b, and EPS; the whole page, the selection, or each structure as its own file; transparent or white background; a scale and margin you choose.
- **The drawing inside**: with "Keep the editable drawing inside the file" on (the default; Preferences > Files > Embed editable data in exported images), an SVG, PNG, PDF or EPS picture carries the drawing, so File > Open or Paste gives it back to edit. TIFF, JPEG, WebP and PDF/A cannot carry it.
- **Chemistry files**: Export as CDXML..., Molfile... and SMILES..., plus reaction and 3D exports in their menus. Each export says what the format could not keep.

Pictures are drawn from the drawing, never from the screen: the dark page, the grid and the selection never show in them. In the desktop app every export shows the system's save dialog; in a browser the file downloads; on Android it opens the save sheet.

## Printing

File > Print... (`Mod+P`) opens the Print dialog: paper (the page's own size, Letter or A4), scale (fit, 100 percent or your own), tiling across several sheets with crop marks, and a preview. The page's header and footer print with it. It prints the current page, or only the selection when there is one.

## The clipboard

- **Edit > Copy** (`Mod+C`) puts the selection (or the whole page) on the clipboard as a FormChem drawing, SMILES or reaction SMILES text, PNG and SVG pictures that carry the drawing, and a molfile, as far as the system allows. A word processor gets a picture, a text editor gets SMILES, FormChem gets the drawing back.
- **Edit > Copy As** picks one form: SMILES, CXSMILES, Molfile, InChI, InChIKey, SMARTS, HELM, SVG, PNG, a live structure or CDXML. **Copy Name** copies the name.
- **Edit > Paste** (`Mod+V`) reads all of these, plus SDF, RXN, CML, a chemical name or a picture; other text becomes a text object. **Paste Special...** (`Shift+Mod+V`) lets you choose.

## Live structures and the Structure Library

- **The Structure Library** (Window > Structure Library...) holds Favourites, Recent, Templates and Live structures in `~/formchem/Library`, which every Form app reads. Structure > Star Structure adds the selection to Favourites; File > Save as Template to Library... adds a template.
- **Copy as Live Structure** (Edit > Copy As) puts a structure on the clipboard as a picture with the FormChem drawing inside, for FormDeck, FormTxt or form.md. The other app opens it in FormChem again; when you save, FormChem writes the new picture back and the other app picks it up.

## Where files live

Everything FormChem keeps is in one data folder: `~/formchem` (on Windows `%USERPROFILE%\formchem`), or the folder `FORMCHEM_DATA_DIR` names. The desktop app and the source folder share it, so only one of them can run on it at a time.

| Folder | What it holds |
| --- | --- |
| `Drawings` | Drawings saved without a chosen place |
| `Autosave`, `Versions` | Recovery copies, and the last 20 saved versions of each drawing |
| `Databases` | New `.fcdb` databases |
| `Library` | The shared structure library |
| `templates` | Templates you saved |
| `Logs` | The engine's log |
| `Agent`, `Agent log`, `Chat` | The folder agents work in, every agent call, and the Chat's conversations |

Preferences > General > Reset All Preferences... puts every preference back without touching drawings or the library.
