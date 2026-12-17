# Biopolymers

From 0.12.0 FormChem reads peptides and nucleic acids written in HELM and writes structures back to HELM. The full guide is [`docs/HELM.md`](https://github.com/nodemode-dev/formchem/blob/main/docs/HELM.md).

## From HELM

Insert > Biopolymer from HELM... reads as you type: the structure, the number of monomers, the formula and the masses with their method, or the character where reading stopped. Insert places it as atoms, one undo step.

| Try | What it is |
| --- | --- |
| `PEPTIDE1{G.G}$$$$` | glycylglycine |
| `PEPTIDE1{C.Y.I.Q.N.C.P.L.G.[am]}$PEPTIDE1,PEPTIDE1,1:R3-6:R3$$$V2.0` | oxytocin with its disulfide |
| `RNA1{R(A)P.R(U)}$$$$` | the dinucleotide ApU |

Read: PEPTIDE, RNA and CHEM simple polymers, RNA branches such as `R(A)P`, whole repeat counts, inline SMILES monomers and connections (disulfides, lactam bridges, rings). Refused, with the reason: mixtures, BLOBs, repeat ranges, hydrogen-bond pairs and unknown attachment points.

## To HELM

Edit > Copy As > Copy as HELM writes a peptide or nucleic acid drawn as atoms back to HELM, with its connections. FormChem copies it only when the HELM reads back to the same structure; otherwise it tells you which piece it could not match.

## The monomers

55 monomers written for FormChem from textbook structures: the 20 amino acids and their 19 D forms (`[dA]` and so on), Aib, Nle, Orn, Sar, Hyp and pyroglutamate (`[pE]`), the caps `[ac]` and `[am]`, ribose `R` and deoxyribose `[dR]`, phosphate `P`, and the bases A, C, G, U and T. No HELM monomer library was copied. Anything else can be written as inline SMILES.

## Agents

`draw_from_helm` draws a HELM string in a drawing as one undo step; see [Agents and MCP](Agents-and-MCP).
