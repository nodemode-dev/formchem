---
name: drawing
description: "Draws in FormChem with the 0.8.0 agent tools: draw_from_smiles (structures, several per line, and reaction SMILES as whole schemes), draw_from_molfile (V2000, V3000, SD), add_reaction, free-space placement and x, y, naming, the drawing tools' write result, and the document tools list_open_documents, new_document, open_document, save_document and close_document, plus convert and batch_convert for files. Use when the person asks an agent to draw, put or add a structure or reaction in FormChem, start a new drawing, open a file as a drawing, save or close one, or convert structure files with FormChem."
---

# Drawing

## Purpose

Put structures and reaction schemes on the person's page directly, where they will not cover anything, as one undo step each, and know exactly what was drawn from the answer. Hands back the new object ids, the structure as FormChem reads it, and a picture to check.

## Preconditions

`get_context` has been called (`session-and-connection`). No drawing needs to be open: the draw tools make one and show it in the window. The first draw call of an outside agent asks the person in the window; that question is the only click the person needs to give.

## Workflow 1: draw a structure

1. **Get the text right first.** Use a SMILES you are sure of (canonical or isomeric; keep stereo marks `@`, `/`, `\` when the person asked for a stereoisomer). For a file the person gave, `draw_from_molfile` keeps its own coordinates.
2. **Draw.** `draw_from_smiles {smiles, name?}`, or `{smiles, doc}` when several drawings are open. Leave `x` and `y` out: FormChem lays the structure out with its scored 2D layout and places it right of what is on the page (top aligned, two bond lengths clear) or below it when it would not fit, and below any reaction arrow, never after it where it would read as a product.
3. **Read the answer.** Text and `structuredContent`: `new` (the new object ids), `objects` (per fragment id, formula, SMILES, InChIKey, atom count, warnings), `rev`, `undo: "one step"`, `created` and `shown` (a new drawing, shown in the window), `notes`, and an image. Compare the SMILES or InChIKey with what was asked; a mismatch means the input was wrong, not FormChem.
4. **Check** what matters with `visual-qa` (look at the picture; `validate` when the person cares about correctness).
5. **Hand off** with the drawing's title or id and "one undo step" (`handoff`).

Several structures at once: one per line in `smiles`; each line becomes its own fragment with its own id, named "[name] 1", "[name] 2" when `name` is given. A dot-separated SMILES on one line (a salt, `CCO.O`) stays one fragment holding both parts.

## Workflow 2: draw a reaction scheme

A reaction SMILES (`reactants>agents>products`, such as `CCO.CC(=O)O>[H+]>CC(=O)OCC.O`) in `draw_from_smiles` or `add_reaction {reaction_smiles}` draws the structures, plus signs, the arrow with the agents above it, and records the reaction step with its roles, exactly as the window's Insert Reaction does. The answer has `reaction` (the reaction id) and every new object id. Then `perceive_reactions`, `map_reaction` or `reaction_stoichiometry` work on it (`reactions`). Conditions as words go on with `add_text` above or below the arrow (`edit-by-id`).

## Workflow 3: drawings and files

| Goal | Call | Notes |
| --- | --- | --- |
| Which drawings are open | `list_open_documents` | id, title, path, unsaved changes, revision, fragments, formula, and `active` (what the window shows) |
| A new empty drawing | `new_document {title?}` | shown in the window; pass its id as `doc` from then on |
| Open a file | `open_document {path}` (absolute) | `.fchem`, molfile, SD, RXN, RD, SMILES, CXSMILES, CML, CDXML, CDX, InChI, or a picture FormChem exported with its drawing; the answer lists the objects and import notes; a file already open is not opened twice |
| Open a PDB, mmCIF or 3D SD file | `open_3d_structure {path}` (absolute) | a 3D object over the file, or structures with their file coordinates, with the chains, ligands and waters listed (`three-d`) |
| Save | `save_document {doc?, path?}` | to its own file, to `path` (`.fchem` added), or to a free name in the Drawings folder; never over another existing file |
| Close | `close_document {doc?}` | refused while the drawing has unsaved changes: save first, or ask the person |
| Convert text or a file | `convert {input, to, output?, standardise?}` | the result comes back as text, or is written to a new `output`; failed records are listed |
| Convert a folder | `batch_convert {input_dir, to, output_dir?}` | the same output as `./formchem batch`, with `formchem-batch-report.csv` when records failed; never into a folder that holds files |

`convert` and `batch_convert` ask the person only when they write outside the temporary folder.

## Workflow 4: pages, templates and taking back your work (0.14.0)

1. Pages: `list_pages` first; `add_page {paper, orientation}`, `set_page {page, header, footer, margins, auto}` (fields `{page}`, `{pages}`, `{file}`, `{date}`), `fit_page_to_drawing {page}` for a single-figure file, `delete_page {page}` (the last page is refused). Each is one undo step.
2. Layout checks: `list_objects {page}` gives every object's box in points; use it to see that nothing overlaps before you `render`.
3. Rings and templates on what is there: `fuse_ring {bond, size, benzene}` fuses onto a drawn bond on the emptier side; `attach_template {id, atom}` attaches, `{id, bond}` fuses, `{id, x, y}` places (ids from `GET /api/templates`, such as `pyridine`). Both run the window's own commands, so a window must be open, and both answer the new atom ids. The template library holds only starter structures and whole molecules; a group such as Boc is an abbreviation (`structure-analysis`).
4. Taking back: `undo_agent_changes {}` lists your steps still on the undo stack and how many steps going back would undo, the person's included; `undo_agent_changes {step}` goes back to before one. Tell the person how many of their own steps it took with it.

## Rules

- **Which drawing.** `doc` when given; else the only open drawing; else the one the window shows; else the tool asks for `doc`. When the person has several open, say which one you drew in.
- **x and y are for layouts the person asked for.** Coordinates are points, x right, y down, the top-left of the new drawing. A note warns when that spot overlaps something; move it with `move` rather than drawing again.
- **One call, one step.** A wrong structure is removed with the person's Undo, Agent Activity's Undo, or `delete {ids}`; never by undoing the person's work.
- **Failed input leaves nothing.** When the text cannot be read, a drawing the call made is closed again and nothing is added. Fix the text once, or ask.
- **Names go through `draw_from_name`.** For "draw caffeine" or a systematic name, use `draw_from_name` (`names-and-spectra`): it places and answers like `draw_from_smiles` and says how the name was read. Only when FormChem refuses the name, write the SMILES yourself, use `draw_from_smiles`, and say you did.

## Gate

- [ ] The SMILES or InChIKey in the answer matches what the person asked for, or the difference was reported.
- [ ] No `x` and `y` were given unless the person asked for a place.
- [ ] Each structure or scheme was one call, and the reply says how to undo it.
- [ ] Saving and closing respected the refusals instead of working around them.

## Hands back

The drawing id, the new object ids, the formula, SMILES and InChIKey as FormChem returned them, and a ready handoff.

## Owned resources

None of its own. `references/tools.md` at the pack root lists every argument; `visual-qa` checks the result; `edit-by-id` changes it.
