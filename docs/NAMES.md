# FormChem names

How FormChem reads chemical names into structures and writes names for structures, built from 0.9.0. Everything runs offline in the engine on this computer, with no account and no lookup service; every answer says which method and engine version made it. This page describes the engine behind Insert > Structure from Name, the Analysis panel's Name section, Edit > Copy Name, pasting a name, and the agent tools `draw_from_name` and `name_structure`, and their HTTP routes.

## Contents

- Where the code lives
- Name to structure
- Confidence
- Refusals
- Structure to name
- What is covered
- The engine is pluggable
- HTTP API
- Agent tools
- The window
- Known limits

## Where the code lives

| Path | What it holds |
| --- | --- |
| `backend/app/services/names/base.py` | the `NameEngine` protocol and the result shapes (`StructureResult`, `NameResult`, `NameItem`) |
| `backend/app/services/names/__init__.py` | the engine registry: `register`, `engine`, `engines`, `listing` |
| `backend/app/services/names/offline.py` | `OfflineEngine`, FormChem's own engine (id `formchem`, version 0.9.0) |
| `backend/app/services/names/dictionary.py`, `backend/app/data/names/` | the dictionary of common names, seven JSON files |
| `backend/app/services/names/lexicon.py`, `rings.py`, `parser.py`, `build.py`, `stereo.py` | the systematic parser and the structure builder |
| `backend/app/services/names/namer.py` | the rule-based namer |
| `backend/app/routers/names.py` | the routes |
| `frontend/src/engine/names-api.ts`, `ui/name-dialog.ts`, `ui/analysis-name.ts`, `app/name-commands.ts` | the window side |

The reasons behind the design are in `backend/HASHOUT_LOG.md` (entries 165 to 175) and `frontend/HASHOUT_LOG.md` (201 to 205).

## Name to structure

A name goes through three steps, in this order:

1. **The dictionary.** 629 common names, each stored with its SMILES and its InChIKey: solvents (73), reagents (153), amino acids (46), biochemistry (67), drugs (126), everyday organics (114) and natural products (50). Abbreviations and brand-like names are entries too (THF, DMF, DMSO, DCM, Taxol, L-DOPA). Dictionary names match loosely: spaces, hyphens, commas, apostrophes and brackets are ignored, so "acetyl salicylic acid" finds aspirin. A bare biochemical name means the natural form ("alanine" is L-alanine, "glucose" D-glucose as the pyranose with the anomeric centre left open); racemic drugs carry no stereo.
2. **Refusals.** Names that a systematic reading would get wrong are refused before the parser sees them (see Refusals).
3. **The systematic parser.** A backtracking grammar over FormChem's lexicon of stems, multipliers, prefixes, suffixes, retained parents and ring parents, then a builder that assembles the structure with a valence check at every step, and stereo descriptors set and checked with RDKit's CIP labeller.

The structure is laid out with FormChem's scored 2D layout, exactly as pasted SMILES is, and named with the text you typed.

## Confidence

| Confidence | When |
| --- | --- |
| `high` | a dictionary hit, or a full systematic parse with one reading and nothing assumed |
| `medium` | a locant had to be filled in ("propanol" drawn as propan-1-ol, warning `assumed`), or the name has two readings that give different structures (warning `ambiguous`, for example "chloromethylbenzene" read as benzyl chloride) |
| `low` | reserved for engines that guess; the offline engine refuses instead |
| `none` | the name was not read |

A name without stereo descriptors for a structure with stereocentres keeps `high` with a note (`stereo_unspecified`): it is a correct name for the unspecified structure. (+), (-), rac and (RS) draw without stereo with the note `no_configuration`, because optical rotation does not fix a configuration.

## Refusals

A name that is not read answers `confidence: none` with an error code, a sentence and, where it applies, the 0-based `position` of the character where reading stopped (the dialog marks the unread part).

| Code | Example | Why |
| --- | --- | --- |
| `empty`, `too_long` | "", a name over 300 characters | nothing to read, or a paragraph pasted by mistake |
| `cas_inverted` | "Benzene, 1,2-dichloro-" | inverted index names are not read; write 1,2-dichlorobenzene |
| `dl_configuration` | "D-threonine" outside the dictionary | D and L describe a relationship to glyceraldehyde, not a CIP configuration; the dictionary holds the common ones |
| `not_understood` | "benzoic acdi" | a part of the name is not in the lexicon |
| `incomplete` | a name that stops mid-way | the grammar needs more |
| `not_valid` | "2,2,2-trimethylpropane", "propan-4-ol" | the structure would break valence, or a locant does not exist |

The offline engine never returns a structure it is unsure of under a high confidence, and never silently changes a name into a different one.

## Structure to name

For a structure, FormChem gives up to two names:

- **Common name** (`kind: trivial`, method `dictionary`): the dictionary entry with the same standard InChIKey, when there is one.
- **Systematic name** (`kind: systematic`, method `rule-based namer, round-trip checked`): FormChem's namer follows the IUPAC 2013 recommendations for what it covers: principal characteristic group by seniority (acid, ester, amide, nitrile, aldehyde, ketone, alcohol, thiol, amine), parent by most principal groups then ring over chain, ring seniority, chain length then unsaturation, lowest locants in the rule order, prefixes in alphabetical order with compound prefixes bracketed, retained names where IUPAC keeps them (phenol, aniline, benzoic acid, acetic acid and others), R and S, E and Z.

Every systematic name is parsed back by the parser and shown only when it gives the same standard InChIKey at high confidence. When the namer cannot name a structure, or the round trip fails, there is no systematic name and the answer gives the reason, for example "No systematic name: salts and mixtures are not named systematically yet." At 0.9.0 the namer named 352 of the 629 dictionary structures, and all 352 round-tripped; the rest are mostly ring systems outside the table (118), salts and mixtures (44), sulfur oxides (16), stereocentres outside the parent (13), phosphorus (12), imines and azo compounds (11).

Fragments with atom labels, R-groups or any-atoms have no name.

## What is covered

The parser reads:

- alkanes to C20 with branched and compound substituents, bracketed or bare, nested with (), [] and {}; cycloalkanes and cycloalkenes; alkenes, alkynes and enynes with locants, including the older forms ("2-butanol", "1,3-butadiene", "3-buten-2-one")
- haloalkanes, alcohols, thiols, ethers (alkoxy, -yloxy), sulfides (alkylsulfanyl), amines (suffix, N-locants, "triethylamine" style), aldehydes, ketones, carboxylic acids, carboxylic and sulfonic acids on rings, esters (alkyl ...oate, ...carboxylate, diesters), salts (sodium, potassium, lithium, caesium, ammonium ...ate), acid halides, amides (N-substituted, carboxamide, sulfonamide), nitriles
- retained parents (phenol, aniline, toluene, anisole, benzoic acid, benzaldehyde, benzonitrile, benzamide, acetic and formic acid and their derivatives) and ortho, meta, para
- 49 ring parents with their -yl forms and aliases ("2-pyridyl"): benzene, pyridine, the diazines, triazine, furan, thiophene, pyrrole, the azoles, triazole, tetrazole, naphthalene, quinoline, isoquinoline, quinoxaline, quinazoline, indole, benzofuran, benzothiophene, benzimidazole, benzoxazole, benzothiazole, indazole, purine, and the saturated rings from oxirane to azepane, including piperidine, piperazine, morpholine and the dioxanes
- multipliers di to deca and bis to hexakis; functional class names (benzyl alcohol, diethyl ether, ethyl methyl ketone, methyl iodide, benzoyl chloride)
- R, S, E, Z, cis and trans with locants

Measured at 0.9.0: a corpus of 50 systematic names across these classes and 20 trivial names all read to the expected InChIKey offline (the expected keys computed from SMILES written independently of the parser), and the 5 expected refusals were refused with the expected code; the whole corpus took 0.09 s. The slowest name tried answers in about 140 ms, because the parser has a step budget.

## The engine is pluggable

Names are read and written through a registry of engines that all meet one protocol (`services/names/base.py`):

```python
class NameEngine(Protocol):
    id: str
    label: str
    version: str
    def available(self) -> bool: ...
    def to_structure(self, name: str) -> StructureResult: ...
    def to_name(self, mol) -> NameResult: ...
```

`names.engine()` answers the first available engine; the routes, the window and the MCP tools call only that, and every result carries its `engine` and `version`. Another engine is added without touching any of them:

1. Write `backend/app/services/names/opsin.py` with a class that meets the protocol. OPSIN is a Java program: run it as a separate process (a small server or a command per batch), so its runtime and its licence stay apart from the engine, as the licence rules require for anything that is not permissive.
2. Register it in front at startup: `names.register(OpsinEngine(), first=True)`.
3. If it reads names but does not write them, its `to_name` returns `NameResult([], ..., reason="...")`, and the offline namer stays the one that writes names (an engine may be strong in one direction only).

`/api/names/engines` lists the engines with their availability and, per run, how many structures were named and how many round trips passed or failed. An online lookup would be registered the same way, and its results would say so in `method` and `engine`.

## HTTP API

| Route | Needs the window key | What it does |
| --- | --- | --- |
| `POST /api/names/to-structure` | no | `{name, bond_length?, x?, y?, engine?}` answers `{name, smiles, inchikey, confidence, method, engine, version, warnings, error?, fragment, fragments, formula, layout}`. A refused name is a 200 with `error` and `fragment: null`, so a live preview needs no error path; 422 only for a missing name or bad numbers, 404 for an unknown engine |
| `POST /api/names/to-name` | no | `{smiles}` or `{fragment, expansions?}`, optional `engine`, answers `{names: [{text, kind, confidence, method}], engine, version, inchikey, warnings, reason?}` |
| `POST /api/documents/{id}/names/insert` | yes | `{name, x?, y?, page?, engine?, origin?, client?}` reads the name and adds the structure in free space (or at x, y) as one transaction labelled "Insert [name]"; answers the to-structure fields plus `{changed, tx, rev, objects}`, 422 when the name is not read |
| `GET /api/names/engines` | no | `{engines: [{id, label, version, available, stats?}]}` |

## Agent tools

`draw_from_name {name, doc?, x?, y?, label?}` draws a name as one undo step and says how it was read; `name_structure {smiles? | doc?, object? | selection?}` names structures without changing anything. Both are described with their result fields in [AGENTS.md](AGENTS.md).

## The window

- **Insert > Structure from Name** reads the name as you type and shows the structure, the formula, the confidence, the method and "FormChem names 0.9.0", or the refusal with the unread part marked. Insert or Enter draws it as one undo step.
- **Pasting** a name on the canvas opens the same dialog filled in; text that is not a name, or a name that is not read, pastes as text.
- **The Analysis panel's Name section** shows the common and the systematic name of the selection with their methods, or the reason there is no systematic name.
- **Edit > Copy Name** copies the first name.

## Known limits

- Not read: hydro prefixes and added hydrogen ("3,7-dihydro-1H-purine-2,6-dione", "pyridin-2(1H)-one"), multipliers above deca, bis and tris in functional class words ("bis(2-chloroethyl) ether"), spiro and bridged parents, ring parents not in the table (anthracene numbering, carbazole and others), stereo descriptors inside substituents, peptide and sugar systematic names. Their common names come from the dictionary where it has them.
- Not named: tautomer-sensitive heterocycles with an exocyclic C=O (pyridones, uracils, caffeine) get only their common name; salts and charged species, sulfoxides and sulfones, phosphorus, metals, imines and azo compounds, isotopes and radicals, pseudo-asymmetric centres and structures over 80 heavy atoms get no systematic name.
- A misspelt name ("benzoic acdi") is refused from the first character rather than at the misspelt word.
- The dictionary is FormChem's own and holds 629 names; a name outside it and outside the parser's classes is refused. OPSIN can be added as an engine later (above).
