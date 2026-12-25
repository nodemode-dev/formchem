# FormChem parity with the clean-room specs

This file scores FormChem 0.14.0 (`e531ae6`) row by row against the three clean-room specifications that describe the reference chemistry suite: spec A (the drawing and document canvas), spec B (the chemistry engine and file formats) and spec C (the suite beyond the 2D canvas). Every numbered requirement and every acceptance criterion in those specs is one row. It was first scored at 0.12.0 (main `bf54fcc`); phase 14 (0.14.0) took the rows scored Partial or None in the v1 slice as its work list, and its exit criterion is that every v1 row is Full or carries a written Decision.

## How the rows were scored

Evidence comes from reading the code and `CHANGELOG.md`, not from the other documents in `docs/`. Where a check was cheap it was run on 5 December 2026 against the 0.12.0 tree: engine functions called from a short script with the engine's own Python, the command line (`./formchem convert`), or values read straight from the code. Those rows say "checked". A row that leans on a check an earlier build agent recorded in its notes says so ("turn 2 harness", "integ5" and so on) and is not marked checked.

At 0.14.0 every v1 row was rescored on 6 December 2026 from the phase 14 agents' row tables (templates14, chem14, three14, export14, pages14, gesture14, labels14, style14, rx14) and the integration step's notes (integ14), with the code read where a note was unclear. A row is Full only when the feature works end to end in the window or through its route or tool; a row that was built but only read or type-checked, or that names a size or platform nobody measured, is a Decision that says so. Every v1 row still Partial or None after that became a Decision with one sentence saying what FormChem does instead or why the item is left out. v2 and v3 rows were rescored only where phase 14 touched them.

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

## Summary

684 rows: 263 from spec A, 182 from spec B and 239 from spec C. Of the 560 v1 rows, 443 are Full (79 percent) and 117 carry a written Decision; none is Partial or None, which meets phase 14's exit criterion. At 0.12.0 the same rows were 286 Full (51 percent), 192 Partial, 75 None and 7 Decision: phase 14 moved 157 v1 rows to Full and wrote a Decision for the other 110.

| Spec | Slice | Full | Partial | None | Decision | Rows |
| --- | --- | --- | --- | --- | --- | --- |
| A canvas | v1 | 208 | 0 | 0 | 44 | 252 |
| A canvas | v2 | 0 | 5 | 5 | 0 | 10 |
| A canvas | v3 | 0 | 0 | 1 | 0 | 1 |
| B engine | v1 | 132 | 0 | 0 | 39 | 171 |
| B engine | v2 | 1 | 6 | 3 | 1 | 11 |
| B engine | v3 | 0 | 0 | 0 | 0 | 0 |
| C suite | v1 | 103 | 0 | 0 | 34 | 137 |
| C suite | v2 | 21 | 20 | 42 | 0 | 83 |
| C suite | v3 | 0 | 1 | 18 | 0 | 19 |

| Totals | Full | Partial | None | Decision | Rows |
| --- | --- | --- | --- | --- | --- |
| Spec A | 208 | 5 | 6 | 44 | 263 |
| Spec B | 133 | 6 | 3 | 40 | 182 |
| Spec C | 124 | 21 | 60 | 34 | 239 |
| v1 | 443 | 0 | 0 | 117 | 560 |
| v2 | 22 | 31 | 50 | 1 | 104 |
| v3 | 0 | 1 | 19 | 0 | 20 |
| All | 465 | 32 | 69 | 118 | 684 |

What the numbers say:

- The canvas (spec A) gained what chemists missed most at 0.12.0: journal styles applied to a drawing, Space Reaction with conditions that follow their arrow, footnotes and wrapping, ring and template fusion gestures, atom and bond properties, condensed labels, multi-page documents, table and TLC editing, and journal-ready pictures. Its Decisions are deliberate shapes of the app (layers, a pen tool, side handles, the fixed key map) and a few items built but not run in a window.
- The chemistry engine (spec B) adds CIAAW weights, seven adducts, found elemental analysis, axial chirality, polymer formulas, condensed labels, spectra tables and typed agent tools. Its Decisions are the CIP hard set (91.6 percent against the spec's 98, recorded as measured), name coverage, link nodes and variable attachment (a file contract change), the reference suite's own formats under the clean-room rule, and claims no one measured across platforms or at a million records.
- Spec C's 3D rows (live link, energy terms, constraints, surfaces, bond rotation, CIF packing, proteins) and the reference tools are Full. Its Decisions are the sheet document and spreadsheets (the structure database does that work), office round trips nobody ran, platform builds not made and sizes not measured. Most v2 and v3 rows are None, as the plan intends.
- The eight Decision rows from 0.12.0 stand: the free arrow angle with Shift to snap (A-6.2.3), Scale Labels and Text on by default (A-10.4.2), no Windows OLE server (A-13.3.1), the molfile chiral flag 0 read as absolute (B-5.5.2), NMR increments while plan question Q8 is open (B-12.1.2), no self-written tests by the owner's rule (B-18.3, and B-19.11 in v2) and the one-time consent click for an outside agent (C-9.1-AC1).

## Spec A: the drawing and document canvas

### A2 Document model

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-2.1.1 | Document file: settings, ordered pages, resources, metadata | v1 | Decision | `.fchem` zip with `document.json`, `media/`, `thumbs/` (`be/services/package.py`, `fe/engine/model.ts` `FormChemDocument`, 0.3.0); the undo history saved on request as `meta.undo_journal` (`be/services/store.py` `_journal`, `save-undo-history`, 0.14.0) | Fonts and colours are stored by value in the document style and on each object, so FormChem keeps no separate font or colour resource table. |
| A-2.1.2 | Page mode: Letter in en-US, A4 elsewhere, portrait, 36 pt margins | v1 | Full | `fe/engine/model.ts` `pageSizeFor`, `emptyPage` (0.3.0) | |
| A-2.1.3 | Poster mode (1 to 20 pages, up to 5000 pt) and auto-grow canvas | v1 | Full | File > Page Setup... poster mode (1 to 20 tiles, 5000 pt cap) and auto-grow (`fe/ui/page-setup-dialog.ts`, `page-setup`, 0.14.0); pages14 window check: 3 x 1 Letter gave 1836 x 792 pt | |
| A-2.1.4 | One active style per document, per-object overrides kept | v1 | Full | `doc.style` and object `style` overrides, `fe/engine/model.ts` `resolveStyle` (0.4.0) | |
| A-2.1-AC1 | New en-GB document is one A4 portrait page with 36 pt margins | v1 | Full | `pageSizeFor(locale)` gives A4 for every locale but en-US, `emptyPage` margins 36 (read in code) | |
| A-2.1-AC2 | Switching page mode to auto-grow never moves objects | v1 | Full | `page-setup {auto}`; `fe/canvas/view.ts` `pageBox` grows left and up as well (0.14.0); pages14 window check: every atom unmoved | |
| A-2.2.1 | Add, duplicate, delete and reorder pages | v1 | Full | `new-page`, `duplicate-page`, `delete-page`, `move-page-left`, `move-page-right`, View > Pages, the page strip with drag reordering (`fe/ui/page-strip.ts`, `fe/app/documents.ts` page edits, each one undo step, 0.14.0); pages14 window check | |
| A-2.2.2 | Page size and orientation per page | v1 | Full | Page Setup for this page or all pages, `page-setup` params, MCP `set_page` (0.14.0); checked 842 x 595 on one page | |
| A-2.2.3 | Header and footer with page, count, file and date fields | v1 | Full | Page Setup header and footer, drawn on the paper (`fe/ui/page-furniture.ts` `furnitureOf`, `{page}`, `{pages}`, `{file}`, `{date}`), printed and in full-page pictures (`fe/app/picture.ts` `PictureOptions.furniture`, 0.14.0); pages14 window check "Scheme page 2 of 3"; cropped picture exports carry none by design | |
| A-2.2.4 | Fit page to drawing | v1 | Full | `fit-page-to-drawing`, `fitPageEdit`, MCP `fit_page_to_drawing` (0.14.0); checked 145.44 x 104.43 pt and undo | |
| A-2.3.0 | Every object: stable id, type, bounds, z, visibility, lock, colour, name, annotations | v1 | Full | FORMAT.md Objects (`id`, `kind`, `name`, `hidden`, `locked`, `color`, `style`, `data`), `fe/canvas/render/bounds.ts` (0.3.0 to 0.5.0) | |
| A-2.3.1 | Fragment with atoms, bonds and decorations | v1 | Full | `fragment` kind (0.3.0), renderer `fe/canvas/render/atom.ts`, `bond.ts` (0.4.0) | |
| A-2.3.2 | Text block | v1 | Full | `text` kind, `fe/canvas/render/text.ts`, tool `text` (0.4.0) | |
| A-2.3.3 | Arrow | v1 | Full | `arrow` kind, 15 types, `fe/canvas/render/arrow.ts` (0.5.0) | |
| A-2.3.4 | Plus sign and reaction symbols | v1 | Full | `plus` kind with `plus`, `equals`, `dot`, `bullet` (0.5.0) | |
| A-2.3.5 | Bracket | v1 | Full | `bracket` kind, tools `bracket-square`, `bracket-round`, `bracket-curly` (0.5.0) | |
| A-2.3.6 | Orbital | v1 | Full | `orbital` kind, `fe/canvas/render/orbital.ts` (0.5.0) | |
| A-2.3.7 | Shape | v1 | Full | `shape` and `line` kinds, `fe/canvas/render/shape.ts` (0.5.0) | |
| A-2.3.8 | Table | v1 | Full | `table` kind, `fe/canvas/render/table.ts` (0.5.0) | |
| A-2.3.9 | TLC plate and electrophoresis gel | v1 | Decision | `tlc` kind (0.5.0) with spot and lane editing (`fe/canvas/tools/tlc.ts`, 0.14.0) | FormChem draws TLC plates but has no electrophoresis gel object; a gel is placed as an image or drawn with shapes and text. |
| A-2.3.10 | Biopolymer sequence object | v1 | Decision | Insert > Biopolymer from HELM... (`fe/ui/helm-dialog.ts`, 0.12.0) and FASTA files and paste (`be/services/chem/io.py` `_read_fasta`, 0.14.0) place the full atom structure | Sequences become atom structures that every analysis and format understands; FormChem keeps no separate sequence object, and Copy as HELM gives the sequence back. |
| A-2.3.11 | Embedded image, linked or embedded | v1 | Decision | `image` kind, PNG, JPEG, GIF, WebP, SVG kept in the package (`insert-image`, 0.5.0) | Images are embedded in the `.fchem` package so a drawing stays whole when it is moved or shared; linked images are left out. |
| A-2.3.12 | Group | v1 | Full | `group` kind, `fe/app/object-commands.ts` (0.5.0) | |
| A-2.3.13 | Reaction scheme (semantic grouping) | v1 | Full | `page.reactions` steps with roles, `perceive-reactions` (0.5.0), `set-reaction-roles` (0.6.0) | |
| A-2.4.1 | Group (Mod+G) and Ungroup (Shift+Mod+G) restoring z-order | v1 | Full | `group`, `ungroup` in `fe/app/object-commands.ts` (0.5.0); turn 3 harness: ungroup restores members in place | |
| A-2.4.2 | Nesting, outermost-first click, drill down, Escape up a level | v1 | Full | `groupHit` picks the outermost group (0.5.0); a second click drills one level (`drillTarget`), Escape selects the parent (`parentSelection`) in `fe/canvas/tools/select.ts` (0.14.0); gesture14 window check | |
| A-2.4.3 | Integral group flag | v1 | Full | Arrange > Integral Group (`group-integral`), selection never drills into an integral group (`integralIn`, 0.14.0); gesture14 window check | |
| A-2.4.4 | Transforming a group transforms every member | v1 | Full | `mapSelection` in `fe/canvas/tools/transform.ts` (0.5.0) | |
| A-2.5.1 | Bring to Front, Send to Back, Forward, Backward | v1 | Full | Arrange menu commands in `fe/app/object-commands.ts`, `Shift+Mod+]` and `Shift+Mod+[` (0.5.0) | |
| A-2.5.2 | Bond z-order at crossings; F on a hovered bond | v1 | Full | `bond.z`, hover key F in `fe/canvas/tools/hotkeys.ts` `bondKey`, crossing gap in `fe/canvas/render/bond.ts` (0.4.0) | |
| A-2.6 | Optional layer list per page | v1 | Decision | pages, groups and the per-object `hidden` and `locked` flags (FORMAT.md Objects) | FormChem has no layers: separate pages, groups and hiding or locking objects do that work, and a layer list would change the file contract that other Form apps read. |
| A-2.6-AC1 | Hiding a layer hides its objects; locking prevents selection | v1 | Decision | `hidden` and `locked` on each object | No layers (see A-2.6); hiding and locking work per object. |
| A-2.6-AC2 | A file with layers opens in a build without them | v1 | Decision | | No layers (see A-2.6), so no FormChem file carries them. |

### A3 Coordinates, snapping and fixed geometry

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-3.1 | Double-precision model coordinates, screen rounding never written back | v1 | Full | ops carry plain numbers; `fe/canvas/view.ts` converts at the edge only (0.4.0) | |
| A-3.2 | Fixed bond length on by default, toggle for free length | v1 | Full | new bonds use `style.bond_length` (`fe/canvas/tools/build.ts` `bondTo`, `freeBond`); Structure > Fixed Bond Length toggle, remembered (`fe/canvas/tools/modes.ts`, `fixed-bond-length`, 0.14.0); checked a 40.0 pt bond with it off | |
| A-3.3 | Fixed angles in 15 degree steps, Alt frees one drag | v1 | Full | `snapBondAngle` in `fe/canvas/tools/common.ts`, Alt is `p.alt` (0.4.0) | |
| A-3.4 | Chain angle 120 degrees | v1 | Full | `style.chain_angle` 120 in every preset (`fe/engine/model.ts` `STYLE_PRESETS`) | |
| A-3.5 | Grid off by default, 7.2 pt or 2 mm, free objects snap, atoms only on request | v1 | Full | View > Grid with seven types and spacing presets, Snap to Grid (`fe/canvas/grid.ts`, `fe/ui/grid-dialog.ts`, 0.7.0); grid hidden by default and View > Grid > Snap Atoms to Grid (`snapAtomsOn`, `snap-atoms-to-grid`, `snapAtomPoint` in `select.ts`, 0.14.0); any spacing, 2 mm included, can be typed | |
| A-3.6 | Smart guides within 4 px while dragging | v1 | Full | rulers and hand-placed guides (0.5.0); View > Smart Guides for non-chemical objects within 4 screen px (`select.ts` `smartGuides`, `GUIDE_PX`, 0.14.0); gesture14 window check | |
| A-3.7 | Nudge 1 pt, Alt 10 pt, Shift 0.1 pt | v1 | Full | `NUDGE` in `fe/canvas/tools/select.ts` (0.14.0); the keyboard cursor gives arrows back on a pointer click (`fe/canvas/a11y/controller.ts`, 0.14.0); integ14 window check 1, 0.1 and 10 pt | |
| A-3-AC1 | A 37 degree drag gives a 30 degree bond of exactly 14.4 pt | v1 | Full | `snapBondAngle`; turn 2 tools harness: 37 gives 30 at 14.4 pt | |
| A-3-AC2 | With Alt the same drag stays at 37 degrees | v1 | Full | turn 2 tools harness: Alt keeps 37 | |

### A4 Bond drawing

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-4.1.1 | Single bond tool | v1 | Full | `BOND_KINDS.single` in `fe/canvas/tools/build.ts`, rail Bonds (0.4.0) | |
| A-4.1.2 | Double bond tool | v1 | Full | `BOND_KINDS.double` (0.4.0) | |
| A-4.1.3 | Triple bond tool | v1 | Full | `BOND_KINDS.triple` (0.4.0) | |
| A-4.1.4 | Quadruple bond (palette only) | v1 | Full | order 4 is drawn (`fe/canvas/render/bond.ts`); tool `bond-quadruple` in the bond palette (`build.ts` `BOND_KINDS`, 0.14.0) | |
| A-4.1.5 | Solid wedge | v1 | Full | `BOND_KINDS.wedge`, hover W (0.4.0) | |
| A-4.1.6 | Hashed wedge | v1 | Full | `BOND_KINDS.hash`, hover H (0.4.0) | |
| A-4.1.7 | Plain hashed bond | v1 | Full | `bond.hashed` is drawn (`fe/canvas/render/bond.ts`); tool `bond-hashed` (0.14.0) | |
| A-4.1.8 | Wavy bond | v1 | Full | `BOND_KINDS.wavy`, hover Y (0.4.0) | |
| A-4.1.9 | Bold bond | v1 | Full | `BOND_KINDS.bold`, hover B (0.4.0) | |
| A-4.1.10 | Hollow wedge | v1 | Full | `stereo: "hollow"` is drawn; tool `bond-hollow`, a second click reverses it (0.14.0) | |
| A-4.1.11 | Dashed bond | v1 | Full | `BOND_KINDS.dashed`, hover D (0.4.0) | |
| A-4.1.12 | Dative bond with arrowhead | v1 | Full | `BOND_KINDS.dative` (0.4.0) | |
| A-4.1.13 | Crossed double bond | v1 | Full | `stereo: "either"` is drawn and read from files; tool `bond-crossed` (0.14.0) | |
| A-4.1.14 | Aromatic bond and ring circle | v1 | Full | `BOND_KINDS.aromatic` (order 1.5), hover 4, `style.aromatic_circle` and Preferences > Chemistry > Aromatic rings drawn as (0.4.0) | |
| A-4.1.15 | Query bonds, topology and reacting-centre flags | v1 | Full | Structure > Query bond commands `set-query-bond-*`, hover 0 (0.6.0); `bond.topology`, `bond.reacting` from Map Atoms (0.5.0) | |
| A-4.2.1 | Click on empty canvas: bond at 30 degrees, both ends carbon | v1 | Full | `BondTool.click` calls `freeBond(..., 30, ...)` in `fe/canvas/tools/bond.ts` (0.4.0) | |
| A-4.2.2 | Click an atom: grow at the next angle until full, then a status hint | v1 | Full | `growBond`; `isFull` and `valenceRoom` stop at full valence and the ignored click flashes "That atom has no room for another bond." (`fe/canvas/tools/build.ts`, 0.14.0); gesture14 window check: 5 clicks on C leave 4 bonds | |
| A-4.2.3 | Drag snaps to 15 degrees free, 30 degrees relative, preferring 120 | v1 | Full | `snapBondAngle(raw, { refs, ideal })` in `BondTool.dragDraft` (0.4.0) | |
| A-4.2.4 | Drag onto an atom connects, or raises an existing bond's order | v1 | Full | `bondTo` with `target`, `raiseOrder` (0.4.0) | |
| A-4.2.5 | Click a bond's middle: double, cycle position, reverse wedge, convert | v1 | Full | `clickBond` with `DOUBLE_CYCLE` and `reverseBond` (0.4.0) | |
| A-4.2.6 | Double-click a bond cycles single, double, triple | v1 | Full | a single click with the single bond tool cycles 1, 2, 3 (`ORDER_CYCLE`); a double-click with any bond tool cycles the order as one undo step (`fe/canvas/tools/bond.ts` `cycleOrder`, 0.14.0); gesture14 window check | |
| A-4.2.7 | Drag single over an existing single end to end makes it double | v1 | Full | `dragDraft` finds the existing bond and `raiseOrder` (0.4.0) | |
| A-4.2.8 | Escape cancels a drag with no undo entry | v1 | Full | `BondTool.key` cancels and clears the preview (0.4.0) | |
| A-4.3 | Next sensible angle rules (0, 1, 2, 3 or more neighbours, triple, rings) | v1 | Full | `nextDirection`, `bestDirection` in `fe/canvas/tools/build.ts` (0.4.0); `isCrowded` places the bond and says in the status bar that the atom is crowded when the largest gap is under 60 degrees (bond and chain tools, 0.14.0) | |
| A-4.3-AC1 | Five clicks on a bond end give a 120 degree zig-zag chain | v1 | Full | turn 2 tools harness: five clicks give a 120 degree zig-zag | |
| A-4.3-AC2 | Clicking an aromatic ring atom adds a radial substituent | v1 | Full | `bestDirection` takes the external bisector of the ring bonds | |
| A-4.4 | Chain tool with live count, phase flip and typed count | v1 | Full | `fe/canvas/tools/chain.ts` (0.4.0); integ4 saw the count "10" during a drag, turn 2 harness typed count | |
| A-4.5 | Bond hover keys 1, 2, 3, 4, 0, W, H, Y, B, D, C, L, R, F, Shift+digit, Shift+B, Delete, / | v1 | Full | `bondKey` and `HOVER_KEY_MAP` in `fe/canvas/tools/hotkeys.ts` (0.4.0); `/` opens Bond Properties (`fe/ui/bond-properties.ts`, 0.14.0); labels14 window check | |
| A-4.6.1 | Dragging a bond end onto an atom within 0.25 bond lengths merges them | v1 | Full | `MERGE_FRACTION = 0.25`, `mergeAtoms` in `fe/canvas/tools/select.ts`; `bondTo` merges at the end (0.4.0) | |
| A-4.6.2 | Mod+J joins two selected atoms of different fragments | v1 | Decision | Structure > Join Atoms, `Shift+Mod+J` (`select.ts` `joinAtoms`, `join-atoms`, 0.14.0); checked 2 fragments to 1 | Join Atoms is on `Shift+Mod+J` because `Mod+J` opens FormChem's terminal dock. |

### A5 Atoms, labels, text and decorations

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-5.1.1 | Atom hover letters (C N O S P F I H B K, L, Shift+B, R, A, Q, X, M, D) | v1 | Full | `ATOM_LETTERS`, `ATOM_SHIFT_LETTERS` in `fe/canvas/tools/hotkeys.ts` (0.4.0, query letters 0.6.0) | |
| A-5.1.2 | Two-letter symbols within 600 ms with a pending tooltip | v1 | Full | `TWO_LETTER_MS = 600`, `pending` in `atomKey` (0.4.0); `onPendingElement` and the pending tip near the pointer (`fe/ui/atom-properties.ts` `PendingTip`, 0.14.0); labels14 window check "N now; a second letter within 0.6 s makes Ne Na Ni ..." | |
| A-5.1.3 | Digits attach chains; Shift+digit rings; Alt+Shift+digit spiro; Alt+B phenyl | v1 | Full | `addChain`, `substituentRing`, `spiroRing` in `atomKey` (0.4.0) | |
| A-5.1.4 | Plus, minus, period, colon on an atom | v1 | Full | `shiftCharge`, radical toggle, lone pairs 0 to 4 (0.4.0) | |
| A-5.1.5 | Apostrophe toggles the atom number | v1 | Full | hover `'` writes atom `show_number` and `number` (FORMAT.md, `fe/canvas/tools/hotkeys.ts`, 0.14.0); labels14 window check | |
| A-5.1.6 | Enter edits the label; Space reverts to carbon; Delete removes | v1 | Full | `atomKey` cases `Enter`, `' '`, `Delete` (0.4.0) | |
| A-5.1.7 | Slash opens the atom properties panel | v1 | Full | hover `/` and Structure > Atoms > Atom Properties... (`fe/ui/atom-properties.ts` `openAtomProperties`, 0.14.0); labels14 window check | |
| A-5.1.8 | Equals opens the abbreviation picker | v1 | Full | Structure > Contract Abbreviation... (0.6.0); hover `=` opens the picker with a drawn preview (`setHoverPanels`, 0.14.0); labels14 window check, CH2CH2OH read as a condensed formula | |
| A-5.1.9 | Key map published in one editable table with conflicts shown | v1 | Decision | `HOVER_KEY_MAP` in `fe/canvas/tools/hotkeys.ts`; Help > Keyboard Shortcuts lists the command keys, both hover key tables and every key conflict (`fe/ui/help-dialogs.ts`, 0.14.0) | The key map is published with its conflicts but is fixed, so every FormChem window, the manual and the wiki give the same keys; keys are not editable. |
| A-5-AC1 | O on a methyl gives OH, drawn OH or HO by bond direction | v1 | Full | `fe/canvas/render/label.ts` sides; turn 2 tools harness "hover O" | |
| A-5-AC2 | N then A within 600 ms is Na; after 1 s it is the any-atom query | v1 | Full | `atomKey` pending pair; turn 2 tools harness ran both | |
| A-5.2 | Periodic table popover (Shift+Mod+E) as the atom tool, recent elements row | v1 | Full | `periodic-table-tool` on `Shift+Mod+E`, `openElementPicker` with a recent row, `ELEMENT_TOOL_DEF` (`fe/ui/periodic-grid.ts`, 0.14.0); labels14 window check: Si picked and placed | |
| A-5.3.1 | Label parsed into symbols, counts, charges and abbreviations | v1 | Full | `splitLabel`, `tokenize` in `fe/chem/label-text.ts`; `abbrev.resolve` falls back to the condensed grammar (`be/services/chem/condensed.py` `parse`, 0.14.0); checked CH2CH2OH, (CH2)3CH3, C(O)NHMe | |
| A-5.3.2 | Digits after a symbol or bracket become subscripts | v1 | Full | label runs in `fe/chem/label-text.ts`, drawn by `fe/canvas/render/label.ts` (0.4.0) | |
| A-5.3.3 | Trailing sign (with digit) becomes a superscript charge | v1 | Full | `CHARGE_TAIL` in `splitLabel` (0.4.0) | |
| A-5.3.4 | Leading digits become an isotope left superscript | v1 | Full | the isotope match in `splitLabel` (0.4.0) | |
| A-5.3.5 | Known abbreviations expand internally and render as typed | v1 | Full | `convert.to_mol` merges `abbrev.template` for a labelled atom (0.6.0) | |
| A-5.3.6 | Alt+click marks a different attachment character | v1 | Decision | the attachment is the first heavy atom, or the last for a reversed label such as HOCH2, and two-bond labels attach at both ends (`condensed.py`, 0.14.0) | FormChem picks the attachment from the way the label is written and gives no Alt+click to move it. |
| A-5.3.7 | Meaningful labels become contracted groups; others flagged uninterpreted | v1 | Full | library and condensed labels become chemistry through `convert.to_mol` (0.14.0); other text is flagged `unknown_label` (`be/services/chem/check.py`, 0.6.0) | |
| A-5.3.8 | Empirical formulas typed on an atom stay text and are flagged | v1 | Full | `condensed.empirical` in `convert.to_mol` keeps C6H12O6 as text with its own formula message, out of the formula and masses (0.14.0); checked | |
| A-5.3.9 | Per-character subscript, superscript and normal shortcuts | v1 | Decision | texts and captions open in the formatted editor with per-character keys (`fe/canvas/text-editor.ts` `openRuns`, the text tool, 0.14.0); checked H2SO4 runs | Texts and captions take per-character formatting; atom labels are plain strings in the format and get their subscripts from the label rules, so they have no per-character overrides. |
| A-5.3.10 | Subscripts 75 percent shifted 25 percent; superscripts shifted 40 percent | v1 | Full | `SUB_SCALE`, `SUB_SHIFT`, `SUP_SHIFT` in `fe/canvas/render/label.ts` (0.4.0) | |
| A-5.3-AC1 | CO2Et renders with subscript 2 and adds C3H5O2 | v1 | Full | `abbrev.resolve("CO2Et")` gives `*C(=O)OCC` (checked) | |
| A-5.3-AC2 | SO3- renders subscript 3 and superscript minus | v1 | Full | `splitLabel("SO3-")` keeps 3 in the body and `-` as the charge (read in code) | |
| A-5.3-AC3 | Enter with no atom hovered repeats the last label at the last atom | v1 | Decision | Enter with nothing hovered reopens the label box at the last atom a hover key touched, filled with the last label (`fe/canvas/tools/hotkeys.ts` `hoverKey`, 0.14.0) | Built in 0.14.0 but only read and type-checked, never driven in a window, so it is not scored Full. |
| A-5.4.1 | Built-in list of at least 150 abbreviations | v1 | Full | 221 entries with 27 residue codes and 5 nucleobase codes (`be/services/chem/abbrev_data.py`, 0.14.0); checked | |
| A-5.4.2 | Define an abbreviation from a selection; shared user library file | v1 | Full | Structure > Define Abbreviation... from a selection with one bond or from SMILES, written to `abbreviations.json` (`abbrev.save_user`, POST `/api/analysis/abbreviations`, 0.14.0); labels14 window check | |
| A-5.4.3 | Expand Label and Contract Label | v1 | Full | `expand-abbreviation`, `contract-abbreviation` in `fe/app/chem-commands.ts` (0.6.0) | |
| A-5.5 | Hydrogen display rules (heteroatom H, carbon H, explicit H atoms) | v1 | Full | `show_hetero_h`, implicit carbon rules in `fe/canvas/render/label.ts`, Preferences > Chemistry > Show implicit hydrogens (0.4.0) | |
| A-5.6.1 | Charges upper right or in the free gap at 0.4 bond lengths, draggable | v1 | Decision | `fe/canvas/render/atom.ts` gap placement at 0.4 L and `atom.charge_angle`, set in Atom Properties (0.14.0) | The charge goes in the free gap by itself and its angle is typed in Atom Properties; there is no drag gesture on the charge glyph. |
| A-5.6.2 | Circled charges option; magnitude before sign | v1 | Full | `style.charge_circle` drawn (`atom.ts`); `labelText` writes 2+; Structure > Atoms > Circled Charges (`toggle-circled-charges`, 0.14.0) | |
| A-5.6.3 | Radicals: one dot, two dots placed like charges | v1 | Full | `atom.radical` drawn in `atom.ts`, hover period (0.4.0) | |
| A-5.6.4 | Lone pairs at 0.33 bond lengths, 1.5 pt apart, up to 4, bar style | v1 | Full | `atom.ts` lone pairs at 0.33 L, separation 1.5; Structure > Atoms > Lone Pairs as Bars (`toggle-lone-pair-bars`, 0.14.0) | |
| A-5.6.5 | Isotope left superscript | v1 | Full | `splitLabel`, `atom.isotope` (0.4.0) | |
| A-5.6.6 | Atom and mapping numbers at 70 percent in the free gap | v1 | Full | map numbers at 0.7 of the label size (0.5.0); atom numbers at 70 percent in the free gap (`atom.ts`, 0.14.0); labels14 window check | |
| A-5.6.7 | Dropped symbols attach to the nearest atom or become graphics | v1 | Decision | charges, radicals and lone pairs set by hover keys and Atom Properties; Insert > Symbol places graphic symbols (0.14.0) | Atom decorations are set on the atom itself rather than dropped from a palette, so there is no drop gesture. |
| A-5.7.1 | Text tool creates a caption; clicking an atom edits its label | v1 | Full | `text` and `caption` tools (`fe/canvas/tools/caption.ts`, 0.4.0 and 0.5.0) | |
| A-5.7.2 | Alignment, line spacing, bold, italic, underline, colour, sub, sup, Greek picker, formula style | v1 | Full | runs with `b`, `i`, `u`, `sub`, `sup`, `color`; `align`; `line_spacing`; `formula` (FORMAT.md); justified text (`fe/canvas/render/text.ts`), Format > Text commands, Line Spacing..., Greek and symbol strip in the editor, `set-colour` (0.14.0); style14 window check | |
| A-5.7.3 | Captions attached to a structure move with it | v1 | Full | caption `target` and `offset`, followed in `fe/canvas/tools/transform.ts` (0.5.0) | |
| A-5.7.4 | Bold compound numbers and Renumber compounds | v1 | Full | Ctrl-click with the caption tool adds the next number (`caption.number`, 0.5.0); Arrange > Renumber Compounds (`renumber-compounds`, `fe/app/object-commands.ts` `renumberOps`, 0.14.0); checked 2, 1 became 1, 2 | |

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
| A-6.2.4 | Hover handles for ends, bend (with degree readout) and head size | v1 | Decision | end and bend handles in `fe/canvas/tools/handles.ts` (0.5.0) | Arrow heads take their size from the document style and the arrow's `head_length` and `head_width`; there is no handle that drags the head size. |
| A-6.3 | Curved arrows anchored to atoms, lone pairs, bonds and forming bonds; 0.15 L gaps; 90 degree default; semantic record | v1 | Full | `anchors.tail` and `anchors.head`, `fe/canvas/render/anchors.ts` `arrowEnds` (0.5.0) | |
| A-6.4.1 | Plus sign 0.6 bond lengths, snapping to the reaction centre line | v1 | Full | `plus` default size 0.6 L, snaps to the neighbour's centre line (`fe/canvas/tools/plus.ts`, 0.5.0) | |
| A-6.4.2 | Equals, arrow-equals, heat and light presets, dot and bullet | v1 | Full | `equals`, `dot`, `bullet` symbols (0.5.0); Insert > Symbol > Heat, Light and Arrow-Equals placed above the selected arrow (`insert-heat`, `insert-light`, `insert-arrow-equals`, 0.14.0); style14 check | |
| A-6.5 | Orbital palette with filled, hollow, shaded, phase, attached to atoms in 15 degree steps | v1 | Full | s, p, d, dz2, sp, sigma, pi tools; `atom` attachment; rotation snapped to 15 degrees (`fe/canvas/tools/orbital.ts`, 0.5.0); Format > Object Style... sets orbital fill and phase (`fe/ui/object-style-dialog.ts`, 0.14.0; the dialog was driven for shapes, its orbital rows read) | |
| A-6-AC1 | A fishhook anchored to an atom keeps its 0.15 L gap after the atom moves | v1 | Full | anchored ends recomputed from the atom by `arrowEnds` (0.5.0) | |
| A-6-AC2 | Equilibrium SVG shafts separated by the style's bond spacing within 0.01 pt | v1 | Full | the equilibrium gap is `bondSpacing(style)` in `fe/canvas/render/arrow.ts` (read in code) | |

### A7 Templates, rings, brackets, shapes, tables, TLC, gels, biopolymers

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-7.1.1 | Ring palette 3 to 8, benzene, cyclopentadiene, chair cyclohexane | v1 | Full | `RING_SPECS` ring3 to ring8 and benzene (`fe/canvas/tools/build.ts`, 0.4.0); ring tools `cyclopentadiene`, `chair`, `chair-flipped` (0.14.0); gesture14 window check | |
| A-7.1.2 | Ring click on empty space, on an atom, on a bond | v1 | Full | `fe/canvas/tools/ring.ts`, `fuseRing`, `substituentRing`, `ringAtPoint` (0.4.0); turn 2 harness: fused naphthalene on the away side | |
| A-7.1.3 | Drag from an atom or bond rotates the ring around the anchor | v1 | Full | `fe/canvas/tools/ring.ts` `place`: a drag turns the ring toward the pointer in 15 degree steps (`RING_DRAG_STEP`), Alt free, and picks the bond side (0.14.0); gesture14 window check | |
| A-7.1.4 | Mod+click places an aromatic ring with an inscribed circle | v1 | Full | `ring.ts` `circleRing`: Mod+click with benzene gives six 1.5 bonds and `style.aromatic_circle` on the fragment (0.14.0); gesture14 window check, one circle drawn | |
| A-7.1.5 | Shift+click toggles the two Kekule forms | v1 | Full | `build.ts` `toggleKekule`, `ringThrough` (0.14.0); gesture14 window check: 2,1,2,1,2,1 to 1,2,1,2,1,2 | |
| A-7.2.1 | Built-in template sets (amino acids L and D, sugars, nucleotides, polycycles, 60 aromatic heterocycles, perspective, conformers, glassware, crystal shapes) | v1 | Decision | 260 whole, named compounds in 10 categories (starter structures, heterocycles, polycyclic aromatics, amino acids with D-alanine, sugars, nucleobases and nucleosides, drugs, natural products, reagents and catalysts, solvents), each with its InChIKey checked against PubChem (`be/data/templates/*.json`, 0.14.0); glassware in its own gallery (Insert > Glassware..., 0.14.0) | By the owner's rule the template library holds only starter structures and whole real molecules, never single parts; perspective, conformer, Newman, sawhorse and crystal shape drawings are not molecules and are left out of it. |
| A-7.2.2 | Template click on a bond or atom fuses by its anchor | v1 | Full | picking a template arms the Template tool (`fe/ui/template-dialog.ts` `armForCanvas`); a click on an atom attaches and on a bond fuses by anchors taken from the structure (`fe/canvas/tools/template.ts` `attachAtAtom`, `fuseOnBond`, 0.14.0); gesture14 window check 6 to 9 to 13 atoms | |
| A-7.2.3 | User templates saved from a selection into a shared folder | v1 | Full | File > Save as Template to Library... (`library-save-template`, 0.12.0); `templates` folder in the data folder (0.5.0) | |
| A-7.2.4 | Template search by name and by substructure | v1 | Decision | the Template dialog searches names and tags (`fe/ui/template-dialog.ts`); Home's Templates page also matches the stored InChIKey (`home-templates.ts` `byKey`, 0.14.0) | Templates are found by name, tag or InChIKey; substructure search runs in the structure database, not over the template library. |
| A-7.3.1 | Square, round, curly and one-sided brackets dragged around content | v1 | Full | `bracket` tools with `shape` and `sides` (0.5.0) | |
| A-7.3.2 | Polymer brackets: SRU label n, connectivity, the other semantic kinds | v1 | Decision | a bracket crossing two bonds becomes `semantic: "sru"` with label `n`; double-click edits the label (`fe/canvas/tools/bracket.ts`, 0.5.0); SRU, copolymer and multiple brackets give the polymer formula (`derive.polymer_brackets`, 0.14.0) | The bracket tool makes SRU brackets; connectivity and the copolymer, mixture and multiple kinds are kept from files and counted in the formula but have no window control. |
| A-7.3.3 | Bracket cuts crossing bonds at right angles, tilting up to 30 degrees | v1 | Decision | | Brackets are drawn upright; FormChem does not tilt them to cut slanted bonds at right angles. |
| A-7.3.4 | Charge and state label at the upper right | v1 | Decision | `charge_label` in FORMAT.md, drawn at the upper right (`fe/canvas/render/bracket.ts`) | The charge and state label is drawn from files and the format but has no window control. |
| A-7.3.5 | Repeat count from a target average mass | v1 | Decision | `avg_mass` in FORMAT.md | The repeat count is typed as the bracket label; FormChem does not work one out from a target average mass. |
| A-7.4.1 | Line, polyline, rectangle, rounded rectangle, ellipse, circle, polygon, Bezier path, pen | v1 | Decision | `shape` (rect, round_rect, ellipse, polygon 3 to 12) and `line` (polyline, smooth) tools (0.5.0) | Shapes, polylines and smooth lines cover figure drawing; there is no free-form Bezier pen tool, and finished artwork is placed as an SVG image. |
| A-7.4.2 | Stroke, dash, colour, fill, gradient, opacity, shadow | v1 | Full | all drawn from the format (`fe/canvas/render/shape.ts`, `paint.ts`, 0.5.0); Format > Object Style... and `object-style` (`fe/ui/object-style-dialog.ts`, 0.14.0); pages14 window check: stroke, gradient, opacity and shadow applied | |
| A-7.5 | Tables 1 to 50, cells with text or structures, Tab navigation, auto-grow | v1 | Full | `table` tool up to `MAX_GRID = 50` (`fe/canvas/tools/table.ts`); stoichiometry tables (0.5.0); cell editing on the canvas with Tab, Shift+Tab and auto-grow (`fe/canvas/table-edit.ts`, `edit-table-cell`, 0.14.0); pages14 window check | |
| A-7.6.1 | TLC plate: lanes per 20 pt, origin and front lines, spots, live Rf | v1 | Full | `LANE_PT = 20`, `rfAt` in `fe/canvas/tools/tlc.ts`; Rf stored per spot (0.5.0) | |
| A-7.6.2 | TLC editing: drag spots, add or delete lanes, reorder, Alt-duplicate, resize spots | v1 | Full | `fe/canvas/tools/tlc.ts`: drag spots across lanes, Alt duplicate, Shift resize, Delete, lane tick reordering, TLC lane commands (0.14.0); pages14 window check (drag, duplicate, delete; resize and reorder read) | |
| A-7.6.3 | Lane labels; Rf exported as annotations | v1 | Full | lane labels by click and `tlc-lane-label`; every TLC edit writes `data.rf` (0.14.0); pages14 window check | |
| A-7.6.4 | Gel electrophoresis object with ladder sizes | v1 | Decision | | No gel object (see A-2.3.9); a gel is placed as an image or drawn with shapes and text. |
| A-7.6-AC1 | A spot halfway between origin and front shows Rf 0.50 | v1 | Full | `rfAt` from height between origin and front (0.5.0) | |
| A-7.6-AC2 | Doubling the plate height keeps every Rf | v1 | Full | a spot stores its Rf, so resizing never changes it (FORMAT.md tlc) | |
| A-7.7.1 | Peptide, DNA, RNA or FASTA entry makes a sequence object | v1 | Decision | HELM entry makes an atom structure (`draw_from_helm`, Insert > Biopolymer from HELM..., 0.12.0); FASTA files and pasted FASTA records become atom structures through HELM (`io._read_fasta`, 0.14.0) | Peptides and nucleic acids become atom structures, not a sequence object (see A-2.3.10). |
| A-7.7.2 | Sequence display modes, bead chains, complementary strands, hover names | v1 | Decision | | There is no sequence object (see A-2.3.10), so biopolymers are drawn as atoms and have no sequence display modes. |

### A8 Rendering rules

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-8.1 | Bond lines: butt caps at labels, round joins, mitres capped at 2 x line width | v1 | Full | `fe/canvas/render/bond.ts` clips at the label box plus margin (0.4.0); butt caps everywhere, `mitreHalves` mitre kites capped at 2 x line width, a round join below 60 degrees (0.14.0); style14 check at 6x | |
| A-8.2 | Double bond placement rules 1 to 8, triple bonds, aromatic circle | v1 | Full | `fe/canvas/render/bond.ts` with ring perception in `fe/chem/rings.ts` (0.4.0) | |
| A-8.2-AC1 | Benzene's inner lines lie inside and are shorter | v1 | Full | turn 2 renderer screenshot render-benzene | |
| A-8.2-AC2 | Acetone C=O centred; trans-2-butene offset to the substituent side | v1 | Full | turn 2 renderer screenshots render-labels and render-overview | |
| A-8.3.1 | Wedge, hashed wedge (at least 3 strokes), plain hash, wavy geometry | v1 | Full | wide end `bold_width * 1.5`, `Math.max(3, ...)` strokes, wavy at amplitude 1.5 lw (`fe/canvas/render/bond.ts`) | |
| A-8.3.2 | Wedge wide end and bold bond ends cut to meet neighbouring bonds | v1 | Full | `wedgeCorner` cuts solid wedges, hollow wedges and bold bond ends to meet the neighbouring bond (`bond.ts`, 0.14.0); style14 check at 6x | |
| A-8.3.3 | Misplaced wedge reported without changing the drawing | v1 | Full | `misplaced_wedge` in Check Structure (`be/services/chem/check.py`, 0.6.0); turn 2 chem notes | |
| A-8.4 | Label alignment, automatic reversal, token reversal of nicknames, forced justification, charges on the right | v1 | Full | `fe/canvas/render/label.ts`, `reverseLabel` in `fe/chem/label-text.ts`; `atom.label_side` (0.4.0); `style.vertical_labels`, centred labels and Format > Label Position (`label-position-*`, 0.14.0); style14 check | |
| A-8.5 | Implicit carbon, collinear C, terminal methyl style, CH4 | v1 | Full | label rules in `fe/canvas/render/label.ts`; Preferences > Drawing > Show carbon labels (0.4.0); `style.allene_dot` and "Me" for terminal methyls in the Document Style panel (0.14.0); style14 check CC=C=CC | |
| A-8.6 | Hydrogen placement in labels | v1 | Full | hydrogens follow or precede by side (`label.ts`); `verticalSide` puts NH between left and right bonds below, or above when a third bond comes from below (0.14.0); style14 check at 6x | |
| A-8.7 | Bond crossings gap behind the upper bond | v1 | Full | crossing gaps by `bond.z` in `fe/canvas/render/bond.ts` (0.4.0) | |
| A-8.8 | Black on white, element colours optional, UI marks never exported, red emphasis colour | v1 | Full | Colour atoms by element, element palettes (0.4.0, 0.12.0); marks on their own layer, exports from the model (0.7.0); Format > Colour... with the emphasis red #c00000 first and a contrast readout (`fe/ui/colour-picker.ts`, `set-colour`, 0.14.0) | |
| A-8.9 | Hairline floor on screen, zoom 10 to 6400 percent, Mod+0 and Mod+1 | v1 | Full | `max(var(--fc-lw), calc(1px / var(--fc-zoom)))` in `fe/styles/canvas.css`; `ZOOM_MIN` 0.05 and `ZOOM_MAX` 64 in `fe/canvas/view.ts`; `zoom-fit`, `zoom-100` (0.4.0) | |

### A9 Drawing style settings

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-9.1 | Style values per document | v1 | Full | the style sheet table in FORMAT.md, `fe/engine/model.ts` `Style` (0.3.0) | |
| A-9.2 | "Journal standard (1996)" preset as the default, open metric-compatible font | v1 | Full | `STYLE_PRESETS['journal-1996']` 14.4, 0.6, 2.0, 1.6, 2.5, 18, Arimo 10 (`fe/engine/model.ts`); Arimo and Tinos bundled under OFL-1.1 (0.4.0) | |
| A-9.3 | Large screen, New document, journal variants and the serif variant | v1 | Full | nine presets in `STYLE_PRESETS` (0.4.0) | |
| A-9.4.1 | Apply style to document, rescaling about each fragment's centre | v1 | Full | Format > Style > Apply Style to Document... (`apply-style-document`, `fe/app/style-commands.ts` `applyStyleDraft`, 0.14.0); style14 check 14.4 to 30.0 pt and back | |
| A-9.4.2 | Apply style to selection, discard overrides option | v1 | Full | `apply-style-selection` with `discard_overrides` (0.14.0); style14 check: only the selected fragment rescaled | |
| A-9.4.3 | Styles stored in the document; export and import style files | v1 | Full | `doc.presets` holds user presets (FORMAT.md); Export Style... and Import Style... (`.fcstyle`), Save as Preset (0.14.0); style14 check, re-imported style applied at 25.0 pt | |
| A-9-AC1 | A new document's style panel shows the nine 1996 values | v1 | Full | Format > Document Style... (`fe/ui/style-dialog.ts`, 0.14.0); style14 check: 120, 14.4, 18, 0.6, 2, 1.6, 2.5, Arimo 10, Arimo 10 | |
| A-9-AC2 | Large screen applied to a 14.4 pt benzene gives 30.0 pt edges and 1.6 pt lines in SVG | v1 | Full | Document Style, Large screen, Apply to Document (0.14.0); style14 check: exported SVG has six 30.0 pt edges and 1.6 pt lines, undo gives 14.4 | |

### A10 Selection and transformation

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-10.1.1 | Marquee and lasso, fully-inside by default, Alt for touched | v1 | Full | `select` (V) and `lasso` (L) tools, `touch: p.alt` in `fe/canvas/tools/select.ts` (0.4.0) | |
| A-10.1.2 | Click, Shift+click, double-click fragment, triple-click group or scheme | v1 | Full | click, Shift toggle and double-click `selectFragment` in `select.ts` (0.4.0); triple-click selects the outermost group or the page's reaction scheme, and Edit > Select Reaction Scheme (`schemeSelection`, `select-scheme`, 0.14.0); gesture14 window check (group path) | |
| A-10.1.3 | Mod+A selects all on the page, Escape clears | v1 | Full | `select-all` (`Mod+A`) (0.4.0) | |
| A-10.1.4 | Tab cycles objects in reading order; arrows move between atoms | v1 | Full | View > Focus Structure, Tab and arrow navigation in `fe/canvas/a11y/nav.ts` (0.4.0, rebuilt 0.12.0) | |
| A-10.1.5 | Mod+Alt+Tab toggles the selection tool and the previous tool | v1 | Decision | Edit > Switch Between Selection and Last Tool, `Alt+Mod+Tab` (`toggle-select-tool`, 0.14.0); checked from the palette | The command is bound to `Alt+Mod+Tab`, but operating systems often keep that key and it did not reach the window in headless Chromium, so the menu and the palette are the dependable way. |
| A-10.2.1 | Drag moves, Shift constrains, Mod+drag duplicates | v1 | Full | `mode: 'move'` with `duplicate: p.mod` in `select.ts` (0.4.0) | |
| A-10.2.2 | Dragging one atom stretches its bonds; Shift rotates it about its one neighbour | v1 | Full | the single-atom branch of the move in `select.ts` (0.4.0) | |
| A-10.3.1 | Rotation handle in 15 degree steps, free with Shift, angle readout, pivot on a chosen atom | v1 | Full | rotate handle with `snapAngle(..., 15)` in `select.ts` (0.4.0); Shift rotates freely, the angle shows in the status bar and Alt+click sets the pivot atom (`rotateDraft`, 0.14.0); gesture14 window check | |
| A-10.3.2 | Rotate 90 left and right, rotate by an exact angle | v1 | Full | Arrange > Rotate: `rotate-90`, `rotate-90-left` and Rotate by Angle... (`fe/ui/rotate-dialog.ts`, 0.14.0); gesture14 check 30 degrees | |
| A-10.3.3 | Flip horizontal and vertical inverting wedges, "flip keeps wedges" toggle, status message | v1 | Full | `flip-horizontal`, `flip-vertical` (0.4.0); Structure > Flip Keeps Wedges and a status message naming inverted or kept wedges (`flip-keeps-wedges`, `flipWith`, 0.14.0); gesture14 check | |
| A-10.3.4 | Labels stay upright when rotating | v1 | Full | labels are drawn from atom positions, never rotated (`fe/canvas/render/label.ts`) | |
| A-10.4.1 | Corner handles proportional, side handles distort, Scale dialog by percent or bond length | v1 | Decision | corner scale handles (`fe/canvas/tools/scale.ts`), Arrange > Scale... percent or bond length (`scale-selection`, 0.7.0) | Scaling keeps proportions so bond angles stay true (a 0.7.0 decision); there are no side handles that distort a drawing. |
| A-10.4.2 | "Scale text and line widths" off by default | v1 | Decision | Arrange > Scale Labels and Text with Structures (`scale-labels`) is on by default (0.7.0) | the owner's first desktop test asked for structures that grow as a whole; turning it off gives the spec behaviour |
| A-10.5.1 | Align six ways on the atom centroid | v1 | Full | `align-left` to `align-bottom`; centre and middle use each unit's reference point (`alignSelection` in `transform.ts`, 0.4.0) | |
| A-10.5.2 | Distribute horizontally or vertically | v1 | Full | `distribute-h`, `distribute-v` (0.4.0) | |
| A-10-AC1 | Flipping (R)-alanine keeps (R) | v1 | Full | `invertWedges` by default; turn 2 harness: flip inverting and keeping wedges | |
| A-10-AC2 | Scaling 200 percent doubles bonds and keeps 10 pt labels | v1 | Decision | true with Scale Labels and Text turned off | Follows the A-10.4.2 decision: Scale Labels and Text is on by default, so labels grow with the drawing unless it is turned off. |

### A11 Reaction scheme layout

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-11.1 | Scheme inferred from an arrow, or made from a selection, with reactants, products, agents and conditions | v1 | Full | Reaction > Perceive Reactions (`perceive-reactions`, `be/services/chem/reactions.py`, 0.5.0); Set Reaction Roles... (0.6.0) | |
| A-11.2 | Conditions above and below stay centred on a moved or stretched arrow | v1 | Full | `fe/canvas/tools/transform.ts` `arrowFollowers` in `mapSelection` (move, rotate, flip, scale) and `keepConditionsCentred` on the arrow end-handle drag (`select.ts`, 0.14.0); rx14 and integ14 checks | |
| A-11.3 | Arrow auto-stretch to the widest condition plus 2 x 7.2 pt | v1 | Full | `be/services/chem/scheme.py` `stretch_ops` at Perceive Reactions, Space Reaction and Reaction > Fit Arrows to Conditions (0.14.0); rx14 check: drawn text + 14.4 pt | |
| A-11.4 | Multi-step numbering (a), (b) and conditions as footnotes | v1 | Full | `scheme.footnote_ops`, Reaction > Conditions as Footnotes (`conditions-as-footnotes`, 0.14.0); rx14 window check "(a) H2SO4 (cat.), toluene, reflux, 12 h" | |
| A-11.5 | Scheme line wrapping with a dog-leg or repeated component | v1 | Full | `scheme.space_reaction(wrap, wrap_mode)`: dog-leg line or repeated structure (`space-reaction`, `space-reaction-repeat`, 0.14.0); rx14 window check on a 380 pt page | |
| A-11.6 | Space Reaction command | v1 | Full | Reaction > Space Reaction (`space-reaction`, POST reactions/space, MCP `space_reaction`, 0.14.0) | |
| A-11.7 | Atom mapping display | v1 | Full | Map Atoms and Clear Atom Mapping, map numbers drawn (`map-atoms`, `clear-mapping`, 0.5.0) | |
| A-11.8 | Validation shown as a badge on the arrow | v1 | Full | Check Balance... (0.5.0); a badge on the arrow, a green tick when balanced and mapped, amber otherwise (`fe/canvas/render/marks-reaction.ts`, 0.14.0); rx14 window check | |
| A-11-AC1 | Space Reaction gives equal gaps and one centre line within 0.1 pt | v1 | Full | rx14 window check with the window's own boxes: centres spread 0.001 pt, gaps 14.4, 14.4, 7.2, 7.2 | |
| A-11-AC2 | Moving the arrow 30 pt moves its conditions 30 pt | v1 | Full | rx14 window check: arrow dragged 30.0 pt, condition moved 30.0 pt, one Undo restores both | |

### A12 Clean-up and layout

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-12.1 | Clean Up Structure (Shift+Mod+K), selection-aware, rings only when fully selected | v1 | Full | `clean-structure` through `be/services/chem/layout.py` `clean(frag, ids)` (0.4.0, scored layout 0.7.0), bound to `Shift+Mod+K` (0.14.0); the key ran Clean Up in the gesture14 window check | |
| A-12.2 | Stereochemistry kept, idempotent, other objects untouched | v1 | Full | `layout.restereo`; checked: L-alanine keeps its CIP label and SMILES after `clean`, a second run moves no atom more than 0.001 pt | |
| A-12.3 | Generate coordinates from connectivity with ring templates | v1 | Full | Structure > Lay Out Structure (`layout-structure`), CoordGen and RDKit candidates scored by `layout_score.py` (0.4.0, 0.7.0) | |
| A-12.4 | Overlap check after layout reported | v1 | Full | Check Structure reports `overlapping_atoms` and `crossing_bonds`; after Clean Up or Lay Out new overlaps are reported in a toast, otherwise the status bar says the check passed (`fe/app/canvas-commands.ts` `overlapCount`, 0.14.0); pass message seen in the window | |
| A-12-AC1 | Cleaning an irregular cyclohexane gives a regular hexagon within 0.01 pt | v1 | Full | checked: a cyclohexane jittered by up to 3 pt cleaned to edges of 14.402 to 14.404 pt | |
| A-12-AC2 | Clean-up twice moves nothing by more than 0.01 pt | v1 | Full | checked: largest move on the second run 0.001 pt | |

### A13 Clipboard, export, printing, embedding

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-13.1.1 | Copy puts native data, SVG, PNG, SMILES, MOL V3000, RXN and caption text on the clipboard | v1 | Decision | Copy writes the native drawing, SMILES text and an HTML picture; Edit > Copy As has SMILES, CXSMILES, Molfile, InChI, InChIKey, SMARTS, SVG, PNG, CDXML; reactions copy as SMILES or RXN (0.7.0); Copy adds a molfile or RXN flavour and the molfile inside the HTML picture (`fe/app/clip-system.ts` `writeClipboard`, 0.14.0) | One Copy carries the drawing, SMILES, a picture and the molfile; EMF and PDF flavours need a native clipboard in the desktop shell and are left out, and Edit > Copy As gives every other format on request. |
| A-13.1.2 | Paste prefers native, then MOL, SDF, RXN, SMILES, InChI, CML, FASTA, CDX, names | v1 | Full | the paste plan reads native data, pictures with a drawing and every text format, names open Structure from Name (0.7.0, 0.9.0); a molfile flavour wins over SMILES text and FASTA pastes as structures (`promoteConnectionTable`, `io._read_fasta`, 0.14.0); export14 window check ACDG | |
| A-13.1.3 | Paste at the pointer, else offset 10 pt | v1 | Full | paste at the pointer as one undo step; Duplicate offsets 10 pt (0.7.0) | |
| A-13.2.1 | SVG with text as text or paths, PDF 1.7 with PDF/A-2b option, EPS, EMF | v1 | Decision | SVG with WOFF subsets, PDF and EPS from `be/services/pictures/` (0.7.0); SVG with text as outlines (`svgout.outline_text`) and PDF/A-2b (`pdf.write_pdfa`) in Export Picture (0.14.0); checked by pixel compare and qpdf | SVG (text or outlines), PDF, PDF/A-2b and EPS are written; EMF is a Windows-only metafile and is left out, with SVG, PDF and PNG serving the same use. |
| A-13.2.2 | PNG 72 to 1200 dpi with transparency on by default, TIFF, JPEG, WebP, monochrome | v1 | Full | PNG 72 to 1200 dpi, TIFF (LZW), JPEG, WebP and one-bit line art, transparent background by default (`fe/app/picture.ts`, `picture-raster.ts`, `export-tiff`, `export-jpeg`, `export-webp`, 0.14.0); export14 window check, read back in Pillow and ImageMagick | |
| A-13.2.3 | Scope: selection, page, all pages, each page as a file | v1 | Decision | page, selection or each structure as its own file (0.7.0); several pages per drawing (0.14.0) | Export works on the selection, the current page or each structure; there is no single export of all pages, so each page is exported in turn. |
| A-13.2.4 | Native data embedded in SVG, PNG and PDF, with a preference to turn it off | v1 | Full | `embedded_source`, "Keep the editable drawing inside the file", Preferences > Files `embedEditable` (on) (0.7.0) | |
| A-13.3.1 | Windows OLE embedding server | v1 | Decision | | DEV_PLAN non-goal: no OLE server in this plan; structures travel as pictures and live structures that carry their source |
| A-13.3.2 | Elsewhere: pictures with embedded data, drop back to edit, Replace in document helper | v1 | Decision | pictures reopen and paste back editable (0.7.0); Copy as Live Structure and `formai://formchem/edit` for Form apps (0.12.0) | Pictures carry the drawing and come back editable, and Form apps edit live structures; FormChem adds no system share entry or Replace in document helper for other office programs. |
| A-13.4 | Print with pages, scale, background, crop marks, poster tiling, preview | v1 | Decision | File > Print... with paper, scale (fit, 100 percent, custom), tiling with 10 pt overlap, crop marks, a preview and page headers and footers (`fe/app/print.ts` `PrintDialog`, 0.14.0); export14 window check | Print covers paper, scale, tiling, crop marks and a preview for the current page; it has no background toggle and prints one page at a time. |
| A-13-AC1 | 144 x 72 pt at 300 dpi gives a 600 x 300 PNG with alpha | v1 | Full | `pngSize` rounds points / 72 x dpi in `fe/app/picture.ts`; transparent background keeps alpha | |
| A-13-AC2 | Dragging that PNG back recreates the same atoms and coordinates | v1 | Full | the embedded drawing reopens with identical ids and coordinates (0.7.0 changelog, fexport) | |
| A-13-AC3 | Copy then paste into a text editor gives SMILES | v1 | Full | Copy puts SMILES as `text/plain` (0.7.0) | |

### A14 Undo, history and accessibility

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-14.1.1 | Unlimited undo up to 500 steps or 200 MB | v1 | Full | `HISTORY_LIMIT = 500` in `be/services/store.py` (0.3.0) and `HISTORY_BYTES` 200 MB with `_trim_history` (0.14.0); pages14 check with a 2 MB cap | |
| A-14.1.2 | One step per gesture, nudges coalesce | v1 | Full | one transaction per gesture, `coalesce` keys merged by `be/services/ops.py` (0.3.0, 0.4.0) | |
| A-14.1.3 | Agent steps labelled and an "undo all agent changes since" command | v1 | Full | agent steps labelled with the tool name (0.8.0); Edit > Undo Agent Changes Since..., `/undo-agent` and MCP `undo_agent_changes` (`store.py` `undo_agent_since`, `fe/ui/agent-undo-dialog.ts`, 0.14.0); pages14 check of the store and routes | |
| A-14.1.4 | Undo history saved with the file on request | v1 | Full | Edit > Save Undo History with the File writes `meta.undo_journal` on save and reads it back on open (`store.py` `_journal`, `save-undo-history`, 0.14.0); pages14 check | |
| A-14.1.5 | Selection restored with its step | v1 | Full | the client keeps the selection before and after each of its steps; undo and redo restore it (`fe/engine/client.ts` `setSelectionHooks`, 0.14.0); pages14 window check | |
| A-14.2.1 | Every tool and command reachable by keyboard | v1 | Full | Find a Command (`command-palette`), menus, tool keys (0.2.0, 0.4.0) | |
| A-14.2.2 | Keyboard drawing with an atom cursor, Enter plus arrow, hover keys on the cursor atom | v1 | Full | `fe/canvas/a11y/` controller and nav; the focused atom is the hover target (0.12.0) | |
| A-14.2.3 | Screen reader: accessible name, description, ARIA tree of atoms, announcements | v1 | Decision | the shared announcer and Describe Structure (`fe/ui/a11y-announcer.ts`, `be/services/describe.py`, 0.12.0) | Screen readers get spoken announcements for every focused atom and bond and a whole-structure summary instead of an ARIA tree of atoms; no real screen reader has been run against it. |
| A-14.2.4 | "Type a structure" box for SMILES, names or formulas | v1 | Decision | Insert > Structure from SMILES... and Structure from Name (0.3.0, 0.9.0) | Structures are typed as SMILES or names in two dialogs; a molecular formula names no single structure, so there is no formula entry. |
| A-14.2.5 | High contrast, UI zoom 100 to 200 percent, 24 px targets, hover tolerance 0.3 L and 3 px | v1 | Decision | themes and element palettes (0.12.0); hit test `ATOM_RADIUS = 0.3` bond lengths and a bond tolerance of the drawn half width plus 3 px (`fe/canvas/hit.ts`, 0.4.0); 24 px dialog swatches (0.12.0), page strip targets 24 px (0.14.0) | The canvas zooms on its own, and the interface follows the system's display scaling; FormChem has no separate interface zoom setting. |
| A-14.2.6 | No information by colour alone; reduced motion | v1 | Full | Check Structure rows carry severity icons and codes; `prefers-reduced-motion` respected (0.6.0, 0.10.0) | |
| A-14-AC1 | Ethanol, a wedge and a PNG export without a mouse | v1 | Decision | ethanol built keyboard-only at the 0.12.0 exit run; every command, Export Picture included, is reachable from the palette | Each step works from the keyboard, but the wedge and export steps were never run as one keyboard pass, so the criterion is not claimed. |
| A-14-AC2 | A screen reader announces C2H6O after ethanol | v1 | Full | 0.12.0 exit: "Formula C2H6O. Name: ethanol..." read from the live region | |

### A15 Default key map

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-15.1 | Global Mod keys: N, O, S, Shift+S, P, W, Z, Shift+Z, Y, X, C, V, D, A, G, Shift+G, J, Shift+K, 0, 1, plus, minus, Shift+] and Shift+[ | v1 | Decision | bound in the command catalogue: S, Shift+S, P, Z, Shift+Z, Y, X, C, V, D, A, G, Shift+G, 0, 1, =, -, Shift+], Shift+[; Mod+N, Mod+O, Mod+W and Shift+Mod+K (0.14.0) | Every key is bound except Mod+J, which opens the terminal dock (Join Atoms is Shift+Mod+J); in a browser tab the browser keeps Mod+N and Mod+W, which work in the desktop app. |
| A-15.2 | Tool keys V, L, B, T, A, R, E, C, P; hover keys win; status bar says which applies | v1 | Decision | V, L, B, T, R, E, C bound (`fe/canvas/tools/index.ts`); hover keys take priority (0.4.0); the status bar says when keys act on the hovered atom or bond (0.14.0) | A is the atom label tool and arrows are W (a 0.5.0 decision), and P places symbols because there is no pen tool. |

### A16 MCP surface for the canvas

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| A-16.1 | Document verbs: create, open, save, list pages, page size, style preset, export | v1 | Full | `new_document`, `open_document`, `save_document`, `list_open_documents`, `render`, `convert` (0.8.0); `list_pages`, `add_page`, `delete_page`, `set_page`, `fit_page_to_drawing`, style presets through `run_command apply-style-document` (`be/services/agent_pages.py`, 0.14.0); pages14 check | |
| A-16.2 | Object verbs: list, get, delete, group, z-order, move, rotate, flip, scale, align, distribute | v1 | Full | `get_atoms`, `delete`, `move`, `scale`, `align`; group, z-order, flip, rotate and distribute through `run_command` (0.8.0); `list_objects` with bounding boxes (0.14.0) | |
| A-16.3 | Chemistry verbs: fragment from SMILES or MOL, atoms, bonds, labels, charges, lone pairs, bond type, fuse ring, template, clean up, layout | v1 | Full | `draw_from_smiles`, `draw_from_molfile`, `add_atom`, `add_bond`, `set_atom`, `set_charge`, `set_stereo`, `clean_layout` (0.8.0); `fuse_ring` and `attach_template` through the window commands (`be/routers/mcp.py` `_window_verb`, 0.14.0; defined, not called with a live client) | |
| A-16.4 | Reaction verbs: make reaction, conditions, space reaction | v1 | Full | `add_reaction`, `add_text`, `perceive_reactions` (0.5.0, 0.8.0); `space_reaction`, `fit_arrows_to_conditions`, `conditions_as_footnotes` (0.14.0) | |
| A-16.5 | Annotation verbs: arrows with anchors, brackets, TLC with Rf, tables | v1 | Decision | `add_arrow` (0.8.0); brackets, tables and TLC commands through `run_command`, TLC Rf values in `data.rf` (0.14.0) | Brackets, tables and TLC plates reach agents through `run_command` and the object tools rather than tools of their own. |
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
| A-17.14 | Keyboard-only drawing and screen reader output as first-class tested features | v1 | Decision | keyboard drawing and spoken output (0.12.0) | Keyboard drawing and spoken output are built and checked in Chromium, but no real screen reader has been run against them, so the "tested" half is not claimed. |
| A-17.15 | Deterministic export: byte-identical SVG for the same document | v1 | Full | pictures are drawn from the model with a fresh renderer (`fe/app/picture.ts` `pictureSvg`, 0.7.0, 0.14.0); export14 check: two exports with the same SHA-256 (cross-platform identity is B-1.4) | |

## Spec B: the chemistry engine and file formats

### B1 Design principles

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| B-1.1 | One canonical graph per fragment, drawing attributes beside it | v1 | Full | fragment atoms and bonds (FORMAT.md); every analysis goes through `be/services/chem/convert.py` `to_mol` (0.3.0) | |
| B-1.2 | Drawing never blocked; impossible drawings warned and saved as drawn | v1 | Full | valence errors are reported, never fixed (`perceive.py`); checked: a five-bonded carbon is kept with a `valence` error | |
| B-1.3 | Every value carries method, version and assumptions | v1 | Full | property rows carry `method` and `note` (`be/services/chem/props.py`, 0.6.0); the derived message names RDKit's version | |
| B-1.4 | Deterministic, byte-identical output on every platform | v1 | Decision | RDKit canonical output; checked on Linux (B-AC7.2); two SVG exports byte-identical (A-17.15) | Output is the same run to run on one machine; only Linux builds were made, so byte identity across Windows, macOS and Linux is not claimed. |
| B-1.5 | Lossy exports list what is lost | v1 | Full | `be/services/chem/formats.py` `loses`, report items (`report.py`), `GET /api/formats` (0.7.0) | |
| B-1.6 | Every engine function is an agent tool | v1 | Full | 104 MCP tools plus `run_command` for every window command; `standardise`, `balance_reaction`, `isotope_pattern`, `export_helm` (`be/services/agent_standardise.py`, `agent_balance.py`, `agent_isotopes.py`, `agent_helm_out.py`, 0.14.0); export14 in-process checks | |

### B2 The molecular graph model

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| B-2.1 | Atom data: elements, special kinds, charge, radical, isotope, hydrogens, coordinates, queries, stereo, properties | v1 | Decision | the Atoms table in FORMAT.md: `element` 1 to 118, `*`, `R#`, `generic`, `expansion`, `query`, `charge` -15 to 15, `radical`, `isotope`, `hydrogens`, `data`, `show_number`, `number` (0.14.0); conformers for 3D (0.3.0 to 0.10.0) | There is no link node kind: repeated chain lengths are drawn with brackets and R-groups, and a new atom kind would change the file contract other Form apps read. |
| B-2.2 | Bond order and style kept apart; dative, hydrogen, ionic, zero and query orders; topology; reaction marks | v1 | Full | `order`, `stereo`, `double`, `bold`, `dashed`, `hashed`, `query`, `topology`, `reacting` in FORMAT.md (0.3.0 to 0.6.0); Bond Properties sets the order (hydrogen among them) apart from the display (`fe/ui/bond-properties.ts`, 0.14.0); labels14 window check | |
| B-2.3 | Implicit, explicit and label hydrogens; Add and Remove Explicit Hydrogens keeping stereo, isotope, charge, map and bridging H | v1 | Full | `implicit_h` in the derived cache (0.3.0); `add-hydrogens`, `remove-hydrogens`, `be/services/chem/hydrogens.py` `_removable` (0.6.0) | |
| B-2.4.1 | Valence table with charge shifting; metals take no implicit H | v1 | Full | RDKit valences through `perceive.allowed_valences`; metal cations fixed in 0.6.0 | |
| B-2.4.2 | Pentavalent N warned with a one-click charge-separated fix | v1 | Full | the `hypervalent` issue carries a charge-separated fix that Check Structure's Fix commits (`check.hypervalent_fix`, 0.14.0); checked: C[N+](=O)[O-] after the fix | |
| B-2.4.3 | Dative and zero-order bonds add no valence; haptic bonds as multicentre nodes | v1 | Decision | checked: pyridine dative to PdCl2 gives C5H5Cl2NPd with no error (B-AC2.4) | Dative and zero-order bonds add no valence; there is no multicentre (haptic) node, which would be a new atom kind in the file contract, so haptic complexes are drawn with dative, zero-order or ionic bonds. |
| B-2.5 | Valence error flag in red with a tooltip, live, "ignore warnings", never exported | v1 | Full | valence marks drawn in their own layer (`fe/canvas/render/valence.ts`, 0.4.0); Atom Properties "Ignore valence warnings" sets `atom.ignore_warnings` (0.14.0); labels14 window check | |
| B-AC2.1 | Five single bonds on C flag; four do not | v1 | Full | checked: `valence` 5 allowed [4]; none for four | |
| B-AC2.2 | Neutral N with four bonds flags; +1 clears it | v1 | Full | checked | |
| B-AC2.3 | Ferrocene with haptic centroids gives C10H10Fe with no error on Fe | v1 | Decision | checked: the ionic drawing (two Cp anions and Fe2+) gives C10H10Fe with no error | No haptic centroids (see B-2.4.3); ferrocene drawn as ions gives C10H10Fe with no error. |
| B-AC2.4 | Pyridine dative to PdCl2 gives C5H5Cl2NPd, uncharged N without H | v1 | Full | checked | |
| B-AC2.5 | NH2 typed on a ring carbon counts its two hydrogens once | v1 | Full | checked through the engine (N with label NH2 on a chain gives CH5N); turn 2 tools harness typed NH2 | |

### B3 Abbreviations and superatoms

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| B-3.1.1 | Contract, expand, chemistry from the expanded form, label reversal from the library | v1 | Full | `expand-abbreviation`, `contract-abbreviation`; `abbrev.reversed_label`; expansions in the document (0.6.0) | |
| B-3.1.2 | Ordered multiple attachment points | v1 | Decision | `expansion.attach` is an ordered list (FORMAT.md); library entries with `[*:1]`, `[*:2]` points (residues), two-bond condensed labels, bonds joined in z then id order (`convert.to_mol`, 0.14.0); checked Boc-Ala-OMe and C-CH2CH2-O | Ordered points work in the chemistry and in files; Structure > Expand Abbreviation expands one-point labels only, so a two-point label stays contracted on the canvas. |
| B-3.1.3 | Unknown labels excluded from the formula with a visible note | v1 | Full | `unknown_label`: "left out of the formula and masses" (`convert.to_mol`, 0.3.0) | |
| B-3.1.4 | Condensed formula labels parsed by a small grammar | v1 | Full | `be/services/chem/condensed.py` `parse` (longest abbreviation, then element, 0.14.0); labels14 check of 51 labels | |
| B-3.2.1 | About 200 entries with label, reversal, fragment, category | v1 | Full | 221 entries with label, reversed form, SMILES, category, `aromatic_unit` and `attachments` (`abbrev.library`, `abbrev_data.py`, 0.14.0); checked | |
| B-3.2.2 | User libraries in a file, editable by agents | v1 | Full | `abbreviations.json` in the data folder (0.6.0), written atomically; MCP `abbreviation_list`, `abbreviation_define`, `abbreviation_remove` (`be/services/agent_abbrev.py`, 0.14.0); called in process | |
| B-3.2.3 | Collision rules: Ac acetyl, Pr propyl, Ts tosyl, Np neopentyl only on one carbon | v1 | Full | `ELEMENT_COLLISIONS` and the Np rule in `abbrev.resolve` (0.6.0) | |
| B-AC3.1 | OTs on benzene gives C13H12O3S | v1 | Full | checked | |
| B-AC3.2 | Expanding and contracting Boc returns the same label and positions | v1 | Full | contract and expand keep atom ids and coordinates (0.6.0; integ6 ibuprofen CO2H round trip exact) | |
| B-AC3.3 | Ac on N is acetamide, not actinium | v1 | Full | checked: CC(N)=O, C2H5NO | |
| B-AC3.4 | SMILES export expands; native keeps the abbreviation node | v1 | Full | checked: OTs exports as `Cc1ccc(S(=O)(=O)Oc2ccccc2)cc1`; `expansions` in the document | |

### B4 Generic structures and query features

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| B-4.1 | R1 to R32 with occurrence, rest H and if-then; generic classes; enumeration warning at 1000 and refusal at 100000 | v1 | Full | Define R-Group..., Enumerate R-Groups... (0.6.0); `LIMIT`, `HARD_LIMIT` in `be/services/chem/markush.py`; checked: a generic R gives C6H5R | |
| B-4.2.1 | Atom lists, not-lists, atom query properties, bond queries | v1 | Full | Atom List..., Structure > Query, `be/services/chem/query.py` (0.6.0) | |
| B-4.2.2 | Link nodes with repeat ranges | v1 | Decision | | Link nodes are not in the FormChem format (see B-2.1); generic structures use R-groups, atom lists and brackets. |
| B-4.2.3 | Variable attachment over a set of ring atoms | v1 | Decision | | Variable attachment is not in the FormChem format; it would need a new bond kind in the file contract, and generic structures use R-groups instead. |
| B-4.3 | Polymer brackets (SRU, copolymers, multiple groups) with formula and per-unit mass | v1 | Full | bracket `semantic` kinds are stored and drawn (0.5.0); `ids.bracket_formulas` gives `(unit)n` with end groups and the per-unit mass, multiple groups counted, shown as derived `polymer` in the Analysis panel and status bar (`derive.polymer_brackets`, 0.14.0); checked (C2H4)n 28.054 per unit | |
| B-4.4 | Queries survive V3000, SMARTS and native; plain SMILES of a query refuses | v1 | Full | V3000 query molfiles and SMARTS out and in (0.6.0); plain SMILES and CXSMILES of a query are refused with `query_smiles_refused`, the convert route answers 422 (`ids.query_refusal`, 0.14.0); checked | |
| B-AC4.1 | Benzene with R1 = {Me, Et, Cl} enumerates three structures | v1 | Full | `markush.enumerate_structures` (0.6.0) | |
| B-AC4.2 | Variable attachment Cl on pyridine gives C5H4ClN | v1 | Decision | | No variable attachment (see B-4.2.3). |
| B-AC4.3 | Bracketed CH2CH2 SRU shows (C2H4)n | v1 | Full | derived `polymer` formula in the Analysis panel and status bar (0.14.0); integ14 check C2H6(C2H4)n for butane with its middle CH2CH2 bracketed | |
| B-AC4.4 | Atom list and SRU survive a V3000 round trip | v1 | Decision | checked: an atom list [C, N, O] reads back from `v3000.write` | Atom lists survive V3000; SRU brackets are not written as V3000 Sgroups, so a polymer keeps its atoms through V3000 but not its bracket. |

### B5 Stereochemistry

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| B-5.1 | Wedge perception, implicit H rule, conflicts, ambiguous geometry, E/Z from 2D, no ring double bond stereo under 8 | v1 | Full | `convert.assign_stereo`, `_ambiguous`; codes `conflicting_wedges`, `ambiguous_wedge`, `ring_double_bond_stereo` (0.3.0, 0.6.0) | |
| B-5.1.2 | Allene and cumulene axial chirality | v1 | Full | `perceive.axes`: allene axial chirality from a wedge on a terminal substituent, M or P drawn on the first cumulated bond, listed in the stereo report (0.14.0); chem14 check 24 of 24 against 3D dihedrals | |
| B-5.2 | Wavy and crossed bonds mean unknown; optional "?" | v1 | Full | `stereo_unknown`, `unknown_ez` (0.6.0) | |
| B-5.3 | CIP with the 2013 rules and the 2018 refinements, validated on the hard set | v1 | Decision | RDKit's new CIP labeller (`perceive._cip`, 0.6.0); the CIP validation suite of Hanson et al. 2018 (300 records, 1240 labels) run through FormChem: 1136 agree (91.6 percent), 102 missing, 2 wrong (chem14, 0.14.0) | CIP labels come from RDKit's labeller; the labels it leaves out (E and Z in large rings and cumulenes, helicenes) need a labeller beyond RDKit's, which FormChem does not ship. |
| B-5.4 | Labels (R), (S), (E), (Z), enhanced labels, chiral flag text, live | v1 | Full | View > Show Stereochemistry, Show Enhanced Stereo Groups, chiral flag under the structure (`fe/canvas/render/marks-stereo.ts`, 0.6.0) | |
| B-5.5.1 | ABS, AND n, OR n groups in V3000, CXSMILES and native | v1 | Full | Structure > Enhanced Stereo (0.6.0); checked: OR1 gives the CXSMILES extension `o1:1` and a `STEREL1` collection | |
| B-5.5.2 | Ungrouped centres: ABS with the chiral flag, else one AND group with a warning | v1 | Decision | a molfile chiral flag of 0 reads absolute (0.6.0) | BUILD_NOTES 0.6.0: the spec's rule would make most imported enantiomers racemic |
| B-5.5.3 | Non-default InChI option honouring enhanced stereo | v1 | Decision | `ids.inchi_enhanced` (-SRel for one OR group, -SRac for one AND group, labelled non-standard) and POST `/api/analysis/inchi-enhanced` (0.14.0); checked on butan-2-ol | The enhanced-stereo InChI is given by the engine route for agents and scripts; the window shows standard InChI only, which is what other programs and databases expect. |
| B-5.6 | Atropisomers: marking, M and P, export mapping | v1 | Decision | `perceive.axes`: M and P from a wedge at an axis between two ortho-substituted rings, drawn on the axis bond, `axial_stereo` information note (0.14.0); chem14 check 20 of 20 against RDKit | Atropisomers are marked and labelled; SMILES, InChI and V2000 have no atropisomer notation and FormChem writes none to V3000 or CXSMILES, so the note says the axis is dropped on export. |
| B-5.7 | Stereo from 3D and re-wedging rules | v1 | Full | Structure > Assign Wedges, `stereo.rewedge` with `_from_3d` (0.6.0); 3D SD records keep a 2D layout and their conformer (0.10.0) | |
| B-AC5.1 | L-alanine (S), its mirror image (R) | v1 | Full | checked | |
| B-AC5.2 | A CH2D centre gets R or S by Rule 2 and loses it without D | v1 | Full | checked: `[2H]C[C@@H](C)O` is R; propan-2-ol has none | |
| B-AC5.3 | Passes the hard CIP set (blocker under 98 percent) | v1 | Decision | the hard set run at 0.14.0: 91.6 percent agree, 2 wrong (B-5.3) | FormChem stays below the spec's 98 percent because it relies on RDKit's CIP labeller (see B-5.3); the result is recorded here rather than hidden. |
| B-AC5.4 | ABS to OR1 changes the V3000 collection, the label and CXSMILES | v1 | Full | checked: the CXSMILES extension `a:1` becomes `o1:1` and V3000 writes `MDLV30/STEREL1` | |
| B-AC5.5 | A wedge on a non-stereogenic carbon gives "misplaced wedge" | v1 | Full | `misplaced_wedge` (turn 2 chem notes) | |
| B-AC5.6 | (E) and (Z)-2-butene labelled; crossed gives no label and "unknown" | v1 | Full | checked E and Z; `either` gives `unknown_ez` (turn 2 chem notes) | |

### B6 Aromaticity

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| B-6.1 | Ring-based perception with pi counting and 4n+2 | v1 | Full | RDKit sanitisation (`perceive.sanitize`), `aromatic_rings` in the derived cache (0.3.0) | |
| B-6.2 | Selectable models: default, simple, MDL | v1 | Decision | `perceive.in_model` default, simple and MDL, POST `/api/analysis/aromaticity` (0.14.0); checked azulene, pyrrole, indole, 2-pyridone | The default model is used everywhere in the window; the simple and MDL models are offered through the engine route for comparison, not as a window setting. |
| B-6.3 | Kekulisation with a clear error naming the atoms | v1 | Full | `structure_problem` on import names the atoms (checked: "Can't kekulize mol. Unkekulized atoms: 0 1 2 3 4") | |
| B-6.4 | Kekule lines by default or a circle; circle sets aromatic order | v1 | Full | Preferences > Chemistry > Aromatic rings drawn as; `style.aromatic_circle` (0.4.0) | |
| B-AC6.1 | Benzene to indole aromatic; cyclooctatetraene and cyclobutadiene not | v1 | Full | checked: benzene, pyridine, pyrrole, furan, thiophene, naphthalene and indole aromatic; COT and cyclobutadiene not; azulene 2 rings (`perceive.aromatic_rings`, 0.14.0) | |
| B-AC6.2 | c1ccnc1 gives a named error, c1cc[nH]c1 reads | v1 | Full | checked | |
| B-AC6.3 | Same canonical SMILES drawn Kekule or as a circle | v1 | Full | checked: both give `c1ccccc1` | |

### B7 Canonicalisation and identifiers

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| B-7.1 | Canonical SMILES, stereo output, CXSMILES, a versioned canonical form | v1 | Decision | `be/services/chem/ids.py` `smiles`, `cxsmiles` (0.3.0) | The canonical form is RDKit's and its version is named in the derived method; identifiers are worked out again from the drawing, so no version is stored with them. |
| B-7.2 | Standard InChI and InChIKey, with the limits explained | v1 | Full | `ids.inchi` (standard, 0.3.0); an InChIKey row with InChI's limits as its tooltip and note (`fe/ui/analysis-properties.ts`, 0.14.0); chem14 window check | |
| B-7.3 | Hill formula with charges and isotopes; optional registry lookups off | v1 | Full | `ids.hill` (0.3.0); no network lookups exist | |
| B-AC7.1 | Ethanol in any order gives LFQSCWFLJHTTHZ-UHFFFAOYSA-N | v1 | Full | checked | |
| B-AC7.2 | Canonical SMILES stable over 1000 permutations of 10000 molecules | v1 | Decision | checked on 10 molecules x 100 random atom orders: 0 mismatches | Canonical SMILES come from RDKit's canonicaliser; the 10,000 by 1000 run was not made, so only the small check is claimed. |
| B-AC7.3 | Enhanced stereo groups do not change standard InChI | v1 | Full | checked: ABS and OR1 alanine give the same InChI | |

### B8 Structure to name and name to structure

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| B-8.1.1 | Name to structure: systematic, functional class, trivial dictionary, CAS inverted, stereo, isotopes, salts | v1 | Decision | the offline engine `be/services/names/` (629-entry dictionary, systematic parser), Insert > Structure from Name, `draw_from_name` (0.9.0) | Names are read offline so they never leave the machine; the reader covers systematic names on 49 ring parents, functional class names and a 629-entry dictionary, and refuses hydro prefixes, von Baeyer, spiro, larger fused and inverted CAS names rather than guess. |
| B-8.1.2 | Failure names a position and a reason; partial parse shown | v1 | Decision | refusals carry `position` and text (checked: "benzoic acdi" refused) | A refused name gives the place where reading stopped and the reason; that place is often the start of the name rather than the misspelt word. |
| B-8.1.3 | Pasted names placed with clean layout | v1 | Full | pasting a name opens Structure from Name filled in (0.9.0) | |
| B-8.2.1 | Structure to name for drug-like organics, IUPAC 2013 style, traditional option | v1 | Decision | the rule-based namer in the Analysis panel's Name section, `name_structure` (0.9.0) | The namer gives only names that read back to the same structure, so it refuses what it cannot name (about 56 percent of the dictionary is named) rather than give a wrong name; traditional names come from the dictionary. |
| B-8.2.2 | Round-trip guard on every generated name | v1 | Full | a systematic name is shown only when it parses back to the same InChIKey (`names/offline.py` `round_trip`, 0.9.0) | |
| B-8.2.3 | Unsupported structures return "no name" with a reason | v1 | Full | the Name section says why there is no name (0.9.0) | |
| B-8.2.4 | 99 percent round trip and 90 percent coverage on 5000 drug-like molecules | v1 | Decision | 352 of 629 dictionary structures named with 100 percent round trip (BUILD_NOTES 0.9.0) | Every name given reads back (100 percent round trip), but coverage stays near 56 percent and the 5000-molecule set was not run, so the 90 percent target is not met. |
| B-AC8.1 | "2-acetyloxybenzoic acid", "aspirin" and "acetylsalicylic acid" share one InChIKey | v1 | Full | checked: all three give BSYNRYMUTXBXSQ-UHFFFAOYSA-N | |
| B-AC8.2 | "(2S)-2-aminopropanoic acid" gives L-alanine (S) | v1 | Full | checked: QNAYBMKLOCPYGJ-REOHCLBHSA-N | |
| B-AC8.3 | Every emitted name passes the round trip or is marked | v1 | Full | names are emitted only after the round trip (0.9.0) | |
| B-AC8.4 | A misspelt name returns a failure position, never a wrong structure | v1 | Full | checked: "benzoic acdi" refused with position 0 and no structure | |

### B9 Analysis panel

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| B-9.1 | Live panel per fragment with a summed block, dot-separated salt formula | v1 | Full | Analysis panel (`fe/ui/analysis-panel.ts`, 0.3.0, 0.6.0); `ids.component_formulas` | |
| B-9.2 | Exact mass from the most abundant isotopes, electron mass for ions, 4 decimals | v1 | Full | `mass._mono` uses `GetMostCommonIsotopeMass`, `exact_mass` subtracts the electron mass (0.3.0) | |
| B-9.3 | Molecular weight from CIAAW conventional values, table year shown, 2 decimals | v1 | Full | CIAAW Standard Atomic Weights 2024 with conventional values for interval elements, the table and year in the method shown in the Properties tooltip (`be/data/atomic_weights.json`, `mass.weight_table`, 0.14.0); checked glucose 180.156, CHCl3 119.369 | |
| B-9.4 | m/z with adducts [M+H]+, [M+Na]+, [M+K]+, [M+NH4]+, [M-H]-, [M+Cl]-, [M+HCOO]- | v1 | Full | `isotopes.ADDUCTS` with all seven; the four new rows in the panel (`fe/ui/analysis-properties.ts`, 0.14.0); chem14 check and window check on glucose | |
| B-9.5 | Isotope pattern by convolution, 0.01 percent pruning, resolution setting, stick chart, copyable | v1 | Full | `be/services/chem/isotopes.py` stick plot in the panel, Copy Analysis (0.6.0); 0.01 percent pruning and a resolution of "unit" or 100 to 10,000,000 on both isotope-pattern routes (0.14.0); checked M+1 split at R 200000 | |
| B-9.6 | Elemental analysis with found values and 0.4 percent flags | v1 | Full | mass percentages to 2 decimals (0.3.0); "Elemental analysis: found" inputs with the difference and a 0.4 flag (`fe/ui/analysis-panel.ts` `mountFound`, 0.14.0); chem14 window check | |
| B-9.7 | Abbreviations and isotopes counted; unknown labels mark the panel incomplete | v1 | Full | expansions used for chemistry; `incomplete` and `unknown_label` warnings (0.6.0) | |
| B-AC9.1 | Caffeine: exact mass 194.0804, MW 194.19 | v1 | Full | checked: 194.080376 and 194.194 (shown 194.0804 and 194.19) | |
| B-AC9.2 | Bromobenzene: 156 and 158 at about 100 and 97 | v1 | Full | checked: 100.0 and 97.45 | |
| B-AC9.3 | CDCl3 with deuterium mass | v1 | Full | checked: CDCl3, 120.3841, exact 118.92066 | |
| B-AC9.4 | Glucose: C 40.00, H 6.71, O 53.29 within 0.01 | v1 | Full | checked with the CIAAW 2024 table (0.14.0): C 40.00, H 6.71, O 53.28 (53.2838, within 0.01 of 53.29; 53.29 comes from four-figure weights) | |

### B10 Calculated properties

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| B-10.1 | logP by atom contribution with a confidence note; MR | v1 | Full | Crippen cLogP and MR rows with method and note (`be/services/chem/props.py`, 0.6.0) | |
| B-10.2 | TPSA with optional S and P | v1 | Full | `tpsa` and `tpsa_sp` rows (0.6.0) | |
| B-10.3 | Donors and acceptors, simple and refined | v1 | Full | `hbd`, `hba`, `hbd_refined`, `hba_refined` (0.6.0) | |
| B-10.4 | Rotatable bonds | v1 | Full | `rotatable_bonds` (0.6.0) | |
| B-10.5 | Lipinski, Veber and Ghose filters | v1 | Full | `lipinski`, `veber` (0.6.0); `props.GHOSE` with Crippen cLogP and MR standing in for ALOGP, named in the method; Veber and Ghose rows in the Properties section (0.14.0); checked aspirin and ibuprofen pass, caffeine fails | |
| B-10.6 | pKa shipped disabled until a licensed model exists | v1 | Full | no pKa estimate ships, as the spec asks | |
| B-10.7 | logS and physical constants (optional, low priority) | v1 | Decision | | The spec marks these optional and low priority; FormChem leaves out predicted solubility and compound physical constants and shows cLogP, TPSA and the rule filters with their methods. |
| B-10.8 | Counts: heavy atoms, rings, aromatic rings, stereocentres, Fsp3, charge, fragments | v1 | Full | checked: aspirin rows `heavy_atoms` 13, `rings`, `aromatic_rings`, `stereocentres`, `undefined_stereocentres`, `fraction_csp3`, `formal_charge`, `pieces` | |
| B-AC10.1 | Aspirin TPSA 63.60 | v1 | Full | checked: 63.6 | |
| B-AC10.2 | Aspirin donors 1, acceptors 4, MW 180.16, no violations | v1 | Full | checked: 1, 4, 180.16 | |
| B-AC10.3 | Every row has a method label and is reproducible across platforms | v1 | Decision | every row has `method` and `note` (checked) | Every row names its method; only Linux builds were made, so reproducibility across platforms is not claimed. |

### B11 Reactions

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| B-11.1 | Steps, roles from geometry or set by hand, arrow semantics, plus signs without roles | v1 | Full | `be/services/chem/reactions.py` perception, `set-reaction-roles`, FORMAT.md Reactions on a page (0.5.0, 0.6.0) | |
| B-11.2.1 | Map numbers editable by hand | v1 | Full | `atom.map` drawn; Clear Atom Mapping (0.5.0); Reaction > Set Atom Map Number... numbers the selected atoms upwards (`set-atom-map-number`, 0.14.0); rx14 window check, map 42 kept in RXN V3000 | |
| B-11.2.2 | Automatic mapping by minimum chemical distance with tie rules | v1 | Full | Map Atoms with Indigo and an order search (`be/services/chem/mapping.py`, 0.5.0) | |
| B-11.2.3 | Reaction centres computed, editable, stored in RXN and V3000 | v1 | Full | `bond.reacting` from the mapping (0.5.0); reacting-centre marks drawn (`fe/canvas/render/marks-reaction.ts`) and set by hand from Reaction > Reacting Centre, written as RXCTR in V3000 (0.14.0); rx14 window check | |
| B-11.2.4 | Mapping quality indicator | v1 | Full | the mapping report counts mapped atoms (`map_ops`); the arrow badge shows mapped/total and turns amber when incomplete (0.14.0); rx14 window check 22/23 | |
| B-11.3 | Element and charge balance, smallest integer coefficients, co-product suggestions, coefficients shown | v1 | Full | Check Balance... and Balance Reaction (`be/services/chem/balance.py`, 0.5.0); coefficients over 1 drawn before their species (`marks-reaction.ts`, 0.14.0); rx14 window check | |
| B-11.4.1 | Grid columns, relations, limiting reagent, theoretical and percent yield, units, 3 significant figures | v1 | Full | Stoichiometry panel and Insert Stoichiometry Table (`be/services/chem/stoich.py`, `fe/ui/stoich-panel.ts`, 0.5.0) | |
| B-11.4.2 | Density and MW lookup for common solvents and reagents | v1 | Full | `be/data/densities.json` (65 neat liquids, matched by InChIKey), `stoich.density_lookup`, `/api/chem/densities`, used as the density placeholder in the panel (0.14.0); rx14 window check, ethanol 0.789 | |
| B-11.4.3 | Grid export as text and CSV | v1 | Full | the grid as a table on the page (0.5.0); copy as tab-separated text and save as CSV (`fe/ui/stoich-panel.ts` `stoichGrid`, 0.14.0); rx14 window check, 12 columns | |
| B-AC11.1 | 1.00 g benzoic acid and 1.2 eq SOCl2 give 8.19 mmol, 9.83 mmol, 0.713 mL | v1 | Full | integ5 verified 8.19, 9.83 and 0.713 | |
| B-AC11.2 | Percent yield to one decimal | v1 | Full | integ5 verified 86.9 percent | |
| B-AC11.3 | Esterification maps the carbonyl carbon and marks the C-O bond formed | v1 | Full | integ5 verified one C-O bond formed | |
| B-AC11.4 | A resonance arrow between different formulas warns | v1 | Full | `balance.resonance`, `resonance_formula` (integ5) | |
| B-AC11.5 | RXN export and import keep roles and map numbers | v1 | Full | RXN V2000 and V3000 with agents and conditions on line 4 (integ5) | |

### B12 Spectra prediction

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| B-12.1.1 | 1H and 13C prediction labelled predicted with a method tag and per-peak source | v1 | Full | FormChem increments 0.9.0, every signal with `method`, `version`, `confidence`, `rule` (`be/services/nmr/predict.py`, 0.9.0) | |
| B-12.1.2 | Environment-code lookup over an open shift database, increments as fallback | v1 | Decision | increments only, behind a predictor registry that can take a data-backed predictor (0.9.0) | plan question Q8 is unanswered, so no shift database ships |
| B-12.1.3 | Equivalence, first-order multiplets, default J values, exchangeable protons | v1 | Full | `be/services/nmr/coupling.py`, `environment.py`; notes for exchangeable and diastereotopic protons (0.9.0) | |
| B-12.1.4 | Simulated spectrum, journal-style peak table, atom links both ways, decoupled 13C, optional DEPT | v1 | Full | predicted spectrum object with linked multiplets (0.9.0); 1H and 13C journal-style peak tables with a DEPT-135 column and a copyable journal line in the Analysis panel (`fe/ui/analysis-spectra.ts`, 0.14.0); rx14 window check | |
| B-12.1.5 | Solvent changes only residual peaks | v1 | Full | the solvent choice changes only the italic residual and water rows (Fulmer et al. 2010), predicted shifts stay (`analysis-spectra.ts`, 0.14.0); rx14 window check CDCl3, DMSO-d6 | |
| B-12.2 | MS fragment prediction with neutral losses | v1 | Decision | isotope patterns of the molecular ion and adducts (0.6.0); rule-based EI fragment ions with neutral losses in the MS tab, `/api/chem/ms-fragments`, MCP `predict_ms_fragments` (`be/services/spectra/ms_fragments.py`, 0.14.0); rx14 check, ethyl acetate 9 ions | Fragment ions are listed with their losses and labelled indicative; clicking an ion does not highlight its atoms on the canvas, because the Analysis panel has no link back to the drawing. |
| B-12.3 | IR characteristic band list | v1 | Full | about 25 functional groups with textbook ranges in the IR tab, `/api/chem/ir-bands`, MCP `predict_ir_bands` (`be/services/spectra/ir_bands.py`, 0.14.0); rx14 window check | |
| B-12.4 | Shipped models carry their data licence | v1 | Full | the increments are FormChem's own data, recorded in NOTICE.md (0.9.0) | |
| B-AC12.1 | Ethyl acetate: s near 2.0 (3H), q near 4.1 (2H, J 7), t near 1.25 (3H) | v1 | Full | checked: 4.10 q 2H J 7.0, 2.05 s 3H, 1.25 t 3H J 7.0 | |
| B-AC12.2 | Para-disubstituted benzene shows two 2H doublets | v1 | Full | checked: 4-chlorotoluene 7.25 d 2H and 7.10 d 2H | |
| B-AC12.3 | Every predicted peak links to its atoms both ways | v1 | Full | every signal carries `atoms`; hover links both ways (0.9.0) | |
| B-AC12.4 | The About dialog lists training or lookup data and licences | v1 | Full | the About dialog lists its data sources (NMR increments, IR bands, EI fragment rules, solvent peaks, densities) with their origin (`fe/ui/help-dialogs.ts`, 0.14.0); NOTICE.md the same | |

### B13 Structure checking and clean-up

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| B-13.1 | Check rules with codes, severities and fixes (valence, labels, stereo, geometry, aromaticity, reaction, abbreviations, isotopes) | v1 | Full | 40 codes in three severities, `SEVERITY` and `FIX` in `be/services/chem/check.py`, Check Structure panel (0.6.0) | |
| B-13.2 | Clean structure, normalise, neutralise, strip salts, canonical tautomer, each one undoable step with a report | v1 | Full | Structure > Clean Up Structure (0.4.0), Structure > Standardise... with a preview (`be/services/chem/standardise.py`, 0.7.0) | |
| B-AC13.1 | Every check code is listed with atom references and highlighted | v1 | Full | rows select their atoms (0.6.0) | |
| B-AC13.2 | Normalising N(=O)=O gives N+(=O)O- and clears the warning | v1 | Full | checked: `standardise_mol(['normalise'])` gives `C[N+](=O)[O-]` | |
| B-AC13.3 | Clean structure keeps CIP labels and canonical SMILES | v1 | Full | checked on L-alanine | |

### B14 File formats: general rules

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| B-14.1 | Importers return structured warnings and skip bad records | v1 | Full | report items `{code, count, text, severity, ids}` (`be/services/chem/report.py`), the import note and Details (0.7.0); checked: `./formchem convert` skipped one broken record of 2,000 and named it | |
| B-14.2 | Exporters declare what they lose before saving | v1 | Full | `formats.loses`, `GET /api/formats` (0.7.0) | |
| B-14.3 | Read UTF-8, UTF-16 with BOM, Latin-1 and Windows-1252 | v1 | Full | `io._decode`: BOM (UTF-32, UTF-16), BOM-less UTF-16, UTF-8, Windows-1252, Latin-1 (0.14.0); export14 check of 9 encodings | |
| B-14.4 | LF, CRLF and CR line endings; LF on write | v1 | Full | readers split with `splitlines` (`be/services/chem/io.py`, `stream.py`) | |
| B-14.5 | Stream SD files of millions of records | v1 | Decision | `be/services/chem/stream.py` `iter_records` for the CLI, `batch_convert` and database import (0.7.0, 0.11.0) | Large SD files stream through the database import and the batch commands; File > Open draws the first 1000 records, and a million-record run was never made. |
| B-14.6 | Rescale foreign coordinates to the document bond length, keep the original scale for re-export | v1 | Decision | `convert.from_mol(bond_length=...)` rescales on import (0.3.0) | Foreign coordinates are rescaled to the drawing's bond length; the original scale is not kept, so a re-export uses FormChem's scale. |

### B15 File formats in detail

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| B-15.1 | Molfile V2000 with the M CHG rule, 999 limit, valence field, Sgroups, aliases | v1 | Decision | read and write through RDKit (`be/services/chem/io.py`, 0.7.0); checked: M CHG wins over the atom block; abbreviations written as SUP Sgroups and read back as labels (`io._superatom_groups`, `_contract_superatoms`, 0.14.0) | Superatom Sgroups round-trip; polymer SRU Sgroups are not read into brackets, so a polymer molfile opens as plain atoms. |
| B-15.2 | Molfile V3000 with collections, query attributes, RGROUP, TEMPLATE, coordinate bonds, ENDPTS | v1 | Decision | FormChem's own V3000 query reader and writer (`be/services/chem/v3000.py`, 0.6.0) | TEMPLATE blocks have nowhere to live in the FormChem format and ENDPTS needs variable attachment (see B-4.2.3), so both are left out. |
| B-15.3 | SD files with data fields round-tripped; grid or table on import | v1 | Full | `io.sd_fields`; File > Import lays out up to 50 records in a table (0.7.0); databases keep every field (0.11.0) | |
| B-15.4 | RXN V2000 and V3000, RD files with unknown fields kept | v1 | Full | `be/services/chem/rxnio.py`, `rdfio.py` read and write (0.5.0, 0.7.0) | |
| B-15.5 | SMILES, OpenSMILES, CXSMILES, reaction SMILES | v1 | Full | RDKit readers and writers (0.3.0, 0.7.0) | |
| B-15.6 | SMARTS import and export with warnings | v1 | Full | `smarts_opaque` and the `smarts_*` notes (0.6.0) | |
| B-15.7 | InChI import with layout; InChIKey not importable locally | v1 | Full | `io._read_inchi`; InChIKey is write-only (0.7.0) | |
| B-15.8 | CML read and write, with and without namespace | v1 | Full | `io._read_cml` with `_local` tag names, `be/services/chem/cml.py` (0.7.0) | |
| B-15.9 | JCAMP-DX import (compressed forms, LINK blocks) and export of predicted spectra with peak tables | v1 | Full | FormChem's own reader and writer in `be/services/spectra/` (0.9.0) | |
| B-15.10 | HELM import to full atoms with a shipped monomer library; export only when every monomer maps | v1 | Full | `be/services/helm/` with 55 monomers written for FormChem, Copy as HELM (0.12.0) | |
| B-15.11 | The reference suite's XML format: colour and font tables, pages, nodes, text runs, arrows, steps | v1 | Decision | CDXML read and write through Indigo (`be/services/chem/cdxio.py`, 0.7.0); colour and font tables, text runs and atom and bond colours kept (`cdxio._restyle`, 0.14.0) | Text fonts, sizes, faces and colours and atom and bond colours round-trip; bond length, page setup, curved arrows, names, data and R-group members go through the Indigo bridge, which drops them. |
| B-15.12 | The binary format: tag stream, unknown tags preserved | v1 | Decision | CDX read and write through Indigo (0.7.0) | Binary CDX goes through Indigo, which does not keep unknown tags, and the clean-room rule keeps reference-suite files out of the project, so none was tried. |
| B-15.13 | High-fidelity round trips with a 200-document golden corpus | v1 | Decision | a 14-drawing round-trip corpus (0.7.0); hand-written CDXML and molfile round trips (0.14.0) | The clean-room rule keeps reference-suite documents out of the project, so round trips are checked on FormChem's own and hand-written files instead of a golden corpus. |
| B-AC15.1 | An untouched XML document re-saves with identical SMILES and text runs | v1 | Full | open, save, open of a hand-written CDXML keeps SMILES and every run's font, size, face and colour (0.14.0); export14 check (not a reference-suite file) | |
| B-AC15.2 | An abbreviation node round-trips as an abbreviation | v1 | Full | OMe and Ph round-trip as labels through CDXML (Indigo fragment nodes) and molfile V2000 and V3000 (0.14.0); export14 check | |
| B-AC15.3 | A V2000 molfile with M CHG uses only those values | v1 | Full | checked: atom block +3 on C ignored, O gets -1 from M CHG | |
| B-AC15.4 | A 1200-atom molecule saves as V3000 with a notice | v1 | Full | checked: the molfile is V3000 with a `v3000` note | |
| B-AC15.5 | One million SD records stream under 1 GB | v1 | Decision | the stream reader; 10,000 records to SMILES in about 1.5 s (0.7.0) | The reader streams record by record, but a million-record run was never made, so the memory bound is not claimed. |
| B-AC15.6 | The import warning list names every dropped feature | v1 | Full | the import report with codes and counts (0.7.0) | |

### B16 Clipboard formats

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| B-16.1 | Copy: native, reference binary, molfile flavour, text, vector, PNG, HTML with molfile, OLE | v1 | Decision | native drawing, SMILES text, SVG, PNG and an HTML picture carrying the drawing (`fe/app/clip-system.ts`, 0.7.0, 0.12.0); molfile and RXN flavours and the molfile in the HTML picture (0.14.0) | Copy carries the drawing, SMILES, pictures and the molfile; the reference suite's binary flavour is its own format, EMF and PDF need a native clipboard in the desktop shell, and OLE is a plan non-goal. |
| B-16.2 | PNG and SVG exports embed the structure | v1 | Full | `embedded_source` in SVG metadata, a PNG text chunk and PDF (0.7.0) | |
| B-16.3 | Paste priority including names behind a confirmation and optional image recognition | v1 | Decision | native, pictures with a drawing, every text format, names through Structure from Name (0.7.0, 0.9.0); a molfile flavour wins over SMILES text (0.14.0) | Paste reads every flavour FormChem writes and every text format; there is no reference binary flavour (see B-16.1) and no image recognition. |
| B-16.4 | Pasted structures in office documents stay editable | v1 | Decision | pictures carry the drawing (0.7.0) | Pictures pasted into office documents carry the drawing and come back editable in FormChem; OLE is a plan non-goal and no office program was tried. |
| B-AC16.1 | Copy then paste into a text editor gives canonical SMILES | v1 | Full | Copy writes SMILES as text (0.7.0) | |
| B-AC16.2 | A copied PNG pasted back gives the same structure and coordinates | v1 | Full | Copy as PNG keeps the drawing; identical ids and coordinates (0.7.0) | |
| B-AC16.3 | A pasted IUPAC name asks, then draws | v1 | Full | the paste opens Structure from Name filled in (0.9.0) | |

### B17 Other formats (lower priority)

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| B-17 | PDB and mmCIF, XYZ, MOL2, commonchem JSON, web editor JSON, SVG, PDF, EPS with data, image DPI | v2 | Partial | PDB and mmCIF readers with ligand bond orders (0.10.0); XYZ export; SVG, PDF, EPS with data (0.7.0) | no XYZ, MOL2 or JSON interchange import |

### B18 Performance, determinism and privacy

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| B-18.1 | Budgets: valence and mass under 5 ms, CIP 50 ms, SMILES 10 ms, InChI 50 ms, names 500 ms, NMR 1 s | v1 | Decision | a 254-atom derive in 72 ms after an edit, 2 ms cached (turn 2 chem notes); whole operations timed at 4x throttling in the integ14 performance run (0.14.0) | Timing is measured on whole operations (derive, open, nudge, undo, save) rather than budget by budget, so the separate budgets are not claimed. |
| B-18.2 | All computation local; online services opt-in and never sending structures without consent | v1 | Full | no network call in the engine's chemistry; Preferences > Network lists everything that could go online, all off (0.2.0) | |
| B-18.3 | Determinism tests in CI on three platforms | v1 | Decision | | the owner has not asked for tests (plan question Q6), so CI runs no determinism tests |

### B19 FormChem goes further

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| B-19.1 | Every engine function as a typed MCP tool | v1 | Full | 104 tools: parse and convert, validate, get_structure, names, properties, NMR, reactions, render (0.12.0); `standardise` and `balance_reaction` as typed tools (0.14.0); export14 in-process checks | |
| B-19.2 | A "why" view for warnings, CIP labels, properties and NMR peaks | v2 | Partial | property method tooltips (0.6.0); NMR signals carry `rule` and `terms` (0.9.0) | no view for CIP rules or atom-type contributions |
| B-19.3 | Generated names reparsed and parsed names regenerated | v2 | Partial | generated names are reparsed (0.9.0) | parsed names are not regenerated |
| B-19.4 | Fidelity report on export | v2 | Full | the "will lose" list and the report share one shape (0.7.0) | |
| B-19.5 | Chemical diffs between versions | v2 | None | | not built |
| B-19.6 | Notebook-grade stoichiometry with significant figures and write-up text | v2 | Partial | purity and MW overrides for salts and hydrates (0.5.0) | no significant-figure tracking, stock bookkeeping or write-up text |
| B-19.7 | Characterisation data checker | v2 | None | | not built |
| B-19.8 | Pluggable predictors with model cards | v2 | Partial | name engine and NMR predictor registries (0.9.0) | no model cards or local model loading |
| B-19.9 | Batch and headless command line sharing the app's algorithms | v1 | Full | `./formchem convert`, `batch`, `descriptors`, `render` (0.7.0); checked: 1,999 of 2,000 SD records to SMILES in 0.08 s with the broken record named | |
| B-19.10 | Privacy by design | v1 | Full | see B-18.2 | |
| B-19.11 | Published regression corpora | v2 | Decision | | no tests by the owner's rule (Q6) |
| B-19.12 | Reaction intelligence: mapping confidence, class labels, co-product assistant | v2 | Partial | co-product suggestions in Check Balance (0.5.0) | no confidence or reaction class |
| B-19.13 | Image to structure plug-in | v2 | None | | not built |
| B-19.14 | Screen-reader descriptions from the graph | v1 | Decision | Describe Structure: formula, name, ring systems, functional groups, stereo (`be/services/describe.py`, 0.12.0) | The description names ring systems, groups and stereocentres; it gives no positions such as "acid at position 1", and atom-by-atom focus speaks each atom's place instead. |

## Spec C: the suite beyond the 2D canvas

### C1 Product level

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| C-PROD-01 | One free edition, nothing gated by tier, account or network | v1 | Full | no licence, account or tier code anywhere in the engine or window | |
| C-PROD-01-AC1 | Offline install opens, edits, saves, minimises in 3D, searches a database and exports with no sign-in | v1 | Full | every one of these runs in the local engine; 3Dmol.js ships in the bundle (0.10.0) | not run with networking disabled |
| C-PROD-02 | Native on Windows 10+ (x64, ARM64), macOS 13+ and Linux (self-contained) | v1 | Decision | Tauri 2 shell with macOS, Windows and Flatpak config (`src-tauri/`, 0.1.0); the owner built on macOS arm64 (0.6.0); Linux deb, rpm and AppImage built and run (0.13.0) | One Tauri shell serves all three systems; Windows and ARM64 Windows builds were not made, so they are not claimed. |
| C-PROD-02-AC1 | One document saves byte-identical on all three platforms | v1 | Decision | the package writer is deterministic per platform (`be/services/package.py`) | Saves are the same on one system; documents were not compared across systems because Windows and macOS builds were not made in this pass. |
| C-PROD-02-AC2 | Every feature present on all three platforms or the exception stated | v1 | Decision | the CHANGELOG known issues and the wiki Desktop page name what each platform can and cannot do (0.13.0) | Platform exceptions are stated in the known issues and on the Desktop page rather than as a per-feature table. |
| C-PROD-03 | Never stops working because of a date, licence or account | v1 | Full | no expiry or licence check; the updater is off by default (`checkUpdates: false`) | |
| C-PROD-03-AC1 | Clock ten years ahead gives no warning and no lost feature | v1 | Full | nothing reads the date for permissions (read in code) | |
| C-PROD-04 | User data in open documented files; sync is a copy | v1 | Full | `.fchem` (docs/FORMAT.md), `.fcdb` SQLite (docs/DATABASE.md), the data folder | |
| C-PROD-04-AC1 | Deleting sync configuration leaves documents openable | v1 | Full | FormChem keeps no sync configuration; sync is any folder tool | |
| C-PROD-05 | Network features opt-in, on one settings page, each stating what leaves | v1 | Full | Preferences > Network (0.2.0) | |
| C-PROD-05-AC1 | Zero outbound requests with defaults during a full pass | v1 | Full | every network preference defaults off (`fe/ui/prefs/store.ts`) | no network log was taken |

### C2 3D modelling

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| C-3D-01 | 2D to 3D with hydrogens, wedges, double bonds, enhanced stereo, force-field relaxation, Mod+3 | v1 | Full | 3D > Build 3D from 2D (`build-3d`), `be/services/three_d/build.py` ETKDGv3 plus MMFF94 with stereo verified; 3D View is `Mod+3` (0.10.0) | |
| C-3D-01-AC1 | (R)-2-butanol builds as R | v1 | Full | checked: expected R, found R, `kept: true` | |
| C-3D-01-AC2 | trans-2-butene C=C dihedral within 10 degrees of 180 | v1 | Full | checked: 180.0 | |
| C-3D-01-AC3 | An undefined stereocentre gives a non-blocking notice | v1 | Full | checked: `unspecified_stereo` warning on butan-2-ol | |
| C-3D-01-AC4 | 150 heavy atoms convert in under 2 s | v1 | Decision | checked: 42 heavy atoms in 0.19 s; Taxol in 0.6 to 2.4 s (0.10.0) | Only the measured sizes are claimed; 150 heavy atoms were not timed. |
| C-3D-02 | Live link between 2D and 3D, limit 500 atoms adjustable | v1 | Full | the 3D View follows the selection (0.10.0); a live link rebuilds 3D after a 2D edit up to a limit of 500 atoms, settable from 50 to 20000 (`fe/ui/view3d-panel.ts` `liveLink`, 0.14.0); three14 window check | |
| C-3D-02-AC1 | A methyl added in 2D appears in 3D within 1 s | v1 | Full | three14 window check: rebuilt in 0.33 s at 4x throttling | |
| C-3D-02-AC2 | Rotating a bond in 3D moves no 2D atom | v1 | Full | conformers are separate from 2D coordinates (FORMAT.md `conformers`) | |
| C-3D-03 | Text to 3D from SMILES, InChI, formula or names, offline first | v1 | Decision | Structure from SMILES and Structure from Name insert in 2D, then Build 3D or the live link (0.9.0, 0.10.0, 0.14.0); PDB entries by id (0.14.0) | Text reaches 3D through the 2D drawing, so the structure can be checked first; there is no single text-to-3D box, and a formula names no single structure. |
| C-3D-03-AC1 | "caffeine" offline gives the structure, else "not resolved offline" | v1 | Full | checked: the offline dictionary gives RYYVLZVUVIJVGH-UHFFFAOYSA-N | |
| C-3D-04 | Hydrogen and valence repair without moving heavy atoms | v1 | Full | 3D > Repair Hydrogens rebuilds hydrogens from the stored heavy atoms (`be/services/three_d/rectify.py`, POST /3d/rectify, `repair-hydrogens-3d`, 0.14.0) | |
| C-3D-04-AC1 | Repair restores the formula with heavy-atom RMSD 0 | v1 | Full | three14 check: glycolamide with one hydrogen deleted back to C2H5NO2, RMSD 0.0 | |
| C-3D-10 | Conformer ensemble: default 50, up to 5000, ETKDG, fixed or user seed, threads, symmetry-aware RMSD pruning 0.5 | v1 | Full | 3D > Conformers... (`be/services/three_d/conformers.py` `search`, n 50, `GetBestRMS` at 0.5 Å, 0.10.0); seed, threads and up to 5000 in chunks of 25 (0.14.0); three14 check, seed 7 twice identical | |
| C-3D-10-AC1 | The same seed gives identical coordinates | v1 | Full | the seed is fixed (`SEED`) | not run twice |
| C-3D-10-AC2 | Butane keeps distinct anti and gauche conformers | v1 | Full | checked: 2 conformers, RMSD between them 0.662 Å | |
| C-3D-10-AC3 | Cancelling returns the conformers so far | v1 | Full | POST /api/3d/cancel, the Cancel button and `cancel-conformers` (0.14.0); three14 check: 49 kept after a cancel at 3 s | |
| C-3D-11 | Conformer table with energies, RMSD, dihedral, populations; play; export SD or XYZ | v1 | Full | the conformer table in the 3D View: kcal or kJ, temperature, RMSD, a dihedral column, play and export of ticked rows (`fe/ui/view3d-tools.ts` `ConformerTable`, 0.14.0); three14 window check, 600 K populations | |
| C-3D-11-AC1 | Populations sum to 100 percent | v1 | Full | checked: 78.92 and 21.08 | |
| C-3D-11-AC2 | Three selected conformers export as an SD file of three records with energies | v1 | Full | the SD export writes the chosen conformers with energy and method fields (molblock `conformer=a,b,c`, 0.14.0); three14 check: 3 records with energies | |
| C-3D-20 | Minimise whole or selection, MMFF94 default, UFF fallback, tight binding, method named | v1 | Full | 3D > Minimise Energy (`minimise-3d`), UFF fallback with the reason (0.10.0); xtb (0.12.0); "only the atoms selected in 2D" with the rest frozen (`minimise.py` `only`, 0.14.0) | |
| C-3D-20-AC1 | Sn gives "universal force field used: no organic parameters for Sn" | v1 | Full | checked: `uff_fallback`, "Universal force field used: no MMFF94 parameters..." | |
| C-3D-20-AC2 | Convergence default 0.01 kcal/mol/Å or 2000 steps, editable | v1 | Full | checked: `GRADIENT` 0.01, `MAX_ITERS` 2000; max steps and gradient inputs on the Energy tab (0.14.0) | |
| C-3D-20-AC3 | Show every N steps; 100 atoms under 1 s | v1 | Decision | minimisation reports before and after (0.10.0) | Minimisation shows the result rather than every N steps, and 100 atoms were not timed, so neither half is claimed. |
| C-3D-21 | Energy breakdown by force-field term | v1 | Full | MMFF94 terms by switching one term on at a time (`be/services/three_d/terms.py` `breakdown`, GET /3d/energy, Energy tab, 0.14.0); UFF gives the total with a note | |
| C-3D-21-AC1 | Terms sum to the total within 0.01 | v1 | Full | three14 checks: -26.406 against -26.4059 (route), -5.2717 against -5.2717 (window) | |
| C-3D-22 | Fixed atoms, distances, angles and dihedrals during minimisation | v1 | Full | a scan holds its dihedral (0.10.0); fixed atoms and distance, angle and dihedral constraints in `minimise.py`, pinned from a measurement (0.14.0) | |
| C-3D-22-AC1 | A dihedral fixed at 60 reads 60.0 plus or minus 0.5 | v1 | Full | three14 check: butane dihedral held at 60 reads 60.0 | |
| C-3D-23 | Tight-binding refinement as a separate LGPL program | v2 | Full | xtb and CREST found by path, run as separate processes (`be/services/xtb/`, 0.12.0) | |
| C-3D-23-AC1 | Without the program the item explains how to enable it | v2 | Full | Preferences > 3D > Tight-Binding Programs says where to get it (0.12.0) | |
| C-3D-23-AC2 | Water O-H 0.95 to 0.98 Å and H-O-H 102 to 106 degrees | v2 | Partial | xtb output is read back as a conformer | only stand-in programs were run |
| C-3D-24 | Molecular dynamics | v3 | None | | DEV_PLAN non-goal |
| C-3D-24-AC1 | 1 ps of ethanol at 300 K within 20 K | v3 | None | | not built |
| C-3D-30 | Lines, licorice, ball and stick, space-filling, cartoon, trace, ribbon, per selection | v1 | Full | Wire, Stick, Ball and Stick, Space Filling, Cartoon (0.10.0); trace and ribbon and per-selection overrides (`fe/ui/view3d-viewer.ts` `setOverride`, 0.14.0) | |
| C-3D-30-AC1 | Switching five modes under 100 ms each | v1 | Decision | the styles switch in the 3Dmol.js viewer | The switch was never timed, so the 100 ms figure is not claimed. |
| C-3D-30-AC2 | A 5000-residue protein defaults to cartoon and ligands, above 30 fps | v1 | Decision | the PDB default is cartoon with ligands as ball and stick (0.10.0) | The default is in place; the frame rate on a 5000-residue protein was never measured, so it is not claimed. |
| C-3D-31 | Colour by element, chain, residue, structure, B-factor, charge, property or one colour | v1 | Full | element colours and the ESP surface (0.10.0); colour by element, chain, residue, secondary structure, B-factor, charge or one colour (`setColour`, 3D > Colour, 0.14.0) | |
| C-3D-31-AC1 | Partial-charge colouring shows a legend with range and palette | v1 | Full | the ESP legend names the method, version and charge range (0.10.0) | |
| C-3D-32 | Labels for symbols, indices, charges, CIP, residues; dashed hydrogen bonds | v1 | Full | measurement labels on the model; atom labels (symbol, number, charge, CIP, residue) and dashed hydrogen bonds (`view3d-viewer.ts` `findHBonds`, 0.14.0) | |
| C-3D-32-AC1 | A water dimer shows one dashed hydrogen bond | v1 | Full | three14 window check: exactly 1 hydrogen bond | |
| C-3D-33 | Scene hierarchy panel with selection by name, distance and SMARTS | v2 | None | | not built |
| C-3D-33-AC1 | "Within 5 Å of ligand" selects only those residues | v2 | None | | not built |
| C-3D-34 | Orthographic and perspective, fit, align, stereo pairs, PNG at any size with transparency, glTF | v1 | Full | Reset view, Export 3D View as PNG (opaque or transparent) and glTF (`fe/io/glb.ts`, 0.10.0); orthographic toggle, x, y and z alignment, PNG at any size and stereo pairs (`fe/ui/view3d-render.ts`, 0.14.0) | |
| C-3D-34-AC1 | A 4000 x 4000 PNG with no tiling seams | v1 | Full | drawn in one pass by an offscreen viewer (0.14.0); three14 window check: 4000 x 4000 saved in 34 s | |
| C-3D-34-AC2 | 3MF opens in a slicer with atom colours | v3 | None | | 3MF is a v3 item |
| C-3D-40 | van der Waals, solvent-accessible and solvent-excluded surfaces, probe 1.4 Å with a solvent picker and resolution presets | v1 | Full | 3D > Surface: van der Waals, solvent accessible (1.4 Å), solvent excluded (0.10.0); solvent probe picker and low, medium and high resolution (`be/services/three_d/surface.py`, Surface tab, 0.14.0) | |
| C-3D-40-AC1 | A lone carbon's surface area matches the sphere within 2 percent | v1 | Full | three14 check: 36.32 against the sphere's 36.32 Å² | |
| C-3D-40-AC2 | A larger probe strictly increases the accessible area | v1 | Full | three14 checks: aspirin SAS 306.9, 365.0, 432.3, 567.6 Å² for probes 1.0 to 2.7; the window 275.4 to 349.7 | |
| C-3D-41 | Empirical-charge ESP map labelled approximate | v2 | Full | ESP-mapped surface from Gasteiger charges with a legend that says so (0.10.0) | |
| C-3D-41-AC1 | Legend with units and method; acetic acid most negative on the oxygens | v2 | Full | the legend names method, version and range (0.10.0) | |
| C-3D-42 | Quantum surfaces from cube or wavefunction files | v2 | None | | not built |
| C-3D-42-AC1 | A water HOMO cube shows two lobes at 0.02 with a fast slider | v2 | None | | not built |
| C-3D-43 | Surface styles, clipping plane, 2D slice panel | v2 | Partial | surface opacity in the model3d object (FORMAT.md) | no mesh or dots, no clipping or slices |
| C-3D-43-AC1 | A slice through benzene shows a ring contour | v2 | None | | not built |
| C-3D-44 | Surface area and enclosed volume | v1 | Full | area and volume for the van der Waals, SAS and SES surfaces, the SES area labelled an estimate (`surface.py`, Surface tab, `compute_surface`, 0.14.0) | |
| C-3D-44-AC1 | Values with units update when the probe changes | v1 | Full | three14 window check: the Surface tab updates with units when the probe changes | |
| C-3D-50 | Orbital viewer from wavefunction files | v2 | None | | not built |
| C-3D-50-AC1 | One HOMO and one LUMO marked, HOMO lower | v2 | None | | not built |
| C-3D-50-AC2 | Orbital energy diagram exports as SVG | v2 | None | | not built |
| C-3D-51 | Built-in extended-Hückel quick orbitals | v2 | None | xtb reports the HOMO-LUMO gap only (0.12.0) | no orbitals |
| C-3D-51-AC1 | Ethylene HOMO is a pi orbital | v2 | None | | not built |
| C-3D-60 | Distance, angle and dihedral measurements kept as overlays, a table, live | v1 | Decision | 3D > Measure in 3D, ångström to 3 decimals, degrees to 1, signed dihedral with the IUPAC sign (`be/services/three_d/measure.py`, 0.10.0, 0.14.0); live values in the Measure tab, kept on a 3D object (0.14.0) | Measurements are live and listed in the Measure tab and kept on structures that have a 3D object; on a structure without one they last while the panel is open, because keeping them would need a new field in the file contract. |
| C-3D-60-AC1 | Staggered ethane H-C-C-H near 60 or 180 | v1 | Full | `measure.dihedral` is signed from -180 to 180 (read in code) | |
| C-3D-60-AC2 | Measurements survive save and reload | v1 | Decision | kept in `model3d.labels` (0.10.0) | Measurements are saved with a structure's 3D object; a structure without one has nowhere to keep them in the file contract (see C-3D-60). |
| C-3D-61 | Interactive bond rotation, refusing ring bonds | v1 | Full | `be/services/three_d/rotate.py`, POST /3d/rotate, the Measure tab slider and `rotate-bond-3d` (0.14.0) | |
| C-3D-61-AC1 | A ring bond shows "cannot rotate a ring bond" | v1 | Full | three14 check: "Cannot rotate a ring bond." and the drawing is unchanged | |
| C-3D-62 | Dihedral scan, -180 to 180 in 10 degree steps, relaxed or rigid, chart, CSV and multi-structure export | v1 | Full | 3D > Dihedral Scan... relaxed, defaults -180, 180, 10 (`scan.angles`), plot with minimum and barrier, keep points as conformers (0.10.0); rigid scans and CSV (0.14.0); three14 check: butane barrier 5.21 relaxed, 10.60 rigid kcal/mol | |
| C-3D-62-AC1 | Butane: minima near 180 and plus or minus 65, maximum near 0 | v1 | Full | 0.10.0 exit: anti, gauche near plus or minus 65, eclipsed at 0, barrier 5.1 kcal/mol | |
| C-3D-62-AC2 | A 2D scan at 30 degrees gives a 12 by 12 or 13 by 13 grid | v2 | None | | no 2D scan |
| C-3D-63 | Geometry tables and a Z-matrix editor | v2 | None | | not built |
| C-3D-63-AC1 | Editing a bond length in the table moves the model | v2 | None | | not built |
| C-3D-70 | Input generators for quantum programs with a live preview | v2 | None | the xtb dialog sets method, charge, unpaired electrons and solvent (0.12.0) | no input generator for other programs |
| C-3D-70-AC1 | Multiplicity 3 for O2 updates the preview | v2 | None | | not built |
| C-3D-70-AC2 | Odd electrons with multiplicity 1 are refused | v2 | None | | not built |
| C-3D-71 | Job runner with per-job folder, log, cancel and history | v2 | Partial | xtb and CREST jobs with progress, Cancel Job and the last lines on failure (`be/services/xtb/jobs.py`, 0.12.0) | no other programs; no job history |
| C-3D-71-AC1 | Cancel stops the child within 5 s | v2 | Partial | `runner.py` kills the process group (taskkill on Windows) | checked with stand-in programs only |
| C-3D-71-AC2 | Jobs survive a restart as history | v2 | None | | jobs live in memory only |
| C-3D-72 | Output readers: geometries, energies, orbitals, modes, NMR shielding | v2 | Partial | xtb and CREST outputs read back (`be/services/xtb/parse.py`, 0.12.0) | no other programs, trajectories or vibrational modes |
| C-3D-72-AC1 | An optimisation loads as a trajectory with an energy chart | v2 | None | | not built |
| C-3D-72-AC2 | Frequencies listed, animated, with an IR spectrum | v2 | None | | not built |
| C-3D-73 | Docking front end | v3 | None | | DEV_PLAN non-goal |
| C-3D-73-AC1 | Poses sorted by score | v3 | None | | not built |
| C-3D-80 | PDB and mmCIF from disk or by id, compressed mmCIF, altlocs, models, insertion codes, waters, assemblies | v1 | Decision | FormChem's own PDB and mmCIF readers, waters hidden, chains, ligands and altlocs listed (`be/services/three_d/pdb.py`, `mmcif.py`, `structure.py`, 0.10.0); 3D > Open from PDB by id with consent each time, the model player, the altloc switch and PDB REMARK 350 assemblies (`fetch.py`, `variants.py`, 0.14.0) | Download by id, models, altlocs and PDB assemblies are read; binary mmCIF and mmCIF assembly records are not, so such an entry is opened as text mmCIF or PDB. |
| C-3D-80-AC1 | A 10-model file shows a model slider; altlocs toggle | v1 | Full | three14 window check: 1L2Y gives a 38-position slider, 1EJG altlocs A, B and C switch | |
| C-3D-81 | Cartoon from records or computed, ligand focus with contacts, sequence strip | v1 | Full | cartoon with helices and sheets from the file and Focus the ligand (0.10.0); the binding-site view (residues within 5 Å as sticks with hydrogen bonds) in the Model tab (0.14.0); the sequence strip is v2 | |
| C-3D-81-AC1 | Clicking a residue in the sequence strip selects it | v2 | None | | no sequence strip |
| C-3D-82 | Ligand to 2D with dictionary bond orders or inferred, flagged | v2 | Full | 3D > Extract Ligand... with 30 bundled ligands (`be/services/three_d/ligand.py`, 0.10.0) | |
| C-3D-82-AC1 | Inferred bond orders show "bond orders inferred" | v2 | Full | the toast says "bond orders inferred" (0.10.0) | |
| C-3D-83 | 100 000 atoms load and rotate interactively | v3 | Partial | 3Dmol.js viewer (0.10.0) | not measured; Import carries at most 50 MB |
| C-3D-83-AC1 | 100 000 atoms load under 10 s and rotate at 30 fps | v3 | None | | not measured |
| C-3D-90 | Small-molecule CIF: cell, symmetry, completed molecule, packing | v1 | Full | `be/services/three_d/crystal.py`: cell, symmetry operations, completed molecules, packing of 1 to 4 cells and the unit-cell box (0.14.0) | |
| C-3D-90-AC1 | Z = 4 shows four molecules in the cell | v1 | Full | three14 route and window check: "P 21/c: 4 molecules in the cell (Z = 4)" | |
| C-3D-90-AC2 | Disordered sites drawn distinctly and hidden by part | v1 | Full | disorder parts drawn translucent and hidden per part in the Model tab (0.14.0) | |
| C-3D-91 | Displacement ellipsoids | v2 | None | | not built |
| C-3D-91-AC1 | Probability 50 to 30 percent shrinks the ellipsoids | v2 | None | | not built |
| C-3D-92 | CIF to 2D with bond orders and charges | v2 | None | | not built |
| C-3D-92-AC1 | An organic salt gives cation and anion with charges | v2 | None | | not built |

### C3 The structure database

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| C-DB-01 | One local SQLite file: compounds with identifiers, fingerprints, timestamps, ids; fields; related tables; attachments; audit log | v1 | Full | `.fcdb` (`be/services/database/schema.py`: `compounds`, `fields`, `field_values`, `attachments`, `audit`, docs/DATABASE.md, 0.11.0) | |
| C-DB-01-AC1 | The file opens in a generic SQLite browser with readable tables | v1 | Full | plain SQLite tables and text columns (0.11.0) | |
| C-DB-01-AC2 | 1 million compounds under 3 GB | v1 | Decision | measured up to 100,000 records (0.11.0) | Only the measured 100,000 records are claimed; a million-record database was never built. |
| C-DB-02 | Field types: numbers with units, text, rich text, dates, booleans, choices, structures, reactions, images, files, links, computed | v1 | Full | `FIELD_TYPES` in `schema.py`; Database > Fields... (0.11.0) | |
| C-DB-02-AC1 | A computed cLogP field follows a structure edit | v1 | Full | computed descriptors follow the structure (`be/services/database/computed.py`, 0.11.0) | |
| C-DB-03 | Drag-and-drop forms designer with Generate Form | v2 | Partial | Generate Form in single column, two columns or cards, stored in the `forms` table (`be/services/database/forms.py`, 0.11.0) | no drag-and-drop designer, buttons, subforms or charts |
| C-DB-03-AC1 | A 12-field schema generates a form with no overlap | v2 | Full | the generated layout stacks every field (`forms.py`) | |
| C-DB-03-AC2 | Form layouts travel inside the file | v2 | Full | the `forms` table (0.11.0) | |
| C-DB-04 | Exact (stereo, isotopes, charges, tautomers), substructure with queries and SMARTS, similarity at 0.70 | v1 | Decision | `be/services/database/search.py` exact with stereo, salts, charges and tautomers, substructure screened by pattern fingerprints, Tanimoto similarity (0.11.0) | Exact search offers stereo, salt, charge and tautomer options; it has no separate isotope option. |
| C-DB-04-AC1 | Benzene substructure in 100,000 compounds under 1 s, aromatic six-rings only | v1 | Full | 0.45 to 0.54 s on 100,000 records (0.11.0 changelog) | |
| C-DB-04-AC2 | A higher similarity threshold never adds hits | v1 | Full | hits are filtered by score at the threshold (`search.py`) | |
| C-DB-04-AC3 | "Ignore stereo" finds both enantiomers, "match stereo" one | v1 | Full | the stereo rule of exact search (0.11.0) | |
| C-DB-05 | Formula ranges, mass, text (contains, starts, word, regex), numbers, dates, choices, empty; AND, OR, NOT; within a hit list | v1 | Full | `TEXT_MATCHES` and groups in `be/services/database/query.py`, Advanced Search (0.11.0) | |
| C-DB-05-AC1 | C 6 to 8 and N 1 returns no compound with 0 or 2 N | v1 | Full | formula ranges such as `C6-8H*N1O0-2` (0.11.0) | |
| C-DB-06 | Reaction search by role with reaction-centre matching | v2 | None | reaction fields search as text only | not built |
| C-DB-06-AC1 | Amine reactant to amide product finds couplings only | v2 | None | | not built |
| C-DB-07 | Named hit lists, saved, renamed, combined, exported | v1 | Full | `be/services/database/hitlists.py`, union, intersection, difference (0.11.0) | |
| C-DB-07-AC1 | 30 and 20 with 5 common intersect to 5 | v1 | Full | set intersection in `hitlists.py` | |
| C-DB-08 | Saved queries in a tree with last run and count | v2 | Full | saved queries in folders with their last count (`saved.py`, 0.11.0) | |
| C-DB-08-AC1 | Re-running after adding records shows the new count | v2 | Full | `last_run` and the count are rewritten on each run | |
| C-DB-09 | Form, table, gallery and plot views | v1 | Full | Table, Gallery, Form, Plot and Notebook views with sorting, resizing, frozen and hidden columns and thumbnails (`fe/ui/database/`, 0.11.0) | |
| C-DB-09-AC1 | Lasso of 10 scatter points makes a hit list of those 10 | v2 | Full | rectangle or lasso selection becomes a hit list (0.11.0) | |
| C-DB-10 | Import SD, RD, SMILES, CSV, spreadsheets, drawings; new, append, merge; mapping; error report; streaming, cancellable | v1 | Decision | Import Records... with column mapping, check step, merge and Stop (`be/services/database/imports.py`, 0.11.0) | Spreadsheets come in as CSV or TSV saved from the spreadsheet program; `.xlsx` is not read. |
| C-DB-10-AC1 | 10,000 SD records with 3 bad import 9,997 and name the 3 | v1 | Full | 0.11.0 exit: records 1500, 5000 and 8500 reported | |
| C-DB-10-AC2 | Merge on identity shows counts before commit | v1 | Full | the check counts added, updated and failed (0.11.0) | |
| C-DB-11 | Export SD, SMILES, CSV, spreadsheets with images, a PDF report | v1 | Decision | Export Records... to SD (V2000 or V3000), SMILES, CSV (`exports.py`, 0.11.0); notebook entries export as HTML (0.11.0) | Records export to SD, SMILES and CSV; spreadsheets with pictures and PDF reports are left out, and the notebook's HTML export gives a printable record. |
| C-DB-11-AC1 | SD export and re-import keeps InChIKeys and fields | v1 | Full | 0.11.0 exit: 2,218 out and back | |
| C-DB-12 | Duplicate check on add with open, new batch or add anyway | v1 | Full | Structure > Add to Database with the duplicates dialog (0.11.0) | |
| C-DB-12-AC1 | A hydrochloride with salt stripping offers the free base | v1 | Full | the salts rule strips before matching (`search.py`, 0.11.0) | |
| C-DB-13 | Clustering and diverse subsets | v2 | None | | not built |
| C-DB-13-AC1 | A cluster id field and size summary | v2 | None | | not built |
| C-DB-14 | Single user with file locking (v1); self-hosted sync (v3) | v1 | Full | `.lock` file in `be/services/database/store.py`, read-only for a second holder (0.11.0) | |
| C-DB-14-AC1 | A second instance gets read-only mode | v1 | Full | "A database another FormChem already has open opens read-only and says why" (0.11.0) | |
| C-DB-15 | Database performance | v1 | Decision | see C-DB-15-AC1 | Performance was measured up to 100,000 records only, so the spec's sizes are not claimed. |
| C-DB-15-AC1 | A million records open under 3 s; the table scrolls at 60 fps | v1 | Decision | the table pools 25 rows and pages records (0.11.0) | Not measured at a million records (see C-DB-15). |

### C4 Tables of structures and spreadsheets

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| C-TB-01 | A sheet document with typed columns and structure thumbnails | v1 | Decision | the database table view with typed fields and structure pictures (0.11.0) | There is no separate sheet document: tables of structures live in the structure database, whose table, typed fields and pictures do the same work. |
| C-TB-01-AC1 | 500 pasted SMILES become 500 structures in under 3 s | v1 | Decision | | No sheet (see C-TB-01); SMILES lists are imported into a database. |
| C-TB-02 | Descriptor columns with methods in tooltips | v1 | Decision | database computed fields (cLogP, TPSA, donors, acceptors, rotatable bonds, rings, Fsp3) with their method (0.11.0) | Descriptor columns live in databases (see C-TB-01), with the fields the database computes. |
| C-TB-02-AC1 | Editing a structure recomputes its row | v1 | Decision | true for database records | True for database records; there is no sheet (see C-TB-01). |
| C-TB-03 | Enumeration from a core and substituent lists into a table | v2 | Partial | Enumerate R-Groups... lists and copies the products (0.6.0) | no product table |
| C-TB-03-AC1 | R1 (3) x R2 (4) gives 12 rows | v2 | Partial | the enumeration counts the Cartesian product | listed in a dialog, not rows of a table |
| C-TB-04 | Spreadsheet import and export with pictures and SMILES | v1 | Decision | CSV and TSV in and out of databases (0.11.0) | SMILES travel to and from spreadsheet programs as CSV and TSV; `.xlsx` with pictures in cells is left out. |
| C-TB-04-AC1 | Pictures in cells and SMILES beside them in a spreadsheet program | v1 | Decision | | No `.xlsx` (see C-TB-04). |
| C-TB-05 | Spreadsheet add-ins over loopback | v3 | None | | DEV_PLAN non-goal |
| C-TB-05-AC1 | "FormChem is not running" with a launch button | v3 | None | | not built |

### C5 Reference and teaching tools

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| C-REF-01 | Periodic table window with element properties, colouring, search, insert | v1 | Full | Window > Periodic Table (`fe/ui/periodic-table-window.ts`, `periodic-table`, data from the PubChem periodic table and `GET /api/elements`, 0.14.0) | |
| C-REF-01-AC1 | Hovering carbon shows weight and two isotopes with abundances | v1 | Full | three14 window check: [12.0096, 12.0116], 12C 98.93 and 13C 1.07 percent | |
| C-REF-01-AC2 | Each property's source and version in an About panel | v1 | Full | the window's About panel lists 4 sources with versions (0.14.0) | |
| C-REF-02 | Browsable abbreviation table, user additions, expand and contract | v1 | Full | Window > Abbreviation Library... with a drawn preview, remove and Define (`abbreviation-library`, 0.14.0); labels14 window check, 222 rows | |
| C-REF-02-AC1 | A new user abbreviation is available at once | v1 | Full | a saved entry resolves on the next conversion (`abbrev.save_user`, 0.14.0); checked CH3-Bnz C9H10O2 and the library count at once | |
| C-REF-03 | Constants panel (CODATA) and unit converter | v1 | Full | Window > Constants and Units (`fe/ui/constants-dialog.ts`, CODATA 2022, `constants-units`, 0.14.0) | |
| C-REF-03-AC1 | 1 hartree is 627.5 kcal/mol | v1 | Full | three14 window check: 1 hartree = 627.5095 kcal/mol | |
| C-REF-04 | TLC plate tool with co-spots, Rf, vector export | v2 | Partial | TLC plates with lanes, spots and Rf (0.5.0) | spots cannot be dragged; no intensity or co-spot lanes |
| C-REF-04-AC1 | Dragging a spot updates its Rf; 0 at origin, 1 at front | v2 | Partial | Rf runs 0 at the origin to 1 at the front (`rfAt`) | spots cannot be dragged |
| C-REF-05 | Gel tool with ladders and log-linear sizes | v2 | None | | not built |
| C-REF-05-AC1 | A band on a ladder band reports that size | v2 | None | | not built |
| C-REF-06 | Mass tools: formula, masses, adducts and charge states, isotope plot, elemental analysis, fragmentation sketch | v1 | Decision | Analysis panel properties and isotope stick plot (0.6.0); seven adducts and found elemental analysis (0.14.0); `mass.fragments` and POST `/api/analysis/fragments` (0.14.0) | Formula, masses, seven adducts, the isotope plot and elemental analysis are in the window; the fragmentation sketch is given by the engine route for agents and scripts, with the MS tab's predicted fragment ions in the window. |
| C-REF-06-AC1 | One bromine gives two near-equal peaks 2 apart | v1 | Full | checked: bromobenzene 100.0 and 97.45 | |
| C-REF-07 | Stoichiometry grid with recomputation, limiting reagent, theoretical yield | v1 | Full | Stoichiometry panel (0.5.0) | |
| C-REF-07-AC1 | 1.00 mmol limiting and 1.2 equivalents give 1.20 mmol | v1 | Full | the scale and equivalents rule in `be/services/chem/stoich.py` (integ5 values) | |
| C-REF-08 | Original glassware as editable vector groups | v2 | Full | 11 glassware templates made of groups, shapes and lines (`be/data/templates/glassware.json`, 0.5.0) | |
| C-REF-08-AC1 | Every item is an editable vector group | v2 | Full | checked: the glassware templates hold only `group`, `shape` and `line` objects | |
| C-REF-09 | Teaching mode with exercises | v2 | None | | not built |
| C-REF-09-AC1 | "Draw (S)-alanine" accepted in any orientation | v2 | None | | not built |

### C6 Integration

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| C-INT-01 | Copy puts PNG, SVG, PDF (macOS), the FormChem format, molfile and SMILES on the clipboard; pictures carry the drawing | v1 | Decision | Copy and Copy as Live Structure write SVG and PNG with the drawing inside, an HTML picture, SMILES and the native drawing (0.7.0, 0.12.0); a molfile flavour and the molfile inside the HTML picture (0.14.0) | Copy carries pictures with the drawing, SMILES and the molfile (inside the HTML picture where the browser drops the molfile type); a PDF flavour needs a native clipboard and is left out. |
| C-INT-01-AC1 | Paste into a word processor, reopen on another OS, paste back: same InChIKey and coordinates | v1 | Decision | a picture pasted back gives the same structure and coordinates (0.7.0) | Pictures pasted back give the same structure; no word processor or second system was tried, so the office round trip is not claimed. |
| C-INT-01-AC2 | The picture looks the same in Windows, macOS and Linux office programs | v1 | Decision | SVG carries its font subsets and PNG is rasterised by FormChem (0.7.0) | Pictures carry their fonts or are rasterised by FormChem; office programs were not tried, so the claim is not made. |
| C-INT-02 | Embedding server on Windows; "Re-edit picture" everywhere with update in source | v2 | Partial | a dropped or pasted picture with a drawing opens editable (0.7.0, 0.12.0); live structure Save writes the picture back for Form apps (0.12.0) | the Windows embedding server is a plan non-goal; no update for other office programs |
| C-INT-02-AC1 | On macOS, dragging an embedded-data picture onto the window opens it | v2 | Partial | drops onto the canvas insert or open the drawing (0.12.0) | dropping from Finder or another app onto the desktop window was not tried |
| C-INT-03 | Document scanner for embedded structures | v2 | None | | not built |
| C-INT-03-AC1 | 50 documents indexed and searched by substructure | v2 | None | | not built |
| C-INT-04 | Slide generator | v2 | None | | not built |
| C-INT-04-AC1 | 10 molecules give a 10-slide deck | v2 | None | | not built |
| C-INT-10 | Shared live structure objects in sibling Form apps, updated after editing | v2 | Partial | FormChem's side: `docs/LIVE_STRUCTURES.md`, the `Library/` folder, `formai://formchem/edit`, `edit-live`, 3 MCP tools (0.12.0) | the sibling apps' side is not built |
| C-INT-10-AC1 | Editing in FormChem updates the sibling's picture within 2 s | v2 | Partial | Save writes the item and raises its revision in 0.47 s (0.12.0 exit) | no sibling app reads it yet |
| C-INT-10-AC2 | Without FormChem the sibling still shows the picture and exports the molfile | v2 | Partial | every library item has an SVG, a PNG and a molfile on disk (0.12.0) | no sibling app reads it yet |
| C-INT-20 | Notebook entries with scheme, stoichiometry, procedure, attachments, products and hashed sign-off | v2 | Full | Database > Notebook (`be/services/notebook/`, `fe/ui/notebook/`, 0.11.0) | |
| C-INT-20-AC1 | A changed signed entry shows "modified after signing" and keeps the signed version | v2 | Full | signing with SHA-256 and the versions list (0.11.0) | |
| C-INT-21 | Export as HTML bundle, PDF/A and documented JSON | v2 | Partial | Export Notebook Entry... to HTML and JSON (`be/services/notebook/export.py`, 0.11.0) | no PDF/A |
| C-INT-21-AC1 | The PDF/A passes a validator | v2 | None | | no PDF/A |
| C-INT-30 | Apache-2.0 web component with an in-browser engine | v2 | None | | not built |
| C-INT-30-AC1 | Works from a static host with the network blocked | v2 | None | | not built |
| C-INT-30-AC2 | Set and get in molfile, SMILES and native; SVG and PNG; events; read-only; theming | v2 | None | | not built |
| C-INT-31 | Web component clipboard with picture metadata | v2 | None | | not built |
| C-INT-31-AC1 | Desktop copy pastes into the component without an extension | v2 | None | | not built |
| C-INT-40 | Documents as files; external changes and conflict copies detected; visual merge | v1 | Decision | the file changed bar with Reload and Keep Mine (`be/services/file_watch.py`, `fe/ui/file-changed-bar.ts`, 0.12.0) | An outside change is caught and the person chooses Reload or Keep Mine, with 20 saved versions per drawing to go back to; conflict copies made by sync services are not detected and there is no visual merge. |
| C-INT-40-AC1 | An outside change offers reload or keep within 2 s | v1 | Full | 0.47 to 0.85 s in the 0.12.0 run | |
| C-INT-41 | Share as a self-contained file or a static HTML page with a 2D and 3D viewer | v1 | Decision | the `.fchem` package is self-contained (0.3.0); pictures carry the drawing (0.7.0) | Drawings are shared as self-contained `.fchem` files and as pictures that carry the drawing; there is no static HTML viewer page. |
| C-INT-41-AC1 | The HTML page opens offline and rotates in 3D | v1 | Decision | | No HTML share page (see C-INT-41). |
| C-INT-42 | Real-time collaboration without a vendor server | v3 | None | | DEV_PLAN non-goal |
| C-INT-42-AC1 | Two users' substituents both appear | v3 | None | | not built |

### C9 FormChem goes further

| Id | Requirement | Slice | Score | Evidence | Missing |
| --- | --- | --- | --- | --- | --- |
| C-9.1.1 | MCP over stdio and loopback HTTP with a token; writes return the structure and a picture | v1 | Full | `POST /mcp` and `setup/mcp_stdio.py`; the agent token (0.8.0); `agent_out.write_result` | |
| C-9.1.2 | open_document, new_document, save_document, list_open_documents | v1 | Full | the tools of the same names (0.8.0) | |
| C-9.1.3 | draw_from_smiles, draw_from_name, draw_from_molfile | v1 | Full | the tools of the same names (0.8.0, 0.9.0) | |
| C-9.1.4 | get_structure with SMILES, InChI, InChIKey, molfile, formula, masses | v1 | Full | `get_structure` (0.8.0) | |
| C-9.1.5 | render of an object, selection, page or 3D view | v1 | Full | `render` through the window's renderer (0.8.0); `render_3d`, a PNG of the 3D view through the window tool `render3d` (`be/services/three_d/agent.py`, 0.14.0; not run with a live client) | |
| C-9.1.6 | validate | v1 | Full | `validate` (0.8.0) | |
| C-9.1.7 | Edit tools: add_atom, add_bond, set_charge, set_stereo, replace_substructure, delete, clean_layout, align, add_arrow, add_text, add_reaction | v1 | Full | the 14 edit tools (0.8.0) | |
| C-9.1.8 | compute_properties | v1 | Full | `compute_properties` (0.8.0) | |
| C-9.1.9 | convert and batch_convert | v1 | Full | the tools of the same names (0.8.0) | |
| C-9.1.10 | 3D tools: build, conformers, minimise, measure, scan, surface, image | v1 | Full | `build_3d`, `conformers_3d`, `minimise_3d`, `measure_3d`, `scan_dihedral`, `export_3d` (0.10.0); `compute_surface`, `energy_terms_3d`, `rotate_bond_3d`, `repair_hydrogens_3d`, `render_3d`, `fetch_pdb` (0.14.0); three14 in-process checks | |
| C-9.1.11 | Database tools: create, import, search, get, update, export | v1 | Full | `db_create`, `db_import`, `db_search`, `db_get_record`, `db_update_record`, `db_export` and more (0.11.0) | |
| C-9.1.12 | One undo per call, confirmation for destructive file operations, an editing indicator and a call log | v1 | Full | one transaction per call; agents never overwrite files or close unsaved drawings; the editing chip with Stop; Agent Activity (0.8.0) | |
| C-9.1-AC1 | "Draw aspirin and check it" gives the right InChIKey with no user action | v1 | Decision | 0.8.0 exit: BSYNRYMUTXBXSQ-UHFFFAOYSA-N with one Allow once click | the family consent rule asks once before an outside agent first changes a drawing; Always allow removes the click |
| C-9.1-AC2 | One undo reverts one agent call | v1 | Full | 0.8.0 exit: one Ctrl+Z | |
| C-9.1-AC3 | HTTP without the token is rejected | v1 | Full | 401 with a message saying where the token is (0.8.0) | |
| C-9.1-AC4 | The call log lists tool, arguments, duration and status | v1 | Full | Agent Activity rows (0.8.0) | |
| C-9.2 | Batch command line and in-app dialog: convert, standardise, descriptors, render, deduplicate | v1 | Decision | `./formchem convert`, `batch`, `descriptors`, `render` with `--standardise`; `batch_convert` (0.7.0, 0.8.0); database import finds duplicates (0.11.0) | Batch work runs from the command line and the agents' `batch_convert`; there is no in-app batch dialog or deduplicate step, and the structure database reports duplicates on import. |
| C-9.2-AC1 | 10,000 SD records to SMILES in under 10 s with failures per record | v1 | Full | about 1.5 s (0.7.0); checked: 2,000 records in 0.08 s with the broken record named | |
| C-9.2-AC2 | The command line and the MCP batch tool give identical output | v1 | Full | both go through `be/services/batch.py`; integ8 compared them with `diff -r` | |
| C-9.3 | Autosave every 60 s and on agent calls, version history, an open format | v1 | Full | `be/services/history.py` 60 s and 20 versions, autosave after agent changes (0.3.0, 0.8.0), docs/FORMAT.md | |
| C-9.3-AC1 | Killing the process mid-edit recovers up to the last autosave | v1 | Full | the engine keeps the copies (0.3.0); Home lists them and opening the file offers its copy (0.19.1) | |
| C-9.4 | Keyboard 2D and 3D, screen reader summaries, safe palettes, scalable UI, reduced motion, WCAG 2.2 AA | v1 | Decision | keyboard drawing, spoken atoms and Describe Structure, High contrast and Colour-blind safe palettes, reduced motion in 3D (0.10.0, 0.12.0) | Keyboard drawing, spoken output, safe palettes and reduced motion are built; picking atoms in 3D needs a mouse, the interface follows the system's scaling (see A-14.2.5), and no formal WCAG audit was made. |
| C-9.4-AC1 | Keyboard and screen reader only: ethanol, formula, 3D, a C-O bond length | v1 | Decision | ethanol and its formula by keyboard (0.12.0 exit) | Ethanol and its formula are done by keyboard; a 3D measurement needs a mouse, so the whole pass is not claimed. |
| C-9.5 | Spectra viewer: JCAMP-DX, CSV, vendor-neutral exports; processing; peaks linked to atoms; overlays; vector export; attach to records | v2 | Partial | the spectrum object and Spectrum editor with peak picking, integrals, links, overlays, JCAMP-DX and CSV export (0.9.0); attachments in records and entries (0.11.0) | no CSV import, Fourier transform, phase or baseline correction |
| C-9.5-AC1 | A JCAMP-DX IR runs wavenumber downwards with the right y label | v2 | Full | 0.9.0 exit: 4000 to 500 left to right, "Transmittance (%)" | |
| C-9.5-AC2 | 1D proton integrals normalise to a chosen count | v2 | Full | type the value an integral should read (0.9.0) | |
| C-9.5-AC3 | A peak and its atom light each other | v2 | Full | links both ways (0.9.0) | |
| C-9.6 | Notebook view with templates, sample ids and search | v2 | Full | entry templates, products linked to records, text and substructure search (0.11.0) | |
| C-9.6-AC1 | Substructure search across entries finds schemes with the query | v2 | Full | `nb_search` and the Notebook search (0.11.0) | |
| C-9.7 | Shared structure library visible from every Form app | v2 | Partial | `Library/` with `library.json` and the Structure Library dialog (0.12.0) | sibling apps do not read it yet |
| C-9.7-AC1 | A structure starred in FormChem appears in a sibling's picker | v2 | Partial | Star Structure writes the Favourites kind (0.12.0) | no sibling picker exists yet |
| C-9.8 | NMR, acidity and partition with method, version and confidence | v2 | Partial | NMR per-atom confidence, cLogP with its method, names with confidence (0.6.0, 0.9.0) | no acidity estimate (see B-10.6) |
| C-9.8-AC1 | Hovering a predicted value shows method and version | v2 | Full | property rows and NMR signals carry method and version (0.6.0, 0.9.0) | |
| C-9.9 | Reaction planning with a local model | v3 | None | | not built |
| C-9.9-AC1 | Without the model, it explains installing and makes no call | v3 | None | | not built |
| C-9.9-AC2 | A suggestion inserts as an editable reaction | v3 | None | | not built |
| C-9.9-AC3 | No suggestion is presented as verified | v3 | None | | not built |
| C-9.10 | Quantum workflow assistant | v3 | None | | not built |
| C-9.10-AC1 | Completes offline for 20 atoms with a report | v3 | None | | not built |
| C-9.11 | Safety and supplier lookups, opt-in, cached | v3 | None | | not built |
| C-9.11-AC1 | Hazard panel shows source and date and works from cache | v3 | None | | not built |

## v1 gaps

At 0.14.0 no v1 row is Partial or None. The 267 rows that were (at 0.12.0) stay listed here in their 28 groups, in the order a chemist drawing for a paper, a lab or a class would have missed them: each group says how many of its rows phase 14 brought to Full and names the rows that now carry a Decision, whose sentence is in the row itself.

| Rank | Gap at 0.12.0 | Full at 0.14.0 | Decision rows |
| --- | --- | --- | --- |
| 1 | Reaction schemes do not hold together | 13 of 13 | none |
| 2 | Typed labels and the abbreviation library | 11 of 14 | A-5.3-AC3, A-5.3.6, B-3.1.2 |
| 3 | Journal styles on an existing drawing | 5 of 5 | none |
| 4 | Drawing gestures, ring and template fusion, bond tools | 16 of 19 | A-4.6.2, A-7.2.1, A-7.2.4 |
| 5 | Atom and bond properties | 10 of 12 | A-5.6.1, A-5.6.7 |
| 6 | Selection and transforms | 8 of 11 | A-10.4.1, A-10-AC2, A-10.1.5 |
| 7 | Keyboard map | 0 of 3 | A-15.1, A-15.2, A-5.1.9 |
| 8 | Exports and clipboard flavours | 3 of 9 | A-13.2.1, A-13.4, A-13.1.1, A-13.2.3, B-16.1, B-16.3 |
| 9 | Text and label rendering | 9 of 10 | A-5.3.9 |
| 10 | The reference suite's XML and binary formats, office paste | 3 of 11 | B-15.11, B-15.12, B-15.13, B-15.1, B-15.2, B-14.6, B-16.4, A-13.3.2 |
| 11 | Stereo breadth | 2 of 6 | B-5.6, B-5.3, B-AC5.3, B-5.5.3 |
| 12 | Generic structures and polymers | 3 of 14 | B-4.2.3, B-AC4.2, B-4.2.2, B-2.1, B-AC4.4, A-7.3.2, A-7.3.3, A-7.3.4, A-7.3.5, B-2.4.3, B-AC2.3 |
| 13 | Analysis details | 8 of 10 | C-REF-06, B-6.2 |
| 14 | Names | 0 of 4 | B-8.1.1, B-8.2.1, B-8.1.2, B-8.2.4 |
| 15 | Stoichiometry and prediction extras | 6 of 8 | B-12.2, B-10.7 |
| 16 | Pages | 8 of 9 | A-2.1.1 |
| 17 | Annotation objects | 5 of 11 | A-7.4.1, A-6.2.4, A-7.6.4, A-2.3.9, A-2.3.11, A-16.5 |
| 18 | Biopolymer sequences | 0 of 3 | A-2.3.10, A-7.7.1, A-7.7.2 |
| 19 | 3D for small molecules | 30 of 34 | C-3D-03, C-3D-20-AC3, C-3D-60, C-3D-60-AC2 |
| 20 | Proteins and crystals | 5 of 6 | C-3D-80 |
| 21 | Reference tools | 5 of 5 | none |
| 22 | Sheets, spreadsheets and the database | 0 of 10 | C-TB-01, C-TB-01-AC1, C-TB-02, C-TB-02-AC1, C-TB-04, C-TB-04-AC1, C-DB-10, C-DB-11, C-DB-04, C-9.2 |
| 23 | Undo | 4 of 4 | none |
| 24 | Accessibility | 0 of 8 | A-14.2.3, A-14.2.4, A-14.2.5, A-14-AC1, C-9.4, C-9.4-AC1, B-19.14, A-17.14 |
| 25 | Sharing and office round trips | 0 of 6 | C-INT-41, C-INT-41-AC1, C-INT-40, C-INT-01, C-INT-01-AC1, C-INT-01-AC2 |
| 26 | Layers and the grid default | 1 of 4 | A-2.6, A-2.6-AC1, A-2.6-AC2 |
| 27 | Agent reach | 2 of 2 | none |
| 28 | Platforms, determinism and scale, measured rather than built | 0 of 16 | C-PROD-02, C-PROD-02-AC1, C-PROD-02-AC2, B-1.4, B-AC10.3, B-AC7.2, B-7.1, B-18.1, B-14.5, B-AC15.5, C-3D-01-AC4, C-3D-30-AC1, C-3D-30-AC2, C-DB-01-AC2, C-DB-15, C-DB-15-AC1 |

Some of the new Decisions say that a feature was built but not run, or that a size or platform was not measured, rather than that FormChem does something else: A-5.3-AC3, A-14-AC1, A-17.14, C-INT-01-AC1, C-INT-01-AC2 and the scale and platform rows of group 28, for example. They are scored as Decisions so this file claims nothing that was not seen to work.

### The 0.12.0 gap list as it was

| Rank | Gap | Rows |
| --- | --- | --- |
| 1 | Reaction schemes do not hold together: conditions stay behind when the arrow moves, no Space Reaction, no auto-stretch, step letters, wrapping, arrow badge or drawn coefficients, no hand-set map numbers or reacting marks | A-11.2, A-11-AC2, A-11.6, A-11-AC1, A-11.3, A-11.4, A-11.5, A-11.8, B-11.3, B-11.2.1, B-11.2.3, B-11.2.4, A-16.4 |
| 2 | Typed labels: condensed formulas (CH2OH, (CH2)3CH3, C(O)NHMe) are not understood, the abbreviation library is 106 entries, no Define Abbreviation, picker or repeat label | A-5.3.1, B-3.1.4, A-5.3.7, A-5.3.8, A-5.4.1, B-3.2.1, A-5.4.2, C-REF-02, C-REF-02-AC1, B-3.2.2, A-5.1.8, A-5.3-AC3, A-5.3.6, B-3.1.2 |
| 3 | Journal styles cannot be applied to a drawing that exists, and there is no style panel or style file | A-9.4.1, A-9-AC2, A-9.4.2, A-9-AC1, A-9.4.3 |
| 4 | Drawing gestures: templates and rings do not fuse or rotate by drag, no aromatic-circle or Kekule toggle clicks, no join, missing bond tools, fixed length always on, no smart guides, nudge modifiers swapped | A-7.2.2, A-7.1.3, A-4.6.2, A-7.1.4, A-7.1.5, A-7.1.1, A-4.2.6, A-4.2.2, A-4.3, A-4.1.13, A-4.1.10, A-4.1.7, A-4.1.4, A-3.2, A-3.6, A-3.7, A-7.2.1, A-7.2.4, A-16.3 |
| 5 | Atom and bond properties: no properties panels, atom numbers, draggable charges, circled charge or lone pair bar controls, periodic table picker, pending two-letter tooltip, hydrogen bond tool or "ignore warnings" | A-5.1.7, A-4.5, A-5.2, A-5.6.1, A-5.1.5, A-5.6.6, A-5.6.2, A-5.6.4, A-5.6.7, A-5.1.2, B-2.2, B-2.5 |
| 6 | Selection and transforms: rotate by angle and both ways, flip keeping wedges, side handles, Shift for free rotation, triple-click, group drill-down and integral groups, Clean Up key and report | A-10.3.2, A-10.3.3, A-10.3.1, A-10.4.1, A-10-AC2, A-10.1.2, A-10.1.5, A-2.4.2, A-2.4.3, A-12.1, A-12.4 |
| 7 | Keyboard map: Mod+N, Mod+O, Mod+W, Mod+J and Shift+Mod+K unbound; hover key table not shown or editable; tool keys differ | A-15.1, A-15.2, A-5.1.9 |
| 8 | Exports and clipboard flavours journals and other programs expect: 1200 dpi, TIFF, JPEG, WebP, monochrome, transparent PNG by default, PDF/A, text-as-paths SVG, EMF and PDF flavours, molfile and binary flavours, FASTA paste, print options, byte-identical SVG | A-13.2.2, A-13.2.1, A-13.4, A-13.1.1, A-13.1.2, A-13.2.3, B-16.1, B-16.3, A-17.15 |
| 9 | Text and label rendering: per-character formatting keys, run style controls, justified text, Renumber Compounds, heat and hv presets, vertical labels, allene dot, "use Me", mitre joins, wedge ends meeting ring bonds, a colour picker with the emphasis red | A-5.3.9, A-5.7.2, A-5.7.4, A-6.4.2, A-8.4, A-8.5, A-8.6, A-8.1, A-8.3.2, A-8.8 |
| 10 | The reference suite's XML and binary formats lose colours, fonts, text runs, curved arrows and abbreviations; Sgroups, TEMPLATE blocks, UTF-16 and the original scale are not kept; no golden corpus; office paste untried | B-15.11, B-AC15.1, B-AC15.2, B-15.12, B-15.13, B-15.1, B-15.2, B-14.6, B-14.3, B-16.4, A-13.3.2 |
| 11 | Stereo breadth: atropisomers, allene axial chirality, the CIP hard set, the enhanced-stereo InChI option and an explanation of InChI's limits | B-5.6, B-5.1.2, B-5.3, B-AC5.3, B-5.5.3, B-7.2 |
| 12 | Generic structures and polymers: link nodes, variable attachment, polymer formulas and bracket semantics, haptic bonds, query export to plain SMILES | B-4.2.3, B-AC4.2, B-4.2.2, B-2.1, B-4.3, B-AC4.3, B-AC4.4, A-7.3.2, A-7.3.3, A-7.3.4, A-7.3.5, B-4.4, B-2.4.3, B-AC2.3 |
| 13 | Analysis details: CIAAW weights with the table year (glucose O 53.28), four adducts, isotope pruning and resolution, found values in elemental analysis, Ghose, fragmentation sketch, the hypervalent Fix button, azulene and selectable aromaticity models | B-9.3, B-AC9.4, B-9.4, B-9.5, B-9.6, C-REF-06, B-10.5, B-2.4.2, B-AC6.1, B-6.2 |
| 14 | Names: hydro prefixes, bridged, spiro and fused names, failure positions at the misspelt word, namer coverage (about 56 percent) | B-8.1.1, B-8.2.1, B-8.1.2, B-8.2.4 |
| 15 | Stoichiometry and prediction extras: density table, grid CSV, NMR peak table and DEPT, solvent peaks, MS fragments, IR bands, data sources in About, logS | B-11.4.2, B-11.4.3, B-12.1.4, B-12.1.5, B-12.2, B-12.3, B-AC12.4, B-10.7 |
| 16 | Pages: one page only, no page size, poster or auto-grow controls, headers and footers, Fit Page to Drawing, page and object agent tools | A-2.2.1, A-2.2.4, A-2.1.3, A-2.2.2, A-2.2.3, A-2.1-AC2, A-2.1.1, A-16.1, A-16.2 |
| 17 | Annotation objects: table cell editing, TLC spot and lane editing, shape style controls, pen and path tools, orbital fill and phase, arrow head handles, gels, linked images, agent tools for them | A-7.5, A-7.6.2, A-7.6.3, A-7.4.2, A-7.4.1, A-6.5, A-6.2.4, A-7.6.4, A-2.3.9, A-2.3.11, A-16.5 |
| 18 | Biopolymer sequences: no sequence object, FASTA or one-letter entry, display modes or complementary strands | A-2.3.10, A-7.7.1, A-7.7.2 |
| 19 | 3D for small molecules: live link, rectify, conformer cancel, seed, table columns and subset export, minimise selection with constraints, energy terms, representations and colours, labels and hydrogen bonds, PNG size and projection, surface areas and volumes, measurements table, bond rotation, rigid scan and CSV, agent surface and 3D render tools | C-3D-02, C-3D-02-AC1, C-3D-04, C-3D-04-AC1, C-3D-03, C-3D-21, C-3D-21-AC1, C-3D-22, C-3D-22-AC1, C-3D-20, C-3D-20-AC2, C-3D-20-AC3, C-3D-10, C-3D-10-AC3, C-3D-11, C-3D-11-AC2, C-3D-61, C-3D-61-AC1, C-3D-60, C-3D-60-AC2, C-3D-62, C-3D-44, C-3D-44-AC1, C-3D-40, C-3D-40-AC1, C-3D-40-AC2, C-3D-34, C-3D-34-AC1, C-3D-30, C-3D-31, C-3D-32, C-3D-32-AC1, C-9.1.10, C-9.1.5 |
| 20 | Proteins and crystals: download by id, model player, altloc switch, assemblies, binding-site view, CIF symmetry and packing | C-3D-80, C-3D-80-AC1, C-3D-81, C-3D-90, C-3D-90-AC1, C-3D-90-AC2 |
| 21 | Reference tools: periodic table window with element data, constants and unit converter | C-REF-01, C-REF-01-AC1, C-REF-01-AC2, C-REF-03, C-REF-03-AC1 |
| 22 | Sheets, spreadsheets and the database: no sheet document, no .xlsx in or out, no pictures in cells, no isotope rule in exact search, no PDF report, no in-app batch dialog | C-TB-01, C-TB-01-AC1, C-TB-02, C-TB-02-AC1, C-TB-04, C-TB-04-AC1, C-DB-10, C-DB-11, C-DB-04, C-9.2 |
| 23 | Undo: no "undo agent changes since", no selection restore, no memory cap, no saved undo history | A-14.1.3, A-14.1.5, A-14.1.1, A-14.1.4 |
| 24 | Accessibility: ARIA tree of atoms, one structure box with formulas, UI zoom, 3D by keyboard, positions in descriptions, a real screen reader pass | A-14.2.3, A-14.2.4, A-14.2.5, A-14-AC1, C-9.4, C-9.4-AC1, B-19.14, A-17.14 |
| 25 | Sharing and office round trips: a static HTML viewer page, conflict copies and merge, PDF flavour, word processor round trips untried | C-INT-41, C-INT-41-AC1, C-INT-40, C-INT-01, C-INT-01-AC1, C-INT-01-AC2 |
| 26 | Layers and the grid default | A-2.6, A-2.6-AC1, A-2.6-AC2, A-3.5 |
| 27 | Agent reach: Standardise, balancing, isotope patterns and HELM writing only through `run_command` | B-1.6, B-19.1 |
| 28 | Platforms, determinism and scale, measured rather than built: Windows and Linux desktop builds, cross-platform byte identity, timing budgets, a million records, 150-atom 3D, large proteins, the canonical form version | C-PROD-02, C-PROD-02-AC1, C-PROD-02-AC2, B-1.4, B-AC10.3, B-AC7.2, B-7.1, B-18.1, B-14.5, B-AC15.5, C-3D-01-AC4, C-3D-30-AC1, C-3D-30-AC2, C-DB-01-AC2, C-DB-15, C-DB-15-AC1 |
