# FormChem templates

The template library behind Insert > Template and the Templates section on Home. Every built-in template is original data written for FormChem: structures are SMILES, ring specs or hand-placed fragments, and the glassware is a vector set drawn from scratch. Nothing is copied from another product's library or clip art.

## Where templates live

| Folder | Origin | Ids |
| --- | --- | --- |
| `backend/app/data/templates/*.json` | built in, shipped with the engine | the id in the file |
| `~/formchem/templates/*.json` (`FORMCHEM_DATA_DIR/templates`) | the person's own library | `user-` plus the id in the file |

The engine reads both folders on the first request and again whenever a file in them changes (by modification time and size). A file that does not parse is skipped, and so is a template without a valid id and exactly one usable source; a template whose source cannot be built (a SMILES RDKit refuses) is listed with an `error` and cannot be inserted.

## File format

One JSON file per category:

```json
{ "category": "rings", "name": "Rings", "order": 10,
  "templates": [
    { "id": "benzene", "name": "Benzene", "tags": ["arene", "aromatic"], "ring": { "elements": ["C", "C", "C", "C", "C", "C"], "orders": [2, 1, 2, 1, 2, 1] } },
    { "id": "naphthalene", "name": "Naphthalene", "tags": ["fused"], "smiles": "c1ccc2ccccc2c1" },
    { "id": "chair", "name": "Cyclohexane chair", "objects": [ { "id": "f1", "kind": "fragment", "atoms": {}, "bonds": {} } ] }
  ] }
```

| Field | Meaning |
| --- | --- |
| `category` | category id (lower case letters, digits, `-`, `_`); files with the same id share one category |
| `name` | category name shown on the chips |
| `order` | sort key for categories, lower first (default 1000) |
| `templates[].id` | template id, unique across the library (same characters as `category`) |
| `templates[].name`, `tags` | shown on the card and searched by the search box |

Each template gives exactly one source:

- `smiles`: laid out once by the engine's RDKit depiction at the default bond length (14.4 pt), with wedges for stereocentres. Several dot-separated components become one fragment, as when pasting SMILES. Use this for anything whose drawing RDKit lays out well (fused and bridged rings, amino acids, reagents).
- `ring`: a regular ring of 3 to 12 atoms generated with a flat bottom edge, the orientation of the ring tools. `elements[k]` is atom k counting anticlockwise from the bottom-left atom, and `orders[k]` the bond from atom k to atom k + 1 (1, 2, 3 or 1.5).
- `objects`: objects in the document format of docs/FORMAT.md (fragments, shapes, lines, text and groups), with any short ids. Use this for drawings that depend on their exact geometry: Haworth and Fischer projections, chairs and cages in perspective, glassware. Coordinates are points; the template is moved as a whole, so its origin does not matter. An optional `order` lists the top-level objects; without it every object that is not a group member is top level.

## API

| Request | Answer |
| --- | --- |
| `GET /api/templates` | `{ categories: [{ id, name, count, origin }], templates: [{ id, name, category, tags, origin }], count }` |
| `GET /api/templates?objects=1` | the same, each template also carrying `objects`, `order` and `bounds` with the file's own ids, for thumbnails |
| `GET /api/templates/{id}?bond_length=14.4` | `{ id, name, category, tags, origin, objects, order, bounds }` with fresh document ids on every call, fragment coordinates scaled from 14.4 pt to `bond_length` |

The window inserts the answer as one transaction: a `set` for every object and an `ins` into the page `order` for every top-level id, all moved so the template's bounds are centred in the view.
