# Analysis

From 0.6.0 the Analysis panel computes drug-like properties and the isotope pattern with the method behind every number, and Check Structure lists problems with a code for each. The engine side, with every route, is [`docs/ANALYSIS.md`](https://github.com/nodemode-dev/formchem/blob/main/docs/ANALYSIS.md).

## The Analysis panel

Open it with Analysis > Show Analysis. It follows the selection, or the whole page when nothing is selected, and is worked out only while it is open. From 0.9.0 its Name section shows the common and systematic names above the properties ([Names](Names)), and the Analysis menu also predicts 1H and 13C NMR spectra ([Spectra and NMR](Spectra-and-NMR)).

| Row | Method (the row's tooltip) |
| --- | --- |
| Formula | Hill order with charge, abbreviations expanded |
| Molecular weight | standard atomic weights (CIAAW conventional values) |
| Exact mass | monoisotopic mass from the most abundant isotope of each element |
| m/z | from 0.7.0: [M+H]+ for a neutral molecule, the ion's own m/z for a charged one, from the isotope pattern (electron mass corrected) |
| Elemental analysis | mass percent of each element |
| cLogP | Wildman and Crippen 1999 atom contributions (typical error 0.5 to 0.7 log units) |
| tPSA | topological polar surface area from N and O (Ertl 2000), in Å² |
| Molar refractivity | Wildman and Crippen atom contributions, in cm³/mol |
| H-bond donors, acceptors | Lipinski counting (N-H and O-H; N and O) |
| Rotatable bonds | non-ring single bonds between non-terminal heavy atoms |
| Lipinski rule of five | MW at most 500, cLogP at most 5, donors at most 5, acceptors at most 10; passes with at most one violation |

Hover a row to read its method. Values stay in place while new ones load, so the panel never jumps. For ibuprofen the panel reads C13H18O2, 206.28, 206.1307, cLogP 3.07, tPSA 37.30 and a Lipinski pass.

Under the rows, the isotope pattern is drawn as sticks with the base peak in the accent colour; hover a stick for its mass and abundance. Below it are the monoisotopic mass and the m/z of [M+H]+, [M+Na]+ and [M-H]- (an ion shows its own m/z instead). The pattern is exact, merged at 0.01 Da and cut at 0.1 percent of the base peak: dichloromethane shows M+2 at about 64 percent of M, bromobenzene M+2 at about 97 percent.

Analysis > Copy Analysis (or the panel's Copy button) puts every value with its method, the peaks and the adducts on the clipboard as text. Analysis > Compute Properties opens the panel on the selection.

## Check Structure

Structure > Check Structure opens a panel that stays open while you work. It lists errors, warnings and notes for the selected structures, or every structure on the page:

| Kind | Examples |
| --- | --- |
| Errors | valence errors, bonds that cannot be read, a broken abbreviation |
| Warnings | unusual charges, misplaced, ambiguous or conflicting wedges, a wedge between two centres, undefined double bonds, overlapping atoms, very short or long bonds, unknown labels or isotopes, aromatic bonds outside a ring, stereo groups on atoms that are not centres, R-group gaps |
| Notes | undefined stereocentres, wavy-bond centres, charge imbalance, query features, uncommon isotopes, crossing bonds, labels such as Ac or Pr that are also element symbols |

Click a row to select its atoms and bonds on the canvas. Rows with Fix repair the problem as one undo step: wedge problems are redrawn by Assign Wedges, abbreviation problems expanded. Check Again runs the check once more and keeps the list in place. Metal cations in salts, such as Na+, are not valence errors. An atom with "ignore warnings" set drops the issues that concern only it.

## For agents

The MCP tools `properties`, `check_structure`, `stereo` and `substructure` give agents the same numbers, issues, CIP labels and matches as JSON with atom and bond ids, without asking the person, because they only read. `properties` adds rings, aromatic rings, fraction Csp3, stereocentres, refined donor and acceptor counts, TPSA with S and P, and the Veber rules. See [Agents](Agents).
