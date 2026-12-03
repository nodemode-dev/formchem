---
name: visual-qa
description: "Checks an agent's own work in FormChem before it claims anything: render (a PNG or SVG of objects, the person's selection or the page, drawn by the window's own renderer, or by the engine when no window is open), get_structure (SMILES, CXSMILES, InChI, InChIKey, molfile V2000 or V3000, masses), validate (the structure check with valid), compute_properties, the write result's own structure and picture, and list_commands or Agent Activity for command states. Use after drawing or editing, before saying a drawing is right, when the person asks to see it or says something looks wrong, or when an InChIKey, SMILES or molfile is wanted."
---

# Visual QA

## Purpose

Never claim a visible or chemical result you did not confirm. From 0.8.0 the agent can see what the person sees and read the structure back in machine form, so every claim about a drawing rests on a tool answer from after the change. Hands back what was checked, with the values quoted and the renderer named.

## Preconditions

A drawing exists and its ids are known (from a draw or edit answer, `get_structure`, `get_atoms` or `list_open_documents`). The checking tools only read: they never ask the person and never add an undo step.

## The checks

| Question | Tool | What to read |
| --- | --- | --- |
| Is it the structure that was asked for? | the write result itself, or `get_structure {object}` | `smiles` and `inchikey`; compare InChIKeys (the first block is the connectivity, the second stereo and isotopes, the last letter the protonation: N neutral, M one proton fewer) |
| Does it look right? | `render {ids}` (or `scope: "page"`, `scope: "selection"`) | the image: overlaps, crossing bonds, labels touching, wedges where expected, a scheme in reading order |
| Is it chemically valid? | `validate {object?}` | `valid`, then each issue's `code`, `severity`, `text`, `atoms`, `bonds` |
| What are its properties? | `compute_properties {object?}` | each value with its `method`; quote both |
| The molfile, InChI or masses | `get_structure {object}` | `molfile` and `molfile_version` (V3000 only when the structure needs it), `inchi`, `mw`, `exact_mass`, `mz` for charged structures |
| Did a name draw the right isomer? | the `draw_from_name` answer, then `get_structure {object}` | `read.method` and `read.confidence`; compare the InChIKey with one you trust, the second block for stereo |
| What is it called? | `name_structure {object}` | each name's `kind`, `method` and `confidence`, or the `reason` there is none |
| Does a spectrum show what was asked? | `spectrum_peaks {object}`, `render {ids}` | peak, integral and multiplet positions with their atom links; the picture for labels and axes |
| Did a 3D build keep the drawn stereo? | the `build_3d` answer | the stereo line and `report.stereo` (`kept`, `lost`); `clashes`; the notes (`unspecified_stereo`, `uff_fallback`) |
| Is a 3D geometry plausible? | `measure_3d {atoms}` on bonds you know | C-O about 1.42 Å, C-C about 1.53 Å, aromatic C-C about 1.39 Å; quote the value with its method (`three-d`) |
| Is an extracted ligand right? | the `extract_ligand` answer, then `validate {object}` and `get_structure {object}` | `bonds` (`template` or `perceived`) and the SMILES; a perceived ligand is shown to the person |
| What did the person select? | `get_structure {selection: true}` or `render {scope: "selection"}` | needs the window open |
| Did a window command work? | the `run_command` answer, then `list_commands {id}` | `checked` for toggles, `off now` with its reason |

## Reading a picture

`render` answers with the image and `renderer`:

- **`window`**: the FormChem window drew it with the same renderer as File > Export, in the person's display preferences, on white. This is what the person sees; arrows, plus signs, text, brackets and captions are included.
- **`engine`**: no window answered, so the engine drew the structures with RDKit in the journal style. Arrows, plus signs and text are left out (a warning says how many), and label placement differs from the window. Good for checking a structure, not for judging the layout the person sees.

Size it to what you need: the default PNG is 144 dpi; pass `width` or `height` (pixels) to fit, or `format: "svg"` to read the drawing as text. Every write already carries a PNG of what it touched, up to 640 x 480, so a separate `render` is for the whole page, a scheme, or a closer look.

## Procedure

1. After a change, read the write result: its SMILES, InChIKey, warnings and picture.
2. If the request had a specific target (a named molecule, a stereoisomer, a charge), compare it with `get_structure` or the result's InChIKey. Report a mismatch plainly, with both values.
3. If how it looks matters (a scheme, a figure, several structures on a page), `render {scope: "page"}` and look for overlaps, crossings and reading order. Fix with `move`, `align` or `clean_layout` (`edit-by-id`), one call each.
4. When the person cares about correctness, `validate` and report errors and warnings by code.
5. Say what you checked and how ("checked with get_structure: InChIKey BSYNRYMUTXBXSQ-UHFFFAOYSA-N, as expected; the window's picture shows no overlaps").

## What still needs the person

The person's screen beyond the drawing: panels, dialogs, menus, the theme. A dialog a command opened waits for them. For those, ask with `handoff {state: "question", note}` and wait.

## Gate

- [ ] Every "it is right" or "it looks right" rests on a tool answer from after the last change.
- [ ] The renderer of any picture relied on was named when it was the engine.
- [ ] Values were quoted as the tools gave them (InChIKey in full, properties with methods).

## Hands back

What was checked, the quoted values, and any problem found with the ids involved.

## Owned resources

None of its own. `references/tools.md` at the pack root lists the arguments of `render`, `get_structure`, `validate` and `compute_properties`.
