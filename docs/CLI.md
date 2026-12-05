# FormChem command line

Four commands convert, describe and draw whole files of structures without opening the window, built from 0.7.0: `convert`, `batch`, `descriptors` and `render`. They run the engine's chemistry in-process from the source tree (the engine's `backend/venv`), with no server and no window. The formats they read and write are described in [FORMATS.md](FORMATS.md). From 0.11.0 a fifth command, `db`, creates, imports into, searches and exports structure databases ([DATABASES.md](DATABASES.md)). From 0.12.0 `edit-live` asks the running FormChem to open a live structure for editing ([LIVE-STRUCTURES.md](LIVE-STRUCTURES.md)).

## Contents

- Quick start
- convert
- batch
- descriptors
- render
- Standardising first
- Failed records and exit codes
- Speed and parallel jobs
- db (0.11.0)
- edit-live (0.12.0)
- Where the code lives
- Known limits

## Quick start

```
./formchem convert big.sdf big.smi --errors failed.csv
./formchem convert salts.smi - --to smiles --standardise
./formchem convert in.sdf out.inchikey --jobs 0
./formchem batch ~/mols --to sdf --out ~/mols-sdf --jobs 2
./formchem descriptors big.sdf --csv props.csv --props mw,clogp,tpsa,hbd,hba,lipinski_violations
./formchem render big.sdf --out pictures --format png --size 600x400
```

On Windows use `formchem.bat` with the same arguments; type the command name (`convert`, `batch`, `descriptors`, `render`) in lower case there. Paths are relative to the folder you ran the command from.

## convert

```
./formchem convert IN OUT [--from FMT] [--to FMT] [--standardise [STEPS]] [--errors FILE] [--jobs N] [--v3000] [-q]
./formchem convert --formats
./formchem convert --steps
```

Converts one file. The formats come from the extensions, or from `--from` and `--to` when an extension does not say. `OUT` may be `-` to write to the terminal (then `--to` is required).

| Id | Read | Write | Extensions |
| --- | --- | --- | --- |
| `sdf` | yes | yes (data fields kept) | `.sdf`, `.sd` |
| `molfile` | yes | yes (V2000; `--v3000`, or by itself past 999 atoms or bonds) | `.mol`, `.mdl` |
| `smiles` | yes | yes | `.smi`, `.smiles`, `.ism` |
| `cxsmiles` | yes | yes | `.cxsmi`, `.cxsmiles` |
| `inchi` | yes | yes | `.inchi`, `.ich` |
| `inchikey` | no | yes | `.inchikey`, `.key` |
| `cml` | yes | yes | `.cml` |
| `rxn` | yes | yes (reaction records only) | `.rxn` |
| `rsmiles` | yes | yes (reaction records only) | `.rsmi` |
| `rdf` | yes | no | `.rdf`, `.rd` |
| `cdxml`, `cdx` | yes (through Indigo) | no | `.cdxml`, `.cdx` |
| `fchem` | yes (every structure of every page, in page order) | yes (up to 1000 structures in rows on one page; the rest are reported) | `.fchem` |

Any input may be gzip-compressed (`.sdf.gz`, `.smi.gz`). SMILES, InChI and InChIKey lines are written as `TEXT name`; the SMILES is the engine's canonical form, the same as the window's identifiers. Formats that hold one structure per file (molfile, CML, RXN) write `OUT` itself for one record and `OUT-0001.mol`, `OUT-0002.mol` and so on for more.

Example:

```
$ ./formchem convert small.smi - --to smiles --standardise
CC(=O)Oc1ccccc1C(=O)O aspirin
O=C(O)c1ccccc1 sodium benzoate
converted 2 of 3 records from SMILES to SMILES in 0.01 s; 1 failed; standardise changed 1 by neutralise, 1 by salts
  small.smi record 3 (broken): SMILES Parse Error: unclosed ring for input: 'C1CC'
```

## batch

```
./formchem batch DIR --to FMT [--out DIR] [--jobs N] [--standardise [STEPS]] [--recursive] [--errors FILE] [--v3000]
```

Converts every readable file in `DIR` into `OUT` (default `DIR/converted`, which is never read back as input), as the file's stem plus the target extension. With `--recursive` subfolders are converted too and mirrored under `OUT`. When two inputs would give the same name (`a.sdf` and `a.smi` to SMILES), the second becomes `a-smi.smi`. When anything fails, `OUT/formchem-batch-report.csv` lists it.

`./formchem batch` converts files; `./formchem cli batch` is a different command that runs several window commands at once.

## descriptors

```
./formchem descriptors IN --csv OUT [--props LIST] [--standardise [STEPS]] [--jobs N] [--errors FILE]
./formchem descriptors --list
```

Writes one CSV row per record: `record`, `name`, `smiles`, then the columns of `--props`. The values and their rounding are exactly those of the Analysis panel. The default columns are `formula`, `mw`, `exact_mass`, `clogp`, `mr`, `tpsa`, `tpsa_sp`, `hbd`, `hba`, `hbd_refined`, `hba_refined`, `rotatable_bonds`, `heavy_atoms`, `rings`, `aromatic_rings`, `fraction_csp3`, `formal_charge`, `stereocentres`, `undefined_stereocentres` and `pieces`; `--props all` adds `inchi`, `inchikey`, `lipinski_violations` and `veber_violations`. `--list` prints every column with its unit and method (for example `clogp  cLogP  Crippen.MolLogP`), which keeps the CSV to one header row. A reaction has no descriptors; give single structures.

```
$ ./formchem descriptors small.smi --csv props.csv --props mw,clogp,tpsa
record,name,smiles,mw,clogp,tpsa
1,aspirin,CC(=O)Oc1ccccc1C(=O)O,180.16,1.31,63.6
2,sodium benzoate,O=C([O-])c1ccccc1.[Na+],144.1,-2.95,40.13
```

## render

```
./formchem render IN --out DIR [--format svg|png] [--size W[xH]] [--transparent] [--standardise [STEPS]] [--jobs N] [--errors FILE]
```

Draws one picture per record, named `NNNNN-name.svg` or `.png` (the name made safe for file names, at most 60 characters). Reactions are drawn with their arrow. Without `--size` the drawing is at the journal scale (14.4 pt bonds); SVG is sized in points and PNG is 300 dpi. `--size` fits each drawing into that many pixels, and `--transparent` leaves out the white background.

The command line draws with RDKit, not with the window's renderer, set close to the journal style: 0.6 pt lines, 10 pt Arimo labels, black and white. It places labels, hydrogens, wedges and double bonds its own way, has no aromatic or charge circles, and draws only the structures of a `.fchem` file, not its text, arrows or styles. For pictures exactly as the window draws them, use File > Export.

## Standardising first

Every command takes `--standardise` (also spelt `--standardize`): alone, it runs the default set of steps; with a value, it runs the steps named. Put it after the file names, or give it a value, because the value is optional.

| Step | Default | What it does |
| --- | --- | --- |
| `cleanup` | yes | sanitises the structure, fixes hypervalent nitro and perchlorate groups, breaks bonds from metals to N, O and halogens into ions |
| `normalise` | yes | writes nitro, N-oxide, azide, diazo, sulfoxide and similar groups in one form |
| `salts` | yes | removes counter-ions and solvents on the built-in list, never the last fragment |
| `largest` | no | keeps the largest organic fragment |
| `reionise` | yes | moves charges so the strongest acid group is the one ionised |
| `neutralise` | yes | removes charges by adding or removing hydrogens where the species stays the same |
| `tautomer` | no | the canonical tautomer of RDKit's scoring rules (2-hydroxypyridine to 2-pyridone); keeps stereo |
| `isotopes` | no | sets every atom to natural abundance, so D becomes H |
| `stereo` | no | removes tetrahedral and double bond stereo |
| `strip_h` | yes | removes drawn H atoms, keeping those with an isotope, a map number or a wedge |

Steps always run in this order, whatever order you give them. Examples: `--standardise`, `--standardise all`, `--standardise salts,neutralise,tautomer`, `--standardise default,tautomer,-strip_h`. The -ize spellings and a few other names (`strip_salts`, `largest_fragment`, `uncharge`, `hydrogens`) are accepted. `./formchem convert --steps` prints the list with the RDKit method behind each step. The window's Structure > Standardise... uses the same steps.

## Failed records and exit codes

A record that cannot be read or written never stops a run. Without `--errors` the first 20 failures are printed as `file record N (name): reason`, with a count of the rest; with `--errors FILE` every failed or warned record goes to a CSV with the columns `file`, `record` (counted from 1), `name`, `status` (`failed` or `warning`) and `message`. The reason is RDKit's own message, such as `Explicit valence for atom # 0 C, 5, is greater than permitted` or `Atom line too short: 'garbage line' on line 5`.

| Exit code | Meaning |
| --- | --- |
| 0 | at least one record was written |
| 1 | nothing was written (no empty output file is left behind) |
| 2 | bad arguments: an unknown format, step or column, or a missing file |
| 130 | stopped with Ctrl+C |

## Speed and parallel jobs

`--jobs N` sets the number of worker processes (`0` is one per CPU). SD, SMILES, CXSMILES and InChI inputs are split into chunks of 1000 records, and the pool is used only when there are at least two chunks. `batch` spreads files over the pool and gives a lone file the whole pool. Output order always equals input order.

Timings on a two-core Linux machine with other work running (RDKit 2025.09.3, Python 3.13), for an SD file of 10,000 varied NCI structures (15 MB, metal complexes and salts included):

| Run | Time |
| --- | --- |
| SD to SMILES, one process (the whole command, Python start included) | 1.4 s |
| SD to SMILES, `--jobs 2` | 0.7 to 1.3 s |
| SD to SD | 1.5 s |
| SD to InChIKey | 4.1 s |
| SD to SMILES with `--standardise`, one process / `--jobs 2` | 22.3 s / 13.1 s |
| descriptors, every default column, one process / `--jobs 2` | 9.5 s / 4.3 to 5.3 s |
| render SVG, `--jobs 2` | 14.3 s |
| render PNG at 300 dpi, `--jobs 2` | 47.6 s |

Standardising costs about 2 ms a record, most of it the canonical SMILES taken after each step to tell whether it changed anything.

## db (0.11.0)

`./formchem db` works on `.fcdb` databases without the window, through the same services as the engine's routes:

```
./formchem db create TITLE [--path FILE.fcdb]
./formchem db info DB
./formchem db import DB FILE [--format FMT] [--mode new|append|merge] [--key structure|FIELD] [--dry-run] [--errors report.csv]
./formchem db search DB (--substructure SMILES | --similarity SMILES [--threshold T] | --exact SMILES | --formula F | --query JSON) [--show N]
./formchem db export DB OUT [--format sdf|smiles|csv] [--hitlist ID] [--fields a,b] [--v3000] [--inchi]
```

- `create` makes a database; without `--path` it goes to the `Databases` folder of the data folder (`FORMCHEM_DATA_DIR`).
- `info` prints the title, the record and entry counts, the file, the duplicate rules and every field with its type and, for computed fields, its method.
- `import` reads SD, RD, SMILES, CSV, TSV (a SMILES or InChI column), `.fchem`, molfile or InChI files (`--format` when the extension does not say it) with the detected mapping. `--mode` is `new` (default), `append` or `merge`, and `--key` the merge key. `--dry-run` counts what would be added, updated and failed without writing. The first 20 failed records are printed; `--errors FILE` writes every one to a CSV file (`record,reason`). Ctrl+C stops the import and keeps what was written.
- `search` takes one structure option or a query node as JSON (the query language of [DATABASE.md](DATABASE.md)), makes a hit list (the window shows it later) and prints its first `--show` hits (default 20) as number-batch, uid, formula, SMILES and score.
- `export` writes the whole database, or `--hitlist ID`, to SD (V2000, `--v3000` for V3000), SMILES or CSV (`--inchi` for InChI instead of SMILES), the format taken from `OUT`'s extension unless `--format` is given; `--fields` limits the fields.

Every subcommand takes `--json` to print the full answer as JSON. The exit code is 0 on success, 1 when an import did not finish (cancelled or failed) and 2 when the command was refused (a bad path, query or argument, a read-only database for a write). A database open in a running FormChem opens read-only here, and the other way round: the command line takes the database's lock while it works.

A session in a fresh data folder:

```
$ ./formchem db create Demo
created /tmp/closer11/data/Databases/Demo.fcdb
$ ./formchem db import data/Databases/Demo.fcdb five.smi --errors failed.csv
done: read 5, added 4, updated 0, failed 1 in 0.0 s
  record 4: SMILES Parse Error: unclosed ring for input: 'C1CC'
$ ./formchem db info data/Databases/Demo.fcdb
Demo: 4 records, 0 notebook entries
  file   /tmp/closer11/data/Databases/Demo.fcdb
  rules  stereo match, salts strip, on duplicate ask
  field  name                 text        Name
$ ./formchem db search data/Databases/Demo.fcdb --substructure c1ccccc1
Substructure c1ccccc1: 2 hits in 2 ms (hit list 1)
        1-1  cm268sj5j68  C7H6O2         O=C(O)c1ccccc1
        4-1  cs9m480rurv  C7H8           Cc1ccccc1
$ ./formchem db export data/Databases/Demo.fcdb out.sdf
wrote 4 records to /tmp/closer11/out.sdf
```

The SMILES file's names became a `Name` field. At a larger size, 10,000 SD records imported through the same import code in about 34 s on the two-core machine above.

## edit-live (0.12.0)

`./formchem edit-live` is how a sibling Form app, a script or a terminal asks the FormChem that is running to open a structure from the shared structure library as a live drawing. Unlike the other commands it needs FormChem running: it reads the port from `engine.json` in the data folder and sends the request with the agent token, so it works without the window key.

```
./formchem edit-live ID [--from APP]
./formchem edit-live --object FILE [--from APP]
```

- `ID` is a library item id (`s` plus 10 letters or digits), or the path of the item's picture `Library/items/[id].svg`, which is read as its id.
- `--object FILE` is a live structure object (the JSON a sibling app keeps in its document, [LIVE_STRUCTURES.md](LIVE_STRUCTURES.md)). An object the library does not know, or one with a higher revision than the library's, is added with its own id and revision first.
- `--from APP` names the app asking; the window shows "Live structure from APP" beside the title.

FormChem opens the structure in a new drawing (or brings it forward when it is already open); saving that drawing writes the item and raises its revision. The exit code is 0 when the structure opened, 1 when FormChem is not running or refused (its reason is printed), and 2 when the argument could not be read.

A session against a running engine with a scratch data folder holding one item, phenol:

```
$ ./formchem edit-live s7jkf0w3t10 --from FormTxt
Opened Phenol for editing in FormChem (live structure s7jkf0w3t10, rev 1).
$ ./formchem edit-live ~/formchem/Library/items/s7jkf0w3t10.svg
Opened Phenol for editing in FormChem (live structure s7jkf0w3t10, rev 1).
$ ./formchem edit-live --object phenol.json --from FormDeck
Opened Phenol for editing in FormChem (live structure s7jkf0w3t10, rev 1).
$ ./formchem edit-live szzzzzzzzzz
FormChem refused: The structure library has no item szzzzzzzzzz.
$ ./formchem edit-live nothing.json
Could not read nothing.json: No such file or directory.
```

(`phenol.json` was saved from `GET /api/structures/s7jkf0w3t10/object`; the scratch folder's paths are shortened here; the exit codes were 0, 0, 0, 1 and 2.)

## Where the code lives

`backend/app/cli.py` parses the arguments (started as `python -m app.cli` from `backend/` by `setup/convert` and `setup/convert.bat`, which `./formchem` and `formchem.bat` call). `backend/app/services/batch.py` holds the runners (`convert_file`, `batch`, `descriptors_file`, `render_file`), `services/chem/records.py` adapts records to the writers, `services/chem/stream.py` reads files record by record without building drawings, `services/chem/standardise.py` holds the steps and `services/chem/depict.py` draws. From 0.8.0 the agent tools `convert` and `batch_convert` call the same runners with the same options (`backend/app/services/agent_convert.py`), so an agent gets byte for byte the output of `./formchem convert` and `./formchem batch`, including `formchem-batch-report.csv`; they never write over an existing file or into a folder that already holds files ([AGENTS.md](AGENTS.md)). The reasons are in `backend/HASHOUT_LOG.md` entries 114, 122 to 128 and 141. `./formchem db` is `backend/app/services/database/dbcli.py`, reached through the same launcher (`app/cli.py` hands it the `db` arguments); its reasons are entry 247. `edit-live` is `edit_live` in `backend/app/services/live_structures.py` (entry 261).

## Known limits

- The command line runs from the source tree; the desktop app does not include it yet.
- CDXML, CDX and RD files can be read but not written from the command line, and SMARTS is not offered; File > Export writes all four from a drawing.
- `formchem.bat` and the process pool on macOS and Windows (the spawn start method) were not run for this version.
- `./formchem db` cannot add fields, run saved queries or reach the notebook; the window does, and the agent tools reach the notebook. `formchem.bat db` was not run for 0.11.0.
- `edit-live` was run against the engine on its own (no window, no desktop app); `formchem.bat edit-live` was not run for 0.12.0.
