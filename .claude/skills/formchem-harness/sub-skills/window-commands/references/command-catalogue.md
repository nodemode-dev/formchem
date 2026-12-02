# Commands that touch a drawing

The window's command registry, as far as it concerns drawings, for FormChem 0.4.0. This page is a map, not the authority: `list_commands` is. A command marked `off now` there is not available in the running build, whatever this page says, and a command that lists `params` there takes exactly those.

## Contents

- Reading the catalogue
- Drawings: open, save, close
- Changing the drawing
- The canvas and the view
- Registered but off until a later version
- What no command does yet

## Reading the catalogue

`list_commands {text}` returns rows shaped `id · label · group · [risky] · [off now] · when or description · params {...}`. `list_commands {id}` returns one command in full, including `params`, `checked` for toggles and `enabled`. Commands with `mutates` change the drawing and are one undo step each.

## Drawings: open, save, close

| Command | Params | What it does |
| --- | --- | --- |
| `new-document` | | creates an empty drawing and makes it active (Home closes) |
| `open-recent` | `path` (absolute) | opens that file: a `.fchem` drawing, or a structure file (molfile, SDF, RXN, SMILES, CXSMILES, InChI, CML, cdxml, cdx) imported into a new unsaved drawing; without `path` it shows Home |
| `open` | | shows the file chooser to the person; an agent cannot answer it |
| `save` | | saves the active drawing; a drawing with no file yet asks the person for a name in the browser window |
| `save-as`, `save-copy` | | ask the person where or under what name |
| `close-document` | | closes the active drawing; with unsaved changes the person is asked Save, Don't Save or Cancel |
| `home` | | shows Home |

## Changing the drawing

| Command | Params | What it does |
| --- | --- | --- |
| `insert-smiles` | as listed | adds a structure from SMILES to the middle of the first page as one undo step, creating a drawing when none is open. When the catalogue lists no params for it, it opens a SMILES prompt that only the person can fill |
| `undo`, `redo` | | undoes or redoes the last change to the active drawing (one transaction each); off when there is nothing to undo or redo |
| `select-all` | | selects everything on the page once the canvas is wired; while a text field has focus it selects the field's text |
| `clean-structure` | | tidies the selected structure's 2D geometry through the engine's layout service, keeping its place and stereo (0.4.0 canvas) |
| `layout-structure` | | lays the structure out afresh (0.4.0 canvas) |
| `delete`, `duplicate` | | delete or duplicate the canvas selection (0.4.0 canvas) |
| `flip-horizontal`, `flip-vertical`, `rotate-90` | | transform the selection; flips keep stereochemistry by inverting wedges (0.4.0 canvas) |
| `align-*`, `distribute-h`, `distribute-v`, `bring-front`, `send-back`, `group`, `ungroup` | | arrange selected objects (0.4.0 canvas) |

The rows marked "0.4.0 canvas" act on the canvas selection and are enabled only where the canvas is wired into the window; a build that shows them `off now` has not wired them yet. Run `select-all` first when the selection matters and the agent cannot see it.

## The canvas and the view

| Command | What it does |
| --- | --- |
| `zoom-in`, `zoom-out`, `zoom-fit`, `zoom-100` | zoom the canvas (0.4.0 canvas) |
| `show-grid` | toggles the paper grid; the result says whether it is now on |
| `toggle-analysis`, `analysis-panel` | shows or hides the Analysis panel (formula, masses, m/z, elemental analysis from the engine) |
| `tool-select`, `tool-bond`, `tool-chain`, `tool-ring`, `tool-atom`, `tool-text`, `tool-eraser`, `tool-hand`, `tool-zoom`, `tool:[id]` | pick a drawing tool for the person; they do not draw by themselves |

## Registered but off until a later version

`check-structure`, `expand-abbreviation`, `contract-abbreviation`, `show-stereo`, `show-analysis`, `compute-properties`, `copy-analysis` (0.6.0); every `copy-*` and `export-*`, `import`, `print` (0.7.0); `insert-name` (0.9.0); the 3D commands (0.10.0); reactions, arrows, shapes, tables and images (0.5.0). Running one returns "is not available right now: Arrives in [version]". Say so; do not retry.

## What no command does yet

Drawing atoms and bonds at given positions, reading the structure back (SMILES, InChIKey, formula), rendering an image, validating a structure or converting a file without opening it. The direct agent tools for these arrive in 0.8.0. Until then an installed extension with the `document` permission can read and change the drawing (the `extension-drawings` sub-skill of this pack), and the person can read the Analysis panel.
