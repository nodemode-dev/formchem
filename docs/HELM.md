# Biopolymers in HELM

How FormChem reads peptides and nucleic acids written in HELM and writes structures back to HELM, from 0.12.0: what the reader accepts, the monomers it knows and where they came from, writing HELM from a drawing, the routes, the agent tool and the limits.

## Contents

- Inserting a biopolymer
- What the reader accepts
- The monomers
- Writing HELM from a drawing
- Methods and numbers
- HTTP API
- Agents
- Limits
- Where the code lives

## Inserting a biopolymer

Insert > Biopolymer from HELM... opens a dialog. Type or paste HELM; as you type, FormChem reads it and shows the structure, the number of monomers, the formula and the average and monoisotopic masses, with the method under them. When reading stops, the dialog marks the character where it stopped and says why, and Insert is off. Insert places the structure as atoms on the page, in free space, as one undo step. With no drawing open, a new drawing is made.

Some strings to try:

| HELM | What it is |
| --- | --- |
| `PEPTIDE1{G.G}$$$$` | glycylglycine, C4H8N2O3 |
| `PEPTIDE1{C.Y.I.Q.N.C.P.L.G.[am]}$PEPTIDE1,PEPTIDE1,1:R3-6:R3$$$V2.0` | oxytocin with its disulfide, C43H66N12O12S2 |
| `RNA1{R(A)P.R(U)}$$$$` | the dinucleotide ApU, C19H24N7O12P |
| `CHEM1{[[*:1]CCO[*:2]]}$$$$` | an inline SMILES linker |

Oxytocin reads and is laid out in about 0.12 s, a 20-residue peptide in about 0.5 s.

## What the reader accepts

FormChem reads HELM version 2:

- simple polymers `PEPTIDE`, `RNA` and `CHEM`, with monomers separated by dots: one-letter symbols (`A`), bracketed symbols (`[dA]`, `[Aib]`) and inline SMILES with numbered attachment points (`[[*:1]CCO[*:2]]`);
- RNA units written as sugar(base)phosphate, such as `R(A)P`; monomer numbers count every sugar, base and phosphate in order (`R(A)P` is 1, 2, 3), as HELM does;
- whole repeat counts, which repeat the unit before them;
- connections such as `PEPTIDE1,PEPTIDE1,1:R3-6:R3` for disulfides, lactam bridges, head-to-tail rings and links between polymers;
- the empty group section, annotations (kept as text with a note) and the version section `V2.0`; a string with only the first section (no `$`) is read too.

Refused, with the character where reading stopped:

| Input | Reason given |
| --- | --- |
| `BLOB` polymers | "BLOB polymers have no defined structure, so FormChem cannot draw them." |
| mixtures in parentheses or with `,` or `+` | "Parentheses in a PEPTIDE or CHEM list describe a mixture of monomers, which FormChem does not read." |
| repeat ranges such as `'2-5'`, hydrogen-bond pairs, `?` attachment points, polymer groups | named in the message |
| an unknown symbol, such as `PEPTIDE1{A.X}` | "X is not a PEPTIDE monomer FormChem knows." (at character 12) |
| an unclosed bracket or brace | "A bracket or brace is not closed." |

Limits: 100,000 characters, 2,000 monomers, 500 repeats, 20,000 atoms.

Monomers are joined by pairing the two attachment points of each bond, which keeps every stereocentre as the monomer data has it; an attachment point that is not used gets its leaving group back (H or OH).

## The monomers

FormChem's monomer data (`backend/app/data/helm_monomers.json`, version 1.0, 55 monomers) was written for FormChem from textbook structures of the amino acids and nucleosides. No HELM monomer library was consulted or copied, because none had a licence cleared for FormChem. When the file loads, FormChem caps each monomer's attachment points with their leaving groups and checks the result against the capped structure written beside it, so a mistake in the data makes the loader refuse the file rather than draw a wrong residue.

| Polymer | Symbols | Monomers |
| --- | --- | --- |
| PEPTIDE | A R N D C E Q G H I L K M F P S T W Y V | the 20 L amino acids (glycine has no stereocentre) |
| PEPTIDE | dA dR dN dD dC dE dQ dH dI dL dK dM dF dP dS dT dW dY dV | their 19 D forms, full mirror images |
| PEPTIDE | Aib, Nle, Orn, Sar, Hyp, pE | 2-aminoisobutyric acid, L-norleucine, L-ornithine, sarcosine, trans-4-hydroxy-L-proline, L-pyroglutamic acid |
| PEPTIDE | ac, am | the N-acetyl cap and the C-terminal amide cap |
| RNA | R, dR | ribose and 2-deoxyribose (beta-D-furanoses) |
| RNA | P | phosphate |
| RNA | A, C, G, U, T | the five bases |

Attachment points: amino acids have R1 on the amine (leaving H) and R2 on the carboxyl (leaving OH); C, K, D, E and Orn (and their D forms) also have R3 on the side chain, for disulfide and lactam bridges. pE has only R2, ac only R2, am only R1. Sugars have R1 at 5'-O, R2 at 3'-O (both leaving H) and R3 at C1' for the base (leaving OH); phosphate has R1 and R2 (both leaving OH); bases attach at N9 or N1.

`GET /api/helm/monomers` lists every monomer with its SMILES, capped form, attachment points and source.

## Writing HELM from a drawing

Edit > Copy As > Copy as HELM writes the selected structure (or the page) as HELM and copies it. FormChem cuts the structure at the bonds it knows between monomers: backbone amides, acetyl amides, disulfides, side-chain lactams (lysine or ornithine to aspartate or glutamate), the sugar to phosphate ester and the sugar to base bond. Each piece is matched to the monomer data, the attachment points are assigned, and the backbone is walked from R2 to R1; everything else becomes a connection, so cyclic and bridged peptides come back with their connections.

HELM is copied only when it reads back to the same structure (the same standard InChIKey). Otherwise nothing is copied and the message says why, for example "1 part of the structure is not a peptide residue, cap, sugar, phosphate or base in FormChem's monomer data: C6H6 (6 heavy atoms)." A residue drawn without any stereo is matched to its L amino acid (or D sugar) with a note that stereo was assumed. Labels, R-groups and any-atoms have no monomer and are refused.

Oxytocin inserted from HELM and copied back gives the identical string, with the `1:R3-6:R3` bridge.

## Methods and numbers

Every reading names its method: the reader ("FormChem HELM 1.0"), the monomer data ("FormChem monomer data 1.0 (55 monomers)"), RDKit's version for the chemistry and the masses, and the layout used (FormChem's scored 2D layout, or CoordGen without scoring above the layout's size limit). The InChIKey and SMILES are RDKit's.

## HTTP API

Every route needs the window key.

| Route | Body | Answer |
| --- | --- | --- |
| `POST /api/helm/parse` | `{helm, bond_length?, x?, y?, draw?}` | `{ok, helm, formula, average_mass, exact_mass, inchikey, smiles, molfile, fragment, polymers, connections, residues, heavy_atoms, layout, seconds, warnings, method}`; on a syntax error `ok: false` and `error {code, text, position}` (position counted from 0) |
| `POST /api/helm/from-structure` | `{fragment, expansions?}`, `{smiles}` or `{molfile}` | `{ok, helm, method, warnings}`, or `ok: false` with `reason` |
| `GET /api/helm/monomers` | | `{version, source, count, monomers, method}` |

## Agents

`draw_from_helm {helm, doc?, x?, y?, name?}` draws a HELM string in a drawing as one undo step (it asks you the first time) and answers with the new ids, SMILES, InChIKey, formula and masses with their method, and a picture. Bad HELM is refused with the character where reading stopped. See [AGENTS.md](AGENTS.md).

## Limits

- Mixtures, BLOBs, repeat ranges, hydrogen-bond pairs and unknown attachment points are refused.
- Copy as HELM knows only PEPTIDE and RNA monomers: inline SMILES pieces in RNA and CHEM linkers are not written back, and a peptide joined to a nucleic acid is written only when the joining bond is one of the bonds above.
- Monomers outside the 55 (phosphorothioates, 2'-O-methyl sugars, modified bases, other non-natural residues) are not known yet; write them as inline SMILES.
- Inputs near the 2,000 monomer and 20,000 atom limits have not been timed; 20 residues is the largest timed.
- Pasting HELM text onto the canvas does not read it: use the dialog.

## Where the code lives

| Path | What |
| --- | --- |
| `backend/app/data/helm_monomers.json` | the 55 monomers |
| `backend/app/services/helm/` | `parser` (HELM text), `monomers` (loading and checking the data), `assemble` (one molecule), `writer` (structure to HELM), `__init__` (read and from_mol with the read-back check) |
| `backend/app/routers/helm.py` | the three routes |
| `backend/app/services/agent_helm.py` | `draw_from_helm` |
| `frontend/src/ui/helm-dialog.ts`, `frontend/src/app/helm-commands.ts` | the dialog, Insert and Copy as HELM |
