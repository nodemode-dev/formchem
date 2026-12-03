---
name: names-and-spectra
description: "Uses FormChem's 0.9.0 name, NMR prediction and spectrum tools: draw_from_name (a common or systematic name read offline, with method and confidence), name_structure (common and round-trip-checked systematic names), predict_nmr and predict_spectrum (FormChem increments 1H and 13C, journal line, multiplets linked to atoms), open_spectrum for JCAMP-DX files, and spectrum_data, spectrum_peaks, spectrum_pick_peaks, spectrum_integrate and spectrum_export, plus linking peaks to atoms with the window command. Use when the person asks an agent to draw a structure from its name, name a structure, predict or simulate an NMR spectrum, open a .jdx, .dx or .jcamp file, pick peaks, integrate, normalise integrals or export a spectrum in FormChem."
---

# Names and spectra

## Purpose

Draw from names and name what is drawn, predict NMR spectra, and work on measured spectra, quoting every name and number with the method and version FormChem gives it. Hands back the ids of what was drawn or added, the names or the journal line as FormChem returned them, and how they were made.

## Preconditions

`get_context` has been called (`session-and-connection`). `draw_from_name` needs no drawing (it makes one); `predict_spectrum` and the spectrum tools need a drawing that holds the structure or the spectrum. The writing tools (`draw_from_name`, `predict_spectrum`, `open_spectrum`, `spectrum_pick_peaks`, `spectrum_integrate`) ask the person the first time, like every changing tool.

## Workflow 1: draw from a name

1. **Call `draw_from_name {name}`.** Common names (aspirin, caffeine, THF, L-alanine, Taxol) come from FormChem's dictionary of 629 names; systematic IUPAC names (2,2,4-trimethylpentane, (2R)-butan-2-ol, ethyl propanoate, pyridine-3-carboxylic acid) from its parser. Placement, the write result and the one undo step are those of `draw_from_smiles` (`drawing`).
2. **Read how it was read.** The text starts "Read [name] by [method] ([confidence] confidence, formchem names 0.9.0) as [SMILES]"; `structuredContent.read` holds `method`, `confidence`, `engine`, `version` and `warnings`. Medium confidence means something was assumed ("propanol" drawn as propan-1-ol) or the name has two readings: say which, quoting the note, and ask the person if it matters.
3. **On a refusal**, nothing was drawn. The error says why: a character where reading stopped, an inverted index name ("Benzene, 1,2-dichloro-": rewrite it as 1,2-dichlorobenzene), D- or L- outside the dictionary, an impossible structure or locant. Correct an obvious spelling once and retry; otherwise write the SMILES yourself, use `draw_from_smiles`, and say that you did and why.
4. **Check** with `visual-qa` when the person cares about the exact isomer: compare the InChIKey with one you trust.

## Workflow 2: name a structure

`name_structure {object}` (or `{selection: true}`, `{smiles}`, or nothing for every fragment) answers per structure the common name (`kind: trivial`, method dictionary) and the systematic name (`kind: systematic`, method rule-based namer, round-trip checked), each with its confidence, engine and version. A systematic name is listed only when it parses back to the same InChIKey; otherwise the answer gives the reason (salts and mixtures, unlisted ring systems, stereocentres outside the parent chain). Quote the reason; never invent a systematic name FormChem did not give, and say a name you write yourself is yours.

## Workflow 3: predict NMR

1. **Numbers only:** `predict_nmr {object, nucleus: "1H" | "13C" | "both", frequency?}` (or `{smiles}`) changes nothing. Quote the journal line as given, for example "1H NMR (400 MHz, predicted, FormChem increments 0.9.0): δ 4.10 (q, J = 7.0 Hz, 2H), 2.05 (s, 3H), 1.25 (t, J = 7.0 Hz, 3H)." `signals` add per signal `confidence`, `uncertainty` (ppm), `atoms` and `terms` (the increments behind the shift, for "why is this at 4.10").
2. **A spectrum on the page:** `predict_spectrum {object, nucleus}` adds one spectrum object beside the structure as one undo step, its multiplets and integrals (1H) or peaks (13C) already linked to atoms. Predict 13C with a second call.
3. **Say what it is.** Predicted values from FormChem's own increment rules, not measured data and not a database. On molecules it was not tuned on the mean error is about 0.09 ppm (1H) and 1.1 ppm (13C); low-confidence atoms (exchangeable OH and NH, charged atoms, unusual elements) and the warnings (`nmr_exchangeable`, `nmr_diastereotopic`, `nmr_second_order`, `nmr_rotamer`) must be passed on, not dropped.
4. **After the structure changes,** the predicted curve follows by itself but the multiplets, integrals and peaks do not: tell the person to use Analysis > Refresh Predicted Spectrum, or run `run_command {id: "nmr-refresh"}` while that spectrum is selected or open in the Spectrum editor.

## Workflow 4: measured spectra

| Goal | Call | Notes |
| --- | --- | --- |
| Open a JCAMP-DX file | `open_spectrum {path}` (absolute `.jdx`, `.dx` or `.jcamp`), or `{text}` or `{base64}` with `name` | always a new drawing, one spectrum per block, shown in the window; read the `report` lines (repairs, blocks left out) and pass them on |
| Read it | `spectrum_data {object, from?, to?, points?}` | at most 2000 points (default 200); `direction: decreasing` means the largest x is at the left (IR, NMR); `method` names the reader or the predictor |
| See what is marked | `spectrum_peaks {object}` | peaks, integrals and multiplets with atom links; `detect: true` lists what the picker would find without adding it |
| Pick peaks | `spectrum_pick_peaks {object, from?, to?, max?}` | one undo step; peaks already there are skipped and counted; IR in transmittance picks dips |
| Integrate (NMR) | `spectrum_integrate {object, from, to, value?}`, or `ranges`, or `{id, value}` to renormalise | one undo step; a value rescales every integral, so set the proton count on a clean multiplet first |
| Link a peak to atoms | `run_command {id: "link-peak-to-atoms", params: {object, peak, fragment, atoms}}` | no MCP tool links; atom ids come from `get_atoms` |
| Export | `spectrum_export {object, format, original?}` with format `jdx` or `csv` | the file comes back as text; nothing is written |

The data route never invents points: for a predicted spectrum it recomputes from the structure, for a measured one it decimates the file with min-max buckets so no peak is lost. Insert a file into an existing drawing only through the window (Insert > Spectrum from File, `run_command {id: "open-spectrum", params: {path}}`).

## Rules

- **Method and version travel with the value.** Every name, shift and spectrum you report names how FormChem made it; FormChem names 0.9.0 and FormChem increments 0.9.0 at this version.
- **Refusals are answers.** A refused name or an absent systematic name is reported with its reason, not papered over.
- **Predicted is not measured.** Never present a predicted shift as an experimental value, and never compare a prediction with a measured spectrum without saying which is which.
- **One call, one undo step.** Each drawing, prediction, pick or integration is one step the person can undo.

## Gate

- [ ] Every name or shift reported was quoted from a tool answer with its method, confidence where given, and version.
- [ ] A refused name led to one correction or to SMILES the agent declared as its own, never to a silent substitution.
- [ ] Predicted values were labelled predicted, and low-confidence atoms and warnings were passed on.
- [ ] Spectrum changes (peaks, integrals, predicted spectra) were one call each, and the handoff says how to undo them.

## Hands back

The drawing id and the new object or spectrum ids, the names or journal lines as FormChem returned them with their method and version, the warnings and report lines that matter, and a ready handoff.

## Owned resources

None of its own. `references/tools.md` at the pack root lists every argument; `drawing` covers placement and the write result, `visual-qa` the InChIKey check, `window-commands` the spectrum commands of the Analysis menu.
