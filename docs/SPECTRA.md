# FormChem spectra and NMR prediction

How FormChem reads JCAMP-DX spectra, keeps spectra in a drawing, measures peaks and integrals, and predicts 1H and 13C NMR spectra, built from 0.9.0. What a drawing stores for a spectrum is defined in [FORMAT.md](FORMAT.md) (the `spectrum` object), which wins over this page; this page describes the services behind File > Open of spectrum files, Insert > Spectrum from File, the Spectrum editor, the Analysis > Spectrum and predict commands and the agent tools, and their HTTP routes.

## Contents

- Where the code lives
- JCAMP-DX support
- Checks, repairs and the report
- The spectrum object
- Opening, importing and saving
- Drawing a spectrum
- Peaks, integrals and links to atoms
- Export
- NMR prediction
- Accuracy
- Adding a predictor
- HTTP API
- Agent tools
- Known limits

## Where the code lives

| Path | What it holds |
| --- | --- |
| `backend/app/services/spectra/` | the JCAMP-DX reader (`ldr.py` records, `asdf.py` compression, `tables.py` data tables, `ntuples.py`, `jcamp.py`), `technique.py` (units and directions), `issues.py` (the report), `display.py` (decimation, absorbance, views), `measure.py` (peaks, integrals, baselines), `export.py`, `document.py` (opening and inserting), `source.py` (parse cache and the predictor registry) |
| `backend/app/routers/spectra.py` | data, peaks, integrals, export and parse routes |
| `backend/app/services/nmr/` | the increment predictor: `environment.py`, `groups.py`, `carbon.py`, `proton.py`, `coupling.py`, `predict.py`, `simulate.py`, `document.py` (the predicted spectrum object), `source.py` (the data hook), `reference.py` and `accuracy.py` |
| `backend/app/routers/nmr.py` | the prediction routes |
| `frontend/src/engine/spectra-api.ts`, `engine/nmr-api.ts` | the window's only callers of those routes |
| `frontend/src/canvas/render/spectrum.ts`, `spectrum-axes.ts`, `spectrum-data.ts`, `canvas/spectrum-links.ts` | the page plot, its data cache and the atom links |
| `frontend/src/ui/spectrum-panel.ts`, `app/spectrum-commands.ts`, `app/spectrum-import.ts`, `app/nmr-commands.ts` | the Spectrum editor and the commands |

The reasons behind the design are in `backend/HASHOUT_LOG.md` (entries 176 to 196) and `frontend/HASHOUT_LOG.md` (206 to 221).

## JCAMP-DX support

FormChem's reader was written from the published JCAMP-DX rules (4.24 for IR, 5.0 for NMR, 5.01 for MS, 6.0 for the 2D markers), without reading any existing parser. Every computed value it serves names "FormChem JCAMP-DX reader" and the version.

| Feature | Status |
| --- | --- |
| Techniques | IR, Raman, UV-Vis, mass spectra and 1D NMR, from `##DATA TYPE` or, failing that, the units |
| Data tables | `##XYDATA=(X++(Y..Y))`, `##XYPOINTS=(XY..XY)`, `##PEAK TABLE=(XY..XY)`, `(XYW..XYW)` and `(XYM..XYM)` (W and M kept) |
| Compression | AFFN (with `E+nn` exponents and `?` for missing values), PAC, SQZ, DIF and DUP, mixed freely on one line |
| NTUPLES | `##PAGE` and `##DATA TABLE` with per-symbol FIRST, LAST, FACTOR and VAR_DIM; NMR real and imaginary pages as one spectrum with its imaginary channel |
| NMR | `##.OBSERVE FREQUENCY` (Hz to ppm), `##.OBSERVE NUCLEUS`, `##.SHIFT REFERENCE` (moves the axis so the named point reads its value); an FID is read in seconds and shown as acquired |
| Several blocks | every data block of a `##DATA TYPE=LINK` file becomes its own spectrum; `##BLOCKS`, `##BLOCK_ID` and `##CROSS REFERENCE` are checked or kept |
| Units | XUNITS 1/CM, NANOMETERS, MICROMETERS, HZ, PPM, M/Z, SECONDS; YUNITS TRANSMITTANCE (a fraction is shown in percent), ABSORBANCE, REFLECTANCE, KUBELKA-MUNK, RELATIVE ABUNDANCE, ARBITRARY |
| Labels and comments | labels match ignoring spaces, dashes, slashes, underscores and case; `$$` comments are kept; `##$` private and `##.` technique labels are kept in the metadata as written |
| Encoding | ASCII, then UTF-8, then Latin-1 (reported) |
| Not drawn, reported | 2D NTUPLES (`2d_unsupported`), the pages after the first of a GC-MS file (`pages_left_out`), JCAMP-CS structure blocks, the ASSIGNMENTS data class and vendor processing labels (kept as metadata) |

## Checks, repairs and the report

The reader checks a file as it reads it and says what it found, in the same report shape as every other import (code, severity, count, text, line):

- every DIF Y check value is verified and dropped; a wrong one restarts its line from the trusted value (`y_check`), and a file written without checks stays readable (`y_check_missing`)
- the X value of each line, FIRSTX against the first line, FIRSTY, DELTAX against the computed spacing and NPOINTS against the count are checked (`x_check`, `npoints`); FIRSTX and LASTX are trusted, and a wrong NPOINTS is replaced when the line X values fit the real count
- transmittance stored as a fraction is shown in percent (`transmittance_percent`); XYPOINTS out of order are sorted; a missing `##END` or text outside blocks is repaired and reported

300 random 20-byte corruptions of a compressed file either parsed with a report or failed with a clean error. Damaged, absorbance-stored, fraction-stored and every compressed form of the same IR spectrum read back identical to the plain AFFN file (within 0.0015 %T for absorbance).

## The spectrum object

A spectrum in a drawing is a `spectrum` object (FORMAT.md): its box on the page, `technique`, `nucleus` for NMR, `source`, `view`, and the annotation lists `peaks`, `integrals` (NMR), `multiplets` (NMR) and `overlays`. The source is either

- `{media: "m...", block?}`, a measured spectrum whose original JCAMP-DX file is kept byte for byte as media in the drawing (`chemical/x-jcamp-dx`, saved in the `.fchem` package as `media/[id].jdx`), or
- `{predicted: {fragment, method, version, frequency}}`, a prediction for a structure on the page.

The points are never stored: the engine parses or computes them when asked. A peak's `y` is in the y mode shown when it was picked (transmittance in percent for IR by default); normalising one integral rewrites the value of every integral of that spectrum in the same transaction. Spectrum object ids start with `o`, peaks, integrals and multiplets with `k`, media with `m`.

## Opening, importing and saving

- **File > Open** of a `.jdx`, `.dx` or `.jcamp` file makes a drawing with one spectrum object per data block, stacked down the page, and shows the import report.
- **Insert > Spectrum from File** adds the spectra of a file to the open drawing: the engine reads the file without opening it, answers the media as a data URL, and the window uploads it and pastes the objects as one undo step.
- **Saving** keeps the original file in the package; Export Spectrum with Original gives it back untouched.
- **Copy and paste** carry a spectrum with its file; pasted peaks, integrals and multiplets get fresh ids and their atom links follow the pasted structures.

## Drawing a spectrum

The window draws a spectrum in its box on the page and in the Spectrum editor from the engine's data route, never from stored points. IR and Raman wavenumber and NMR shift decrease from left to right; UV-Vis wavelength and m/z increase; FID time increases. The y axis is labelled from the file: Transmittance (%), Absorbance, Reflectance, Relative abundance, Intensity or Kubelka-Munk. IR, Raman and UV-Vis switch between transmittance and absorbance (A = -log10(T/100)).

Continuous data is reduced to about the plot's width in pixels with min-max buckets: each bucket keeps its lowest and highest point, so no peak disappears at any zoom. Zooming the page or the editor asks for finer data once per doubling. MS and peak tables are drawn as sticks.

## Peaks, integrals and links to atoms

- **Pick Peaks** finds peaks in a range (default the visible range): minima in transmittance and reflectance (bands point down), maxima otherwise, by prominence (default 5 percent of the y span); NMR lines above the median plus six times a noise estimate; MS sticks above 1 percent of the base peak. Peaks already there are skipped. One undo step.
- **A peak by hand**: in the Spectrum editor, click to add a peak (it snaps to the local extremum within 8 px) or click a peak's label to remove it.
- **Integrate** (NMR): a trapezoid area over a range after a straight baseline between its ends. The first integral reads 1 unless you type a value; typing a value into any integral rescales them all. One undo step.
- **Link Peak to Atoms**: a peak, integral or multiplet links to atoms of one structure. Hover an atom to light its peaks in every spectrum on the page; hover a peak, integral or multiplet to light its atoms.

## Export

Analysis > Spectrum > Export Spectrum, or the export route:

| Format | What you get |
| --- | --- |
| `jdx` | a fresh JCAMP-DX 5.01 file of the block: AFFN `##XYDATA=(X++(Y..Y))` when x is evenly spaced, XYPOINTS otherwise, PEAK TABLE for sticks; with peaks, a LINK file with a second PEAK TABLE block. Every written file re-reads with an empty report |
| `jdx` with Original | the imported file, byte for byte, all blocks |
| `csv` | `x,y` (and `imag` when present) with a header row naming the axes, every point in left-to-right order, in the displayed y mode |

The imaginary NMR channel is not written to a fresh JCAMP-DX file; the export report says so.

## NMR prediction

Analysis > Predict 1H NMR Spectrum and Predict 13C NMR Spectrum, the prediction routes and the agent tools all use one method: **FormChem increments 0.9.0**. It is FormChem's own set of additive increments and environment rules, written for FormChem from general chemistry knowledge, with no shift database and no copied table.

- **13C**: sp3 carbons from a methane base with alpha, beta, gamma and delta terms walked outwards through the structure, branching and ring corrections; aromatic carbons from the six-ring or five-ring base with ring heteroatom terms and ipso, ortho, meta and para terms for about 50 substituent classes; alkenes from ethylene with same-side and far-side terms; carbonyls by class (ketone, aldehyde, acid, carboxylate, ester, anhydride, amide, acyl halide, carbonate, carbamate, urea); nitriles, alkynes, imines and relatives. 13C is predicted proton-decoupled.
- **1H**: sp3 protons from a base by hydrogen count with alpha and beta terms per neighbouring group; aromatic protons from benzene (7.30) with ortho, meta and para terms and their own heteroaromatic bases; alkene protons with geminal, cis and trans terms read from the drawn geometry; aldehyde, alkyne and imine protons by class; OH, NH and SH protons with a typical value and a range by kind, always low confidence, drawn as broad singlets.
- **Signals**: atoms are grouped by symmetry; couplings are first order (vicinal 7.0 Hz, alkene cis 10.5 and trans 16.5 Hz, aromatic ortho 8.0 and meta 2.0 Hz and others) and give labels from d to sept and combinations up to three letters (dd, td, ddt, qd), else m. The simplifications are reported as warnings: diastereotopic CH2 treated as equivalent (`nmr_diastereotopic`), signals closer than three times J (`nmr_second_order`), amide rotamers merged (`nmr_rotamer`), exchangeable protons (`nmr_exchangeable`).
- **Why**: every signal lists the `terms` that built its shift (the base value and each increment), so a prediction can be explained, not only stated.
- **Confidence**: each atom is `high` (an environment the rules cover well), `medium` (several heteroatoms on one carbon, small rings, heteroaromatic and fused rings, crowded rings, undrawn alkene geometry, diastereotopic CH2) or `low` (unknown labels, R-groups, metals, B, P, Si, charged or radical atoms, exchangeable protons), with an uncertainty in ppm (1H 0.15, 0.3 or 0.6; 13C 2, 4 or 8).
- **Spectrum**: Lorentzian lines normalised by area (1 Hz wide, 12 Hz for exchangeable protons), so the integral of a multiplet reads its proton count; 13C intensity by carbon count (NOE and relaxation are not modelled). Default frequencies are 400 MHz for 1H and 100 MHz for 13C.

A predicted spectrum is placed beside its structure, clear of other spectra's labels and inside the page width, as one undo step. It stores only its settings and its multiplets, integrals or peaks linked to the atoms; its title on the page reads, for example, "Predicted ¹H NMR, 400 MHz (FormChem increments 0.9.0)". The curve is recomputed from the structure each time it is drawn; after you change the structure, Refresh Predicted Spectrum moves the links to match, as one undo step.

## Accuracy

`python -m app.services.nmr.accuracy [--calibration|--holdout] [--molecules] [--json]`, run from `backend/`, prints these tables. Exchangeable protons are reported apart.

The holdout set (17 molecules that were never used to tune the rules: p-xylene, 4-nitrotoluene, cyclopentanone, N,N-dimethylacetamide, tert-butyl methyl ether, ethyl benzoate, benzyl alcohol, 1-butanol, pinacolone, 2-picoline, 4-methoxyacetophenone, cyclohexene, diethyl malonate, benzylamine, acetanilide, trans-cinnamic acid, methyl methacrylate) is the fair figure:

| Nucleus | Class | n | MAE (ppm) | Largest error |
| --- | --- | --- | --- | --- |
| 1H | all | 58 | 0.092 | 0.51 |
| 1H | alkene | 5 | 0.082 | 0.21 |
| 1H | aromatic | 24 | 0.066 | 0.22 |
| 1H | sp3 | 9 | 0.091 | 0.33 |
| 1H | sp3 next to a group | 20 | 0.126 | 0.51 |
| 1H | exchangeable (apart) | 4 | 0.23 | |
| 13C | all | 80 | 1.12 | 4.4 |
| 13C | alkene | 5 | 1.72 | 3.5 |
| 13C | aromatic | 35 | 0.70 | 3.4 |
| 13C | carbonyl | 9 | 0.68 | 1.3 |
| 13C | sp3 | 31 | 1.61 | 4.4 |

The calibration set (40 common molecules, from ethanol and ethyl acetate to ibuprofen, aspirin, caffeine and paracetamol) shares parent compounds with the increments, so its figures are optimistic: 1H 0.055 ppm over 119 protons (largest 0.34), 13C 0.63 ppm over 152 carbons (largest 4.6).

What these numbers mean and do not mean:

- The reference shifts are approximate typical values (mostly in CDCl3) written from general knowledge, not taken from a cited data set; they are good to about 0.05 ppm for 1H and 0.5 ppm for 13C. A measured data set with an acceptable licence would give a firmer number.
- The largest errors are in fused lactam rings (caffeine), ring CH2 protons of cyclic ketones, THF C3, triethylamine's CH2, and allylic carbons in rings, where the ring corrections are crude.
- Expect larger errors on crowded or unusual structures; each atom's confidence and uncertainty say where to trust less. Predicted values are never measured data.

## Adding a predictor

Prediction runs through a registry (`services/nmr/base.py`). A predictor is any object with `name`, `version`, `method`, `nuclei` and `predict(env, nucleus) -> {site: Shift}`. `REGISTRY.register(predictor)` puts it first; for each site the first predictor that answers wins, and the increments fill the rest. So a data-backed predictor (a HOSE code lookup or a model) can answer what its data knows and leave the rest to the increments, and every signal and atom says which method and version produced it. A predictor that stores its own method name on a spectrum registers a data hook with `app.services.spectra.source.PREDICTORS[method]`, as `services/nmr/source.py` does, and the data, peaks, integrals and export routes then serve its spectra unchanged.

## HTTP API

Every POST needs the window key. Errors are `{"detail": "text"}`, or `{"detail": {"message", "errors"}}` with 409 for a refused transaction.

| Route | What it does |
| --- | --- |
| `GET /api/documents/{doc}/spectra/{obj}/data?from=&to=&n=&y_mode=&imag=&baseline=` | the points (at most `n`, default 2000), `kind`, `direction`, `view`, `axis`, `y_mode`, `y_modes`, `frequency` (MHz, NMR), `metadata`, `report`, `method` and `predicted` |
| `POST /api/documents/{doc}/spectra/{obj}/peaks` | `{from?, to?, max?, prominence?, threshold?, replace?, dry_run?}` picks peaks as one transaction ("Pick Peaks"); `dry_run` answers without changing anything |
| `POST /api/documents/{doc}/spectra/{obj}/integrals` | `{from, to, value?}`, `{ranges, value?}` or `{id, value}`, one transaction ("Integrate") |
| `GET /api/documents/{doc}/spectra/{obj}/export?format=&original=&from=&to=` | `format` `jdx` or `csv`; the file, with `x-formchem-filename` and `x-formchem-format` headers |
| `POST /api/spectra/parse` | `{text}` or `{base64}` answers the blocks with a preview and the report, without a drawing |
| `GET /api/nmr/predictors` | the method, version, description and registered predictors |
| `POST /api/nmr/predict` | a fragment, `{doc, object}` or `{smiles}`, with `nucleus` (1H, 13C or both), `frequency`, `predictor?` and `spectrum?`; answers signals, atoms, the journal line and warnings, read only |
| `POST /api/documents/{id}/nmr/predict-spectrum` | `{object, nucleus, frequency?, x?, y?, w?, h?, name?}` adds the predicted spectrum object as one transaction |
| `POST /api/documents/{id}/nmr/refresh` | `{object}` (a predicted spectrum) rewrites its links after the structure changed; `changed: false` when nothing moved |

Opening uses the existing document routes (`/api/documents/open`, `/upload`, `/import`); the media route accepts JCAMP-DX text.

## Agent tools

`predict_nmr`, `predict_spectrum`, `open_spectrum`, `spectrum_data`, `spectrum_peaks`, `spectrum_pick_peaks`, `spectrum_integrate` and `spectrum_export`, with their arguments and results in [AGENTS.md](AGENTS.md).

## Known limits

- 2D NMR is not drawn, an FID is shown as acquired (no Fourier transform or phasing), and of a GC-MS file only the first scan is drawn.
- The reader was checked on a synthetic corpus written for FormChem (every compression form, damaged files, LINK files, NTUPLES); vendor files with quirks beyond the published rules have not been tried.
- The predictor is first order only, treats diastereotopic protons as equivalent, ignores solvent, concentration and temperature, and does not model NOE in 13C intensities. Its accuracy figures rest on approximate reference values (above).
- After a structure edit, a predicted spectrum's links move only with Refresh Predicted Spectrum.
- Predicted spectra are placed inside the page width but not its height.
- The Analysis panel has no NMR table yet; predictions show on the page, in the Spectrum editor and through the agent tools.
- 1H multiplet labels can crowd at the default spectrum size.
