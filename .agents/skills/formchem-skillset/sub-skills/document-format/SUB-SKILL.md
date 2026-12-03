---
name: document-format
description: "FormChem's format contract: docs/FORMAT.md with its two implementations, frontend/src/engine/model.ts and ops.ts in the window and backend/app/services/model.py and ops.py in the engine. Covers document.json (pages, the objects map, fragments with atom and bond maps, styles and presets, ids), ops set, ins, del and move with their inverses, transactions and undo, validation, coalescing, the derived cache shape and the .fchem package. Use when adding a field or object kind, when an op or path is refused, when a transaction does not undo cleanly, when the window and engine disagree about a document, or before any code builds ops by hand."
---

# Document format

## Purpose

Keep one document model that the engine, every window, extensions and agents read the same way. `docs/FORMAT.md` is the contract: when code disagrees with it, the file wins and the code is the bug. The two models are mirror images, so a change that lands in one language only is a split brain that shows up later as a refused transaction or a lost field.

## File map

| Path | Role |
| --- | --- |
| `docs/FORMAT.md` | The contract: units and ids, document.json, styles and the built-in presets, pages, objects, fragments, abbreviation expansions, the other object kinds with the version each is built from, reactions, the derived cache, the `.fchem` package, ops and transactions, validation, coalescing, shared examples, versioning |
| `frontend/src/engine/model.ts` | Types for every record, constants (`FORMAT`, `FORMAT_VERSION`, `ELEMENTS`, `STYLE_PRESETS`, `BOND_ORDERS`, `BOND_STEREO` and the other enums), helpers (`newId`, `emptyDocument`, `emptyFragment`, `resolveStyle`, `bondSpacing`, `getFragment`, `bondsOf`, `neighbours`, `bondBetween`, `fragmentBounds`, `pageOf`) and `validate(doc): string[]` |
| `frontend/src/engine/ops.ts` | Pure ops with structural sharing: `applyOp`, `applyOps`, `normalize`, `invert`, `inverseOf`, `makeTransaction`, `applyTransaction`, `undoOf`, `redoOf`, `compactOps`, `coalesce`, path builders (`objectPath`, `atomPath`, `bondPath`, `pagePath`), `deleteAtomsOps`, and `touched(ops)` for the renderer's patch list |
| `backend/app/services/model.py` | The same records as TypedDicts, the same constants and helpers in snake case, and `validate(doc) -> list[str]` with error strings identical to the TypeScript ones |
| `backend/app/services/ops.py` | The same ops, mutating in place with rollback: `apply`, `apply_ops` (all or nothing), `make_transaction`, `apply_transaction` (validates, rolls back and raises `OpError` with `.errors`), `undo_of`, `redo_of`, `coalesce`, `delete_atoms_ops` |

## The model in five facts

1. Every object lives in the top-level `objects` map keyed by id; pages hold `order` (ids, back to front) and groups hold `children`. Atoms and bonds are maps inside a fragment. So most paths are plain keys: `["objects", fid, "atoms", aid, "x"]`.
2. Units are points; x right, y down, origin at the page's top-left; atom positions are absolute page coordinates; angles are degrees counter-clockwise as the person sees them, so direction `t` is the vector `(cos t, -sin t)`.
3. Ids are a one-letter kind prefix plus 8 characters of `[a-z0-9]`, unique across the document and never reused. Everything (extensions and agents included) addresses records by id, never by position. A `set` whose last key is `"id"` is refused.
4. A reversed wedge is `a` and `b` swapped: the narrow end is always atom `a`. `bold`, `dashed` and `hashed` are display flags beside `order`, not orders.
5. The derived cache (SMILES, InChI, formula, masses, implicit hydrogens, valence errors, warnings) is engine output. It is never stored in document.json or the package; readers drop a `derived` key if one appears.

## Ops and transactions

- Four ops: `set` (map key, or list item by index or id step; absent `value` deletes the key), `ins`, `del`, `move`. Each carries what its inverse needs (`old`, `index`, `del`'s `value`, `from`). A sender may leave those out and name list items by `{ "id": ... }`; normalising fills them in from the document, and only normalised ops are stored or broadcast, so `invert` needs no document.
- Root keys `format`, `format_version`, `id`, `created`, `modified`, `derived` are never touched by ops. The engine sets `modified` on save, outside ops.
- A transaction is `{id, label, origin, ops, inverse, at, coalesce?}`; origin is `user`, `agent`, `history` (undo and redo, made only by the engine) or `system`. One transaction is one undo step: one per gesture, per command and per agent call. Build all of a gesture's ops first, then commit once.
- Deleting an atom deletes its bonds in the same transaction (`deleteAtomsOps` / `delete_atoms_ops` order them bonds first). Adding a fragment is a `set` into `objects` plus an `ins` into the page's `order`.
- In the window, documents are immutable: `ops.ts` copies the path and shares the rest, and the renderer diffs by reference. Never mutate a document object in TypeScript. In Python, `ops.py` mutates and rolls back with the inverses on failure.

## Validation and coalescing

- Validation is structural and runs on the whole document after every transaction, in both languages: root shape, id pattern and uniqueness, map key equals record id, every object reachable exactly once from a page, atom and bond field ranges, bond ends in the same fragment, no duplicate bond between one pair. Valence is never a validation error; it is a warning in the derived cache.
- The window validates before it sends; the engine validates again and rejects the whole transaction with the first error decisive.
- Coalescing merges a transaction into the previous one when both carry the same non-empty `coalesce` key, the same non-history origin, the new `at` is within 1000 ms, nothing was applied in between and the previous one was not undone. Keys name the stream: `nudge`, `drag:[gesture id]`, `style:[field]`, `label:[atom id]`.

## Changing the contract

1. Write the change in `docs/FORMAT.md` first: the field, its type, default, range and the version it is built from, plus a validation rule if it has one.
2. Mirror it in `model.ts` and `model.py` in the same change: type, constant, default, validation line with the identical error string.
3. If the shape of ops or paths changes, change `ops.ts` and `ops.py` together and rerun the FORMAT.md shared examples in both languages.
4. Raise `FORMAT_VERSION` only for a change an older reader would misread, and add a migration note under Versioning.
5. During a parallel build the contract files have one owner per turn; another agent records the needed change in its notes instead of editing them.

## Gate

- [ ] `docs/FORMAT.md`, `model.ts` and `model.py` say the same thing; the error strings match word for word.
- [ ] A scratch script outside the repo runs the FORMAT.md shared examples through both implementations and gets identical normalised ops, inverses, documents and errors.
- [ ] `cd frontend && npx tsc --noEmit` and `backend/venv/bin/python -m compileall -q backend/app` are clean.
- [ ] Every new code path that changes a document commits exactly one transaction per gesture, command or agent call.
