# backend HASHOUT_LOG

Living log for the FormChem engine and its setup scripts, _v0.1.0 to _v0.14.0. It follows the family template (formdeck's engine) for 0.1.0 and 0.2.0, from 0.3.0 it records the chemistry engine, the document store and the file format, from 0.5.0 the reaction services (perception, mapping, balance, stoichiometry, reaction exchange), the template library and media, and from 0.6.0 the analysis services (stereo and enhanced stereo, wedges, abbreviations, hydrogens, queries and SMARTS, V3000 query molfiles, Markush, properties, the structure check, the isotope pattern), the analysis router and tools, and the desktop build fixes, and from 0.7.0 the one-folder macOS engine, the scored 2D layout, the formats table with its readers, writers and report items, the stream reader, picture export with its own PDF and EPS writer, the embedded source, the file write route, standardisation, the batch command line and the quick command state mirror, and from 0.8.0 the agent tools (drawing, checking, documents, conversion and edits by id), the shared write result and the render bridge, the agent call log with its undo and Stop, and the agent token, and from 0.9.0 the offline name engine (dictionary, systematic parser, round-trip-checked namer), FormChem's own NMR increment predictor, the JCAMP-DX reader and the spectra service, and the ten agent tools over them, and from 0.10.0 the 3D package (building from 2D with the stereo check, force fields, conformer searches, minimisation, relaxed scans, measurements and charges, 3D export), FormChem's own PDB and mmCIF readers with ligand extraction, 3D SD records, the stale-conformer rule inside the store, the 3D routes and the eight agent tools over them, and from 0.11.0 the structure database (one `.fcdb` SQLite file with its store, registration and keys, fields, forms, import and export jobs, the query language, the fingerprint screening cache, hit lists, saved queries and the plot), the lab notebook (entries, the content hash and signing, schemes, products, the HTML and JSON export), the view key, `./formchem db` and the eleven agent tools over them, and from 0.12.0 the shared structure library and live structures (the Library folder, items, pictures with the source inside, live drawings, adoption, `edit-live` and the agent token's one write path), the file watch, the structure description behind the spoken summary, the HELM reader and writer over FormChem's own monomer data, xtb and CREST run as programs the person installs (discovery, the runner, jobs and the write-back), the deep link in the desktop shell and the six agent tools over them, and from 0.13.0 the whole data folder in the frozen engine, the demo drawings with their catalogue, previews and routes, the document icons, the desktop check for them and the Flatpak's file types, and from 0.14.0 the parity pass (the whole-molecule template library and the glassware catalogue, CIAAW weights, adducts and isotope resolution, axial chirality, polymer formulas, the condensed label grammar and the larger abbreviation library, Space Reaction, stretching and footnotes, the density table, IR bands and EI fragments, the 3D energy terms, constraints, surfaces, rotation, crystals, variants and PDB download, file decoding, FASTA, superatom Sgroups, CDXML styling, SVG outlines and PDF/A, the undo cap, journal and agent undo, and the 27 new agent tools), so many reasons here are about what was kept, what was dropped, and why. The code carries almost no comments; the reasons live here, anchored by file and symbol. Read the map and the TOC first.

## Org navi map

```
backend/formchem_engine.py   frozen and dev entry: ports, selfcheck, window key line, uvicorn
backend/app/main.py          app, middleware order, discovery file (engine.json), routers, static dist
backend/app/core/            config.py (ports, data dirs, settings store), local_guard.py, window_key.py, seal.py,
                             startup.py, runtime.py, ids.py
backend/app/routers/         system (health, version, capabilities, settings, notices, window key and ticket), live (WebSocket),
                             library, commands, terminal, chat, extensions, mcp, documents (0.3.0, media 0.5.0), chem (0.3.0),
                             reactions (0.5.0), templates (0.5.0), analysis (0.6.0)
backend/app/core/files.py    safe file names and free names for saves and imports (0.3.0)
backend/app/services/        hub.py (client and agent table), bridge.py (window tools over the live channel), library.py,
                             terminal.py, consent.py, claude_code.py, agent_programs.py, agent_lookup.py (vendored),
                             formext_host.py (vendored), chat/
                             model.py, ops.py (the format contract and transactions, 0.3.0), store.py (open documents,
                             undo, derive loop), package.py (.fchem zip), history.py (autosave, versions), importers.py
                             templates.py (the template library, 0.5.0)
backend/app/services/chem/   abbrev, convert, perceive, ids, mass, layout, io, derive (RDKit and Indigo, 0.3.0)
                             geometry, reactions, rxnio, scheme, mapping, balance, stoich (reactions, 0.5.0)
                             stereo, superatom, hydrogens, query, search, v3000, markush, props, check, isotopes (analysis, 0.6.0)
                             layout_score, layout_refine (scored 2D layout, 0.7.0)
                             formats, report, writers, cdxio, rdfio, cml, stream, records, standardise, depict (formats, 0.7.0)
backend/app/services/importers.py  also reads files for File > Import without opening them (read_for_insert, 0.7.0)
backend/app/services/        also embedded_source.py (the drawing inside pictures), batch.py (convert, batch, descriptors,
                             render runners), pictures/ (fonts, svgdraw, pdf, eps: the picture writers), 0.7.0
backend/app/routers/         also files (POST /api/files/write) and pictures (font subsets, PDF and EPS), 0.7.0
backend/app/cli.py           the command line behind ./formchem convert, batch, descriptors and render (0.7.0)
backend/app/services/        agent_out.py (write result, render bridge, free space), agent_draw.py (structures and schemes as ops),
                             agent_edits.py (the edit tools as pure builders), agent_convert.py (convert and batch for agents),
                             agent_log.py (the agent call log), 0.8.0
backend/app/core/agent_token.py  the agent token for HTTP MCP (0.8.0)
backend/app/routers/agent_activity.py  /api/agents: calls, undo, stop, allow, token (0.8.0)
backend/app/services/names/  base (the NameEngine protocol), registry, offline engine, dictionary, lexicon, rings, parser, build,
                             stereo, namer (0.9.0); data/names/ holds the 629-entry dictionary in seven files
backend/app/services/nmr/    base (Shift, Predictor, Registry), environment, groups, carbon, proton, coupling, predict, simulate,
                             document (the predicted spectrum object), source (the data hook), reference and accuracy (0.9.0)
backend/app/services/spectra/  ldr, asdf, tables, ntuples, jcamp (the JCAMP-DX reader), technique, issues, display, measure, export,
                             document (opening and inserting), source (parse cache and predictor registry) (0.9.0)
backend/app/routers/         also names (/api/names and names/insert), nmr (/api/nmr and nmr/predict-spectrum, nmr/refresh),
                             spectra (data, peaks, integrals, export, /api/spectra/parse) (0.9.0)
backend/app/services/three_d/  molecule (atom labels), forcefield, build, verify, conformers, minimise, scan, measure, export,
                             structure, pdb, mmcif, molfile3d, ligand, readers, document (structure files as drawings),
                             stale (the conformer rule the store runs) (0.10.0)
backend/app/routers/three_d.py  /api/documents/{id}/3d/... (build, conformers, active, minimise, scan, measure, charges,
                             molblock, open, structure, extract-ligand) and /api/3d/parse (0.10.0)
docs/3D.md                   building, conformers, scans, measurements, surfaces, structure files, exports and limits (0.10.0)
backend/app/services/database/  schema, store (handles, locks, transactions, audit, live notify), chem (register_values),
                             computed, fields, forms, records, attachments, thumbs, jobs, imports, exports, uploads, info,
                             query, search (the screening cache), hitlists, saved, plot, dbcli (./formchem db) (0.11.0)
backend/app/services/notebook/  templates, content (canonical JSON and hash), scheme, products, entries, attachments,
                             markup, export (0.11.0)
backend/app/services/        also agent_db.py (nine db_ tools) and agent_notebook.py (nb_add_entry, nb_search), 0.11.0
backend/app/routers/         also databases (files, fields, records, pictures, import, export, forms), db_search (search,
                             hit lists, saved queries, plot) and notebook (/api/databases/{db}/entries) (0.11.0)
docs/DATABASE.md             the .fcdb contract: tables, query language, signing, locking, routes (0.11.0)
docs/DATABASES.md            databases and the notebook for the person using them (0.11.0)
assets/icon_src/             build.py sizes every shipped icon from the owner's masters/ (0.11.0)
backend/app/services/        also live_structures.py (the shared Library folder, items, pictures, live drawings, edit-live),
                             file_watch.py (outside changes to open drawings), describe.py (the spoken structure summary),
                             agent_library.py, agent_helm.py, agent_xtb.py (0.12.0)
backend/app/services/helm/   parser, monomers, assemble, writer; data/helm_monomers.json holds the 55 monomers (0.12.0)
backend/app/services/xtb/    constants, solvents, discovery, parse, inputs, runner, jobs, writeback (0.12.0)
backend/app/routers/         also structures (/api/structures and /api/files/watch), describe, helm, xtb (0.12.0)
backend/app/core/window_key.py  AGENT_WRITES: the agent token may write to /api/structures only (0.12.0)
src-tauri/                   tauri-plugin-deep-link 2.6.3 registers the formai scheme (0.12.0)
docs/LIVE_STRUCTURES.md      the contract for sibling apps: library folder, object, clipboard flavour, editing (0.12.0)
docs/LIVE-STRUCTURES.md, docs/ACCESSIBILITY.md, docs/HELM.md  the same for the person using them (0.12.0)
backend/app/services/demos.py  the demo catalogue, fresh copies and the engine's own preview SVGs (0.13.0)
backend/app/routers/demos.py   /api/demos, the thumbnail route and open (0.13.0)
backend/app/data/demos/      demos.json and the five demo drawings (0.13.0); all of data/ ships at app/data in the frozen engine
src-tauri/flatpak/           the manifest installs the MIME package and document icons from the deb (0.13.0)
backend/app/data/templates/  ten category files of whole compounds with InChIKeys; glassware/glassware.json apart (0.14.0)
backend/app/data/            also atomic_weights.json (CIAAW 2024) and densities.json (65 neat liquids) (0.14.0)
backend/app/services/chem/   also condensed (the label grammar), abbrev_data (115 more library entries) (0.14.0)
backend/app/services/spectra/  also ir_bands.py and ms_fragments.py, routed from routers/reactions.py (0.14.0)
backend/app/services/three_d/  also terms, rectify, rotate, surface, crystal, variants, fetch and agent (0.14.0)
backend/app/services/        also agent_abbrev, agent_pages, agent_standardise, agent_balance, agent_isotopes,
                             agent_helm_out (0.14.0)
backend/app/routers/undo_history.py  /api/documents/{id}/undo-history and /undo-agent (0.14.0)
setup/desktop_check          also fails early on a missing document icon, MIME package or desktop entry (0.13.0)
docs/MANUAL.md, docs/PARITY.md  the person's manual; every clean-room requirement scored (0.13.0)
docs/AGENTS.md               every agent tool with arguments and results, consent, Stop, the token and the call log (0.8.0)
docs/NAMES.md, docs/SPECTRA.md  how names are read and written; JCAMP-DX, the spectrum object and NMR prediction (0.9.0)
docs/FORMATS.md              every format, what it loses, the report codes and the exchange routes (0.7.0)
docs/CLI.md                  the conversion command line with examples and timings (0.7.0)
backend/app/data/templates/  206 original templates in nine category files (0.5.0)
docs/FORMAT.md               the document format, the single source for both languages (0.3.0)
docs/REACTIONS.md            reaction perception, mapping, balance, stoichiometry and their routes (0.5.0)
docs/ANALYSIS.md             stereo, queries, R-groups, properties, the structure check, the isotope pattern and their routes (0.6.0)
docs/TEMPLATES.md            the template file format and API (0.5.0)
backend/requirements*.txt    pins for the engine and for the desktop freeze
formchem, formchem.bat       one dispatcher for install, boot, serve, build, desktop, doctor, clean
setup/                       the commands behind the dispatcher, plus notices.py, i18n_tool.py, catalogue.py;
                             lib.sh holds fc_flatten_engine, fc_sign_engine and fc_engine_folder (0.7.0), convert launches the CLI
build_app, build_app.bat     desktop bundle build, teed to build_app.log
```

## TOC

1. Ports and the data folder are FormChem's own · app/core/config.py
2. The settings store stays in config.py · app/core/config.py, routers/system.py
3. LocalGuard and the window key are kept whole · app/core/local_guard.py, window_key.py, main.py
4. One hub for clients, agents and window tools · services/hub.py, services/bridge.py
5. The live socket takes handlers and leavers · routers/live.py
6. /api/version and /capabilities report the chemistry libraries · routers/system.py, formchem_engine.py
7. RDKit is pinned to 2025.9.3 · requirements.txt, requirements_macos.txt
8. Indigo is pinned to 1.49.0 · requirements.txt
9. Deck-only libraries are not carried · requirements.txt
10. How a router joins the engine · app/main.py
11. One dispatcher, dev is an alias of boot · formchem, formchem.bat, setup/lib.sh
12. install --lite and the optional requirements file · backend/oc_install, setup/install_all
13. The freeze collects RDKit and Indigo whole · setup/freeze_backend, build_app
14. build_app logs everything and tolerates a missing lockfile · build_app, build_app.bat
15. Windows twins for every script · build_app.bat, setup/*.bat, setup/desktop_check.bat
16. The notices generator reads installed packages · setup/notices.py, setup/notices_crates.py
17. i18n_tool paths and the do-not-translate list · setup/i18n_tool.py
18. The command catalogue client and the Claude launcher · setup/catalogue.py, setup/claude_launch.py
19. Settings keys have shapes · routers/system.py PREF_SHAPES, _shaped
20. The library service owns library.json · services/library.py, routers/library.py
21. The router list and the lifespan · app/main.py
22. Terminal sessions are code execution · services/terminal.py, routers/terminal.py
23. The agent finder and program checks are vendored or ported whole · services/agent_lookup.py, agent_programs.py, claude_code.py
24. Consent is asked in the window and sealed in the engine · services/consent.py
25. Chat has four providers and no deck features · routers/chat.py, services/chat/
26. The extensions router and the vendored resolver · routers/extensions.py, services/formext_host.py
27. The MCP server has six tools · routers/mcp.py
28. The approval gate fails closed · routers/mcp.py _gate, _inapp
29. Handoffs live in memory · routers/mcp.py HANDOFFS, live.HANDLERS
30. The command catalogue endpoints · routers/commands.py
31. stdio relay, agents sync and the skill packs · setup/mcp_stdio.py, setup/agents.py, .claude/skills
32. The notices check needs packaging · setup/notices.py, .github/workflows/ci.yml
33. The i18n scanner skips values that are not words · setup/i18n_tool.py
34. Desktop update commands refuse until a key exists · src-tauri/src/main.rs, build.rs
35. Every object lives in one map keyed by id · docs/FORMAT.md, services/model.py
36. Ops carry their own inversion · services/ops.py
37. Python ops mutate and roll back, validation is structural · services/ops.py, services/model.py
38. Derived data is never stored in the document · docs/FORMAT.md, services/store.py
39. The store owns every open document · services/store.py
40. Undo keeps the original transactions · services/store.py
41. A package is a zip with the mimetype first · services/package.py
42. Autosave, versions and recovery · services/history.py
43. Importers scale and lay out foreign coordinates · services/importers.py
44. The documents router and the live transaction messages · routers/documents.py
45. One converter is the only way into RDKit · services/chem/convert.py
46. Abbreviations expand only when the label is not an element · services/chem/abbrev.py
47. Sanitising never throws and valence is a list, not a rule · services/chem/perceive.py
48. Stereo from wedges, CIP from the new labeller · services/chem/convert.py, perceive.py
49. Identifiers and the Hill formula · services/chem/ids.py
50. Masses and the isotope pattern · services/chem/mass.py
51. The derived cache key ignores position · services/chem/derive.py
52. Layout keeps the drawing in place · services/chem/layout.py
53. Readers and writers for the chemical formats · services/chem/io.py
54. The chem router is five routes with strict limits · routers/chem.py
55. The new routers join main.py and the autosave loop starts with the lifespan · app/main.py
56. Imports read through read_file at the drawing's bond length · services/importers.py
57. Saving by name and saving a copy · services/store.py, routers/documents.py
58. Uploads are copied into the data folder first · routers/documents.py
59. The derived cache carries elemental analysis · services/chem/derive.py
60. The skill packs describe what the code does, not the plan · .claude/skills, .agents/skills, agents/manifest.json
61. get_context lists open drawings and says what agents can do today · routers/mcp.py
62. The notices generator reads the flat font layout · setup/notices.py
63. Page geometry for reactions is an estimate in points · services/chem/geometry.py
64. Perception works in the arrow's own frame · services/chem/reactions.py
65. Re-perceiving keeps ids, explicit steps and writes nothing when equal · services/chem/reactions.py perceive_ops
66. Reaction SMILES and RXN from one builder · services/chem/rxnio.py
67. Reaction files open as drawn schemes · services/chem/scheme.py, services/importers.py
68. Mapping tries molecule orders and keeps the best score · services/chem/mapping.py
69. Balance solves exactly and suggests co-products · services/chem/balance.py
70. Stoichiometry: typed amounts win, a typed scale wins over them · services/chem/stoich.py
71. The reactions router: one transaction per changing route · routers/reactions.py
72. Media bytes are held by the session, listed by the window's transaction · routers/documents.py, services/store.py, services/package.py
73. The template library is data, built once and cached · services/templates.py, routers/templates.py, data/templates
74. The derived cache carries each step's balance check · services/chem/derive.py reaction_checks
75. Four reaction tools on the MCP server · routers/mcp.py
76. Wiring the phase 5 routers and the frozen engine · app/main.py, setup/freeze_backend, setup/freeze_backend.bat
77. The generated tools reference carries a contents list · setup/agents.py tools_text
78. Stereo groups and the chiral flag go into RDKit with the molecule · services/chem/convert.py, services/chem/derive.py
79. A molfile chiral flag of 0 reads as absolute · services/chem/convert.py from_mol
80. The stereo report, and the stereo the engine does not perceive · services/chem/stereo.py report, services/chem/perceive.py
81. Wedges are placed by RDKit for the configuration wanted · services/chem/stereo.py rewedge
82. The abbreviation library is data, with the person's file on top · services/chem/abbrev.py
83. Contract and expand keep atom ids · services/chem/superatom.py, routers/analysis.py _ids_of
84. Explicit hydrogens go into the widest gaps and keep the configuration · services/chem/hydrogens.py
85. A query is one RDKit query molecule built from SMARTS primitives · services/chem/query.py query_mol
86. SMARTS in and out · services/chem/query.py to_smarts, from_smarts
87. Substructure hits come back as ids · services/chem/search.py
88. FormChem writes V3000 query molfiles and reads R-group blocks itself · services/chem/v3000.py
89. Markush enumeration and the attachment fallback order · services/chem/markush.py
90. Every property names its method · services/chem/props.py
91. The structure check has codes, severities and named fixes · services/chem/check.py
92. Metal cations are not valence errors · services/chem/perceive.py _valence
93. Query atoms and bare stars are generics, not unknown labels · services/chem/convert.py _query_label, services/chem/v3000.py
94. The isotope pattern is a convolution merged at 0.01 Da · services/chem/isotopes.py
95. The analysis router: a fragment or a document in, one transaction out · routers/analysis.py, app/main.py
96. Four analysis tools on the MCP server · routers/mcp.py
97. build_app names package.json when the Tauri CLI is missing · build_app
98. build_app bundles the template library when it freezes the engine · build_app
99. The macOS engine is a flattened one-folder, unpacked once at install · setup/freeze_backend, setup/lib.sh, build_app
100. The dev, check and clean scripts know the engine folder · setup/desktop_dev, setup/desktop_check, setup/clean
101. Nothing in the engine's own start was deferred · formchem_engine.py, app/main.py
102. A 2D layout gets a score for crowding, crossings and labels · services/chem/layout_score.py
103. Several layout candidates, CoordGen first among equals · services/chem/layout.py depict
104. Crowded substituents swing on their hinge bond · services/chem/layout_refine.py
105. Clean Up picks the candidate nearest the drawing · services/chem/layout.py clean
106. One table of formats drives menus, warnings and reports · services/chem/formats.py
107. Report items share one shape everywhere · services/chem/report.py
108. One writer per format, with a report of what was left out · services/chem/writers.py
109. CDXML and CDX go through Indigo's document JSON · services/chem/cdxio.py
110. RD files and CML are FormChem's own readers and writers · services/chem/rdfio.py, services/chem/cml.py
111. The readers keep annotations and every reaction step · services/chem/io.py, services/importers.py
112. What the round-trip corpus found and fixed · services/chem/cdxio.py, query.py, io.py, scheme.py
113. The export and format routes · routers/documents.py, routers/chem.py
114. One stream reader for batch work · services/chem/stream.py
115. The file write route trusts the window key and an extension list · routers/files.py
116. The engine reads the drawing kept inside pictures · services/embedded_source.py, services/store.py
117. fontTools subsets and outlines the label fonts · services/pictures/fonts.py, requirements.txt
118. The export SVG becomes a display list · services/pictures/svgdraw.py
119. FormChem writes its own PDF · services/pictures/pdf.py
120. And its own EPS · services/pictures/eps.py
121. The pictures router · routers/pictures.py, app/main.py
122. Standardise is one pipeline in a fixed order · services/chem/standardise.py run
123. Standardised structures are written back as one transaction · services/chem/standardise.py _fragment_ops
124. The standardise route · routers/analysis.py standardise_steps, standardise_structures
125. The engine draws in the journal style for the command line · services/chem/depict.py
126. Properties run on a molecule as well as a fragment · services/chem/props.py measure
127. Batch runners and the record adapter · services/batch.py, services/chem/records.py
128. The command line · app/cli.py, setup/convert, formchem, formchem.bat
129. The engine takes quick command state and lets the window decide · routers/commands.py state, execute
130. Preferences, model and guide additions of 0.7.0 · routers/system.py PREF_SHAPES, services/model.py Grid, routers/mcp.py GUIDE
131. The i18n scanner reads template placeholders and t() wrappers · setup/i18n_tool.py
132. Import reads a file for insertion without opening it · routers/documents.py import_for_insert, services/importers.py read_for_insert
133. Every agent write answers with the structure and a picture · services/agent_out.py write_result
134. render asks the window, which draws what the person sees · services/agent_out.py render_image, services/bridge.py READ_ONLY
135. Without a window the engine draws the structures · services/agent_out.py engine_picture
136. Which drawing a tool acts on · routers/mcp.py _doc_id, _show, _edit_doc
137. New things go into free space, never after an arrow · services/agent_out.py free_spot, services/agent_draw.py _where
138. Drawing from text is one set of ops through the Insert Reaction path · services/agent_draw.py, routers/mcp.py _draw
139. get_structure writes V3000 only when the structure needs it · services/agent_out.py full_structures
140. validate and compute_properties are the spec's names for the 0.6.0 tools · routers/mcp.py _same_as
141. convert and batch_convert run the command line's own runners · services/agent_convert.py, services/batch.py
142. Save and close never lose the person's work · routers/mcp.py t_save_document, t_close_document
143. Every writing tool goes through the consent gate · routers/mcp.py MUTATING, _mutating
144. The edit tools are pure builders · services/agent_edits.py, routers/mcp.py _edit
145. add_atom picks the freest direction · services/agent_edits.py add_atom, free_angle
146. add_bond sets an existing bond and merges fragments with care · services/agent_edits.py add_bond
147. set_stereo rewrites wedges for R and S and mirrors for E and Z · services/agent_edits.py set_stereo
148. replace_substructure matches like search and is checked against RDKit · services/agent_edits.py replace_substructure
149. move, scale and align run in the engine · services/agent_edits.py move, scale, align, map_ops
150. clean_layout, delete, add_arrow, add_text and add_reaction · services/agent_edits.py
151. One call log, hooked where every call passes · services/agent_log.py, routers/mcp.py call_tool
152. A call owns its transactions through a context variable and a 1.5 s window · services/agent_log.py _owner
153. The store tells services about every change, undo and redo · services/store.py AFTER_CHANGE, services/agent_log.py after_change
154. The call log on disk · services/agent_log.py _persist, _rotate
155. The agent activity routes · routers/agent_activity.py
156. Stop refuses an agent by name and withdraws Always allow · services/consent.py stop, routers/mcp.py call_tool
157. The agent token lives in the data folder · core/agent_token.py
158. HTTP MCP needs the token; the stdio relay and the cli send it · routers/mcp.py _authorised, setup/mcp_stdio.py, setup/catalogue.py
159. agents install writes the token, agents token prints it · setup/agents.py
160. The instructions, guide and get_context of 0.8.0 · routers/mcp.py INSTRUCTIONS, GUIDE, t_get_context
161. A lone hydrogen gets real coordinates · services/chem/layout.py _candidates
162. A lone atom's box covers its hydrogens on the side they are written · services/chem/geometry.py fragment_box
163. Formula text in an arrow's band is conditions · services/chem/reactions.py infer_step, docs/FORMAT.md
164. Settings are written under one lock · core/config.py write_settings
165. Names go through a pluggable engine · services/names/base.py NameEngine, services/names/__init__.py register, engine
166. The offline engine: dictionary, then refusals, then the parser · services/names/offline.py OfflineEngine
167. The dictionary is FormChem's own, with stored InChIKeys · services/names/dictionary.py, data/names/
168. What an unprefixed biochemical name means · data/names/amino-acids.json, biochemistry.json, drugs.json
169. The parser backtracks with a memo and a step budget · services/names/parser.py Parser, TooHard
170. Readings are ranked, and an assumption costs confidence · services/names/offline.py, services/names/build.py _ambiguous
171. The builder works on kekulized fragments and checks valence · services/names/build.py build, apply_prefixes
172. Ring parents are SMILES in IUPAC numbering · services/names/rings.py Ring, template
173. Stereo descriptors are set, then checked with the CIP labeller · services/names/stereo.py apply, labels
174. The namer refuses rather than guesses, and only round trips are shown · services/names/namer.py Namer, Unsupported
175. The names routes · routers/names.py to_structure, to_name, insert_name, name_mol, engines
176. NMR prediction is a chain of predictors; the first answer per site wins · services/nmr/base.py Registry, services/nmr/predict.py
177. The environment is built once per fragment · services/nmr/environment.py build, Environment
178. 13C by increments · services/nmr/carbon.py, services/nmr/groups.py classify
179. 1H by increments, alkene sides from the drawing · services/nmr/proton.py IncrementProton, _side
180. First-order couplings and their labels · services/nmr/coupling.py partners, multiplicity
181. Confidence and uncertainty per atom, and the warnings · services/nmr/predict.py _worst, _notes
182. Simulated spectra are area-normalised Lorentzians on a dense grid · services/nmr/simulate.py
183. Accuracy is measured on a holdout set · services/nmr/accuracy.py, services/nmr/reference.py
184. A predicted spectrum stores links, never points · services/nmr/document.py spectrum_ops, annotations
185. Placement keeps label room and stays on the page · services/nmr/document.py place, LABEL_ROOM_BONDS
186. Refresh rewrites the links; nothing refreshes by itself · services/nmr/document.py refresh_ops, routers/nmr.py
187. The predicted source hook · services/nmr/source.py hook, register; services/spectra/source.py
188. The NMR routes · routers/nmr.py predict_route, predict_spectrum, refresh_spectrum, predictors
189. One tokenizer for every JCAMP-DX compression form · services/spectra/asdf.py, ldr.py, tables.py
190. The reader checks, repairs and reports · services/spectra/tables.py, issues.py, jcamp.py finish
191. NTUPLES, LINK and what is not drawn · services/spectra/ntuples.py, jcamp.py _walk
192. Techniques, units and directions · services/spectra/technique.py
193. A spectrum file opens as a drawing and stays byte for byte · services/spectra/document.py, importers.py, store.py, package.py
194. The data route decimates and the parse is cached · services/spectra/display.py, source.py, routers/spectra.py _data
195. Peaks, integrals and baselines · services/spectra/measure.py, routers/spectra.py peak_ops, integral_ops
196. Exports re-read clean · services/spectra/export.py
197. The ten agent tools of 0.9.0 · routers/mcp.py
198. numpy is pinned, and FormChem's own data is described · requirements.txt, requirements_macos.txt, NOTICE.md
199. 3D is one package with fixed defaults · services/three_d/__init__.py ThreeDError, METHODS, SEED, method_of
200. Atoms are named by fragment id, hydrogens by index · services/three_d/molecule.py prepare, Model, _labels
201. Abbreviations are expanded for 3D and kept under expanded · services/three_d/molecule.py positions, record
202. MMFF94 first, UFF with a reason · services/three_d/forcefield.py setup, Field, fallback_warning
203. Converged means the RMS gradient · services/three_d/forcefield.py run, rms_gradient, minimise.py
204. Build keeps the drawn stereo and checks it from 3D · services/three_d/build.py, verify.py stereo
205. Clashes are heavy pairs more than two bonds apart · services/three_d/verify.py clashes, CLASH_SCALE
206. Conformers: pruned by heavy-atom RMSD, kept in a window, weighted by Boltzmann · services/three_d/conformers.py
207. The scan restarts every angle from one geometry · services/three_d/scan.py run, chain, _constrained
208. Measurements and partial charges · services/three_d/measure.py measure, charges, ESP_LABEL
209. 3D export writes every hydrogen and an atom map · services/three_d/export.py write, atom_map
210. Stale conformers are dropped inside apply · services/three_d/stale.py, services/store.py apply_now
211. Routes snapshot, compute in a thread, then check the graph · routers/three_d.py _snapshot, _run, _unchanged, commit
212. FormChem reads PDB and mmCIF itself · services/three_d/structure.py, pdb.py, mmcif.py
213. The summary sorts residues and picks the primary ligand · services/three_d/structure.py summary, primary
214. Ligand bond orders: a template first, then perception · services/three_d/ligand.py TEMPLATES, bond_orders, extract
215. 3D SD and MOL records keep their coordinates · services/three_d/molfile3d.py, document.py mdl_with_conformers
216. A structure file becomes a model3d over its kept bytes · services/three_d/readers.py, routers/three_d.py open_bytes
217. PDB and mmCIF through Open and Import · services/three_d/document.py, services/importers.py MODELS_3D
218. The media route takes structure files · services/store.py _structure_file, add_media; services/package.py
219. Agent calls commit 3D changes under their own name · routers/three_d.py AgentCall, _agent
220. The eight agent tools of 0.10.0 · routers/mcp.py
221. The notices read nested npm packages by their lock path · setup/notices.py
222. Engine 3D texts the window shows are keys; some stay agent text · setup/i18n_tool.py NOT_TEXT, part15
223. A database is one SQLite file with a DELETE journal · services/database/schema.py
224. One transaction per write, reads under the same lock · services/database/store.py writing, reading, next_number
225. A lock file beside the database, read-only for the second engine · services/database/store.py _take_lock, _alive
226. Chemistry columns come only from register_values · services/database/chem.py
227. Computed fields are the analysis panel's descriptors · services/database/computed.py DESCRIPTORS
228. Fields, typed values and the readable records view · services/database/fields.py
229. Forms on a 600 point grid, generated ones follow the fields · services/database/forms.py
230. Duplicates follow the rules; numbers never come back · services/database/records.py
231. Thumbnails are drawn once and inked when served · services/database/thumbs.py
232. Records and entries share one attachments table · services/database/attachments.py
233. Jobs live in memory on worker threads · services/database/jobs.py
234. Import streams, commits in batches and never stops on a record · services/database/imports.py
235. Export round-trips the fields; downloads are served once · services/database/exports.py, uploads.py
236. One normaliser for every query, and names from the query · services/database/query.py
237. The screening cache and its freshness gate · services/database/search.py Screen, _gate, advance
238. Substructure: numpy screen, then a SubstructLibrary · services/database/search.py _substructure
239. Similarity from popcounts, exact on the chosen key · services/database/search.py _similarity, _exact
240. Queries are masks, cheap terms first · services/database/search.py _evaluate
241. Hit lists in one transaction; temp tables when read-only · services/database/hitlists.py
242. Saved queries and plot points · services/database/saved.py, plot.py
243. The database routes are thin; a duplicate is a 409 with its rows · routers/databases.py, db_search.py
244. Database reads need the window key; pictures take a view key · core/window_key.py VIEW, require_view
245. Browser windows upload, adopt and download · services/database/uploads.py adopt, exports.py download
246. library.json keeps the databases list · services/library.py remember_database, databases
247. ./formchem db · services/database/dbcli.py, cli.py
248. The nine database tools · services/agent_db.py; routers/mcp.py AGENT_MODULES
249. The entry hash covers eleven keys · services/notebook/content.py
250. Signing, and the version kept when a signed entry changes · services/notebook/entries.py sign, after_change
251. Entry search, schemes and stoichiometry · services/notebook/entries.py listing; scheme.py
252. Products link entries to records · services/notebook/products.py
253. Entries export as HTML or JSON · services/notebook/export.py, markup.py
254. The notebook routes and its two tools · routers/notebook.py; services/agent_notebook.py
255. The icon set is sized from the owner's masters · assets/icon_src/build.py
256. The Library folder is its own, written atomically with the index last · services/live_structures.py folder, write_index
257. One item per structure and kind; recent is capped by use · services/live_structures.py add, prune
258. Items are described by the analysis services; the engine draws pictures without a window · services/live_structures.py describe, engine_pictures
259. A live drawing is an ordinary drawing plus a link · services/live_structures.py open_live, save_live, LINKS
260. An object from another computer keeps its id and the higher rev · services/live_structures.py adopt
261. edit-live posts to the running engine with the agent token · services/live_structures.py edit_live; app/cli.py
262. The agent token writes to /api/structures and nothing else · core/window_key.py AGENT_WRITES; routers/structures.py
263. The file watch polls once a second and knows FormChem's own saves · services/file_watch.py
264. The structure description runs FormChem's own groups and ring names · services/describe.py; routers/describe.py
265. HELM monomers are FormChem's own data, checked when they load · data/helm_monomers.json; services/helm/monomers.py
266. The HELM reader refuses with the character where it stopped · services/helm/parser.py
267. Monomers are joined by zipping attachment points · services/helm/assemble.py
268. Writing HELM cuts known bonds and is offered only when it reads back · services/helm/writer.py; helm/__init__.py from_mol
269. The HELM routes answer a syntax error as data · routers/helm.py
270. xtb and CREST are found where the person put them, never shipped · services/xtb/discovery.py
271. Inputs keep the 3D label order and check the electrons · services/xtb/inputs.py
272. A program runs in its own process group with its log in a file · services/xtb/runner.py
273. One job at a time; a folder is kept only when a job fails · services/xtb/jobs.py
274. Results go back as one 3D transaction with a program record · services/xtb/writeback.py; routers/xtb.py _applier
275. The xtb routes and the three settings keys · routers/xtb.py; services/xtb/discovery.py save
276. The six agent tools join AGENT_MODULES · services/agent_library.py, agent_helm.py, agent_xtb.py; routers/mcp.py
277. The deep link plugin and the formai scheme · src-tauri/Cargo.toml, src/main.rs, tauri.conf.json
278. The notices cover the deep link crates · NOTICE.md, THIRD-PARTY-NOTICES.txt
279. The frozen engine carries the whole data folder at app/data · build_app, setup/freeze_backend, freeze_backend.bat
280. Demo drawings are engine data, read relative to the services folder · services/demos.py DATA_DIR, catalogue
281. A demo opens as a fresh, unsaved copy · services/demos.py copy_of, open_copy
282. The engine draws its own demo previews · services/demos.py thumbnail
283. The demo routes · routers/demos.py
284. The demo drawings were baked from the 0.12.0 engine · data/demos/
285. The desktop check names the files the bundles need · setup/desktop_check, desktop_check.bat
286. Document icons come from the same masters · assets/icon_src/build.py document_icon, icns
287. The Flatpak exports the file types under the app id · src-tauri/flatpak/
288. The template library holds whole molecules, each with its InChIKey · data/templates/*.json, services/templates.py
289. Projections and bridged rings keep their drawn coordinates · data/templates/ (Haworth, Fischer, CXSMILES coordinates)
290. Glassware is its own catalogue · services/templates.py glassware_catalogue; routers/templates.py
291. CIAAW 2024 weights with the year in the method · data/atomic_weights.json, services/chem/mass.py
292. A fused aromatic ring counts when its atoms are aromatic · services/chem/perceive.py aromatic_rings
293. Query structures get no plain SMILES · services/chem/ids.py query_refusal; io.export; routers/chem.py
294. The hypervalent issue carries its fix · services/chem/check.py hypervalent_fix
295. Seven adducts, 0.01 percent pruning and a resolution · services/chem/isotopes.py; routers/analysis.py _resolution
296. Ghose ranges with Crippen standing in for ALOGP · services/chem/props.py GHOSE
297. Axial chirality from the drawn wedge · services/chem/perceive.py axes, _axial, _branch_key
298. Enhanced InChI, aromaticity models and fragments are engine routes · ids.inchi_enhanced, perceive.in_model, mass.fragments
299. Polymer formulas from brackets reach derived data · services/chem/ids.py bracket_formulas; derive.py polymer_brackets
300. The condensed label grammar · services/chem/condensed.py parse, empirical
301. The library, then the grammar; user entries written atomically · services/chem/abbrev.py, abbrev_data.py
302. Label bonds go to their attachment points in order · services/chem/convert.py to_mol
303. Abbreviation routes and tools · routers/analysis.py; services/agent_abbrev.py
304. One spacing algorithm for the window and agents · services/chem/scheme.py space_reaction, stretch_ops
305. Footnotes and wrapping · services/chem/scheme.py footnote_ops, space_reaction wrap
306. Conditions start at the arrow tail; no plus at a row start · services/chem/scheme.py layout_steps
307. The density table is typed handbook values matched by InChIKey · data/densities.json; services/chem/stoich.py
308. IR bands and EI fragments are rule tables · services/spectra/ir_bands.py, ms_fragments.py
309. Energy terms by switching one term on at a time · services/three_d/terms.py breakdown
310. The dihedral sign follows IUPAC · services/three_d/measure.py dihedral
311. Minimise only, fixed and constrained · services/three_d/minimise.py
312. Hydrogens rebuilt around fixed heavy atoms · services/three_d/rectify.py
313. Conformers in chunks so they can be cancelled · services/three_d/conformers.py JOBS
314. Surfaces by dots and grids · services/three_d/surface.py
315. Bond rotation moves the smaller side · services/three_d/rotate.py
316. Crystal packing per connected piece · services/three_d/crystal.py
317. Altlocs, assemblies and a download that asks first · services/three_d/variants.py, fetch.py
318. The 3D agent tools and the element route · services/three_d/agent.py; routers/three_d.py
319. Four engine functions become typed tools · services/agent_standardise.py, agent_balance.py, agent_isotopes.py, agent_helm_out.py
320. One decoder for every text file · services/chem/io.py _decode
321. FASTA becomes HELM, then atoms · services/chem/io.py _read_fasta
322. Abbreviations as superatom Sgroups · services/chem/io.py _superatom_groups, _contract_superatoms
323. SVG outlines and PDF/A-2b · services/pictures/svgout.py, pdf.py write_pdfa; routers/pictures.py
324. CDXML styling is added after Indigo · services/chem/cdxio.py _restyle
325. The undo history has a size cap too · services/store.py HISTORY_BYTES, _trim_history
326. Agent steps and undoing back to one · services/store.py apply_now, agent_steps, undo_agent_since; routers/undo_history.py
327. The undo journal lives in the saved copy only · services/store.py _journal, _take_journal
328. Page and object tools for agents · services/agent_pages.py
329. Phase 14 joins AGENT_MODULES · routers/mcp.py; setup/agents.py tools_data
330. Notes that are information, and plain job sentences · services/chem/report.py SEVERITY; services/xtb/jobs.py

## 1. Ports and the data folder are FormChem's own · _v0.1.0 (app/core/config.py)

The window is 5220, the preview 5221, the engine 8220, and the desktop shell prefers 8221 (`DESKTOP_PORT_PREFER`). Only `FORMCHEM_` environment names are read. formdeck also reads the old `FORMSLD_` names and renames an older data folder at start; FormChem has no earlier name, so that code is gone rather than carried as dead weight. The data folder is `~/formchem` or `FORMCHEM_DATA_DIR`. A small `port()` helper reads the port once so the engine and the dev scripts agree. Deck folders, the fonts folder and `MAX_DECK_BYTES` were deck logic and are not here.

## 2. The settings store stays in config.py · _v0.1.0 (app/core/config.py stored_settings, read_settings, write_settings; routers/system.py SETTINGS_KEYS)

formdeck keeps the settings file helpers in config.py and has no separate settings module, so FormChem does the same and phase 2 adds keys without moving code. The POST route only keeps keys listed in `SETTINGS_KEYS`, so a new setting must be added there (and to `seal.sealed` or `seal.LATER` if it holds a secret). `UI_KEY` matches `formchem.` and `formchem_` prefixes plus the shared `nodemode_ui_settings`, which stays as is so every Form app follows one theme.

## 3. LocalGuard and the window key are kept whole · _v0.1.0 (app/core/local_guard.py, window_key.py, seal.py, main.py)

These files are copied from formdeck with only names changed: header `x-formchem-window-key`, env `FORMCHEM_WINDOW_KEY_STDOUT`, stdout line `formchem-window-key: `, keychain service "FormChem" and account "settings-seal". Middleware order is WindowKeyGuard, CORS, then LocalGuard outermost, as in formdeck, so a request from another site or another host is refused before anything else sees it. `EXTENSION_FILES` and the `/mcp` entry in OPEN are kept even though no extension or MCP router exists yet, so the phase 2 routers work without touching the guard. Checked by hand: a foreign Host, a foreign Origin and a cross-site fetch all return 403; the window origin passes.

## 4. One hub for clients, agents and window tools · _v0.1.0 (services/hub.py HUB, services/bridge.py)

formdeck holds its live clients inside the deck STORE. FormChem has no documents yet, so a new `HUB` keeps `clients`, `agents`, `agent_keys`, `seen_agent`, `agent_names`, `broadcast(doc, ...)` and `broadcast_all`. `Client.decks` became `Client.docs`. When the phase 3 document store arrives it should import `HUB` and not keep a second client table, otherwise the MCP agent and the window disagree about who is connected. `bridge.window_call(name, args, doc=None, timeout=60)` is formdeck's bridge on top of `HUB`; `READ_ONLY` is an empty frozenset until window tools exist.

## 5. The live socket takes handlers and leavers · _v0.1.0 (routers/live.py HANDLERS, LEAVERS)

Share guests, snapshots, presence, the show and audience questions are deck features and are removed. What stays is the ticket plus local Origin check, `hello`, `ping`, `away`, `toolResult`, and the window-gone cleanup on disconnect. Instead of editing `handle()` for every later message type, a module registers `HANDLERS[type] = async fn(client, msg)` and `LEAVERS.append(async fn(client))`. `hello` now also clears `away`, because the presence message that did that in formdeck no longer exists.

## 6. /api/version and /capabilities report the chemistry libraries · _v0.1.0 (routers/system.py, formchem_engine.py MODULES)

`/api/version` adds `rdkit` and `indigo` from each module's `__version__`, cached, and null when a library is missing, so the window can say plainly that a feature is unavailable. `/capabilities` reports the same two instead of formdeck's deck file libraries. The frozen engine's `--selfcheck` lists fastapi, uvicorn, keyring, rdkit and indigo in `MODULES`; keyring has no `__version__` and prints "ok", as formdeck does. RDKit reports its own zero-padded month, so the pin 2025.9.3 prints as 2025.09.3.

## 7. RDKit is pinned to 2025.9.3 · _v0.1.0 (requirements.txt, requirements_macos.txt)

The newest RDKit at the time was 2026.9.3, but no release after 2025.9.3 ships a cp312 wheel for macOS x86_64: 2025.9.4 through 2026.9.3 cover only macOS arm64, Linux and Windows. 2025.9.3 is the newest release with cp312 wheels for macOS arm64, macOS x86_64, Windows amd64 and Linux x86_64, checked with the PyPI JSON API and `pip download --only-binary=:all:` for each platform. The choice keeps Intel Macs working. The owner can move to 2026.9.3 and drop Intel Macs, or build RDKit for Intel; that is a decision for later.

## 8. Indigo is pinned to 1.49.0 · _v0.1.0 (requirements.txt)

`epam.indigo` 1.49.0 is the newest and ships py3-none wheels with native libraries for macOS arm64, macOS x86_64, Windows amd64 and Linux x86_64, so all four targets are covered with no source build. The import name is `indigo`, not `epam.indigo`; `indigo.__version__` is "1.49.0". It is Apache-2.0, RDKit is BSD-3-Clause, and both go into NOTICE.md.

## 9. Deck-only libraries are not carried · _v0.1.0 (requirements.txt)

pillow, lxml, python-pptx, python-docx, openpyxl, pypdfium2, pdfplumber, reportlab, pypdf, latex2mathml, fonttools and brotli were deck work and are dropped. What remains is fastapi 0.141.1, uvicorn[standard] 0.53.0, python-multipart 0.0.32, httpx 0.28.1, keyring 25.7.0, ptyprocess 0.7.0 off Windows and pywinpty 3.0.5 on Windows (kept for the phase 2 terminal), plus the two chemistry libraries. A later change that needs one of the dropped libraries adds it back with formdeck's exact version, so the family stays on one pin. `requirements_desktop.txt` keeps pyinstaller 6.22.3, unpinned on macOS as formdeck does.

## 10. How a router joins the engine · _v0.1.0 (app/main.py)

Two routers are mounted: `system` under `/api` and `live` as is. A new router adds its name to the one alphabetical import line from `app.routers`, then an `include_router` after the existing two, in formdeck's form (full paths for terminal, extensions and mcp, `prefix="/api"` for relative ones). Start and stop work goes into `lifespan`: after `_write_discovery()` before `yield`, and before `_clear_discovery()` after it. Modules that must exist in the frozen engine are added to `MODULES` in `formchem_engine.py`. Unported on purpose: core/files.py (atomic writes, needed by the phase 3 document store) and the deck routers and services.

## 11. One dispatcher, dev is an alias of boot · _v0.1.0 (formchem, formchem.bat, setup/lib.sh)

`./formchem <command>` is formdeck's dispatcher with pdf-check, build-deck and templates removed. `dev` is an alias of `boot` because people type both. The shell helpers in `lib.sh` were renamed from `fd_*` to `fc_*` and export `FORMCHEM_ROOT`. The legacy `FORMSLD_` aliasing in lib.sh and the .bat is gone with the old name. `desktop check` now exists in the .bat too through `setup/desktop_check.bat`, a cmd subset of the bash check (rustc and cargo agree, Rust environment warnings, Tauri CLI readable).

## 12. install --lite and the optional requirements file · _v0.1.0 (backend/oc_install, backend/oc_install.bat, setup/install_all)

formdeck passes `--lite` but nothing reads it. Here `oc_install` installs `requirements_optional.txt` when that file exists unless `--lite` is given, so the flag is real the day an optional file appears and harmless until then. On macOS, `oc_install` falls back to `requirements.txt` when `requirements_macos.txt` is missing, and `install_desktop` and `build_app` do the same for the desktop file.

## 13. The freeze collects RDKit and Indigo whole · _v0.1.0 (setup/freeze_backend, setup/freeze_backend.bat, build_app)

PyInstaller is run with `--collect-all rdkit --collect-all indigo`. RDKit has data files and Indigo loads a native library from `indigo/lib` that static analysis does not see, so a plain import scan would ship an engine that fails at first use. formdeck's addins, odp preset and pptx collects are deck work and are gone. The freeze refuses to run without THIRD-PARTY-NOTICES.txt because it is bundled with `--add-data`; formdeck's build_app forgot to bundle it, FormChem's does not. Not run in this phase, so `--collect-all indigo` finding its native library is unverified.

## 14. build_app logs everything and tolerates a missing lockfile · _v0.1.0 (build_app, setup/desktop_check)

The whole run is teed to `build_app.log` with `exec > >(tee ...)` after argument parsing, so `--help` and bad options do not write a log. `--bundles` requires a value. When `src-tauri/Cargo.lock` does not exist yet, the CLI and crate version check is skipped with a message and does not fail; `desktop_check` uses `awk ... || true` for the same reason under `set -e`. npm uses `npm ci` when a lockfile exists and `npm install` otherwise. `setup/desktop_build` execs `./build_app`, so `./formchem desktop build --config <file>` works for formcompiler's contract mode.

## 15. Windows twins for every script · _v0.1.0 (build_app.bat, setup/desktop_build.bat, setup/doctor.bat, setup/clean.bat)

`build_app.bat` takes the bash options (`--debug --bundles --config --target --clean --reinstall --yes`, plus `--open`). Each step's command is written to a temp .cmd and run through PowerShell `Tee-Object -Append` into build_app.log, which avoids cmd quoting of `--config "path"` inside a PowerShell argument; without PowerShell it falls back to plain `call`. `--reinstall` deletes `backend\venv` and `frontend\node_modules` first, `--yes` installs Rust with `winget install Rustlang.Rustup`, and relative `--config` paths resolve against `FORMCHEM_CALLER_DIR`. Inline JSON for `--config` is not supported under cmd; formcompiler passes a file. `setup/desktop_build.bat` forwards every argument to `tauri build`. None of the .bat files were run here (no Windows machine), so the PowerShell tee and the desktop_check parsing are unverified.

## 16. The notices generator reads installed packages · _v0.1.0 (setup/notices.py, setup/notices_crates.py)

THIRD-PARTY-NOTICES.txt is generated from what is installed: Python packages in the venv, npm packages in node_modules and crates in the cargo registry. Python roots are `requirements.txt`, `requirements_macos.txt` and `requirements_optional.txt` (each only if it exists); lines starting with `-` are skipped, because formdeck read `-r` as a package name. The bootloader entry comes from the pyinstaller pin in `requirements_desktop.txt`. Fonts are read only when `frontend/public/fonts/full/<family>/OFL.txt` exists. A missing package-lock.json or Cargo.lock counts as none. `ROOT_CRATE` is `formchem`, so the src-tauri package name must stay `formchem`. `setup/licence_texts/` is not copied: crates that publish no licence file get the note that the published crate carries none, and `--check` does not fail on that.

## 17. i18n_tool paths and the do-not-translate list · _v0.1.0 (setup/i18n_tool.py)

Keys live in `frontend/src/i18n/keys` and locales in `frontend/src/i18n/locales`; the scan skips the `i18n`, `data` and `dock` folders and filters on the `fc-` class prefix. The do-not-translate list keeps formdeck's two code fragments and the Tauri menu ids, and adds `Antigravity`, `Apache License 2.0`, `Apache-2.0` and the four required strings (the copyright line with its dot, the Apache-2.0 copyright string, "by nodemode.ai" and "FormChem"). formdeck's demo deck titles are dropped. If the keys or locales folders are missing, the tool sees no languages, so `check` with no strings passes.

## 18. The command catalogue client and the Claude launcher · _v0.1.0 (setup/catalogue.py, setup/claude_launch.py, setup/line_counts.py)

`catalogue.py` uses formdeck's endpoints (`GET /api/commands`, `GET /api/commands/{id}`, `GET /api/extensions/agent`, and MCP `POST /mcp` tools `run_command` and `extension_command`) under the client name `formchem-cli`, reading `FORMCHEM_URL` and `FORMCHEM_PORT` (default 8220). `claude_launch.py` uses the family agent finder in `backend/app/services/agent_lookup.py` when it exists and otherwise `FORMCHEM_CLAUDE_BIN` or `claude` on PATH; its MCP server name is `formchem` with allowed tools `mcp__formchem`. `line_counts.py --check` passes when README.md is missing or has no product-code line, and counts a folder that does not exist as 0, so the check works before the code exists.

## 19. Settings keys have shapes · _v0.2.0 (routers/system.py PREF_SHAPES, SETTINGS_KEYS, _shaped)

Preferences added 22 engine keys, and `PREF_SHAPES` lists each with its type. `SETTINGS_KEYS` is the old set plus every key in `PREF_SHAPES`, and `_shaped()` runs on write: a value of the wrong type or an unknown enum value is dropped, numbers are clamped to the range, ints are rounded and floats are rounded to 2 places. `autosave`, already a key, is now dropped unless it is a bool. A bad value is therefore ignored rather than stored, so a later phase can read a key without checking it again. The keys, with ranges: autosave (bool) and autosaveInterval (10 to 3600 s); drawStyle (journal1996, journalCompact, presentation, largePrint), bondLength (4 to 72 pt), lineWidth (0.1 to 8), boldWidth (0.5 to 16), labelSize (4 to 48), colorAtoms, carbonLabels (none, terminal, all); valenceWarnings, implicitHydrogens, stereoLabels, aromaticStyle (alternating, circle), expandAbbreviations; display3d (stick, ballStick, spaceFill, wire), forceField (MMFF94, UFF), quality3d (draft, standard, high); exportDpi (72 to 2400), embedEditable, transparentBackground; lookupNames, checkUpdates and fetchTools, which default to false because FormChem sends nothing unless the person turns something on. Only `checkUpdates` is used in 0.2.0; the rest are read by later phases through `config.read_settings()`. `agentsAllowed`, `agentsBlocked` and the agent program paths stay sealed and are written by the window only.

## 20. The library service owns library.json · _v0.2.0 (services/library.py, routers/library.py)

Home's lists come from `library.json` in the data folder: `{recent, templates, databases, trash, updated}`. A recent entry is a path string or `{path, name?, opened?}`, and it is refreshed from disk on every read: the name falls back to the file name, `modified` and `size` come from `stat`, and `exists: false` marks a missing file, which the card shows as "File not found". Unknown entries are skipped on read and dropped on the next write. Writes go to a unique temp file in the data folder, are fsynced and then renamed with `os.replace`, under a module RLock, so a crash leaves the old file whole. `item_id(path)` is the first 12 hex digits of the SHA-1 of the expanded path, so a card keeps its id across runs. `remember(path, name=None)` puts a path first, deduplicated, capped at `RECENT_CAP = 50`; phase 3 calls it on open and save. Routes: GET /api/library, GET /api/library/recent, and POST /api/library/forget with `{ids?, paths?, all?}` (422 when nothing is named). GETs pass the window key guard as reads; forget needs the key, which the window's patched fetch adds. Verified against a scratch data folder: only `library.json` is left behind, with no temp files.

## 21. The router list and the lifespan · _v0.2.0 (app/main.py)

Routers are included in this order: system (prefix /api), chat (prefix /api), library, commands, extensions, terminal, live, mcp. Only chat takes its prefix at include time; the others declare full paths. The path sets do not overlap, so the order is for reading only. `consent` is imported in main.py only so `live.HANDLERS["consentAnswer"]` exists before mcp imports it; importing `mcp` registers the `handoffs` handler too, so main.py must import it. The lifespan follows formdeck: before `yield`, after the discovery file is written, `claude_code.sweep()` and `terminals.bind(loop)`; after `yield`, `await chat_engine.stop_all()`, `terminals.close_all()`, `claude_code.revoke_all()` and then the discovery file is removed. So running chat turns, terminal children and in-app agent tokens all end with the engine. `/mcp` is in `window_key.OPEN`, so agents need no window key. `formchem_engine.py` MODULES was not extended: ptyprocess and httpx are optional there.

## 22. Terminal sessions are code execution · _v0.2.0 (services/terminal.py, routers/terminal.py)

A terminal runs the person's programs, so every route and the stream socket check a loopback Host, an Origin that is absent or local, and the window key (`require_local`). The service is formdeck's with three changes. `base_env` strips `FORMCHEM_INAPP_TOKEN`, `FORMCHEM_WINDOW_KEY` and `FORMCHEM_WINDOW_KEY_STDOUT` from the child's environment (clause 11 of the dock contract), and the in-app token is added back only to its own agent tab. The stream socket ignores input or resize for a terminal that closed in the meantime, where formdeck let a KeyError end the socket. The environment names are `FORMCHEM_TERMINAL`, `FORMCHEM_URL` and `FORMCHEM_MCP_URL`, and the engine URL comes from `config.port()`. Sessions use `ptyprocess` on macOS and Linux and `pywinpty` on Windows. Checked with a TestClient: 403 without the window key, 200 with it, a shell opens, typed input echoes through the socket and DELETE closes it. Windows and the frozen engine were not exercised.

## 23. The agent finder and program checks are vendored or ported whole · _v0.2.0 (services/agent_lookup.py, agent_programs.py, claude_code.py)

`agent_lookup.py` is formdeck's file copied byte for byte (SHA-256 313fcd40..., which is `LOOKUP_HASHES["1.1.0"]`); `setup/agents.py` checks it. `agent_programs.py` has `TOKEN_VAR` `FORMCHEM_INAPP_TOKEN`, the programs codex, cursor-agent and agy, the tab entry name `formchem_tab`, a 60 s status cache, and `ours()` recognises config written with either `formchem` or `formchem_tab`. `claude_code.py` reads the overrides `FORMCHEM_CLAUDE_BIN`, `FORMCHEM_CODEX_BIN`, `FORMCHEM_CURSOR_BIN` and `FORMCHEM_ANTIGRAVITY_BIN`, uses the in-app header `x-formchem-inapp` (`INAPP_HEADER`, `is_inapp`, `inapp_name`), names its MCP entry `formchem_tab` and gives Claude Code tabs `--allowedTools mcp__formchem_tab`. Its child exit event is `formchem_exit`, and `plain_prompt()` strips the "(The person has drawing ...)" suffix the chat adds. The note texts name `get_context`, `list_commands`, `run_command` and the formchem-harness skill, so the tool names in mcp.py must stay in step with them.

## 24. Consent is asked in the window and sealed in the engine · _v0.2.0 (services/consent.py)

When an outside agent asks to change something, `ask(agent_name, summary)` raises one question in a window and waits. `CONSENT_WAIT` is 120 s; answers are deny, once and always (`CONSENT_ALWAYS` is "all"); after a deny the same agent is refused for 120 s; one question runs at a time (a lock); and it retries while a window reloads. When the question is settled it sends `consentGone` with the reason answered, expired or dropped. Always is stored through `config.write_settings({"agentsAllowed": True})`, which seals it. Blocked (`agentsBlocked`) refuses at once; `agentsAllowed`, an in-app agent, or a window that said hello with `agents: true` passes at once. `refusal(agent_name, summary, inapp=False)` returns the sentence to give the agent (formdeck's wording) and `asked(tool_name, args)` builds the "what" summary. Importing the module registers `live.HANDLERS["consentAnswer"]`, so an answer from any window settles the question; the answer is raced against the window's tool reply and the first wins. Both paths were checked over a live socket: a `consentAnswer` of once allows without storing, and a tool reply of allow stores `agentsAllowed`. ask with no window open returns False.

## 25. Chat has four providers and no deck features · _v0.2.0 (routers/chat.py, services/chat/)

Providers are connected (an outside agent reads the chat through the inbox), claudecode (`claude -p --output-format stream-json --verbose --include-partial-messages`, as formdeck), anthropic, openai and ollama; keys exist only for anthropic and openai. formdeck's ideas.py, translate.py and the deck outline in the system prompt are left out as deck features. `services/chat/tools.py` looks `app.routers.mcp` up lazily and uses its `TOOLS`, `Agent` and `call_tool`; the names `chat_inbox` and `chat_reply` are filtered out for model providers (`CHAT_ONLY`). The six MCP tools of entry 27 do not include `chat_inbox` or `chat_reply`, so connected mode queues a message but an outside agent cannot read or answer it yet; the helpers it needs (`convo.wait_for_unread`, `engine.inbox_payload` with the key `doc`, `engine.mark_seen`, `engine.agent_reply`) exist and the tools are to be added to mcp.py. API providers chat without tools when `app.routers.mcp` has none. Real programs and endpoints were not run.

## 26. The extensions router and the vendored resolver · _v0.2.0 (routers/extensions.py, services/formext_host.py)

`formext_host.py` is formdeck's kit copied byte for byte (identical in formvis and formVFX) and never edited. The router carries its own `require_local` (loopback Host, an Origin that is absent or loopback or configured, then the window key), because formdeck imports it from its terminal router; behaviour is the same, and it can be swapped for the terminal router's later. The product is `formchem` and refusal texts say FormChem; the kit's own reasons use the lower case app name, for example "it needs formchem 0.2.0 or newer". `GET /api/extensions/stamp` (taken from formvis; formdeck lacks it) returns the two file times of `enabled.json` and `dev.json`, so the window polls two `stat` calls and fetches the list only when it changed. The agent endpoints keep formdeck's shape with the optional `deck` renamed `doc`. `LocalGuard` exempts GET and HEAD on `/api/extensions/files/` so sandboxed frames (origin `null`) can load their files. Checked with a scratch FormPortal root: a dev.json package lists ready, `minimum_app 0.2.0` is refused on 0.1.0, the entry file is served with the contract's CSP, `../manifest.json` is 404, `/fetch` is 403 without the key and for a non-public address, and `agent_command` with no window answers "No FormChem window is open".

## 27. The MCP server has six tools · _v0.2.0 (routers/mcp.py)

The tools are `get_context`, `list_commands`, `run_command`, `extensions_list`, `extension_command` and `handoff`. Read-only: get_context, list_commands, extensions_list. Approval gated: run_command, extension_command and handoff (`MUTATING` holds the first two, and handoff counts as changing when `state` is given, formdeck's rule). get_context says plainly that there are no documents and that drawing arrives in `DRAWING_FROM = "0.3.0"`, with `drawingTools: false` and `documents: []`. There are no `deck` or `doc` arguments because no documents exist. There are no prompts (formdeck's build-a-deck prompt is deck specific); the server advertises tools and resources, `prompts/list` answers an empty list, and the resource is `formchem://guide`. `_clip` uses the ellipsis character U+2026, as formdeck. The server name is `formchem` and its version is `config.VERSION`. Verified with a TestClient and a real uvicorn: initialize returns a session id, tools/list returns the six tools, cross-site Origin gets 403, GET /mcp 405 and DELETE /mcp 204. Through the wired app, `run_command shortcuts` raised the consent question, Allow once ran it in the window, and `run_command save` answered an error because save is off.

## 28. The approval gate fails closed · _v0.2.0 (routers/mcp.py _gate, _inapp)

An in-app agent (a Claude Code tab launched from the dock, trusted by `claude_code.is_inapp(header)`) skips the question; anyone else goes through `consent.ask`, imported lazily inside the gate. If `app.services.consent` cannot be imported the gate refuses, so a missing module can never open the door. When `ask` returns False the refusal sentence is chosen from `agentsBlocked`, `bridge.window_connected()`, or else "did not allow". The gate runs before argument validation, as in formdeck, so a malformed changing call may prompt once. If `claude_code` cannot be imported nobody counts as in-app. The extension tools are looked up lazily from `app.routers.extensions` and a missing module gives a sentence rather than a crash.

## 29. Handoffs live in memory · _v0.2.0 (routers/mcp.py HANDOFFS, live.HANDLERS["handoffs"])

A handoff (state working, ready or question, with a note, or clear) is kept in `HANDOFFS`, one per agent name, in memory: it belongs to one engine run and is not written to settings. A question needs a note. The engine broadcasts `{t: "handoff", agent, state, note, at}` to every client, and `{t: "agents", names}` when a new agent name initializes. A window sends `{t: "handoffs"}` after connecting and gets `{t: "handoffs", items}` newest first, so a window opened later still shows notes posted while none was open. Importing the router registers that handler, which is the second reason main.py must import `mcp`.

## 30. The command catalogue endpoints · _v0.2.0 (routers/commands.py)

formdeck's module without the deck argument, with `require_local` local to the module. The window posts its catalogue to `POST /api/commands/catalogue` as `{size, missing, commands}` and it is stored as `commands-catalogue.json` in the data folder. `GET /api/commands` and `GET /api/commands/{id}` serve it. New: `POST /api/commands/run` with `{id, params}` (declared before `POST /{cid}`), the `size()` and `unknown()` helpers, and a refusal with a sentence for a catalogue entry with `enabled: false`, which is how commands of later versions say "later". `./formchem cli list`, `describe`, `run` and `batch` use these routes and the MCP tools.

## 31. stdio relay, agents sync and the skill packs · _v0.2.0 (setup/mcp_stdio.py, setup/agents.py, .claude/skills, .agents/skills, agents/manifest.json)

`mcp_stdio.py` is formdeck's relay with FormChem names and port 8220. New: when `FORMCHEM_INAPP_TOKEN` is in the environment it is sent as `x-formchem-inapp` on every request, so a stdio client launched from a FormChem tab is trusted, and the token is removed from the environment of an engine the relay starts. `agents.py` differs from formdeck in four ways. `sync` mirrors only into the repo's `.agents/skills`, because formdeck's sync also wrote into the home folders and had to be cleaned up afterwards; `install` still copies to home, repo and caller targets. `sync` regenerates `.claude/skills/formchem-harness/references/tools.md` from `TOOLS` by reading mcp.py with `ast`, so plain `python3` works and the engine is never imported. `sync --dry-run` is an alias of `--check`. The dock module and agent finder checks pass when the file is absent and compare the hashes when present; `extensions.host_api` is read from `formext_host.py`. There are no legacy skill or server names. Skills: `formchem-harness` (with sub-skills session-and-connection, handoff and visual-qa) and `formchem-skillset` (sub-skills engine, window-shell, menus, dock, extensions, agents, desktop, release, clean-room). After any edit to `TOOLS` or a skill, run `./formchem agents sync` and commit the regenerated tools.md, `.agents/skills` and manifest. `sync --check` on the merged tree reports "agents: in step".

## 32. The notices check needs packaging · _v0.2.0 (setup/notices.py, .github/workflows/ci.yml)

The CI failure on the notices job was a missing `packaging` module, not a missing entry: the fallback for distributions not installed on the runner (pywinpty, pywin32-ctypes, pyinstaller) already existed. The job now installs `packaging` together with backend/requirements.txt, and `notices.py` exits 2 with a sentence instead of a traceback when it is missing. Checked in a fresh Python 3.12 venv with only the backend requirements: a traceback without packaging and "third-party notices cover everything that ships" with it. THIRD-PARTY-NOTICES.txt regenerates byte-identical, because phase 2 added no dependency (xterm was already listed).

## 33. The i18n scanner skips values that are not words · _v0.2.0 (setup/i18n_tool.py)

The scanner that finds new strings treated some code-like values as text, which put 25 junk keys into the first scan. It now skips rgba and color-mix values, `:not(` and attribute selectors, `fill="` and `stroke="` fragments, and `[tag]` console prefixes. With that, `frontend/src/i18n/keys/part01.json` holds the 509 real new strings, and `./formchem i18n check` reports only missing translations in the 25 other languages.

## 34. Desktop update commands refuse until a key exists · _v0.2.0 (src-tauri/src/main.rs check_for_update, install_update, build.rs APP_COMMANDS, capabilities)

Ported from formvis: `check_for_update` returns an `UpdateReport` (`status`, `version`, `message`, `notes`) and keeps the found update in a `FoundUpdate` state; `install_update` installs it. Both refuse while the updater public key in tauri.conf.json is empty, which it is until the first release, so a browser-built or unsigned app can never be told to download code. They are registered in `generate_handler`, in `build.rs` and in the capability (`allow-check-for-update`, `allow-install-update`). The shell's own start-up check and its dialog are gone, so the window's Network switch is the only automatic check. `rustfmt --emit stdout` parses main.rs, but no cargo build was run, so this is uncompiled.

## 35. Every object lives in one map keyed by id · _v0.3.0 (docs/FORMAT.md, services/model.py)

The document is one JSON file and the contract for it is docs/FORMAT.md, shared word for word with the window's model.ts. All objects (fragments, text, arrows and the rest) sit in a top-level `objects` map keyed by id; pages hold `order` (ids, back to front) and groups hold `children`. Atoms and bonds are maps inside a fragment too. The reason is paths: nearly every edit address is plain map keys such as `["objects", fid, "atoms", aid, "x"]`, so no op has to search a list for an id, and z-order is a single `move` in `order`. Bond crossings use an explicit bond `z`, because map order carries no meaning and an undo can put a restored key last. Ids are short random strings, stable for life, and any `set` whose last key is `id` is refused. Bond `bold`, `dashed` and `hashed` are display flags apart from `order`, and a reversed wedge is a swap of `a` and `b` (the narrow end is always `a`), so there is no "reversed" stereo value. TLC spots store `rf`, not y, so resizing a plate never changes an Rf. Label fonts: Arimo for Arial and Helvetica, Tinos for Times.

## 36. Ops carry their own inversion · _v0.3.0 (services/ops.py)

A change is a transaction `{id, label, origin, ops, inverse}` and each op is `set`, `ins`, `del` or `move` on a path (docs/FORMAT.md). The engine normalises every incoming op and stores that form: `set.old`, `ins.index`, `del.index` plus `del.value`, `move.from`. With that, `invert(op)` needs no document, so undo, redo, the window's rollback of a rejected edit and the renderer's patch list all work from the transaction alone. An absent `old` means the key did not exist and JSON `null` is a real value. A path step `{id: x}` matches an object with that id or a string item equal to it, so page `order` and group `children` (lists of id strings) are addressable by id. Coalescing needs the same non-empty `coalesce` key, the same non-history origin and `at` within 1000 ms; the store adds the two conditions only it can see (see 40). Compaction merges sets on one path unless an op in between may overlap, then drops no-op sets.

## 37. Python ops mutate and roll back, validation is structural · _v0.3.0 (services/ops.py, services/model.py)

`apply_transaction` mutates the engine's document in place and, on any failure, rolls back with the inverses and raises `OpError` (`.errors`). The window's TypeScript ops are pure and share structure; the engine's are not, because it holds one document per drawing and copying it per edit would cost more than the rollback. Validation runs on the whole document after each transaction in both languages: ids, containment, bond ends, duplicate bonds, enum values and integer ranges. It is O(atoms + bonds + objects) and only structural. Valence is never a validation error, because a drawing with a pentavalent carbon is still a drawing. The root keys `format`, `format_version`, `id`, `created`, `modified` and `derived` are refused by ops; the store sets `modified` on save. `_is_int` accepts floats with an integral value (as JavaScript's `Number.isInteger` does) and never accepts booleans. The error strings are identical in both languages, which a random fuzz of 400 ops confirmed with zero differences.

## 38. Derived data is never stored in the document · _v0.3.0 (docs/FORMAT.md, services/store.py)

SMILES, InChI, implicit hydrogens, valence errors, CIP labels and masses are a derived cache. It is broadcast on the live socket after each transaction and never written to document.json or the package, and readers drop a `derived` key if they find one. The reason is that the cache is a function of the document and the engine version, so storing it would only let a file disagree with its own structure and make files differ between RDKit releases.

## 39. The store owns every open document · _v0.3.0 (services/store.py)

`Store.apply(doc_id, tx, origin, agent, client)` is async because it broadcasts; the synchronous core is `apply_now`. Origin `history` is refused from outside, because only undo and redo make it. MCP and agents call `await STORE.apply(doc_id, tx, "agent", agent=name)` and catch `OpError`. An empty transaction is accepted without a revision bump or broadcast, and a coalesced merge that compacts to nothing drops its undo step. `dirty` is true after any applied change and false after a save at the same revision; undoing back to the saved state still counts as dirty, which is the safe side. Opening a package whose document id is already open gives the second copy a fresh `d` id, since the store is keyed by id; the file is not touched until saved. One derive loop per document runs in a thread on a deep copy and repeats until it has caught up with the latest revision. The chemistry module is imported lazily on each derive, so a failed import is retried and starts working as soon as it exists.

## 40. Undo keeps the original transactions · _v0.3.0 (services/store.py)

The stacks hold the original transactions (limit 500 per document) and undo applies `ops.undo_of` through `apply_transaction`, so the inverse is validated and a failing inverse leaves the stacks as they were. One undo step is one gesture, one command or one agent call. The `Session.chain` flag is the store's half of the coalescing rule: an edit joins the previous step only when nothing else was applied in between and the previous step was not undone. Undo and redo clear it. Restoring a version is one undoable user transaction that sets every non-protected root key to the version's value (or removes it) and merges the version's media bytes into the session.

## 41. A package is a zip with the mimetype first · _v0.3.0 (services/package.py)

`.fchem` is a zip: `mimetype` first and stored (so a file sniffer reads it at offset 30, as with other document zips), `document.json` as compact UTF-8 JSON deflated, `media/<id><ext>` (images stored, others deflated) and `thumbs/page-<n>.png` only when given (none this turn). The reader refuses a wrong mimetype, a newer `format_version`, a non-FormChem `format` and any validation error, each with a sentence a person can read; it accepts a missing mimetype, ignores unknown entries and wraps zip and zlib damage in `PackageError`. Only the standard library is used (zipfile, zlib).

## 42. Autosave, versions and recovery · _v0.3.0 (services/history.py)

The Preferences dialog stores `autosaveInterval`, while the brief named `autosaveSeconds`; `autosave_settings` reads `autosaveSeconds` first, then `autosaveInterval`, default 60 seconds, clamped to 10..3600, and `autosave: false` turns it off. The loop ticks every 5 seconds and writes only dirty documents whose revision changed; an agent transaction autosaves at once, so an agent's work is on disk before the person looks. Autosave writes `<data dir>/Autosave/<doc id>.fchem` and a `.json` with the original path, so recovery can reopen at that path marked dirty. Save and close delete both; quitting with unsaved work leaves them and they show in recovery next start. Every save copies the package bytes to `<data dir>/Versions/<doc id>/<UTC stamp>.fchem` and keeps 20.

## 43. Importers scale and lay out foreign coordinates · _v0.3.0 (services/importers.py)

An import becomes a new unsaved drawing titled by the file stem, with `meta.imported = {name, format}`, and the source goes to Recent. Missing or clashing ids are replaced, and bonds to missing atoms or duplicate pairs are dropped with a warning. If the median bond length is outside 0.8 to 1.25 of the style's bond length the whole import is scaled to it, which catches Angstrom coordinates. Several fragments are laid out in rows from the top-left margin, two bond lengths apart, each row centred vertically. The parser must hand over coordinates already in page orientation (y down), so the molfile flip is in `chem/convert.py` and not here.

## 44. The documents router and the live transaction messages · _v0.3.0 (routers/documents.py)

Importing the router registers the live handler `HANDLERS["tx"]`, so one include line wires REST and the socket together. A window sends `{t:'tx', doc, tx}` and is always origin `user`; a non-window hub client is origin `agent` with its name. Every client gets `{t:'tx', doc, rev, tx, client, dirty, canUndo, canRedo, merged?, agent?}` where `tx` is the normalised transaction just applied (for a coalesced edit, the new delta and not the merged step), and the sender gets it before its `txAck`, so a window skips a `tx` carrying its own client id. A refusal is `txReject` with the OpError list; over REST it is a 409 with `{detail: {message, errors}}`, and nothing changed. `derived` goes out as its own message, `{t:'derived', doc, rev, derived}`, with every fragment's `rev` set to the document revision, so a window can tell a fresh cache from a stale one. Changing routes need the window key, like every other router.

## 45. One converter is the only way into RDKit · _v0.3.0 (services/chem/convert.py)

`to_mol(frag)` is the single path from a drawing to an RDKit molecule, so every module sees the same atoms. Atoms and bonds are added in sorted id order, so two conversions of the same fragment have identical indices (layout's wedge repair relies on that). Bonds are always added begin = `a`, end = `b`: a wedge's narrow end is RDKit's begin atom and a dative bond points donor to acceptor, as FORMAT.md says. The conformer is page points times 1.5 over the median bond length, with y negated (the page is y down, a molblock y up). `from_mol` reverses it: the median bond becomes the requested length, y is negated and the bounding box's top-left goes to `origin` (default 72, 72). Imports never keep foreign absolute positions, but relative positions inside one import are kept (cdxml components, reaction rows). Radicals: doublet is one unpaired electron, singlet and triplet two; RDKit cannot tell those apart, so two electrons are written back as `triplet`. A pinned `hydrogens` count sets explicit Hs with NoImplicit; `from_mol` sets `hydrogens` only where the default valence model would give a different count, so ordinary imports stay unpinned.

## 46. Abbreviations expand only when the label is not an element · _v0.3.0 (services/chem/abbrev.py)

75 abbreviations map to a SMILES with a `*` attachment and a reversed label. A label expands when the atom has `expansion` (looked up in the document's `expansions`) or when the label is in the table and is not element-like for the atom's element, so `OH`, `NH2`, `H2N`, `CH3`, `D` and `T` stay as the element. `Ac`, `Pr` and `Np` collide with real elements and mean acetyl, propyl and neopentyl even when the element field says the metal; Np only when bonded to exactly one carbon. Expanded atoms take the abbreviation atom's coordinates and are not "drawn": they never appear in implicit H, aromatic rings or CIP maps, and their valence problems become one `abbreviation_valence` warning on the abbreviation atom. An unknown label on `*` becomes a dummy atom with `unknown_label` and is left out of the formula and masses, while generic labels (R, Ar, X, Hal) are shown literally (C6H5R).

## 47. Sanitising never throws and valence is a list, not a rule · _v0.3.0 (services/chem/perceive.py)

`sanitize` runs `DetectChemistryProblems` first, then `SanitizeMol(catchErrors=True)` with the failing steps removed (properties for valence errors, kekulisation for odd aromatic systems), then `UpdatePropertyCache(strict=False)`. A drawing is the person's, and it must never crash the engine or lose atoms because the chemistry is wrong. Valence errors use RDKit's `HasValenceViolation` with radical electrons counted, and each one carries `allowed`, the isoelectronic list (N+ like C, O- like F, C- like N); it is empty for metals, which are never flagged. Neutral N with valence 5 is a `hypervalent` warning, not an error. RDKit turns N(=O)=O into the charge separated form for identifiers only, and that emits `hypervalent` naming the atoms; the drawing is never changed. A pyrrole drawn without its H gives `cannot_kekulise` naming the atoms, and pyridine bound to PdCl2 by a dative bond gives C5H5Cl2NPd with no valence error and no hydrogen on the nitrogen.

## 48. Stereo from wedges, CIP from the new labeller · _v0.3.0 (services/chem/convert.py assign_stereo, perceive.py)

Wedge and hollow are BEGINWEDGE, hash is BEGINDASH, wavy is UNKNOWN; `either` on a double bond is EITHERDOUBLE and the bond is forced to STEREOANY, as is any double bond that touches a wavy bond. Parity comes from `AssignChiralTypesFromBondDirs` on the 2D conformer, E and Z from `DetectBondStereochemistry`, then `AssignStereochemistry(cleanIt=True)`. Hollow wedges are read as solid ones for now. The warnings say what the person drew wrong: `misplaced_wedge`, `conflicting_wedges`, `ambiguous_wedge` (neighbours within 15 degrees of a line, or a wedge in the middle of a T), `unknown_ez`, `undefined_stereocentre`. CIP labels come from `rdCIPLabeler.AssignCIPLabels` (the 2018 rules) with a 250000 iteration cap; an overflow gives `cip_failed` and no labels, because a hang in the engine would freeze every window. RDKit's legacy stereo perception is the 2025.09 default and is used as it is.

## 49. Identifiers and the Hill formula · _v0.3.0 (services/chem/ids.py)

Canonical SMILES and CXSMILES come from RDKit (`CX_ALL_BUT_COORDS` minus atom properties, with the private `fc_id` and `fc_owner` props stripped); the canonical form version is `ENGINE`, and `derive_document` puts it at the top level as `engine`. Only standard InChI is made. Dative, zero, hydrogen and ionic bonds are removed first, because the library rejects them and standard InChI disconnects metals anyway; a dummy atom gives an empty InChI with `inchi_unavailable`. Routine remarks (protons added, salt or metal disconnected) are not reported, others become `inchi_warning`. The Hill formula is our own writer: C, H, then alphabetical (all alphabetical with no carbon), D and T for 2H and 3H placed after H, other isotopes as `[13C]` after their element, the charge appended. One formula per fragment covers all pieces (sodium acetate is C2H3NaO2), and `properties` also returns the per-piece formulas.

## 50. Masses and the isotope pattern · _v0.3.0 (services/chem/mass.py)

No data file: RDKit's periodic table gives every weight, isotope mass and abundance. Average mass uses `GetAtomicWeight` (so O is 15.999 and glucose's oxygen is 53.284 percent, 0.004 off a hand calculation with another table); monoisotopic uses the most abundant isotope (Fe is 56); explicit isotopes use `GetMassForIsotope`. The electron mass is subtracted per positive charge so that `mz` is a real ion mass, and `mz` exists only for charged fragments (absent in the derived cache, null in `/properties`). The isotope pattern is a per-atom convolution binned by nominal mass with intensity-weighted exact masses, pruned at 1e-6 of the running maximum, with peaks under 0.01 percent dropped and the top 10 returned. Bromobenzene gives 156 : 157 : 158 : 159 as 100 : 6.55 : 97.46 : 6.37 and dibromoethane 1 : 2 : 1. Derived keeps `mw` to 4 and `exact_mass` to 6 decimals; the window shows 2 and 4.

## 51. The derived cache key ignores position · _v0.3.0 (services/chem/derive.py)

The key is a sha1 over atom chemistry fields, bond chemistry fields, coordinates relative to the fragment's top-left (rounded to 0.001 pt) and the expansions the fragment uses. So moving a whole fragment, recolouring, relabelling sides, changing z-order or renaming never recompute. It is an LRU of 2048 entries behind a lock, and any engine exception becomes an `engine_error` warning with empty values, so the cache cannot take the derive loop down. Measured on four fragments (13, 14, 254 and 69 atoms): cold 42 ms, warm 2 ms, one edit to the 254-atom fragment 72 ms, translating it 3 ms.

## 52. Layout keeps the drawing in place · _v0.3.0 (services/chem/layout.py)

Layout is CoordGen (`rdCoordGen.AddCoords`) with RDKit's `Compute2DCoords` as the fallback. CoordGen rescales and recentres a coordinate map, so fixed atoms are fed at bond length 1.0 and the result is fitted (rotation plus translation) onto their old positions, after which they are returned exactly as they were. Without fixed atoms the result is fitted onto the old positions of all atoms, so a re-layout keeps its place and rough orientation. `ids` lays out the selection with every other atom fixed. Layout works on the drawn graph (abbreviations as dummies, `expand=False`). `clean` lays out each connected component of the selection on its own and fits it onto its old position allowing a mirror image, and then `restereo` swaps wedge and hash wherever the new geometry flipped a centre, with a `stereo_changed` warning if an E or Z changed. The route returns both coordinates and the stereo swaps, so the window applies them in one transaction and the wedges keep their meaning. L-alanine stays S after `clean` of a jittered copy.

## 53. Readers and writers for the chemical formats · _v0.3.0 (services/chem/io.py)

SDF uses `SDMolSupplier` (indexed, parsed on demand): a record that fails to sanitise is re-read unsanitised with a warning, one that cannot be read is skipped with a warning, data fields go to the fragment's `data` and the title line to `name`, and at most 1000 records are read per call (`truncated`). RXN and reaction SMILES place reactants left, a 4 bond-length gap for the arrow and products right, with agents lifted 3 bond lengths above the gap; the plus signs and the arrow are the window's job (`reaction_arrow`). CML is parsed with ElementTree, namespace-agnostic, in both the element and the array-attribute forms. cdx and cdxml go through Indigo to a V3000 molfile and are split into connected components, because Indigo merges ChemDraw fragments; for cdxml the dropped objects are counted by tag into one `cdxml_dropped` warning, so nothing vanishes silently. The molfile writer writes the drawing's own wedges and not RDKit's re-wedging, uses the title line for the name, switches to V3000 past 999 atoms or bonds (`v3000`), warns `v2000_lossy` for dative and hydrogen bonds, and writes abbreviations expanded (`abbreviations_expanded`). Not built: SMARTS, RDfile, JCAMP, HELM, SUP Sgroups, enhanced stereo groups, query features (ignored with `query_ignored`).

## 54. The chem router is five routes with strict limits · _v0.3.0 (routers/chem.py)

`/api/chem/parse`, `derive`, `layout`, `convert` and `properties` carry full paths, so the router is included without a prefix and sits behind the existing LocalGuard and window key. Bad input is a 422 (fragment shape, bond ends, ids, `bond_length` outside 1 to 500 pt, unknown format or target), text over 20 MB is a 413 and more than 5000 atoms a 422, so a stray paste cannot occupy the engine. Parse accepts an optional `format` and otherwise detects one, and a reaction comes back as `{reactants, products, agents, arrow}` with a suggested arrow. RDKit 2025.9.3 (BSD-3-Clause) and epam.indigo 1.49.0 (Apache-2.0) are the only chemistry libraries and were already pinned in requirements.

## 55. The new routers join main.py and the autosave loop starts with the lifespan · _v0.3.0 (app/main.py)

`documents` and `chem` are included after `library`. The lifespan calls `history.start()` after `terminals.bind(...)` and `await history.stop()` before `_clear_discovery()`; without those lines the loop would start lazily on the first applied transaction, so they only make it start earlier and stop cleanly. The wiring also fixed a call: `store._derive_loop` and `derive_now` now call `derive_document(snap, rev)`, matching the chem signature `derive_document(doc, rev=0, only=None)`. Before that, every fragment came back with revision 0 until `_shape_derived` overwrote it, which hid the mismatch. With `autosaveInterval` set to 10, an edited open drawing had its Autosave files within 17 seconds.

## 56. Imports read through read_file at the drawing's bond length · _v0.3.0 (services/importers.py)

The importer calls `chem.io.read_file(path, bond_length=<style bond length>)` and not `parse_file`. That keeps the reader's warnings (as text) and lays imports out at the drawing's own bond length. `FORMATS` now lists every extension `io.EXTENSIONS` reads (.mdl, .sd, .smiles, .cxsmi, .cxsmiles, .inchi and .cdx were added), so a file the chemistry service can read is never refused by the store's own list. The y axis was already right: `convert.from_mol` negates it, and the atom at the top of a molfile lands at the top of the page.

## 57. Saving by name and saving a copy · _v0.3.0 (services/store.py, routers/documents.py)

With no path and no saved path, or when a `name` is given, a save goes to `<data dir>/Drawings/<safe name or title>.fchem`, using `files.free_name` when that file exists and is not the drawing's own file. A browser has no real path to give, so naming is the only way a browser person can save. `Store.save_copy(doc_id, path=None, name=None)` writes a package under a fresh document id and leaves the path, dirty flag, versions and autosave of the original alone, so a copy can never be mistaken for the drawing. The route is `POST /api/documents/{id}/save` with `{path?, name?, copy?: true}`.

## 58. Uploads are copied into the data folder first · _v0.3.0 (routers/documents.py)

`POST /api/documents/upload` takes a multipart `file` or `files` (window key, 50 MB cap), stores each under `<data dir>/Imports/<safe name>` with a free name, and then opens it with `STORE.open`. A .fchem uploaded from a browser is opened from its Imports copy and saves back there, because the browser never reveals the original path; the desktop shell opens the real path through the Tauri dialog instead. An extension that is not a known chemical or package type is a 400, and a missing window key a 403.

## 59. The derived cache carries elemental analysis · _v0.3.0 (services/chem/derive.py)

Derived fragments now include `elemental_analysis` (`{symbol: percent}` from `mass.elemental_analysis`), so the Analysis panel fills every row from the cache and the window never computes percentages itself. The contract owner added `elemental_analysis?` to `DerivedFragment` in model.ts and to the Derived table of docs/FORMAT.md. The top-level `engine` key that `derive_document` adds beside `doc`, `rev` and `fragments` is still outside FORMAT.md's table.

## 60. The skill packs describe what the code does, not the plan · _v0.4.0 (.claude/skills, .agents/skills, agents/manifest.json)

formchem-skillset gained `document-format`, `chemistry-engine` (with a warning-codes reference that maps 40 codes to the modules that emit them) and `canvas` (with a hover-keys reference that mirrors `HOVER_KEY_MAP`); formchem-harness gained `window-commands` and `extension-drawings`. Both packs went through the god-tier-skill-creator pipeline and its validator reports zero FAIL. The harness states what the code shows at the time, because a skill that promises a command that is off teaches an agent to fail: it tells agents to call `list_commands {id}` first, which gives the parameters and whether the command is on right now, and it quotes the window's real refusal text ("is not available right now: [reason]"). `open-recent {path}` with an absolute path is documented as the agent's file route, since the store imports molfile, SDF, RXN, SMILES, CML, cdxml and cdx into a new unsaved drawing. `agents/manifest.json` lists sub-skills from the folders, so a sync changes it whenever sub-skills are added (five this time). Not run: with-skill versus baseline runs of the evaluations; trigger accuracy was scored by keyword coverage only.

## 61. get_context lists open drawings and says what agents can do today · _v0.4.0 (routers/mcp.py)

The MCP text still said there were no documents. `get_context` now lists each open drawing (id, title, path, unsaved changes, revision, fragment count, formula) from `STORE.sessions`, taking the session lock for each and showing the formula only when the derived cache matches the current revision (otherwise "still being worked out", so an agent never reads a stale formula). `DRAWING_FROM` is 0.8.0: agents change drawings through `run_command` with the window's own commands and through Form extensions until dedicated drawing tools arrive. Telling agents the truth matters here because they act on it without asking.

## 62. The notices generator reads the flat font layout · _v0.4.0 (setup/notices.py)

The bundled fonts sit flat in `frontend/public/fonts` with `Arimo-OFL.txt` and `Tinos-OFL.txt`, but the generator only looked for `fonts/full/<family>/OFL.txt`, so THIRD-PARTY-NOTICES.txt carried no font licences. It now reads both layouts (a `Family-OFL.txt` file and an optional `Family-VERSION` file beside the fonts, or the old folder), and the notices were regenerated with both families. The licence is SIL OFL 1.1: Arimo and Tinos moved from `apache/` to `ofl/` in google/fonts in April 2026, so the Apache-2.0 named in the brief and in the first FORMAT.md is out of date; OFL allows bundling with software as long as the licence and copyright travel with the files.

## 63. Page geometry for reactions is an estimate in points · _v0.5.0 (services/chem/geometry.py)

Perception, layout and the grid need boxes for every object without a renderer. `object_box(doc, oid, style)` covers every kind: fragments from atom positions (`fragment_box`), text by an estimate of 0.55 em per character and 1.2 line height with sub and superscripts at 75 percent (`text_box`), arrows from their ends plus the arc's midpoint when bent (`arrow_box`), groups as the union of their children, and boxed kinds from `x`, `y`, `w`, `h` and `rot`. The estimate errs a little wide, which is the safe side for "is this near the arrow". `Frame(tail, head)` gives `along(p)` and `across(p)` and `project(box) -> (s0, s1, t0, t1)`, the coordinates every perception rule is written in. The window's render/bounds.ts measures the drawn text instead, so the two can differ by a fraction of a character; nothing compares them.

## 64. Perception works in the arrow's own frame · _v0.5.0 (services/chem/reactions.py)

Measuring along the shaft (s from the tail) and across it (t) makes tilted and vertical arrows work with the same rules. The constants are bond lengths of the drawing: `BAND_BONDS = 1.5` (agents and conditions: centre between the ends, within 1.5 of the shaft, from clean-room spec A section 11), `ROW_BONDS = 2.5` (reactants and products reach within 2.5 of the shaft's line), `END_BONDS = 0.5` (an object may overlap an end by half a bond), `JOIN_BONDS = 1.0`. Walking away from the tail (or head), the nearest structure takes the role and the next joins only across a plus sign in the gap or a gap under one bond length, so in A + B -> C + D -> E the second step's reactants are C and D, and a step stops at another arrow. Captions never take a role; text takes one only as conditions in the band, or as a reactant or product when `formula` is true. Resonance, curved, fishhook, arc, plain, fragmentation and dissociation arrows are not steps; a retro arrow swaps the sides; an arrow with `head: none` and a tail head points backwards. Steps whose products are another step's reactants chain into one reaction, ordered by chain depth then arrow position; separate arrows are separate reactions, top to bottom, left to right. Only top-level page objects are looked at (a group is one object) and a bent arrow is read by its chord. FORMAT states the distances.

## 65. Re-perceiving keeps ids, explicit steps and writes nothing when equal · _v0.5.0 (services/chem/reactions.py perceive_ops, preview)

Perception is one `set` of `["pages", {id}, "reactions"]` labelled "Perceive reactions". Running it again keeps reaction and step ids (matched by arrow), keeps `coefficients` and `stoich` filtered to the ids still in the step, and returns no op when the result equals what is stored, so a second run answers `changed: false` and adds no undo step. A step with `explicit: true` is copied verbatim, even when its arrow was deleted (reported in the summary's `stale`), because the person or an agent set it on purpose. `preview` runs the same code without writing, for `GET .../reactions/preview`.

## 66. Reaction SMILES and RXN from one builder · _v0.5.0 (services/chem/rxnio.py)

`build(doc, step)` turns a step into an RDKit ChemicalReaction (groups expand to their fragments, agents included), and `export_step` writes `smiles`, `rxn` (V2000) or `rxnv3000`. RXN line 2 is the reaction or drawing title and line 4 the conditions text, which the importer reads back, so a round trip keeps the conditions. RXN molecules are kekulised like single molfiles, because an aromatic ring came out as bond type 4, which V2000 reserves for queries; reaction SMILES stays aromatic lower case. V3000 writes the `reacting` marks as RXCTR (broken and formed 4, order changed 8, unchanged 2, centre and stereo 1); RDKit has no V2000 writer for them. Coefficients have no place in either format and are dropped with `coefficient_dropped`; text conditions in reaction SMILES are dropped with `conditions_dropped`.

## 67. Reaction files open as drawn schemes · _v0.5.0 (services/chem/scheme.py, services/importers.py)

Imported reactions (RXN, reaction SMILES, CML or CDXML with a reaction) are laid out on one centre line: 1 bond length between structures and plus signs, 0.5 between the arrow ends and the structures, agents above the arrow, the arrow at least 4 bond lengths and as wide as the agents or the conditions text plus 7.2 pt each side. Structures that take no role go one row below. The step is written with `explicit: true`, because the file declared the roles. `importers.import_file` uses `scheme.layout` for reaction files and falls back to rows if layout raises; molecules with no usable coordinates (hydrogen-only species give NaN from `convert.from_mol`) are drawn in a row with a `no_coordinates` warning, the root cause being in `convert._ensure_2d` or `layout.depict`. `POST /api/chem/reactions/import` answers objects with fresh ids not checked against any drawing; `POST /api/documents/{id}/reactions/import` checks them and places the scheme under the page's content (`free_origin`). Not fixed: a `.smi` file holding reaction SMILES does not open, because `io.EXTENSIONS` maps `.smi` to `smiles` and `read_file` never detects `rsmiles`; the fix belongs in chem/io.py (a `>` in the first token).

## 68. Mapping tries molecule orders and keeps the best score · _v0.5.0 (services/chem/mapping.py)

Indigo's automap answer depends on the molecule order, and for the esterification some orders left a whole fragment unmapped. Discard mode therefore tries up to 24 molecule orders within 6 s (aam-timeout 3 s each), scores each by unmapped atoms, then bond edits, then hydrogen moves, keeps the best, and then swaps same-element product atoms while the score drops (up to 80 product atoms, 6 rounds). Keep and alter run once in the drawn order with the drawn numbers loaded. Map numbers are renumbered 1 to n in reactant order. The `reacting` marks (broken, formed, order) are computed from the mapping, not taken from Indigo, and a bond with an unmapped end gets none. AC11.3 holds: the acid's carbonyl carbon maps to the ester carbonyl and one C-O bond is formed (which oxygen ends in water is a tie the score cannot break). Map numbers live on atoms, so a structure that is the product of one step and the reactant of the next carries one set, and mapping the second step overwrites the first. Agents are not mapped, and atoms inside abbreviations get no number (`abbreviations_unmapped`).

## 69. Balance solves exactly and suggests co-products · _v0.5.0 (services/chem/balance.py)

`check(doc, step)` counts reactants and products, not agents (as the clean-room spec does), with their coefficients, by element symbol (isotopes merged), with charge and average mass. `solve(left, right)` solves the element and charge conservation system exactly with fractions; a unique positive solution with every coefficient up to 50 becomes `suggestion.coefficients`, otherwise up to two common co-products (water, HCl, HBr, CO2, SO2, N2, H2, NaCl) are tried and ranked by coefficient sum. `coefficient_ops` writes coefficient 1 as absent. The resonance check (AC11.4) takes the nearest structure on each side of a resonance arrow: a different formula or charge is `resonance_formula`, a different heavy-atom skeleton (all bonds single, no charges, hydrogens or isotopes) `resonance_connectivity`. Known effect: a step whose atoms come from a reagent drawn above the arrow (SOCl2) reads as unbalanced with no suggestion.

## 70. Stoichiometry: typed amounts win, a typed scale wins over them · _v0.5.0 (services/chem/stoich.py)

A typed amount (a mass, a volume with density, or a volume with concentration) wins over typed equivalents, which then only warn (`equiv_mismatch`) when they disagree by more than 1 percent. The reference is `scale_mmol`, else the typed limiting reactant's amount divided by its equiv, else the first reactant or agent with an amount; the window's chem/stoich.ts follows the same order (frontend log 125) and FORMAT states it with the clearing rules that keep the readings equal. Limiting is the typed one when it is a reactant, else the reactant with the fewest mmol per coefficient. Theoretical yield is limiting mmol over its coefficient times the product coefficient; percent yield uses `isolated_mg` for `product` (default the first product) or a product row's own `mass_mg`. Molecular weight is the component's `mw`, else the derived `mw` summed over a group's fragments. The grid (`grid`, `table_ops`) has the columns Compound, Formula, Role, MW, Equiv, Amount, Mass, Volume, Isolated, Yield, three significant figures, mass and amount switching unit at 1 (mg, g, kg; µmol, mmol, mol), volume at 0.1 (0.713 mL), formulas as subscript runs, and column widths from the same 0.55 em estimate. The window draws a live grid of seven columns; FORMAT documents both and a later change should settle on one set. AC11.1 and AC11.2 were checked through the route.

## 71. The reactions router: one transaction per changing route · _v0.5.0 (routers/reactions.py)

Every changing route answers `{changed, tx, rev, ...}`. `tx` is the applied transaction, broadcast on the live socket like any other with the body's `client` echoed, so the window that asked recognises its own change; `tx` is null and `changed` false when nothing changed, so no empty undo step is recorded. `origin` is `user` by default or `system`. Errors: 404 for an unknown drawing, page, reaction or step; 422 for bad input; 409 `{detail: {message, errors}}` when the store refuses the transaction; 413 for text over 20 MB. Mutating routes use the same window-key guard as documents.py. The router copies the document under the session lock, computes on the copy (mapping and reaction import in a worker thread) and commits through `STORE.apply`, so a long mapping never holds the lock. The ops are built from that copy and applied to whatever the document is when they arrive; a route does not check that the revision is unchanged, which is a gap only when the person edits the same step during a mapping. `POST .../export {format, path}` writes the export to an absolute path for the desktop window, which has no file system plugin. The routes and shapes are in docs/REACTIONS.md.

## 72. Media bytes are held by the session, listed by the window's transaction · _v0.5.0 (routers/documents.py, services/store.py add_media, media_bytes, services/package.py sniff_image)

`POST /api/documents/{id}/media` (window key, multipart `file`, 50 MB) does not change document.json. `Store.add_media` keeps the bytes in `Session.media` under a fresh `m` id and answers `{id, media: {name, mime, bytes, w, h, sha256}}`; the window then commits one transaction that sets `media[id]` and adds the image object. Placing a picture is therefore one undo step, and an undo leaves bytes behind that the package writer drops, because it writes only ids listed in `doc.media`. `sniff_image` reads the mime type and pixel size from the bytes themselves (PNG, JPEG SOF, GIF, WebP VP8, VP8L and VP8X; SVG by its opening tag) and anything else is a 415, so the file name never decides the type. `GET /api/documents/{doc_id}/media/{media_id}` serves the bytes with the mime from `doc.media` (else sniffed), `cache-control: private, immutable`, `nosniff` and a `default-src 'none'` CSP, so an SVG opened directly in a tab runs nothing. It is a GET, so the renderer's image elements load it without the window key. Checked: an 80 by 40 PNG gave a media record with w 80, h 40 and sha256, and after save, close and reopen the record was identical and the GET answered 200.

## 73. The template library is data, built once and cached · _v0.5.0 (services/templates.py, routers/templates.py, data/templates)

Templates are JSON per category in the document fragment format, each with one source: `smiles` (laid out once by RDKit through `io.read_text`), `ring` (a generator for flat-bottom regular rings, the orientation of the ring tools) or `objects` (hand-placed objects for Haworth and Fischer projections, chairs, cubane and glassware). RDKit lays out fused, bridged and stereo structures well, but projections and clip art need their exact geometry. All 206 build in about 0.2 s on the first request and are cached until a file's modification time or size changes (`_stamp`); a file over 4 MB is skipped. `fragment(id, bond_length)` answers fresh ids on every call (atoms, bonds, objects, group children, row and lane ids), so the window commits the objects as they come, and scales fragment coordinates from 14.4 pt to the drawing's bond length while shapes and lines keep their size. User templates in `FORMCHEM_DATA_DIR/templates/*.json` merge in with ids prefixed `user-`. Amino acid and nucleoside SMILES were checked with RDKit CIP (L amino acids S, cysteine R; isoleucine 2S,3S; threonine 2S,3R; adenosine 1'R,2'R,3'S,4'R). Haworth and Fischer templates carry no wedges, so the engine sees them without stereo; the skeletal glucose and fructose templates carry it. Everything is original data; docs/TEMPLATES.md is the format.

## 74. The derived cache carries each step's balance check · _v0.5.0 (services/chem/derive.py reaction_checks)

The balance check costs about a millisecond for a two plus two step, so `derive_document` adds a top-level `reactions` slot beside `fragments`: step id to `{balanced, elements, charge, mass, warnings}` (`CHECK_FIELDS`), at most 64 steps (`REACTION_CHECKS`), and a step whose check raises is skipped rather than failing the whole derive. `store._shape_derived` passes extra top-level keys through, so the store needed no change; FORMAT's derived table and `Derived.reactions` in model.ts describe the slot. The suggestion is not in the cache: it is only worth computing when someone asks for it.

## 75. Four reaction tools on the MCP server · _v0.5.0 (routers/mcp.py)

`perceive_reactions` and `map_reaction` change the drawing and are in `MUTATING`, so they go through the approval gate; `export_reaction` and `reaction_stoichiometry` are read-only. They call the same services as the routes and commit through `STORE.apply` with origin `agent` (`_apply`), so an agent's perception or mapping is one undo step the person sees. A tool that cannot find the step names `perceive_reactions` as the next step. `get_context` and the guide's opening still say that dedicated drawing tools arrive in 0.8.0; a sentence there naming the four reaction tools is still to add. `./formchem agents sync` regenerated the tools reference and the manifest with ten tools.

## 76. Wiring the phase 5 routers and the frozen engine · _v0.5.0 (app/main.py, setup/freeze_backend, setup/freeze_backend.bat)

The reactions and templates routers were written on their own branches and never included, so the window got 404 for every reaction and template route until main.py included both after `chem`, before the static mount at `/` (the routers carry full paths, so no prefix). `templates.builtin_dir()` reads `config.resource_dir() / "templates"` when frozen, so both freeze scripts add `backend/app/data/templates` as `templates` data; without it the desktop library would be empty. Not run: pyinstaller, so the frozen sidecar with the template data is unchecked.

## 77. The generated tools reference carries a contents list · _v0.5.0 (setup/agents.py tools_text)

With ten tools, `.claude/skills/formchem-harness/references/tools.md` grew past 100 lines and the god-tier-skill-creator validator warned D4 (a reference file of 100 lines or more needs a `## Contents` section). The file is generated, so a hand edit would be undone by the next sync and fail `sync --check`; `tools_text` now writes `## Contents` after the opening paragraphs, listing the kinds table, every tool section from the TOOLS list and the resource, so the list follows the server as tools are added. Both packs validate with zero FAIL and zero WARN afterwards.

## 78. Stereo groups and the chiral flag go into RDKit with the molecule · _v0.6.0 (services/chem/convert.py _read_groups, apply_groups, groups_from_mol; services/chem/derive.py content_key)

`to_mol` reads `stereo_groups` and `chiral` while it builds the molecule (`_read_groups`), and `apply_groups` turns them into RDKit StereoGroups only after stereo perception, so only real centres are grouped; an atom that is not a centre is dropped from its group and reported as `stereo_group_not_centre`, an atom in two groups as `stereo_group_overlap`. An `and` or `or` group without `n` takes the next free number. `chiral` follows FORMAT: `relative` puts the ungrouped centres into one OR group, `racemic` into one AND group, `absolute` (or absent) leaves them absolute. `from_mol` reads groups back from CXSMILES and V3000 collections (`groups_from_mol`). Because the groups now change CXSMILES, `derive.content_key` includes `FRAGMENT_FIELDS` (`chiral`, `stereo_groups`); without it a regroup kept the cached CXSMILES of the old grouping. RDKit canonicalises enhanced stereo: an OR (or AND) group of one centre writes the same CXSMILES for R and S (`C[C@H](N)C(=O)O |o1:1|` both ways), which is right, since or1 means either enantiomer.

## 79. A molfile chiral flag of 0 reads as absolute · _v0.6.0 (services/chem/convert.py from_mol)

The clean-room spec says a molfile with the chiral flag at 0 holds one AND group (a racemate). PubChem and most drawing programs write 0 for single enantiomers, so following the spec would turn nearly every imported enantiomer racemic. FormChem reads flag 0 as RDKit does: absolute, no groups and no `chiral` field. Flag 1 sets `chiral: "absolute"`. This is a deliberate deviation from the spec. No import warning says so, because the import warnings belong to `io.py`, which this phase did not change.

## 80. The stereo report, and the stereo the engine does not perceive · _v0.6.0 (services/chem/stereo.py report, group_labels; services/chem/perceive.py _cip, not_ez_bonds)

`stereo.report` returns centres, double bonds and axes with their CIP labels from the new labeller (`CIPLabeler`, the same as derived `cip`), a `state` from `FindPotentialStereo` (`defined`, `undefined`, or `unknown` for a wavy or crossed mark), and the group label per defined centre (`abs`, `and<n>`, `or<n>`; ungrouped centres are `abs`). Perception adds two warnings: `stereo_unknown` (a centre on a wavy bond) and `undefined_double_bond` (a stereogenic double bond that is neither specified nor marked crossed or wavy, usually a substituent drawn on the bond's line). `not_ez_bonds` walks cumulated double bonds and keeps only the middle bond of an odd chain, because an allene's two bonds were reported as undefined E/Z double bonds. Not perceived: allene axial chirality (RDKit's SMILES reader drops the extended tetrahedral mark, and 2025.09 has no allene CIP) and atropisomers from a drawing (RDKit perceives them only with the non-legacy stereo perception from molblocks; the engine runs legacy perception, and a wedge at a biaryl axis gives only `misplaced_wedge`). The 14 supported cases of the AC5.3 table (alanine, glyceraldehyde, carvone, ibuprofen, threonine, tartaric acids, 2-butenes, both pentane-2,3,4-triols with r and s, a CHD centre, CHFClBr) were all right through the route and the window.

## 81. Wedges are placed by RDKit for the configuration wanted · _v0.6.0 (services/chem/stereo.py rewedge, _from_3d, _aim)

The parity comes from the drawing, from 3D coordinates (`AssignStereochemistryFrom3D` on an added conformer; abbreviations must be expanded first), or from wanted R or S labels (`_aim` flips the chiral tag and relabels with the new CIP labeller, up to four rounds, because labels can depend on each other). The wedge and hash marks on the chosen centres are cleared and RDKit's `WedgeMolBonds` picks bonds on the 2D conformer: it prefers bonds outside rings, bonds to H and to terminal atoms, one wedge per centre. A wedge whose narrow end must move swaps `a` and `b` in the same transaction. Hollow wedges stay hollow, and wavy and crossed bonds are never touched. The result is perceived again; a centre that still disagrees gives `wedge_mismatch`, a label no flip reaches gives `cip_unreachable`.

## 82. The abbreviation library is data, with the person's file on top · _v0.6.0 (services/chem/abbrev.py library, user_entries, match, PREFERRED)

The built-in table grew from 75 to 106 entries in six categories (alkyl, aryl, protecting group, silyl, sulfonyl, functional), each an attachment SMILES with one `*`. `abbreviations.json` in the data folder adds the person's own, as a list of `{label, smiles, reversed?, category?, prefer?}` or a map of label to the same or to a SMILES string; the SMILES needs exactly one `*` with one bond. User entries win over built-ins, and `"prefer": "abbreviation"` makes a label that is an element symbol read as the abbreviation. The file is re-read when its mtime changes (one stat per lookup), and bad entries are listed in `user_errors` rather than failing the library. A substituent is matched by canonical SMILES with `*` at the attachment and stereo removed; when several labels match, `PREFERRED` picks Pr over nPr, Bu over nBu, Ac over COMe, TBS over TBDMS, CO2H over COOH and Ms over SO2Me. Ac, Pr and Np collide with element symbols (`ELEMENT_COLLISIONS`), so the check reports `label_collides` for them.

## 83. Contract and expand keep atom ids · _v0.6.0 (services/chem/superatom.py contract, expand; routers/analysis.py _ids_of)

Contract keeps the selected atoms with their ids inside the expansion (coordinates relative to the first attachment atom, the outgoing bond along +x, as FORMAT says), deletes them from the fragment, adds one `*` atom with `label` and `expansion` at the first attachment atom's position and re-points the crossing bonds to it, keeping the bond ids. A wedge that started inside is dropped (`stereo_dropped`), and stereo group entries for removed atoms go too. More than one attachment bond needs a typed label. Expand rotates the stored atoms so +x points from the abbreviation atom to its first neighbour, tries both mirror images and keeps the one with fewer clashes (0.6 bond lengths) against the other atoms; a library label with no expansion record is expanded from the template laid out by `convert.from_mol` at the fragment's median bond length. The abbreviation atom's bonds attach to `attach` in order of its bonds by z then id; extra bonds join the last attachment point with `abbreviation_bonds`. `_ids_of` first counted the ids stored inside expansions as taken, so expand renamed every restored atom; expansion-internal ids are not live document ids, so only expansion keys count now and `superatom.expand` still renames on a real clash. Contract then expand of ibuprofen's CO2H gives back the same three ids at the same coordinates (0.000 pt), and in document mode the expansion record is deleted when no other atom uses it.

## 84. Explicit hydrogens go into the widest gaps and keep the configuration · _v0.6.0 (services/chem/hydrogens.py add_hydrogens, remove_hydrogens, directions)

Hydrogens are placed at 0.8 bond lengths (`H_LENGTH`), each new one into the gap with the largest share left (`directions`), so a terminal CH3 fans out at 90 degree steps and a CH2 in a chain gets its two H on the open side. Atoms whose label is element-like (OH, NH2) lose the label and the pinned `hydrogens`. If a centre's CIP label would change, its new H bond becomes a hash (or wedge) with the narrow end on the centre; when that cannot hold it, the reply warns `stereo_changed`. Removal keeps an H with an isotope, charge, map number, query, label, radical, any stereo mark or a bond order other than 1, and one that holds a centre's configuration, found by comparing CIP labels before and after, up to three rounds (`hydrogens_kept`). Adding and removing are each one transaction across every fragment asked for.

## 85. A query is one RDKit query molecule built from SMARTS primitives · _v0.6.0 (services/chem/query.py query_mol, atom_smarts, bond_smarts)

Every atom and bond becomes a SMARTS primitive and the molecule is built from them atom by atom, so search, SMARTS export and the check read one representation. Plain atoms match by element only (no charge, H count or aromaticity constraint unless the atom asks), bonds by drawn order, aromatic bonds as `:`. A list is `[#6,#7]`, a not-list `[!#6&!#7]`, A `!#1`, AH `*`, Q `!#6&!#1`, QH `!#6`, X the halogens, M every element outside a fixed non-metal set (the metalloids B, Si, Ge, As, Sb and Te count as non-metals); `ring_bonds` is `x<n>` (4 means 4 or more), `subst` is `D<n>` (6 or more), "as drawn" (-2) uses the drawing's own count, `unsat` is `$(*=,#,:*)`, `h_min` n is `!H0` to `!H(n-1)`, topology is `@` or `!@`, and the bond queries map through `BOND_QUERY_SMARTS`. Explicit H atoms in a query fold into H counts (`MergeQueryHs`). Chiral tags are copied, so `chirality: true` tells L- from D-alanine.

## 86. SMARTS in and out · _v0.6.0 (services/chem/query.py to_smarts, from_smarts, parse_atom_smarts)

Export writes the query molecule's SMARTS for a fragment or a subset of its atoms; R-group atoms become `*` (`smarts_rgroups`), stereo groups are not expressed (`smarts_stereo_groups`), abbreviations are expanded first, and "as drawn" counts become the drawn number. Import parses each atom's own SMARTS into the query fields where a primitive maps (element, aromatic, list and not-list, the generic classes, `D`, `x`, `!H`, the unsaturation recursion) and keeps anything else (other recursive SMARTS, `R`, exact `H<n>`, valence and so on) whole in `query.smarts`, with `element` from the SMARTS where it names one (`smarts_opaque`). That field is why FORMAT gained `AtomQuery.smarts`: without it an imported pattern lost meaning on the way in. An implicit SMARTS bond becomes order 1 with `single_or_aromatic` (its SMARTS meaning), so an aromatic ring from SMARTS draws as single bonds although it matches aromatic rings; setting order 1.5 when both ends are aromatic would fix the drawing. Layout is `from_mol` on the parsed molecule at the drawing's bond length.

## 87. Substructure hits come back as ids · _v0.6.0 (services/chem/search.py query_from, substructure)

The pattern is SMARTS or a drawn query fragment (`query_mol`); targets are a document's fragments (minus the query fragment) or fragments sent with the call. Matches use RDKit's substructure search with `useChirality` from the `chirality` flag, and each hit is reported as the target's atom and bond ids plus a map from query atom id (or SMARTS atom index as a string) to target atom id, so the window selects hits without any index bookkeeping. `max_hits` defaults to 1000 (`MAX_HITS`) and is capped at 100000; `truncated` says when the list stopped.

## 88. FormChem writes V3000 query molfiles and reads R-group blocks itself · _v0.6.0 (services/chem/v3000.py write, read, _decorate, _read_ctab)

RDKit writes the CTAB and the stereo collections; FormChem then rewrites the atom type (`[C,N]`, `NOT[C,N]`, `A`, `AH`, `Q`, `QH`, `X`, `XH`, `M`, `MH`), appends RBCNT, SUBST, UNSAT, HCOUNT (h_min n as HCOUNT=n, as RDKit reads it), bond types 5 to 8 and TOPO, and inserts RGROUP blocks (RLOGIC with if-then, rest H and occurrence; one CTAB per member with ATTCHPT=1) before M END. `NOT[...]` without a space is the form both RDKit and Indigo read: the spaced form breaks Indigo's reader and a bare spaced form breaks RDKit's. RDKit's molblock reader cannot read RGROUP blocks at all, so `read` splits the blocks itself, gives each CTAB to RDKit with the query types replaced by placeholders, and puts the query fields back by atom and bond order; members come back as their own fragments laid out in rows under the scaffold, with `data.attach` on their attachment atoms. Indigo was used by hand to cross-check the output, not in code. One `v3000_query_lossy` warning names every atom a field could not carry.

## 89. Markush enumeration and the attachment fallback order · _v0.6.0 (services/chem/markush.py describe, member_attachments, _stub_link, enumerate_structures)

`member_attachments(member, declared)` finds where a member attaches, in FORMAT's order: the definition's `attach` entry for that member, then atoms whose `data.attach` is 1 or 2 (what V3000 import writes), then attachment stubs (a `"*"` atom with no label, no `generic` and exactly one bond, in id order), then the member's first atom. A stub stands for the R-group atom, so `_stub_link` resolves it to its neighbour, which bonds to the scaffold, and the stub is left out of the structure; a declared stub resolves the same way. Occurrence accepts `1`, `1-3`, `>0`, `<3` and comma lists; with `rest_h` false only "every site substituted" is enumerated; `if_then` n requires group n filled whenever this one is. Structures are joined with RDKit `molzip` on atom map numbers and deduplicated by canonical SMILES. `count` is the combinatorial total before if-then filtering and deduplication, so it can exceed the listed structures with `truncated` false. Over 100000 (`HARD_LIMIT`) refuses without `force`, and listing stops at `limit` (default 1000) with `enumeration_truncated`.

## 90. Every property names its method · _v0.6.0 (services/chem/props.py compute, ROWS, LIPINSKI, VEBER)

Each row carries `method` (the RDKit call, such as `Crippen.MolLogP`, `rdMolDescriptors.CalcTPSA`, `rdMolDescriptors.CalcNumLipinskiHBD`) and `note` (the method in words, such as "Wildman and Crippen 1999 atom contributions; typical error 0.5 to 0.7 log units"), because a number without its method is not citable. Properties are computed on the identifier molecule (abbreviations expanded, private props and explicit H removed, re-sanitised for ring info); labels and R-groups become dummy atoms and are named in an `incomplete` warning. TPSA counts N and O only (`tpsa`, Ertl's default), with S and P in `tpsa_sp`; both the Lipinski counts and RDKit's refined donor and acceptor counts are given. Lipinski passes with at most one violation, as the rule of five is usually applied; Veber is rotatable bonds at most 10 and TPSA at most 140. Rounding: mw 2, exact mass 4, cLogP, MR and TPSA 2, fraction Csp3 3 decimals. A value RDKit could not compute is null with `property_failed`. Acceptance values: ibuprofen cLogP 3.07, TPSA 37.3, MW 206.28; aspirin TPSA 63.6, HBD 1, HBA 4.

## 91. The structure check has codes, severities and named fixes · _v0.6.0 (services/chem/check.py check, SEVERITY, FIX, SKIP)

The check starts from the derived warnings and valence errors and adds `unusual_charge` (|charge| of 3 or more on a non-metal, carbon at 2 or more, a charged noble gas, F+, an anionic group 1 or 2 metal), `wedge_between_centres`, `ring_double_bond_stereo` (a crossed double bond in a ring under 8), `uncommon_isotope` (a known nuclide with no natural abundance, except the common labels in `COMMON_LABELS`), `crossing_bonds` (skipped over 1500 bonds), `query_feature` (unless the call says the drawing is a query), `label_collides`, and the R-group gaps (`rgroup_undefined`, `rgroup_member_missing`, `rgroup_bonds`, `rgroup_unused`, `rgroup_attachment_guessed`). Each code has one severity (`SEVERITY`: error, warning or info) and issues are sorted errors first. A fixable issue names the analysis command that repairs it in `fix` (`wedges` for the wedge codes, `expand` for abbreviation codes) instead of carrying a transaction, so the fix is computed against the drawing as it is when the person clicks. Derived-only noise (`query_ignored`, the InChI remarks) is left out (`SKIP`), and atoms with `ignore_warnings` drop the issues that name only them.

## 92. Metal cations are not valence errors · _v0.6.0 (services/chem/perceive.py _valence)

RDKit 2025.09 reports `HasValenceViolation` for a bare Na+, so every salt drawn as Na+ and an anion showed a valence error (it predates this phase). For a charged atom the isoelectronic allowed list alone now decides; RDKit's flag still counts for neutral atoms.

## 93. Query atoms and bare stars are generics, not unknown labels · _v0.6.0 (services/chem/convert.py _query_label, _new_atom; services/chem/v3000.py)

An any-atom carrying an atom list or a generic query class was reported as `unknown_label`, and so was a bare `*`, which FORMAT defines as any atom or an attachment point (every R-group member drawn with a stub showed it). Both now count as generics like R or Hal, shown literally in the formula as `[N,O]` or Q. The V3000 writer had listed one lossy warning per aromatic atom and an unknown-label warning per list atom; it now names all lossy atoms in one warning and stays quiet about atoms that are queries by design.

## 94. The isotope pattern is a convolution merged at 0.01 Da · _v0.6.0 (services/chem/isotopes.py from_counts, pattern, parse_formula; routers/analysis.py isotope routes)

Per element, the isotope masses and abundances come from RDKit's periodic table (through `mass.isotopes`), raised to the element count by repeated squaring (`_power`) and convolved element by element (`_convolve`). During convolution peaks within 0.001 Da (`FINE`) are merged and those under 1e-7 of the top (`KEEP`) are pruned, which keeps a 5.7 kDa peptide formula to 7 ms. The result is merged within 0.01 Da (`MERGE`, unit resolution with fine structure folded) and cut under 0.1 percent of the base peak (`THRESHOLD`, adjustable 0 to 100 on the route). Atoms with an isotope set count as one fixed mass. A charge removes the electron mass and divides m/z by |z|. Adducts for a neutral species are [M+H]+ (proton 1.007276), [M+Na]+ (Na minus an electron) and [M-H]-; an ion gets only [M]z with its sign. The formula route reads D and T and a charge suffix such as `+` or `2-`, and limits a pattern to 20000 atoms. Checked: CH2Cl2 M+2 63.92 percent, C6H5Br M+2 97.45, C60 M+1 64.9, ibuprofen 206.1307 (100), 207.1341 (14.34), 208.1367 (1.36). The older `mass.isotope_pattern` (entry 50) is unchanged and still feeds `/api/chem/properties`; the Analysis panel's plot reads the new routes.

## 95. The analysis router: a fragment or a document in, one transaction out · _v0.6.0 (routers/analysis.py source, finish, run; app/main.py)

Every POST takes its structure either stateless (`fragment`, optional `expansions` and `members`) or from an open document (`doc` with `object` or `objects`), in which case expansions and R-group members come from the document and new ids are checked against every id in it. Commands that change the drawing return `tx: {label, ops}` with paths from the document root, for the window to commit as one undo step after checking the fragments did not change while it waited; with `doc` and `apply: true` the engine applies it itself (origin `user`) and adds `applied: {tx, rev}`, and `apply` without `doc` is a 422. Errors match the chem router because the validators are reused (`chem._fragment`, `_expansions`, `_bond_length`, `_num`, `MAX_TEXT`): 422 with a sentence for the person, 404 for an unknown doc or object, 409 when the document refuses, 413 over 20 MB; in a per-fragment read a failing fragment gives `{error}` in its slot instead of failing the call. Routes are async and run chemistry in a worker thread (`asyncio.to_thread`) so `apply` can await the store. The router carries full `/api/analysis/...` paths, so main.py includes it after `reactions` with no prefix.

## 96. Four analysis tools on the MCP server · _v0.6.0 (routers/mcp.py t_properties, t_check_structure, t_stereo, t_substructure, _analysis_source)

`properties`, `check_structure`, `stereo` and `substructure` are read-only and outside `MUTATING`, so they never ask the person; `doc` may be left out when exactly one drawing is open. They reuse the analysis router's source rules through `_analysis_source`, which imports the router lazily so mcp.py does not load RDKit at import. Each answers text lines for the agent plus `structuredContent` with the same JSON as the route. `substructure` without a pattern is an `isError` that names `smarts` or `query_object`. `INSTRUCTIONS`, `WORKFLOW`, `GUIDE` and the `get_context` description now name the reaction and analysis tools and the chemistry commands, which closes the gap noted in entry 75; only the atom and bond tools remain for `DRAWING_FROM` (0.8.0). The server has fourteen tools; `./formchem agents sync` regenerated the tools reference and the manifest.

## 97. build_app names package.json when the Tauri CLI is missing · _v0.6.0 (build_app)

`frontend/package.json` never listed `@tauri-apps/cli` (frontend log 1 recorded that the build scripts would call the CLI themselves), so on a fresh checkout `npm ci` installed no `tauri` binary and `./build_app` stopped on the owner's Mac with "the Tauri CLI did not install; run ./build_app --reinstall", which a reinstall could never fix. The CLI is now a pinned dev dependency (frontend log 133), and the message says the CLI is not in `frontend/node_modules` and to check that package.json lists `@tauri-apps/cli` in devDependencies before `--reinstall`. The check after it is unchanged: the CLI's major.minor must equal the `tauri` crate's in `src-tauri/Cargo.lock` (2.12.6 against 2.12.7 passes), and each `@tauri-apps/plugin-*` package must share major.minor with its `tauri-plugin-*` crate. `setup/install_desktop` and `desktop_check` needed no change; they already ran `npm install` and compared versions.

## 98. build_app bundles the template library when it freezes the engine · _v0.6.0 (build_app freeze)

Entry 76 added `backend/app/data/templates` as `templates` data to `setup/freeze_backend` and its `.bat` twin, but `build_app` runs PyInstaller itself and missed it, so a desktop app built with `./build_app` had an empty template library (`templates.builtin_dir()` reads `config.resource_dir() / "templates"` when frozen). It now passes the same `--add-data`. `build_app.bat` goes through `setup/desktop_build.bat` and `freeze_backend.bat`, so Windows already had it. Not run here (no pyinstaller or Tauri on this machine). The owner ran `./build_app` on macOS arm64 (Python 3.14.6, Node 24.16, Rust 1.97.1) after the CLI pin, and the desktop app built; the frozen engine at runtime (the template library in particular) and the native macOS menu were not reported on.

## 99. The macOS engine is a flattened one-folder, unpacked once at install · _v0.7.0 (setup/freeze_backend, setup/lib.sh fc_flatten_engine, fc_sign_engine, fc_engine_folder; build_app freeze)

The owner's macOS app took about 30 seconds to open. The engine was a PyInstaller `--onefile` sidecar, which unpacks everything (314 MB, 1280 files, 417 shared libraries: RDKit, Indigo, numpy, Python) into a new `_MEIxxxxxx` folder at every launch, and macOS scans every new unsigned library each time. Python itself is not slow: from source the engine prints its address in about 0.46 s, frozen one-file in 1.51 s, frozen one-folder in 0.54 s (medians on this Linux machine). The fix is FormVis 2.9.0's layout (Apache-2.0, same owner): on macOS `freeze_backend` and `build_app` freeze `--onedir` (with `--codesign-identity` and the entitlements when `APPLE_SIGNING_IDENTITY` is set), and `fc_engine_folder` copies the result to `src-tauri/engine`, flattens it and runs `--selfcheck`. Flattening (`fc_flatten_engine`) replaces every symbolic link with a copy and `_internal/Python.framework` with a plain `_internal/Python`, because a bundle resource may hold neither; on Linux it grows the folder from 314 to 426 MB. `fc_sign_engine` signs every Mach-O file that PyInstaller left unsigned. The pipes use `grep ... >/dev/null` rather than `grep -q`, because build_app runs with `pipefail` and an early grep exit would turn a match into a failure. Linux and Windows keep the one-file sidecar: deb, rpm and AppImage put resources in `/usr/lib/FormChem/` while the binary sits in `/usr/bin`, so the shell would need a third place to look, and none of it can be bundled and tested here. On Linux the one-folder would save about 1 s.

## 100. The dev, check and clean scripts know the engine folder · _v0.7.0 (setup/desktop_dev, setup/desktop_check, setup/clean, setup/clean.bat, formchem, .gitignore)

On macOS tauri-build checks resources, so `cargo check`, `cargo build` and `tauri dev` need `src-tauri/engine` to exist, just as Linux needs the sidecar file. `desktop_dev` freezes when `src-tauri/engine/formchem-engine` is missing (a stale one-file binary no longer counts). `desktop_check` fails on macOS when the folder exists but has no program, a symbolic link or a `.framework`, the three things a bundle cannot carry. `clean` and `clean.bat` remove the folder, `.gitignore` lists it and the `freeze` help line of `./formchem` says where it goes.

## 101. Nothing in the engine's own start was deferred · _v0.7.0 (formchem_engine.py, app/main.py)

`python -X importtime` up to the address line: about 0.42 s of imports (fastapi and uvicorn 0.19 s, `rdkit.Chem` 0.06 to 0.10 s, the rest of `app.*` 0.14 s), then the lifespan (discovery file, one glob, terminal binding, a history task that sleeps first). Indigo, templates, the command catalogue, agent lookup and notices already load lazily. RDKit is imported at module level by twenty chem modules and through them by three routers; deferring it would save about 0.1 s and restructure those routers, and the first drawing needs RDKit anyway, so it stays. `serve()` calls `runtime.start_logging` twice; harmless and left.

## 102. A 2D layout gets a score for crowding, crossings and labels · _v0.7.0 (services/chem/layout_score.py shape, evaluate, score_mol, Score)

The Taxol test showed substituent labels touching around the taxane core. `shape(mol)` and `evaluate(shape, pts)` score coordinates scaled so the median bond is 1. Hard terms: non-bonded pairs closer than 0.5 (`close`, weight 10), proper crossings of bonds that share no atom (`cross`, 10), atoms within 0.35 of a non-incident bond (`near`, 5) and label conflicts (`label`, 3). The soft term, a tie-breaker, sums (1 - d)^2 over non-bonded pairs closer than 1 and 2 x (0.4 - gap)^2 over label boxes less than 0.4 apart. The label model follows the window's renderer with the default journal-1996 style (10 pt Arimo on a 14.4 pt bond, hetero hydrogens shown, terminal carbons as line ends): every non-carbon is labelled, plus isolated, isotopic or radical carbons; a box is 0.5 per capital and 0.38 per lower-case letter wide, plus the H and its count on the side `labelSide()` would choose, plus 0.3 for a charge, half height 0.25, so a one-letter label takes about 0.62 x 0.62 bond lengths. `Score.crowded` lists the atoms involved for the refinement. numpy is imported directly here for the first time; it was already bundled through RDKit and listed in THIRD-PARTY-NOTICES.txt. `score_fragment` returns null above 600 atoms, where the pairwise arrays grow too large.

## 103. Several layout candidates, CoordGen first among equals · _v0.7.0 (services/chem/layout.py depict, _candidates)

The candidates are CoordGen, RDKit's native layout with and without ring templates, the native layout with sampled rotatable-bond flips (seeds 1 and 2, ten samples, up to 150 atoms), each also straightened when no atoms are fixed. The winner is the first candidate, in that order, whose total is within 0.5 of the lowest, so CoordGen stays the house style unless another is clearly better. CoordGen has no seed: twelve random atom renumberings and all four precision presets gave the same Taxol and vancomycin layouts, so the variety comes from RDKit's flips. RDKit runs with `bondLength=1.0` so a coordinate map of fixed atoms matches CoordGen's unit bond. Above 300 atoms `depict` is plain CoordGen as before. `depict` now returns the chosen Score and takes an optional `reference`; the old callers ignore both. When every score is not a number (H2 in a reaction SMILES did that), it falls back to the first candidate. `query.from_smarts` uses `depict` too, so SMARTS inserts look like SMILES inserts, and the layout route adds `score` to its answer (the window ignores it).

## 104. Crowded substituents swing on their hinge bond · _v0.7.0 (services/chem/layout_refine.py refine)

No candidate avoids Taxol's clashes (the C1 OH touching the C2 ester O, the C4 acetate O touching that same O), so `refine` moves branches. For every acyclic bond the smaller side is a branch hinged on the other atom; only branches that hold or hinge on a crowded atom are tried. Moves rotate by plus or minus 12, 24 or 36 degrees (cost 0.1, 0.25, 0.4) or mirror the branch across its hinge bond (single bonds, two atoms or more, cost 0.05), plus 0.01 per branch atom; a move is kept when the total drops by more than its cost and the hard part does not rise. Guards: the smallest angle at the hinge stays at least 60 degrees (45 at a four-connected hinge) or no smaller than it was, every double bond keeps its substituents on the same side (E/Z never changes), and atoms fixed by a partial Lay Out never move. At most six greedy passes, and work is capped at max(40, 6000 / atoms) evaluations: a count, not a clock, so the result is the same on every machine and hash seed. Results (total, then close/cross/near/label): Taxol 10.14 (0/0/0/3) to 0.68 (0/0/0/0) in 98 ms, erythromycin 3.26 to 0.07, vancomycin 7.31 to 0.76 in about 180 ms; benzene, aspirin, cholesterol and the cyclophane give byte-identical fragments to 0.6.0. Every CIP label and the canonical SMILES were unchanged in all ten test molecules. Morphine stays at 40.68: every candidate crosses the bridge over a ring bond, and the moves only touch acyclic branches.

## 105. Clean Up picks the candidate nearest the drawing · _v0.7.0 (services/chem/layout.py clean, depict reference)

Clean Up re-lays out each component and fits it back over the drawing, so its contract is to stay close to what was drawn. `depict(mol, reference=drawn)` picks, among the candidates with the lowest hard penalty, the one nearest the drawn coordinates (rigid fit with reflection), and refines only when that one still has a hard problem. On jittered drawings of six molecules the new Clean Up never moved atoms further than the old one. Wedges are untouched by the layout: insert and import derive them from the final coordinates, and the layout route still flips them through `restereo`.

## 106. One table of formats drives menus, warnings and reports · _v0.7.0 (services/chem/formats.py TABLE, FEATURES, ALIASES, get, by_extension, loses, describe)

Each format is one record: id, name, extensions, mime, read and write, binary, multi, reactions, options and `loses` (feature codes from `FEATURES`, plus `loses_v2000` for the molfile family). `GET /api/formats` serves `describe()`, so the window's "this will lose" list before saving and the writers' report after saving read the same table and cannot disagree. Ids: molfile (auto V2000 or V3000), molfile3000, sdf, rxn, rdf, smiles, cxsmiles (option `coords`), rsmiles, smarts, inchi, inchikey (write only), cml, cdxml and cdx (binary). Aliases (`mol`, `sd`, `smi`, `v3000`, `reaction_smiles` and the rest) resolve through `get`. `fchem` is not in the table: it has its own save path.

## 107. Report items share one shape everywhere · _v0.7.0 (services/chem/report.py item, collect, SEVERITY, TEXTS, INTERNAL)

An import or export report item is `{code, count, text, severity, atoms?, bonds?, objects?}`. Codes are stable, so the window can key translations on them later; `text` is a short English sentence. Severity is `info` for routine changes (coordinates generated, abbreviations expanded, written as V3000), `warn` for real loss and `error` for a record or structure that failed. `collect` merges items by code (adding counts and ids), drops internal notes (`INTERNAL`: reaction_arrow, query_ignored, conditions_comment) that earlier readers used for their own bookkeeping, sorts error, warn, info and caps the list at 200. Strings become `note` items, so old readers that return plain warnings still fit.

## 108. One writer per format, with a report of what was left out · _v0.7.0 (services/chem/writers.py export_document, export_fragments, Exported, ExportError, _Writer, LOSS_CODES, LOSS_TEXTS)

`export_document(doc, fmt, scope, page, ids_, options)` builds a scope (a page, the selection with groups expanded, or every page; atom ids are refused) and `export_fragments` does the same from loose fragments, objects and reaction records, so the routes, the CLI and the MCP tools of 0.8.0 share one path. `Exported` carries the body, the mime, a suggested filename (the single named structure's name, else the document title, made safe) and the report. The writer counts what the format cannot hold (enhanced stereo, queries, R-groups, data, names, maps, styles) from the scope itself and words it with the format's name; `note_annotations` reports text and graphics that no written reaction step used. Molfile switches to V3000 by itself past 999 atoms or bonds, or for AND/OR groups, queries, R-groups, dative or hydrogen bonds; forcing V2000 strips stereo groups first, because RDKit would otherwise switch to V3000 silently. Several structures on a page become one molfile with an info item; RXN writes the first step only; queries refuse plain SMILES with `query_refused`. The molfile chiral flag is written only when the fragment says `chiral: "absolute"`, as FORMAT says.

## 109. CDXML and CDX go through Indigo's document JSON · _v0.7.0 (services/chem/cdxio.py read, write, _Frame)

Indigo 1.49 reads CDXML and CDX with `loadMolecule` (then `loadReaction`) and can describe the result as KET JSON with structures, arrows, plus signs and styled text, so the reader walks the KET document rather than the XML, and the clean-room rule (no vendor code, text or sample files) holds. KET arrow modes map to FormChem arrow types, text keeps bold, italic, underline, sub, sup and size, and reaction steps are perceived from the geometry with `reactions.perceive_page`. The writer builds one KET document (structures as V3000 through Indigo, arrows, plus, text) and saves it with `cdxml()` or `b64cdx()`. What Indigo cannot carry is reported, not faked: colours and fonts (it writes Arial and Times), the bond length (it writes 30), line breaks in text (read back as spaces), curved arrows (written straight, `arrow_straightened`), shapes, brackets, tables, TLC plates, images, fragment names and data, R-group members on reading, and query structures in CDX ("Unsupported type 17"). Indigo's `loadKetDocument` handles macromolecules only and is not used.

## 110. RD files and CML are FormChem's own readers and writers · _v0.7.0 (services/chem/rdfio.py, services/chem/cml.py)

RD files hold `$RFMT` and `$MFMT` records with `$DTYPE`/`$DATUM` fields (with `+` continuation lines); a field whose name ends in CONDITIONS is read as the step's conditions, and each written step carries `RXN:CONDITIONS`. Every other structure becomes an `$MFMT` record with its data, and R-group members stay inside their scaffold's V3000 record instead of also being written as records of their own. CML writes the dialect the reader accepts: each molecule once, a `reactionScheme` or `reactionList` that refers to molecules by `ref`, `propertyList` as data, `label` for R and pseudo atoms, and a `conditionList`. Enhanced stereo, queries, R-group definitions and map numbers are not written to CML.

## 111. The readers keep annotations and every reaction step · _v0.7.0 (services/chem/io.py read_text, read_file, read_bytes, ParseResult; services/importers.py import_file; services/chem/scheme.py)

`ParseResult` gained `objects` (arrows, plus signs and text from CDXML and CDX), `reactions` (every step when a file holds more than one) and `report`. New inputs: RD files, `.sma` files of SMARTS lines with optional names (chirality drawn as wedges), InChI lines with a name, and reaction lines (a line with two `>`) in SMILES files. `importers.import_file` keeps the annotations and lays several steps out as chains (`scheme.layout`), continuing a row when a step starts from the last products, and stores the report in `meta.imported.report`; `warnings` stays as the report texts for older callers. Documents read at most `MAX_RECORDS = 1000` records (about 1.1 s); batch work must use the stream reader (entry 114). The old `io.split_components`, `_indigo` and the `cdx_dropped` and `cdxml_dropped` codes are gone.

## 112. What the round-trip corpus found and fixed · _v0.7.0 (services/chem/cdxio.py, query.py, io.py, scheme.py)

Fourteen documents (benzene, aspirin, caffeine, L-alanine, Taxol, sodium acetate, tetramethylammonium, chloroform-d, an AND pair, an atom-list query, a Markush scaffold, an esterification with conditions, a two-step scheme, a drawing with text and a curved arrow) were exported to every format and read back, comparing canonical and isomeric SMILES, CIP labels, CXSMILES, charges, isotopes, queries, R-groups, names, data, text, arrows and steps; the corpus lives outside the repository and takes about 3 s. Fixed on the way: `loadReaction` turned every single molecule into a reaction, so `loadMolecule` goes first; structures without a chiral flag came back as racemic AND groups, so the writer sets the flag for absolute stereo and an ABS-only group read back becomes `chiral: "absolute"`; element lists came back as a pseudo atom "C,N,O"; a salt was split into one KET molecule per ion on writing; forward arrows came back open-headed; text sizes were written on every run. RDKit wrote some three-coordinate centres of a SMARTS query with inverted parity (Taxol lost three), so `to_smarts` checks its text against the query and inverts those centres. InChI read Taxol's amide back as an iminol, so acyclic iminols from InChI become amides again. A two-step scheme read from RD or SMILES had its intermediate twice, so consecutive steps whose reactant matches the previous product (canonical SMILES) share it. Every loss left is named by a report item; the table is in `docs/FORMATS.md`.

## 113. The export and format routes · _v0.7.0 (routers/documents.py export_document; routers/chem.py formats, export_fragments, export_options, parse)

`GET /api/documents/{id}/export?format=&scope=&page=&ids=&options=&as=` answers the file body by default, with `Content-Disposition` (both `filename` and `filename*`), `X-FormChem-Filename`, `X-FormChem-Format` (the format actually written, so a molfile that switched says `molfile3000`) and `X-FormChem-Report` (URL-encoded JSON, at most 8 KB, halved and then replaced by one `report_truncated` item), all listed in `Access-Control-Expose-Headers`; `as=json` answers `{format, filename, mime, binary, text | base64, report}`. Failures are 422 with `{detail: {message, report}}`. `POST /api/chem/export` takes fragments, objects, reactions and expansions validated like `/api/chem/convert`. `POST /api/chem/parse` takes `base64` for binary data and sniffs CDX by its `VjCD0100` signature when no format is given. GETs need no window key; POSTs do, like every other POST.

## 114. One stream reader for batch work · _v0.7.0 (services/chem/stream.py iter_records, Record, convert, explain)

Building drawable fragments costs about 1 ms a record (10,000 SD records took 11.1 s through `io.read_file`), so batch work never builds them. `iter_records(path | text | file, fmt)` yields `Record(index, mol | None, name, block, error)` for SD, molfile, SMILES, CXSMILES, InChI and RD files, with SD data parsed lazily (`.data`), gzip read transparently and `#` comment lines skipped. `convert(source, to, out, fmt, limit)` writes SMILES, CXSMILES, InChI, InChIKey, SD or molfile and returns `{records, written, failed, seconds, to}`; 10,000 records to SMILES take 0.73 s. A failed record keeps its index and name, and `explain` gives RDKit's own reason ("Explicit valence for atom # 0 C, 5, is greater than permitted") by routing RDKit's error log to a captured `sys.stderr` while it parses that record again. That swap is process-wide for a moment: fine in the CLI and a single call, but in the engine's thread pool another thread's stderr could land in the capture.

## 115. The file write route trusts the window key and an extension list · _v0.7.0 (routers/files.py write_file, _target, SUFFIXES, WRITE_LIMIT)

In the desktop shell the window shows the native save dialog and asks the engine to write, because the webview cannot. `POST /api/files/write {path, text | base64, picked}` needs the window key, an absolute path, an existing parent folder, a target that is not a folder and an extension from `SUFFIXES` (pictures, chemistry and data text formats; `.fchem` stays on the store's save path); it writes atomically through `core/files.write_atomic`, up to 200 MB. Paths outside the home folder are refused unless `picked` is true. The engine cannot prove a native dialog produced the path: `picked` is the window's word, and the real boundary is the window key (agents on `/mcp` do not hold it) plus the extension list (no dotfiles, scripts or binaries). A stronger design, a Rust command that shows the dialog and registers the grant with the engine, is left for later.

## 116. The engine reads the drawing kept inside pictures · _v0.7.0 (services/embedded_source.py extract, from_svg, from_png, from_pdf, from_eps, open_picture; services/store.py open; routers/documents.py upload_document)

Exported pictures can carry the drawing as a plain document.json (one page, the exported objects, `meta.embedded`), under the mime `application/x-formchem+json`: SVG in `<metadata id="formchem-source">` as base64, PNG in an uncompressed iTXt chunk with that keyword (the compressed flag is also accepted), PDF as an uncompressed `/EmbeddedFile` named `drawing.fchem.json` (so both readers find it by a byte search; its length is found past the nested Params dictionary), and EPS in `%FormChemSource:` comment lines. `open_picture` validates the payload with `model.validate`, gives the document and page new ids and the file stem as title, and keeps object ids; a picture without a drawing is refused with a sentence that says so. Store.open and the upload route call it for `.svg`, `.png`, `.pdf` and `.eps`.

## 117. fontTools subsets and outlines the label fonts · _v0.7.0 (services/pictures/fonts.py subset_woff, outline, advance, face, pdf_base; requirements.txt, requirements_macos.txt, setup/freeze_backend)

SVG export embeds WOFF subsets of Arimo and Tinos as `@font-face` data URIs, keeping `kern` and `liga`, with timestamps not recalculated so the same drawing gives the same bytes; text stays text and the family list falls back to Arial, Helvetica or Times in programs that ignore `@font-face`. The OFL 1.1 allows embedding subsets. Arimo is a variable font, so it is instanced to static 400 and 700 with `fontTools.varLib.instancer`, cached per process; weight 500 maps to regular and 600 or more to bold, the same rule in SVG, PDF and EPS. PDF and EPS draw labels from the glyph outlines (`outline`, `advance`), without kerning pairs, a sub-pixel difference on short labels. fontTools 4.69.1 (MIT) is pinned in both engine requirement files and is the one new dependency of 0.7.0; `freeze_backend` and its `.bat` twin pass `--collect-submodules fontTools`, because fontTools loads its table modules by tag at run time. Without fontTools `/api/pictures/capabilities` says `fonts: false`, SVG embeds the full TTF faces, PNG still works and PDF and EPS draw everything except text, with a warning. svglib and cairosvg (LGPL-3.0, native cairo) and reportlab (large, and its PostScript backend cannot embed TrueType) were rejected.

## 118. The export SVG becomes a display list · _v0.7.0 (services/pictures/svgdraw.py Reader, read, Drawing, Item, parse_transform, path_segments)

The PDF and EPS writers do not interpret SVG themselves. `read` turns the export SVG, which the window built from its own renderer, into a display list of filled and stroked paths, text runs and images in page coordinates. It covers exactly what that SVG uses: paths with arcs, line, polyline, polygon, rect with rx, circle, ellipse, text and tspan with absolute positions and text-anchor chunks, image data URIs, transforms, clip-path rectangles, opacity, dashes, caps and joins. Gradients become their mean colour with a warning. Anything else is skipped with a warning rather than guessed.

## 119. FormChem writes its own PDF · _v0.7.0 (services/pictures/pdf.py write, path_ops, _Images)

PDF 1.7 with Flate content streams, an ExtGState per opacity, images as Flate RGB with an SMask (or DCT for JPEG, through Pillow when it is present), labels as glyph outlines and an invisible text layer (render mode 3, base-14 Helvetica or Times, metric twins of Arimo and Tinos) so pdftotext, search and copy work. The source goes in as an `/EmbeddedFile` with `/AFRelationship /Source`, listed in `/Names /EmbeddedFiles` and `/AF`. Checked with pdfinfo, pdftotext, pdfdetach, pypdf and `qpdf --check` (no errors), and pdftoppm renders match the PNG. Pillow comes with RDKit and is not pinned; without it a placed picture is left out of PDF and EPS with a warning.

## 120. And its own EPS · _v0.7.0 (services/pictures/eps.py write, PROLOG)

Level 2 EPSF-3.0 with a tight `%%BoundingBox`, the same path operators as the PDF from the same display list, outlined labels, ASCII85 images composited on white (EPS has no transparency; a warning says so) and the source in `%FormChemSource:` comment lines. No Ghostscript was available, so EPS was checked by reopening its source, not by rendering it.

## 121. The pictures router · _v0.7.0 (routers/pictures.py capabilities, subset_fonts, convert; app/main.py)

`GET /api/pictures/capabilities` answers `{formats: ["eps", "pdf"], fonts}`. `POST /api/pictures/fonts {faces: [{family, bold, italic, text}]}` answers WOFF subsets as base64 and lists the faces it could not find. `POST /api/pictures/convert {format, svg, source, title}` answers `{base64, mime, warnings}`. Both POSTs need the window key. main.py includes `files` (imported as `file_writes`, because `app.core.files` is already in scope) and `pictures` on their own lines after the existing routers.

## 122. Standardise is one pipeline in a fixed order · _v0.7.0 (services/chem/standardise.py run, STEPS, ALIASES)

Steps always run as cleanup, normalise, salts, largest, reionise, neutralise, tautomer, isotopes, stereo, strip_h, whatever order they are given in, so the same choice gives the same result in the window, the route and the CLI. The default set is cleanup, normalise, salts, reionise, neutralise and strip_h; `largest` is off because on a page it would keep one molecule of a whole scheme. Each step reports whether it changed anything (by canonical SMILES before and after, about 2 ms a record and most of the cost), a short detail ("removed Na+", "charged atoms 1 to 0") or its error; a failing step is skipped, never fatal. The fragments in scope are standardised together as one molecule, so a drawn Na+ beside a benzoate is a salt. The tautomer step keeps sp3 and double-bond stereo (`tautomerRemoveSp3Stereo` and `tautomerRemoveBondStereo` false), because with RDKit's defaults alanine lost its stereocentre. The window path skips perceive.prepare's sanitising (`SANITIZE_ALL` minus `SANITIZE_CLEANUP`), because RDKit's clean-up would rewrite N(=O)=O as the charge-separated nitro before the cleanup and normalise steps could report it. The UI says Standardise, as the rest of the app is British; the CLI also accepts `--standardize` and the -ize step names.

## 123. Standardised structures are written back as one transaction · _v0.7.0 (services/chem/standardise.py _fragment_ops)

Each RDKit atom carries an int property (`fc_std`) indexing a table of fragment, owner atom id and drawn flag. The Normalizer's reactions drop atom properties, so after each step any atom without it gets it back from a graph match of the skeletons, preferring the match that agrees with the atoms that kept theirs. Write-back deletes removed atoms and their bonds; sets charge, isotope (clearing D and T labels) and radical changes; rewrites bond orders only where the aromatic-model bond type changed, plus every bond of an aromatic system that holds a changed atom, from a fresh Kekule structure (that is how 2-hydroxypyridine becomes a correctly drawn 2-pyridone without touching an untouched benzene); pins hydrogens only where the window's valence model would read the new atom wrong; and clears element-like labels (OH, NH3+) on changed atoms so the renderer redraws them. A fragment that loses every atom leaves its page or group (an emptied group goes too) and the reaction roles. Wedges are cleared by the stereo step or when their bond stops being single. Changes inside an abbreviation are computed but not drawn, with an `abbreviation_kept` warning.

## 124. The standardise route · _v0.7.0 (routers/analysis.py standardise_steps, standardise_structures)

`GET /api/analysis/standardise` lists the steps with labels and methods. `POST /api/analysis/standardise` takes a fragment or a document with objects (the selection or the page, groups walked) and `steps`, and answers the per-step report, the SMILES before and after and `tx: {label, ops}` for the window to commit as one undo step, following entry 95's rules. The dialog previews by calling it without applying and commits on Apply after checking that no fragment changed meanwhile.

## 125. The engine draws in the journal style for the command line · _v0.7.0 (services/chem/depict.py svg, png, Style, font_file)

The window's renderer is TypeScript and not available in-process, so `./formchem render` draws with RDKit's MolDraw2DSVG and MolDraw2DCairo set close to the journal style: coordinates rescaled so the median bond is 1.5 A, then 14.4 pt bonds, 0.6 pt lines (`scaleBondWidth` off), an 18 percent double-bond offset, 10 pt Arimo labels when `frontend/public/fonts`, `FORMCHEM_DIST/fonts` or `FORMCHEM_FONTS` holds the font (RDKit's own font otherwise), black and white, a white background unless `--transparent`. SVG is sized in pt; PNG is 300 dpi with a pHYs chunk. It differs from the window: RDKit places labels and hydrogens itself, draws its own wedge and hash shapes, picks double-bond sides, has no aromatic circles or charge circles, and draws no FormChem text, arrows or styles. The Cairo library inside the RDKit wheel is covered by RDKit's row.

## 126. Properties run on a molecule as well as a fragment · _v0.7.0 (services/chem/props.py measure, compute)

`measure(mol)` holds what `compute(frag)` did after building the molecule, so `./formchem descriptors` reports exactly the Analysis panel's values and rounding without building drawings. The window's answers were checked unchanged on five structures.

## 127. Batch runners and the record adapter · _v0.7.0 (services/batch.py convert_file, batch, descriptors_file, render_file, Options, Summary; services/chem/records.py parse_chunk, document, write_document)

The runners are a library so the MCP `convert` and `batch_convert` tools of 0.8.0 give the same output as the CLI. Inputs that split into records (SD, SMILES, CXSMILES, InChI) are cut into chunks of 1000 and use a process pool (`--jobs`) only when there are at least two chunks; batch spreads files over the pool and gives a lone file the whole pool; output order always equals input order. The worker functions are module-level and picklable for the spawn start method of macOS and Windows. records.py reads through `stream.iter_records` only: the converter's own SD, SMILES and InChI readers were removed at integration, so there is one reader and no fallback path, and the 10,000-record outputs and failure CSVs were byte-identical before and after. Whole-document formats (CML, RXN, fchem) go through records.py's document writers; CDXML, CDX, RD and SMARTS output are not offered by the CLI yet and would go through `writers.export_fragments`. No empty output file is left when every record failed.

## 128. The command line · _v0.7.0 (app/cli.py main, USAGE; setup/convert, setup/convert.bat; formchem, formchem.bat)

`./formchem convert | batch | descriptors | render` run `python -m app.cli` from backend/ in the engine's venv, in-process, with no server or window. Paths are relative to the folder the person ran `./formchem` from (`FORMCHEM_CALLER_DIR`). Exit codes: 0 when at least one record was written, 1 when none was, 2 for bad arguments, 130 on Ctrl+C. Failures never stop a run; without `--errors` the first 20 are printed, with it every failed or warned record goes to a CSV (file, record, name, status, message), and `batch` always writes `formchem-batch-report.csv` when anything failed. `formchem.bat` passes `%*` untouched so comma lists survive cmd's argument splitting. `./formchem cli batch` (the window's command catalogue) and `./formchem batch` (files) are different commands; the usage text keeps them apart. The frozen desktop engine does not expose the CLI. Reference and timings: `docs/CLI.md`.

## 129. The engine takes quick command state and lets the window decide · _v0.7.0 (routers/commands.py state, execute)

The mirrored catalogue's `enabled` flags lagged behind keyboard edits (the window mirrored on registry changes and every two minutes), so agents were refused `undo` and `duplicate` right after a keyboard paste. `POST /api/commands/state {enabled, checked}` patches the mirror in memory (the file is rewritten by the next full mirror), and `execute` no longer refuses a command because the mirror says it is off: with a window connected the call goes to the window, which checks its registry and answers "X is not available right now: <why>". Without a window it answers NO_WINDOW as before. The mirror stays for `list_commands`.

## 130. Preferences, model and guide additions of 0.7.0 · _v0.7.0 (routers/system.py PREF_SHAPES; services/model.py Grid, Style.grid; routers/mcp.py GUIDE)

`scaleLabels` (bool) joins the settings store's shapes, so the Scale Labels and Text with Structures choice persists. The model gains the optional `Grid` TypedDict and `Style.grid` (FORMAT's Grid subsection); `_overlay` is unchanged and drops it from resolved styles, because a grid is only ever read from the document's own style. The agent guide names `scale-selection`, `scale-up` and `scale-down` and says zoom is only the view, so agents asked to make a structure larger do not zoom.

## 131. The i18n scanner reads template placeholders and t() wrappers · _v0.7.0 (setup/i18n_tool.py EXPR, T_CALL, keep)

The scanner skipped every string inside `${...}` of a template literal (how every HTML template passes text), lone lowercase words passed to `t()` and strings ending in a `{N}` placeholder, and it did not know the escaping wrappers `h()` and `x()`. It now visits placeholder expressions recursively, keeps every argument of `t()`, `h()` and `x()`, and no longer treats a closing `{N}` as code. The scan grew from 220 to 502 strings, 243 of them older than this version (Home, Help, About, Agents, Preferences, the stoichiometry and check panels, the find count). Some scanned strings are not UI text (MIME types, PNG chunk names, font keys, CSS font shorthands, report lines), so `NOT_TEXT` and three narrow `NOT_TEXT_RE` rules drop them; the bare word "in" stays out because keying it would translate the inch unit in the unit menus. `KEYED_WHOLE` keeps the pieces of toasts built from parts out of the scan, because their whole sentences are keyed instead (frontend log 186).

## 132. Import reads a file for insertion without opening it · _v0.7.0 (routers/documents.py import_for_insert, _read_for_insert, _insert_number; services/importers.py read_for_insert, can_insert, grid, _left_out, INSERT_LIMIT, INSERT_MAX; services/chem/io.py)

File > Import puts a file's contents into the drawing that is open, so the engine must read it without adding a document to the store, the recent list or the Imports folder. `POST /api/documents/import` takes JSON `{path, bond_length?, limit?}` (an absolute path, from the desktop dialog or an agent) or a multipart `file` with `?bond_length=&limit=` (the browser; the upload lives in a temporary folder), needs the window key, and answers `{name, format, document, media, keep_style, structures, report, warnings}`. It refuses relative or missing paths, kinds outside the import list plus `.fchem` and the four picture kinds, and files over 50 MB. `read_for_insert` sends chemistry files to `import_file` with the target drawing's bond length and at most `limit` records (default 50, at most 1000), `.fchem` files to `package.read` (media come back as data URLs up to 16 MB, the same carrier the clipboard uses) and pictures to `embedded_source.open_picture`. Only the first page with content is inserted (`pages_left_out`), and pictures inside an embedded drawing cannot come along (`pictures_left_out`), both warn. Inserted structures are laid out by `grid()` as a table (column widths and row heights from what they hold, as many columns as fit the page width), while File > Open keeps the old row flow. `_left_out` replaces io's `truncated` item with `left_out` (warn, count = records left out): "Inserted 50 of 120 structures; 70 were left out. Use File > Open to open the whole file as a drawing of its own."; io's SD reader now gives that count. `keep_style` is false for chemistry files (they take the target's style, as pasted SMILES does) and true for drawings and pictures. A plain picture without a drawing is refused; Insert > Image places pictures.

## 133. Every agent write answers with the structure and a picture · _v0.8.0 (services/agent_out.py write_result, structure_of, row_line, _row, RESULT_SIZE)

Spec 9.1 asks that every write return the resulting structure plus a rendered image, so the agent can check its work without a second call. `write_result(doc_id, tx, ids, text, extra)` is the one place that shapes it for the draw tools, the document tools and all 14 edit tools: content is a text block (the tool's sentence, "(rev N, one undo step)" when a transaction landed, one `row_line` per touched object, and a "Picture:" line naming the renderer) and an image block; `structuredContent` holds `doc`, `rev`, `changed`, `undo` ("one step" or null), `objects` (per fragment id, kind, atom and bond counts, SMILES, CXSMILES, InChIKey, formula, MW, warnings and valence errors; a group lists its fragments; a deleted id says `gone`), `image` and the tool's own `extra`. Rows come from the derived cache after the transaction (`STORE.derive_now`, which derives at once when the cache is stale), so the SMILES is the engine's, not the agent's input echoed back. The picture is a PNG of the touched objects fitted into 640 x 480 at 144 dpi; a render failure never fails the write: the image is left out and the text says why. The sentence ending is added once (`rstrip(". ")`), after an early version doubled it.

## 134. render asks the window, which draws what the person sees · _v0.8.0 (services/agent_out.py render_image, selection, WINDOW_WAIT, SCOPES; services/bridge.py READ_ONLY)

The engine has no renderer of FormChem's own (it is TypeScript), and a picture an agent checks must be the one the person sees, arrows, plus signs, text, brackets and display preferences included. So `render_image` sends the whole document, its derived cache, the page and the ids to the window as the window tool `render` (`bridge.window_call`), and the window draws it with the export renderer (frontend entry 187). Scopes: `object` (ids, checked against the drawing first), `selection` (the window tool `selection`, which must name this drawing) and `page` (every visible object in the page's order; an empty page is an error that names draw_from_smiles). Width, height and dpi are checked against 16 to 8192 px and 18 to 1200 dpi before anything is sent. `render` and `selection` joined `bridge.READ_ONLY`, so a background window that holds no drawing does not hold the call; `show` did not, because it opens a drawing. The wait is 25 s, long enough for a first PNG with font subsets on a throttled machine.

## 135. Without a window the engine draws the structures · _v0.8.0 (services/agent_out.py engine_picture, _fragment_mol, ENGINE_DPI; services/chem/depict.py)

With no window, a window error, or no answer in 25 s, the engine draws with `depict.svg` or `depict.png` (entry 125): the fragments in scope are combined with `Chem.CombineMols` from `perceive.prepare` molecules (falling back to `convert.to_mol`) so they keep their page positions. Arrows, plus signs and text cannot be drawn there; the result counts what was left out and says that an open window draws them. A requested width or height without dpi sizes the box directly; otherwise the natural size is drawn and shrunk to fit. Every answer names its renderer (`window` or `engine`), in the text and in `structuredContent.renderer`, so an agent never mistakes the journal-style fallback for the person's view.

## 136. Which drawing a tool acts on · _v0.8.0 (routers/mcp.py _doc_id, _active_doc, _show, _shown_text, _edit_doc, _DOC)

`doc` when given (an unknown id names list_open_documents); else the only open drawing; else the drawing the window shows (the `selection` window tool returns the active doc); else a ToolError asking for doc. The draw tools, `add_atom` and `add_reaction` make a new drawing when none is open and close it again when their input cannot be read, so a failed first call leaves nothing behind. The engine does not know which drawings a window has attached (a client's doc list fills only on transactions), so the window tool `show` is idempotent: it attaches and activates a drawing the window does not have yet, or any drawing when `focus` is true, and leaves Home. `_edit_doc` is `_doc_id` then `_drawing({"doc": id})`, which made the edit tools pick the shown drawing too (integration commit e2749ad); the 0.5.0 and 0.6.0 tools still use `_drawing` and `_analysis_source`, which need doc when several are open, a known issue left for a later change because it changes their behaviour.

## 137. New things go into free space, never after an arrow · _v0.8.0 (services/agent_out.py free_spot, GAP_BONDS, FIRST_BONDS; services/agent_draw.py _where, _overlaps, _box)

A structure dropped on top of others, or just after a reaction arrow where perception would read it as a product, is a silent error the agent cannot see. The text is parsed at the origin with the scored layout, its box measured with `geometry.object_box`, and `free_spot` puts it right of the page content, top aligned, two bond lengths clear, when that fits within the page width less its margin; otherwise below the content at its left edge. A page that holds any arrow always grows downwards (fix 7c86a6a). An empty page starts at the margin plus two bond lengths. When the agent gives x and y they are used as given, and an `overlap` note says the drawing covers objects already there. Bond length is the drawing's resolved style, so a drawing scaled on the sheet gets structures at its own size.

## 138. Drawing from text is one set of ops through the Insert Reaction path · _v0.8.0 (services/agent_draw.py structure_ops, reaction_ops, is_reaction, STRUCTURE_FORMATS, QUIET; routers/mcp.py _draw, t_draw_from_smiles, t_draw_from_molfile)

`structure_ops` reads SMILES, CXSMILES, molfile or SD text with `io.read_text` at the drawing's bond length (a molfile keeps its own coordinates, scaled; one without them is laid out), claims fresh ids against `reactions.used_ids` with `scheme._claim`, names the structure (numbered when the text held several), moves it to its spot and returns `set` and `ins` ops. A first word with exactly two `>` is reaction SMILES: `reaction_ops` parses it once with `scheme.parse` to measure the box, then calls `scheme.insert_ops` at the computed origin, exactly the Insert Reaction layout, so the scheme has its arrow, plus signs, agents over the arrow and the reaction step with roles. The `coordinates_generated` note is dropped as routine. `_draw` applies the ops as one transaction with the undo label Draw from SMILES, Draw from Molfile or Draw Reaction from SMILES, shows the drawing, and words the result through entry 133.

## 139. get_structure writes V3000 only when the structure needs it · _v0.8.0 (services/agent_out.py full_structures, FULL_FIELDS; routers/mcp.py t_get_structure, MOLFILES_IN_TEXT, STRUCTURE_ROWS)

One object (a fragment or a group, whose fragments are listed), the person's selection (`selection: true`) or every fragment, each with SMILES, CXSMILES, InChI, InChIKey, formula, average and monoisotopic mass, m/z for charged structures, elemental analysis, warnings and a molfile. The molfile goes through `writers.export_document(doc, "molfile", "selection", None, [fid])`, the same writer as File > Export, so it switches to V3000 by itself only for what V2000 cannot hold (entry 108: more than 999 atoms or bonds, AND and OR groups, queries, R-groups, dative or hydrogen bonds), and `molfile_version` says which. Loss items of warn severity from the writer join the fragment's warnings. The text shows at most three molfiles; `structuredContent` carries them all, up to 200 rows, with `more` for the rest.

## 140. validate and compute_properties are the spec's names for the 0.6.0 tools · _v0.8.0 (routers/mcp.py t_validate, t_compute_properties, _same_as)

Spec 9.1 names them validate and compute_properties; agents written against 0.6.0 call check_structure and properties. Both pairs stay: `_same_as` resolves the drawing the 0.8.0 way (entry 136) and then calls the 0.6.0 handler, so the answers are the same JSON. `validate` adds `valid`, true when no fragment has an error-severity issue and every fragment could be read.

## 141. convert and batch_convert run the command line's own runners · _v0.8.0 (services/agent_convert.py convert, batch_convert, steps_of, in_temp, _fresh, is_path, REPORT, TEXT_LIMIT, ROWS; services/batch.py)

Spec 9.2 asks that an agent's conversion equal the CLI's. Both tools call `services/batch.py` `convert_file` and `batch` with the same `Options` as `setup/cli.py` builds, in a worker thread, and `batch_convert` writes `formchem-batch-report.csv` in the output folder when any row failed, as `./formchem batch` does; `./formchem batch DIR --to sdf --out A` and `batch_convert` into B gave `diff -r` identical trees. `convert` input is text, or an absolute path when it looks like one and exists; text output is returned up to 2 MB, failures per record up to 50 rows. `standardise` takes true, `default` or step names through `standardise.parse_steps`. Neither tool writes over an existing file or into a folder that already holds files, the temporary folder included (fix 4f09649), so an agent cannot clobber anything even where consent is not asked. There is no progress channel (the HTTP server answers JSON, no SSE), so a long batch answers at the end; the stdio relay waits up to 900 s.

## 142. Save and close never lose the person's work · _v0.8.0 (routers/mcp.py t_new_document, t_open_document, t_save_document, t_close_document, t_list_open_documents; services/store.py default_target)

`save_document` writes to the drawing's own file, to an absolute `path` (`.fchem` added), or, with neither, to a free name in the Drawings folder. It refuses a path that exists and is not the drawing's own file, naming File > Save As in the window as the way to overwrite: the refusal is the consent path, so no overwrite dialog was needed. `close_document` refuses a drawing with unsaved changes, because only the person may throw changes away. `open_document` reads FormChem drawings, chemistry files and pictures with a drawing inside, does not open a file twice, and shows the drawing; `new_document` shows an empty one.

## 143. Every writing tool goes through the consent gate · _v0.8.0 (routers/mcp.py MUTATING, _mutating, _temporary)

new_document, open_document, save_document, close_document, draw_from_smiles, draw_from_molfile and the 14 edit tools are in `MUTATING`, so an outside agent's first change asks the person (Deny, Allow once, Always allow), and FormChem's own agent tabs are never asked, as before. `convert` asks only when `output` is outside `tempfile.gettempdir()`, `batch_convert` unless its output folder is there, which the generated tools reference shows as "approval-gated when it changes something". render, get_structure, validate, compute_properties, list_open_documents and get_atoms carry `readOnlyHint` and never ask. In the aspirin exit run the only question was the first draw_from_smiles.

## 144. The edit tools are pure builders · _v0.8.0 (services/agent_edits.py, EditError, merge_ops, Target, locate_atom, locate_bond; routers/mcp.py _edit, _touched)

Each tool is `fn(doc, args) -> (ops, info)` on a deep copy of the document, with no store, no window and no I/O, raising `EditError` with the next step in its text. `_edit` runs the builder in a thread, applies the ops through `_apply` (`STORE.apply` with origin `agent` and the agent's name, no coalescing key, so two calls never merge into one undo step), shows a drawing the call created, and answers through `write_result` with `edit` (what the builder reports) and `label`. A builder that changes nothing still answers, and says there is nothing to undo. `Target` turns a mix of atom and object ids into atoms per fragment plus whole objects, with their box and median bond length, so move, scale, align and clean_layout accept either. On 21 edit calls of the mcpedit run the revision rose by exactly one each time and the top of the undo stack carried the call's label.

## 145. add_atom picks the freest direction · _v0.8.0 (services/agent_edits.py add_atom, free_angle, _room_ops)

No neighbour: 30 degrees. One neighbour: the two 120 degree candidates (180 when the new or the existing bond is triple, or both are double). Two or more: the bisector of the widest gap. Candidates rank by distance to every other atom on the page (rounded to 0.01 bond length), ties by the more horizontal one, which gives the chemist's zigzag; when the best is within 0.75 bond length of another atom a 15 degree sweep picks the freest. The bond length is the fragment's median, else the style's. An atom with an explicit `hydrogens` count gives up as many as the bond order it gains, and a plain element-plus-H label (OH, NH2) is dropped when it gains a bond (`_room_ops`), so the label on the canvas and the chemistry agree. Without `bond_to` the atom starts a new fragment in free space, or at x and y.

## 146. add_bond sets an existing bond and merges fragments with care · _v0.8.0 (services/agent_edits.py add_bond)

The spec has no set_bond, so add_bond on two atoms already bonded sets that bond's order and wedge. Atoms of two fragments merge (atoms, bonds and stereo groups) into the one a reaction step, caption, arrow anchor or stoichiometry row refers to; when both are referred to, it refuses with the reason rather than break a scheme, and a fragment with R-groups is never merged away. A wedge or hash has its narrow end at atom1.

## 147. set_stereo rewrites wedges for R and S and mirrors for E and Z · _v0.8.0 (services/agent_edits.py set_stereo; services/chem/stereo.py rewedge)

R or S goes through `stereo.rewedge(frag, expansions, centres=[atom], cip={atom: label})`, the 0.6.0 wedge assignment, touching only that centre's wedges; when no wedge choice reaches the label, it refuses with the reason. E or Z is geometry: the smaller side of a chain double bond is mirrored across the bond's line with its wedges inverted (as Flip does), `either` is cleared, and the result is read back with perception before the ops are returned. Ring double bonds are refused. Checked on (R)-2-butanol: one wedge written, the derived cache read R and the stereo tool `CC[C@@H](C)O`.

## 148. replace_substructure matches like search and is checked against RDKit · _v0.8.0 (services/agent_edits.py replace_substructure, fragment_diff_ops; services/chem/search.py query_from; services/chem/layout.py compute_coords)

Matching is search.py's (`search.query_from`, matches on `perceive.prepare` molecules), skipping hits inside abbreviations and taking non-overlapping matches, the first only unless `all`. It follows `Chem.ReplaceSubstructs` semantics: the replacement's first atom, or the atom next to a single `*`, takes every bond from the matched atoms to the rest. The fragment is edited as a copy and written back as a diff, so untouched atoms keep their ids and places; the connecting atom sits where the first bonded matched atom was and only the new atoms are laid out (`compute_coords` with every other atom fixed). The replacement is built with `convert.from_mol`, so charges, isotopes and pinned hydrogens come with it. Every result is compared with `Chem.ReplaceSubstructs` on the same fragment, and a difference is reported in the text, never hidden.

## 149. move, scale and align run in the engine · _v0.8.0 (services/agent_edits.py move, scale, align, map_ops)

The window's arrange code is TypeScript, and the tools must work with no window open, so the engine mirrors it. `map_ops` is the engine's mapObject: it moves or scales every object kind, and captions anchored to a structure follow it. `scale` mirrors canvas/tools/scale.ts: with ids the chosen objects scale together about their centre; without ids every unlocked, visible top-level structure on every page scales about its own centre (the window does the current page only; the engine has no current page). The style gets `bond_length` always and line and label sizes when `labels` is true; shapes, images, brackets and TLC plates resize, plus signs and orbitals scale, text scales only with labels. Percent is 5 to 2000 and the factor is clamped to 0.05 to 20 as in the window. `align` lines up edges or centres and spaces three or more evenly.

## 150. clean_layout, delete, add_arrow, add_text and add_reaction · _v0.8.0 (services/agent_edits.py clean_layout, delete, remove_objects_ops, add_arrow, add_text, add_reaction)

`clean_layout` uses each fragment's resolved bond length (so a scaled structure keeps its size), `layout.clean` with the atom ids for mode clean and `layout.compute_coords` for mode layout, flips wedges with the same `layout.restereo` as `/api/chem/layout`, and reports `layout.score_fragment` before and after. `delete` mirrors the window's deleteSelectionOps and removeObjectsOps (an atom takes its bonds, an emptied fragment goes, a group whose members all go is removed) and, like the window, leaves reaction steps that name a deleted object for perceive_reactions to redo. `add_arrow` stops object ends half a bond length outside the object's box on the line between the ends, anchors atom and bond ends and stops them 0.15 bond lengths short (curved.ts ANCHOR_GAP), defaults curved and fishhook arrows to a 90 degree bend, and writes head and tail only when given. `add_text` with `below` makes a centred caption anchored half a bond length under its target. `add_reaction` calls `agent_draw.reaction_ops`, the same function as reaction SMILES in draw_from_smiles.

## 151. One call log, hooked where every call passes · _v0.8.0 (services/agent_log.py begin, end, summary, _value, SECRET, NOTE_LIMIT; routers/mcp.py call_tool, _dispatch)

`call_tool` wraps the old body (now `_dispatch`), so every tool, present and future, from HTTP, stdio or the window's own chat (chat/tools.py calls `call_tool`) is logged without the tools knowing. An entry holds id, agent, inapp, tool, an argument summary, start time, duration, status (running, ok, error, refused), whether the call writes, the drawing, the transaction, how many transactions, the revision, up to 60 touched top-level object ids and the first line of the answer (200 characters). The summary is `key=value`: strings clipped at 48 characters with their length, anything with a line break (a molfile) as "(n lines)", values of keys that look like tokens, secrets, passwords, API keys, authorisation, cookies or credentials as "(hidden)", nested dicts one level, short lists of up to four scalars, the whole line at 240 characters. The gate's refusals are tagged `_refused` in `_dispatch` and popped before the answer leaves, so the log tells a refusal from an error.

## 152. A call owns its transactions through a context variable and a 1.5 s window · _v0.8.0 (services/agent_log.py _current, _owner, _running, _settling, _settled, SETTLE_SECONDS, WINDOW_TOOLS)

`begin` sets a contextvar that flows through `_apply`, `STORE.apply` and the after-change hooks, so direct writers (the draw and edit tools, perceive_reactions, map_reaction) are attributed exactly. `run_command` and `extension_command` make the window post a `user` transaction, possibly after the tool has answered; such a transaction goes to the single writing window-tool call that is running or ended less than 1.5 s ago. With two such calls at once nothing is attributed, and a person editing in those 1.5 s could be attributed to the agent: rare, and named here rather than hidden. History transactions are never attributed.

## 153. The store tells services about every change, undo and redo · _v0.8.0 (services/store.py AFTER_CHANGE, _applied; services/agent_log.py after_change, _stacks, undoable, _owners)

`AFTER_CHANGE` is a list of async hooks the store awaits after it broadcasts each applied transaction, before derive and autosave; a failing hook is logged and never breaks the change. agent_log's hook records the owner of each transaction and, after every change, undo or redo, looks at the top of that drawing's undo stack and broadcasts `agentUndoable {doc, call}` when the call that owns it changes, which is what puts Undo on exactly one row per drawing. `undone` is recomputed on history transactions as "in the redo stack, or was undone and is not back on the undo stack" (fix 93ba9e4): reading the redo stack alone turned an undone row back to done once a later edit cleared redo.

## 154. The call log on disk · _v0.8.0 (services/agent_log.py _persist, _rotate, _session_file, log_path, CAP, FOLDER, FILE_LIMIT, ROTATIONS, SESSIONS_KEPT)

The newest 400 calls stay in memory. Each finished call (a window-tool write after its 1.5 s settle) is appended as one JSON line to `Agent log/<YYYYmmdd-HHMMSS>-<pid>.jsonl` in the data folder; a file rotates at 1 MB to `.1`, `.2` and `.3`, and the newest 20 engine sessions are kept. The argument summaries are what is written, so secrets never reach disk, but tool names, SMILES and paths do: the folder lives in the person's data folder with the drawings.

## 155. The agent activity routes · _v0.8.0 (routers/agent_activity.py calls, clear, undo, stop, allow, token, _guard, _announce; app/main.py)

`GET /api/agents/calls?limit=&agent=` answers the log newest first with `undoable` (drawing to call), the agent names, the stopped agents, the cap and the log file; it is open like the other GETs. `POST /calls/clear` empties the memory (the files stay) and keeps running calls. `POST /calls/{id}/undo` undoes the call's transaction only while it is the top of its drawing's undo stack, else 409 with a sentence that says to use Edit, Undo; a call that changed nothing or a closed drawing is 404 or 409 with its reason. `POST /stop` and `/allow` take `{agent}`. `GET /token` returns the agent token for the Agents dialog. Every route but the calls listing needs the window key, so an agent cannot undo itself into someone else's work or read the token. Live messages: `agentCall` (start, end, each attributed transaction), `agentUndoable`, `agentAccess {agent, state, stopped}`, `agentCallsCleared {kept}`.

## 156. Stop refuses an agent by name and withdraws Always allow · _v0.8.0 (services/consent.py STOPPED, stop, resume, stopped; routers/mcp.py call_tool)

`STOPPED` is in memory for the engine run. `stop(agent)` also writes `agentsAllowed: false`, so a standing Always allow is withdrawn for every outside agent and the next change of any of them asks again; Allow once was already per call. `call_tool` refuses every call of a stopped agent, reads included, with status refused and a sentence telling it to ask the person to allow it again in Agent activity. Identity is the MCP clientInfo name (or the in-app tab's name), so two sessions with one name stop together, and in-app tabs can be stopped too. A call already running when Stop is pressed finishes; Stop is about the next call, not an interrupt. `resume` clears the stop; the next change asks first.

## 157. The agent token lives in the data folder · _v0.8.0 (core/agent_token.py value, valid, given, path, _create, FILE, SCHEME; app/main.py lifespan; core/config.py)

Before 0.8.0 any local process could drive the tools: LocalGuard checks the Host and Origin, not who is asking. The token is 32 random bytes (`secrets.token_urlsafe`) on one line in `<data dir>/agent-token`, created with `O_EXCL` and mode 0600 by the engine at start or by `./formchem agents install`, whichever runs first (both use O_EXCL, so they cannot write two). `value()` caches by mtime, so a replaced file is picked up without a restart, and a deleted one is made again on next use. `valid` compares with `hmac.compare_digest`. A file beside the settings, rather than a keychain entry, because stdio relays, the CLI and agent configs must read it without a prompt; it is a local bearer token, not a secret against the person's own account.

## 158. HTTP MCP needs the token; the stdio relay and the cli send it · _v0.8.0 (routers/mcp.py _authorised, _unauthorised, mcp, mcp_delete; setup/mcp_stdio.py agent_token, post; setup/catalogue.py)

`POST /mcp` and `DELETE /mcp` accept `Authorization: Bearer <token>`, a live in-app tab token (`x-formchem-inapp`, claude_code.TOKENS) or the window key; anything else is 401 with `WWW-Authenticate: Bearer realm="FormChem"` and JSON-RPC error -32001 saying where the token is and that `./formchem agents install` or the stdio transport fixes it. `/mcp` stays in window_key.OPEN because the token, not the window key, is its credential. `mcp_stdio.py` reads the file on each request (an in-app tab sends its own token instead), retries once when a 401 comes back and the file changed (the engine made it at start), and turns a final 401 into a JSON-RPC error carrying the request's id, so the client shows the sentence. `./formchem cli run|batch|extension` send it too.

## 159. agents install writes the token, agents token prints it · _v0.8.0 (setup/agents.py agent_token, data_dir, entries, configure, show_token, TOKEN_FILE; formchem, formchem.bat)

The Claude Code HTTP entry of each `.mcp.json` install writes gets `headers.Authorization`; Codex, Cursor and Antigravity entries are stdio and read the file themselves. A caller folder's `.mcp.json` (FORMCHEM_CALLER_DIR) gets it too, and install says that such a folder may be under version control; FormChem's own `.gitignore` already ignores `.mcp.json`. `--dry-run` never creates a token. `./formchem agents token` prints it, for setup lines and `curl`. The token is deliberately not put in the chat panel's copied prompt (frontend entry 196), where it would sit in the clipboard and in transcripts.

## 160. The instructions, guide and get_context of 0.8.0 · _v0.8.0 (routers/mcp.py INSTRUCTIONS, WORKFLOW, GUIDE, DRAWING_FROM, t_get_context; agents/manifest.json; .claude/skills/formchem-harness/references/tools.md)

The server's instructions say to draw directly and check with render, get_structure and validate; WORKFLOW gains the draw-check and edit-by-id lines; GUIDE lists the drawing, checking, document, file and edit tools with "since 0.8.0" and the asking rules; `get_context` reports `drawingTools: true` and its Documents line names the tools. Tool descriptions say what each tool does now and nothing about later versions. `./formchem agents sync` regenerated the tools reference (42 sections with a contents list) and the manifest at each tool change.

## 161. A lone hydrogen gets real coordinates · _v0.8.0 (services/chem/layout.py _candidates, depict)

CoordGen returns NaN positions for a molecule made only of hydrogen, so `[H+]` in `CCO.CC(=O)O>[H+]>CC(=O)OCC.O` had no place and `scheme._repair` reported a row of atoms. Candidates with any non-finite coordinate are now skipped. That reached a fallback no input had hit: `Compute2DCoords(mol, coordMap=None)`, which RDKit's Boost signature rejects; both fallback calls now pass the dict, empty or not. `[H+]`, `[H][H]` and the reaction above get coordinates and the misleading note is gone.

## 162. A lone atom's box covers its hydrogens on the side they are written · _v0.8.0 (services/chem/geometry.py fragment_box, HYDRIDE_FIRST)

Once the window wrote water as H2O (frontend entry 197), the engine still measured a lone atom as its symbol only, so Insert Reaction put the plus sign on the H2. A lone atom without a label (not H, `*` or R#) now reaches two characters further on the side its hydrogens are written: left for O, S, Se, Te and the halogens (the same `HYDRIDE_FIRST` set as chem/valence.ts), right for the rest.

## 163. Formula text in an arrow's band is conditions · _v0.8.0 (services/chem/reactions.py infer_step; docs/FORMAT.md)

FORMAT.md (the contract) says that in the arrow's band above or below, structures are agents and text is conditions, and the 0.5.0 notes say text takes a role only as conditions in the band, or as a reactant or product on the row with `formula` true. The code put formula text in the band into agents. `infer_step` now puts only structures into agents. The step model has no text reagent with an amount, so conditions is the role that holds the meaning. FORMAT.md gained two clauses: band text with `formula` is conditions, and on the row the nearest structure, or text with `formula` true, takes the role, which is what the code always did.

## 164. Settings are written under one lock · _v0.8.0 (core/config.py write_settings, _write_settings, _SETTINGS_LOCK)

Always allow in the consent box (consent.py writes settings) and a window preference save ran in two threadpool workers; both wrote `settings.tmp`, the second `replace` failed with FileNotFoundError and a 500, and one change was lost. `write_settings` now holds a `threading.Lock` across read, merge, seal, write and replace. One engine process writes the settings, so a process lock is enough.

## 165. Names go through a pluggable engine · _v0.9.0 (services/names/base.py NameEngine, StructureResult, NameResult, NameItem, note; services/names/__init__.py register, engine, engines, listing, _defaults)

Plan question Q7 (how name to structure ships: OPSIN as a separate process, an online lookup, or FormChem's own) was open, so the engine was built so that the answer does not reach the routes, the window or MCP. `NameEngine` is a runtime-checkable Protocol: `id`, `label`, `version`, `available()`, `to_structure(name) -> StructureResult`, `to_name(mol) -> NameResult`. Results carry the SMILES and InChIKey, a confidence (`high`, `medium`, `low`, `none`), the method, the engine id and version, warnings and an error, so every caller shows how a name was read. The registry registers the offline engine lazily; `register(engine, first=True)` puts another one in front, and `engine(id=None)` answers the first available. OPSIN would be `services/names/opsin.py` with a class meeting the protocol, run as a separate process so its Java runtime and its licence stay apart (the brief's rules hold: LGPL only as a separate module or process, never GPL), and one `names.register(OpsinEngine(), first=True)` at startup. An engine may be good in one direction only: its `to_name` answers `NameResult([], ..., reason=...)`.

## 166. The offline engine: dictionary, then refusals, then the parser · _v0.9.0 (services/names/offline.py OfflineEngine, Stats, _cas_inverted, _bare, DL_PREFIX, MAX_NAME)

`OfflineEngine` (id `formchem`, version 0.9.0) looks a name up in the dictionary first, so "acetyl salicylic acid", "L-DOPA" and "(-)-nicotine" resolve before any rule could refuse them. Then it refuses what it must not guess: CAS inverted index names ("Benzene, 1,2-dichloro-") with the code `cas_inverted`, and D- or L- outside the dictionary (`dl_configuration`), because a systematic reading of those would silently drop meaning. Then the systematic parser. A refusal names the 0-based character where reading stopped (`position`) or the build problem (`not_valid` for 2,2,2-trimethylpropane or propan-4-ol). `to_name` is the dictionary's reverse lookup by InChIKey for the trivial name plus the namer (entry 174). `Stats` counts named, round-trip passes and failures and unsupported structures per engine run; `/api/names/engines` reports them, so a regression in the namer shows as a falling round-trip rate rather than as wrong names.

## 167. The dictionary is FormChem's own, with stored InChIKeys · _v0.9.0 (services/names/dictionary.py Index, Entry, lookup, by_inchikey, loose, verify, LOOSE; data/names/*.json)

629 entries in seven files (solvents 73, reagents 153, amino acids 46, biochemistry 67, drugs 126, organics 114, natural products 50), every SMILES written for FormChem (source "FormChem", Apache-2.0), no third-party list or database copied. Each entry stores its InChIKey computed with RDKit 2025.09.3, and `verify()` recomputes them all (0 problems at 0.9.0), so an RDKit upgrade that changes a key is caught before a name silently points at a different structure. Stereo-rich entries (paclitaxel, morphine, cholesterol, the steroids, quinine, artemisinin, the sugars and nucleosides and others) were checked against keys known independently, and every chiral entry's CIP labels were reviewed. Loose matching (`LOOSE` drops spaces, hyphens, commas, apostrophes and brackets) applies to dictionary names only, never to the systematic parser, where a hyphen or a bracket carries meaning.

## 168. What an unprefixed biochemical name means · _v0.9.0 (data/names/amino-acids.json, biochemistry.json, drugs.json)

"alanine" means L-alanine and "glucose" D-glucose, because that is what a chemist means by the bare word; the sugars are drawn as the pyranose with the anomeric centre left open (fructose and the pentoses open chain). Racemic drugs (ibuprofen) carry no stereo, because drawing one enantiomer would claim something the name does not.

## 169. The parser backtracks with a memo and a step budget · _v0.9.0 (services/names/parser.py Parser, parse, normalise, TooHard, Tree, Word; services/names/lexicon.py)

IUPAC names are ambiguous at the token level ("pent" in "pentyl" and "pentane", "di" in "diethyl" and "dimethylamino"), so the grammar backtracks over the lexicon (stems to C20, multipliers to deca, bis to hexakis, 90 prefix groups, 22 suffixes, retained parents, class words, cations) and memoises each node. The memo is capped at 200 readings per node and the whole parse at 20000 steps (`TooHard`), so the worst name tried still answers in about 140 ms and a pasted paragraph cannot stall the live preview. Old-style locants ("2-butanol", "1,3-butadiene", "3-buten-2-one"), bracketed and bare compound prefixes nested with (), [] and {}, and functional class names (benzyl alcohol, diethyl ether, ethyl methyl ketone, methyl iodide) are read.

## 170. Readings are ranked, and an assumption costs confidence · _v0.9.0 (services/names/offline.py; services/names/build.py _ambiguous, _positions)

Readings are ranked by the number of assumptions, then by unbracketed compound prefixes. When the best readings tie and give different structures, the answer carries an `ambiguous` warning and medium confidence, which is how "chloromethylbenzene" reads as benzyl chloride with a note and "4-dimethylaminopyridine" as DMAP. A locant the name leaves out and the structure needs ("propanol" drawn as propan-1-ol) is recorded as an `assumed` warning and lowers the confidence to medium, unless every position is equivalent or fully substituted. A name with no stereo descriptors for a structure with stereocentres keeps high confidence with a note: it is a correct name for the unspecified structure.

## 171. The builder works on kekulized fragments and checks valence · _v0.9.0 (services/names/build.py build, build_parent, build_sub, apply_suffix, apply_prefixes, apply_unsat, graft, valence, free, BuildError)

The parse tree becomes a structure by grafting kekulized fragments onto the parent, with a valence check at every graft, so a name that asks for a fifth bond on carbon is refused (`not_valid`) rather than sanitised into something else. Locantless prefixes go to the lowest free positions. The result is laid out by the same path as pasted SMILES (`io.read_text`, `convert.from_mol`, `layout.depict`, the scored layout of 0.7.0), so a structure drawn from a name looks like one drawn from its SMILES.

## 172. Ring parents are SMILES in IUPAC numbering · _v0.9.0 (services/names/rings.py Ring, Template, template, lookup, names_for)

The 49 ring parents (benzene to azepane, the azoles, the benzo-fused bicycles, purine, the saturated heterocycles) are written as SMILES whose atom order is the ring's IUPAC numbering, with aliases ("2-pyridyl") and indicated hydrogen. A locant is then an atom index, and the namer numbers rings with the same table, so parser and namer cannot disagree about where position 3 is. A ring system outside the table is refused by both, never approximated.

## 173. Stereo descriptors are set, then checked with the CIP labeller · _v0.9.0 (services/names/stereo.py apply, labels, potential, StereoError)

R, S, E, Z, cis and trans are set on the atoms and bonds the locants name, then the structure is labelled with RDKit's `rdCIPLabeler` (the new rules, as the Analysis panel uses) and any centre whose label disagrees is flipped until all agree; a descriptor on an atom that is not a stereocentre is refused. (+), (-), rac and (RS) draw without stereo, with a note, since optical rotation does not fix a configuration.

## 174. The namer refuses rather than guesses, and only round trips are shown · _v0.9.0 (services/names/namer.py Namer, name, Unsupported, assemble, RANK, MAX_ATOMS)

Structure to name follows the IUPAC 2013 order: principal characteristic group by seniority (acid, ester, amide, nitrile, aldehyde, ketone, alcohol, thiol, amine), parent by most principal groups then ring over chain, ring seniority, chain length then unsaturation, lowest locants in the rule order, prefixes alphabetised. Wherever its rules stop it raises `Unsupported` with a reason: ring systems outside the table, salts and mixtures, S and N oxides, phosphorus and metals, imines and azo, stereocentres outside the parent, pseudo-asymmetric centres, more than 80 heavy atoms. Every systematic name is then parsed back by the parser and shown only when the standard InChIKey is identical at high confidence (spec 8.2). The guard earned its place during development: it caught "1,1-dioxothiolane" for sulfolane, after which the namer refuses S=O. Coverage at 0.9.0: 352 of the 629 dictionary structures named, all 352 round-trip; the 50 corpus structures all named and round-tripped.

## 175. The names routes · _v0.9.0 (routers/names.py to_structure, to_name, insert_name, engines, resolve, name_mol, MAX_NAME, MAX_SMILES, MAX_ATOMS)

`POST /api/names/to-structure` answers 200 even for a refused name, with `error` set and `fragment` null, because the dialog's live preview calls it on every pause in typing and must not need an exception path; 422 is kept for a missing name or bad coordinates, 404 for an unknown engine. `POST /api/names/to-name` takes SMILES or a fragment (wedges become stereo through `perceive.prepare`); fragments with labels, R-groups or any-atoms answer `names: []` with the reason. `POST /api/documents/{id}/names/insert` is a write: it needs the window key, resolves the name, then uses the 0.8.0 placement (`agent_draw.structure_ops`, free space unless x and y are given) and applies one transaction labelled "Insert [name]"; an unread name is 422 there. `name_mol` is shared with the `name_structure` MCP tool so both answer the same.

## 176. NMR prediction is a chain of predictors; the first answer per site wins · _v0.9.0 (services/nmr/base.py Shift, Predictor, Registry; services/nmr/__init__.py METHOD, VERSION, DESCRIPTION, REGISTRY; services/nmr/predict.py predict, predict_both, _sites, _groups)

Plan question Q8 (NMRShiftDB2 data, share-alike) is open and its data must not be used, so 0.9.0 ships FormChem's own additive increments, and the registry is built so a data-backed predictor (a HOSE lookup or a model) can sit in front later. A predictor is any object with `name`, `version`, `method`, `nuclei` and `predict(env, nucleus) -> {site: Shift}`; `Registry.register` puts it first, and `predict` asks each predictor in order, filling only the sites still empty. So a database that knows half the molecule leaves the rest to the increments, and every signal and atom names the method and version that produced it. Entries are keyed by name and nucleus, which lets the 1H and 13C increment predictors share the name "increments". `predictor` in the route body picks one by name.

## 177. The environment is built once per fragment · _v0.9.0 (services/nmr/environment.py build, Environment, redraw, ring_distance, ring_heteroatom)

A fragment becomes a heavy-atom RDKit molecule through `perceive.prepare` (abbreviations expanded; an abbreviation's hidden atoms answer under its label atom's id), with the fragment atom id of every atom, the drawn H atom ids, implicit H counts after `RemoveHs`, rings, page coordinates and stereocentres. Symmetry comes from `CanonicalRankAtoms(breakTies=False, includeChirality=True)`, so symmetry-equivalent atoms always share one signal. A drawn D atom stays a graph atom and is not counted as a proton.

## 178. 13C by increments · _v0.9.0 (services/nmr/carbon.py; services/nmr/groups.py classify, acyl_kind, is_alkyl)

`groups.classify` names the substituent seen from a carbon (about 50 classes, shared by both nuclei). sp3 carbons start from methane and walk outwards through sp3 carbons and simple heteroatoms with alpha, beta, gamma and delta terms; any other group adds its terms and stops the walk; branching, ring size, damping of several heteroatom alphas and gamma terms across a carbonyl follow. Aromatic carbons start from the six-ring or five-ring base with ring heteroatom terms by position, then ipso, ortho, meta and para terms per substituent; alkenes from ethylene with same-side and far-side terms; carbonyls by class (ketone, aldehyde, acid, carboxylate, ester, anhydride, amide, acyl halide, carbonate, carbamate, urea) with their own corrections. All values are FormChem's own rounded numbers; one tuning round added only general rules (gamma across a carbonyl, aryl ketone alpha carbon, 1,3-dicarbonyl, a damped third proton substituent, aryl acetate methyl), never a molecule-specific one.

## 179. 1H by increments, alkene sides from the drawing · _v0.9.0 (services/nmr/proton.py IncrementProton, shifts, _side, _alkene, _aromatic, _exchangeable, EXCHANGE)

sp3 protons start from a base by H count with an alpha term per non-alkyl neighbour, beta terms and damping for a second and third group; aromatic protons from benzene 7.30 with ortho, meta and para terms (six-ring N and five-ring heteroatom bases apart); aldehyde, alkyne and imine protons by class. An alkene proton's cis and trans terms come from the drawn 2D geometry, because a drawn double bond already fixes which side each substituent is on, undrawn stereo included; a degenerate drawing falls back to a fresh RDKit depiction (medium confidence), then to the average (medium, with a note). Each half of a terminal =CH2 is its own site, and the side is stored relative to the lower-index carbon so both carbons agree. Exchangeable OH, NH and SH protons get a typical value and a range by kind, always low confidence.

## 180. First-order couplings and their labels · _v0.9.0 (services/nmr/coupling.py partners, multiplicity, Coupling, Multiplicity, J_ALKYL, J_CIS, J_TRANS, J_ORTHO, J_META)

Couplings are computed for one representative of each symmetry group, excluding its own group: vicinal 7.0 Hz (allylic 6.5, to an aldehyde 2.5, diene 10), alkene cis 10.5 and trans 16.5 from the sides, aromatic ortho 8.0 (5.0 next to ring N), meta 2.0, propargylic 2.5. Partners within 0.75 Hz merge by the n+1 rule; labels go to three letters (dd, td, ddt, qd) and then m; exchangeable protons are br s. Diastereotopic CH2 is treated as equivalent, amide rotamers are merged, AA'BB' systems show as d, and only first-order patterns are drawn; each simplification is reported as a warning rather than hidden.

## 181. Confidence and uncertainty per atom, and the warnings · _v0.9.0 (services/nmr/predict.py _worst, _notes, _label, CONFIDENCE_ORDER; services/nmr/carbon.py UNCERTAINTY; services/nmr/proton.py UNCERTAINTY)

`high` where the rules cover the environment well; `medium` for several heteroatoms on one carbon, small rings, heteroaromatic and fused rings, four or more ring substituents, undrawn alkene geometry and diastereotopic CH2; `low` for unknown labels, R-groups, metals, B, P, Si, charged or radical atoms and all exchangeable protons. The uncertainty in ppm follows (1H 0.15, 0.3, 0.6; 13C 2, 4, 8; an exchangeable proton half its range), and a signal takes the worst of its atoms. The warnings (`nmr_exchangeable`, `nmr_diastereotopic`, `nmr_second_order` when coupled signals sit closer than three times J at the chosen frequency, `nmr_rotamer` and the rest) name their atoms, so the window can point at them.

## 182. Simulated spectra are area-normalised Lorentzians on a dense grid · _v0.9.0 (services/nmr/simulate.py lines, split, spectrum, multiplets, evaluate, _grid, DEFAULT_LINEWIDTH, EXCHANGE_LINEWIDTH, INTEGRAL_PAD)

Lines come from Pascal patterns per coupling (J in Hz divided by the frequency), drawn as Lorentzians normalised by area, 1 Hz wide (12 Hz for exchangeable protons). Area, not height, because a broad OH must integrate to one proton through the same integrals route a person uses. 13C is proton-decoupled with intensity by carbon count (NOE and relaxation not modelled). The grid is uniform plus a dense sinh-spaced cluster around each line, so a 1 Hz line keeps its shape at any zoom without millions of points. Stored integrals span about ten line widths and hold about 97 percent of the area, so they agree with an integral the person drags over the same multiplet.

## 183. Accuracy is measured on a holdout set · _v0.9.0 (services/nmr/accuracy.py evaluate, report, main, SETS; services/nmr/reference.py REFERENCE, HOLDOUT, NOTE, HOLDOUT_NOTE)

`python -m app.services.nmr.accuracy [--calibration|--holdout] [--molecules] [--json]` from backend/. The calibration set (40 molecules) shares parent compounds with the increments, so its error (1H 0.055 ppm over 119 protons, 13C 0.63 ppm over 152 carbons) is optimistic; the holdout set (17 molecules: p-xylene to methyl methacrylate) was never tuned on and gives the fair figure: 1H 0.092 ppm (58 protons, worst 0.51), 13C 1.12 ppm (80 carbons, worst 4.4), exchangeable protons reported apart. The reference shifts are approximate typical values written from general knowledge, not taken from a cited data set, and the module says so; a measured set with an acceptable licence would give a firmer number. Largest remaining errors: caffeine's fused lactam ring, ring CH2 protons of cyclic ketones, THF C3, cyclohexene's allylic carbons.

## 184. A predicted spectrum stores links, never points · _v0.9.0 (services/nmr/document.py spectrum_ops, annotations, fragment, DocumentError, WIDTH_BONDS, HEIGHT_BONDS)

FORMAT.md keeps parsed and computed points out of the document, so `spectrum_ops` adds one `spectrum` object whose `source.predicted` holds the fragment, method, version and frequency, plus multiplets and integrals (1H) or peaks (13C) linked to the atoms, in one transaction ("Predict 1H NMR Spectrum"). The curve is recomputed from the structure every time the data route is asked. The box is 25 by 13 bond lengths (360 by 187 pt at 14.4).

## 185. Placement keeps label room and stays on the page · _v0.9.0 (services/nmr/document.py place, _clear, _labelled, _page_width, _on_page, _spectra_below, LABEL_ROOM_BONDS, GAP_BONDS)

The first version compared bare plot boxes, so a 13C spectrum covered the 1H spectrum's axis title and a spectrum right of a centred structure ran off an A4 page. Candidates now keep label room around the new box and around existing spectra (left 0.5, top 1.5, right 0.5, bottom 3 bond lengths), stay inside the page width, and stack below spectra already there: right of the structure, vertically centred, else below it, else the page's free spot. The page height is not checked yet (CHANGELOG known issue).

## 186. Refresh rewrites the links; nothing refreshes by itself · _v0.9.0 (services/nmr/document.py refresh_ops; routers/nmr.py refresh_spectrum)

`POST /api/documents/{id}/nmr/refresh` recomputes multiplets, integrals or peaks after the structure changed, keeps ids where the same atoms are linked, moves `source.predicted.version` to the running version, and answers `changed: false` when nothing moved. It is a command (Refresh Predicted Spectrum), not automatic: a window that sent a refresh transaction on every remote edit would race other windows and agents for the same change and fill the undo stack with steps nobody made.

## 187. The predicted source hook · _v0.9.0 (services/nmr/source.py hook, register, settings, series, metadata, HOOK_POINTS; services/spectra/source.py PREDICTORS, synthetic, resolve; routers/spectra.py _method)

The spectra data, peaks, integrals and export routes serve measured and predicted spectra alike by asking `spectra.source.resolve`, which hands a `predicted` source to the predictor registered under its method name (`PREDICTORS["FormChem increments"]`). Importing `app.routers.nmr` registers the hook, and does nothing while the spectra package is absent, so neither package imports the other at load time. The hook answers a 16000-point simulated curve with `metadata.METHOD` "FormChem increments 0.9.0", the observe nucleus and frequency and each prediction warning as an info report item. At integration the data route still answered the JCAMP-DX reader as `method` for predicted spectra; `_method` now answers the predictor's method and `predicted: true`, which is what the window's title shows.

## 188. The NMR routes · _v0.9.0 (routers/nmr.py predictors, predict_route, predict_spectrum, refresh_spectrum, _structure, _with_spectrum, NUCLEUS_CHOICES)

`GET /api/nmr/predictors` lists the method, version, description and registered predictors. `POST /api/nmr/predict` reads only: a fragment, a drawing object or SMILES, `nucleus` 1H, 13C or both, `frequency` (10 to 1500 MHz, default 400 for 1H and 100 for 13C; with both, 13C uses 0.2515 of the 1H frequency), optionally `spectrum: true` for simulated points; it answers signals, per-atom shifts keyed by fragment atom id, the journal line, the `terms` that built each shift (the explainable view of spec B 12) and the warnings. The two document routes are writes and need the window key, as every other changing route does.

## 189. One tokenizer for every JCAMP-DX compression form · _v0.9.0 (services/spectra/asdf.py tokens, expand, line, rebase, values, SQZ, DIF, DUP; services/spectra/ldr.py records, tree, decode, norm, strip_comment; services/spectra/tables.py equidistant, var_list, grouped)

Written from the published JCAMP-DX rules (4.24, 5.0, 5.01, 6.0 for the 2D markers) under the clean-room rule, without reading any existing parser. AFFN, PAC, SQZ, DIF and DUP go through one tokenizer, because real files mix them on one line. An E inside a number is an exponent only when a sign follows (`1.5E+03`): a bare E is a valid SQZ character, and the published examples always write exponents with a sign. Labels match ignoring spaces, dashes, slashes, underscores and case; `$$` comments are stripped anywhere and kept; text is read as ASCII, then UTF-8, then Latin-1 (reported). Parsed files are cached by SHA-256 (12 files), so every pan and zoom reuses one parse.

## 190. The reader checks, repairs and reports · _v0.9.0 (services/spectra/tables.py, issues.py Issues, jcamp.py finish, _shift_reference, _ordered, JcampError)

Every DIF Y check value is verified and dropped; a wrong one restarts its line from the trusted value (`y_check`), and a writer that skips the check stays readable (`y_check_missing`). FIRSTX and LASTX are trusted over line X values; NPOINTS is checked against the decoded count and replaced when the line X values fit the real count. Transmittance with a maximum at or below 1.5 is a fraction and is shown in percent, so the label is always "Transmittance (%)". `##.SHIFT REFERENCE` moves the ppm axis so the named point reads its value. Every item goes into the import report in the 0.7.0 shape with its line number (at most eight lines kept per code). 300 random 20-byte corruptions of a DIFDUP file raised only `JcampError` or parsed with a report.

## 191. NTUPLES, LINK and what is not drawn · _v0.9.0 (services/spectra/ntuples.py build, Page, MAX_PAGES; services/spectra/jcamp.py _walk, build, _structure, parse, describe)

NTUPLES pages are read with per-symbol FIRST, LAST, FACTOR and VAR_DIM; NMR real and imaginary pages become one spectrum with `imag` beside it; an FID stays in seconds as `kind: fid`, drawn as acquired, because a Fourier transform with phasing is a processing step FormChem does not claim to do. Every data block of a LINK file becomes its own spectrum; JCAMP-CS structure blocks, 2D NTUPLES and the pages after the first of a GC-MS file are listed as left out with a reason (`2d_unsupported`, `pages_left_out`) rather than dropped silently.

## 192. Techniques, units and directions · _v0.9.0 (services/spectra/technique.py of, direction, x_axis, y_axis, y_modes, nucleus)

DATA TYPE maps to `ir`, `raman`, `uvvis`, `ms` or `nmr` (with a fallback from the units), XUNITS and YUNITS to axis labels per technique, and `.OBSERVE NUCLEUS` "^1H" to "1H". `direction` is `decreasing` when the largest x belongs at the left (IR and Raman wavenumber, NMR in ppm or Hz) and `increasing` otherwise (UV-Vis wavelength, m/z, FID time, IR in micrometres), and the data route's `view.x_from` already honours it, so the window draws `x_from` at the left without a flag of its own.

## 193. A spectrum file opens as a drawing and stays byte for byte · _v0.9.0 (services/spectra/document.py open_file, drawing, for_insert, spectrum_object, media_entry, boxes, sniff; services/importers.py SPECTRA, is_spectrum, import_spectrum, import_with_media; services/store.py open, add_media; services/package.py EXT_BY_MIME)

File > Open of `.jdx`, `.dx` or `.jcamp` makes a drawing with one spectrum object per block, stacked down the page, and keeps the file once as a media entry (`chemical/x-jcamp-dx`), so the package holds the original bytes as `media/[id].jdx` and export with `original=1` answers them untouched. Import into an open drawing answers the media as a data URL, the carrier `.fchem` imports already use, so the window uploads it and the paste plan remaps the ids. The media route accepts JCAMP-DX text after sniffing it and still refuses other text. Spectrum objects take the prefix `o`, peaks and integrals `k`, media `m`, each checked against every id in the document. `import_file` refuses spectra, because a spectrum without its media would have nothing to draw.

## 194. The data route decimates and the parse is cached · _v0.9.0 (routers/spectra.py _data, _load, _resolve, _y_mode, _with_baseline; services/spectra/display.py minmax, tallest, points, convert, auto_view, merged_view; services/spectra/source.py parsed, CACHE_SIZE)

`GET /api/documents/{doc}/spectra/{obj}/data?from=&to=&n=&y_mode=&imag=` reduces continuous data with min-max buckets (each bucket keeps its lowest and highest point in x order, both ends always kept), so no peak vanishes at any zoom; sticks keep the tallest `n`. A 32761-point NMR file decimates to 1323 points in about 13 ms. Absorbance is `-log10(T/100)` with T floored at 1e-6. The answer carries the axis labels, direction, view, y modes, the NMR observe frequency as a top-level `frequency` in MHz, the method and the report, so the window needs no JCAMP-DX knowledge.

## 195. Peaks, integrals and baselines · _v0.9.0 (services/spectra/measure.py peaks, prominences, maxima, noise, integrals, area, baseline, MAX_PEAKS, STICK_FLOOR, NMR_SIGMA; routers/spectra.py peak_ops, integral_ops, pick_peaks, integrate)

Peaks by prominence (5 percent of the y span by default), minima in transmittance and reflectance because those bands point down; NMR above the median plus six times a noise estimate from the median absolute deviation of first differences; MS sticks above 1 percent of the base peak; x refined with a parabola. A peak's `y` is stored in the y mode shown when it was picked. Integrals are trapezoid areas after a straight baseline between the range ends; a typed value rescales every integral of the spectrum in the same transaction. A polynomial baseline (degree 3, points above the fit clipped) is offered as `baseline=auto` on the data route. At integration the op building was split out of the routes into `peak_ops` and `integral_ops`, so the MCP tools apply the same ops with the agent's attribution; the route answers did not change.

## 196. Exports re-read clean · _v0.9.0 (services/spectra/export.py jdx, csv, _header, _xydata, _pairs, _block)

JCAMP-DX 5.01 out: AFFN `##XYDATA=(X++(Y..Y))` when x is evenly spaced, XYPOINTS otherwise, PEAK TABLE for sticks; a spectrum with peaks becomes a LINK file with a second PEAK TABLE block and `##$FORMCHEM PEAK LABELS`. AFFN because every reader reads it and size is not the point of an export. Every written file re-reads with an empty report. CSV is every point in display order with a header row naming the axes. The imaginary channel is not written, and the export report says so.

## 197. The ten agent tools of 0.9.0 · _v0.9.0 (routers/mcp.py t_draw_from_name, t_name_structure, t_predict_nmr, t_predict_spectrum, t_open_spectrum, t_spectrum_data, t_spectrum_peaks, t_spectrum_pick_peaks, t_spectrum_integrate, t_spectrum_export, _snapshot, _spectrum, _number_arg, _mark_line, _refused; MUTATING; INSTRUCTIONS, WORKFLOW, GUIDE)

42 tools became 52. `draw_from_name` reads the name with the registered engine and draws through `_draw`, the 0.8.0 path, so placement, the write result and the one undo step are the same as `draw_from_smiles`; its answer adds `read` (method, confidence, engine, version, warnings) and refuses an unread name before any drawing is made. `name_structure` calls the route's `name_mol`. `predict_nmr` reads; `predict_spectrum` applies `spectrum_ops` with `_apply`. `predict_nmr` and the spectrum tools resolve the drawing with `_doc_id` (the window's active drawing), like the 0.8.0 tools, rather than the older `_drawing`. `open_spectrum` writes text or base64 into the Imports folder, as the upload route does, and opens it with `STORE.open`; it opens a new drawing because inserting needs the window's media upload. `spectrum_parse` was proposed and left out: `open_spectrum` covers what an agent needs. `spectrum_data` caps points at 2000 (default 200), enough to read a spectrum without flooding the context. The writing tools (`draw_from_name`, `predict_spectrum`, `open_spectrum`, `spectrum_pick_peaks`, `spectrum_integrate`) joined `MUTATING`, so they pass the consent gate. `./formchem agents sync` regenerated the harness tools reference and the manifest.

## 198. numpy is pinned, and FormChem's own data is described · _v0.9.0 (backend/requirements.txt, requirements_macos.txt; NOTICE.md)

numpy was already installed as RDKit's dependency (2.5.5 in the venv) and used by the layout scorer, but the spectra and NMR packages import it directly, so a future RDKit that drops it must not silently break them: `numpy==2.5.5` follows the rdkit pin in both requirement files. NOTICE.md lists it (`BSD-3-Clause AND 0BSD AND MIT AND Zlib AND CC0-1.0`, for the OpenBLAS, LAPACK and GCC runtime libraries its wheels carry), and a short section says the names dictionary, the NMR increments and the reference shifts are FormChem's own, with NMRShiftDB2 not used. THIRD-PARTY-NOTICES.txt already held numpy and did not change; `setup/notices.py --check` passes.

## 199. 3D is one package with fixed defaults · _v0.10.0 (services/three_d/__init__.py ThreeDError, EMBED, METHODS, MMFF_ELEMENTS, SEED, MAX_ITERS, GRADIENT, MAX_ATOMS, COORD_DIGITS, ENERGY_DIGITS, TEMPERATURE, method_of, rounded)

Everything 3D in the engine lives in `services/three_d/`, pure functions over a fragment dict and RDKit, so the routes, the MCP tools and the importers call the same code and nothing there knows about HTTP. `ThreeDError(message, status)` carries the HTTP status the route should answer (422 by default, 409 for a stale conformer, 413 for a file over a limit). The defaults are fixed and reported back in every answer: embedding `ETKDGv3`, seed 61453 (the same drawing always builds the same geometry, so a person and an agent see the same numbers), 2000 steps, an RMS gradient target of 0.01 kcal/mol/Å (the clean-room default), at most 1500 atoms with hydrogens, coordinates to 4 decimals and energies to 4, Boltzmann weights at 298.15 K. `method_of` accepts the three force field names in any case and refuses anything else with the list, so `"mmff94"` from an agent works and `"xtb"` is a clear 422 rather than a silent MMFF94.

## 200. Atoms are named by fragment id, hydrogens by index · _v0.10.0 (services/three_d/molecule.py Model, prepare, _labels, heavy_labels, split, parent_of, find_fragment, find_conformer, H_TAG, X_TAG)

`prepare` reuses `perceive.prepare` (fragment atoms in sorted id order, abbreviations expanded, the same molecule the 2D chemistry sees) and adds hydrogens with `Chem.AddHs`, so the heavy atoms keep the order of the 2D perception and each atom's hydrogens follow in AddHs order. `Model.labels` names every atom: the fragment atom id (`a1`), a hydrogen as `a1:h0`, `a1:h1`, and an atom of an expanded abbreviation as `a5:x0`. One scheme serves `conformers.h`, the measure route, the charges route, the molblock atom map and the window's measurements, so a label written by one side reads on the other. Rebuilding from the same fragment gives the same order, so a stored conformer always loads; a mismatch (the hydrogen count changed under it) is a 409 asking to build again. Atoms that are labels, R-groups or attachment points are refused with their ids: 3D needs real atoms.

## 201. Abbreviations are expanded for 3D and kept under expanded · _v0.10.0 (services/three_d/molecule.py positions, add_conformer, load, record, _point; services/model.py Conformer, ScanPoint; docs/FORMAT.md)

An atom drawn as OMe, Ph or Boc is expanded for 3D, because a force field needs every atom. `coords[aid]` holds the attachment atom, and the abbreviation's other atoms (heavy first, then hydrogens, in molecule order) go into `expanded: { aid: [[x, y, z], ...] }`, so the fragment's own atoms keep one position each and the abbreviation stays an abbreviation in 2D. `record` writes the conformer dict (`id` with prefix `c`, `coords`, `h`, `expanded`, `energy`, `method`, `converged`); an embed-only conformer has no `energy` (method `ETKDG`), because an ETKDG geometry has no force-field energy of its own. The integration added `expanded`, `scan` and the `c` prefix to FORMAT.md and typed them in `model.py` (`Conformer`, `ScanPoint`); readers keep unknown keys anyway.

## 202. MMFF94 first, UFF with a reason · _v0.10.0 (services/three_d/forcefield.py Field, setup, mmff_properties, _missing_mmff, fallback_warning; services/three_d/__init__.py MMFF_ELEMENTS)

`setup` builds MMFF94 or MMFF94s properties; when RDKit has no MMFF parameters for the molecule it falls back to UFF and says why, naming the elements MMFF94 does not cover (`Universal force field used: no MMFF94 parameters for Sn.`) or that it could not type every atom. `Field` keeps the asked method, the method used and the reason, so the answer's `method` is always what actually ran and `fallback` says what changed. The warning code is `uff_fallback`; the window shows it in the status line, keyed as a nested sentence.

## 203. Converged means the RMS gradient · _v0.10.0 (services/three_d/forcefield.py run, rms_gradient, energy, minimise, optimise_all, PASSES, TIGHT; services/three_d/minimise.py minimise_conformer)

RDKit's minimiser stops on a relative energy change and reports no iteration count, so its own "converged" says little about the geometry. `run` minimises, measures the RMS gradient over all 3N components, and if it is above the target restarts with tight tolerances (`TIGHT`), up to `PASSES` passes or `max_iters`; `converged` means the RMS gradient reached the target, and `passes` counts the restarts. `minimise_conformer` loads the stored conformer, runs that, verifies the stereo again, and replaces the conformer in one transaction; a fragment with no conformer is built first in the same transaction (`built: true`). Ethanol: 4.5513 to -1.5171 kcal/mol, RMS gradient 0.000285.

## 204. Build keeps the drawn stereo and checks it from 3D · _v0.10.0 (services/three_d/build.py build, build_model, embed, embed_params, ATTEMPTS; services/three_d/verify.py expected, from_3d, stereo, stereo_warnings, enhanced_note, _cip)

The chiral tags come from the drawing through `perceive.prepare` (wedges) and the bond stereo from the 2D coordinates, so ETKDGv3 embeds the drawn configuration. Verification does not trust that: `expected` takes the CIP labels of the 2D molecule, `from_3d` assigns stereo from the 3D coordinates (`AssignStereochemistryFrom3D`) and labels again with the new CIP labeller, and `stereo` compares them by atom and bond id. A lost label makes `build` try seed+1 and seed+2 (`embed_retry`), and the report keeps `expected`, `found` and `lost`, so the answer says plainly whether the 3D structure is the drawn one. Unspecified centres get `unspecified_stereo` with their ids (the clean-room notice). Enhanced stereo builds the drawn member and `enhanced_note` names the AND and OR groups. Taxol (62 heavy atoms, 11 wedges): 11 of 11 labels kept on the first seed, 1.48 s.

## 205. Clashes are heavy pairs more than two bonds apart · _v0.10.0 (services/three_d/verify.py clashes, CLASH_SCALE)

A clash is a pair of heavy atoms more than two bonds apart (topological distance from `GetDistanceMatrix`, so 1-2 and 1-3 pairs never count) closer than 0.65 times the sum of their van der Waals radii. Hydrogens are left out because a minimised geometry often brings them near each other without anything being wrong. At most 50 pairs are reported, each with the distance and the limit. The numbers were chosen to give 0 for Taxol, folate and the test peptides after minimisation and to flag a knotted embedding.

## 206. Conformers: pruned by heavy-atom RMSD, kept in a window, weighted by Boltzmann · _v0.10.0 (services/three_d/conformers.py search, _embed_all, _best_rms, populations, MAX_N, MAX_KEEP, THREADS)

`search` embeds `n` conformers (1 to 1000) with ETKDGv3 and RDKit's symmetry-aware heavy-atom RMS pruning on two threads (`THREADS`, so one CPU stays free for the window), retrying with random starting coordinates when none embed, minimises them all (`optimise_all`), sorts by energy, and keeps those within `window` kcal/mol of the lowest, at most `keep` (1 to 200), pruning again by symmetry-aware heavy-atom RMSD (`_best_rms`, default 0.5 Å) because minimisation brings embeddings together. Pruning by heavy atoms means ethanol gives one conformer: its rotamers differ only in hydrogens, and a list of hydrogen rotamers is noise to a chemist. Conformers whose minimisation changed the drawn stereo are left out (`stereo_dropped`). `populations` are Boltzmann fractions at 298.15 K over the kept set, so they sum to 1 and say how the kept set divides, not the whole landscape. One transaction replaces `conformers` and shows the lowest. Taxol with n=10 took 9.6 s and kept 4.

## 207. The scan restarts every angle from one geometry · _v0.10.0 (services/three_d/scan.py run, angles, chain, _constrained, MAX_POINTS, RESTRAINT, SCAN_ITERS, PASSES)

`chain` checks that the four atoms are bonded in a row (hydrogens `a1:h0` allowed at the ends); a ring bond in the middle is allowed with a warning (`ring_bond`), since the restraint does the work. At each angle the dihedral is set, held by a torsion restraint (force constant 1e4) and everything else minimised in two tight passes; the energy reported is the plain force field's at that geometry, without the restraint term. Every angle restarts from the same starting geometry: a sequential scan, each angle starting from the last, got stuck in a higher basin for butane at -60 degrees and gave an asymmetric profile. Butane at 15 degree steps: minima at 180 and plus or minus 60 (0.84 kcal/mol), maximum at 0 (5.21 kcal/mol), symmetric. At most 361 points. The scan reads only, unless `store` keeps one conformer per angle (with `scan: { atoms, angle }`) in one transaction and shows the lowest point.

## 208. Measurements and partial charges · _v0.10.0 (services/three_d/measure.py point, distance, angle, dihedral, measure, charges, UNIT, KINDS, CHARGE_KINDS, ESP_LABEL)

Two labels give a distance (Å, 3 decimals), three an angle and four a signed dihedral (IUPAC sign, -180 to 180, 1 decimal); the window computes the same formulas from what it shows, so the numbers agree. `charges` gives Gasteiger-Marsili charges per atom and per hydrogen (`h`), with the range, for ESP colouring; `mmff` charges fall back to Gasteiger with a warning when MMFF94 has no parameters. The route always says `label: "approximate, from empirical charges"`, because a surface coloured by empirical charges is a picture of a trend, not a computed potential, and the legend must not suggest more.

## 209. 3D export writes every hydrogen and an atom map · _v0.10.0 (services/three_d/export.py write, atom_map, _chosen, _data, FORMATS)

`write` loads the chosen conformer (or all) and writes MOL V2000 with every hydrogen explicit (V3000 above 999 atoms or when asked), SD with one record per conformer and the data fields `FORMCHEM_ENERGY`, `FORMCHEM_METHOD` and `FORMCHEM_CONFORMER`, PDB with MODEL records, or XYZ frames. Hydrogens are written, because a 3D file without them cannot be read back as the same geometry. `atom_map` answers with the label of each atom of the block (`atoms[i].id`, with `parent` for a hydrogen or an abbreviation atom), which is how the window maps a picked 3D atom to a fragment atom.

## 210. Stale conformers are dropped inside apply · _v0.10.0 (services/three_d/stale.py signature, watch, settle, _touched, _norm, ATOM_FIELDS, BOND_FIELDS, DEFAULTS, DIRECTED, OWN; services/store.py apply_now)

FORMAT.md says a conformer is valid only for the graph it was made from. `signature` covers what changes the molecule: atom element, charge, isotope, radical, hydrogens, label, expansion, generic, rgroup and query, and bond ends, order, stereo, query and topology (plain bond ends unordered, wedge, hash and hollow ends ordered, because flipping a wedge's narrow end changes the centre). Position, label side, colour, notes, map numbers, lone pairs, double-bond placement, bold or dashed and data fields keep conformers. `watch` notes the signatures of the fragments a transaction touches before it applies, and `settle` compares after: changed ones with conformers get `conformers` and `conformer` unset ops appended to the same recorded transaction, so undo restores the conformers with the old graph and the live `tx` message carries the drop. A transaction that sets `conformers` or `conformer` itself is trusted (the 3D routes, paste). The hook is two lines in `Store.apply_now`; nothing else is wired. The window applies the same rule to its own transactions (frontend log), so both sides agree without a resync.

## 211. Routes snapshot, compute in a thread, then check the graph · _v0.10.0 (routers/three_d.py _snapshot, _run, _unchanged, commit, _replace_ops, _fragment, _number, _method, _brief, GUARD)

A build or a conformer search takes seconds, so the routes copy the drawing under the lock, compute in `asyncio.to_thread` without the lock, and before committing compare the fragment's graph signature with the one they started from (`_unchanged`, 409 "The structure changed while 3D was being computed" if it moved). The check and the apply are not atomic: an edit landing between them would be followed by a conformer set that the stale rule trusts. A `Store.apply` that takes a precondition would close it; logged, not built. Every changing route needs the window key (`GUARD`); the reading routes (`measure`, `charges`, `molblock`, `structure`) are open to the local window. Numbers are clamped and checked by `_number` with the limits in the answer text. One transaction per command, labelled "Build 3D", "Conformers", "Minimise", "Dihedral scan", "Show conformer", "Open 3D structure" and "Extract ligand".

## 212. FormChem reads PDB and mmCIF itself · _v0.10.0 (services/three_d/structure.py Atom, Structure, detect, decode, element_of, EXTENSIONS, MIMES; services/three_d/pdb.py parse, _atom, MAX_ATOMS; services/three_d/mmcif.py tokens, read_blocks, _loop, _macromolecular, _small_molecule, _cell, parse)

RDKit's PDB reader drops HETNAM, HELIX, SHEET and the model count, and RDKit 2025.09 has no CIF reader. gemmi would do both but is MPL-2.0 and was not vetted, so `pdb.py` is an original fixed-column reader (ATOM, HETATM, MODEL, HETNAM, HELIX, SHEET, CONECT, TITLE, the id code) and `mmcif.py` an original tokenizer and `atom_site` reader (auth columns preferred, label columns as fallback, models, altlocs, `chem_comp` names, `struct_conf` helices, `struct_sheet_range`, text fields and quoted values). A small-molecule CIF with fractional coordinates is orthogonalised from its cell; symmetry mates are not generated, with a warning. `detect` decides the format from the bytes, then the name, then what the caller said. 1DRF reads in 37 ms; a 1.6 MB entry with 18448 atoms in 1.15 s.

## 213. The summary sorts residues and picks the primary ligand · _v0.10.0 (services/three_d/structure.py summary, primary, residues, is_polymer, residue_id, ligand_key, find_ligand, PROTEIN, NUCLEIC, WATER, ADDITIVES)

Polymer residues are the 20 standard amino acids with their common variants (MSE, SEP, TPO, PTR, HID, HIE, HIP, CYX and the like) and nucleotides; waters are HOH, WAT, DOD, H2O, TIP, TIP3 and SOL; everything else is a ligand, flagged `ion` (one non-organic heavy atom) or `additive` (GOL, EDO, SO4, PEG and similar). The primary ligand is the largest that is neither, so a crystallisation sulfate never takes the focus from the drug. Ligands are keyed `chain:het:number` (with an insertion code when there is one), which is the key `focus.residue`, `extract-ligand` and the window's Ligand dialog use. The summary per chain carries the residue count, the one-letter sequence and the first and last numbers.

## 214. Ligand bond orders: a template first, then perception · _v0.10.0 (services/three_d/ligand.py TEMPLATES, bond_orders, extract, _block, _from_lengths, _protonate, _planar, LENGTH_RULES, RING_LENGTHS, RING_MEAN, PLANAR_RMS, CARBONYL_MAX, MAX_TAUTOMER_TRIES)

PDB files carry no bond orders. `TEMPLATES` holds SMILES for 30 common het codes (nucleotides, cofactors, folate and methotrexate, sugars, buffers and cryo additives), written for FormChem from chemistry knowledge; no Chemical Component Dictionary file was read (it is CC0 if a larger table is wanted later). A template is applied with `AssignBondOrdersFromTemplate` (`bonds: "template"`). Otherwise, with hydrogens present, `DetermineBondOrders` tries total charges 0, -1, 1, -2, 2; without them, bond lengths decide: planar SSSR rings with ring bonds of 1.22 to 1.55 Å and a mean of at most 1.44 Å are aromatic, exocyclic double bonds only from aromatic atoms to terminal O or S, a carbonyl rule for trigonal carbons with a terminal oxygen, a valence clamp, then a lactam-first search over ring NH positions until RDKit can kekulise. Every perceived result carries `bond_orders_inferred`, so the window and agents say so. Folate from 1DRF perceived this way matched folic acid exactly before FOL joined the table. The ligand's atoms come through `MolFromPDBBlock` on a rebuilt HETATM block with its CONECT records; with none, bonds by proximity and a `proximity_bonds` warning. Stereo is read from the 3D coordinates, a 2D layout is generated, and the coordinates (with hydrogens added and placed) become the fragment's one conformer, method `file`.

## 215. 3D SD and MOL records keep their coordinates · _v0.10.0 (services/three_d/molfile3d.py read, record, _is_3d, _energy, SOURCE, MAX_RECORDS, GAP; services/three_d/document.py mdl_with_conformers, _has_depth, MDL_SUFFIXES)

A record whose z coordinates are not all zero is 3D: `record` reads it with RDKit, takes stereo from the 3D coordinates, lays it out in 2D for the page and keeps the file's positions as the fragment's one conformer (method `file`, an energy only when the record names one in a data field). The 2D reader would flatten the coordinates (`coordinates_flattened`), which is right for a drawing program and wrong for a conformer file. The importers ask `mdl_with_conformers` first for `.mol`, `.mdl`, `.sdf` and `.sd`: it looks at the first record only and reads the file this way when it is 3D and holds at most 200 records; otherwise the 2D reader runs as before. The report says `conformers_kept` (info).

## 216. A structure file becomes a model3d over its kept bytes · _v0.10.0 (services/three_d/readers.py read, model_object, used_ids, MODEL_SIZE; routers/three_d.py parse_3d, open_3d, open_bytes, _payload, _place_ops, _page, _public, structure_3d, _media_source; services/store.py add_file_media; services/package.py EXT_BY_MIME)

`open` takes multipart or JSON (text or base64). PDB and mmCIF default to `as=model`: the bytes are kept unchanged as media (`chemical/x-pdb`, `chemical/x-mmcif`; SD and MOL `chemical/x-mdl-sdfile` and `chemical/x-mdl-molfile` when opened as a model) through `Store.add_file_media`, and one transaction sets `media[id]`, adds the model3d object (`display` `cartoon` for a protein, else `ballstick`; `focus` the primary ligand with `residue`) and puts it on the page. Keeping the bytes means saving writes `media/[id].pdb` into the package (`EXT_BY_MIME`), Export gives the original file back, and nothing the reader does not understand is lost. SD and MOL default to `as=fragment` (entry 215). `parse` reads without touching a drawing, for previews and agents. `structure` answers the summary of a model3d's media, or for a fragment source its atom and conformer counts.

## 217. PDB and mmCIF through Open and Import · _v0.10.0 (services/three_d/document.py drawing, open_file, for_insert, read, describe, report_items, media_entry, StructureFileError, READ_LIMIT, MODEL_FORMATS; services/importers.py MODELS_3D, is_model3d, import_model3d, _with_conformers)

File Open of `.pdb`, `.ent`, `.cif` or `.mmcif` goes the JCAMP-DX way: `document.drawing` makes a new drawing with one model3d over the kept bytes and an import report line naming what was found ("PDB model placed as a 3D object: ..."). Import goes through `for_insert`, which hands the window the object and the bytes as a data URI for the clipboard insert. `describe` joins counts and plural pieces with "; ", which no translation key can match, so the model summary stays English inside a translated sentence; sending the parts as fields would fix it (key10). Files are read up to 64 MB.

## 218. The media route takes structure files · _v0.10.0 (services/store.py _structure_file, add_media; services/three_d/structure.py detect)

The window's Import of a PDB sends the bytes back through `POST .../media`, which knew pictures and JCAMP-DX only and answered 415 ("the drawing did not accept it"); so would a paste of a PDB model into another drawing. `add_media` now tries `structure.detect` after the picture and spectrum checks and records the structure mime; other text is still refused, with a message that lists the structure files.

## 219. Agent calls commit 3D changes under their own name · _v0.10.0 (routers/three_d.py AgentCall, _agent, _origin, _client, commit)

The MCP tools call the route functions in process rather than repeating them. To commit with origin `agent` and the agent's name (Agent activity, attribution, Stop), the body carries `_agent: AgentCall(name)`, an instance of a class that JSON can never produce, so an HTTP caller cannot pose as an agent by sending a field. `commit` reads it and applies with `"agent"`, the name and no window client.

## 220. The eight agent tools of 0.10.0 · _v0.10.0 (routers/mcp.py t_build_3d, t_conformers_3d, t_minimise_3d, t_scan_dihedral, t_measure_3d, t_open_3d_structure, t_extract_ligand, t_export_3d, _three_d, _fragment_of, _three_d_body, _stereo_text, _warn_text, _FRAG, _FF; MUTATING, _mutating; INSTRUCTIONS, WORKFLOW, GUIDE)

52 tools became 60. `_three_d` calls a route function with the agent marker and turns an HTTPException into a ToolError with the route's sentence. `_fragment_of` accepts a fragment id or a model3d bound to one, and takes the only structure when there is one, as the 0.9.0 tools do. The answers lead with what an agent needs to check its work: energy with method and engine, `all 11 stereo labels kept (...)` or what was lost, clashes, relative energies with populations, the scan's minimum and barrier, the ligand's SMILES and whether its bond orders were inferred. Classification: `build_3d`, `conformers_3d`, `minimise_3d`, `open_3d_structure` and `extract_ligand` are always gated; `scan_dihedral` only with `store: true` (a read-only scan changes nothing); `export_3d` only with an `output` outside the temporary folder, and never over an existing file; `measure_3d` reads. `open_3d_structure` places the model at `agent_out.free_spot` and closes a drawing it created when reading fails. `export_3d` writes through `export.write` directly, without a route, because it changes nothing. `./formchem agents sync` regenerated the tools reference and the manifest.

## 221. The notices read nested npm packages by their lock path · _v0.10.0 (setup/notices.py; THIRD-PARTY-NOTICES.txt; NOTICE.md)

3dmol brings `pako` twice (2.2.0 at the top and 1.0.11 under `upng-js`). The notices tool sorted packages by a tuple whose second item was a dict, so two equal names fell through to comparing dicts and crashed, and it read the top-level folder's licence for the nested one. It now sorts by name and lock path and reads each package from its own path. THIRD-PARTY-NOTICES.txt was regenerated offline (six npm sections added); NOTICE.md lists 3Dmol.js with GLmol (dual MIT or LGPL-3, taken under MIT), Three.js and jQuery (MIT) as its LICENSE names them.

## 222. Engine 3D texts the window shows are keys; some stay agent text · _v0.10.0 (setup/i18n_tool.py NOT_TEXT; frontend/src/i18n/keys/part15.json)

The engine's build and minimise warnings, route errors, file reading errors, import report items and ligand errors that reach the window are keyed in part15 as they render, with nested pattern keys (`Universal force field used: {0}.` wraps `no {0} parameters for {1}`). Left English on purpose: the ligand warnings and charge warnings the window does not show, the measure route's errors (the window measures itself), validation errors of fields the window always sends right, and every MCP text, which agents read. `NOT_TEXT` gained the save filter names, method ids, glTF accessor types, water residue names, unit readouts and the command results that only go back to agents. Two dead keys stay where they are (part01:8, the 0.10.0 placeholder text, and part13:187, the 0.9.0 media refusal), because removing them would shift indices in 25 languages.

## 223. A database is one SQLite file with a DELETE journal · _v0.11.0 (services/database/schema.py FORMAT, FORMAT_VERSION, APPLICATION_ID, TABLES, connect, version_of, create, check, migrate)

docs/DATABASE.md was written first (1b9bc84) so the engine and window built against one contract. A database is one `.fcdb` file so moving or backing up one file moves everything, records, fields, hit lists, forms, entries and the audit. The journal is DELETE, not WAL, so a closed database is never split into `-wal` and `-shm` files that a person could leave behind when copying. `application_id` 0x46434442 ("FCDB") and `user_version` 1 identify the file; `check` reports a newer version so the store can open it read-only instead of refusing it. Foreign keys are on for every connection, so field values, hit list items and entry links cascade.

## 224. One transaction per write, reads under the same lock · _v0.11.0 (services/database/store.py Database, writing, reading, next_number, audit, notify, bind; _open_file)

Every write is `BEGIN IMMEDIATE ... COMMIT` inside `writing(db)`, under `db.lock`, and every write calls `audit`; the search cache relies on that (entry 237). Reads take the same lock because one connection is shared by route threads and the import worker. `next_number` keeps `meta.last_number`, so a deleted top number is never handed out again. `_open_file` sets `busy_timeout` to 5000 ms: with the DELETE journal a second engine or the command line could otherwise get "database is locked" while the writer commits (a read waited 1.03 s for a lock held 1 s). `notify` broadcasts the `database` live message only after the commit, from any thread, through the loop `bind` records; routers/databases.py binds it on first use so it works before main.py's lifespan has.

## 225. A lock file beside the database, read-only for the second engine · _v0.11.0 (services/database/store.py _lockfile, _alive, _take_lock, open_path, close, close_all; app/main.py lifespan)

`[file].lock` holds pid, host, app and time. A second engine finding a live lock opens the file read-only with a sentence naming the other FormChem; a lock whose process is gone on the same host is taken over. Every write route answers 423 on a read-only handle. `close_all` runs when the engine stops, so a clean exit leaves no lock; a crash leaves one that the next open takes over.

## 226. Chemistry columns come only from register_values · _v0.11.0 (services/database/chem.py register_values, mol_from, query_from, parent, element_counts, similarity_fp, screen_fp, to_bytes, from_bytes, screen_passes, FP_METHOD, SCREEN_METHOD)

Canonical SMILES, InChI, InChIKey, skeleton, parent key, Hill formula, masses, element counts and both fingerprints are computed in one function from a molfile or SMILES, so a stored row and a query are keyed by the same code (exact search runs the query through it too). The parent is the standardised largest fragment, neutralised, so aspirin sodium chloride has aspirin's InChIKey as its parent key. Fingerprints are Morgan radius 2 and RDKit pattern, 2048 bits each, packed little-endian; the byte form and the screen test are shared with search.py.

## 227. Computed fields are the analysis panel's descriptors · _v0.11.0 (services/database/computed.py DESCRIPTORS, method, values, fill, computed_fields)

A computed field reuses `chem/props.measure`, the code behind the properties route, so a cLogP in a table equals the one in the Analysis panel. The contract's keys map onto props keys (`rotatable` to `rotatable_bonds`, `fsp3` to `fraction_csp3`, `charge` to `formal_charge`). A computed Field carries `method` (the props method plus the RDKit version), a key the window's Field type does not declare. A computed field added without a label is named after its descriptor (80ea55e). Persons cannot write a computed value (422).

## 228. Fields, typed values and the readable records view · _v0.11.0 (services/database/fields.py rebuild_view, ensure_view, create, change, delete, coerce, detect, NAME_RE, VIEW_BUILTINS)

The `records` view is recreated on every field change and on every open, with dates as `datetime(num, 'unixepoch')` and integers cast, so a generic SQLite browser shows `2024-07-14 00:00:00` and `28`, not epoch seconds and `28.0` (ba6d88f). Labels that clash with a built-in or another label get ` (name)` appended in the view. `change` accepts `type` as well as the documented keys, because the Fields dialog changes it; values convert between number and text storage and are dropped to or from computed. `coerce(..., text=True)` is the import path (strings, grouped digits, yes and no).

## 229. Forms on a 600 point grid, generated ones follow the fields · _v0.11.0 (services/database/forms.py layout, overlaps, generate, refresh, drop_field, listing, STYLES)

Items sit on a 600 point grid; every field gets a `label` item with the same `field` key so deleting the field removes both. Single, double and card forms are generated and regenerated on every field add, delete, hide, move or rename; a form saved as `custom` is never regenerated and only loses items of a deleted field. 0, 1, 5, 12 and 40 fields in all three styles gave no overlaps and nothing past x 580. A writable database with no form gets a default single-column one on first listing.

## 230. Duplicates follow the rules; numbers never come back · _v0.11.0 (services/database/records.py duplicate_ids, add, update, delete, page, register, DuplicateError, SORTS, MAX_LIMIT)

`duplicate_ids` compares `parent_key` with salts stripped, else `inchikey`; with stereo ignored it compares the first InChIKey block, and for the parent it does so by an index-friendly range (`>= 'BLOCK-' AND < 'BLOCK.'`). `on_duplicate: existing` answers the existing record with `existing: true`; `batch` keeps the number and sets `parent`. `page` orders a hit list by rank by default; `sort=score` and `rank` need a hit list; field sorts put empty values last; at most 500 rows a page. records.py is the engine API search and the notebook call.

## 231. Thumbnails are drawn once and inked when served · _v0.11.0 (services/database/thumbs.py render, themed, svg, THEMES, _PALETTES)

The `thumbs` cache key is (compound, size), so one RDKit drawing is stored with placeholder colours per element group and a transparent background, and `themed` swaps in the dark or light ink when it is served. The window sends `theme` from the body class actually painted, and `v` (the record's modified time) so a changed structure gets a new URL. First draw about 3 ms, cached under 1 ms.

## 232. Records and entries share one attachments table · _v0.11.0 (services/database/attachments.py store_bytes, link, read, LIMIT; services/notebook/attachments.py add_bytes, add_link)

A uid starting `c` or `n` picks the owner column. Stored files up to 50 MB keep their SHA-256 (413 above, with a hint to link by path); linked files are hashed once when linked. The hashes are what an entry's content hash covers (entry 249). The attachments route serves rows of either owner.

## 233. Jobs live in memory on worker threads · _v0.11.0 (services/database/jobs.py Job, start, get, cancel, wait, KEEP, REPORT_CAP)

Imports and large exports must not block the engine, so they run on daemon threads with counts, state and the failed-record report the window polls. The newest 50 finished jobs are kept; a report is capped at 5,000 rows (`report_truncated`). The Job adds `total`, `skipped`, `notes`, `seconds`, `created_fields` and `error` to the documented shape. Jobs end with the engine.

## 234. Import streams, commits in batches and never stops on a record · _v0.11.0 (services/database/imports.py preview, start, default_mapping, plain, PLAIN_REASONS, _structure_column, _Plan, _flush, BATCH)

SD, RD, SMILES, InChI, molfile and `.fchem` go through the 0.7.0 streaming readers (chem/records.py, gzip aware); the SD connection table is kept as the stored molfile. CSV and TSV find their structure column by header or by 80 percent of sampled values parsing, and the SD title becomes a `name` column when any record has one. Records are registered outside the lock and written in batches of 250, each its own transaction, so a 10,000 record import never holds the database; a record that cannot be stored rolls back to a savepoint and goes to the report. Dry runs track the keys seen earlier in the file, so their counts equal the real run's (505 records merged: 3 added, 501 updated, 1 failed both times). `plain` leads RDKit's messages with a plain reason and keeps RDKit's words in brackets (31e9f84). `.fchem` imports fragments only, because a compound row holds one molecule.

## 235. Export round-trips the fields; downloads are served once · _v0.11.0 (services/database/exports.py export, download, sweep, NON_SCALAR, KEEP_SECONDS; services/database/uploads.py save, sweep)

SD records get an empty title line and every scalar field as a data item under its label, so importing the file into a new database rebuilds the same fields (100 records: same InChIKeys, no value different). V2000 export reuses the stored molfile. Without a path the file goes to `Databases/.exports/` with a name without spaces (a space cut the URL, cccb9e6), is deleted after one download, and anything older than 24 hours is swept. Browser uploads go to `Databases/.uploads/` (1 GB cap, swept after a day).

## 236. One normaliser for every query, and names from the query · _v0.11.0 (services/database/query.py normalise, parse_formula, name_of, structure_text, QueryError, MAX_DEPTH, MAX_TERMS)

Searches, saved queries, the command line and agents all pass through `normalise`, which fills defaults (`charges: match`, `tautomers: ignore`, threshold 0.7) and names the bad key in a 422. The formula grammar reads `C6-8H*N1O0-2`. `name_of` turns the query into the hit list's name in plain words ("Substructure c1ccccc1 and mw <= 300"), molfile queries named by their SMILES, so the sidebar reads without opening the query.

## 237. The screening cache and its freshness gate · _v0.11.0 (services/database/search.py Screen, screen, _load, _gate, _backfill, audit_head, advance, forget, LOAD_PAGE, BACKFILL_BATCH)

Per database handle, numpy arrays hold ids, numbers, batches, both fingerprints as (N, 32) uint64 words with popcounts, SMILES and element counts, read in pages of 5,000 ids so the lock is released between pages (100,000 rows in 630 ms). Freshness is checked by compound count, newest id and newest audit row (3 to 6 ms); only when one moves is `max(modified)` scanned (133 ms on 100,000 rows, it reads every wide row). That depends on every compound write calling `store.audit`. Hit list and saved query writes advance the cached audit head inside their own transaction, so a search does not invalidate its own cache. Rows lacking a fingerprint are recomputed and written back in batches of 400, as the contract asks of readers.

## 238. Substructure: numpy screen, then a SubstructLibrary · _v0.11.0 (services/database/search.py _substructure, substructure_library, query_mol, BINARY_FROM, THREADS)

The pattern screen `(sfp & q) == q` runs on the cached words, and only candidates go to RDKit's `SubstructLibrary.GetMatches` restricted with `SetSearchOrder`, on 2 threads, with chirality as the term asks. A `CachedTrustedSmilesMolHolder` answers at once; from 5,000 records a worker thread builds a `CachedMolHolder` of pickles and swaps it in, because parsing SMILES during each match cost about 2 s per 100,000 rows (benzene: 1.4 s first, then 0.45 to 0.54 s, 30,769 hits). On 2,000 records the hits equal a brute-force `HasSubstructMatch` (546, no mismatch).

## 239. Similarity from popcounts, exact on the chosen key · _v0.11.0 (services/database/search.py _similarity, _exact, _neutral, _canonical, SIMILARITY_METHOD)

Tanimoto is computed for every row at once from popcounts; a hit is a score at or above the threshold (less 1e-9), so raising the threshold can only drop hits; scores agree with RDKit to 5e-7. Exact search keys on `inchikey` (stereo match, salts keep), `skeleton` (stereo ignore), `parent_key` (salts strip) or its first block (both ignored, a scan), with the database rules as defaults. Charges ignored compares uncharged canonical SMILES of the skeleton candidates; tautomers default to ignore (standard InChI), and `match` adds a canonical SMILES comparison.

## 240. Queries are masks, cheap terms first · _v0.11.0 (services/database/search.py _evaluate, _cost, _formula, _element, _text, _number, _date, _choice, _empty, run, matching_ids, methods_for, EQUAL_TOLERANCE)

Every term is a boolean mask over the cached rows. `and` narrows term by term with structure terms last, so a substructure screens only what the cheaper terms left; `or` evaluates only rows not yet matched; `not` is the complement within the universe (the database or `within`). Formula ranges test per-element count arrays built once per cache (C6-8N1 on 100,000 rows: 5.7 ms, 235 ms before 3543d5b). Text is matched in Python (casefold, whole word by lookarounds, regex), the same on every platform. `run` answers `took_ms` for the search alone, `screened`, `candidates` and the methods with the RDKit version; a search within a hit list is stored as `and [hitlist, query]`.

## 241. Hit lists in one transaction; temp tables when read-only · _v0.11.0 (services/database/hitlists.py create, combine, from_selection, update, delete, own_write, _scratch, _prune, KEEP_UNSAVED)

A hit list, its items and the prune of older unsaved lists (20 kept) are one transaction: a half-written hit list would be wrong, and 30,769 items stay well inside the lock budget. Ranks start at 1. Combining keeps the first list's order, drops scores and stores the result as hitlist terms so it can be re-run. On a read-only database `_scratch` creates TEMP tables that shadow the file's (SQLite resolves unqualified names to temp first) and copies the saved lists in, so search, combine, selection, plot and paging work there; renames and saves answer 423.

## 242. Saved queries and plot points · _v0.11.0 (services/database/saved.py create, run, _folder; services/database/plot.py points, _axis, TEXT_BUILTINS)

A saved query stores the normalised node and a folder cleaned of empty segments; running it names the hit list after it and writes `last_run` and `last_count` (not on a read-only file). `points` gives `[uid, x, y]` (or `[uid, x]`) in hit list rank or registration order for rows that have every asked value, counts the rest as `missing`, and names the method of built-in masses and computed fields. A text built-in such as `smiles` answers 422 with the reason, not 404 (28b35c9).

## 243. The database routes are thin; a duplicate is a 409 with its rows · _v0.11.0 (routers/databases.py GUARD, VIEW_GUARD, _bind; routers/db_search.py GUARD; frontend engine/database-api.ts DuplicateError)

Routes call the services on a worker thread and turn `DatabaseError` into its status. The jobs, uploads and downloads routes are declared before `/{db}` so they do not read as handles. A duplicate answers 409 `{detail, duplicates}` at the top level; the window's `DuplicateError` and `db_add_record`'s `structuredContent` read the same keys (1c9086a), so there is one shape everywhere.

## 244. Database reads need the window key; pictures take a view key · _v0.11.0 (core/window_key.py VIEW, VIEW_PARAM, require_view; routers/system.py GET /api/window/view-key; routers/databases.py VIEW_GUARD)

Records hold private data, so every database GET needs the window key, not only the middleware (46fcd1e). Thumbnails and attachments load through img and a tags that cannot send a header, so they also accept a second random key in the query (`k`) that opens only those two routes; the full window key never enters a URL or the access log. The window fetches the view key once, right after the window key and before the app mounts, so building a picture URL is synchronous.

## 245. Browser windows upload, adopt and download · _v0.11.0 (services/database/uploads.py adopt; routers/databases.py open; services/database/exports.py download)

A browser window has no file paths. Imports go through an uploaded copy; exports without a path come back as a one-time download. A dropped or chosen `.fcdb` is uploaded, then `POST /api/databases/open {path, adopt: true}` moves it out of the swept uploads folder into `Databases/` under a free name and opens it. Only a file directly in `.uploads/` with the `.fcdb` suffix is accepted (422 otherwise, `/etc/passwd` included).

## 246. library.json keeps the databases list · _v0.11.0 (services/library.py remember_database, databases; services/database/info.py remember, create_database, open_database, known)

Home lists databases from the `databases` list of `library.json`: `{id, path, name, opened, count}`, capped at 50. An open moves the database to the top; a count update keeps the order. `open_database` is the one place the routes and the command line open a file, so it always makes sure the records view exists and remembers the database.

## 247. ./formchem db · _v0.11.0 (services/database/dbcli.py USAGE, add_parser, run, create, describe, import_file, search, export, _errors_csv; app/cli.py; formchem, formchem.bat)

The command line opens a database through the same services as the routes, so it takes the lock and a running engine sees the file read-only while it works. `db` goes through the same launcher as `convert` in both dispatchers. Ctrl+C cancels an import job and waits for it to end. `--errors` writes every failed record to a CSV file; `--json` prints the service answer. Exit code 0, 1 for an import that did not finish `done`, 2 for a refused call.

## 248. The nine database tools · _v0.11.0 (services/agent_db.py TOOLS, NAMES, MUTATING, mutating, call; routers/mcp.py AGENT_MODULES, INSTRUCTIONS, WORKFLOW)

Agent modules define tools in the `_tool` shape, frozen `NAMES` and `mutating(name, args)`, and mcp.py walks one `AGENT_MODULES` tuple for the list, the gate and dispatch, so a later module adds one name (562bb07). `db_create`, `db_open`, `db_add_record` and `db_update_record` always ask; `db_import` unless `dry_run`; `db_export` only with a path outside the temporary folder. `db_search` is read-only although it adds an unsaved hit list, which is search history the person sees, pruned at 20. A duplicate without `on_duplicate` is an error listing the duplicates and the three choices. Calls run on a worker thread and write as `agent:[name]`. 60 tools became 69 here and 71 with the notebook.

## 249. The entry hash covers eleven keys · _v0.11.0 (services/notebook/content.py KEYS, HASH_METHOD, canonical, digest, attachment_hashes, of_row)

The hash is SHA-256 over canonical JSON (sorted keys, no spaces, UTF-8) of exactly the eleven keys of DATABASE.md, attachments as their sorted hashes. `of_row` always reads from SQLite, so `date` is a float (a REAL column) in every hash and export; a verifier must hash the JSON export's values as written.

## 250. Signing, and the version kept when a signed entry changes · _v0.11.0 (services/notebook/entries.py sign, after_change, update, version, versions_of)

Signing always records a new `signed` version, also when the entry was already signed and unchanged. The `edited-after-signing` row copies the newest signed version's content and hash (the content as it was signed, not the content just before the edit) and is written only while the status is `signed`, so once per signing. A patch that leaves the hash unchanged is not a change; going back to the signed text keeps `modified`. Attaching a file runs the same rule, because attachment hashes are content.

## 251. Entry search, schemes and stoichiometry · _v0.11.0 (services/notebook/entries.py listing, _haystack, count; services/notebook/scheme.py checked, molecules, cached_molecules, stoichiometry, from_reaction, one_page, fchem, pictures, STOICH_METHOD)

Text search casefolds and needs every word, over title, procedure, observations, tags and product sample ids; newest entry first. Substructure takes SMILES, else SMARTS; each scheme fragment goes through `derive.derive_fragment` to SMILES, and molecules are cached per (database, entry, modified) so an unchanged scheme is never read again (0e0525c). A scheme must pass `package.check` and have one page. Stoichiometry is computed on every read by `reactions.perceive_page` and `stoich.compute`, named with FormChem's and RDKit's versions, never stored. Agents give reaction SMILES or RXN (`from_reaction`) or an open drawing cut to one page (`one_page`).

## 252. Products link entries to records · _v0.11.0 (services/notebook/products.py normalise, resolve, link, entries_for)

Products are normalised to the documented shape, and every product with a compound uid becomes an `entry_compounds` row with its sample ids, cleared when the products are emptied. An unknown uid is refused before anything is written. `entries_for` lists the entries that made a record.

## 253. Entries export as HTML or JSON · _v0.11.0 (services/notebook/export.py to_html, to_json, export, render, _clean_svg, INLINE_LIMIT; services/notebook/markup.py blocks, inline, to_html)

The HTML file is self-contained: the scheme as inline SVG (the window's picture when sent, cleaned of scripts, foreignObject, event attributes and javascript links; otherwise RDKit depictions), the stoichiometry with its method, image attachments up to 4 MB as data URIs, print rules. The markup renderer escapes every character first and knows paragraphs, dash bullets, bold and italic only. JSON is `formchem-entry` version 1 with content, hash, status and every version with its content, so each hash can be recomputed. Without a path the file goes to `Databases/.exports/`.

## 254. The notebook routes and its two tools · _v0.11.0 (routers/notebook.py; services/agent_notebook.py TOOLS, NAMES, MUTATING, mutating, call)

Thin routes under `/api/databases/{db}/entries` with the window key, plus a download route for the browser (a POST, so it can carry the picture) and `scheme.fchem` for Edit Scheme; both added to the contract (c2c1cb7). `nb_add_entry` validates products and record uids before creating, so a refused call writes nothing; it always asks; entries from agents are never signed, because signing is a person's statement. `nb_search` never asks.

## 255. The icon set is sized from the owner's masters · _v0.11.0 (assets/icon_src/build.py, assets/icon_src/masters/; src-tauri/icons; frontend/src/ui/brand.ts, public/favicon.svg, public/splash.html)

The owner supplied six 1024 pixel masters on 5 December 2026 (app icon on dark and light, the card alone with and without shadow). The app master feeds the macOS, Windows and Linux sizes from 64 pixels; the card alone, cropped square, feeds 48 pixels and below so the structure stays readable. The in-app mark, favicon and splash are a vector redraw of the card. Nothing is drawn from SVG any more, so `cairosvg` and its NOTICE row went.

## 256. The Library folder is its own, written atomically with the index last · _v0.12.0 (services/live_structures.py LIBRARY, ITEMS, INDEX, folder, index_path, read_index, write_file, write_index, present, drop_files, delete)

`FORMCHEM_DATA_DIR/Library/library.json` is a different file from `FORMCHEM_DATA_DIR/library.json` (recent drawings and databases, services/library.py); the names follow LIVE_STRUCTURES.md. Every file goes through `core/files.write_atomic` (temporary file in the same folder, fsync, rename): item files first, `library.json` last, so a sibling reading the index never finds an item whose files are half written. Delete writes the index first, then removes the files, and readers skip items whose files are missing (`present`).

## 257. One item per structure and kind; recent is capped by use · _v0.12.0 (services/live_structures.py add, update, prune, kinds_of, clean_kinds, _used, RECENT_CAP, KINDS, new_id, ID_PATTERN)

A non-live add whose canonical SMILES matches a non-live item merges the kinds instead of adding a copy, so starring twice or starring a template gives one item. Live adds are always a new item: two sibling documents must never share an id by accident. Recent is capped at 50 by an extra `used` time (set on add, insert and adopt; falls back to `modified`), and an item that loses its last kind is deleted with its files in the same write. Ids are `s` plus 10 lower-case letters or digits, drawn until unused.

## 258. Items are described by the analysis services; the engine draws pictures without a window · _v0.12.0 (services/live_structures.py describe, chem_fields, source_svg, source_png, engine_pictures, store_files, svg_size, png_bytes, PNG_WIDTH)

SMILES, InChIKey, formula and mass come from `perceive.prepare`, `ids` and `mass.average_mass`, not RDKit descriptors, so the numbers match the Analysis panel; items carry an extra `method` naming them. A reaction is stored as `kind: reaction` with its RXN file (`writers.export_document(doc, "rxn")`) and reaction SMILES, and no formula or mass. The window sends the pictures it drew (SVG with the source embedded and subset fonts, PNG 512 pixels wide with the source in iTXt) as extra fields of the POST; agents and adopted objects without a PNG get RDKit pictures from depict.py with the source embedded in the same carriers, so every reader of embedded drawings finds it.

## 259. A live drawing is an ordinary drawing plus a link · _v0.12.0 (services/live_structures.py open_live, save_live, rewrite, LINKS, links, sibling_name, _drawing; routers/structures.py live_links, save_structure)

A live drawing is a normal session with `LINKS[doc_id] = {id, rev, from, name}` beside it; nothing is written into the drawing, so a Save As copy carries no live mark. `open_live` builds the drawing from the item SVG's embedded source with a new document id and the item name as title, then broadcasts `opened` and `live-open`; an item already open is brought forward by broadcasting `live-open` again (660b55f). `save_live` describes the whole page again, rewrites the files, raises rev, marks the session saved (`saved` with `path: null`) and broadcasts `live-structure`. The sibling's name is cleaned to letters, digits, spaces, dots and dashes before it reaches the title.

## 260. An object from another computer keeps its id and the higher rev · _v0.12.0 (services/live_structures.py adopt, object_source, live_object, _rev, OBJECT_FORMAT, FORMAT_VERSION)

An object whose id is unknown, or whose rev is higher than the library's, is written from the object's SVG source keeping its id and rev; a lower or equal rev keeps the library item. So a document carried to another computer reopens the structure it holds, and an older copy never overwrites a newer edit.

## 261. edit-live posts to the running engine with the agent token · _v0.12.0 (services/live_structures.py open_request, edit_live; app/cli.py edit-live; formchem, formchem.bat)

`./formchem edit-live` takes a library id, a path to `items/[id].svg` (read as the id) or a JSON object file, reads the port from `engine.json` and posts to `/api/structures/open` with the agent token, so it works from any terminal without the window key. Exit 0 when opened, 1 when FormChem is not running or refuses (the engine's reason is printed), 2 when the argument cannot be read. The dispatchers route `edit-live` through setup/convert like `convert` and `db` (b3b5f87).

## 262. The agent token writes to /api/structures and nothing else · _v0.12.0 (core/window_key.py AGENT_WRITES, agent_may_write, WindowKeyGuard; routers/structures.py _guard, GUARD, structure_picture)

The global guard refuses every non-GET without the window key, which stopped agents and `edit-live`. A valid bearer token now passes it for `/api/structures` and paths under `/api/structures/` only (exact prefix plus slash, so `/api/structuresX` stays 403; checked with curl, 98febea). The routes themselves take the window key or the token, reads included. The picture route is unguarded like the media route, because an `img` element cannot send a header; LocalGuard still keeps it to local origins.

## 263. The file watch polls once a second and knows FormChem's own saves · _v0.12.0 (services/file_watch.py POLL_SECONDS, ensure_started, stop, check, stamp, disk_modified, reload, keep, pending; app/main.py lifespan; routers/structures.py watched_files, resolve_file_change)

An asyncio loop compares `os.stat` (mtime_ns and size) of each open drawing with a path once a second, with no file-system notification library. FormChem's own saves write `modified` into document.json, so on a change the watcher reads only that value from the zip and stays quiet when it equals the session's. A missing file broadcasts `missing: true`. Reload applies the disk document as one undoable transaction, the way Restore Version does, then marks the drawing saved; Keep Mine marks it unsaved so the next save writes over the outside change. The lifespan starts and stops the loop (c6a97ca), so nothing waits for the first window call.

## 264. The structure description runs FormChem's own groups and ring names · _v0.12.0 (services/describe.py GROUPS, RING_NAMES, functional_groups, ring_systems, ring_name, _skeleton_key, _join_kind, stereo, _name, describe, from_fragments, from_smiles; routers/describe.py run, _source, _from_doc)

The 42 functional group SMARTS and the 51 ring skeletons were written for FormChem. Each SMARTS marks its core atoms with map numbers; groups run in priority order and a match is skipped when a core atom is already claimed, so an ester's O is not also an ether and urea's N is not an amide; carbonyl patterns use `#6X3`, `#7X3` and `#8X2` so aromatic carbonyls (caffeine) match. A ring system is named by writing its ring atoms alone as SMILES with hydrogens and charges cleared and comparing canonical forms, so substituents do not matter but bond orders do (testosterone's unsaturated nucleus is not called gonane). Every part names its method. The route takes fragments, a SMILES or an open drawing behind the window key, up to 1,000 atoms and 200 fragments.

## 265. HELM monomers are FormChem's own data, checked when they load · _v0.12.0 (data/helm_monomers.json; services/helm/monomers.py Monomer, Library, _monomer, build, library, cap, attachment_labels, canonical, inline, LEAVING)

No monomer library had a licence cleared, so the 55 monomers were written from textbook structures (20 L amino acids, 19 D forms, Aib, Nle, Orn, Sar, Hyp, pE, the caps ac and am, R, dR, P, A, C, G, U, T) and the file says so in `source`. Each carries its attachment SMILES with `[*:n]`, its capped form and the leaving group of each point. The loader caps every attachment SMILES itself and refuses the file if the result differs from `capped`, so a typo cannot ship. R3 sits on C, K, D, E and Orn (and their D forms), the points disulfide and lactam bridges use. Inline SMILES monomers take H at every point.

## 266. The HELM reader refuses with the character where it stopped · _v0.12.0 (services/helm/parser.py parse, _sections, _split, _Reader, _units, _polymers, _connections, HelmError, MAX_TEXT, MAX_MONOMERS, MAX_REPEAT)

Sections split on `$` outside brackets, braces and quotes; one section or four or five are accepted, the fifth empty or `V2.x`. Refused with a position: BLOB, mixtures, repeat ranges, hydrogen-bond pairs, `?` attachment points and polymer groups. Whole repeat counts expand the dot unit; monomer numbers count branch monomers in order (`R(A)P` is 1, 2, 3) as HELM does. Annotations are kept as text with a note. Limits: 100,000 characters, 2,000 monomers, 500 repeats.

## 267. Monomers are joined by zipping attachment points · _v0.12.0 (services/helm/assemble.py assemble, _resolve, _links, _check, _combine, Placed, Link, Assembly, MAX_ATOMS)

Each bond's two dummies get one shared atom map number and `Chem.molzip` joins them, which keeps every tetrahedral centre (checked on adenosine and thymidine keys before the writer existed). Unused points become their leaving atom. Combining is a pairwise tree, so 2,000 monomers are not quadratic; 20,000 atoms is the limit. The package exports the function as `build_molecule` so it does not hide the `assemble` submodule (03fb9cc).

## 268. Writing HELM cuts known bonds and is offered only when it reads back · _v0.12.0 (services/helm/writer.py CUTS, PATTERNS, PARTNER, write, pieces_of, _cuts, _pieces, _match, _labels, _assign, _topology, _branch; services/helm/__init__.py from_mol, _same, read, method)

The writer cuts alpha-carbonyl amides, acetyl amides, S-S, the ester O-P and the sugar C1' to base N, and side-chain lactams (4449a9e), caps each side with the leaving group of its cut, and matches the piece by canonical isomeric SMILES. Which R label sits on each cut atom comes from a substructure match against the monomer's labelled capped form; phosphate's two labels on one atom are resolved from the partner. Backbone runs R2 to R1, a base on sugar R3 is a branch, everything else is a connection. A piece with no stereo drawn matches the first (L, D-sugar) monomer with a `stereo_assumed` note. The HELM written is parsed and built again and compared by InChIKey (flat SMILES when stereo was assumed); a mismatch is refused, never offered. `read` names the reader, the monomer data version and count, RDKit, the mass source and the layout candidate the scorer chose (9c5f98a).

## 269. The HELM routes answer a syntax error as data · _v0.12.0 (routers/helm.py parse, from_structure, monomer_list, _guard, _structure, _bond_length)

All three routes need the window key. A syntax error is a 200 with `ok: false` and `error {text, position}`, so the dialog validates on every key without treating a half-typed string as a failure.

## 270. xtb and CREST are found where the person put them, never shipped · _v0.12.0 (services/xtb/__init__.py XTB_HOME, CREST_HOME, LICENCE; services/xtb/discovery.py PROGRAMS, find, _locate, _candidates, folders, version_of, _checked, usable, status, child_env, LIFE, VERSION_WAIT)

Plan question Q9 is unanswered, so its default (b) applies: the LGPL-3.0 programs run only as separate processes the person installed, and FormChem neither includes nor downloads them. The lookup is the setting (a file, or a folder holding it), then PATH, then conda and mamba prefixes and the usual bin folders; `--version` runs with a 15 s limit. Only a program that runs is cached, for 30 s, so an install made while FormChem is open is seen the next time (7531c12). Children get `OMP_NUM_THREADS=n,1`, `OMP_MAX_ACTIVE_LEVELS=1`, the MKL and OpenBLAS thread counts and `OMP_STACKSIZE=1G` when unset (xtb's own advice); CREST gets xtb's folder first on PATH because it calls the xtb program.

## 271. Inputs keep the 3D label order and check the electrons · _v0.12.0 (services/xtb/inputs.py Start, start, electrons_check, xyz, xtb_argv, crest_argv, MAX_CHARGE, MAX_UHF)

Jobs start from the stored conformers, or from a fresh ETKDGv3+MMFF94 build, written in `molecule.prepare`'s label order (heavy atoms, then hydrogens), so results map back by index. Charge defaults to the sum of formal charges and unpaired electrons to RDKit's radical count; their parity is checked against the electron count before anything starts, with the reason in plain words.

## 272. A program runs in its own process group with its log in a file · _v0.12.0 (services/xtb/runner.py Process, Outcome, stop_all, POLL, GRACE, LOG)

Output goes to `output.log` in the job folder and is read line by line, so no pipe can fill and block. Each program gets its own process group (`start_new_session`; on Windows `CREATE_NEW_PROCESS_GROUP` and `taskkill /T`), and cancel or the time limit sends SIGTERM, waits 3 s, then SIGKILL; `atexit` stops running programs when the engine exits. Checked with stand-in programs only.

## 273. One job at a time; a folder is kept only when a job fails · _v0.12.0 (services/xtb/jobs.py Job, Options, options, submit, get, listing, cancel, _prune, _collect, _on_line, _argv, MAX_RUNNING, KEEP_JOBS, FORGET_AFTER, MAX_KEEP; services/xtb/parse.py)

xtb and CREST use every thread given, so one job runs at a time and the time limit covers the whole job (600 s for xtb and 3,600 s for CREST by default, a week at most). The folder is deleted on success, cancel and timeout, kept on failure so the person can read the program's files, and deleted when the job is forgotten after an hour (259a9d8). Energies come from the last TOTAL ENERGY line, else the `xtbopt.xyz` comment; convergence from the log, else `.xtboptok`. CREST energies come from the comment lines of `crest_conformers.xyz`, `crest.energies` only when a comment has none, and the ensemble is cut to `keep` in file order. The parsers were checked on files written by hand from the documented formats, not on real output.

## 274. Results go back as one 3D transaction with a program record · _v0.12.0 (services/xtb/writeback.py records, program, label, Result, CONFORMER_METHOD; routers/xtb.py _applier, start_job, LABELS; docs/FORMAT.md conformers)

A result must have the input's element order, else the job fails with 502. Conformers go through `molecule.add_conformer` and `molecule.record` with method `xtb` and energy in kcal/mol (Eh times 627.509474), and a `program` record (name, version, method, solvent, charge, uhf, energy in hartree, gap) that FORMAT.md, model.ts and model.py describe (c8aedcd). Stereo is checked with `verify.stereo`: CREST conformers that lost it are dropped and counted, an xtb result is kept with `stereo_changed`. The write-back replaces the fragment's conformers through `three_d.commit` and `_replace_ops` with the stale signature, so an edit during a run fails the job with the 3D 409 text and leaves the drawing alone; an optimisation keeps only its own conformer, so MMFF94 and xtb energies never sit side by side.

## 275. The xtb routes and the three settings keys · _v0.12.0 (routers/xtb.py xtb_status, xtb_settings, xtb_optimise, xtb_single, xtb_crest, xtb_jobs, xtb_job, xtb_cancel, _guard; services/xtb/discovery.py save, settings, threads, SETTING_XTB, SETTING_CREST, SETTING_THREADS; services/xtb/solvents.py ALPB, ALIASES, solvent_of)

Every route needs the window key. A missing program is a 424 naming the project address, bad input a 422 (the parity reason included), an unknown drawing or object a 404. `xtbPath`, `crestPath` and `xtbThreads` are written through `config.write_settings` by the settings route, so `SETTINGS_KEYS` in system.py is not touched; threads default to the smaller of 4 and the CPU count. The 24 ALPB solvents are the ones xtb documents, with a few aliases (dcm, chloroform).

## 276. The six agent tools join AGENT_MODULES · _v0.12.0 (services/agent_library.py TOOLS, NAMES, MUTATING, mutating, call; services/agent_helm.py TOOL, TOOLS, NAMES, mutating, call, t_draw_from_helm; services/agent_xtb.py TOOLS, NAMES, body, call, NOT_SHIPPED; routers/mcp.py AGENT_MODULES, INSTRUCTIONS, WORKFLOW)

The three modules took the agent module shape (ed5029a) and `AGENT_MODULES` now holds five modules, so tools/list has 77. `library_add`, `draw_from_helm`, `xtb_optimise` and `crest_conformers` ask the person the first time; `library_list` and `live_structure_object` are read-only. HELM and xtb build their `Agent` from the name, because `_draw`, `_apply` and `_three_d` read only `a.name`. The xtb tools wait for the job and answer with hartree and kcal/mol, the gap, convergence and the program label, and every description says the programs are not shipped. Workflow lines 7c and 7d name them. `setup/agents.py` reads these modules' TOOLS by AST and cannot read `{**_KIND, ...}`, the `[*...]` solvent list, f-strings over imported limits or the `TOOLS = [TOOL]` shape, so `./formchem agents sync` stops at 0.12.0 until the reader learns them or the modules spell them out.

## 277. The deep link plugin and the formai scheme · _v0.12.0 (src-tauri/Cargo.toml, Cargo.lock, src/main.rs, tauri.conf.json plugins.deep-link, capabilities/default.json)

`tauri-plugin-deep-link` 2.6.3 (Apache-2.0 OR MIT) matches tauri 2.12; single-instance gets its `deep-link` feature so a second launch forwards the `formai://` argument on Linux and Windows, and `register_all()` in setup registers the scheme for the AppImage. The capability `deep-link:default` allows `get_current`. The existing `RunEvent::Opened` handler keeps only file URLs, so `formai://` links reach the window only through the plugin. `cargo check` stopped at gdk-sys (no GTK headers on the build machine), so these lines were checked against the plugin's source, not compiled.

## 278. The notices cover the deep link crates · _v0.12.0 (NOTICE.md; THIRD-PARTY-NOTICES.txt; setup/notices.py)

The plugin brought rust-ini 0.21.3, ordered-multimap 0.7.3, dlv-list 0.5.2, const-random 0.1.20, const-random-macro 0.1.18, crunchy 0.2.4, hashbrown 0.14.5 and tiny-keccak 2.0.2 (CC0-1.0). THIRD-PARTY-NOTICES.txt was regenerated with the engine's own virtual environment and `packaging` added on PYTHONPATH from a scratch folder: the system Python holds other versions of numpy, click and fonttools and would list the wrong ones. That run also moved cryptography to 51.0.1 and idna to 3.21, the versions installed in the engine's environment.

## 279. The frozen engine carries the whole data folder at app/data · _v0.13.0 (build_app; setup/freeze_backend; setup/freeze_backend.bat)

Up to 0.12.0 PyInstaller was given only `backend/app/data/templates` (at `templates`), so in every desktop build the names dictionary under `data/names/` was missing (Structure from Name fell back to the systematic parser and caffeine drew nothing) and `data/helm_monomers.json` was missing (every HELM call answered 500). The three freeze commands now add `backend/app/data` at `app/data`, which is where the services look: each one resolves its data from its own file (`Path(__file__).resolve().parents[...] / "data"`), and in the frozen engine `app/services/...` sits under the same root as `app/data`. The `templates` entry stays for `services/templates.py builtin_dir`, which in a frozen engine reads `templates` from the resource folder, not from `app/data`. Checked against the frozen engine (cc0e315): the 0.12.0 binary answers caffeine with no structure and HELM with 500; the new one gives RYYVLZVUVIJVGH-UHFFFAOYSA-N and `PEPTIDE1{G.G}`. A new data file under `backend/app/data` therefore ships with no setup change, as long as it is read relative to the services folder.

## 280. Demo drawings are engine data, read relative to the services folder · _v0.13.0 (services/demos.py DATA_DIR, MANIFEST, KINDS, catalogue, _read, _stamp, find, listing, summary)

Home's demos must open in the desktop app, so they live under `backend/app/data/demos/` and ride entry 279. `DATA_DIR` is `parents[1] / "data" / "demos"` because demos.py sits directly in services (names/dictionary.py is one level deeper and uses `parents[2]`). `demos.json` lists id, file, title, description and kind; `catalogue()` reads it, runs `model.validate` on each drawing, keeps a demo whose file fails out of the listing with its error, and caches the whole catalogue by a stamp of the folder's file times, so editing a demo needs no restart. The documents are plain JSON, not `.fchem` packages: none carries media.

## 281. A demo opens as a fresh, unsaved copy · _v0.13.0 (services/demos.py copy_of, open_copy)

`copy_of` gives the drawing a new document id, sets created and modified to now and `meta.app` to the running version, and drops `meta.imported`. `open_copy` adds it to the store with no path and not dirty, broadcasts `opened` and schedules derive, the same steps as `live_structures.open`, so Save asks for a place and the shipped file is never written. No `meta.demo` marker is added: FORMAT.md lists the meta keys the app writes and is a contract file.

## 282. The engine draws its own demo previews · _v0.13.0 (services/demos.py thumbnail, thumbnail_of, _fragment_svg, _label, _side, _arrow_svg, _text_svg, _model3d_svg, _spectrum_svg, _plus_svg, _table_svg, _object_svg, VALENCE, CPK)

Home needs a preview before any drawing opens, and the engine has no document-to-SVG writer (pictures are made by the window's renderer). demos.py draws a small SVG itself: bonds with the double-bond side from neighbour cross products, wedges and hashes, heteroatom labels with implicit hydrogens from a small valence table, straight and curved arrows (an SVG arc from `bend`), text runs and plus signs, the 3D object as a ball and stick of the active conformer at a fixed 35 and 20 degree view, and spectra as sticks from multiplets and integrals. Ink is `currentColor` set as attributes: a `<style>` element inside inline SVG applies to the whole window, so the first version's `.is-fill` rule would have leaked (43a7143). Labels use fixed character widths; the previews are for recognition, not print.

## 283. The demo routes · _v0.13.0 (routers/demos.py list_demos, demo_thumbnail, open_demo, _guard, GUARD; app/main.py)

`GET /api/demos` answers each demo's id, title, description, kind, object counts and its preview as SVG text (about 33 KB for all five), so Home fills its cards in one patch with no image loads. `GET /api/demos/{id}/thumbnail.svg` serves one preview as `image/svg+xml`. `POST /api/demos/{id}/open` needs the window key like the other document routes and answers the store's document info plus `demo`. An unknown id is 404. Agents reach the demos with `run_command demos` (the window) or the open route; no MCP tool was added.

## 284. The demo drawings were baked from the 0.12.0 engine · _v0.13.0 (data/demos/aspirin.json, aspirin-synthesis.json, enantiomers.json, cholesterol-3d.json, benzocaine-nmr.json)

Aspirin and the two-step synthesis are copies of the browser demos' documents (`demos/drawing/src/aspirin.json`, `demos/reactions/src/scheme.json`); the synthesis also carries its two curved mechanism arrows, built in Python the way `demos/reactions/src/mechanism.ts` builds them at load (anchor gap 0.15, bends 90 and 220). The enantiomers come from stereo SMILES through `agent_draw.structure_ops` with `style.stereo_labels: "cip"`; cholesterol carries the three MMFF94 conformers baked for the 3D browser demo and a `model3d` object bound to the fragment; benzocaine's 1H spectrum comes from `nmr.document.spectrum_ops` at 400 MHz with five multiplets linked to atoms. The baking script lived outside the repository; `model.validate` returned no errors for all five, and the committed JSON is the record (conformer searches are not bit-for-bit repeatable).

## 285. The desktop check names the files the bundles need · _v0.13.0 (setup/desktop_check, setup/desktop_check.bat)

The bundles now reference the document icons (`src-tauri/icons/documents/`), the Linux MIME package and desktop entry, and on Windows `windows/hooks.nsh`. A missing one fails deep inside the Tauri bundler with a bare path; the check fails first, naming the file and the command that makes it (`python3 assets/icon_src/build.py` for the icons). Checked with every file present and with `fcdb.ico` moved away.

## 286. Document icons come from the same masters · _v0.13.0 (assets/icon_src/build.py document_icon, icns; src-tauri/icons/documents/)

`document_icon` puts the owner's card master on a folded sheet labelled FCHEM, or on a stacked sheet labelled FCDB, in Arimo bold from `frontend/public/fonts` (OFL); at 48 pixels and below the label is dropped and the card enlarged, because it cannot be read. `icns()` takes an optional small master for the 16 and 32 pixel entries. The script writes PNG sizes 16 to 512 (Linux), `.ico` (Windows) and `.icns` (macOS); rerunning it leaves every existing app icon byte for byte the same.

## 287. The Flatpak exports the file types under the app id · _v0.13.0 (src-tauri/flatpak/ai.nodemode.formchem.yml, ai.nodemode.formchem.metainfo.xml)

The manifest installs the MIME package and the mimetypes icons from the deb. Flatpak exports only files whose names start with the app id, which is why the package is `ai.nodemode.formchem.xml` and the icons `ai.nodemode.formchem.document` and `ai.nodemode.formchem.database`: deb, rpm and Flatpak share one name. The metainfo lists the twelve MIME types under `provides/mediatype` so software centres offer FormChem for those files, and gains a 0.13.0 release line (keep its date equal to the CHANGELOG's). flatpak-builder is not installed here; the YAML parses and xmllint accepts the metainfo.

## 288. The template library holds whole molecules, each with its InChIKey · _v0.14.0 (data/templates/starters.json, heterocycles.json, polycyclic-aromatics.json, amino-acids.json, sugars.json, nucleosides.json, drugs.json, natural-products.json, reagents-catalysts.json, solvents.json; services/templates.py _read_file, _summary, INCHIKEY)

The owner's rule: templates are only starter molecule structures and whole real molecules, not single parts. The 0.5.0 library mixed compounds with fragments (25 protecting groups with `*` stubs, generic steroid skeletons, a phosphodiester linkage, generic Haworth rings, a dipeptide backbone); they are gone, and the abbreviation library already holds Boc, Fmoc, TBS and the rest. 260 named compounds remain in ten category files; 260 is above the brief's "about 200" because nothing real was cut to hit a number. Ids were kept where the compound stayed (`benzene`, `pyridine`, `l-alanine`), so `insert-template {id: benzene}` still works; removed and renamed ids are listed in the templates14 notes. Each entry has an optional `inchikey`, validated by the `INCHIKEY` pattern and passed through the listing; it is the key of the drawing as the engine builds it, compared with PubChem's record by name. Cyclooctatetraene and AIBN differ from PubChem only in stereo layers PubChem leaves open. A check script built all 260 through the service (sanitise, no dummy atoms, formula, key, no overlapping atoms): 0 problems. Salts are separate ions; n-BuLi and DIBAL-H stay covalent as chemists draw them.

## 289. Projections and bridged rings keep their drawn coordinates · _v0.14.0 (data/templates/sugars.json, natural-products.json, drugs.json)

The engine reads no stereo from Haworth or Fischer projections, so the six Haworth sugars and the Fischer drawing carry their stereo by convention: their computed key has no stereo layer, the stored `inchikey` is the compound's full key, and the check verified each substituent's up or down (or left or right) place instead. The skeletal entries of the same sugars carry full stereo. Morphine, codeine, camphor and cocaine are stored as CXSMILES with `|(x,y,;...)|` coordinates, because CoordGen and RDKit placed bridged atoms 0.17 to 0.38 bond lengths apart; morphine and codeine start from PubChem's 2D depiction (public domain) with two atoms moved by hand. `io.read_text` already honours those coordinates.

## 290. Glassware is its own catalogue · _v0.14.0 (data/templates/glassware/glassware.json; services/templates.py glassware_catalogue, glassware_listing, glassware_item, _catalogues, _load; routers/templates.py GET /api/glassware, /api/glassware/{id})

Glassware drawings are not molecules, so they left the template library for their own gallery. `templates._files` globs `*.json` without recursion, so the `glassware/` subfolder is never read as a category; PyInstaller's `--add-data` of the templates folder copies subfolders. One cached `Catalogue` per kind. An unknown id answers 404.

## 291. CIAAW 2024 weights with the year in the method · _v0.14.0 (data/atomic_weights.json; services/chem/mass.py weight_table, standard_weight, _weights_path)

The spec asks for CIAAW conventional values and the table year. The file holds the Standard Atomic Weights 2024 (the 2021 report with Gd, Lu and Zr revised in 2024), with the conventional value for the 14 interval elements; elements without a standard weight fall back to RDKit, and a missing file falls back to RDKit with the method saying so. Glucose O reads 53.28 against the spec's 53.29: with the spec's own section 9 weights it is 53.2838, inside the criterion's 0.01; 53.29 comes from four-figure weights. `_weights_path` reads `app/data/atomic_weights.json` in a frozen engine (entry 279's layout), not the bundle root.

## 292. A fused aromatic ring counts when its atoms are aromatic · _v0.14.0 (services/chem/perceive.py aromatic_rings; services/chem/props.py)

RDKit marks azulene's atoms aromatic but leaves its fusion bond single, so a bond-based count gave 0 rings. A ring now counts when every atom is aromatic and each non-aromatic bond is shared by two such rings; biphenylene's four-membered ring stays out. The property count uses the same function.

## 293. Query structures get no plain SMILES · _v0.14.0 (services/chem/ids.py query_refusal, identifiers; services/chem/io.py export; routers/chem.py convert_fragment)

A fragment with query atoms or bonds gets empty `smiles` and `cxsmiles` in derived data with a `query_smiles_refused` warning naming them; plain SMILES would silently describe a different molecule. `io.export` raises the same text and the convert route answers 422. The file writer already refused.

## 294. The hypervalent issue carries its fix · _v0.14.0 (services/chem/check.py hypervalent_fix)

The `hypervalent` issue carries a transaction: nitrogen +1, terminal oxygen -1, the N=O order 1. Check Structure already commits an issue's `fix`, so no window change was needed; CH3-N(=O)=O checks clean after it.

## 295. Seven adducts, 0.01 percent pruning and a resolution · _v0.14.0 (services/chem/isotopes.py ADDUCTS, pattern, from_counts, resolution_of, parse_formula, SPACED_CHARGE; routers/analysis.py _resolution)

Adduct masses use RDKit monoisotopic masses with the electron mass. Peaks below 0.01 percent of the base peak are pruned; merging is "unit" (within 0.5 Da of the cluster centroid, the default) or a resolving power from 100 to 10,000,000 (peaks closer than m/R merged). The old `merge` parameter is gone; only the router used `threshold`. A charge written after a space ("SO4 2-") is read before the joined-tail rule, which still reads "SO42-" as -42.

## 296. Ghose ranges with Crippen standing in for ALOGP · _v0.14.0 (services/chem/props.py GHOSE, _range_rule)

Ghose 1999 ranges, with Crippen cLogP and MR in place of ALOGP and AMR, as the method says. `total_atoms` counts hydrogens. MCP `get_properties` returns the block whole.

## 297. Axial chirality from the drawn wedge · _v0.14.0 (services/chem/perceive.py axes, _axial, _branch_key; services/chem/stereo.py report)

Atropisomers: a wedge on a ring bond at an axis atom of a single non-ring bond between two rings with at least two substituted ortho positions. Allenes: a wedge from a terminal atom of an even cumulene. Depth and the narrow end come from the fragment's own bond, because RDKit clears the wedge direction at atoms that are not stereocentres (reading it from RDKit gave 13 wrong M and P labels on the validation suite). The top substituent at each end is found sphere by sphere by atomic number, duplicating multiple bonds and ring closures, isotope mass second; the sign of the dihedral gives P or M. The label sits on the axis bond or on the first cumulated bond, which the renderer already draws. Such wedges no longer raise `misplaced_wedge`; an `axial_stereo` information note says SMILES, InChI and V2000 drop the axis. Checked 20 of 20 biaryls against RDKit's atropisomer labels and 24 of 24 allene projections against their 3D dihedral.

## 298. Enhanced InChI, aromaticity models and fragments are engine routes · _v0.14.0 (services/chem/ids.py inchi_enhanced; perceive.py in_model, AROMATICITY_MODELS; mass.py fragments; routers/analysis.py POST /api/analysis/inchi-enhanced, /aromaticity, /fragments)

These have no window control, by decision (PARITY B-5.5.3, B-6.2, C-REF-06). The enhanced InChI uses InChI 1.07.3's options: one OR group over every centre gives -SRel, one AND group -SRac, labelled non-standard; partial or mixed groups are refused. `in_model` gives default, simple or MDL aromaticity, pinning heteroatom hydrogen counts after kekulisation so [nH] survives. `fragments` cuts each acyclic single bond homolytically and reports both pieces, capped at 200 cuts.

## 299. Polymer formulas from brackets reach derived data · _v0.14.0 (services/chem/ids.py bracket_formulas; services/chem/derive.py derive_document, polymer_brackets)

SRU and copolymer brackets give `(unit)n` with end groups outside and the unit mass "per repeat unit"; multiple groups count N times. `derive_document` passes the fragment's brackets and stores the result as derived `polymer` (`formula`, `end_groups`, `brackets`, `method`), which the Analysis panel and status bar show. FORMAT.md documents the field. V3000 SRU Sgroups are not written (PARITY B-AC4.4).

## 300. The condensed label grammar · _v0.14.0 (services/chem/condensed.py parse, empirical, _fill)

A small left-to-right grammar: element counts, parentheses with multipliers, `=` and `#`, a trailing charge, library abbreviations as longest-match tokens, and CnH2n+1, C6H5, C6H11 and CnF2n+1 as units. Atoms written without H carry none, then `_fill` raises bond orders between neighbours that both have open valence (CHO, NCO, C(O)NHMe). A chalcogen with a count after an atom (CO2Me, SO3H, PO3H2) takes as many doubly bonded O as the atom's top valence allows. A label that fails forward is read again in reverse (HOCH2, H3CO, EtO2C); forward is tried first when the label starts with a plain heavy atom. With two bonds the last chain atom is the second attachment (CH2CH2, OCH2O). `empirical` recognises a molecular formula (C6H12O6), which stays text. Checked on 51 labels.

## 301. The library, then the grammar; user entries written atomically · _v0.14.0 (services/chem/abbrev.py resolve, kind, library, save_user, remove_user, CAPS; services/chem/abbrev_data.py EXTRA)

`resolve` tries the library first and the grammar second, only for labels that are not element symbols; results are cached per label, bond count and user-file time. The 115 new entries live in a Python module so PyInstaller collects them. Residues are L, written with `[*:1]` on N and `[*:2]` on the carbonyl carbon, and their CIP labels were checked (Ala S, Cys R, Thr 2S,3R, Ile 2S,3S, Pro S, Hyp 2S,4R). `Fm` is also fermium and stays the element unless a user entry prefers it. `save_user` and `remove_user` rewrite `abbreviations.json` with `os.replace`; a file whose rows all fail to read is never overwritten.

## 302. Label bonds go to their attachment points in order · _v0.14.0 (services/chem/convert.py to_mol)

A label atom's bonds go to its attachment points in z, then id order (the FORMAT expansion rule); extra bonds join the last point with the `abbreviation_bonds` warning, and unused points are capped from `abbrev.CAPS` (a free residue C end becomes OH, a free N end H). A label that looks like a molecular formula on any atom becomes an `unknown_label` pseudo-atom with its own message, kept out of the formula and masses. Other unresolved labels on element atoms keep the 0.6.0 behaviour (the element), so imported aliases do not change chemistry. Expanding a two-point label on the canvas (`superatom.template_record`) still takes the first point only.

## 303. Abbreviation routes and tools · _v0.14.0 (routers/analysis.py GET /api/analysis/abbreviations/preview, POST /api/analysis/abbreviations, DELETE /api/analysis/abbreviations/{label}; services/agent_abbrev.py)

The two writes need the window key; the preview is keyless like the other analysis reads. A star-less SMILES, a duplicate label and an element collision are refused. The agent tools are `abbreviation_list`, `abbreviation_define` and `abbreviation_remove`; removing a built-in is refused.

## 304. One spacing algorithm for the window and agents · _v0.14.0 (services/chem/scheme.py space_reaction, stretch_ops, _Spacer, shift, head_ext; routers/reactions.py _space)

The window sends its drawn boxes (`renderer.objectBox`) so gaps use real label extents; agents without a window get `geometry.object_box` estimates. The centre line is the first arrow's middle, the row starts at the first species' left edge, arrows become horizontal and keep their length unless stretching grows them, and plus signs found between neighbours are reused. Stretching keeps the tail, grows the head to the widest follower plus 2 x 7.2 pt and moves everything past the head in the arrow's row band, so the gaps stay; chained arrows use cumulative shifts rather than applying ops in between. Stretching runs at Perceive Reactions (route default `stretch: true`), Space Reaction and Fit Arrows to Conditions, not on every keystroke: roles are only recomputed by Perceive. The MCP `perceive_reactions` tool does not stretch.

## 305. Footnotes and wrapping · _v0.14.0 (services/chem/scheme.py footnote_ops, space_reaction wrap, wrap_mode, _claim)

Footnotes letter each step (a), (b) in a text the width of its arrow and move the step's condition texts, runs kept, into one footnote at least 2 bond lengths below the shaft, so a later Perceive does not take it for a condition; an existing (a) label is reused. Wrapping starts a new row one pitch lower (tallest species, twice the tallest condition and 2 bond lengths) before an arrow that would pass the row width; `dogleg` adds a line from under the last species into the arrow tail, `repeat` copies the last fragment with fresh ids as the step's reactant. Wrapped steps get `explicit: true` because geometry no longer implies their roles.

## 306. Conditions start at the arrow tail; no plus at a row start · _v0.14.0 (services/chem/scheme.py layout_steps)

The 0.13.0 finding: inserted conditions had `x` at the arrow middle while FORMAT.md reads `x` as the left edge. They now have `x` at the tail and `w` the arrow length with `align: c`. `geometry.text_box` still reads `x` as the centre for centred text without `w`; texts with `w` are unaffected. A plus goes only between species placed in the same row.

## 307. The density table is typed handbook values matched by InChIKey · _v0.14.0 (data/densities.json; services/chem/stoich.py density_lookup, compute; routers/reactions.py GET /api/chem/densities)

65 neat liquids, density in g/mL at 20 to 25 °C to three significant figures, typed by the FormChem authors from handbook values (physical facts; no table was copied), matched by an InChIKey worked out with RDKit at load. `stoich.compute` uses it when no density or concentration is entered and says so in `density_source`. The window's own grid maths reads only typed densities, so the panel writes the table value into the row when the person enters an amount (one transaction with the edit).

## 308. IR bands and EI fragments are rule tables · _v0.14.0 (services/spectra/ir_bands.py predict; services/spectra/ms_fragments.py predict; routers/reactions.py GET /api/chem/ir-bands, /api/chem/ms-fragments)

About 25 SMARTS groups with textbook ranges; a more specific group suppresses a general one (ester under anhydride, C-Cl under acid chloride); bands come high to low with their atoms. EI rules: alpha cleavage at a heteroatom, C-X, benzylic, allylic, McLafferty and the losses of H2O, CO, CO2, NH3, HCl and CH3; one ion per formula at the monoisotopic mass minus an electron, labelled indicative. Both are FormChem's own tables (NOTICE.md). The routes sit in the reactions router to avoid a main.py change in the same wave.

## 309. Energy terms by switching one term on at a time · _v0.14.0 (services/three_d/terms.py breakdown; routers/three_d.py GET /3d/energy)

MMFF94 terms come from building the force field seven times with one term on (RDKit `SetMMFF*Term`), so the parts add up to the total, as the acceptance criterion needs (-26.406 against -26.4059 for acetic acid). UFF has no per-term switch in RDKit, so it gives the total with a note.

## 310. The dihedral sign follows IUPAC · _v0.14.0 (services/three_d/measure.py dihedral)

The engine's sign was the opposite of IUPAC, RDKit and the window's `chem/geom3d.ts` (+60 read -60). It now uses Blondel's formula; checked on five constructed angles.

## 311. Minimise only, fixed and constrained · _v0.14.0 (services/three_d/minimise.py)

`only` freezes every atom whose owner is not listed, each atom's hydrogens moving with it. `fixed` and `constraints` use RDKit fixed points and restraints of 1e4 kcal/mol; a dihedral constraint first sets the angle with `SetDihedralDeg`. The stored energy is the unrestrained energy and `restraint` reports the difference. The file was rewritten whole in this pass (24 lines), the only such edit.

## 312. Hydrogens rebuilt around fixed heavy atoms · _v0.14.0 (services/three_d/rectify.py rectify; routers/three_d.py POST /3d/rectify)

Hydrogens are rebuilt from the stored heavy-atom positions (`molecule.prepare(heavy_coords=...)`) and relaxed with every heavy atom fixed, so the heavy-atom RMSD is exactly 0.

## 313. Conformers in chunks so they can be cancelled · _v0.14.0 (services/three_d/conformers.py search, JOBS; routers/three_d.py POST /api/3d/cancel)

Embedding and minimisation run in chunks of 25 (seed plus chunk index), so the search stops between chunks and keeps what it found, and the same seed still gives the same set. `threads` defaults to every core; `JOBS` holds the cancel events by the client's job id.

## 314. Surfaces by dots and grids · _v0.14.0 (services/three_d/surface.py; routers/three_d.py /3d/surface, /api/3d/solvents)

Areas use Shrake-Rupley dots (100, 400 or 1600 per atom); volumes count grid points (0.5, 0.3 or 0.2 Å). The SES interior is the SAS region minus probe balls around the accessible dots; its area comes from grid faces x 2/3 and runs about 5 percent low on a sphere, so it is labelled an estimate. Water's probe is 1.4 Å by convention; other solvents scale from water by the cube root of the molar volume ratio. Radii are RDKit's van der Waals radii and may differ slightly from the surface 3Dmol draws.

## 315. Bond rotation moves the smaller side · _v0.14.0 (services/three_d/rotate.py; routers/three_d.py /3d/rotate)

The smaller side moves by default. A ring bond is refused with "Cannot rotate a ring bond." and the revision is unchanged.

## 316. Crystal packing per connected piece · _v0.14.0 (services/three_d/crystal.py _join; routers/three_d.py /3d/crystal)

Symmetry operations apply to each connected piece of the asymmetric unit, each placed with its centroid in the cell; pieces that bond across a cell translation are joined, which completes molecules on special positions. Disorder parts become residue names DS1, DS2 and so on, and partial occupancy without a part becomes PRT; the viewer draws these translucent.

## 317. Altlocs, assemblies and a download that asks first · _v0.14.0 (services/three_d/variants.py; services/three_d/fetch.py; routers/three_d.py /3d/variant, /3d/fetch)

An altloc is chosen per atom (the asked one, else the first). Assemblies are read from PDB REMARK 350 BIOMT only, each copy after the first with new chain letters; mmCIF assemblies and binary mmCIF are not read. The download sends the identifier to RCSB, so the route answers 428 without `consent: true` and the window asks each time.

## 318. The 3D agent tools and the element route · _v0.14.0 (services/three_d/agent.py; routers/three_d.py GET /api/elements)

`compute_surface`, `energy_terms_3d`, `rotate_bond_3d`, `repair_hydrogens_3d`, `render_3d` (through the window tool `render3d`) and `fetch_pdb`. `/api/elements` serves isotopes, radii and weights from RDKit for the periodic table window; `render_3d` without a window says so.

## 319. Four engine functions become typed tools · _v0.14.0 (services/agent_standardise.py, agent_balance.py, agent_isotopes.py, agent_helm_out.py)

One module per tool in the agent_db shape. `standardise` and `balance_reaction` write only when `apply` is true (never for SMILES input), so `mutating()` gates on `apply`; `isotope_pattern` and `export_helm` read only.

## 320. One decoder for every text file · _v0.14.0 (services/chem/io.py _decode, read_file, read_bytes)

A BOM (UTF-32, UTF-16), then BOM-less UTF-16 by the share of zero bytes on odd or even positions, then strict UTF-8, strict Windows-1252, else Latin-1, never replacement marks. `records.py` and `stream.py` (SD streaming, batch, database import) still open with `utf-8-sig` and `errors="replace"`.

## 321. FASTA becomes HELM, then atoms · _v0.14.0 (services/chem/io.py _read_fasta)

There is no sequence object (PARITY A-2.3.10), so FASTA becomes HELM (PEPTIDE1, RNA R(A)P, DNA [dR](A)P) and is drawn as atoms through `services/helm`. Limits: 300 residues and 20 records; B, J, O, U, X and Z are refused by name.

## 322. Abbreviations as superatom Sgroups · _v0.14.0 (services/chem/io.py _superatom_groups, _contract_superatoms)

Abbreviations are written as SUP Sgroups (SAL, SBL, SMT, SAP with attachment id "1 " padded to two characters, because RDKit's reader rejects the one-character id its writer makes). A SUP group is read back as a label only when its atoms canonicalise to the library entry of its label, so the chemistry cannot change.

## 323. SVG outlines and PDF/A-2b · _v0.14.0 (services/pictures/svgout.py outline_text; services/pictures/pdf.py write_pdfa; routers/pictures.py WRITERS, _convert)

Outlines work on the SVG text itself, replacing each text element with glyph paths from the bundled fonts, so everything else stays byte for byte the text SVG. PDF/A-2b leaves the editable drawing out (PDF/A-2 allows only PDF/A attachments) and says so; the invisible text layer uses base-14 fonts in render mode 3, which PDF/A-2 exempts from embedding, with widths from the metric-compatible bundled fonts. Checked with qpdf and pdfinfo, not veraPDF.

## 324. CDXML styling is added after Indigo · _v0.14.0 (services/chem/cdxio.py _restyle, read_text_runs, read_colours, write_colours)

Indigo's CDXML is post-processed: the fonts and colours text runs use are added to the tables, caption and label fonts point at fonts that exist, free text runs get font, size, face bits and colour index, and atom and bond colours are written and read by matching nodes to atoms by element sequence. Face 96 sets the text's formula flag on read. Binary CDX still goes through Indigo alone.

## 325. The undo history has a size cap too · _v0.14.0 (services/store.py HISTORY_BYTES, _trim_history)

200 MB beside 500 steps. An entry's size is the compact JSON of its ops and inverse, cached per entry id and op count; both limits trim from the oldest, and the newest step is never dropped.

## 326. Agent steps and undoing back to one · _v0.14.0 (services/store.py apply_now, agent_steps, undo_agent_since; routers/undo_history.py; app/main.py)

An agent transaction's undo entry keeps the agent's name. Going back to before a chosen agent step undoes everything after it, the person's steps in between included (counted and reported), one ordinary undo at a time so Redo brings it all back. Undo and Redo transactions carry `step`, the id of the entry they travel; readers ignore unknown keys. `undo_history` is mounted before the documents router.

## 327. The undo journal lives in the saved copy only · _v0.14.0 (services/store.py _journal, _take_journal)

With `meta.save_history` on, a save writes the newest steps up to 20 MB as `meta.undo_journal` in the saved file, never in the live document. Open checks that undoing all of them applies cleanly to a copy, and otherwise drops the journal with a log warning. Both meta keys are in FORMAT.md.

## 328. Page and object tools for agents · _v0.14.0 (services/agent_pages.py)

`list_pages`, `add_page`, `delete_page` (the last page is refused), `set_page`, `fit_page_to_drawing`, `list_objects` with bounding boxes and `undo_agent_changes`, mutating as each tool's `mutating()` says.

## 329. Phase 14 joins AGENT_MODULES · _v0.14.0 (routers/mcp.py AGENT_MODULES, t_fuse_ring, t_attach_template, _window_verb, t_space_reaction, t_fit_arrows_to_conditions, t_conditions_as_footnotes, t_predict_ir_bands, t_predict_ms_fragments, _predicted; setup/agents.py tools_data)

`tools/list` gives 104. `fuse_ring` and `attach_template` call the window commands through `commands.execute`; the scheme tools reuse the reaction routes' functions and apply as one agent-attributed undo step; the IR and MS tools read SMILES or a drawn fragment. `setup/agents.py` resolves module names through mcp.py's imports (`three_d.agent` is imported as `agent_three_d`), so `./formchem agents sync` writes all 104 into the reference and manifest.

## 330. Notes that are information, and plain job sentences · _v0.14.0 (services/chem/report.py SEVERITY; services/xtb/jobs.py)

`abbreviations_kept`, `abbreviations_contracted` and `fasta_as_atoms` are information, not warnings. A job that never started says "{title} did not start; the messages it left are below.", and the CREST cut line drops "(keep)".

## 356. The window key is claimed with a code, and every route is closed by default · _v0.15.0 (core/window_key.py WindowKeyGuard, claim, announce, restore, SIGNED_READS, sign; routers/system.py claim_window_key, window_signing_key)

The first window to ask used to get the key, and every GET passed the guard. Now the launcher (or the engine on a terminal) makes a claim code, the window reads it from `#claim=` and swaps it once for the key; the engine keeps only the code's SHA-256, a second claim is 409 and nothing prints when no terminal is attached. The code comes in through the environment, which the engine pops at import and the terminal dock strips. `window-session.json` keeps the key digest with an HMAC keyed by a value derived from the claim code (never a digest of the code), and is read back only when the engine was started with a claim code and the file is a regular 0600 file of this user, so `--reload` keeps the claimed window and a planted record is ignored. The guard normalises the path (a path that changes under normalisation is refused), then names the caller in the scope: window (header or a signed address), agent (bearer on `/mcp` and GET on the agent reads) or tab. Everything else under `/api` and `/mcp` is 403. The view key gave way to signed addresses: HMAC-SHA256 over expiry, decoded path and the sorted query, base64url, expiry at most 31 minutes ahead, compared as bytes, and kept out of the access log.

## 357. A per-run agent key with only its digest in memory · _v0.15.0 (core/agent_token.py issue, read, withdraw, valid; main.py lifespan; services/claude_code.py tab_token, is_inapp)

The token file lived forever and `agents install` copied it into configs. The engine now writes a fresh key at each start (0600, created with O_EXCL and moved into place), keeps its digest, and deletes the file at shutdown if it still holds that run's key. The agent key reaches `/mcp` and GET on `/api/structures`, `/api/commands` and `/api/extensions/agent`; library writes over REST went with it, so `edit-live` and `edit_live`'s POST now get 403 (for the owner). An in-app tab's MCP config file is deleted the first time its token is seen.

## 358. One tool contract for 104 tools · _v0.15.0 (services/mcp_contract.py tool, described, checked, bad_args; every agent module and routers/mcp.py TOOLS)

Every tool now has a title, the four hints as required booleans, and `additionalProperties: false`; read-only with destructive, a missing hint or a title equal to the name raises at import. Unknown arguments and wrong types come back as a tool error that lists what the tool takes. Destructive: convert and batch_convert (they write files), save_document, close_document, run_command, extension_command, export_3d, db_create, db_import, db_add_record, db_update_record, db_export, library_add, nb_add_entry and the abbreviation define and remove; `delete` on a drawing is an undoable step and is no longer destructive. fetch_pdb is the one open-world tool. No `formchem_` prefix: the family has no alias mechanism to keep the old names working.

## 359. Agent folders and the path gate · _v0.15.0 (services/agent_paths.py; routers/mcp.py _plan_paths, _prepared, _dispatch; services/store.py open named, save writer; services/agent_convert.py is_path, convert place)

Agents read and write inside `Agent` (0700) and `Drawings` in the data folder and the folders in `agentFolders`. A path is checked exactly as given (absolute, no surrounding white space, no `..`) and resolved once; anything outside, and any overwrite, is asked every time with the final file named (`.fchem` and `.fcdb` suffixes computed with the writer's own rule). Reads open with O_NOFOLLOW, check the fd's real path and identity, refuse hard links and go into a private copy, so open_document, open_spectrum, open_3d_structure, convert and db_import never read the agent's path twice. Writes for save_document, convert and export_3d go through the folder fd with a temporary name and a link, so nothing appears under the name between the check and the write and nothing is written over. `agentFolders` is window-key only and must be existing folders that are not a drive or system root, the home folder, or the data folder and its parents. run_command and extension_command refuse path-like parameters.

## 360. Consent per call and per tool · _v0.15.0 (services/consent.py refusal, ALWAYS_TOOLS; routers/mcp.py _gate, _asked, _shown, _ask_name, _describe_args, secret_name)

"Always" used to switch every agent and every tool on. Now it covers one tool until the engine restarts, never run_command or extension_command, never a call that carries a secret-named argument, and never a path outside the agent folders. The question names "Outside agent: <name>" (NFKC, at most 60 characters), shows every argument escaped (control, format, separator, private-use, surrogate and unassigned characters, and combining marks in paths), hides secret-named values behind a fingerprint, waits 90 seconds, lets at most 4 wait, and is refused with no window. The Preferences switch that allowed all agents no longer skips the question (for the owner).

## 363. Review fixes to the gate · _v0.15.0 (routers/mcp.py _dispatch, _gate, EVERY_TIME, t_save_document, t_convert, _batch_inputs; services/mcp_contract.py secret_name, path_keys; services/agent_log.py _value; services/consent.py stopped; services/agent_convert.py convert; routers/system.py _too_wide; setup/boot_all)

save_document with no doc resolves the drawing before planning, so a save over the active drawing's own file is asked every time with the file named, and a save the gate did not plan is refused. Blocked agents are refused before any tool, reads included. Dock tabs are asked every time for run_command and extension_command; xtb_optimise, crest_conformers and the abbreviation writes never offer Always. Identities are recorded before the question, not after. Command arguments are searched at every depth for path-like names and absolute or `~` values. The log and the question share one secret-name test, and the log also hides a bare `key`. Stopping one outside agent refuses all of them until the person allows it again, since every outside agent shares the one key. convert writes only the one file it named and refuses a conversion that makes more. Agent folders inside the data folder are refused. boot_all gives the claim code to the engine only and never reuses one from the shell. The window strips a claim fragment before trying a kept key.

## 364. The shared finder 1.2.0 · _v0.16.0 (services/agent_lookup.py; setup/agents.py LOOKUP_HASHES)

`agent_lookup.py` is the family's finder 1.2.0 copied byte for byte (SHA-256 83cce4f6..., `LOOKUP_HASHES["1.2.0"]`); the older hashes stay so a tree on an older finder still checks. 1.2.0 adds Grok (`grok`, `~/.grok/bin`, on Windows `%USERPROFILE%\.grok\bin` and `%LOCALAPPDATA%\Programs\grok`), Cursor's Windows install line, `install_argv` for the install tabs, and `short_name`: when a spaced program path and another spaced word would make cmd.exe refuse the words, `start_argv` retries with the 8.3 short names before it raises `CommandLineRefused`.

## 366. Grok is the fifth agent program · _v0.16.0 (services/agent_programs.py PROGRAMS, OWN_FOLDER, write_tab_entry, remove_tab_entry; services/claude_code.py OVERRIDES, SETTINGS; core/seal.py LATER; routers/system.py SETTINGS_KEYS)

Grok Build (`grok`) reads project `.mcp.json` files in Claude Code's format, so its tab works like Antigravity's: in its own folder `<data>/agent-tabs/grok`, whose `.mcp.json` gets the `formchem_tab` entry (`type: http`, the engine's `/mcp` URL, the tab's token in `x-formchem-inapp`), written 0600 through a temp file and `os.replace`, other entries kept, and the entry taken out when the tab closes (only when it still holds this tab's token). Antigravity keeps `serverUrl`, the only shape it reads. `FORMCHEM_GROK_BIN` and the sealed setting `grokBin` (Preferences, Plugins) choose the program; `grokBin` joins `seal.LATER`, which only counts a key when it is set, so existing seals stay valid. `./formchem agents install` stays with the four programs whose user-wide MCP files it knows.

## 368. Claude Code starts on Windows by another route instead of failing · _v0.16.0 (services/claude_code.py launch, chat_launch, windows_words, note_file, beside, type_when_ready, FILES, revoke, sweep, open_tab; setup/claude_launch.py main)

Until 0.15.0 a Claude Code tab or Chat turn whose words cmd.exe would garble (a `claude.cmd` with the note's quotes and the first message) raised `CommandLineRefused`, which the router turned into a 409. Now `launch` follows formpdf: the plain words first; on Windows, when refused, the note goes to a private file named by `--append-system-prompt-file` and the program, settings file and note take their short names; when the settings file or note still has a space (a data folder like `C:\Users\Jane Doe`), both are copied 0600 into `.formchem-tab` inside the working folder and named relatively; when only the first message is still refused it is held back and typed into the tab as a bracketed paste once its output has been still for 1.5 s (`type_when_ready`). A message for a Claude Code tab that is already running is typed as a bracketed paste too, so a message with line breaks arrives whole. `chat_launch` does the same for `claude -p` (the message itself always goes on stdin). Every file made for a tab is listed in `FILES` under its token and removed by `revoke` when the tab closes or fails to start; `sweep` also clears old `note-*.txt`. The settings file stays the one-shot `mcp-*.json` that `is_inapp` deletes on first use; a copy beside the working folder lives until the tab closes. `./formchem claude` no longer passes its MCP settings as inline JSON: they go in a private temporary file (0600) named by its short name and removed when Claude Code exits.

## 369. The Windows shell tab · _v0.16.0 (services/terminal.py login_shell, _spawn)

A shell tab on Windows starts the program `COMSPEC` names when that file exists, else PowerShell (`powershell.exe`, then `pwsh.exe`), else `cmd.exe`, with no words of FormChem's: the folder, spaces and all, is the process's working folder given to the PTY, never a `cd` line for cmd.exe to read. A `COMSPEC` that points nowhere used to leave the tab dead at once.

## 370. Install buttons run the maker's installer in a tab · _v0.16.0 (services/agent_programs.py install_tab, TITLES, _forget_when_done, PROGRAMS install; services/terminal.py open_session banner; routers/terminal.py agents_install)

`POST /api/agents/install {kind, cols, rows}` opens a shell tab titled "Install <Program>" in the home folder running `agent_lookup.install_argv(kind)` (PowerShell on Windows, the login shell elsewhere; no cmd.exe), for claude, codex, cursor, antigravity and grok. An unknown kind is 404, a kind with no install line for this system 409, and a second click while that tab still runs returns the same tab. The install line is put at the top of the tab's scrollback before the program starts (`open_session` `banner`), so the person sees what runs. When the tab ends, the finder's and both status caches are dropped, so the dock's next status call finds the new program. Codex and Cursor now take their install lines from the finder too, so Cursor's Windows line is the PowerShell one.

## 371. FormPortal's folders through one module · _v0.17.0 (services/formportal_paths.py portal_root, apps_folder, install_path, is_portal_install; services/formext_host.py portal_root)

CONTRACTS.md C1: every Form app resolves FormPortal's data root, its apps folder (`app_folders[P]`, else `apps_folder`, else `<root>/apps`) and its install records the way `formportal/core/src/portal.rs` does, under the family's function names. FormChem only reads FormPortal's extensions folder today, so `formext_host.portal_root` now returns `formportal_paths.portal_root()` and the rest of the module waits for the first feature that starts another Form app. `formext_host.py` stays the kit's file otherwise; this is its one changed line.

## 372. Keys through the family's shared store · _v0.17.0 (services/form_secrets.py; services/keys.py start, migrate, get, put, delete, redact, where; main.py lifespan; formchem_engine.py MODULES)

Up to 0.16.0 the Chat's Anthropic and OpenAI keys sat in plain JSON (`chat-keys.json`, 0600). `form_secrets.py` is `/home/claude/sprint/shared/form_secrets.py` byte for byte (CONTRACTS.md C5 rules a to f): the system keychain through keyring first, else an AES-GCM sealed `secrets.sealed` in the data folder whose key lives in the user config folder, and on Android the data key the app unwrapped from the Android Keystore. `keys.start` runs in the lifespan before any read (on Android `formchem_android.start` calls it with the key), then `migrate` seals each plain key as `provider:anthropic` and `provider:openai` and removes `chat-keys.json` only when every key in it was sealed; a key that could not be sealed stays plain and its error is raised when read, never read as absent. `redact` replaces any stored value in provider error text. cryptography is a required dependency and is in the frozen engine's self-check.

## 373. The suite's provider setting under the Chat · _v0.17.0 (services/providers.py PRESETS, normalised, load, save, _from_chat, usable, models, wire, messages_base; services/chat/engine.py settings, public, make, active_label; services/chat/providers.py Responses; routers/chat.py put_providers, put_key, test)

CONTRACTS.md C2 for an app that already has a provider path: the Chat keeps its UI and its connected and Claude Code modes, and its third mode, `providers`, reads `providers` in settings.json (`active`, `list` of presets and custom rows with `key_ref` `provider:<id>`). On the first read with no `providers` key, `_from_chat` moves the old `chat` settings in: Anthropic's model to the Anthropic preset, an OpenAI base at api.openai.com to the OpenAI preset and any other base to `custom-1` (with its key moved), Ollama's address plus `/v1` to the Ollama preset, and the old mode to the matching active row. `normalised` keeps a non-local preset's address fixed except the legacy OpenCode Zen address, which stored settings may keep. `make` builds the client from the active row: Ollama keeps the native `/api/chat` client for its tools refusal path; Anthropic, and OpenCode models its model list marks Anthropic-compatible, use Messages (OpenCode's at `inference/anthropic/v1`); OpenCode's `gpt-` models use the new streaming Responses client; everything else chat completions. A key goes only to https or this device (`usable`), and a remote provider with no key stops before any request.

## 374. OpenCode, Ollama and Grok Build in the dock without touching the finder · _v0.17.0 (services/agent_extra.py; services/claude_code.py OVERRIDES, SETTINGS; services/agent_programs.py PROGRAMS, OWN_FOLDER, write_tab_entry, remove_tab_entry, open_ollama, ollama_entry, ollama_answers, ollama_model, status; routers/system.py SETTINGS_KEYS; setup/agents.py DOCK, opencode)

`agent_lookup.py` is the family's finder 1.2.0, hash-checked by `agents sync`, so OpenCode and Ollama are registered into its table at import by `agent_extra.register` and Grok's title becomes Grok Build there. An OpenCode tab runs in its own folder with an `opencode.json` holding one remote MCP entry, `formchem_tab`, with the tab's in-app token header, removed when the tab closes, like Antigravity's and Grok Build's own-folder files. An Ollama tab runs `ollama run` with the Ollama provider's model (else the first of `ollama list`, else `ollama list` itself). The status names an Ollama server that answers at the Ollama provider's address within 2 s even when the program is not here. `agents install` adds a local stdio `formchem` entry to `~/.config/opencode/opencode.json`, leaving a file it cannot read alone.

## 375. The engine on Android, without RDKit and Indigo · _v0.17.0 (formchem_android.py start, alive, stop, _Stand, _Missing, NotOnAndroid; core/native.py available; core/config.py is_android, notices_path; core/android.py; routers/terminal.py, xtb.py; services/chat/engine.py send)

Chaquopy's index for Python 3.13 (checked 2026-12-15) has numpy 1.26.2, pillow 11.0.0 and cryptography 42.0.8 but no RDKit or Indigo, and neither publishes an Android wheel; building RDKit and Boost with the NDK is out of reach here. So `formchem_android.start` appends a meta path finder that answers `rdkit` and `indigo` imports with stand-in modules only when the real ones are missing: every attribute is another stand-in, calling one raises `NotOnAndroid` (answered as 501 "Not available on Android: this needs RDKit ..."), and the few operations module-level code does on them (`int()`, `|` in annotations, truth) are harmless. The sixteen module-level calls on RDKit (periodic table handles, SMARTS patterns, the Morgan generator, `DisableLog`, the adduct table) are guarded with `native.available("rdkit")`, which the stand-in answers false; on the desktop every one runs as before. The terminal, the agent program routes, the Chat's Claude Code mode and xtb and CREST answer with their own Android sentences in `core/android.py`. The window key is `window_key.KEY` in the process; the engine runs with `FORMCHEM_WINDOW_KEY_STDOUT=1` as under the desktop shell, so no claim line is printed.

## 376. Android requirements · _v0.17.0 (backend/requirements_android.txt)

Pure Python pins match the desktop where they can (fastapi 0.141.1, uvicorn 0.53.0 without its standard extras, httpx 0.28.1, fonttools 4.69.1); numpy, pillow, cryptography and cffi are Chaquopy's newest builds for 3.13; pydantic-core is built by `setup/android_wheels.py`. keyring is left out: Android has no keychain, and the shared store takes the Keystore-wrapped key instead.

## 377. No WMI question at the start · _v0.18.0 (engine_start.py no_wmi, watch_start; formchem_engine.py main, serve)

**The pipe from the window (2026-12-21).** `own_stdin()`, called by `prepare()`, moves stdin to a private descriptor and gives 0 the null device before anything loads. On Windows the C runtime locks descriptor 0 while a read waits; NumPy's OpenBLAS (its Fortran runtime looks at stdin as it loads), or a program that inherits the pipe, then waits for ever. This, not WMI, is what stopped FormWav 2.48.5: no report has shown the WMI hang described below, so that part is a precaution. GFORTRAN_STDIN_UNIT=-1 is set with `os.putenv`, so programs given a copy of `os.environ` do not get it. Checked on Linux with a shim that adds Windows' lock; not run on Windows.

Python 3.12's `platform` module asks Windows' WMI service for the machine name and version, with no time limit. On a PC whose WMI never answers, an import that asks hangs and the window gives up. `engine_start.prepare()` is the first call in `main` and makes the WMI question fail at once, so `platform` falls back to what it knows without it. `watch_start` writes where the engine is, once, when it is still starting after 30 seconds, so the log names the step. `engine_start.py` is the family's copy.

## 378. One folder instead of one file on Windows · _v0.18.0 (setup/freeze_backend, setup/freeze_backend.bat, src-tauri/tauri.windows.conf.json)

A one-file engine unpacks itself into %TEMP% at every start, and a virus scanner reads every file of it before the engine may run; with RDKit and Indigo inside, that is a lot of files. On Windows PyInstaller now makes one folder, `formchem-engine-files`, which Tauri installs beside the engine as a resource, so nothing is unpacked. `--selfcheck` runs in `dist-engine`, where the folder is beside the program. Linux keeps one file and macOS keeps its engine folder.

## 379. MCP from the engine itself: run mcp · _v0.18.0 (engine_mcp.py; engine_start.py mcp_rest, check; formchem_engine.py mcp; setup/mcp_stdio.py agent_headers; formchem, formchem.bat; setup/agents.py launch)

An installed FormChem had no MCP command: the stdio bridge was a script in the source folder. The family's command is `formchem-engine run mcp` (`mcp` and `--mcp` mean the same). `engine_mcp.py` is the family's copy: it passes each message to the running app, and when there is none it answers initialize and the lists from the `/mcp` route inside its own process, without the lock and without writing to the data folder; a tool call opens the app beside it. The route refuses any caller that `window_key.py` did not mark, and there is no guard inside this process, so `mcp()` marks the request as an agent's itself. That request never leaves the process and only asks for lists; a running app still wants the agent key. `agent_headers` in the stdio bridge gives that key, or the dock tab's own token. `--check` prints one line of JSON. `agents sync` writes the command into `agents/manifest.json` as `mcp.launch`. When the engine runs from inside an AppImage's mount, `beside` opens the AppImage file itself: a window opened from inside the mount loses its files when the MCP server leaves and the mount goes with it.

## 380. The key settings no longer open the keychain · _v0.18.0 (services/key_index.py; services/keys.py get, put, delete, summary, redact, where, migrate; services/providers.py key_views)

`key_views` read every provider's key to show whether one was saved and its last four characters, so opening the Chat settings could ask for the keychain once per provider. `keys.json` in the data folder now holds only names and last four characters, and the settings read that. A key is read when its provider is about to be used, then kept in memory until the engine stops. The first `summary()` of a run calls `adopt()`, which lists the keys saved earlier. A mark in the list (`.adopted`) says it is done, not the file's existence, so a key saved or used first does not hide the older ones. When the keychain refuses, it is tried again when the person opens the Chat settings (`/api/chat/config?look=1`, `keys.look`, which needs the window key) and at the next start; the plain status call never asks twice in one run. An adopted key shows without its last four characters until its first use. `redact` hides the keys read since the start, which are the only ones a provider's message can repeat. `form_secrets.py` is unchanged. The seal of the agent permission still reads its own entry at the start.

## 391. A label nobody can read is text, never its first element · _v0.19.1 (services/chem/convert.py _is_text, _is_alias, from_mol; abbrev.py ELEMENT_COLLISIONS, _single_attachment, _condensed; condensed.py _reversed; query.py query_mol; derive.py ATOM_FIELDS; agent_edits.py LABEL_H)

The window stores a label's first symbol as the atom's `element`, so `HO` was H, `CHCl3` was C and `BF4-` was B, and `to_mol` fell through to that element without a word. Now an atom whose label is neither its own element (`element_like`) nor resolved becomes `*` with `unknown_label`, also in query molecules. Reading order is unchanged for everything that resolved before: the library, the grammar, and only then the library's reversed texts (`OHC`, `BocHN`, `O2N`), so `NC`, `OCN` and `NpO` keep their reading. The grammar takes one atom with its hydrogens first, which gives drawings saved with element H and the label `HO` or `H2N` their right formula. Ts joins the collisions. With `expand=False` (layout, hydrogen pinning) only molecular formulas are text, as before.

A molfile alias on a real atom is a caption (`C-alpha`), and there the atom block holds the chemistry. `from_mol` records it as `data.alias`, and while the label is still that text the element counts. `data` is part of the derive cache key for this reason.

## 392. Text labels in exchange files · _v0.19.1 (services/chem/labels.py carry, molblock, grouped, readable; io.py _carry, _writable how and held, _query_frags; v3000.py _ctab; cdxio.py _show_labels, _hold_labels, _ket_atoms; rxnio.py molecule; records.py, stream.py, database/chem.py, exports.py, imports.py)

RDKit writes `dummyLabel` into the three-character symbol column of a V2000 atom line, so a label of four characters shifted every column after it and no reader could open the file, and Ar, X and Xa changed meaning. `carry` writes the label as an alias line in V2000 and as a one-atom SUP Sgroup in V3000. The atom type text used before in V3000 is refused by RDKit's strict parser (Add to Database reads strictly), so the Sgroup is used for every label; files written with the text still read. Query atoms keep their symbol, and `R` and `R1` stay as they are.

Indigo turns the label Ar into argon and R into any atom on the way to CDXML. Those labels travel as `FCLABELnX` and are put back in the finished XML as nodes of type Unspecified; the reader does the same the other way round. CDX is binary, so there such a label becomes any atom with `labels_lost`. Every writer that starts from an RDKit molecule goes through `labels.molblock`.

## 393. Wedges of a V3000 file, and of a file whose layout is replaced · _v0.19.1 (services/chem/convert.py _wedges_from_mol, _ensure_2d)

V3000 keeps a bond's mark in `_MolFileBondCfg`, V2000 in `_MolFileBondStereo`; only the second was looked at, so wavy bonds were lost from V3000, CDXML and CDX and wedges moved to other bonds. The file's marks are now used only while the file's own 2D layout is kept. Before, a 3D V2000 file with wedge codes got the old wedges on a new layout, which turned L-alanine into D-alanine.

## 394. Spin states, special orders and what an export says it lost · _v0.19.1 (services/chem/spins.py; io.py _nearest_orders; writers.py features, note_losses, LOSS_TEXTS; formats.py UNKEPT, labels_lost; cml.py)

RDKit keeps only the number of unpaired electrons, so a singlet is marked on the atom (`fc_singlet`) and its MDL code is set in the finished block (1 singlet, 3 triplet), per CTAB in reaction files. CML writes multiplicity 1.

RDKit writes bond type 0 for quadruple and ionic bonds, which other programs refuse. `_nearest_orders` writes quadruple as triple and ionic as zero-order (the ZBO lines), and pins the hydrogens, so the formula stays right. Indigo has no zero order either, so on the way to CDXML and CDX zero-order and ionic become hydrogen bonds, the only order there that adds no valence. `UNKEPT` lists per format the orders and stereo marks it cannot hold, and the counts are reported.

## 395. A double bond without geometry stays undefined · _v0.19.1 (services/chem/convert.py _leave_open, assign_stereo; io.py _note_crossed)

A layout has to put the groups of `CC=CC` somewhere, and the drawing was then read as the E isomer. When FormChem makes the layout itself (SMILES, reaction SMILES, InChI, names, agents, a molfile without coordinates), `_leave_open` marks each double bond RDKit calls stereogenic and unspecified, and it is drawn crossed, as the molfile writer of RDKit does. Left out are C=NH, where the hydrogen is implicit, and cumulated bonds, which RDKit lists too but no drawing can answer. Rings under eight are never in RDKit's list. A 3D file keeps the geometry of its coordinates.

`assign_stereo` cleared the direction marks beside a crossed bond, also on a single bond shared with a defined double bond, so `C/C=C/C=CC` lost its E in the SMILES. The shared bond now keeps its mark. All 211 templates written as SMILES still match their stored InChIKey.

## 396. A value may start with a greater-than sign · _v0.19.1 (services/chem/io.py sd_fields, SD_HEADER, SD_BARE_HEADER)

Every line that starts with `>` counted as a field header, so `>98%` ended its own field and made a new one. A header now needs `<name>` or `DTn`, and starts only at the top or after an empty line, as the format says. Files without empty lines between fields still read: inside a value only a line that is nothing but a header (`> <B>`, `> <B> (3)`) starts a new field. A line with one space, which the writer puts in for an empty line inside a value, does not end it.

## 397. Match chirality and double bonds · _v0.19.1 (services/database/search.py _substructure, _same_geometry; services/chem/search.py query_from)

The substructure library holds molecules read without stereo assignment (that is what makes it fast), so with chirality on a query with E or Z could match nothing. Only for such a query the library runs without chirality and each hit is confirmed on a fully read molecule; a stored SMILES without `/` or `\` is dropped before it is read. 6,000 records with 5,400 first hits take 0.3 s. The search in a drawing had the opposite fault, E also found Z, because the query atoms and bonds are built anew; it now copies the geometry when chirality is asked for.

## 398. A recovery copy belongs to the session that wrote it · _v0.19.1 (services/history.py write_autosave, _own_slot, mark_saved, forget, newer_copy, versions_slot; services/store.py Session.slot, open, recover, discard_recovery; services/live_structures.py save_live; routers/documents.py discard; routers/mcp.py t_open_document)

Autosave files were named by document id alone, and a copy of a file (outside FormChem or with Save As) keeps the id. So opening the saved file after a crash hid the recovery copy, a save or close deleted it, and two copies of one drawing overwrote each other's. Now a session holds a `slot`: the name of the one autosave file it wrote or was recovered from. It takes a free name (`[id]`, `[id]-2`, ...) at its first autosave, never writes over a file it does not hold, and only a save, close or discard of that session removes it. A recovered drawing keeps its slot, so a second crash before the next save loses nothing. `open()` answers with `recovery` when a newer copy of the same path exists and leaves the choice to the window. Existing files and ids stay as they are.

`Versions/[id]` had the same mixing. Each folder now records its file's path in `file.json`; another file with the same id gets `[id]-2`. A folder without that record, or whose file is gone (renamed or moved), is taken over by the first file that saves, so a renamed file keeps its history. Giving a Save As a new id was the other way; the window, agents and live messages all hold the id of an open drawing, so changing it under them was the greater risk.

`mark_saved` takes the revision that was saved. It cleared the autosave state up to the newest revision, so a change made while the version was being written had no recovery copy until the next change. `_WRITE` also covers the removal, so an autosave that is being written cannot come back after a save or close.

## 399. One file is one open drawing · _v0.19.1 (services/store.py open, recover, _holder)

`open()` looked for the path before it read the file in a thread and not after, so two callers at the same moment (a window and an agent) each got a drawing of the same file and their saves overwrote each other. Both now look again after the read; nothing awaits between that look and `add`.

## 400. Every read of a database takes its lock · _v0.19.1 (services/database/store.py Database.meta, set_meta, _take_lock)

One `sqlite3` connection serves the request threads and the import thread. `meta()`, and `rules()` through it, ran a cached statement without the lock while another thread used it, so adding a record during an import could fail with "bad parameter or other API misuse" or, rarely, read another row's value as the duplicate rules. Every other use of `conn` was checked: each runs inside `reading`, `writing` or `db.lock`. The lock is re-entrant, so `meta` inside `writing` is safe.

Whether a lock's holder still runs is asked of `startup.alive`, which the engine's own lock already uses. `os.kill(pid, 0)` is no test on Windows: signal 0 is `CTRL_C_EVENT` there, Python hands it to `GenerateConsoleCtrlEvent`, and when that fails, as it does for a program without this console, Python 3.12 goes on to `TerminateProcess`. So the question could end the other FormChem or take over its lock, and never found it alive. Read in `Modules/posixmodule.c` of Python 3.12, not run on Windows; the POSIX side was run with a living and an ended holder.

The shell ends the engine without a clean stop, so a lock file often outlives it, and its process number may belong to another program by the next start. `_holds` therefore also compares when that process began with the time in the lock: a process younger than the lock is not its holder, this engine included. A lock without a time, or a start time that cannot be read, counts as held.

## 401. An import keeps every field and letter as written · _v0.19.1 (services/chem/stream.py open_text, _find_encoding; services/chem/records.py _lines; services/database/imports.py _Column, _scan_columns, _named_data, _values_of, _work; services/database/fields.py CODE, GROUPED, COMMA_NUMBER, detect, _number; services/importers.py _reaction; services/agent_db.py _job_text; services/database/dbcli.py; frontend ui/database-find/import-dialog.ts)

**Fields.** The columns came from the first 200 records, so a field that starts later vanished without a word. SD, RD, CSV and `.fchem` files are now read to the end for their field names; only 200 values of each are kept to detect the type. That pass reads text and never builds a molecule (60,000 records in about 1 s on a shared 2-CPU machine), and its answer is kept for the file's size and time, so the preview and the import that follows read it once. A field in no mapping becomes a note, for the formats that are still sampled and for callers that send a mapping of their own. Nothing showed the notes a job already kept ("stored without this value"); the dialog, the agents' answer and the command line now do.

**Letters.** `io._decode` read a Windows file right and the three streaming readers put a replacement mark for each accented letter, micro or degree sign. `open_text` finds the encoding first (byte order mark, UTF-16 without one, a strict UTF-8 pass, else cp1252 unless most of the letters outside ASCII are good UTF-8, so one broken byte does not turn every accent of a file into two characters) and then streams, also from `.gz`. The answer is kept for the file's size and time.

**Numbers.** Codes with leading zeros, and whole numbers too long for a double, are text: `000290` was stored as 290. The rule looks at the whole column, not at the sample. Every comma was removed, so `1,5` became 15. Now a comma groups thousands only where the groups are right, a single other comma is the decimal mark, and the rest is refused with a note. `1,234` is ambiguous on its own; a column that holds a value such as `1,5` or `0,25` anywhere reads it as 1.234.

## 402. One stoichiometry in the engine and the window · _v0.19.1 (services/chem/stoich.py compute, _least; frontend chem/stoich.ts computeStoich, least; chem/stoich-ops.ts stoichTableOps, refreshed; ui/stoich-panel.ts insertStoichTable)

Two reactants with amounts typed and no scale gave 3.00 and 1.00 equivalents in the panel and 1.00 and 0.333 in the engine, so refreshing a table, which the engine did, changed its numbers and its columns. Both sides now take the reference in the order written in REACTIONS.md. Two more differences went with it: with a scale and no typed amounts the engine left the first reactant and the yield empty, and with a reactant typed at 0.5 equivalents the panel called the other one limiting and gave twice the yield. The component the reference is read from (`basis`) is therefore kept apart from the limiting one; typing a scale or an amount clears the other of these two on `basis`. 3,000 random steps give the same amounts, equivalents and limiting reagent on both sides.

The window refreshes a table it made itself, with the same seven columns and its own row ids, widths and cell styles, and only when something changed. A table with the engine's ten columns still goes through the engine.

## 403. A save never writes over what it has not seen · _v0.19.1 (services/store.py WouldOverwrite, save, save_copy, _finished, keep_disk_version, Session.disk; services/file_watch.py changed_since, settled, check, reload, keep; services/history.py write_autosave, load_recovery; routers/documents.py save; routers/mcp.py t_save_document; frontend app/documents.ts write, io/api.ts ApiError.code)

A save went over a file that another program or a sync service had changed, also while the bar asked about it, and the other version was gone. A session now holds the file's `modified` and stamp as last read or written (`disk`, `disk_stamp`). When the stamp differs and the `modified` inside does too, the save answers 409 with the code `changed-on-disk`, and the window asks. The stamp is looked at first, so an ordinary save reads nothing more, and a file that was only touched never asks. Nor does a second save that starts while the first is finishing: the file then holds the drawing's own `modified`. Save Anyway and Keep Mine put the bytes on disk into `Versions` before anything is written over them. A recovery copy records `disk` too, so a file saved after the copy was made is not overwritten by it. A save clears the bar and a Reload its own recovery copy, which would have been offered as lost work at the next start. The watch starts from the stamp of the read, so a change in the first second is noticed as well. An agent gets a refusal and no way around it.

The Linux save dialogs check the name as it was typed (rfd's GTK, portal and zenity code hands it on unchanged), and the engine adds `.fchem` afterwards, so typing "aspirin" wrote over aspirin.fchem unasked. When the ending was added and that file exists, the save answers 409 with `file-exists` and the window asks to replace it.

## 381. The engine starts on Android, and says why when it does not · _v0.19.0 (services/terminal.py; formchem_android.py start, _Told, _reason; core/native.py said; services/claude_code.py; services/xtb/discovery.py; services/chem PT)

`terminal.py` imported `ptyprocess` when it was loaded. It is not in `requirements_android.txt`, since Android gives an app no terminal, so the import ended every start (issue 19). It is no longer imported there. The rule: a module `main.py` reaches may import at its top only what `requirements_android.txt` lists, or RDKit and Indigo, which have stand-ins. `sys.platform` is "android" there, not "linux".

uvicorn turns a failed start into an exit code (3 for the lifespan, 1 for a taken port), which told nobody anything. `_Told` takes the first error line uvicorn logs and `start` puts it in its error. A second `start()` after a failure works, and `start()` no longer answers the address of an engine that has died. `PT` was None without RDKit, so a formula's isotope pattern answered 500; it is now the stand-in, which answers 501 in words. `said()` takes the class name off those messages.

Open: `/api/elements`, `/api/chem/densities`, `/api/helm/monomers` and `/api/analysis/abbreviations` answer 501 on Android although most of their data is fixed text; the window has its own values or goes without.

## 382. What Android refuses, or leaves behind · _v0.19.0 (services/database/store.py; services/agent_paths.py; services/spectra/measure.py; services/database/search.py; setup/android_start_check, android_start_check.py; setup/build_android; ci.yml android-engine)

- Android ends an app without telling it, so a database's `.lock` nearly always stays, and the old process number may belong to another app by the next start: the database opened read-only. One process owns the folder there, so a lock from the same host is stale.
- Android refuses hard links, which `agent_paths` used to put a finished file in place without writing over another. There the name is taken with O_EXCL and the finished file replaces it.
- Chaquopy's NumPy is 1.26, without `trapezoid` and `bitwise_count`. Both have a fallback, and the desktop's NumPy 2 path is unchanged.
- `setup/android_start_check` starts the engine with only the Android packages, with the platform name and the link refusal imitated, reads every GET route without a path parameter, kills the engine and starts it again beside a lock that names a living process. `build_android` runs it on the staged engine before the APK, and CI has a job for it. It stops when its Python has a desktop-only package, which is how the missing import went unseen before.

## 383. Settings that last on Android · _v0.19.0 (core/runtime.py steady_port; services/window_store.py; routers/window_store.py; formchem_android.py window_script)

Each start took a new port, so the page had a new address and an empty `localStorage`: theme, language and panel sizes were lost. `steady_port` takes the port of the last start when it is free (`window-port.txt`). It may be taken, so the entries are also kept in `window-store.json`: the page sends them 250 ms after a change, or at once when it is hidden, and `window_script()` puts them back before the page's first script, so the right theme is in the first frame. The script restores once for each run of the engine (a mark in `sessionStorage`), or a reload would undo what was changed since. Names that look like a secret and values that hold the window key or an agent token are never written. `PUT /api/window/store` answers 404 off Android.

## 384. The outbox · _v0.19.0 (routers/outbox.py; services/outbox.py; services/store.py; main.py)

A WebView drops a download, so a file made in the window has to become a real file the shell can copy. `POST /api/android/outbox?name=` takes the raw bytes into the data folder's `Outbox`, on Android only. Each file has a folder of its own, so names never collide; `batch` and `folder` put several in one folder for `saveFolder`. The outbox is emptied at each start and files older than a day are swept, not deleted after the save: the shell copies after the page has its answer from the engine. A copy written there is not added to Recent. Before, exports were written to the top of the data folder through `/api/files/write`, where they stayed and could write over one another.

Open, desktop: `SUFFIXES` in `routers/files.py` has no `.tif`, `.jpg`, `.jpeg`, `.webp` or `.fcstyle`. By reading, those exports are refused in the desktop app ("FormChem does not write .tif files"). It was not run there and is not changed here.

## 385. One silent window no longer holds up the engine · _v0.19.0 (routers/live.py; services/hub.py; services/store.py applied; routers/chat.py)

The engine sent each change to its windows one after another and waited for each. A phone's frozen window never reads, so when its buffer was full every change and every request waited too. Each window now has its own queue and a 5 second limit on a send. `pong` carries the ping's number, so the page knows the answer is a new one. A window that connects again names its old link (`was`), which is dropped at once, so a question from an agent is asked again in the new link.

A drawing remembers its last 64 transaction ids and `GET /api/documents/{id}` lists them as `applied`: a window that never got its answer can tell a lost answer from a refused edit, and the same id sent twice is applied once. The Chat's keepalive is a message (`{"t":"ping"}`), since a page cannot see an event stream's comments.

## Not verified at 0.7.0

No macOS build was made: the one-folder freeze with Python 3.14 (in particular that `fc_flatten_engine` finds and replaces `Python.framework` and that `otool` finds nothing still linking it), the signed and notarized build, the launch time against the old 30 seconds, and multiprocessing under the frozen engine. At a2c81f6 `build_app`'s own freeze step does not pass `--collect-submodules fontTools`, which `setup/freeze_backend` does; a desktop app built with `./build_app` may lack fontTools' table modules, which would turn the font subsets off. EPS was not rendered (no Ghostscript). CDXML and CDX files made by the reference suite itself were never read; only Indigo-written files were. `formchem.bat` and `setup/convert.bat` were not run (no Windows here).

## Not verified at 0.8.0

No real Claude Code, Codex, Cursor or Antigravity client was connected: the tools ran through `setup/mcp_stdio.py`, raw HTTP and curl, with the window in headless Chromium. Clients that cannot show image content were not tried; they still get the text and `structuredContent`. The desktop window (Tauri, WKWebView on macOS) never answered a `render` call; the PNG path avoids requestAnimationFrame, so a minimised window should still answer, untried. `formchem.bat agents token` was not run. `batch_convert` on 10,000 records was not timed through MCP (it runs the CLI's code in a worker thread). E and Z on bonds with large or crossing substituent trees were tried only on small chains. The 1.5 s attribution window can credit an agent with a person's edit made in that moment; it was reasoned about, not provoked.

## Not verified at 0.9.0

No macOS build: the frozen engine carrying `data/names/` and the spectra and NMR packages (numpy is already frozen with RDKit, but nobody ran it). The MCP tools ran in process through a TestClient portal as an in-app agent, not through a real client over HTTP or stdio, so the consent prompt for the five writing tools was reasoned about, not clicked. The JCAMP-DX corpus is synthetic by design (clean room); no vendor file was read, so quirks beyond the published rules (for example a Bruker `$OFFSET`-only shift reference) are untested. The NMR reference shifts are from general knowledge, about 0.05 ppm for 1H and 0.5 ppm for 13C, not a cited data set. The increment method has not had the freedom-to-operate review the plan asks for on NMR prediction methods (spec C 9 item 3); additive increments are textbook methods, but counsel should confirm. Names were checked against a corpus of 50 systematic and 20 trivial names plus 5 refusals (all passed) and the 629 dictionary structures; peptide and sugar systematic names, hydro prefixes, spiro and bridged parents were not attempted. The JCAMP-DX reader label reads `app.__version__`, so it says 0.8.0 until the release commit moves the version sites.

## Not verified at 0.10.0

No macOS build: the frozen engine with the `three_d` package (RDKit's force fields and ETKDG were already frozen, but nobody ran a 3D build in the app). The MCP tools ran in process as an in-app agent, not through a real client, so the consent prompt for the five always-gated tools was reasoned about, not clicked. MMFF94s and UFF ran (UFF on a stannane and on ethanol) but were not compared with reference energies. mmCIF was read from hand-written files and the engine path only; a large real mmCIF entry was not tried. `as=file` exports were checked for SDF and PDB; XYZ and V3000 only through the service and the MCP tool. A 14-membered lactone gave 10 conformers from 47 embedded; macrocycle timing was not measured. Large PDB files through File > Import (base64 to the window and back, under the 64 MB read and 50 MB upload limits) were not tried. The race in entry 211 was reasoned about, not provoked. The ligand template table was written from knowledge; the templates exercised (BEN, ACT, FOL) matched their ligands, the others were not compared with a reference. 1DRF in the engine's corpus was copied from a local test folder of another project (the PDB data file only, wwPDB data, CC0); it lives outside the repository.

## Not verified at 0.11.0

No macOS build: the frozen engine with the `database` and `notebook` packages (numpy and RDKit's SubstructLibrary were already frozen, but nobody opened a database in the app). The MCP tools ran over curl with the agent token and in scratch merges, not through `setup/mcp_stdio.py` or a real client; the consent prompt for `db_add_record` and `nb_add_entry` with a window open was not clicked. The 1 million record size of the plan was not tried; 100,000 records were searched in the engine only, on this 2-CPU machine shared with other agents, not on the reference laptop. A read-only second engine was checked through a TestClient process, not against a window. The live `database` broadcast was checked in one window; two windows on one database were not. Lock removal on a crash was reasoned about (stale takeover), not provoked on a second host. The HTML entry export was not printed. `formchem.bat db` was not run (no Windows here). The new icons were checked as files (icns at 1024, ico 16 to 256), not in a built desktop app.

## Not verified at 0.12.0

No real xtb or CREST: discovery, the runner, cancel, the time limit, the parsers, the routes and the two agent tools ran against stand-in programs writing the documented files, so real output layouts (for example CREST 3's `crest.energies` columns), real timings and CREST's atom order on a real run are unseen; the Windows process-group stop and the Windows install folders were not tried. The deep link lines in src-tauri were not compiled (gdk-sys stopped `cargo check`) and no `formai://` link was opened on a desktop. No sibling app (FormDeck, FormTxt, form.md) read the Library folder or an object; both were checked field by field against LIVE_STRUCTURES.md only. Reaction items in the library have a code path (RXN, reaction SMILES) that no run copied. HELM inputs near 2,000 monomers and 20,000 atoms were not timed (20 residues at most), inline SMILES in RNA and CHEM pieces are not written back, and mixed peptide and nucleic acid conjugates are written only when the joining bond is one of the cut kinds. The describe route ran on 25 SMILES and through a TestClient, with no real screen reader at the other end. `./formchem agents sync` stops on the new modules (entry 276), so `references/tools.md` and `agents/manifest.json` still list 71 tools. `formchem.bat edit-live` was not run (no Windows here).

## Not verified at 0.13.0

Only the Linux deb, rpm and AppImage were built and run (3 min 12 s on an already warm cargo target; the coordinator's clean run of formcompiler's contract took about 7). No macOS or Windows build was made, so the `.icns` and `.ico` document icons, the Info.plist merge, the NSIS hook through formcompiler's merged `tauri.windows.conf.json`, `formchem.bat desktop build` and `freeze_backend.bat` with the new `app\data` entry were read, not run. The Flatpak was not built (no flatpak-builder). The frozen engine with `app/data` was checked for names and HELM; the demos under `app/data/demos` were checked against a source engine (curl on a scratch port, five demos, 404 and 403), not against a frozen one. The demo previews were rasterised with rsvg-convert and looked at; their label widths are approximate. The engine's own findings for phase 14 stand: `scheme.layout` and `layout_steps` put a condition's `x` at the arrow middle while FORMAT.md reads `x` as the left edge, and `layout_steps` can leave a stray plus sign before a reactant already placed in an earlier row.

## Not verified at 0.14.0

No desktop build was made for 0.14.0, so the frozen engine reading `atomic_weights.json` (entry 291), `templates/glassware/` (entry 290) and `abbrev_data.py` was reasoned about, not run; `build_app.bat` was not read against the new data. The MCP tools ran in process (TestClient and direct calls), not through a real client: `fuse_ring`, `attach_template`, `render_3d` and `fetch_pdb` were defined but never called by a live agent, and the consent prompt for the new writing tools was not clicked. PDF/A-2b was checked with qpdf and pdfinfo, not veraPDF. CDXML styling and superatom Sgroups were checked on hand-written files, never on a file from the reference suite (the clean-room rule). The CIP validation suite ran once (1136 of 1240 labels agree, 102 missing, 2 wrong). The density table, IR ranges and EI rules were typed from general knowledge and textbook ranges and are not compared against a cited data set. PDB download ran through this machine's proxy for 1STP and 1CRN only; BinaryCIF and mmCIF assemblies are not read. `geometry.text_box` still reads `x` as the centre for centred text without `w` (entry 306). `records.py` and `stream.py` still decode with replacement marks (entry 320). Expanding a two-point abbreviation on the canvas still takes the first point (entry 302). Engine timings in the notes were taken on a 2-CPU machine shared with other agents.

## Not verified at 0.17.0

No APK was built here (formcompiler builds it), so the engine never ran under Chaquopy: the Android path ran on desktop Python 3.13 with the RDKit and Indigo stand-ins put first in `sys.meta_path`, where the engine imported, served `/api/health`, created, edited, saved and reopened a drawing, and answered 501 with the Android sentence for an RDKit route, the terminal and xtb. numpy 1.26.2 (Android) against code written for numpy 2.5.5 was not exercised. No provider was called over the network: migration, `make` and the wire choice ran on stored settings only, and OpenCode's model list fields that mark an Anthropic-compatible model are inferred, as in FormRig. No real OpenCode or Ollama program opened a tab. The keychain path was not tried (no Secret Service here); the sealed-file path was.
