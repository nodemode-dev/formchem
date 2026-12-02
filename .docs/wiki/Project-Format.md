# Project Format

A FormChem document is a `.fchem` file: a zip package with MIME type `application/x-formchem`. The package will hold:

| Entry | What it is |
| --- | --- |
| `mimetype` | `application/x-formchem`, the first entry, stored uncompressed |
| `document.json` | The document: pages, structures, reactions, text and their styles |
| `media/` | Pictures placed in the document |
| `thumbs/` | Preview pictures for Home and the file browser |

The format is specified in `docs/FORMAT.md` from 0.3.0, before the engine model is written. When the code disagrees with FORMAT.md, the code is the bug, and a format change updates FORMAT.md, the window model and the engine model together.

0.1.0 and 0.2.0 do not read or write `.fchem` files yet. When they do, the engine will write a `*.fchem.tmp` beside the document and rename it into place, so a failed save never leaves half a file.
