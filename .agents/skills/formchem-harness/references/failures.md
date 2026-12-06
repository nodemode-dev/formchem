# When something fails

What each FormChem error means and the one thing to do about it. Read the error first: every one names the next step. Do that once, then report.

| What you see | Meaning | Do |
| --- | --- | --- |
| No FormChem tools at all | The MCP server is not connected in this client | Ask the person to run `./formchem agents install` in the FormChem folder, start FormChem with `./formchem`, then restart the client |
| 401, or "needs the agent token" | An HTTP setup without the 0.8.0 token | Ask the person to run `./formchem agents install` again, or to add `Authorization: Bearer` and the output of `./formchem agents token` to the client's FormChem entry; stdio (`./formchem mcp`) needs nothing |
| Connection refused | The engine is not running | Ask the person to run `./formchem` or open the app; the stdio entry starts the engine itself |
| "did not allow agents" or "blocked agents" | The person answered Deny, or blocked agents in Preferences | Stop and tell the person what you wanted to do |
| "The person stopped [agent]'s access" | The person pressed Stop | Stop working. Tell them what you were about to do; they can Allow again in Agent Activity |
| "Several drawings are open and no window shows one" | No `doc` and no active drawing | Call `list_open_documents` and pass `doc` |
| "Could not read the SMILES" or "the molfile" | The text does not parse; no drawing was left behind | Fix the text once, or ask the person |
| An edit error naming an id | A stale or wrong atom, bond or object id | Call `get_atoms` once and use the ids it returns |
| "already exists" from `save_document` or `convert` | Agent tools never write over a file | Choose a new path, or ask the person to save over it in the window |
| "has unsaved changes" from `close_document` | Only the person may discard changes | `save_document` first, or ask the person |
| "is not available right now" | A window command is off (nothing selected, nothing to undo, a later version) | Do not retry; tell the person the reason it gives |
| "Could not read the name" | The offline engine refused it (spelling, an inverted index name, D- or L- outside the dictionary, an impossible locant); nothing was drawn | Fix an obvious spelling once; else write the SMILES, use `draw_from_smiles` and say so |
| `confidence: medium` on a name | A locant was assumed or the name has two readings | Quote the note and say what was drawn; ask if it matters |
| `names: []` with a reason | No dictionary entry and the namer cannot name it, or the round trip failed | Report the reason; do not invent a systematic name |
| "is not a spectrum" or "has none" from a spectrum tool | Wrong id, or the drawing holds no spectrum | `open_spectrum` or `predict_spectrum` first; pass `object` from its answer |
| Predicted links stale after an edit | The curve follows the structure, the marks do not | Ask the person for Refresh Predicted Spectrum, or `run_command {id: "nmr-refresh"}` with that spectrum selected |
| "stereo changed: lost ..." from `build_3d` | The 3D structure is not the drawn isomer | Do not use the geometry; check the wedges (`stereo`, `get_atoms`) and report it |
| `unspecified_stereo` or `uff_fallback` note on a build | Centres without wedges were built as one arbitrary isomer; or MMFF94 had no parameters and UFF ran | Pass the note on with the numbers |
| "No 3D coordinates yet" or "has no conformer" | The structure was never built, or an edit dropped its conformers | `build_3d`, then retry |
| "The structure changed while 3D was being computed" (409) | Someone edited the structure during the build | Retry once; if it repeats, the person is editing: ask them |
| `extract_ligand` refuses, or answers "inferred from the geometry" | The object is not a PDB or mmCIF model; or the ligand is outside the template table | Pass the model's `o...` id from `open_3d_structure`; say the bond orders were inferred and show the SMILES |
| "No database is open" or "Several databases are open" | No handle given | `db_list`, then `db_open {path}` or pass `db` |
| `db_add_record` error listing duplicates | The structure is there by the database's stereo and salts rules | Show the matches; call again with the `on_duplicate` the person chooses |
| "open read-only" or 423 on a write | Another FormChem or `./formchem db` holds the file | Report the reason; read and search only |
| `failed` records in a `db_import` job | Bad records were skipped, the rest imported | Pass on each record number and reason |
| xtb or CREST "was not found" from `xtb_optimise` or `crest_conformers` | The person has not installed it, or its path is wrong; FormChem never ships it | Tell the person where to get it (the answer says); do not retry |
| "unpaired electrons" or parity refusal from an xtb tool | Charge and `uhf` cannot match the electron count | Fix `charge` or `uhf` once from the structure, or ask |
| An xtb job "timeout" or "failed" with the last lines | The time limit stopped it, or the program failed | Pass on the last lines; offer a larger `limit` or GFN-FF |
| `draw_from_helm` refused "at character N" | Unknown monomer, mixture, BLOB or a typo | Fix an obvious typo once; else inline SMILES for the monomer, or report |
| "has no item" from a library tool | Wrong id, or the item was deleted | `library_list`, then use an id it returns |
| `renderer: "engine"` in a picture | No window answered; the engine drew the structures only | Fine for checking structures; say arrows and text were not drawn, or ask the person to open the window |
When a call keeps failing in a way this table does not explain, call the same tool once with the simplest arguments (`get_context`, then `draw_from_smiles {smiles: "C"}`). If that fails too, the problem is the server or the connection, not the plan: report it to the person with the error text.
