# Analysis

From 0.6.0 the Analysis panel computes drug-like properties and the isotope pattern with the method behind every number, and Check Structure lists problems with a code for each. The engine side, with every route, is [`docs/ANALYSIS.md`](https://github.com/nodemode-dev/formchem/blob/main/docs/ANALYSIS.md).

## The Analysis panel

Open it with Analysis > Show Analysis. It follows the selection, or the whole page when nothing is selected, and is worked out only while it is open. From 0.9.0 its Name section shows the common and systematic names above the properties ([Names](Names)), and the Analysis menu also predicts 1H and 13C NMR spectra ([Spectra and NMR](Spectra-and-NMR)).

| Row | Method (the row's tooltip) |
| --- | --- |
| Formula | Hill order with charge, abbreviations expanded |
| Molecular weight | from 0.14.0 the CIAAW Standard Atomic Weights 2024 (conventional values for the interval elements), the table and its year named in the tooltip; glucose gives C 40.00, H 6.71, O 53.28, chloroform 119.369 |
| Exact mass | monoisotopic mass from the most abundant isotope of each element |
| m/z | from 0.7.0: [M+H]+ for a neutral molecule, the ion's own m/z for a charged one, from the isotope pattern (electron mass corrected) |
| Elemental analysis | mass percent of each element |
| cLogP | Wildman and Crippen 1999 atom contributions (typical error 0.5 to 0.7 log units) |
| tPSA | topological polar surface area from N and O (Ertl 2000), in Å² |
| Molar refractivity | Wildman and Crippen atom contributions, in cm³/mol |
| H-bond donors, acceptors | Lipinski counting (N-H and O-H; N and O) |
| Rotatable bonds | non-ring single bonds between non-terminal heavy atoms |
| Lipinski rule of five | MW at most 500, cLogP at most 5, donors at most 5, acceptors at most 10; passes with at most one violation |
| Veber, Ghose | from 0.14.0: Veber (rotatable bonds, TPSA) and Ghose 1999 qualifying ranges, with Crippen cLogP and MR standing in for ALOGP as the method says; aspirin and ibuprofen pass Ghose, caffeine fails (cLogP -1.03) |
| InChIKey | from 0.14.0, with a note on InChI's limits (tautomers, metals, enhanced stereo) in its tooltip |
| Polymer formula | from 0.14.0, for a structure with repeat-unit (SRU), copolymer or multiple-group brackets: end groups outside and the unit in parentheses, such as C2H6(C2H4)n, the unit mass "per repeat unit"; also in the status bar |

Hover a row to read its method. Values stay in place while new ones load, so the panel never jumps. For ibuprofen the panel reads C13H18O2, 206.28, 206.1307, cLogP 3.07, tPSA 37.30 and a Lipinski pass.

Under the rows, the isotope pattern is drawn as sticks with the base peak in the accent colour; hover a stick for its mass and abundance. Below it are the monoisotopic mass and the m/z of [M+H]+, [M+Na]+ and [M-H]-, and from 0.14.0 also [M+K]+, [M+NH4]+, [M+Cl]- and [M+HCOO]- (an ion shows its own m/z instead). From 0.14.0 the pattern is cut at 0.01 percent of the base peak and merged at unit resolution (peaks within 0.5 Da of a cluster), or at a resolving power from 100 to 10,000,000 through the engine route and agents: at R 200000 the M+1 of C20H30N10O splits into its 15N and 13C peaks. Dichloromethane shows M+2 at about 64 percent of M, bromobenzene M+2 at about 97 percent.

**Elemental analysis: found** (0.14.0): under the name section, type the percentages you measured for each element; each shows its difference from the calculated value, marked when it is over 0.4 (the usual journal limit). The values stay with the formula while you work.

**Predicted spectra** (0.14.0): a section with 1H, 13C, IR and MS tabs over one table that keeps its height. 1H and 13C list the predicted shifts in journal style (13C with its DEPT-135 phase) with a journal line to copy; the solvent choice (CDCl3, DMSO-d6 and others) adds that solvent's residual and water peaks as italic reference rows (Fulmer et al., Organometallics 2010) and does not change the predicted shifts. IR lists characteristic bands by functional group from FormChem's own table of textbook ranges (an ester shows C=O 1735 to 1750 and C-O 1000 to 1300). MS lists indicative EI fragment ions (alpha cleavage, benzylic, allylic, McLafferty and losses of water, CO, CO2, ammonia, HCl and methyl). Every table names its method; the IR and MS lists are rules, not a database.

Analysis > Copy Analysis (or the panel's Copy button) puts every value with its method, the peaks and the adducts on the clipboard as text. Analysis > Compute Properties opens the panel on the selection.

## Check Structure

Structure > Check Structure opens a panel that stays open while you work. It lists errors, warnings and notes for the selected structures, or every structure on the page:

| Kind | Examples |
| --- | --- |
| Errors | valence errors, bonds that cannot be read, a broken abbreviation |
| Warnings | unusual charges, misplaced, ambiguous or conflicting wedges, a wedge between two centres, undefined double bonds, overlapping atoms, very short or long bonds, unknown labels or isotopes, aromatic bonds outside a ring, stereo groups on atoms that are not centres, R-group gaps |
| Notes | undefined stereocentres, wavy-bond centres, charge imbalance, query features, uncommon isotopes, crossing bonds, labels such as Ac or Pr that are also element symbols |

Click a row to select its atoms and bonds on the canvas. Rows with Fix repair the problem as one undo step: wedge problems are redrawn by Assign Wedges, abbreviation problems expanded, and from 0.14.0 a pentavalent nitrogen such as a nitro group drawn N(=O)=O is redrawn charge-separated. From 0.14.0 an atropisomer or allene wedge is not flagged as misplaced; a note says that SMILES, InChI and V2000 drop the axis, and a typed molecular formula on an atom gets its own note. Check Again runs the check once more and keeps the list in place. Metal cations in salts, such as Na+, are not valence errors. An atom with "ignore warnings" set drops the issues that concern only it.

## For agents

The MCP tools `properties`, `check_structure`, `stereo` and `substructure` give agents the same numbers, issues, CIP labels and matches as JSON with atom and bond ids, without asking the person, because they only read. `properties` adds rings, aromatic rings, fraction Csp3, stereocentres, refined donor and acceptor counts, TPSA with S and P, the Veber rules and from 0.14.0 Ghose. From 0.14.0 `isotope_pattern`, `predict_ir_bands` and `predict_ms_fragments` read too, and the engine routes `/api/analysis/fragments`, `/api/analysis/inchi-enhanced` and `/api/analysis/aromaticity` give a fragmentation sketch, the non-standard InChI for AND and OR groups, and the simple and MDL aromaticity models, which the window does not show. See [Agents and MCP](Agents-and-MCP).
