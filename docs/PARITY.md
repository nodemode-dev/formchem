# FormChem parity with the clean-room specs

This file scores FormChem 0.12.0 (main `bf54fcc`) row by row against the three clean-room specifications that describe the reference chemistry suite: spec A (the drawing and document canvas), spec B (the chemistry engine and file formats) and spec C (the suite beyond the 2D canvas). Every numbered requirement and every acceptance criterion in those specs is one row. Phase 14 (0.14.0) uses the rows scored Partial or None in the v1 slice as its work list.

## How the rows were scored

Evidence comes from reading the code and `CHANGELOG.md`, not from the other documents in `docs/`. Where a check was cheap it was run on 5 December 2026 against the 0.12.0 tree: engine functions called from a short script with the engine's own Python, the command line (`./formchem convert`), or values read straight from the code. Those rows say "checked". A row that leans on a check an earlier build agent recorded in its notes says so ("turn 2 harness", "integ5" and so on) and is not marked checked.

Each row has six columns:

- **Id**: spec C's own ids (`C-DB-04`) and acceptance criteria (`C-DB-04-AC1`, numbered in the order the spec lists them). Spec B's acceptance criteria keep their ids (`B-AC5.3`); its requirements are named by section (`B-5.1`). Spec A has no ids, so its requirements are named by section and, for numbered lists, by item (`A-4.1.7`), and its acceptance criteria by section (`A-3-AC2`).
- **Requirement**: a short name.
- **Slice**: v1, v2 or v3, by the release slicing rules below.
- **Score**: Full, Partial, None, or Decision (a deliberate difference, with its reason in the last column).
- **Evidence**: the file and symbol, route, command id, menu item or MCP tool that delivers it, and the version it landed in.
- **Missing**: for Partial and None, what is missing in one line; for Decision, the reason.

Paths are relative to the repo root; `frontend/src/` and `backend/app/` are shortened to `fe/` and `be/`.

## Release slicing

Spec C section 10 is the only release plan in the three specs. It puts "the 2D editor from Areas A and B" in v1, so:

- Spec A and spec B rows are v1, except where the spec itself defers something: spec B section 17 ("lower priority") is v2, and spec B's limits on its first release (5.1 square planar and octahedral labels, 12.1 second-order NMR and other nuclei) are not rows.
- The "goes further" lists (spec A 17, spec B 19) are v2, unless an item restates something spec C section 10 or section 9 P0 puts in v1 (agent tools, batch and headless use, the documented open format, local-first privacy, keyboard and screen reader drawing, determinism), which is v1, or a v3 item (real-time collaboration), which is v3.
- Spec C rows take the slice section 10 gives them, section 9 takes its P0, P1 and P2 marks (v1, v2, v3), and a requirement section 10 does not list takes the slice of its area (C-DB-15 is v1 with the database; C-3D-83, "very large structure streaming", is v3). Where section 10 slices inside one requirement (C-3D-34 "PNG and glTF only", C-3D-62 "1D scan only", C-3D-81 "cartoon and ligand focus", C-DB-09 "table and gallery"), the acceptance criteria for the deferred part carry the later slice.

## Spec A: the drawing and document canvas

### A2 Document model

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-2.1.1 | Document file: settings, ordered pages, resources, metadata | v1 | Partial | `.fchem` zip with `document.json`, `media/`, `thumbs/` (`be/services/package.py`, `fe/engine/model.ts` `FormChemDocument`, 0.3.0) | no font or colour resource table and no undo journal snapshot in the file |
| A-2.1.2 | Page mode: Letter in en-US, A4 elsewhere, portrait, 36 pt margins | v1 | Full | `fe/engine/model.ts` `pageSizeFor`, `emptyPage` (0.3.0) | |
| A-2.1.3 | Poster mode (1 to 20 pages, up to 5000 pt) and auto-grow canvas | v1 | Partial | `PageSize` accepts `"auto"` and sizes up to 5000 pt (FORMAT.md Pages); `fe/canvas/view.ts` draws an auto page from its content | no command or dialog sets a page size, a poster size or auto-grow |
| A-2.1.4 | One active style per document, per-object overrides kept | v1 | Full | `doc.style` and object `style` overrides, `fe/engine/model.ts` `resolveStyle` (0.4.0) | |
| A-2.1-AC1 | New en-GB document is one A4 portrait page with 36 pt margins | v1 | Full | `pageSizeFor(locale)` gives A4 for every locale but en-US, `emptyPage` margins 36 (read in code) | |
| A-2.1-AC2 | Switching page mode to auto-grow never moves objects | v1 | None | | no way to switch a page to auto-grow, so the criterion cannot be run |
| A-2.2.1 | Add, duplicate, delete and reorder pages | v1 | None | the format holds `pages[]`; `fe/canvas/view.ts` shows `pages[0]` only | no page commands and no way to see a second page |
| A-2.2.2 | Page size and orientation per page | v1 | Partial | `Page.size` per page in FORMAT.md | no UI to change it |
| A-2.2.3 | Header and footer with page, count, file and date fields | v1 | Partial | `Page.header`, `footer` with `{page}`, `{pages}`, `{file}`, `{date}` in FORMAT.md | neither drawn, exported nor editable |
| A-2.2.4 | Fit page to drawing | v1 | None | | no command shrinks the page to the content plus margin |
| A-2.3.0 | Every object: stable id, type, bounds, z, visibility, lock, colour, name, annotations | v1 | Full | FORMAT.md Objects (`id`, `kind`, `name`, `hidden`, `locked`, `color`, `style`, `data`), `fe/canvas/render/bounds.ts` (0.3.0 to 0.5.0) | |
| A-2.3.1 | Fragment with atoms, bonds and decorations | v1 | Full | `fragment` kind (0.3.0), renderer `fe/canvas/render/atom.ts`, `bond.ts` (0.4.0) | |
| A-2.3.2 | Text block | v1 | Full | `text` kind, `fe/canvas/render/text.ts`, tool `text` (0.4.0) | |
| A-2.3.3 | Arrow | v1 | Full | `arrow` kind, 15 types, `fe/canvas/render/arrow.ts` (0.5.0) | |
| A-2.3.4 | Plus sign and reaction symbols | v1 | Full | `plus` kind with `plus`, `equals`, `dot`, `bullet` (0.5.0) | |
| A-2.3.5 | Bracket | v1 | Full | `bracket` kind, tools `bracket-square`, `bracket-round`, `bracket-curly` (0.5.0) | |
| A-2.3.6 | Orbital | v1 | Full | `orbital` kind, `fe/canvas/render/orbital.ts` (0.5.0) | |
| A-2.3.7 | Shape | v1 | Full | `shape` and `line` kinds, `fe/canvas/render/shape.ts` (0.5.0) | |
| A-2.3.8 | Table | v1 | Full | `table` kind, `fe/canvas/render/table.ts` (0.5.0) | |
| A-2.3.9 | TLC plate and electrophoresis gel | v1 | Partial | `tlc` kind (0.5.0) | no gel object (moved to phase 9 in 0.5.0, never built) |
| A-2.3.10 | Biopolymer sequence object | v1 | Partial | Insert > Biopolymer from HELM... places the full atom structure (`fe/ui/helm-dialog.ts`, 0.12.0) | no sequence object that stays a sequence |
| A-2.3.11 | Embedded image, linked or embedded | v1 | Partial | `image` kind, PNG, JPEG, GIF, WebP, SVG kept in the package (`insert-image`, 0.5.0) | embedded only, no linked image |
| A-2.3.12 | Group | v1 | Full | `group` kind, `fe/app/object-commands.ts` (0.5.0) | |
| A-2.3.13 | Reaction scheme (semantic grouping) | v1 | Full | `page.reactions` steps with roles, `perceive-reactions` (0.5.0), `set-reaction-roles` (0.6.0) | |
| A-2.4.1 | Group (Mod+G) and Ungroup (Shift+Mod+G) restoring z-order | v1 | Full | `group`, `ungroup` in `fe/app/object-commands.ts` (0.5.0); turn 3 harness: ungroup restores members in place | |
| A-2.4.2 | Nesting, outermost-first click, drill down, Escape up a level | v1 | Partial | `groupHit` picks the outermost group; Alt-click or double-click reaches the member (`fe/canvas/tools/select.ts`, 0.5.0) | no second-click drill-down and no Escape up one level |
| A-2.4.3 | Integral group flag | v1 | Partial | `group.integral` in FORMAT.md | selection ignores it and nothing sets it |
| A-2.4.4 | Transforming a group transforms every member | v1 | Full | `mapSelection` in `fe/canvas/tools/transform.ts` (0.5.0) | |
| A-2.5.1 | Bring to Front, Send to Back, Forward, Backward | v1 | Full | Arrange menu commands in `fe/app/object-commands.ts`, `Shift+Mod+]` and `Shift+Mod+[` (0.5.0) | |
| A-2.5.2 | Bond z-order at crossings; F on a hovered bond | v1 | Full | `bond.z`, hover key F in `fe/canvas/tools/hotkeys.ts` `bondKey`, crossing gap in `fe/canvas/render/bond.ts` (0.4.0) | |
| A-2.6 | Optional layer list per page | v1 | None | | no layers in the format or the window |
| A-2.6-AC1 | Hiding a layer hides its objects; locking prevents selection | v1 | None | | no layers |
| A-2.6-AC2 | A file with layers opens in a build without them | v1 | None | | no layers |

### A3 Coordinates, snapping and fixed geometry

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-3.1 | Double-precision model coordinates, screen rounding never written back | v1 | Full | ops carry plain numbers; `fe/canvas/view.ts` converts at the edge only (0.4.0) | |
| A-3.2 | Fixed bond length on by default, toggle for free length | v1 | Partial | new bonds use `style.bond_length` (`fe/canvas/tools/build.ts` `bondTo`, `freeBond`) | no toggle: drags never set a free length |
| A-3.3 | Fixed angles in 15 degree steps, Alt frees one drag | v1 | Full | `snapBondAngle` in `fe/canvas/tools/common.ts`, Alt is `p.alt` (0.4.0) | |
| A-3.4 | Chain angle 120 degrees | v1 | Full | `style.chain_angle` 120 in every preset (`fe/engine/model.ts` `STYLE_PRESETS`) | |
| A-3.5 | Grid off by default, 7.2 pt or 2 mm, free objects snap, atoms only on request | v1 | Partial | View > Grid with seven types and spacing presets, Snap to Grid (`fe/canvas/grid.ts`, `fe/ui/grid-dialog.ts`, 0.7.0) | grid is shown by default (`gridShown`); no separate "snap atoms to grid" option; no 2 mm preset (any value can be typed) |
| A-3.6 | Smart guides within 4 px while dragging | v1 | None | rulers and hand-placed guides only (`fe/canvas/rulers.ts`, 0.5.0) | no automatic alignment guides |
| A-3.7 | Nudge 1 pt, Alt 10 pt, Shift 0.1 pt | v1 | Partial | `NUDGE` in `fe/canvas/tools/select.ts` (0.4.0) | the modifiers are swapped: Shift moves 10 pt and Alt 0.1 pt |
| A-3-AC1 | A 37 degree drag gives a 30 degree bond of exactly 14.4 pt | v1 | Full | `snapBondAngle`; turn 2 tools harness: 37 gives 30 at 14.4 pt | |
| A-3-AC2 | With Alt the same drag stays at 37 degrees | v1 | Full | turn 2 tools harness: Alt keeps 37 | |

### A4 Bond drawing

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-4.1.1 | Single bond tool | v1 | Full | `BOND_KINDS.single` in `fe/canvas/tools/build.ts`, rail Bonds (0.4.0) | |
| A-4.1.2 | Double bond tool | v1 | Full | `BOND_KINDS.double` (0.4.0) | |
| A-4.1.3 | Triple bond tool | v1 | Full | `BOND_KINDS.triple` (0.4.0) | |
| A-4.1.4 | Quadruple bond (palette only) | v1 | Partial | order 4 is drawn (`fe/canvas/render/bond.ts`) | no tool in the palette |
| A-4.1.5 | Solid wedge | v1 | Full | `BOND_KINDS.wedge`, hover W (0.4.0) | |
| A-4.1.6 | Hashed wedge | v1 | Full | `BOND_KINDS.hash`, hover H (0.4.0) | |
| A-4.1.7 | Plain hashed bond | v1 | Partial | `bond.hashed` is drawn (`fe/canvas/render/bond.ts`) | no tool or hover key sets it |
| A-4.1.8 | Wavy bond | v1 | Full | `BOND_KINDS.wavy`, hover Y (0.4.0) | |
| A-4.1.9 | Bold bond | v1 | Full | `BOND_KINDS.bold`, hover B (0.4.0) | |
| A-4.1.10 | Hollow wedge | v1 | Partial | `stereo: "hollow"` is drawn | no tool or hover key sets it |
| A-4.1.11 | Dashed bond | v1 | Full | `BOND_KINDS.dashed`, hover D (0.4.0) | |
| A-4.1.12 | Dative bond with arrowhead | v1 | Full | `BOND_KINDS.dative` (0.4.0) | |
| A-4.1.13 | Crossed double bond | v1 | Partial | `stereo: "either"` is drawn and read from files | no tool or hover key sets it |
| A-4.1.14 | Aromatic bond and ring circle | v1 | Full | `BOND_KINDS.aromatic` (order 1.5), hover 4, `style.aromatic_circle` and Preferences > Chemistry > Aromatic rings drawn as (0.4.0) | |
| A-4.1.15 | Query bonds, topology and reacting-centre flags | v1 | Full | Structure > Query bond commands `set-query-bond-*`, hover 0 (0.6.0); `bond.topology`, `bond.reacting` from Map Atoms (0.5.0) | |
| A-4.2.1 | Click on empty canvas: bond at 30 degrees, both ends carbon | v1 | Full | `BondTool.click` calls `freeBond(..., 30, ...)` in `fe/canvas/tools/bond.ts` (0.4.0) | |
| A-4.2.2 | Click an atom: grow at the next angle until full, then a status hint | v1 | Partial | `growBond`, `isFull` at 6 neighbours (`fe/canvas/tools/build.ts`) | fullness ignores valence and the ignored click gives no status hint |
| A-4.2.3 | Drag snaps to 15 degrees free, 30 degrees relative, preferring 120 | v1 | Full | `snapBondAngle(raw, { refs, ideal })` in `BondTool.dragDraft` (0.4.0) | |
| A-4.2.4 | Drag onto an atom connects, or raises an existing bond's order | v1 | Full | `bondTo` with `target`, `raiseOrder` (0.4.0) | |
| A-4.2.5 | Click a bond's middle: double, cycle position, reverse wedge, convert | v1 | Full | `clickBond` with `DOUBLE_CYCLE` and `reverseBond` (0.4.0) | |
| A-4.2.6 | Double-click a bond cycles single, double, triple | v1 | Partial | a single click with the single bond tool cycles 1, 2, 3 (`ORDER_CYCLE`) | no double-click cycle with the other bond tools |
| A-4.2.7 | Drag single over an existing single end to end makes it double | v1 | Full | `dragDraft` finds the existing bond and `raiseOrder` (0.4.0) | |
| A-4.2.8 | Escape cancels a drag with no undo entry | v1 | Full | `BondTool.key` cancels and clears the preview (0.4.0) | |
| A-4.3 | Next sensible angle rules (0, 1, 2, 3 or more neighbours, triple, rings) | v1 | Partial | `nextDirection`, `bestDirection` in `fe/canvas/tools/build.ts` (0.4.0) | no "crowded" flag when the largest gap is under 60 degrees |
| A-4.3-AC1 | Five clicks on a bond end give a 120 degree zig-zag chain | v1 | Full | turn 2 tools harness: five clicks give a 120 degree zig-zag | |
| A-4.3-AC2 | Clicking an aromatic ring atom adds a radial substituent | v1 | Full | `bestDirection` takes the external bisector of the ring bonds | |
| A-4.4 | Chain tool with live count, phase flip and typed count | v1 | Full | `fe/canvas/tools/chain.ts` (0.4.0); integ4 saw the count "10" during a drag, turn 2 harness typed count | |
| A-4.5 | Bond hover keys 1, 2, 3, 4, 0, W, H, Y, B, D, C, L, R, F, Shift+digit, Shift+B, Delete, / | v1 | Partial | `bondKey` and `HOVER_KEY_MAP` in `fe/canvas/tools/hotkeys.ts` (0.4.0) | `/` (bond properties panel) is missing; there is no bond properties panel |
| A-4.6.1 | Dragging a bond end onto an atom within 0.25 bond lengths merges them | v1 | Full | `MERGE_FRACTION = 0.25`, `mergeAtoms` in `fe/canvas/tools/select.ts`; `bondTo` merges at the end (0.4.0) | |
| A-4.6.2 | Mod+J joins two selected atoms of different fragments | v1 | None | | no join command; `Mod+J` is unused (`Alt+Mod+J` is Chat) |

### A5 Atoms, labels, text and decorations

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-5.1.1 | Atom hover letters (C N O S P F I H B K, L, Shift+B, R, A, Q, X, M, D) | v1 | Full | `ATOM_LETTERS`, `ATOM_SHIFT_LETTERS` in `fe/canvas/tools/hotkeys.ts` (0.4.0, query letters 0.6.0) | |
| A-5.1.2 | Two-letter symbols within 600 ms with a pending tooltip | v1 | Partial | `TWO_LETTER_MS = 600`, `pending` in `atomKey` (0.4.0) | no tooltip showing the pending reading |
| A-5.1.3 | Digits attach chains; Shift+digit rings; Alt+Shift+digit spiro; Alt+B phenyl | v1 | Full | `addChain`, `substituentRing`, `spiroRing` in `atomKey` (0.4.0) | |
| A-5.1.4 | Plus, minus, period, colon on an atom | v1 | Full | `shiftCharge`, radical toggle, lone pairs 0 to 4 (0.4.0) | |
| A-5.1.5 | Apostrophe toggles the atom number | v1 | None | | no atom number display and no key |
| A-5.1.6 | Enter edits the label; Space reverts to carbon; Delete removes | v1 | Full | `atomKey` cases `Enter`, `' '`, `Delete` (0.4.0) | |
| A-5.1.7 | Slash opens the atom properties panel | v1 | None | | no atom properties panel |
| A-5.1.8 | Equals opens the abbreviation picker | v1 | None | Structure > Contract Abbreviation... works on a selection (0.6.0) | no hover key and no picker on an atom |
| A-5.1.9 | Key map published in one editable table with conflicts shown | v1 | Partial | `HOVER_KEY_MAP` in `fe/canvas/tools/hotkeys.ts` is one table; Help > Keyboard Shortcuts (`shortcuts`) lists the command keys | the hover table is shown nowhere, nothing is editable and Preferences shows no conflicts |
| A-5-AC1 | O on a methyl gives OH, drawn OH or HO by bond direction | v1 | Full | `fe/canvas/render/label.ts` sides; turn 2 tools harness "hover O" | |
| A-5-AC2 | N then A within 600 ms is Na; after 1 s it is the any-atom query | v1 | Full | `atomKey` pending pair; turn 2 tools harness ran both | |
| A-5.2 | Periodic table popover (Shift+Mod+E) as the atom tool, recent elements row | v1 | Partial | `fe/ui/periodic-grid.ts` serves the Atom List dialog only (0.6.0) | no element picker for the atom tool, no shortcut, no recent row |
| A-5.3.1 | Label parsed into symbols, counts, charges and abbreviations | v1 | Partial | `splitLabel`, `tokenize` in `fe/chem/label-text.ts`; library abbreviations through `be/services/chem/abbrev.py` `resolve` (0.6.0) | condensed formulas (CH2CH2OH, (CH2)3CH3, C(O)NHMe) are not parsed into chemistry (checked: `resolve` returns none) |
| A-5.3.2 | Digits after a symbol or bracket become subscripts | v1 | Full | label runs in `fe/chem/label-text.ts`, drawn by `fe/canvas/render/label.ts` (0.4.0) | |
| A-5.3.3 | Trailing sign (with digit) becomes a superscript charge | v1 | Full | `CHARGE_TAIL` in `splitLabel` (0.4.0) | |
| A-5.3.4 | Leading digits become an isotope left superscript | v1 | Full | the isotope match in `splitLabel` (0.4.0) | |
| A-5.3.5 | Known abbreviations expand internally and render as typed | v1 | Full | `convert.to_mol` merges `abbrev.template` for a labelled atom (0.6.0) | |
| A-5.3.6 | Alt+click marks a different attachment character | v1 | None | | the first element is always the attachment |
| A-5.3.7 | Meaningful labels become contracted groups; others flagged uninterpreted | v1 | Partial | library labels become chemistry; other text is flagged `unknown_label` in Check Structure (`be/services/chem/check.py`, 0.6.0) | no condensed formula grammar, so CH2OH-style labels are flagged instead of interpreted |
| A-5.3.8 | Empirical formulas typed on an atom stay text and are flagged | v1 | Partial | C6H12O6 becomes an `unknown_label` (checked) | flagged as unknown, not as an empirical formula |
| A-5.3.9 | Per-character subscript, superscript and normal shortcuts | v1 | None | text runs carry `sub` and `sup` (FORMAT.md) | the label and text editor (`fe/canvas/text-editor.ts`) has no formatting keys |
| A-5.3.10 | Subscripts 75 percent shifted 25 percent; superscripts shifted 40 percent | v1 | Full | `SUB_SCALE`, `SUB_SHIFT`, `SUP_SHIFT` in `fe/canvas/render/label.ts` (0.4.0) | |
| A-5.3-AC1 | CO2Et renders with subscript 2 and adds C3H5O2 | v1 | Full | `abbrev.resolve("CO2Et")` gives `*C(=O)OCC` (checked) | |
| A-5.3-AC2 | SO3- renders subscript 3 and superscript minus | v1 | Full | `splitLabel("SO3-")` keeps 3 in the body and `-` as the charge (read in code) | |
| A-5.3-AC3 | Enter with no atom hovered repeats the last label at the last atom | v1 | None | | no repeat-label behaviour |
| A-5.4.1 | Built-in list of at least 150 abbreviations | v1 | Partial | 106 entries in six categories (`be/services/chem/abbrev.py`, checked: `len(library())` 106, 0.6.0) | 44 short; no amino acid residue or nucleobase codes |
| A-5.4.2 | Define an abbreviation from a selection; shared user library file | v1 | Partial | Contract Abbreviation... takes a typed label; user entries live in `abbreviations.json` in the data folder (0.6.0) | no "Define abbreviation" that writes a new library entry from the window |
| A-5.4.3 | Expand Label and Contract Label | v1 | Full | `expand-abbreviation`, `contract-abbreviation` in `fe/app/chem-commands.ts` (0.6.0) | |
| A-5.5 | Hydrogen display rules (heteroatom H, carbon H, explicit H atoms) | v1 | Full | `show_hetero_h`, implicit carbon rules in `fe/canvas/render/label.ts`, Preferences > Chemistry > Show implicit hydrogens (0.4.0) | |
| A-5.6.1 | Charges upper right or in the free gap at 0.4 bond lengths, draggable | v1 | Partial | `fe/canvas/render/atom.ts` gap placement at 0.4 L and `atom.charge_angle` | no gesture drags the charge glyph; only the stored angle is honoured |
| A-5.6.2 | Circled charges option; magnitude before sign | v1 | Partial | `style.charge_circle` drawn (`atom.ts`); `labelText` writes 2+ | no control turns circled charges on |
| A-5.6.3 | Radicals: one dot, two dots placed like charges | v1 | Full | `atom.radical` drawn in `atom.ts`, hover period (0.4.0) | |
| A-5.6.4 | Lone pairs at 0.33 bond lengths, 1.5 pt apart, up to 4, bar style | v1 | Partial | `atom.ts` lone pairs at 0.33 L, separation 1.5; `style.lone_pair` bar | no control sets the bar style |
| A-5.6.5 | Isotope left superscript | v1 | Full | `splitLabel`, `atom.isotope` (0.4.0) | |
| A-5.6.6 | Atom and mapping numbers at 70 percent in the free gap | v1 | Partial | map numbers at 0.7 of the label size (`atom.ts`, 0.5.0) | atom numbers are not drawn |
| A-5.6.7 | Dropped symbols attach to the nearest atom or become graphics | v1 | None | | no symbol palette for charges, radicals and lone pairs |
| A-5.7.1 | Text tool creates a caption; clicking an atom edits its label | v1 | Full | `text` and `caption` tools (`fe/canvas/tools/caption.ts`, 0.4.0 and 0.5.0) | |
| A-5.7.2 | Alignment, line spacing, bold, italic, underline, colour, sub, sup, Greek picker, formula style | v1 | Partial | runs with `b`, `i`, `u`, `sub`, `sup`, `color`; `align`; `line_spacing`; `formula` (FORMAT.md, `fe/canvas/render/text.ts`) | justified text is drawn left; no character picker; no window control for run styles |
| A-5.7.3 | Captions attached to a structure move with it | v1 | Full | caption `target` and `offset`, followed in `fe/canvas/tools/transform.ts` (0.5.0) | |
| A-5.7.4 | Bold compound numbers and Renumber compounds | v1 | Partial | Ctrl-click with the caption tool adds the next number (`caption.number`, 0.5.0) | no Renumber Compounds command |

### A6 Reaction symbols: arrows, plus signs, orbitals

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-6.1.1 | Forward reaction arrow | v1 | Full | arrow `type: "forward"`, Arrows rail group (W) (0.5.0) | |
| A-6.1.2 | Equilibrium arrow, unbalanced variant at 60 percent | v1 | Full | `equilibrium`, `equilibrium_unbalanced` with `shorter` 0.6 (`fe/canvas/render/arrow.ts`, 0.5.0) | |
| A-6.1.3 | Reversible (double-headed) arrow with a warning tooltip | v1 | Full | `reversible` (0.5.0) | |
| A-6.1.4 | Resonance arrow | v1 | Full | `resonance` (0.5.0) | |
| A-6.1.5 | Retrosynthetic arrow | v1 | Full | `retro` (0.5.0) | |
| A-6.1.6 | No-go arrow, cross and slash variants | v1 | Full | `nogo_cross`, `nogo_slash` (0.5.0) | |
| A-6.1.7 | Dashed arrow | v1 | Full | `dashed` (0.5.0) | |
| A-6.1.8 | Curved electron-pushing arrow, full head | v1 | Full | `curved` (`arrow-curved` tool, `fe/canvas/tools/curved.ts`, 0.5.0) | |
| A-6.1.9 | Fishhook arrow, barb left or right | v1 | Full | `fishhook` with `half_left`, Shift gives `half_right` (0.5.0) | |
| A-6.1.10 | Arc arrows for catalytic cycles, 15 to 345 degrees | v1 | Full | `arc` with `bend` 15 to 345 (0.5.0) | |
| A-6.1.11 | Hollow, filled and no-head variants | v1 | Full | `head`, `tail` each `full`, `half_left`, `half_right`, `open`, `hollow`, `none` (0.5.0) | |
| A-6.1.12 | Mass fragmentation and dissociation arrows | v1 | Full | `fragmentation`, `dissociation` (0.5.0) | |
| A-6.2.1 | Default click length 4 bond lengths; style line width | v1 | Full | `ARROW_CLICK_BONDS = 4` in `fe/canvas/tools/arrow.ts` (0.5.0) | |
| A-6.2.2 | Full head 6 x and 2.5 x line width with a 25 percent notch | v1 | Full | `head_length` 6 lw, `head_width` 2.5 lw, notch at 0.75 of the head length (`fe/canvas/render/arrow.ts`, read in code) | |
| A-6.2.3 | Angle snapping in 15 degree steps, Alt for free | v1 | Decision | the arrow tool is free and Shift snaps to 15 degrees (0.5.0) | BUILD_NOTES 0.5.0 decision: free by default, as the phase 5 brief asked |
| A-6.2.4 | Hover handles for ends, bend (with degree readout) and head size | v1 | Partial | end and bend handles in `fe/canvas/tools/handles.ts` (0.5.0) | no head size handles |
| A-6.3 | Curved arrows anchored to atoms, lone pairs, bonds and forming bonds; 0.15 L gaps; 90 degree default; semantic record | v1 | Full | `anchors.tail` and `anchors.head`, `fe/canvas/render/anchors.ts` `arrowEnds` (0.5.0) | |
| A-6.4.1 | Plus sign 0.6 bond lengths, snapping to the reaction centre line | v1 | Full | `plus` default size 0.6 L, snaps to the neighbour's centre line (`fe/canvas/tools/plus.ts`, 0.5.0) | |
| A-6.4.2 | Equals, arrow-equals, heat and light presets, dot and bullet | v1 | Partial | `equals`, `dot`, `bullet` symbols (0.5.0) | no arrow-equals and no heat or hv caption presets |
| A-6.5 | Orbital palette with filled, hollow, shaded, phase, attached to atoms in 15 degree steps | v1 | Partial | s, p, d, dz2, sp, sigma, pi tools; `atom` attachment; rotation snapped to 15 degrees (`fe/canvas/tools/orbital.ts`, 0.5.0) | no window control for fill or phase (the format has both) |
| A-6-AC1 | A fishhook anchored to an atom keeps its 0.15 L gap after the atom moves | v1 | Full | anchored ends recomputed from the atom by `arrowEnds` (0.5.0) | |
| A-6-AC2 | Equilibrium SVG shafts separated by the style's bond spacing within 0.01 pt | v1 | Full | the equilibrium gap is `bondSpacing(style)` in `fe/canvas/render/arrow.ts` (read in code) | |

### A7 Templates, rings, brackets, shapes, tables, TLC, gels, biopolymers

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-7.1.1 | Ring palette 3 to 8, benzene, cyclopentadiene, chair cyclohexane | v1 | Partial | `RING_SPECS` ring3 to ring8 and benzene (`fe/canvas/tools/build.ts`, 0.4.0); cyclopentadiene and two chairs are templates (0.5.0) | cyclopentadiene and chairs are not ring tools |
| A-7.1.2 | Ring click on empty space, on an atom, on a bond | v1 | Full | `fe/canvas/tools/ring.ts`, `fuseRing`, `substituentRing`, `ringAtPoint` (0.4.0); turn 2 harness: fused naphthalene on the away side | |
| A-7.1.3 | Drag from an atom or bond rotates the ring around the anchor | v1 | None | | BUILD_NOTES lists ring rotation by drag as not built |
| A-7.1.4 | Mod+click places an aromatic ring with an inscribed circle | v1 | None | | not built |
| A-7.1.5 | Shift+click toggles the two Kekule forms | v1 | None | | not built |
| A-7.2.1 | Built-in template sets (amino acids L and D, sugars, nucleotides, polycycles, 60 aromatic heterocycles, perspective, conformers, glassware, crystal shapes) | v1 | Partial | 206 original templates in 9 categories (`be/data/templates/`, Insert > Template..., 0.5.0) | 47 heterocycles in all; no D amino acids, boat, Newman, sawhorse, stereocentre or crystal shape sets |
| A-7.2.2 | Template click on a bond or atom fuses by its anchor | v1 | None | templates land in free space (`fe/ui/template-dialog.ts`) | no fusing of a template onto an atom or bond |
| A-7.2.3 | User templates saved from a selection into a shared folder | v1 | Full | File > Save as Template to Library... (`library-save-template`, 0.12.0); `templates` folder in the data folder (0.5.0) | |
| A-7.2.4 | Template search by name and by substructure | v1 | Partial | the Template dialog has a search box by name (`fe/ui/template-dialog.ts`) | no substructure search of templates |
| A-7.3.1 | Square, round, curly and one-sided brackets dragged around content | v1 | Full | `bracket` tools with `shape` and `sides` (0.5.0) | |
| A-7.3.2 | Polymer brackets: SRU label n, connectivity, the other semantic kinds | v1 | Partial | a bracket crossing two bonds becomes `semantic: "sru"` with label `n`; double-click edits the label (`fe/canvas/tools/bracket.ts`, 0.5.0) | no UI for connectivity or the copolymer, mixture, multiple and other kinds (the format has them) |
| A-7.3.3 | Bracket cuts crossing bonds at right angles, tilting up to 30 degrees | v1 | None | | brackets never tilt |
| A-7.3.4 | Charge and state label at the upper right | v1 | Partial | `charge_label` in FORMAT.md | no control sets it |
| A-7.3.5 | Repeat count from a target average mass | v1 | None | `avg_mass` in FORMAT.md | moved to phase 9 in 0.5.0 and never built |
| A-7.4.1 | Line, polyline, rectangle, rounded rectangle, ellipse, circle, polygon, Bezier path, pen | v1 | Partial | `shape` (rect, round_rect, ellipse, polygon 3 to 12) and `line` (polyline, smooth) tools (0.5.0) | no free-form path or pen tool; Enter does not finish a polyline |
| A-7.4.2 | Stroke, dash, colour, fill, gradient, opacity, shadow | v1 | Partial | all drawn from the format (`fe/canvas/render/shape.ts`, `paint.ts`, 0.5.0) | no window control to set them |
| A-7.5 | Tables 1 to 50, cells with text or structures, Tab navigation, auto-grow | v1 | Partial | `table` tool up to `MAX_GRID = 50` (`fe/canvas/tools/table.ts`); stoichiometry tables (0.5.0) | no cell editing on the canvas (only Find and Replace changes cell text), no Tab or auto-grow |
| A-7.6.1 | TLC plate: lanes per 20 pt, origin and front lines, spots, live Rf | v1 | Full | `LANE_PT = 20`, `rfAt` in `fe/canvas/tools/tlc.ts`; Rf stored per spot (0.5.0) | |
| A-7.6.2 | TLC editing: drag spots, add or delete lanes, reorder, Alt-duplicate, resize spots | v1 | None | click adds a spot only | no spot dragging and no lane editing (0.5.0 gap) |
| A-7.6.3 | Lane labels; Rf exported as annotations | v1 | Partial | `lane.label` and `show_rf` in the format | no control for lane labels; Rf is in the document, not copied to `data` |
| A-7.6.4 | Gel electrophoresis object with ladder sizes | v1 | None | | no gel object |
| A-7.6-AC1 | A spot halfway between origin and front shows Rf 0.50 | v1 | Full | `rfAt` from height between origin and front (0.5.0) | |
| A-7.6-AC2 | Doubling the plate height keeps every Rf | v1 | Full | a spot stores its Rf, so resizing never changes it (FORMAT.md tlc) | |
| A-7.7.1 | Peptide, DNA, RNA or FASTA entry makes a sequence object | v1 | Partial | HELM entry makes an atom structure (`draw_from_helm`, Insert > Biopolymer from HELM..., 0.12.0) | no FASTA or one-letter entry and no sequence object |
| A-7.7.2 | Sequence display modes, bead chains, complementary strands, hover names | v1 | None | | not built |

### A8 Rendering rules

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-8.1 | Bond lines: butt caps at labels, round joins, mitres capped at 2 x line width | v1 | Partial | `fe/canvas/render/bond.ts` clips at the label box plus margin (0.4.0) | true mitre joins at implicit carbons are not drawn (round caps instead) |
| A-8.2 | Double bond placement rules 1 to 8, triple bonds, aromatic circle | v1 | Full | `fe/canvas/render/bond.ts` with ring perception in `fe/chem/rings.ts` (0.4.0) | |
| A-8.2-AC1 | Benzene's inner lines lie inside and are shorter | v1 | Full | turn 2 renderer screenshot render-benzene | |
| A-8.2-AC2 | Acetone C=O centred; trans-2-butene offset to the substituent side | v1 | Full | turn 2 renderer screenshots render-labels and render-overview | |
| A-8.3.1 | Wedge, hashed wedge (at least 3 strokes), plain hash, wavy geometry | v1 | Full | wide end `bold_width * 1.5`, `Math.max(3, ...)` strokes, wavy at amplitude 1.5 lw (`fe/canvas/render/bond.ts`) | |
| A-8.3.2 | Wedge wide end and bold bond ends cut to meet neighbouring bonds | v1 | Partial | wedges are drawn straight-cut | ends are not extended or cut to meet ring bonds |
| A-8.3.3 | Misplaced wedge reported without changing the drawing | v1 | Full | `misplaced_wedge` in Check Structure (`be/services/chem/check.py`, 0.6.0); turn 2 chem notes | |
| A-8.4 | Label alignment, automatic reversal, token reversal of nicknames, forced justification, charges on the right | v1 | Partial | `fe/canvas/render/label.ts`, `reverseLabel` in `fe/chem/label-text.ts`; `atom.label_side` (0.4.0) | no vertical labels; no window control to force a side |
| A-8.5 | Implicit carbon, collinear C, terminal methyl style, CH4 | v1 | Partial | label rules in `fe/canvas/render/label.ts`; Preferences > Drawing > Show carbon labels (0.4.0) | no allene dot style; "use Me" for terminal methyls is in the format (`terminal_carbon: "me"`) but not offered |
| A-8.6 | Hydrogen placement in labels | v1 | Partial | hydrogens follow or precede by side (`label.ts`) | the vertical placement for bonds from both sides is not built |
| A-8.7 | Bond crossings gap behind the upper bond | v1 | Full | crossing gaps by `bond.z` in `fe/canvas/render/bond.ts` (0.4.0) | |
| A-8.8 | Black on white, element colours optional, UI marks never exported, red emphasis colour | v1 | Partial | Colour atoms by element, element palettes (0.4.0, 0.12.0); marks on their own layer, exports from the model (0.7.0) | no colour picker, so no default emphasis red |
| A-8.9 | Hairline floor on screen, zoom 10 to 6400 percent, Mod+0 and Mod+1 | v1 | Full | `max(var(--fc-lw), calc(1px / var(--fc-zoom)))` in `fe/styles/canvas.css`; `ZOOM_MIN` 0.05 and `ZOOM_MAX` 64 in `fe/canvas/view.ts`; `zoom-fit`, `zoom-100` (0.4.0) | |

### A9 Drawing style settings

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-9.1 | Style values per document | v1 | Full | the style sheet table in FORMAT.md, `fe/engine/model.ts` `Style` (0.3.0) | |
| A-9.2 | "Journal standard (1996)" preset as the default, open metric-compatible font | v1 | Full | `STYLE_PRESETS['journal-1996']` 14.4, 0.6, 2.0, 1.6, 2.5, 18, Arimo 10 (`fe/engine/model.ts`); Arimo and Tinos bundled under OFL-1.1 (0.4.0) | |
| A-9.3 | Large screen, New document, journal variants and the serif variant | v1 | Full | nine presets in `STYLE_PRESETS` (0.4.0) | |
| A-9.4.1 | Apply style to document, rescaling about each fragment's centre | v1 | None | Preferences > Drawing > Default style sets new drawings only (four of the nine presets) | no command applies a style to an open drawing |
| A-9.4.2 | Apply style to selection, discard overrides option | v1 | None | | not built |
| A-9.4.3 | Styles stored in the document; export and import style files | v1 | Partial | `doc.presets` holds user presets (FORMAT.md) | no style file export or import |
| A-9-AC1 | A new document's style panel shows the nine 1996 values | v1 | Partial | Preferences > Drawing shows the default style with bond length, line width, bold width and label size | no per-document style panel with all nine values |
| A-9-AC2 | Large screen applied to a 14.4 pt benzene gives 30.0 pt edges and 1.6 pt lines in SVG | v1 | None | | no way to apply a preset to an existing drawing |

### A10 Selection and transformation

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-10.1.1 | Marquee and lasso, fully-inside by default, Alt for touched | v1 | Full | `select` (V) and `lasso` (L) tools, `touch: p.alt` in `fe/canvas/tools/select.ts` (0.4.0) | |
| A-10.1.2 | Click, Shift+click, double-click fragment, triple-click group or scheme | v1 | Partial | click, Shift toggle and double-click `selectFragment` in `select.ts` (0.4.0) | no triple-click selection of a group or a reaction scheme |
| A-10.1.3 | Mod+A selects all on the page, Escape clears | v1 | Full | `select-all` (`Mod+A`) (0.4.0) | |
| A-10.1.4 | Tab cycles objects in reading order; arrows move between atoms | v1 | Full | View > Focus Structure, Tab and arrow navigation in `fe/canvas/a11y/nav.ts` (0.4.0, rebuilt 0.12.0) | |
| A-10.1.5 | Mod+Alt+Tab toggles the selection tool and the previous tool | v1 | None | | not built |
| A-10.2.1 | Drag moves, Shift constrains, Mod+drag duplicates | v1 | Full | `mode: 'move'` with `duplicate: p.mod` in `select.ts` (0.4.0) | |
| A-10.2.2 | Dragging one atom stretches its bonds; Shift rotates it about its one neighbour | v1 | Full | the single-atom branch of the move in `select.ts` (0.4.0) | |
| A-10.3.1 | Rotation handle in 15 degree steps, free with Shift, angle readout, pivot on a chosen atom | v1 | Partial | rotate handle with `snapAngle(..., 15)` in `select.ts`; turn 2 harness: 40 snaps to 45 (0.4.0) | Alt (not Shift) gives free rotation; no Alt-click pivot atom |
| A-10.3.2 | Rotate 90 left and right, rotate by an exact angle | v1 | Partial | `rotate-90` (0.4.0) | one direction only; no Rotate by angle dialog |
| A-10.3.3 | Flip horizontal and vertical inverting wedges, "flip keeps wedges" toggle, status message | v1 | Partial | `flip-horizontal`, `flip-vertical`, `flipSelection` with `invertWedges` (`fe/canvas/tools/transform.ts`, 0.4.0) | `keepWedges` exists in code but no command or option offers it |
| A-10.3.4 | Labels stay upright when rotating | v1 | Full | labels are drawn from atom positions, never rotated (`fe/canvas/render/label.ts`) | |
| A-10.4.1 | Corner handles proportional, side handles distort, Scale dialog by percent or bond length | v1 | Partial | corner scale handles (`fe/canvas/tools/scale.ts`), Arrange > Scale... percent or bond length (`scale-selection`, 0.7.0) | no side handles (scaling is uniform from corners only, a 0.7.0 decision) |
| A-10.4.2 | "Scale text and line widths" off by default | v1 | Decision | Arrange > Scale Labels and Text with Structures (`scale-labels`) is on by default (0.7.0) | the owner's first desktop test asked for structures that grow as a whole; turning it off gives the spec behaviour |
| A-10.5.1 | Align six ways on the atom centroid | v1 | Full | `align-left` to `align-bottom`; centre and middle use each unit's reference point (`alignSelection` in `transform.ts`, 0.4.0) | |
| A-10.5.2 | Distribute horizontally or vertically | v1 | Full | `distribute-h`, `distribute-v` (0.4.0) | |
| A-10-AC1 | Flipping (R)-alanine keeps (R) | v1 | Full | `invertWedges` by default; turn 2 harness: flip inverting and keeping wedges | |
| A-10-AC2 | Scaling 200 percent doubles bonds and keeps 10 pt labels | v1 | Partial | true with Scale Labels and Text turned off | with the default on, labels grow to 20 pt (see A-10.4.2) |

### A11 Reaction scheme layout

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-11.1 | Scheme inferred from an arrow, or made from a selection, with reactants, products, agents and conditions | v1 | Full | Reaction > Perceive Reactions (`perceive-reactions`, `be/services/chem/reactions.py`, 0.5.0); Set Reaction Roles... (0.6.0) | |
| A-11.2 | Conditions above and below stay centred on a moved or stretched arrow | v1 | None | roles are object ids on the page (FORMAT.md) | moving an arrow leaves its condition text behind; only captions follow their target |
| A-11.3 | Arrow auto-stretch to the widest condition plus 2 x 7.2 pt | v1 | None | | not built |
| A-11.4 | Multi-step numbering (a), (b) and conditions as footnotes | v1 | None | multi-step perception chains steps (0.5.0) | no step letters and no footnote block |
| A-11.5 | Scheme line wrapping with a dog-leg or repeated component | v1 | None | imported multi-step CDXML is laid out as a chain (0.7.0) | no wrapping |
| A-11.6 | Space Reaction command | v1 | None | | not built |
| A-11.7 | Atom mapping display | v1 | Full | Map Atoms and Clear Atom Mapping, map numbers drawn (`map-atoms`, `clear-mapping`, 0.5.0) | |
| A-11.8 | Validation shown as a badge on the arrow | v1 | Partial | Check Balance... dialog and the derived `reactions` balance slot (0.5.0) | no badge on the arrow |
| A-11-AC1 | Space Reaction gives equal gaps and one centre line within 0.1 pt | v1 | None | | no Space Reaction |
| A-11-AC2 | Moving the arrow 30 pt moves its conditions 30 pt | v1 | None | | conditions do not follow the arrow |

### A12 Clean-up and layout

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-12.1 | Clean Up Structure (Shift+Mod+K), selection-aware, rings only when fully selected | v1 | Partial | `clean-structure` through `be/services/chem/layout.py` `clean(frag, ids)` (0.4.0, scored layout 0.7.0) | no `Shift+Mod+K` key; rotation onto 15 degree multiples not checked |
| A-12.2 | Stereochemistry kept, idempotent, other objects untouched | v1 | Full | `layout.restereo`; checked: L-alanine keeps its CIP label and SMILES after `clean`, a second run moves no atom more than 0.001 pt | |
| A-12.3 | Generate coordinates from connectivity with ring templates | v1 | Full | Structure > Lay Out Structure (`layout-structure`), CoordGen and RDKit candidates scored by `layout_score.py` (0.4.0, 0.7.0) | |
| A-12.4 | Overlap check after layout reported | v1 | Partial | the layout scorer counts touching atoms and crossings; Check Structure reports `overlapping_atoms` and `crossing_bonds` | no report is shown after a layout runs |
| A-12-AC1 | Cleaning an irregular cyclohexane gives a regular hexagon within 0.01 pt | v1 | Full | checked: a cyclohexane jittered by up to 3 pt cleaned to edges of 14.402 to 14.404 pt | |
| A-12-AC2 | Clean-up twice moves nothing by more than 0.01 pt | v1 | Full | checked: largest move on the second run 0.001 pt | |

### A13 Clipboard, export, printing, embedding

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-13.1.1 | Copy puts native data, SVG, PNG, SMILES, MOL V3000, RXN and caption text on the clipboard | v1 | Partial | Copy writes the native drawing, SMILES text and an HTML picture; Edit > Copy As has SMILES, CXSMILES, Molfile, InChI, InChIKey, SMARTS, SVG, PNG, CDXML; reactions copy as SMILES or RXN (`fe/app/clipboard.ts`, `clip-system.ts`, 0.7.0) | no EMF or PDF flavour; one Copy does not carry every flavour at once |
| A-13.1.2 | Paste prefers native, then MOL, SDF, RXN, SMILES, InChI, CML, FASTA, CDX, names | v1 | Partial | the paste plan reads native data, pictures with a drawing and every text format, names open Structure from Name (0.7.0, 0.9.0); Paste Special... (0.7.0) | no FASTA |
| A-13.1.3 | Paste at the pointer, else offset 10 pt | v1 | Full | paste at the pointer as one undo step; Duplicate offsets 10 pt (0.7.0) | |
| A-13.2.1 | SVG with text as text or paths, PDF 1.7 with PDF/A-2b option, EPS, EMF | v1 | Partial | SVG with WOFF subsets, PDF and EPS from `be/services/pictures/` (0.7.0) | no text-as-paths SVG option, no PDF/A, no EMF |
| A-13.2.2 | PNG 72 to 1200 dpi with transparency on by default, TIFF, JPEG, WebP, monochrome | v1 | Partial | PNG 72 to 600 dpi with pHYs, transparent or white (`fe/app/picture.ts`, Export Picture..., 0.7.0) | no 1200 dpi, TIFF, JPEG, WebP or monochrome; transparency is off by default (`transparentBackground: false`) |
| A-13.2.3 | Scope: selection, page, all pages, each page as a file | v1 | Partial | page, selection or each structure as its own file (0.7.0) | no multi-page export (only one page can be drawn) |
| A-13.2.4 | Native data embedded in SVG, PNG and PDF, with a preference to turn it off | v1 | Full | `embedded_source`, "Keep the editable drawing inside the file", Preferences > Files `embedEditable` (on) (0.7.0) | |
| A-13.3.1 | Windows OLE embedding server | v1 | Decision | | DEV_PLAN non-goal: no OLE server in this plan; structures travel as pictures and live structures that carry their source |
| A-13.3.2 | Elsewhere: pictures with embedded data, drop back to edit, Replace in document helper | v1 | Partial | pictures reopen and paste back editable (0.7.0); Copy as Live Structure and `formai://formchem/edit` for Form apps (0.12.0) | no system share or services menu entry and no Replace in document helper for other office programs |
| A-13.4 | Print with pages, scale, background, crop marks, poster tiling, preview | v1 | Partial | File > Print... at real size, page or selection (`print`, 0.7.0) | no scale, crop marks, tiling or preview |
| A-13-AC1 | 144 x 72 pt at 300 dpi gives a 600 x 300 PNG with alpha | v1 | Full | `pngSize` rounds points / 72 x dpi in `fe/app/picture.ts`; transparent background keeps alpha | |
| A-13-AC2 | Dragging that PNG back recreates the same atoms and coordinates | v1 | Full | the embedded drawing reopens with identical ids and coordinates (0.7.0 changelog, fexport) | |
| A-13-AC3 | Copy then paste into a text editor gives SMILES | v1 | Full | Copy puts SMILES as `text/plain` (0.7.0) | |

### A14 Undo, history and accessibility

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-14.1.1 | Unlimited undo up to 500 steps or 200 MB | v1 | Partial | `HISTORY_LIMIT = 500` in `be/services/store.py` (0.3.0) | no memory cap |
| A-14.1.2 | One step per gesture, nudges coalesce | v1 | Full | one transaction per gesture, `coalesce` keys merged by `be/services/ops.py` (0.3.0, 0.4.0) | |
| A-14.1.3 | Agent steps labelled and an "undo all agent changes since" command | v1 | Partial | agent steps labelled with the tool name; Agent Activity undoes the latest call (0.8.0) | no undo of every agent change since a point |
| A-14.1.4 | Undo history saved with the file on request | v1 | None | 20 saved versions per drawing (`be/services/history.py`) | the undo stack is never written to the file |
| A-14.1.5 | Selection restored with its step | v1 | Partial | the window keeps its selection across engine transactions | undo does not restore the selection of the step (not found in `fe/engine/client.ts`) |
| A-14.2.1 | Every tool and command reachable by keyboard | v1 | Full | Find a Command (`command-palette`), menus, tool keys (0.2.0, 0.4.0) | |
| A-14.2.2 | Keyboard drawing with an atom cursor, Enter plus arrow, hover keys on the cursor atom | v1 | Full | `fe/canvas/a11y/` controller and nav; the focused atom is the hover target (0.12.0) | |
| A-14.2.3 | Screen reader: accessible name, description, ARIA tree of atoms, announcements | v1 | Partial | the shared announcer and Describe Structure (`fe/ui/a11y-announcer.ts`, `be/services/describe.py`, 0.12.0) | no ARIA tree of atoms; not tried with a real screen reader |
| A-14.2.4 | "Type a structure" box for SMILES, names or formulas | v1 | Partial | Insert > Structure from SMILES... and Structure from Name (0.3.0, 0.9.0) | two dialogs, no formulas, inserted in free space not at the cursor |
| A-14.2.5 | High contrast, UI zoom 100 to 200 percent, 24 px targets, hover tolerance 0.3 L and 3 px | v1 | Partial | themes and element palettes (0.12.0); hit test `ATOM_RADIUS = 0.3` bond lengths and a bond tolerance of the drawn half width plus 3 px (`fe/canvas/hit.ts`, 0.4.0); 24 px dialog swatches (0.12.0) | no UI zoom setting independent of the canvas |
| A-14.2.6 | No information by colour alone; reduced motion | v1 | Full | Check Structure rows carry severity icons and codes; `prefers-reduced-motion` respected (0.6.0, 0.10.0) | |
| A-14-AC1 | Ethanol, a wedge and a PNG export without a mouse | v1 | Partial | ethanol built keyboard-only at the 0.12.0 exit run | the wedge and the export steps were not run as one keyboard pass |
| A-14-AC2 | A screen reader announces C2H6O after ethanol | v1 | Full | 0.12.0 exit: "Formula C2H6O. Name: ethanol..." read from the live region | |

### A15 Default key map

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-15.1 | Global Mod keys: N, O, S, Shift+S, P, W, Z, Shift+Z, Y, X, C, V, D, A, G, Shift+G, J, Shift+K, 0, 1, plus, minus, Shift+] and Shift+[ | v1 | Partial | bound in the command catalogue: S, Shift+S, P, Z, Shift+Z, Y, X, C, V, D, A, G, Shift+G, 0, 1, =, -, Shift+], Shift+[ | Mod+N, Mod+O, Mod+W, Mod+J and Shift+Mod+K are not bound |
| A-15.2 | Tool keys V, L, B, T, A, R, E, C, P; hover keys win; status bar says which applies | v1 | Partial | V, L, B, T, R, E, C bound (`fe/canvas/tools/index.ts`); hover keys take priority (0.4.0) | A is the atom label tool and arrows are W (0.5.0 decision); no pen tool for P; the status bar does not say whether a key will act on the hovered object |

### A16 MCP surface for the canvas

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-16.1 | Document verbs: create, open, save, list pages, page size, style preset, export | v1 | Partial | `new_document`, `open_document`, `save_document`, `list_open_documents`, `render`, `convert`; exports through `run_command` (0.8.0) | no page listing, page size or style preset tools |
| A-16.2 | Object verbs: list, get, delete, group, z-order, move, rotate, flip, scale, align, distribute | v1 | Partial | `get_atoms`, `delete`, `move`, `scale`, `align`; group, z-order, flip, rotate and distribute through `run_command` (0.8.0) | no object listing with bounding boxes |
| A-16.3 | Chemistry verbs: fragment from SMILES or MOL, atoms, bonds, labels, charges, lone pairs, bond type, fuse ring, template, clean up, layout | v1 | Partial | `draw_from_smiles`, `draw_from_molfile`, `add_atom`, `add_bond`, `set_atom`, `set_charge`, `set_stereo`, `clean_layout` (0.8.0) | no fuse-ring or attach-template tool |
| A-16.4 | Reaction verbs: make reaction, conditions, space reaction | v1 | Partial | `add_reaction`, `add_text`, `perceive_reactions` (0.5.0, 0.8.0) | no space reaction |
| A-16.5 | Annotation verbs: arrows with anchors, brackets, TLC with Rf, tables | v1 | Partial | `add_arrow` (0.8.0) | no bracket, TLC or table tools |
| A-16.6 | Render a PNG or SVG preview of a region | v1 | Full | `render` through the window's own renderer (0.8.0) | |
| A-16.7 | Every call returns ids and an undo step | v1 | Full | `agent_out.write_result` (0.8.0) | |

### A17 FormChem goes further

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-17.1 | Live style linting against a journal preset | v2 | None | | not built |
| A-17.2 | Semantic export by default | v1 | Full | `embedEditable` on by default (0.7.0) | |
| A-17.3 | Agent co-drawing with ghosted proposals and a diff view | v2 | None | the agent marks flash what a call changed (0.8.0) | no proposals to accept or reject |
| A-17.4 | Natural language commands routed through the MCP verbs | v2 | Partial | the Chat tab runs the MCP tools through a model the person configures (`be/services/chat/`, 0.2.0) | not in the command palette, needs an online model |
| A-17.5 | Version history on disk with visual diffs | v2 | Partial | 20 versions per drawing (`be/services/history.py`, 0.3.0) | no visual diff |
| A-17.6 | Real-time collaboration without a vendor cloud | v3 | None | | DEV_PLAN non-goal for this plan |
| A-17.7 | Scheme from an experimental paragraph | v2 | None | | not built |
| A-17.8 | Compound numbering across a project | v2 | None | | not built |
| A-17.9 | Smart paste with inverted colours for dark slides | v2 | None | | not built |
| A-17.10 | Generated alt text in SVG title and tagged PDF | v2 | Partial | SVG `<title>` carries the drawing title (`fe/app/picture.ts`); Describe Structure writes a summary (0.12.0) | the summary is not embedded in exports |
| A-17.11 | No flicker in drags, 60 fps to 1000 atoms | v2 | Partial | keyed SVG patching, a one-atom move patches 3 nodes in under 1 ms at 300 atoms (turn 2 render harness) | not measured at 1000 atoms; SVG, not GPU |
| A-17.12 | Plain open JSON file format with a documented schema | v1 | Full | `docs/FORMAT.md`, `.fchem` with `document.json` (0.3.0) | |
| A-17.13 | Template libraries as shared documents in a folder | v2 | Partial | templates in the data folder, the shared library (0.5.0, 0.12.0) | no signing or git discovery |
| A-17.14 | Keyboard-only drawing and screen reader output as first-class tested features | v1 | Partial | keyboard drawing and spoken output (0.12.0) | never run with a real screen reader |
| A-17.15 | Deterministic export: byte-identical SVG for the same document | v1 | Partial | pictures are drawn from the model, never the live canvas (`fe/app/picture.ts`, 0.7.0) | byte identity was not checked |
