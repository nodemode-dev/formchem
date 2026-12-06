---
name: names-and-spectra
description: "FormChem's 0.9.0 names, NMR prediction and spectra code: the pluggable name engine (services/names: NameEngine protocol, registry, offline engine, the 629-entry dictionary in data/names, lexicon, rings, parser, build, stereo, namer with its round-trip guard), the increment predictor (services/nmr: environment, groups, carbon, proton, coupling, predict, simulate, the predicted spectrum object, the data hook, reference and accuracy), the JCAMP-DX reader and spectrum service (services/spectra), their routers, and the window side (names-api, name dialog, Name section, spectrum kind and data cache, atom links, Spectrum editor, name, NMR and spectrum commands). Use when adding a dictionary entry, a ring parent, a lexicon word, an increment or a predictor, registering OPSIN or another name engine, reading a new JCAMP-DX feature, or fixing a name, a predicted shift, a spectrum plot, peaks, integrals or links."
---

# Names and spectra

## Purpose

Change FormChem's names, NMR prediction and spectra without breaking the three promises they make: every name and every predicted number carries its method and version, FormChem refuses rather than guesses, and no third-party name list, shift table or parser code enters the repository. Hands back the change, the checks that prove it (the dictionary verify, the name corpus or round trip, the accuracy script, the JCAMP-DX corpus) and HASHOUT entries.

## Preconditions

`clean-room` loaded: names, NMR prediction and spectra are described only in the owner's clean-room specifications (`CLEANROOM_A`, `B` and `C`, the sections on names, NMR prediction, spectra). Licence rule: permissive anywhere; LGPL only as a separate module or process; GPL and AGPL never; NMRShiftDB2 data and any share-alike or non-commercial data only after the owner decides (plan question Q8 is open). Data FormChem ships is written for FormChem.

## File map

| Path | Holds |
| --- | --- |
| `backend/app/services/names/base.py`, `__init__.py` | the `NameEngine` protocol, result shapes, the registry (`register`, `engine`, `engines`, `listing`) |
| `services/names/offline.py` | `OfflineEngine`: dictionary, then refusals, then the parser; `Stats` |
| `services/names/dictionary.py`, `backend/app/data/names/*.json` | the dictionary loader and its seven files (`source`, `licence`, `category`, `method`, `entries`) |
| `services/names/lexicon.py`, `rings.py`, `parser.py`, `build.py`, `stereo.py` | stems, multipliers, prefixes, suffixes, retained parents; ring parents in IUPAC numbering; the grammar; the builder; descriptors |
| `services/names/namer.py` | structure to name; raises `Unsupported` with a reason |
| `routers/names.py` | `/api/names/to-structure`, `/to-name`, `/engines`, `POST /api/documents/{id}/names/insert`; `name_mol` shared with MCP |
| `services/nmr/__init__.py`, `base.py` | `METHOD`, `VERSION`, `DESCRIPTION`, `REGISTRY`; `Shift`, `Predictor`, `Registry` |
| `services/nmr/environment.py`, `groups.py` | the fragment as an RDKit molecule with ids, H counts, symmetry ranks, rings; the substituent classifier shared by both nuclei |
| `services/nmr/carbon.py`, `proton.py`, `coupling.py` | 13C and 1H increments and their tables (`ALKYL`, `AROMATIC`, `SIX_RING_HETERO`, `SP3_BASE`, `SP3_ALPHA`, `ALKENE` and the rest); J values and labels |
| `services/nmr/predict.py`, `simulate.py` | the predictor chain, signals, confidence, warnings, the journal line; lines and Lorentzians |
| `services/nmr/document.py`, `source.py` | the predicted spectrum object, placement and refresh; the hook for the spectra data route |
| `services/nmr/reference.py`, `accuracy.py` | calibration and holdout sets; `python -m app.services.nmr.accuracy` |
| `routers/nmr.py` | `/api/nmr/predictors`, `/api/nmr/predict`, `/nmr/predict-spectrum`, `/nmr/refresh` |
| `services/spectra/` | `ldr.py`, `asdf.py`, `tables.py`, `ntuples.py`, `jcamp.py` (reader), `technique.py`, `issues.py`, `display.py`, `measure.py`, `export.py`, `document.py`, `source.py` (`PREDICTORS`) |
| `routers/spectra.py` | data, peaks, integrals, export, parse; `peak_ops` and `integral_ops` shared with MCP |
| `frontend/src/engine/names-api.ts`, `nmr-api.ts`, `spectra-api.ts` | the only callers of those routes |
| `frontend/src/ui/name-dialog.ts`, `ui/analysis-name.ts`, `app/name-commands.ts` | Structure from Name, offerName, the Name section, Copy Name |
| `frontend/src/canvas/render/spectrum.ts`, `spectrum-axes.ts`, `spectrum-data.ts`, `canvas/spectrum-links.ts`, `chem/spectrum-ops.ts` | the spectrum kind, axes, the data cache, the link layer, the op builders |
| `frontend/src/ui/spectrum-panel.ts`, `app/spectrum-commands.ts`, `app/spectrum-import.ts`, `app/nmr-commands.ts` | the Spectrum editor and the commands |
| `docs/NAMES.md`, `docs/SPECTRA.md` | the reference pages; HASHOUT backend 165 to 198, frontend 201 to 221 |

## Laws

1. **Method and version on every value.** A name result carries `method`, `engine`, `version` and `confidence`; a shift carries `method`, `version`, `confidence` and `uncertainty`; a predicted spectrum's `source.predicted` names its method, version and frequency. A new engine or predictor sets its own; never reuse FormChem's labels for another method.
2. **Refuse, never guess.** The parser refuses with a code and a position; the namer raises `Unsupported`; a systematic name is shown only after an exact standard InChIKey round trip at high confidence. A change that turns a refusal into an answer needs a corpus case proving the answer right.
3. **Own data only.** Dictionary SMILES, ring parents and increments are written for FormChem from general knowledge. Never paste a published table, a database export or another program's word list.
4. **Points are never stored.** A spectrum object holds its source, view and marks; the engine parses or computes points on each request. Change FORMAT.md first, with `model.ts` and `model.py`, if a field must be added (`document-format`).
5. **One transaction per gesture.** Insert from a name, predict a spectrum, refresh, pick peaks, integrate, link: each is one undo step. MCP tools reuse the route builders (`structure_ops`, `spectrum_ops`, `peak_ops`, `integral_ops`) so routes and tools answer the same.
6. **The window patches.** The spectrum trace keeps its node (only `d` changes), the data cache asks once per zoom doubling, highlights live in the link layer, and the name dialog keeps its height. A MutationObserver check proves it.

## Recipes

### Add a dictionary entry

1. Pick the file by category in `backend/app/data/names/` (solvents, reagents, amino-acids, biochemistry, drugs, organics, natural-products).
2. Add `{"name", "smiles", "inchikey", "synonyms"?}` by hand with the Edit tool. Write the SMILES yourself, with the stereo the bare name means (L amino acids, D sugars, racemic drugs without stereo), and compute the standard InChIKey with RDKit in a scratch shell.
3. Check: from `backend/`, `venv/bin/python -c "from app.services.names import dictionary as d; i = d.verify(); print(len(i.entries), i.problems)"`. Problems must be empty: a wrong key, or a name or synonym already used for another structure, is reported there.
4. Check the CIP labels of a chiral entry against a configuration you know independently, and that `to-structure` with the name answers `method: dictionary`, `confidence: high`.

### Add a ring parent

1. In `services/names/rings.py`, add a `Ring(id, smiles, locants, name, stem, indicated?, yl?)` whose SMILES atom order is the IUPAC numbering (the locant tuple maps atom index to locant, `FUSED_9` and `FUSED_10` for the common fused shapes), plus any `ALIASES`.
2. The namer uses the same table, so check both directions: parse a name on the new ring with substituents at two positions, then name the structure and confirm the round trip gives the same InChIKey. Ring seniority for the namer follows its rules in `namer.py`; a ring that cannot be ranked there must stay `Unsupported`.

### Add a lexicon word or a suffix

`services/names/lexicon.py` (`STEMS`, `MULT`, `BIS`, the prefix `Group` table, `Suffix`, `Retained`, `CLASS_WORDS`). A new word can create a second reading of an existing name: run the name corpus and the dictionary round trip, and look for new `ambiguous` warnings.

### Add or tune an increment

1. Find the table (`carbon.py` for 13C, `proton.py` for 1H, `coupling.py` for J) and the classifier key in `groups.classify`. A new substituent class is added to `groups.py` first, then a row in every table that names classes, or the rule falls back with low confidence.
2. Change only general rules. A term that fixes one molecule of the reference set and nothing else is overfitting: the holdout set exists to catch it.
3. Run `venv/bin/python -m app.services.nmr.accuracy --holdout --molecules` and `--calibration` from `backend/`. Report both MAE tables before and after; the holdout figure (1H 0.092, 13C 1.12 ppm at 0.9.0) must not get worse, and a change to the published figures updates `docs/SPECTRA.md` and the CHANGELOG.
4. New reference molecules go into `reference.py` with values written from general knowledge, as its note says; never from a database.

### Add a predictor or a name engine

- Predictor: an object with `name`, `version`, `method`, `nuclei` and `predict(env, nucleus) -> {site: Shift}`, registered with `REGISTRY.register(p)` (it goes first; the increments fill the sites it leaves). If spectra store its method name, register a data hook in `app.services.spectra.source.PREDICTORS[method]` as `services/nmr/source.py` does.
- Name engine: `services/names/[engine].py` with a class meeting `NameEngine`, registered with `names.register(engine, first=True)` at startup. OPSIN runs as a separate process. An engine strong in one direction answers `NameResult([], ..., reason=...)` in the other.
- Either way: routes, window and MCP tools need no change, and every result names the new engine and version.

### A JCAMP-DX feature

Write it from the published rules, not from another reader. Report what you repair or skip through `issues.py` with a code, a line and a sentence; add a synthetic file that exercises it to the scratch corpus (outside the repo) and confirm every existing corpus file still reads identically, and that `export.py` output re-reads with an empty report.

### The predicted spectra tables (0.14.0)

`frontend/src/ui/analysis-spectra.ts` (its own `styles/analysis-spectra.css`) is the Analysis panel's 1H, 13C, IR and MS section, mounted by the NMR lines in `ui/analysis-panel.ts`: one four-column table patched by key through `patchList`, 22 px rows, the solvent select kept in place (hidden) on IR and MS so the section keeps its 376 px height; results cached per fragment content and mode (64 entries). 13C shows the DEPT-135 phase from the attached hydrogens. Solvent residual and water peaks come from Fulmer et al. (Organometallics 2010) as italic reference rows; the solvent never changes a predicted shift. `backend/app/services/spectra/ir_bands.py` (about 25 SMARTS groups with textbook ranges; a specific group suppresses a general one) and `ms_fragments.py` (alpha, C-X, benzylic, allylic, McLafferty, common losses; one ion per formula, labelled indicative) are FormChem's own rule tables, routed from `routers/reactions.py` (`/api/chem/ir-bands`, `/api/chem/ms-fragments`) and the MCP tools `predict_ir_bands` and `predict_ms_fragments`. A new band or rule is a textbook fact written in FormChem's own SMARTS, never a copied table, and keeps its method name. Gate additions: switching tabs and solvents adds no layout shift and only the changed rows; ethyl acetate gives the ester C=O band and its EI ions. Reasons: `backend/HASHOUT_LOG.md` 308, `frontend/HASHOUT_LOG.md` 345.

## Gate

- [ ] Every new or changed value still carries method and version, and refusals still refuse.
- [ ] `dictionary.verify()` reports no problems; the name corpus (50 systematic, 20 trivial, 5 refusals at 0.9.0) still passes, and the dictionary round trip has no failure.
- [ ] The accuracy script ran before and after any increment change, holdout not worse, figures quoted.
- [ ] No third-party data or code was added; any new dependency has a NOTICE.md row first.
- [ ] Window changes keep the trace node and add no `Loading spectrum` status on a y-mode toggle or a structure edit.
- [ ] HASHOUT entries and `docs/NAMES.md` or `docs/SPECTRA.md` updated; `./formchem agents sync --check` passes if an MCP tool changed.

## Hands back

The change, the check outputs (verify, corpus or round trip, accuracy tables, corpus reads), the HASHOUT entries and the commit list.

## Owned resources

None of its own. `agents` owns the MCP tools over these services; `document-format` owns the spectrum object's shape; `canvas` the renderer laws the spectrum kind follows.
