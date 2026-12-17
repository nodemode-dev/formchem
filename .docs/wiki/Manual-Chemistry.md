# Chemistry

What FormChem works out about what you draw: stereochemistry, queries, properties, names, spectra and 3D. Every number names the method it comes from. Part of the [User Manual](User-Manual). On Android only part of this works ([Android and touch](Manual-Android)).

## Stereochemistry

- **View > Show Stereochemistry** labels stereocentres (R), (S), (r), (s) and double bonds (E), (Z) by the CIP rules, and atropisomer and allene axes (M), (P) from their wedges.
- **Structure > Assign Wedges** redraws wedges the way the chemistry reads them.
- **Enhanced stereo**: Structure > Enhanced Stereo sets abs, AND and OR groups on the selected atoms; View > Show Enhanced Stereo Groups shows them under the labels.

## Abbreviations and queries

- Abbreviations such as OMe, Boc or Ph (a library of 221) contract and expand without losing an atom: Structure > Contract Abbreviation... and Expand Abbreviation. Typed condensed labels such as CH2CH2OH or C(O)NHMe become chemistry too.
- Structure > Define Abbreviation... adds your own from a selection or SMILES; Window > Abbreviation Library... browses and removes them.
- **Query structures**: Structure > Query > Atom List..., generic atoms (A, Q, X, M), the query bond kinds, Define R-Group... and Enumerate R-Groups.... View > Show Query Features shows the marks.
- Edit > Find Substructure... searches the page by your selection or by SMARTS.

## The Analysis panel

Open it with the Analysis button in the title bar, View > Analysis Panel or Analysis > Show Analysis. It follows the selection, or the whole page when nothing is selected.

| Section | What it shows |
| --- | --- |
| Name | The common and systematic names, each with how it was found |
| Properties | Formula, molecular weight (CIAAW 2024 standard atomic weights), exact mass, m/z, elemental analysis, cLogP, tPSA, molar refractivity, H-bond donors and acceptors, rotatable bonds, the rule of five, Veber and Ghose, and the InChIKey. Hover a row to read its method |
| Elemental analysis: found | Type what you measured; each value shows its difference, flagged above 0.4 |
| Isotope pattern | The pattern as sticks, the monoisotopic mass and seven adducts ([M+H]+, [M+Na]+, [M+K]+, [M+NH4]+, [M-H]-, [M+Cl]-, [M+HCOO]-) |
| Predicted spectra | 1H and 13C peak tables in journal style with a solvent choice, IR bands by functional group, and EI fragment ions |

The panel's Copy buttons and Analysis > Copy Analysis copy the values with their methods as text.

**Structure > Check Structure** lists errors, warnings and notes, each with a code. Click a row to select its atoms; Fix repairs wedges, abbreviations and a pentavalent nitrogen. **Structure > Standardise...** cleans salts, charges, functional groups and tautomers, with a preview.

## Names

FormChem reads and writes chemical names on your computer, with no lookup service.

- **Insert > Structure from Name...** reads a name as you type and shows the structure, the confidence (High, Medium with a note, or Not read with the reason) and the method: a dictionary of 629 common names, or the systematic IUPAC parser. `Enter` draws it. Pasting a name onto the page does the same.
- The Name section of the Analysis panel names what you drew; a systematic name is shown only when it reads back to the same structure. Edit > Copy Name copies it.
- Preferences > Network > Look up names online is off by default.

## NMR and spectra

- **Measured spectra**: open a JCAMP-DX file (IR, Raman, UV-Vis, MS or 1D NMR) with File > Open, or add it with Insert > Spectrum from File.... Double-click the spectrum (or Analysis > Spectrum > Edit Spectrum...) for the Spectrum editor: zoom, pick peaks, integrate, switch Transmittance or Absorbance, export JCAMP-DX or CSV.
- **Link peaks to atoms**: select a peak, integral or multiplet, press Link to Atoms, click its atoms. Hovering an atom then lights its peaks, and hovering a peak lights its atoms.
- **Predicted NMR**: select a structure and choose Analysis > Predict 1H NMR Spectrum or Predict 13C NMR Spectrum. The spectrum lands beside the structure, titled with the method and frequency, with multiplets, J values and integrals linked to atoms. FormChem's own increment method is on average 0.09 ppm off for 1H and 1.1 ppm for 13C on molecules it was not tuned on. After editing the structure, Analysis > Refresh Predicted Spectrum.

## 3D

1. Select a structure and choose 3D > 3D View (`Mod+3`). A panel floats over the drawing and follows the selection.
2. Press Build 3D (or 3D > Build 3D from 2D). FormChem keeps every wedge and double bond as drawn, minimises with MMFF94 and checks each stereocentre.
3. Use the panel's styles (Wire, Stick, Ball and Stick, Space Filling, Cartoon), surfaces (van der Waals, solvent accessible, solvent excluded, ESP), Minimise with the force field list, Conformers..., Scan..., Measure and Download (PNG, transparent PNG, glTF).
4. The side column's tabs: Conformers, Measure, Energy, Surface and Model.

3D > Insert 3D View places a view on the page that keeps its angle and style. 3D > 3D Structure File... opens PDB and mmCIF files as a protein with its ligand; 3D > Open from PDB by ID... downloads an entry after asking; 3D > Extract Ligand... turns a ligand into a structure. 3D > Export 3D Structure... writes MOL, SD, PDB or XYZ. 3D needs WebGL; on Android it uses WebGL2.

## Peptides and nucleic acids (HELM)

Insert > Biopolymer from HELM... reads HELM as you type: try `PEPTIDE1{G.G}$$$$` (glycylglycine) or `RNA1{R(A)P.R(U)}$$$$`. Edit > Copy As > Copy as HELM writes a drawn peptide or nucleic acid back, only when that HELM reads back to the same structure.

## xtb and CREST

FormChem runs xtb and CREST when you have installed them; it never includes or downloads them. Preferences > 3D shows the version and path found for each and takes a path. 3D > Optimise with xtb... (GFN2-xTB or GFN-FF, charge, unpaired electrons, solvent) and 3D > Conformer Search with CREST... each write their result back as one undo step. They were checked only with stand-in programs, and they do not run on Android.
