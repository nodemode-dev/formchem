---
name: command-line
description: "FormChem's conversion command line and batch services from 0.7.0: ./formchem convert, batch, descriptors and render (backend/app/cli.py, setup/convert), the runners in services/batch.py, the one stream reader (chem/stream.py iter_records, convert, explain), the record adapter (chem/records.py), the Standardise pipeline shared with the window (chem/standardise.py, /api/analysis/standardise, the Standardise dialog and command), RDKit drawing for render (chem/depict.py) and props.measure. Use when a conversion is slow, wrong or stops on a bad record, a failure reason is unhelpful, a CLI option or format is added, standardising gives a different result in the window and the CLI, or the 0.8.0 convert and batch_convert MCP tools are built."
---

# Command line, batch and Standardise

## Purpose

Convert, describe, draw and standardise whole files of structures quickly, record by record, without opening the window, and give the window's Standardise the same pipeline. `docs/CLI.md` in the repository is the public reference with timings.

## File map

| Path | Role |
| --- | --- |
| `backend/app/cli.py` | argparse front end, `USAGE`; started as `python -m app.cli` from `backend/`; paths relative to `FORMCHEM_CALLER_DIR` |
| `setup/convert`, `setup/convert.bat`; `formchem`, `formchem.bat` | Launchers for `convert`, `batch`, `descriptors`, `render`; the `.bat` passes `%*` untouched so comma lists survive |
| `backend/app/services/batch.py` | `convert_file`, `batch`, `descriptors_file`, `render_file`, `Options`, `Summary`, `BadArguments`, `write_report`; chunking and the process pool |
| `chem/stream.py` | `iter_records(path or text or file, fmt)` yielding `Record(index, mol, name, block, error)` for SD, molfile, SMILES, CXSMILES, InChI and RD files (gzip read transparently, `#` lines skipped); `convert(source, to, out, fmt, limit)`; `explain(parse)` for RDKit's own reason |
| `chem/records.py` | `parse_chunk`, `document`, `write_document`, `mol_text`, `reaction_text`: records to the writers and to `.fchem` |
| `chem/standardise.py` | `STEPS`, `DEFAULT`, `ALIASES`, `run(mol, steps, track)`, `_fragment_ops` (write-back as one transaction) |
| `routers/analysis.py` | `GET` and `POST /api/analysis/standardise` (`standardise_steps`, `standardise_structures`) |
| `frontend/src/engine/standardise-api.ts`, `ui/standardise-dialog.ts`, `app/standardise-command.ts` | The window client, the dialog with its preview, the `standardise {steps?}` command |
| `chem/depict.py` | `svg`, `png`, `Style`: RDKit MolDraw2D set close to the journal style |
| `chem/props.py` | `measure(mol)`: the Analysis panel's values without a drawing |

## Rules

- **One reader.** Batch work reads through `stream.iter_records` only and never builds drawable fragments (about 1 ms a record, ten times the cost). Do not add a second SD or SMILES splitter.
- **Failures never stop a run.** Each failed record keeps its index (counted from 1 for people) and name, and its reason is RDKit's own message through `explain`. `explain` swaps `sys.stderr` process-wide for a moment: fine in the CLI and single calls, not in the engine's thread pool.
- **Order and exit codes.** Output order equals input order with any `--jobs`. Exit 0 when something was written, 1 when nothing was (and no empty file is left), 2 for bad arguments, 130 for Ctrl+C.
- **Pool only when it pays.** Inputs split into chunks of 1000 records; the pool starts at two chunks or more. Worker functions stay module-level and picklable for the spawn start method of macOS and Windows.
- **Standardise is one pipeline.** Steps always run in the fixed order of `STEPS`, whatever order is given; each reports changed, a detail or its error, and a failing step is skipped. The window and the CLI call the same `run`, so they cannot disagree. The tautomer step keeps sp3 and double bond stereo. In the window, write-back is one transaction checked against fragments changed meanwhile.
- **Same output for the MCP tools.** The 0.8.0 `convert` and `batch_convert` tools must call `batch.convert_file` and `batch.batch`, not their own code.
- **`./formchem batch` is not `./formchem cli batch`.** Keep the two apart in usage text and docs.
- **Render is not the window's drawing.** `depict.py` uses RDKit's own label, wedge and double bond placement; File > Export is the faithful picture.
- **Spelling.** The UI says Standardise (the app is British); the CLI accepts `--standardise` and `--standardize` and the -ize step names through `ALIASES`.

## Adding an option or a format

1. Add the option to `cli.py` and carry it in `batch.Options`; a format must read through `stream.iter_records` or write through `records` or `writers.export_fragments`.
2. Update `USAGE`, the `./formchem` and `formchem.bat` usage lines, `docs/CLI.md` and the wiki page Command-Line.
3. Time it on a 10,000-record SD file outside the repository, with and without `--jobs 2`, and compare the outputs byte for byte.

## Gate

- [ ] 10,000 SD records to SMILES in under 10 s with failures reported per record (about 1.4 s on two cores).
- [ ] Output with `--jobs 2` is byte-identical to one process.
- [ ] Standardise in the dialog and `./formchem convert --standardise` give the same SMILES for sodium benzoate, a glycine zwitterion and 2-hydroxypyridine with the tautomer step.
- [ ] `backend/venv/bin/python -m compileall -q backend/app setup` is clean.
