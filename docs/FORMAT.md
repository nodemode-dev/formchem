# FormChem formats

The contract every part of FormChem reads and writes: the document model (`document.json`), the style sheet, the `.fchem` package, the derived chemistry cache, and the ops and transactions that change a document. The engine (`backend/app/services/model.py`, `backend/app/services/ops.py`) and the window (`frontend/src/engine/model.ts`, `frontend/src/engine/ops.ts`) implement exactly this file. When code disagrees with it, this file wins and the code is the bug. A format change updates this file, the window model and the engine model in the same change.

## Contents

- Units and identifiers
- document.json
- The style sheet
- Pages
- Objects
- Fragments: atoms and bonds
- Abbreviation expansions
- Text, captions and the other kinds
- Reactions on a page
- The derived cache
- The .fchem package
- Ops and transactions
- Validation
- Coalescing
- Shared examples
- Versioning

## Units and identifiers

- Lengths are typographic points (1/72 inch), stored as double-precision numbers. Nothing on screen is ever rounded back into the model.
- Coordinates are page coordinates: origin at the top-left corner of the page, x to the right, y down. Atom positions are absolute page coordinates, not relative to their fragment.
- Angles are degrees, counter-clockwise from +x as the person sees the page. Because y points down, a direction of angle `t` is the vector `(cos t, -sin t)`. A bond drawn "30 degrees up and to the right" goes from `(x, y)` to `(x + 12.47, y - 7.2)` at the default bond length.
- Colours are `"#rrggbb"` or `"#rrggbbaa"` (lower case is written, either case is read). An absent colour inherits (from the style's `foreground`).
- Times are ISO 8601 UTC with milliseconds and a `Z`: `"2026-12-02T22:30:00.000Z"`.
- Percentages are numbers from 0 to 100 unless a field says it is a fraction (0 to 1).

### Identifiers

Ids are short random strings: a one-letter kind prefix and 8 characters from `[a-z0-9]`, for example `a3k9x0m2q`. They are unique across the whole document (pages, objects, atoms, bonds, lanes, spots and every other record that carries an `id`), stable for the life of the record, and never reused for another record in the same document. Extensions, agents and the renderer address everything by id, never by position.

| Prefix | Record |
| --- | --- |
| `d` | document |
| `p` | page |
| `f` | fragment object |
| `o` | any other object (text, arrow, plus, bracket, shape, line, table, image, group, tlc, orbital, caption) |
| `a` | atom |
| `b` | bond |
| `e` | abbreviation expansion |
| `m` | media file |
| `r` | reaction and reaction step |
| `l` | TLC lane and other list items that need an id (spots, table rows) |
| `c` | conformer of a fragment (from 0.10.0) |
| `x` | transaction |

The prefix is a hint for people reading the JSON. Readers never parse it and accept any id matching `^[A-Za-z0-9_-]{1,64}$` (imported files bring their own). Writers never renumber ids. Built-in style preset ids are fixed names (below) and are not document records.

In a map (a JSON object keyed by id, such as `objects`, `atoms`, `bonds`), the key equals the record's `id` field. The order of keys in a map carries no meaning (undo may put a restored key last); everything ordered is a list (`pages`, a page's `order`, `children`, `runs`) or an explicit field (a bond's `z`).

## document.json

```json
{ "format": "formchem", "format_version": 1, "id": "d4n2k8q0z",
  "title": "Aspirin", "created": "2026-12-02T22:30:00.000Z", "modified": "2026-12-02T22:41:10.512Z",
  "style": { "preset": "journal-1996", "bond_length": 14.4 },
  "pages": [ { "id": "p0a8c1x2m", "size": { "w": 595.28, "h": 841.89 }, "order": ["f7h2m0q1c"] } ],
  "objects": { "f7h2m0q1c": { "id": "f7h2m0q1c", "kind": "fragment", "atoms": {}, "bonds": {} } },
  "meta": { "app": "formchem 0.3.0" } }
```

| Field | Meaning |
| --- | --- |
| `format` | always `"formchem"` |
| `format_version` | integer, `1` for this file. A reader refuses a larger number with a clear message and never guesses |
| `id` | the document id, prefix `d` |
| `title` | the document title shown in the title bar and on Home. Default `"Untitled"` |
| `created`, `modified` | times. The engine sets `modified` when it saves; ops never write `created` or `modified` |
| `style` | the document's active style sheet (next section) |
| `presets` | optional map of user style presets by id, each a full style sheet plus `name` |
| `pages` | the ordered list of pages, at least one |
| `objects` | the map of every object in the document by id, on every page |
| `expansions` | optional map of abbreviation expansions by id (built from 0.6.0) |
| `media` | optional map of media files by id: `{ "name": "tlc.png", "mime": "image/png", "bytes": 48211, "w": 800, "h": 600, "sha256": "..." }`. The bytes live in the package, never in document.json |
| `meta` | free metadata: `author`, `app` (the writer and its version), `locale`, `notes`, and `data` (free key-value pairs for agents and lab notebooks). Keys the app writes itself: `imported` (`name`, `format` and, from 0.7.0, `report`, the import report items of a file opened from another format), `embedded` (`scope` and `from`, on the copy of a drawing carried inside an exported picture, 0.7.0) and `clipboard` (`kind`, `from`, `page`, optional `media`, on a clipboard payload, 0.7.0). From 0.14.0: `save_history` (true keeps the undo history in the file) and `undo_journal` (`version` 1 and `steps`, the newest undo transactions oldest first, up to 20 MB, written into the saved file only when `save_history` is true and checked on open; a journal that does not apply cleanly is dropped). Readers keep keys they do not know |

Readers keep top-level keys they do not know and write them back unchanged. A document never contains `derived` (see The derived cache); a reader that finds one drops it.

## The style sheet

The document has exactly one active style. Every field is optional in the file; an absent field takes the value of the preset named by `preset`, and an absent `preset` means `journal-1996`. Objects may override individual fields with their own `style` object of the same shape (only the fields they change). Overrides survive a style change unless the person applies a style with "discard overrides".

| Field | Unit | Journal 1996 default | Meaning |
| --- | --- | --- | --- |
| `preset` | id | `"journal-1996"` | the preset this style came from |
| `chain_angle` | degrees | 120 | angle between consecutive bonds in chains and around sp3 atoms |
| `bond_length` | pt | 14.4 | fixed bond length (0.508 cm) |
| `line_width` | pt | 0.6 | bond and graphics stroke |
| `bold_width` | pt | 2.0 | bold bonds; a wedge's wide end is 1.5 times this (3.0 pt) |
| `bond_spacing` | percent of `bond_length` | 18 | offset of the second line of a double bond (2.592 pt at 14.4 pt) |
| `bond_spacing_abs` | pt | absent | when present, an absolute spacing that wins over `bond_spacing` |
| `hash_spacing` | pt | 2.5 | centre to centre distance of hashed wedge strokes |
| `margin_width` | pt | 1.6 | gap between a label and the end of a bond, and around crossing bonds |
| `label_font` | font | `{ "family": "Arimo", "size": 10 }` | atom labels |
| `caption_font` | font | `{ "family": "Arimo", "size": 10 }` | captions and free text |
| `foreground` | colour | `"#000000"` | default drawing colour |
| `background` | colour | `"#ffffff"` | page colour when a page sets none |
| `units` | enum | `"pt"` | lengths shown to the person: `pt`, `mm`, `cm`, `in` (storage is always points) |
| `show_hetero_h` | boolean | true | show implicit hydrogens on heteroatoms (OH, NH2) |
| `terminal_carbon` | enum | `"line"` | terminal methyls as bare line ends, `"ch3"` or `"me"` |
| `allene_dot` | boolean | false | a carbon between two collinear carbon neighbours (an allene centre) is drawn as a dot instead of `C`. Built from 0.14.0 |
| `vertical_labels` | boolean | false | a label whose bonds all come from directly above or below stacks its hydrogens on the other side (H2 under N), and a label with bonds from both left and right puts them below or above. Built from 0.14.0 |
| `aromatic_circle` | boolean | false | draw rings whose bonds are all aromatic as a circle instead of a dashed inner line |
| `charge_circle` | boolean | false | circled charge signs |
| `lone_pair` | enum | `"dots"` | `"dots"` or `"bar"` |
| `color_by_element` | boolean | false | CPK-like colours for labels |
| `stereo_labels` | enum | `"none"` | `"none"`, `"cip"` (R, S, E, Z) or `"cip_enhanced"` (also abs, and, or groups). Built from 0.6.0 |
| `grid` | grid | absent | the drawing's page grid (see Grid below). Absent: the window shows its own default grid. Built from 0.7.0 |

A font is `{ "family": "Arimo", "size": 10, "bold": false, "italic": false }` (size in points). Arimo stands in for Arial and Helvetica and Tinos for Times; a reader that meets `Arial`, `Helvetica`, `Times` or `Times New Roman` in an imported file maps them to these families when the originals are missing, so output measures the same on every system. Both families ship with FormChem under the SIL Open Font License 1.1 (not Apache-2.0); their licence files sit beside the font files in `frontend/public/fonts`.

Values derived from the style and never stored: the wedge wide end (1.5 x `bold_width`), sub- and superscript size (75 percent of the font size, baseline shift down 25 percent or up 40 percent), default arrow length (4 x `bond_length`), plus sign size (0.6 x `bond_length`), charge and radical distance from an unlabelled atom (0.4 x `bond_length`), lone pair distance (0.33 x `bond_length`), atom and map number text (70 percent of the label size).

### Grid

Built from 0.7.0. `style.grid` is optional and only ever read from the document's own style (an object's `style` never sets a grid, and presets carry none). It changes how the page looks on screen and where snapping puts things; it never changes export, printing or the chemistry. A document without it opens unchanged and shows the window's default grid (Preferences > Drawing > Grid). Setting it is one `set` op on `["style", "grid"]`, so changing the grid is one undo step.

```json
"style": { "preset": "journal-1996", "grid": { "type": "isometric", "spacing": "bond", "major": 5, "strength": "normal" } }
```

| Field | Unit | Default | Meaning |
| --- | --- | --- | --- |
| `type` | enum | `"lines"` | `"lines"` (square lines), `"dots"` (square dots), `"crosses"` (small plus marks at square intersections), `"isometric"` (triangular lines at 30, 90 and 150 degrees), `"isometric-dots"`, `"hex"` (hexagon edges) or `"hex-dots"` (hexagon corners) |
| `spacing` | pt or `"bond"` | 7.2 for the square types, `"bond"` for the others | distance between neighbouring grid points: a number of points (1 to 288), or `"bond"` for the style's `bond_length`. For the isometric and hex types it is the side of a triangle or hexagon, so a chain or a six-membered ring drawn at the bond length lands on grid points |
| `major` | count | 5 | a stronger line or point every this many cells; 0 or 1 for none. The hex types have no major lines |
| `strength` | enum | `"normal"` | `"faint"`, `"normal"` or `"strong"` |

Grid points are measured from the page origin (its top-left corner). For the square types they are `(i s, j s)`. For the isometric types, with `w = s * sqrt(3) / 2`, they are `(a w, a s / 2 + b s)` for integers `a` and `b`; the hex types use the same points except those where `(a - b) mod 3` is 2, which are the hexagon centres. Lengths are shown to the person in `units`; storage is always points. A reader that meets an unknown `type` or `strength` uses the default.

The window keeps three things about the grid outside the document, per device: whether the grid is shown, whether snapping is on, and the default grid for drawings without `style.grid`. None of them is written into a file.

### Built-in presets

Built-in presets are referenced by these fixed ids. User presets live in `presets` with their own ids (prefix `s` is customary) and a `name`.

| Id | Name | Bond length | Line | Bold | Margin | Hash | Spacing % | Labels | Captions |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `journal-1996` | Journal standard (1996) | 14.4 | 0.6 | 2.0 | 1.6 | 2.5 | 18 | Arimo 10 | Arimo 10 |
| `journal-1996-serif` | Journal standard (1996), serif | 14.4 | 0.6 | 2.0 | 1.6 | 2.5 | 18 | Tinos 10 | Tinos 10 |
| `large-screen` | Large screen | 30 | 1.6 | 4.0 | 2.0 | 2.7 | 15 | Arimo 12 | Arimo 16 |
| `new-document` | New document | 30 | 1.0 | 2.0 | 2.0 | 2.7 | 12 | Arimo 10 | Arimo 12 |
| `journal-a` | Journal variant A | 17 | 1.0 | 2.0 | 1.6 | 2.5 | 18 | Arimo 10 | Tinos 12 |
| `journal-b` | Journal variant B | 17 | 0.54 | 2.9 | 2.0 | 2.0 | 14 | Arimo 10 | Arimo 12 |
| `journal-c` | Journal variant C | 18 | 1.0 | 2.5 | 2.0 | 2.5 | 20 | Arimo 12 | Arimo 12 |
| `journal-d` | Journal variant D | 20 | 1.0 | 1.33 | 1.25 | 3.0 | 8 | Arimo 12 | Arimo 12 |
| `journal-e` | Journal variant E | 17 | 0.8 | 2.0 | 1.3 | 2.5 | 18 | Arimo 10 | Arimo 10 |

Every preset uses a chain angle of 120 degrees and the defaults above for the fields the table does not list.

## Pages

```json
{ "id": "p0a8c1x2m", "name": "Scheme 1", "size": { "w": 612, "h": 792 }, "margins": 36,
  "background": null, "order": ["f7h2m0q1c", "o2k1m9d0a"] }
```

| Field | Meaning |
| --- | --- |
| `id` | page id |
| `name` | optional page name |
| `size` | `{ "w": 595.28, "h": 841.89 }` in points (up to 5000 x 5000; orientation follows from w and h), or the string `"auto"` for an auto-grow canvas that is always the content bounds plus `margins` on each side |
| `margins` | points on every side, default 36 |
| `background` | a colour, `null` for transparent (screen shows the style's `background`, export is transparent), absent for the style's `background` |
| `order` | the ids of the page's top-level objects, back to front. Z-order is a `move` in this list |
| `header`, `footer` | optional text with the fields `{page}`, `{pages}`, `{file}`, `{date}` |
| `reactions` | optional reaction records (see Reactions on a page, built from 0.5.0) |

A new document has one page: US Letter (612 x 792) when the locale is `en-US`, A4 (595.28 x 841.89) otherwise, portrait, 36 pt margins.

## Objects

Every object lives in the document's `objects` map and appears exactly once: either in one page's `order` or in one group's `children`. Every object has:

| Field | Meaning |
| --- | --- |
| `id` | object id |
| `kind` | one of the kinds below |
| `name` | optional name shown in lists and to agents |
| `hidden` | optional boolean: not drawn on screen or in export |
| `locked` | optional boolean: cannot be selected or moved |
| `color` | optional colour override for the whole object |
| `style` | optional partial style sheet overriding the document style for this object |
| `data` | optional free key-value pairs for agents and lab notebooks |

Readers keep objects of a kind they do not know, draw nothing for them, and write them back unchanged. Kinds marked "built from" a later version are specified now so the format does not change shape when they arrive; a writer of an earlier version never creates them.

| Kind | Built from | Summary |
| --- | --- | --- |
| `fragment` | 0.3.0 | a molecular graph: atoms and bonds |
| `text` | 0.4.0 | free text in runs |
| `group` | 0.4.0 | a container of objects |
| `caption` | 0.5.0 | text attached to a structure, with compound numbering |
| `arrow` | 0.5.0 | reaction and electron-pushing arrows |
| `plus` | 0.5.0 | plus sign and other reaction symbols |
| `bracket` | 0.5.0 | brackets and polymer repeat units |
| `shape` | 0.5.0 | rectangle, ellipse, polygon, path |
| `line` | 0.5.0 | a polyline without heads |
| `table` | 0.5.0 | rows and columns of text or structures |
| `image` | 0.5.0 | an embedded picture |
| `tlc` | 0.5.0 | a TLC plate with lanes and spots |
| `orbital` | 0.5.0 | s, p, d and hybrid orbital lobes |
| `spectrum` | 0.9.0 | an IR, UV-Vis, mass or NMR spectrum, measured or predicted, with peaks linked to atoms |
| `model3d` | 0.10.0 | a 3D view of a structure or a PDB or CIF file placed on the page |

## Fragments: atoms and bonds

```json
{ "id": "f7h2m0q1c", "kind": "fragment",
  "atoms": { "a1": { "id": "a1", "element": "C", "x": 100, "y": 200 },
             "a2": { "id": "a2", "element": "O", "x": 112.47, "y": 192.8, "charge": -1 } },
  "bonds": { "b1": { "id": "b1", "a": "a1", "b": "a2", "order": 1 } } }
```

A fragment may hold several disconnected pieces (a salt is one fragment). Fields at their default may be omitted; readers treat an absent field as its default, and writers may write either.

| Fragment field | Meaning |
| --- | --- |
| `atoms` | map of atoms by id |
| `bonds` | map of bonds by id |
| `chiral` | optional whole-molecule stereo flag: `"absolute"`, `"relative"` or `"racemic"` (built from 0.6.0). For chemistry, `relative` puts every stereocentre that is in no stereo group into one OR group and `racemic` puts them into one AND group, each with the next free group number; `absolute` (and absent) leaves them absolute. `absolute` also sets the molfile chiral flag |
| `stereo_groups` | optional enhanced stereo groups `[ { "kind": "abs" }, { "kind": "and", "n": 1, "atoms": ["a4", "a9"] } ]`, kind `abs`, `and` or `or` (built from 0.6.0) |
| `rgroups` | optional R-group definitions keyed by number as a string: `{ "1": { "members": ["f..."], "occurrence": ">0", "rest_h": false, "if_then": 2 } }`, `members` naming fragment objects that hold one member each (built from 0.6.0). A definition may carry `attach`, a map of member fragment id to that member's attachment atom ids in order (first, then second attachment point): `{ "f...": ["a..."] }`. A member without an `attach` entry uses its atoms whose `data.attach` is 1 or 2 (V3000 import writes these), else its attachment stubs: `"*"` atoms with no label, no `generic` and exactly one bond, in id order. An attachment atom that is such a stub stands for the R-group atom: its neighbour bonds to the scaffold and the stub is not part of the member; any other attachment atom bonds to the scaffold itself. A member with none of these attaches at its first atom by id |
| `conformers` | optional 3D coordinates (built from 0.10.0): `[ { "id": "c...", "coords": { "a1": [0.0, 1.2, -0.4] }, "h": { "a1": [[0.5, 1.9, 0.1]] }, "energy": -12.3, "method": "MMFF94", "converged": true } ]`. `coords` holds every atom of the fragment in ångström; `h` holds the positions of each atom's implicit hydrogens in the order RDKit adds them; `energy` is in kcal/mol for the named `method` (`"ETKDG"` when only embedded, `"MMFF94"`, `"MMFF94s"`, `"UFF"`, `"xtb"`, or `"file"` for coordinates read from a file, where `energy` is absent unless the file gave one); for an xtb or CREST result `program` (optional) records `{ "name": "xtb" | "CREST", "version", "method": "GFN2-xTB" | "GFN-FF", "solvent": "gas phase" | "ALPB (Water)", "charge", "uhf", "energy_eh", "gap_ev"? }`, the program, version, method and solvent that produced it, the total energy in hartree (null when the program gave none) and the HOMO-LUMO gap in eV. `expanded` (optional) holds, for an atom that stands for an abbreviation, the positions of the abbreviation's other atoms (heavy atoms, then hydrogens) in the order the engine expands it. `scan` (optional, on conformers kept from a dihedral scan) is `{ "atoms": ["a1", "a2", "a3", "a4"], "angle": -60.0 }`, the four atoms of the scanned dihedral and the angle held in degrees. A hydrogen is addressed as `a1:h0`, `a1:h1` (an index into `h["a1"]`) and an atom of an expanded abbreviation as `a5:x0` (an index into `expanded["a5"]`) wherever the 3D routes, measurements and labels name atoms. A conformer is valid only for the graph it was made from: any change to the fragment's atoms or bonds other than 2D positions and display fields drops `conformers` (and `conformer`) in the same transaction. The changes that count are an atom's `element`, `charge`, `isotope`, `radical`, `hydrogens`, `label`, `expansion`, `generic`, `rgroup` or `query`, a bond's ends, `order`, `stereo`, `query` or `topology`, and adding or removing atoms or bonds; the window and the engine apply the same rule, and a transaction that itself sets `conformers` or `conformer` is taken as written |
| `conformer` | optional id of the conformer the 3D view shows; absent means the first |

### Atoms

| Field | Default | Meaning |
| --- | --- | --- |
| `id` | | atom id |
| `element` | | an element symbol (`"C"`, `"Na"`, any of the 118), `"*"` (any atom, attachment point, pseudo-atom or generic label) or `"R#"` (an R-group, number in `rgroup`) |
| `x`, `y` | | page coordinates in points |
| `charge` | 0 | formal charge, an integer from -15 to 15 |
| `isotope` | absent | mass number; absent is natural abundance. Deuterium is `"H"` with isotope 2 and label `"D"` |
| `radical` | `"none"` | `"none"`, `"doublet"` (one dot), `"singlet"` or `"triplet"` (two dots) |
| `hydrogens` | absent | explicit hydrogen count override (0 to 12), set when a label such as NH or CH2 names them; absent means computed from the valence model |
| `label` | absent | the text the person typed (`"OH"`, `"CO2Me"`, `"D"`, `"Ar"`); absent shows the element by the carbon and hydrogen rules |
| `expansion` | absent | id of the abbreviation expansion this atom stands for (built from 0.6.0). An atom with an expansion is a superatom: chemistry uses the expansion |
| `generic` | absent | declared class of a generic label on a `"*"` atom: `"R"`, `"Ar"`, `"Alk"`, `"Het"`, `"Hal"`, `"M"`, `"G"`, `"X"` (built from 0.6.0) |
| `rgroup` | absent | R-group number 1 to 32, present exactly when `element` is `"R#"` |
| `label_side` | `"auto"` | `"auto"`, `"left"`, `"right"`, `"centre"`, `"above"`, `"below"`: where the label's hydrogens and following characters go |
| `show_carbon` | `"auto"` | `"auto"` (implicit carbon rules) or `"always"` (draw the C) |
| `map` | absent | atom-atom map number, an integer from 1 |
| `lone_pairs` | 0 | lone pairs drawn, 0 to 4 |
| `charge_angle` | absent | degrees around the atom where the person dragged the charge and radical marks; absent places them automatically |
| `query` | absent | query features (built from 0.6.0): `list` (element symbols, `["C", "N", "O"]`), `not` (true makes `list` a not-list), `generic` (`"A"`, `"AH"`, `"Q"`, `"QH"`, `"X"`, `"XH"`, `"M"`, `"MH"`), `ring_bonds`, `subst` (integers, or `-2` for "as drawn"), `unsat` (boolean), `h_min` (integer), `aromatic` (boolean), `smarts` (the SMARTS text of an atom query the fields above cannot express, kept as it is; SMARTS import writes it, and it wins over the other fields when present) |
| `note` | absent | a short atom note |
| `ignore_warnings` | false | suppress valence and check warnings on this atom |
| `show_number` | false | draw the atom number next to the atom, at 70 percent of the label size in the largest free gap (built from 0.14.0) |
| `number` | absent | the atom number text, 1 to 8 characters (`"5"`, `"3a"`, `"C7"`); absent shows the atom's 1-based position in the fragment's `atoms` (built from 0.14.0). The 0.14.0 window always writes `number` when it turns a number on, and draws no number for `show_number` without `number`, so other writers should set both |
| `color` | absent | colour override for the label and the atom's marks |
| `data` | absent | free key-value pairs, kept through every round trip. `alias` holds the label a molfile gave as the alias of a real atom: while `label` is the same text, the atom counts as its `element` |

### Bonds

| Field | Default | Meaning |
| --- | --- | --- |
| `id` | | bond id |
| `a`, `b` | | the begin and end atom ids, in the same fragment, different. A wedge's narrow end is at `a`; a dative bond points from donor `a` to acceptor `b`. Reversing a wedge swaps `a` and `b` |
| `order` | 1 | `1`, `2`, `3`, `4`, `1.5` (aromatic), `"dative"`, `"zero"`, `"hydrogen"`, `"ionic"`. Numeric orders count their value toward valence; string orders count 0 |
| `stereo` | `"none"` | `"none"`, `"wedge"` (solid, up), `"hash"` (hashed wedge, down), `"hollow"` (hollow wedge), `"wavy"` (unknown configuration), `"either"` (crossed double bond, unknown E/Z) |
| `double` | `"auto"` | placement of a double bond's second line: `"auto"`, `"left"`, `"right"`, `"centre"` (left and right relative to the direction from `a` to `b`) |
| `bold` | false | drawn as a bold bar; order is unchanged |
| `dashed` | false | drawn as an evenly dashed line; order is unchanged |
| `hashed` | false | drawn as constant-width hashes (plain hashed bond); order is unchanged |
| `query` | absent | `"any"`, `"single_or_double"`, `"single_or_aromatic"`, `"double_or_aromatic"` (built from 0.6.0) |
| `topology` | absent | query topology: `"ring"` or `"chain"` (built from 0.6.0) |
| `reacting` | absent | reaction centre mark: `"broken"`, `"formed"`, `"order"`, `"stereo"`, `"unchanged"`, `"centre"` (built from 0.5.0) |
| `z` | 0 | stacking among the fragment's bonds at crossings; higher is in front. Bring to front sets it above the current maximum |
| `color` | absent | colour override |
| `data` | absent | free key-value pairs. `hollow` true on a hashed bond marks a hollow wedge that a flip turned round; the next flip gives the hollow wedge back |

Order and display are orthogonal: a bold bond is still single; a dashed bond is single for display unless its order is `"hydrogen"`.

## Abbreviation expansions

Built from 0.6.0. An abbreviation atom (`label` `"OTs"`, `expansion` `"e5k2..."`) keeps its full structure in the document so every reader can compute the chemistry without a library.

```json
"expansions": { "e5k20a9qz": { "id": "e5k20a9qz", "label": "OTs", "reversed": "TsO", "atoms": {}, "bonds": {}, "attach": ["a..."] } }
```

`atoms` and `bonds` have the fragment shapes; their coordinates are in points relative to the first attachment atom at (0, 0) with the outgoing attachment bond along +x. `attach` lists the attachment atoms in order: the abbreviation atom's bonds attach to them in the order of the atom's bonds by `z`, then id. `reversed` is the label shown when the label is drawn on the left. `source` is `"builtin"` when the expansion came from the shipped library and `"user"` otherwise (a user library entry or a label the person typed). Expanding replaces the abbreviation atom by these atoms laid out on the page; contracting creates an expansion and an abbreviation atom.

## Text, captions and the other kinds

### text (built from 0.4.0)

```json
{ "id": "o2k1m9d0a", "kind": "text", "x": 80, "y": 260, "align": "c",
  "runs": [ { "t": "H" }, { "t": "2", "sub": true }, { "t": "SO" }, { "t": "4", "sub": true } ] }
```

`x`, `y` are the top-left of the text box; `w` is the wrap width (absent: no wrapping); `rot` degrees; `align` `"l"`, `"c"`, `"r"`, `"j"`; `line_spacing` `"auto"` (1.2 x size) or points; `formula` true applies automatic chemical subscripting to the whole block. A run has `t` (text; `"\n"` breaks a line), and optional `b`, `i`, `u` (bold, italic, underline), `sub`, `sup`, `font` (family), `size` (points), `color`. A run without `font` or `size` uses the style's `caption_font`.

### caption (built from 0.5.0)

A text object (same fields) attached to a structure: `target` (a fragment or group id it moves with), `offset` (`[dx, dy]` from the target's bounds' bottom centre to the caption's top centre), and `number` for compound numbering: `{ "auto": true, "value": "1a" }`. Renumber compounds rewrites `value` in document order. When `target` and `offset` are both present the caption is placed from them and `x`, `y` are a cache that writers keep in step; moving the caption alone rewrites `offset`, and moving its target moves it with the target while the same transaction refreshes `x`, `y`.

### arrow (built from 0.5.0)

`type`: `forward`, `equilibrium`, `equilibrium_unbalanced`, `reversible`, `resonance`, `retro`, `nogo_cross`, `nogo_slash`, `dashed`, `curved`, `fishhook`, `arc`, `plain`, `fragmentation`, `dissociation`. Geometry: `x1`, `y1` (tail), `x2`, `y2` (head), `bend` (signed arc sweep in degrees, 0 straight, positive bulges to the left of tail to head; `arc` sweeps 15 to 345, and an absent or zero `bend` on an `arc` arrow draws a 180 degree sweep). Heads: `head` and `tail` each `"full"`, `"half_left"`, `"half_right"`, `"open"`, `"hollow"`, `"none"`; optional `head_length`, `head_width` (points; defaults 6 and 2.5 times the line width; `head_width` is the half width of the head, measured from the shaft), `shorter` (fraction for the unbalanced equilibrium, default 0.6), `line_width`, `dashed`. Anchors: `anchors.tail` and `anchors.head`, each `{ "object": "f...", "atom": "a..." }`, `{ "object": "f...", "bond": "b..." }`, `{ "object": "f...", "atom": "a...", "lone_pair": 0 }` or `{ "object": "f...", "between": ["a...", "a..."] }`; anchored ends follow the chemistry and stop 0.15 bond lengths short. `reversible` is drawn as two parallel full-headed arrows in opposite directions (the equilibrium layout with full heads); `resonance` is one shaft with a full head at each end; `fragmentation` is a bar from tail to head with a short arm at the head, perpendicular to the bar on its left, carrying the head; `dissociation` is a forward arrow with a short bar across its tail.

### plus (built from 0.5.0)

`x`, `y` (centre), `symbol` (`"plus"`, `"equals"`, `"dot"`, `"bullet"`), optional `size` (points, default 0.6 bond lengths).

### bracket (built from 0.5.0)

`shape` (`"square"`, `"round"`, `"curly"`), `sides` (`"both"`, `"left"`, `"right"`), `x`, `y`, `w`, `h`, `rot`. Optional semantics: `semantic` (`"sru"`, `"copolymer"`, `"alt"`, `"ran"`, `"blk"`, `"mon"`, `"mer"`, `"xl"`, `"grf"`, `"mod"`, `"mix"`, `"f"`, `"c"`, `"multiple"`, `"gen"`, `"any"`, `"data"`), `fragment` and `atoms` (the enclosed atoms), `label` (`"n"`, `"2-4"`, `"3"`), `connect` (`"ht"`, `"hh"`, `"eu"`), `charge_label`, `avg_mass` (target average mass; the count is derived), `repeat` (multiple group count).

### shape (built from 0.5.0)

`geom` (`"rect"`, `"round_rect"`, `"ellipse"`, `"polygon"`, `"path"`), `x`, `y`, `w`, `h`, `rot`, `radius` (round rect, default 10 percent of the shorter side), `sides` (polygon, 3 to 12), `path` (SVG path data in the box's own 0..w, 0..h space), `stroke` (`{ "color": "#000000", "width": 0.6, "dash": "solid" }`, dash `solid`, `dash`, `dot`, `dash_dot`, or `null` for none), `fill` (`null` for none, `{ "type": "solid", "color": "#..." }` or `{ "type": "linear", "angle": 90, "stops": [ { "pos": 0, "color": "#..." }, { "pos": 1, "color": "#..." } ] }`), `opacity` (0 to 1), `shadow` (`{ "dx": 2, "dy": 2, "color": "#00000040" }`).

### line (built from 0.5.0)

`points` (`[[x, y], ...]`, at least two), `stroke` as for shapes, `smooth` (true draws a Bezier through the points).

### table (built from 0.5.0)

`x`, `y`, `cols` (column widths), `rows` (`[ { "id": "l...", "h": 18, "cells": [ { "runs": [...] }, { "object": "f..." } ] } ]`; a cell holds runs or names a fragment object that it owns), `padding` (default 3), `header` (true styles the first row), `borders` (`"all"`, `"outer"`, `"none"`), `auto_grow`. Optional `stoich` (`{ "reaction": "r...", "step": "r..." }`, built from 0.5.0) makes the table a stoichiometry grid for that reaction step: the window draws it live from the step's `stoich` data and the derived masses with the columns Compound, Role, MW, Equiv, mmol, Mass (mg), Volume (mL) (`cols` gives their widths when it has seven entries), and editing a cell edits the step's data, not the runs. Its `rows` are the written copy for readers that do not compute (exports, agents); they are rewritten when the grid is refreshed (inserting the grid again for a step that already has one refreshes it in place), and the engine's refresh writes the columns Compound, Formula, Role, MW, Equiv, Amount, Mass, Volume, Isolated, Yield.

### image (built from 0.5.0)

`media` (a media id), `x`, `y`, `w`, `h`, `rot`, `crop` (`{ "l": 0, "t": 0, "r": 0, "b": 0 }` as fractions), `opacity`.

Media bytes reach a drawing in two steps. `POST /api/documents/{id}/media` (multipart field `file`, up to 50 MB, PNG, JPEG, GIF, WebP or SVG recognised from the bytes, from 0.9.0 JCAMP-DX text, and from 0.10.0 PDB, mmCIF, SDF and MOL structure files for 3D objects, anything else 415) keeps the bytes in the open drawing under a fresh `m` id and answers `{ "id": "m...", "media": { "name", "mime", "bytes", "w", "h", "sha256" } }` (`w` and `h` in pixels when the engine can read them); it does not change document.json. The window then commits one transaction that sets `media[id]` to that record and adds the image object, so placing a picture is one undo step. `GET /api/documents/{id}/media/{media_id}` serves the bytes with their mime type. Bytes whose id is not listed in `media` when the drawing is saved are not written to the package.

### group (built from 0.4.0)

`children` (object ids, back to front; at least one), `integral` (true: members cannot be selected one by one). A group's members are not in any page `order`.

### tlc (built from 0.5.0)

`x`, `y`, `w`, `h`, `origin` and `front` (fractions of the height from the bottom and from the top, default 0.1 each), `lanes` (`[ { "id": "l...", "label": "SM", "spots": [ { "id": "l...", "rf": 0.5, "rx": 2, "ry": 1.5, "shape": "circle", "fill": "filled", "color": "#..." } ] } ]`), `show_rf`. A spot stores its Rf, so resizing the plate never changes an Rf. Spot `shape` is `circle`, `ellipse` or `smear`; `fill` is `outline`, `filled` or `hatched`.

### orbital (built from 0.5.0)

`type` (`"s"`, `"p"`, `"d"`, `"dz2"`, `"sp"`, `"sigma"`, `"pi"`), `x`, `y`, `size` (points), `rot`, `fill` (`"filled"`, `"hollow"`, `"shaded"`), `phase` (true swaps which lobe is filled), `atom` (`{ "object": "f...", "atom": "a..." }` when attached).

### spectrum (built from 0.9.0)

`x`, `y`, `w`, `h` (the plot box on the page), `technique` (`"ir"`, `"raman"`, `"uvvis"`, `"ms"`, `"nmr"`), `nucleus` (NMR only: `"1H"`, `"13C"`, `"19F"`, `"31P"` and so on), `source`, `view` and the annotation lists below.

`source` is one of `{ "media": "m..." }` (a measured spectrum: the original JCAMP-DX file kept byte for byte in the package, `mime` `chemical/x-jcamp-dx`; `block` picks one block of a multi-block file by index, default 0; the file may be named `.jdx`, `.dx` or `.jcamp` and is stored in the package as `media/[id].jdx`) or `{ "predicted": { "fragment": "f...", "method": "...", "version": "...", "frequency": 400 } }` (a prediction for a fragment on the page; the engine recomputes it when the fragment changes, so only these settings are stored). The engine parses the source; the parsed points are derived values and never stored.

`view`: `{ "x_from": 4000, "x_to": 400, "y_from": 0, "y_to": 100, "y_mode": "transmittance" }`, all optional. `x_from` is the value at the left edge, so IR and NMR spectra run from high to low without a flag; absent values mean the source's full range in the technique's usual direction (IR wavenumber and NMR shift decreasing left to right, UV-Vis wavelength and m/z increasing). `y_mode` (IR and UV-Vis) is `"transmittance"` or `"absorbance"`.

`peaks`: `[ { "id": "k...", "x": 1715.2, "y": 12.5, "label": "C=O", "atoms": { "object": "f...", "atoms": ["a3", "a4"] } } ]`, `y` in the y mode shown when the peak was picked (transmittance in percent for IR by default). `integrals` (NMR): `[ { "id": "k...", "from": 7.45, "to": 7.20, "value": 5, "atoms": { ... } } ]`, `value` the area normalised so the person's chosen integral reads as typed; normalising one integral rewrites `value` on every integral of the spectrum in the same transaction. `multiplets` (NMR, optional): `[ { "id": "k...", "from": ..., "to": ..., "shift": 3.71, "kind": "q", "j": [7.1], "atoms": { ... } } ]`. `overlays`: other spectrum object ids drawn in the same plot box (a predicted spectrum over a measured one). Peak, integral and multiplet ids share the object id space of the document.

### model3d (built from 0.10.0)

`x`, `y`, `w`, `h`, `source` (`{ "fragment": "f..." }` for a structure on the page, using its active conformer, or `{ "media": "m...", "format": "pdb" }` for a PDB, mmCIF or 3D SDF/MOL file kept byte for byte in the package; `format` is `pdb`, `cif`, `sdf` or `mol`, the media `mime` is `chemical/x-pdb`, `chemical/x-mmcif`, `chemical/x-mdl-sdfile` or `chemical/x-mdl-molfile`, and the package stores the bytes as `.pdb`, `.cif`, `.sdf` or `.mol`), `display` (`"wire"`, `"stick"`, `"ballstick"`, `"spacefill"`, `"cartoon"`; a PDB defaults to cartoon with ligands as ball and stick; named `display` because `style` is the object's style sheet override), `surface` (optional: `{ "kind": "vdw" | "sas" | "ses", "color": "esp" | "uniform", "opacity": 0.7 }`), `camera` (the view as a 4 by 4 matrix in column order plus `zoom`, so the page shows the angle the person chose, where the matrix is the model rotation times the model translation and `zoom` is the camera distance in ångström along the view axis (larger is further)), `focus` (optional: residue or ligand selection, e.g. `{ "ligand": "ATP", "residue": "A:ATP:301" }`; `residue` names one residue as chain, residue name and number joined by colons, with an insertion code appended to the number when the file has one), `snapshot` (a media id of a PNG of the current view, written by the window whenever the view changes so exports, print and thumbnails show the 3D view without a 3D renderer; a window that replaces `snapshot` removes the old media entry in the same transaction when no other object refers to it), and `labels` (optional measurements `[ { "id": "k...", "kind": "distance" | "angle" | "dihedral", "atoms": ["a1", "a2"], "value": 1.43 } ]`, atoms by fragment atom id (a hydrogen of a fragment atom is named `a1:h0` as in `conformers.h`) or, for PDB sources, by serial number as a string).

## Reactions on a page

Built from 0.5.0. `page.reactions` lists reactions; each is `{ "id": "r...", "steps": [ ... ] }` and each step is:

```json
{ "id": "r9b2...", "arrow": "o3...", "reactants": ["f1..."], "products": ["f2..."], "agents": ["f3..."], "conditions": ["o4..."],
  "explicit": false, "coefficients": { "f1...": 2 } }
```

`arrow` is the arrow object the step is bound to. Roles are object ids on the same page. With `explicit` false the roles were inferred from geometry (left of the tail: reactants; right of the head: products; in the arrow's band above or below: agents, and text there, `formula` text included: conditions) and are recomputed when objects move; with `explicit` true the person or an agent set them and they are kept. Plus signs carry no role. Products of one step may be reactants of the next.

Inference measures along the arrow's shaft: an object is an agent or condition when its centre lies between the tail and the head and it comes within 1.5 bond lengths of the shaft; reactants and products must come within 2.5 bond lengths of the shaft's line and may overlap the tail or head by 0.5 bond lengths. Walking away from the arrow, the nearest structure (or text with `formula` true) takes the role and the next one joins only across a plus sign or a gap under 1 bond length. A retrosynthetic arrow swaps the sides; resonance, curved, fishhook, arc, plain, fragmentation and dissociation arrows are not steps. A step read from a reaction file has `explicit` true.

A step may carry `stoich` (built from 0.5.0), the person's amounts for a stoichiometry grid:

```json
{ "scale_mmol": 5.0, "limiting": "f1...", "product": "f2...", "isolated_mg": 812.4,
  "components": { "f1...": { "equiv": 1, "mass_mg": 690.6 }, "f3...": { "equiv": 1.2, "volume_ml": 0.57, "density_g_ml": 1.08 } } }
```

Keys of `components` are reactant, agent or product object ids of the step. Each component may give `equiv`, `mass_mg`, `volume_ml`, `density_g_ml`, `conc_m` (mol per litre, for solutions), `purity_pct` (default 100), `mw` (overrides the derived molecular weight, for example for a salt or hydrate) and `label`. Only what the person typed is stored; moles, the amounts implied by `equiv` and `scale_mmol`, the limiting reagent when `limiting` is absent (the reactant with the fewest moles divided by its coefficient), the theoretical yield of `product` and the percent yield from `isolated_mg` are computed from these values and the derived molecular weights, and are never stored.

When `scale_mmol` is present it is the reference amount (mmol of the limiting reagent at one equivalent) and wins over the limiting reagent's own typed amount; otherwise the reference is the limiting reagent's typed amount divided by its `equiv` (default 1). A window that lets the person type an amount on the limiting reagent removes `scale_mmol` in the same transaction, and typing `scale_mmol` removes the limiting reagent's typed `mass_mg`, `volume_ml` and `equiv`. Typing one of `mass_mg`, `volume_ml` or `equiv` removes the other two from that component.

## The derived cache

What the engine computes from a fragment is engine output, never user data. It is not part of document.json and is never written into a `.fchem` package; it is rebuilt after load and broadcast after every transaction, keyed by fragment id and the document revision it was computed at.

| Field | Meaning |
| --- | --- |
| `rev` | document revision the values belong to |
| `smiles`, `cxsmiles` | canonical SMILES and CXSMILES (with the canonical form version) |
| `inchi`, `inchikey` | standard InChI and InChIKey; empty when the fragment cannot be expressed |
| `formula` | Hill order with charge |
| `mw`, `exact_mass`, `mz` | average mass (2 decimals shown), monoisotopic mass (4 decimals shown), m/z for charged species |
| `elemental_analysis` | map of element symbol to mass percent, two decimals |
| `implicit_h` | map of atom id to implicit hydrogen count |
| `valence_errors` | `[ { "atom": "a...", "valence": 5, "allowed": [4] } ]` |
| `aromatic_rings` | lists of atom ids, one per aromatic ring |
| `cip` | map of atom or bond id to `R`, `S`, `r`, `s`, `E`, `Z`, `M`, `P` (built from 0.6.0) |
| `warnings` | `[ { "code": "...", "atoms": [], "bonds": [], "text": "..." } ]` |
| `polymer` | present only when the fragment has `sru`, `copolymer` or `multiple` brackets: `formula` (for example `C2H6(C2H4)n`, end groups outside the repeat unit), `end_groups`, `brackets` (per bracket: the unit formula and its mass "per repeat unit", or the count of a multiple group) and `method` (built from 0.14.0) |
| `reactions` | map of reaction step id to the step's balance check: `{ "balanced": true, "elements": [ { "element": "C", "left": 4, "right": 4, "diff": 0 } ], "charge": { "left": 0, "right": 0, "diff": 0 }, "mass": { "left": 106.12, "right": 106.12, "diff": 0 }, "warnings": [] }` (built from 0.5.0). This slot sits beside `fragments` at the top level of the derived message, not inside a fragment; it counts reactants and products with their coefficients (agents are not counted) and covers at most 64 steps |

The window draws immediately from its own default-valence table and ring perception, and replaces its guesses with the engine's values when they arrive for the current revision.

## The .fchem package

A zip with:

| Entry | Content |
| --- | --- |
| `mimetype` | `application/x-formchem`, written first and stored uncompressed |
| `document.json` | the document, UTF-8 without a byte order mark |
| `media/[id].[ext]` | every file named in `media`, by media id and the extension of its mime type |
| `thumbs/page-[n].png` | optional page thumbnails, `n` counting from 1, 512 px on the longer side |

Readers ignore entries they do not know and accept a package whose `mimetype` is missing as long as `document.json` parses. Writers write `mimetype` first, deflate everything else, write the package to a temporary file in the same folder, flush it to disk and rename it over the target, so a crash never leaves half a file.

## Ops and transactions

Every change to a document is a transaction: a list of ops applied in order, all or nothing.

### Paths

A path is an array of keys into document.json:

- a string steps into an object by key (`"objects"`, `"f7h2m0q1c"`, `"atoms"`, `"x"`)
- an integer steps into a list by index, counting from 0 (negative indexes are refused)
- `{ "id": "p0a8c1x2m" }` steps into a list to the first item whose `id` equals it, or to the first string item equal to it

A string key never steps into a list and an integer or id step never steps into an object; a step that finds nothing fails the op. Booleans are never indexes.

Maps (`objects`, `atoms`, `bonds`, `presets`, `expansions`, `media`, `meta`) are addressed by key, so most paths need no id step: `["objects", "f7h2m0q1c", "atoms", "a1", "x"]`. Lists (`pages`, a page's `order`, `children`, `runs`, `lanes`) are addressed by index or id step.

### Ops

```json
{ "op": "set", "path": ["objects", "f1", "atoms", "a1", "x"], "value": 120, "old": 100 }
{ "op": "ins", "path": ["pages", { "id": "p1" }, "order"], "index": 1, "value": "f2" }
{ "op": "del", "path": ["pages", { "id": "p1" }, "order"], "index": 1, "value": "f2" }
{ "op": "move", "path": ["pages", { "id": "p1" }, "order"], "from": 0, "to": 1 }
```

| Op | Effect | Carries for its inverse | Inverse |
| --- | --- | --- | --- |
| `set` | in a map, sets the key (creating it), or deletes it when `value` is absent; in a list, replaces the item at the index or id step (`value` required) | `old`: the previous value, absent when the key did not exist | `set` with `value` and `old` swapped |
| `ins` | inserts `value` into the list at `index` (0 to length; absent appends) | `index` | `del` with the same `path`, `index` and `value` |
| `del` | removes the item at `index` (or the item matching `id`) | `index` and `value`: the removed item | `ins` with the same `path`, `index` and `value` |
| `move` | removes the item at `from` (or matching `id`) and inserts it at `to` (0 to length minus 1) | `from` | `move` with `from` and `to` swapped |

An op as a person, a window or an agent writes it may leave out what it carries for its inverse (`old`, `index`, `del`'s `value`, `from`) and may name a list item by `id` instead of an index. Normalising an op fills these in from the document it applies to, replaces `id` by the index it found, and replaces whatever the sender put in those fields. The engine normalises every op it receives; every op inside a stored or broadcast transaction is normalised, so it can be inverted without the document.

Ops never touch the root keys `format`, `format_version`, `id`, `created`, `modified` or `derived`, and a `set` whose last key is `"id"` is refused: ids are stable for life. A `set` that replaces a list item through an id step must keep that item's `id`.

### Transactions

```json
{ "id": "x8f2k0a1m", "label": "Add bond", "origin": "user", "at": "2026-12-02T22:41:10.512Z",
  "ops": [ ... ], "inverse": [ ... ], "coalesce": "drag:g12" }
```

| Field | Meaning |
| --- | --- |
| `id` | transaction id, prefix `x` |
| `label` | what the person sees in Undo and the activity log ("Add bond", "Move", "Set element") |
| `origin` | `"user"`, `"agent"`, `"history"` (undo and redo) or `"system"` (import, migration) |
| `ops` | the normalised ops, in order |
| `inverse` | the inverses of `ops` in reverse order: applying `inverse` after `ops` restores the document exactly |
| `at` | when it was made |
| `coalesce` | optional coalescing key (see Coalescing) |
| `step` | on a transaction made by Undo or Redo, the id of the transaction it undoes or redoes (from 0.14.0); readers ignore it |

Undo applies `inverse` as a new transaction with origin `"history"`, label `"Undo [label]"`, and `ops` and `inverse` swapped; redo does the same again. One transaction is one undo step: one per gesture, per command and per agent call. The engine keeps undo per document, raises the document's revision by one per applied transaction, and broadcasts each applied transaction to every window and agent. Undo history is not part of document.json.

## Validation

The engine checks the document after applying a transaction and rejects the whole transaction (rolling every op back) when any rule fails. The window checks the same rules before it sends.

1. The root has `format` `"formchem"`, `format_version` 1, a string `id`, a `style` object, an `objects` map and a non-empty `pages` list.
2. Every page, object, atom and bond id matches `^[A-Za-z0-9_-]{1,64}$`; in every map the key equals the record's `id`; and no id appears twice anywhere among pages, objects, atoms and bonds.
3. Every id in a page `order` or a group's `children` names an object in `objects`; every object appears exactly once among all of them; every object is reachable from a page (no group cycles); every group has at least one child.
4. Every atom has a valid `element` (one of the 118 symbols, `"*"` or `"R#"`) and finite `x` and `y`; `charge` is an integer from -15 to 15; `isotope` is an integer from 1 to 300; `hydrogens` an integer from 0 to 12; `lone_pairs` 0 to 4; `map` an integer from 1; `rgroup` 1 to 32 and present exactly when `element` is `"R#"`; `radical`, `label_side` and `show_carbon` are among their values; `show_number` is a boolean and `number` a string of 1 to 8 characters.
5. Every bond's `a` and `b` name atoms of the same fragment and differ; no two bonds of a fragment join the same pair of atoms (in either direction); `order`, `stereo`, `double`, `query` and `topology` are among their values.

Rule 5 means deleting an atom must delete its bonds in the same transaction; a transaction that leaves a bond pointing at a missing atom is rejected. Valence problems are never validation errors: they are warnings in the derived cache.

## Coalescing

The window shows a drag as a local preview and commits one transaction when the gesture ends, so a drag is one undo step. Changes that arrive as a stream (arrow-key nudges, a slider in the style panel, typing into a label, an agent that moves atoms in several calls) carry a `coalesce` key, and the engine merges a transaction into the previous one on the same document when:

- both carry the same non-empty `coalesce` key,
- both have the same `origin`, which is not `"history"`,
- the new one's `at` is at most 1000 ms after the previous one's `at`,
- no other transaction was applied to the document in between, and the previous one has not been undone.

The merged transaction keeps the previous `id`, `label` and `coalesce`, takes the new `at`, and has the previous ops followed by the new ops, compacted. Compaction walks the list in order; for each `set` it looks back for an earlier `set` with the same path, stopping at the first op whose path may overlap; when it finds one, it removes the earlier set and the later set takes its `old`. Then every `set` whose `value` equals its `old` (both present and deeply equal, or both absent) is dropped. Two paths may overlap when, key by key over the shorter length, the keys are equal or both are an integer or an id step (an index and an id step may name the same item). The merged `inverse` is computed from the merged `ops` as usual. Keys name the stream: `"nudge"`, `"drag:[gesture id]"`, `"style:[field]"`, `"label:[atom id]"`.

## Shared examples

Both implementations must produce exactly these normalised ops, inverses and outcomes. Ids are short here for reading. Every example starts from the document left by the one before it; the first starts from this document (root fields other than `pages` and `objects` as in the document.json example):

```json
"pages": [ { "id": "p1", "size": { "w": 595.28, "h": 841.89 }, "order": ["f1"] } ],
"objects": { "f1": { "id": "f1", "kind": "fragment",
  "atoms": { "a1": { "id": "a1", "element": "C", "x": 100, "y": 200 }, "a2": { "id": "a2", "element": "C", "x": 112.47, "y": 192.8 } },
  "bonds": { "b1": { "id": "b1", "a": "a1", "b": "a2", "order": 1 } } } }
```

Below, `F` stands for the path prefix `["objects", "f1"]` (so `F+atoms,a3` is `["objects", "f1", "atoms", "a3"]`) and `P` for `["pages", { "id": "p1" }, "order"]`; `A3` is `{ "id": "a3", "element": "O", "x": 124.94, "y": 200 }`, `B2` is `{ "id": "b2", "a": "a2", "b": "a3", "order": 2 }`, `B1` and `A2` are the records of the start document, and `T` is `{ "id": "o1", "kind": "text", "x": 80, "y": 240, "runs": [ { "t": "H" }, { "t": "2", "sub": true }, { "t": "O" } ] }`.

**1. Add bond.** Sent: `set F+atoms,a3 value A3`, `set F+bonds,b2 value B2`. Normalised: unchanged (neither key existed, so no `old`). Inverse: `set F+bonds,b2 old B2`, `set F+atoms,a3 old A3` (no `value`: the keys are deleted).

**2. Set element and charge.** Sent: `set F+atoms,a3,element value "N"`, `set F+atoms,a3,charge value 1`. Normalised: the first gains `old "O"`; the second has no `old`. Inverse: `set F+atoms,a3,charge old 1`, then `set F+atoms,a3,element value "O" old "N"`.

**3. Delete atom a2 with its bonds.** Sent: `set F+bonds,b1`, `set F+bonds,b2`, `set F+atoms,a2` (no values). Normalised: each gains its `old` (`B1`, `B2`, `A2`). Inverse: `set F+atoms,a2 value A2`, `set F+bonds,b2 value B2`, `set F+bonds,b1 value B1`, in that order, so atoms return before the bonds that need them.

**4. Add text.** Sent: `set ["objects","o1"] value T`, `{ "op": "ins", "path": P, "value": "o1" }`. Normalised: the `ins` gains `"index": 1`. Inverse: `{ "op": "del", "path": P, "index": 1, "value": "o1" }`, then `set ["objects","o1"] old T`.

**5. Bring to front.** Sent: `{ "op": "move", "path": P, "id": "f1", "to": 1 }`. Normalised: `{ "op": "move", "path": P, "from": 0, "to": 1 }`. Inverse: `{ "op": "move", "path": P, "from": 1, "to": 0 }`. The page order is now `["o1", "f1"]`.

**6. Change a run to superscript.** Sent: `{ "op": "del", "path": ["objects","o1","runs"], "index": 1 }`, `{ "op": "ins", "path": ["objects","o1","runs"], "index": 1, "value": { "t": "2", "sup": true } }`. Normalised: the `del` gains `"value": { "t": "2", "sub": true }`. Inverse: `del` index 1 with value `{ "t": "2", "sup": true }`, then `ins` index 1 with value `{ "t": "2", "sub": true }`.

After example 6 the document holds `a1` and `a3` (N, charge 1) with no bonds, and `o1` reads H, superscript 2, O. Applying each inverse right after its transaction restores the previous document exactly (map key order aside).

**Rejected.** Each of these is applied to the document after example 6 and rejected as a whole, leaving the document unchanged, with this first error:

| Sent | Error |
| --- | --- |
| `set F+bonds,b9 value { "id": "b9", "a": "a1", "b": "a9" }` | `bond b9: missing atom a9` |
| add atom `a4`, then bonds `b3` (a1 to a4) and `b4` (a4 to a1) | `bond b4: duplicates b3` |
| add atom `a4` and bond `b3` (a1 to a4), then `set F+atoms,a4` with no value | `bond b3: missing atom a4` |
| `set F+atoms,a1,id value "a7"` | `ids cannot be changed` |
| `{ "op": "ins", "path": ["pages", 0, "order"], "value": "o1" }` | `object o1 appears 2 times` |

**Coalesced nudges.** From the start document, three user transactions with `coalesce` `"nudge"` set `F+atoms,a1,x` to 101 at 10:00:00.000, to 102 at 10:00:00.400 and to 103 at 10:00:02.000. The first two merge into one transaction with the first one's id and the `at` 10:00:00.400, `ops` `[ set F+atoms,a1,x value 102 old 100 ]` and `inverse` `[ set F+atoms,a1,x value 100 old 102 ]`. The third does not merge: it is 1600 ms after the merged one.

## Versioning

`format_version` changes only for a change that an older reader would misread. Adding a field or an object kind keeps version 1: older readers keep what they do not know. A new value in a field that Validation checks (an atom or bond enum) also keeps version 1, and an older engine rejects only the edits that use it. No format_version 2 is planned.
