---
name: library-and-biopolymers
description: "Uses FormChem's 0.12.0 shared structure library and HELM tools: library_list (favourites, recent, templates and live items every Form app reads), library_add (a drawing or SMILES as a favourite, template, recent or live item with pictures that keep the drawing inside), live_structure_object (the formai-structure JSON a sibling app stores) and draw_from_helm (peptides, nucleic acids and linkers from HELM 2 as atoms, one undo step, with formula and masses). Use when the person asks an agent to star or save a structure for the other Form apps, put a structure into FormDeck, FormTxt or form.md as a live structure, list the structure library, hand a sibling app its object, or draw oxytocin, a cyclic peptide, a disulfide-bridged peptide or an RNA or DNA strand from HELM in FormChem."
---

# Library and biopolymers

## Purpose

Keep structures in the shared structure library that every Form app reads, hand sibling apps the live structure object, and draw biopolymers written in HELM, so the person sees each structure in their window and in the library. Hands back library item ids with their kinds and revisions, the object's id and rev, and for HELM the new fragment ids with formula, masses and their method.

## Preconditions

`get_context` has been called (`session-and-connection`). `library_list` and `live_structure_object` never ask; `library_add` and `draw_from_helm` ask the person the first time. These tools are not in the pack root's `references/tools.md` at 0.12.0 (its generator cannot read their modules yet); their arguments are here and in `docs/AGENTS.md`.

## How the library is held

The library is plain files in the data folder: `Library/library.json` and, per item, an SVG and a 512 pixel PNG (both with the FormChem drawing inside) and a molfile. Items have an `id` (`s` plus 10 lower-case letters or digits) that is never reused, `kinds` (any of `favourite`, `recent`, `template`, `live`), a `rev` that rises on every change, and SMILES, InChIKey, formula and average mass with the method that computed them. An item with no kinds left is deleted. Sibling apps read the folder without FormChem running; only FormChem writes it. The contract is `docs/LIVE_STRUCTURES.md` in the FormChem repository.

## Workflow 1: add to the library

1. **Call `library_add`** with `smiles` (no drawing needed), or with `doc` and optionally `ids` (objects of the drawing's page; default the whole first page). `doc` may be left out only when exactly one drawing is open. `kinds` defaults to `["favourite"]`; `name` names the item.
2. **Read the answer.** It names the item id, kinds, formula, average mass with its method, and rev. A non-live structure already in the library gains the kind instead of becoming a second item; a `live` add is always a new item, so two sibling documents never share an id.
3. **Pictures** come from the engine (RDKit) with the drawing embedded when an agent adds the item; items the person adds in the window carry the window's own pictures. Either way the drawing inside is complete.

## Workflow 2: list and hand out

- `library_list {kind?}` lists items (the text shows the first 40) with the folder path.
- `live_structure_object {id}` returns the JSON a sibling app keeps in its document: `format` `formai-structure`, `format_version` 1, `id`, `rev`, `app`, `name`, `kind`, `smiles`, `inchikey`, `svg` (the picture, drawing inside), `molfile`, `width` and `height` in points. Give it to a sibling app as returned; never edit the SVG, because the drawing inside it is what makes the structure editable again.
- Opening an item for editing is the person's, a sibling's or `./formchem edit-live ID`'s act; from an agent, `run_command {id: "open-live-structure", params: {id, from}}` asks the window to do it. Saving that drawing (the person's Save) raises the item's rev.

## Workflow 3: draw from HELM

1. **Call `draw_from_helm {helm, doc?, x?, y?, name?}`** with HELM version 2 text: `PEPTIDE1{G.G}$$$$`, `RNA1{R(A)P.R(U)}$$$$`, or with connections `PEPTIDE1{C.Y.I.Q.N.C.P.L.G.[am]}$PEPTIDE1,PEPTIDE1,1:R3-6:R3$$$V2.0` (oxytocin). With no drawing open it makes one. One undo step ("Draw from HELM").
2. **Know the monomers.** FormChem's own 55: the 20 amino acids (one letter), their D forms `[dA]` and so on (no `[dG]`), `[Aib]`, `[Nle]`, `[Orn]`, `[Sar]`, `[Hyp]`, `[pE]`, caps `[ac]` (R2 only) and `[am]` (R1 only); RNA sugars `R` and `[dR]`, phosphate `P`, bases `A`, `C`, `G`, `U`, `T`. R3 sits on C, K, D, E and Orn side chains, for disulfide and lactam bridges. Anything else goes in as inline SMILES with numbered attachment points (`[[*:1]CCO[*:2]]`).
3. **Read the answer.** New ids, SMILES, InChIKey, formula, average and monoisotopic mass with the reader, monomer data version and RDKit version. Check it like any structure (`visual-qa`).
4. **A refusal names the character** where reading stopped (counted from 1) and why: "X is not a PEPTIDE monomer FormChem knows", mixtures in parentheses, BLOBs, repeat ranges, hydrogen-bond pairs, `?` attachment points. Fix an obvious typo once; otherwise report it.

To turn a drawn peptide or nucleic acid back into HELM, use `run_command {id: "copy-helm"}` with it selected: FormChem copies HELM only when it reads back to the same InChIKey, and otherwise says which piece it could not match. There is no agent tool that returns HELM text.

## Rules

- **The drawing inside is the structure.** Never pass a sibling a picture without its embedded drawing, or an object with a hand-edited SVG.
- **Revisions only go up.** A lower or equal rev never overwrites the library; do not try to roll an item back by sending an old object.
- **Monomers are FormChem's.** Do not claim a monomer FormChem does not list; use inline SMILES and say so.
- **Methods travel with the numbers.** Quote masses with the method the answer names.

## Gate

- [ ] Every library item named by id with its kinds and rev as returned.
- [ ] Every HELM drawing checked with its InChIKey or formula from the answer, and every refusal reported with its character and reason.
- [ ] No object or picture was altered on the way to a sibling app.

## Hands back

Library item ids, kinds and revs; live structure objects as returned; HELM fragment ids, formula, masses and methods; refusals with their reasons.
