---
name: databases
description: "Uses FormChem's 0.11.0 structure database and lab notebook tools: db_list, db_create, db_open (.fcdb files), db_import (SD, RD, SMILES, CSV, TSV, .fchem as a job with a failed-record report and dry runs), db_search (substructure, similarity with Tanimoto scores, exact match, formula ranges or a full query node, as a hit list the person sees), db_get_record, db_add_record (duplicate rules and on_duplicate), db_update_record, db_export (SD, SMILES, CSV), nb_add_entry (an unsigned entry with scheme and stoichiometry) and nb_search. Use when the person asks an agent to register compounds, load an SD file into a database, search a compound collection, find analogues or duplicates, export hits, or record an experiment in FormChem's notebook."
---

# Databases

## Purpose

Register, search, import and export compounds in FormChem structure databases, and keep lab notebook entries in them, so the person sees every hit list and entry in their window. Hands back the database handle, the counts and hit list ids as returned, the record and entry uids, and every refusal or failed record with its reason.

## Preconditions

`get_context` has been called (`session-and-connection`). `db_list`, `db_search`, `db_get_record` and `nb_search` never ask. `db_create`, `db_open`, `db_add_record`, `db_update_record` and `nb_add_entry` ask the person the first time; `db_import` unless `dry_run`; `db_export` only with a `path` outside the temporary folder. These tools are not in `references/tools.md` (its generator reads only the drawing tools); their arguments are here and in `docs/AGENTS.md`.

## How a database is held

A database is one `.fcdb` file. Opening it gives a handle `db` (`g` plus 8 characters); with exactly one database open the `db_` tools may leave `db` out, the `nb_` tools always need it. Records have a `uid` (`c` plus 10) that never changes and a registration `number` with a `batch`; entries have a `uid` (`n` plus 10) and a `number`. A database held by another FormChem or by `./formchem db` opens read-only: reads work, every write is refused with the reason. Every write is logged as `agent:[your name]` and shows in Agent Activity.

## Workflow 1: find or make the database

1. **Call `db_list`.** It gives the open databases (handle, title, count, fields, read-only) and the known ones (path, whether the file exists).
2. **Open or create:** `db_open {path}` with an absolute `.fcdb` path, or `db_create {title, path?}` (default the Databases folder of the data folder). Read the duplicate rules (`stereo` match or ignore, `salts` strip or keep) and the fields from the answer; they decide what counts as a duplicate and which `values` keys exist.

## Workflow 2: import

1. **Dry run first:** `db_import {path, dry_run: true}` counts what would be added, updated and failed without writing and without asking.
2. **Import:** the same call without `dry_run`. `mode` is `new` (default) or `append`; `merge` with `key` (`structure`, or a field name) updates matching records and adds the rest. `mapping` left out uses the detected one (SD tags and CSV columns to fields by name, new fields for the rest).
3. **Read the report.** `added`, `updated`, `failed`, and each failed record's number in the file and reason (the first 10 in the text). A bad record never stops an import; pass the failures on. A job still running after `wait` seconds (default 60) is reported with its id; the person sees its progress.

## Workflow 3: search

| Goal | Call |
| --- | --- |
| Contains a ring or group | `db_search {smiles, mode: "substructure"}`, or `smiles` as SMARTS with `smarts: true` |
| Analogues | `db_search {smiles, mode: "similarity", threshold: 0.7}`: Tanimoto on Morgan bits (radius 2, 2048); every row has a `score` |
| Is it already registered | `db_search {smiles, mode: "exact"}` (the database's stereo and salts rules) |
| Formula, mass, fields, combinations | `db_search {query}` with a node of `docs/DATABASE.md`: `{"op": "and", "terms": [{"kind": "formula", "formula": "C6-8N1"}, {"kind": "number", "field": "mw", "cmp": "<=", "value": 300}]}` |
| Narrow earlier hits | add `within: [hit list id]` |

The answer gives the hit list `id`, `name`, `count`, `took_ms`, the methods with the RDKit version, and the first `limit` rows (default 20, at most 100). The hit list appears in the person's window; `db_export {hitlist}` writes all of it. Raising a similarity threshold never adds hits; quote scores as given. `db_get_record {uid}` gives one record with its molfile.

## Workflow 4: register and update

1. **Call `db_add_record {smiles or molfile, values?}`.** When the structure is already there by the rules, nothing is added and the error lists the duplicates (`structuredContent.duplicates`).
2. **Choose, or ask the person:** call again with `on_duplicate: "existing"` (use that record), `"batch"` (a new batch, same number) or `"new"` (a new number). Never pick `new` just to make the call succeed.
3. **Update:** `db_update_record {uid, smiles?, values?}`; computed fields follow the structure. `values` keys are field names from `db_open`, not labels.

## Workflow 5: the notebook

- **`nb_add_entry {db, title, template?, date?, author?, procedure?, observations?, tags?, products?, reaction? or doc?}`**: `reaction` is reaction SMILES (`A.B>>C`) or RXN; `doc` takes the first page of an open drawing as the scheme. Text uses the notebook markup (blank-line paragraphs, `- ` bullets, `**bold**`, `*italic*`). Products may link a record by `compound` uid with `sample`, `mass_g`, `yield_pct`, `purity_pct`; an unknown uid refuses the whole call and nothing is written. The answer gives the entry number and uid, its hash and the stoichiometry with its method.
- **`nb_search {db, query?, substructure?}`**: every word must appear in title, procedure, observations, tags or sample ids; `substructure` (SMILES or SMARTS) matches the structures in each scheme. Newest first.
- Entries from agents stay open. Only the person signs; never say an entry is signed or approved.

## Rules

- **Counts and scores are quoted, not estimated.** Hit counts, times, scores and import counts come from the answers, with the method where given.
- **The person owns duplicates and signatures.** Ask before registering a duplicate as new; never claim an entry is signed.
- **Read-only is an answer.** A refused write on a read-only database is reported with its reason, not retried.
- **Dry run before a large import or merge,** and report the failed records.

## Gate

- [ ] The database handle and its rules were read before any write.
- [ ] Every import reported added, updated and failed, with the failed records' numbers and reasons.
- [ ] Every search result quoted the hit list id, the count and, for similarity, the scores.
- [ ] No duplicate was registered as new without the person's choice, and no entry was described as signed.

## Hands back

The database handle and path; hit list ids with counts; record and entry uids and numbers; import and export counts and paths; every refusal and failed record as returned.
