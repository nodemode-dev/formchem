# frontend HASHOUT_LOG

Living log for the FormChem frontend and its desktop shell (src-tauri), _v0.1.0 to _v0.14.1. For 0.1.0 and 0.2.0 it follows the family template (formdeck's window and formvis's title bar), so most reasons there are about what was kept, what was dropped, and why. From 0.3.0 it records the document client, the window's own chemistry, from 0.4.0 the canvas: renderer, tools, view and tool rail, and from 0.5.0 the drawn objects (arrows, symbols, brackets, shapes, tables, TLC, orbitals, images, captions, groups), their tools and handles, the stoichiometry panel, the template library and the Reaction commands, and from 0.6.0 the analysis client, the chemistry marks layer, the stereo, query, R-group and abbreviation commands and dialogs, the structure check panel, the properties section with the isotope plot, Set Reaction Roles, and the Tauri CLI pin, and from 0.7.0 the one-folder engine start, the dark page, scaling on the sheet, the wrapping panel rows, the folding menu row, grids and snapping, picture export, print and the shared save path, the embedded source, the clipboard, the import report, Standardise and the quick command state mirror, and from 0.8.0 the window tools that render, report the selection and show drawings for agents, Agent activity, the editing chip with Stop, the agent marks and the token in the Agents dialog, and from 0.9.0 Structure from Name, the Name section, Copy Name and pasting a name, the spectrum object kind with its data cache and page plot, atom links, the Spectrum editor, the spectrum and NMR prediction commands, and from 0.10.0 the 3D View panel over a lazily loaded 3Dmol.js, the model3d page object with its snapshots, measurements, surfaces with ESP, the Conformers and Dihedral Scan dialogs, the glTF writer, structure files in Open and Import, Extract Ligand and Export 3D Structure, and the stale-conformer rule mirrored in the client, and from 0.11.0 the full-window database workspace (virtualised table, gallery, form, the shared selection and record paging, fields, settings, duplicates and record details), search with the query builder, hit lists, saved queries, import, export and the plot, the lab notebook view with its entry editor, Edit Scheme and signing, `.fcdb` in Open and drops, the view key, and the new mark, and from 0.12.0 live structures (the library client, Copy as Live Structure, the live drawing and its Save, drops, the deep link), the Structure Library dialog, the file changed bar, accessibility (the key route ahead of the canvas, spoken atoms and bonds, the shared announcer, the focus ring, element palettes, the Structure Summary), the HELM dialog and commands, and the xtb and CREST dialogs and Preferences section, and from 0.13.0 files handed over by the system (the receiver, the shell's path handling, the file associations, the Linux MIME package and desktop entry, the macOS document types, the Windows installer hook), Home's Demos and Help > Demos, and the browser demos built from the window's code, and from 0.14.0 the parity pass (the Template tool and Insert Glassware, the new bond and ring gestures, selection drill-down, smart guides and nudges, the hover panels, atom numbers and the periodic table picker, the abbreviation library, journal styles and per-character text formatting, butt caps and mitres, pages with the page strip, Page Setup and headers, table and TLC editing, the undo selection, the picture encoders and the Print dialog, clipboard flavours, reaction marks, followers and the arrow badge, the spectra tables and stoichiometry extras, found elemental analysis, the 3D View's tabs, viewer and offscreen renders, the periodic table and constants windows, and the integration fixes). The code carries almost no comments; the reasons live here, anchored by file and symbol. Read the map and the TOC first.

## Org navi map

```
src/main.ts                 entry: theme and language init, then startApp
src/app.ts                  composition root: shell hosts, title bar, drag regions, live socket, command clicks
src/commands/registry.ts    CommandRegistry and the commands singleton (DOM-free)
src/io/                     api.ts (REST), window-key.ts (key and ticket), live.ts (LiveClient)
src/app/                    menus.ts, commands-shell.ts, window-tools.ts, catalogue.ts, handoffs.ts
src/ui/                     dom.ts, icons.ts, brand.ts, themes.ts, toast.ts, menu.ts, native-menu.ts, context-menu.ts,
                            titlebar.ts, command-palette.ts, analysis-panel.ts, status.ts, dialogs.ts, prefs/,
                            help-dialogs.ts, updates.ts, agents-dialog.ts, home.ts, home-cards.ts, chat-panel.ts
src/dock/                   the family's shared dock module 2.3.0 (vendored), with src/dock-adapter.ts
src/extensions/             host.ts and the vendored host-bridge.ts
src/i18n/                   index.ts, keys/part00.json, keys/part01.json, locales/<code>/ (26 languages)
src/engine/                 model.ts and ops.ts (the format contract, docs/FORMAT.md), client.ts (one document mirror), session.ts
src/chem/                   graph, elements, label-text, valence, rings, formula (what the window draws without the engine)
src/canvas/                 types.ts (contract), view.ts, hit.ts, hit-objects.ts, selection.ts, text-editor.ts, context.ts, geom.ts,
                            render/ (SVG renderer; objects.ts is the object kind registry, one module per kind, anchors.ts,
                            paint.ts, bounds.ts), tools/ (every tool, hover keys, transforms, handles.ts, objects.ts)
src/chem/stoich.ts          stoichiometry for a reaction step (the window's one source), stoich-ops.ts for typed cells
src/engine/reactions-api.ts typed client for the engine's reaction routes
src/app/                    also object-commands.ts (z-order, group, align) and reaction-commands.ts (the Reaction menu)
src/ui/                     also stoich-panel.ts, template-dialog.ts, template-thumb.ts, home-templates.ts
src/app/                    also documents.ts (DocumentActions), canvas.ts (mountCanvas), canvas-commands.ts
src/ui/                     also tool-rail.ts
src/engine/analysis-api.ts  the only caller of /api/analysis (0.6.0)
src/canvas/render/          also marks-layer.ts, marks-stereo.ts, marks-query.ts (stereo and query marks, 0.6.0);
                            canvas/marks-options.ts holds their view toggles
src/app/                    also chem-commands.ts, chem-edits.ts, analysis-text.ts (0.6.0)
src/chem/reaction-roles.ts  the ops behind Set Reaction Roles (0.6.0)
src/ui/                     also periodic-grid.ts, atom-list-dialog.ts, rgroup-dialog.ts, abbreviation-dialog.ts, stereo-popover.ts,
                            query-menus.ts, structure-check.ts, analysis-properties.ts, isotope-plot.ts, markush-dialog.ts,
                            roles-dialog.ts (0.6.0)
public/fonts/               Arimo and Tinos (SIL OFL 1.1) with their licences
src/styles/                 tokens.css (the only z-index source), base.css, shell.css, canvas.css, canvas-view.css, tool-rail.css,
                            stoich.css, templates.css, chem-marks.css, chem-ui.css
public/                     favicon.svg, manifest.webmanifest, splash.html
index.html                  pre-paint script: theme, overlay title bar, native menus, dock reservation
src/canvas/                 also dark-page.ts, grid.ts, grid-layer.ts, tools/scale.ts (0.7.0)
src/app/                    also save-file.ts, embedded-source.ts, picture.ts, print.ts, export-commands.ts, grid-commands.ts,
                            clip-data.ts, clip-formats.ts, clip-system.ts, clip-picture.ts, clipboard.ts, standardise-command.ts,
                            import-files.ts (0.7.0)
src/engine/standardise-api.ts  the client of /api/analysis/standardise (0.7.0)
src/ui/                     also scale-dialog.ts, grid-dialog.ts, export-dialog.ts, import-report.ts, paste-special-dialog.ts,
                            standardise-dialog.ts (0.7.0)
src/styles/                 also clipboard.css, standardise.css, print.css (0.7.0)
src/app/                    also agent-window.ts (the render, selection and show window tools), agent-calls.ts (the call log
                            mirror), agent-activity.ts (panel, chip and marks wiring, the agent-activity command) (0.8.0)
src/ui/                     also agent-activity.ts (the Agent activity panel), agent-chip.ts (who is editing, with Stop) (0.8.0)
src/canvas/agent-marks.ts   the keyed layer that flashes what an agent call changed (0.8.0)
src/styles/                 also agent-activity.css (0.8.0)
src/engine/                 also names-api.ts, nmr-api.ts, spectra-api.ts (the only callers of /api/names, /api/nmr and the spectra routes, 0.9.0)
src/ui/                     also name-dialog.ts (Structure from Name, offerName), analysis-name.ts (the Name section),
                            spectrum-panel.ts (the Spectrum editor) (0.9.0)
src/app/                    also name-commands.ts, nmr-commands.ts, spectrum-commands.ts, spectrum-import.ts (0.9.0)
src/canvas/render/          also spectrum.ts (the spectrum kind and plot specs), spectrum-axes.ts, spectrum-data.ts (the data cache) (0.9.0)
src/canvas/spectrum-links.ts  the atom and peak link store and its overlay layer (0.9.0)
src/chem/spectrum-ops.ts    op builders for peaks, links, view and y mode (0.9.0)
src/styles/                 also names.css, spectrum.css (0.9.0)
src/engine/                 also three-api.ts (the only caller of the 3D routes), stale.ts (the stale-conformer rule) (0.10.0)
src/ui/                     also view3d-lib.ts (lazy 3Dmol.js), view3d-viewer.ts, view3d-panel.ts (the 3D View),
                            view3d-dialogs.ts, scan-plot.ts, structure3d-dialogs.ts (0.10.0)
src/app/view3d-commands.ts  the 3D commands, Insert 3D View, structure files, Extract Ligand, exports (0.10.0)
src/canvas/render/model3d.ts  the model3d page object (0.10.0)
src/io/glb.ts               glTF 2.0 binary writer (0.10.0)
src/chem/                   also elements3d.ts, geom3d.ts, conformer-mol.ts (0.10.0)
src/types/3dmol.d.ts        the shorthand module for 3Dmol's ES build (0.10.0)
src/styles/                 also view3d.css, imported by the panel so it loads with it (0.10.0)
src/engine/database-api.ts  types of docs/DATABASE.md and one function per database route, DuplicateError (0.11.0)
src/ui/database/            workspace (mount, views, sections, toolbar, live changes), workspace-types (the seams),
                            internal, selection, record-source, columns, thumbs, menu, column-picker, table, gallery,
                            form-view, and the new, open, settings, fields, duplicates and record dialogs (0.11.0)
src/ui/database-find/       index (registerDatabaseFind), search-bar, query-text, query-model, term-editor, query-builder,
                            save-query, combine, export and import dialogs, hitlists, queries, plot, plot-math, files,
                            drawing, shared (0.11.0)
src/ui/notebook/            notebook (the view), entry-list, entry-editor, scheme-view, stoich-table, products-table,
                            attachments-list, versions, markup, notebook-api, commands (registerNotebook) (0.11.0)
src/app/database-commands.ts  registerDatabaseCommands, Add to Database (0.11.0)
src/styles/                 also database.css, database-find.css, notebook.css, each imported by its module (0.11.0)
src/app/live-structures.ts  structuresApi, the live links, Copy as Live Structure, Star, templates, saveLive, drops,
                            handleDeepLink (0.12.0)
src/ui/                     also library-dialog.ts (Structure Library), file-changed-bar.ts, a11y-announcer.ts,
                            structure-summary.ts, helm-dialog.ts, xtb-dialog.ts, prefs/xtb.ts (0.12.0)
src/canvas/a11y/            index (prepareA11y, mountA11y), controller, nav, speech, elements, ring, palette, commands,
                            describe-api (0.12.0)
src/app/                    also helm-commands.ts, xtb-commands.ts (xtbApi, registerXtbCommands) (0.12.0)
src/styles/                 also library.css, a11y.css, each imported by its modules (0.12.0)
src/app/system-open.ts      registerSystemOpen: files the system hands the app (0.13.0)
src/ui/home-demos.ts        mountHomeDemos, openDemo; styles/home-demos.css (0.13.0)
src-tauri/src/             main.rs (windows, chrome), traffic_lights.rs, reveal.rs, engine_start.rs, packaged.rs (0.7.0)
src-tauri/linux/            formchem.desktop (Exec with %U), ai.nodemode.formchem.xml (the MIME package) (0.13.0)
src-tauri/windows/          hooks.nsh (document icons after the NSIS install); tauri.windows.conf.json (0.13.0)
src-tauri/icons/documents/  fchem and fcdb icons: PNG 16 to 512, .ico, .icns (0.13.0)
demos/                      drawing, reactions, 3d and shared: offline browser demos on the window's code, each with its
                            own README, CREDITS and HASHOUT_LOG (0.13.0)
src/canvas/tools/           also template.ts (place, attach, fuse), modes.ts (remembered drawing modes) (0.14.0)
src/canvas/table-edit.ts    cell editing with Tab and auto-grow (0.14.0)
src/canvas/render/          also marks-reaction.ts (reacting marks, coefficients, the arrow badge) (0.14.0)
src/ui/                     also glassware-dialog, atom-properties, bond-properties, abbreviation-dialog (library and define),
                            style-dialog, colour-picker, rotate-dialog, object-style-dialog, page-strip, page-setup-dialog,
                            page-furniture, agent-undo-dialog, analysis-spectra, periodic-table-window, periodic-table-data,
                            constants-dialog, view3d-tools, view3d-render (0.14.0)
src/app/                    also style-commands, page-commands, annotation-commands, picture-raster.ts, print.ts dialog (0.14.0)
src/styles/                 also pages.css, analysis-spectra.css, reference.css, each imported by its modules (0.14.0)
src/ui/                     also browser-menu.ts (the family's file: no browser menu on right-click) (0.18.1)
src-tauri/src/              also browser_menu.rs (the same rule inside an extension's panel) (0.18.1)
src-tauri/                  tauri.conf.json, tauri.macos.conf.json (0.7.0), capabilities, Info.plist, entitlements.plist, flatpak/
assets/                     formchem_mark.svg, icon_src/build.py, icon set
```

## TOC

1. Dependencies are the template's, nothing more · package.json
2. System fonts first, no web font · styles/tokens.css, index.html
3. Seventeen family themes · ui/themes.ts, index.html
4. One z-index scale and the shell tokens · styles/tokens.css
5. base.css is split out of tokens.css · styles/base.css
6. The app grid has three rows, the dock adds a fourth later · styles/shell.css, app.ts
7. Title bar layout and native menus · styles/shell.css, index.html
8. Overlay title bar and drag regions · index.html, app.ts, styles/tokens.css
9. The window key contract · io/window-key.ts
10. A generic live client · io/live.ts
11. The registry is DOM-free · commands/registry.ts
12. app.ts registers no commands · app.ts
13. Language storage and the empty locale files · i18n/index.ts, i18n/locales
14. The mark is inline and unique per call · ui/brand.ts
15. Vite: loopback only, strict ports, one proxy · vite.config.ts
16. Shell windows are built through chrome() · src-tauri/src/main.rs
17. Traffic lights are placed on both axes · src-tauri/src/traffic_lights.rs
18. The splash stays until the page is ready · src-tauri/src/reveal.rs, frontend/public/splash.html
19. The shell commands that remain · src-tauri/src/main.rs
20. Loopback only, and the engine handshake · src-tauri/src/engine_start.rs, tauri.conf.json, capabilities
21. File associations and the chemical mime types · tauri.conf.json
22. Entitlements, Info.plist and the Flatpak · src-tauri/entitlements.plist, Info.plist, flatpak/
23. Icons are drawn from the mark · assets/icon_src/build.py
24. Menus follow the guide-literal shape · ui/menu.ts, styles/menu.css
25. Menu keyboard and the focused row · ui/menu.ts
26. The row cache knows which commands exist · ui/menu.ts setItems
27. modalOpen looks for visible dialogs only · ui/menu.ts
28. One shared right-click menu · ui/context-menu.ts
29. Native menus on macOS and Menus in Window · ui/native-menu.ts
30. The twelve menus are one list · app/menus.ts
31. The title bar menu bar clips instead of overlapping · styles/shell.css, app.ts
32. Every shell command is registered once, later ones are off · app/commands-shell.ts
33. Edit commands carry no keys · app/commands-shell.ts
34. Command state outside the registry · app/commands-shell.ts, ui/titlebar.ts
35. Title bar tools and the Export split button · ui/titlebar.ts, app.ts
36. Find a Command · ui/command-palette.ts
37. The Analysis panel and the status bar · ui/analysis-panel.ts, ui/status.ts
38. One Dialog base with a focus trap · ui/dialogs.ts
39. Preferences is bound once and patched · ui/prefs/, styles/prefs.css
40. Reset All Preferences keeps the shared theme · ui/prefs
41. Help, Shortcuts, What's New, Report an Issue and About · ui/help-dialogs.ts
42. Updates go through two shell commands · ui/updates.ts, src-tauri/src/main.rs
43. Agents and MCP dialog · ui/agents-dialog.ts
44. Home is an overlay that patches its lists · ui/home.ts, ui/home-cards.ts, styles/home.css
45. Home does not use data-cmd and stacks above the shell · ui/home.ts, styles/base.css
46. The dock module is vendored whole · dock/, dock-adapter.ts
47. The dock adapter holds FormChem's words and consent · dock-adapter.ts
48. The chat pane · ui/chat-panel.ts, styles/terminal.css
49. The extensions host · extensions/host.ts, extensions/host-bridge.ts
50. Extension commands, documents and undo · extensions/host.ts
51. The window answers engine tool calls · app/window-tools.ts, app/catalogue.ts, app/handoffs.ts
52. What a command does when there is nothing to act on · app.ts
53. Start-up order in app.ts · app.ts
54. Stylesheet order, tokens and icons added in phase 2 · index.html, styles/tokens.css, ui/icons.ts
55. 509 new strings in part01.json · i18n/keys/part01.json
56. model.ts and ops.ts are the window half of the format contract · engine/model.ts, engine/ops.ts
57. The client keeps a confirmed document and a current one · engine/client.ts
58. Arrivals are applied in revision order · engine/client.ts
59. Rejects, gaps and reconnects · engine/client.ts resync
60. Derived data is adopted only at its revision · engine/client.ts
61. The session owns the open documents · engine/session.ts
62. The window computes what it draws without the engine · chem/
63. Hydrogens are the smallest allowed valence · chem/valence.ts
64. Charges shift valence within the period · chem/elements.ts, chem/valence.ts
65. Which carbons show a label, and which side the text reads from · chem/valence.ts, chem/label-text.ts
66. Rings are an exact minimum cycle basis · chem/rings.ts
67. Where the second line of a double bond goes · chem/rings.ts
68. The quick formula and the element palette · chem/formula.ts, chem/elements.ts
69. DocumentActions is the one place documents are opened, saved and closed · app/documents.ts
70. Saving with a name renames the drawing · app/documents.ts
71. Insert SMILES is one transaction, placed on the page · app/documents.ts
72. Save changes has three answers · ui/dialogs.ts askSaveChanges
73. The title bar shows the drawing, its dirty mark and a rename field · ui/titlebar.ts, styles/titlebar.css
74. The Analysis panel reads the derived cache · ui/analysis-panel.ts, ui/status.ts
75. Edit commands leave text fields alone · app/commands-shell.ts, app.ts
76. Extensions read and change the active drawing · extensions/host.ts
77. The renderer patches keyed nodes and never rebuilds · canvas/render/renderer.ts, svg.ts
78. The renderer has its own implicit hydrogens and ring perception · canvas/render/valence.ts, rings.ts
79. Bond ends clip against label glyphs, caps are round · canvas/render/bond.ts, label.ts
80. Stereo, dashed, dative and aromatic bond drawing · canvas/render/bond.ts
81. Bond crossings and the hairline floor · canvas/render/bond.ts, styles/canvas.css
82. Atom labels, charges, lone pairs and map numbers · canvas/render/label.ts, atom.ts
83. Text objects are one text element with placed tspans · canvas/render/text.ts
84. Arimo and Tinos are bundled, under the OFL · public/fonts, styles/canvas.css
85. One gesture is one commit, built on a Draft · canvas/tools/draft.ts, common.ts
86. Hover keys win, and two letters make an element · canvas/tools/hotkeys.ts
87. Bond growth, snapping and order cycling · canvas/tools/bond.ts, build.ts
88. Rings and chains · canvas/tools/ring.ts, chain.ts
89. Labels are interpreted, not parsed · canvas/tools/edit.ts, label.ts
90. Deleting, moving, flipping and nudging · canvas/tools/edit.ts, select.ts, transform.ts
91. The view owns the viewport, the paper and the keys · canvas/view.ts, styles/canvas-view.css
92. Hit testing runs on the model, not on the DOM · canvas/hit.ts
93. Keyboard drawing and the live region · canvas/view.ts
94. Context menus register short-lived commands · canvas/context.ts
95. The tool rail groups tools and cycles with Shift · ui/tool-rail.ts, styles/tool-rail.css
96. Four additions to the canvas contract · canvas/types.ts
97. One viewport convention for tools, view and renderer · canvas/tools/view.ts
98. The renderer adopts derived data only at the settled revision · canvas/view.ts settledRev, canvas/render/renderer.ts
99. Display preferences are folded into the style · canvas/render/renderer.ts shownStyle, canvas/render/stereo.ts
100. The rotate handle belongs to the view · canvas/view.ts, canvas/tools/select.ts
101. Tool keys and icons were corrected at wiring · canvas/tools/index.ts, ui/icons.ts
102. mountCanvas and the canvas commands · app/canvas.ts, app/canvas-commands.ts
103. Clean Up and Lay Out use the engine's layout route · app/canvas-commands.ts
104. Check Structure lists what the engine found · app/canvas-commands.ts, styles/dialogs.css
105. New drawings take the default style preset · app/documents.ts
106. The live view hides the renderer's page · styles/canvas-view.css
107. 150 new strings in part03.json · i18n/keys/part03.json
108. One registry draws every object kind · canvas/render/objects.ts, paint.ts, renderer.ts
109. Node specs nest children · canvas/render/svg.ts
110. Arrows are one curve model · canvas/render/arrow.ts
111. Anchors resolve against the drawn chemistry · canvas/render/anchors.ts, atom.ts
112. Brackets, shapes, lines, TLC plates and orbitals · canvas/render/bracket.ts, shape.ts, line.ts, tlc.ts, orbital.ts
113. Images draw from a media cache with a placeholder · canvas/render/image.ts
114. Bounds without a renderer · canvas/render/bounds.ts, group.ts
115. A z-order change moves only the nodes out of place · canvas/render/renderer.ts inOrder
116. Objects are hit by what is drawn · canvas/hit-objects.ts, canvas/hit.ts
117. Annotation tools share one gesture shape · canvas/tools/objects.ts BoxTool
118. Reaction arrows and electron-pushing arrows · canvas/tools/arrow.ts, curved.ts
119. Plus signs, brackets, tables, TLC plates and orbitals · canvas/tools/plus.ts, bracket.ts, table.ts, tlc.ts, orbital.ts, shape.ts, line.ts
120. The image tool and its swappable uploader · canvas/tools/image.ts
121. Captions are placed from their target; x, y are a cache · canvas/render/caption.ts, canvas/tools/caption.ts, transform.ts
122. Handles belong to the select tool and are drawn by the view · canvas/tools/handles.ts, select.ts, canvas/view.ts
123. A click selects the outermost group · canvas/tools/select.ts, draft.ts
124. Object commands work per container · app/object-commands.ts
125. Stoichiometry has one source in the window, and a typed scale wins · chem/stoich.ts, chem/stoich-ops.ts, canvas/render/table.ts
126. The stoichiometry panel is a reserved workspace row · ui/stoich-panel.ts, styles/stoich.css
127. The template dialog, thumbnails and Home section · ui/template-dialog.ts, template-thumb.ts, home-templates.ts, styles/templates.css
128. The Reaction menu runs on the engine's routes · engine/reactions-api.ts, app/reaction-commands.ts
129. Wiring the drawn objects into the shell · ui/tool-rail.ts, ui/icons.ts, app/menus.ts, app/canvas-commands.ts, app/commands-shell.ts, ui/home.ts, app.ts
130. A drawing draws as soon as it becomes active · canvas/view.ts setClient
131. The derived reactions slot in the window model · engine/model.ts
132. Strings of 0.5.0 are not keyed yet · i18n/keys
133. The Tauri CLI is a pinned dev dependency · package.json, package-lock.json
134. One client for the analysis routes, read defensively · engine/analysis-api.ts
135. The analysis replies are typed in the contract · engine/client-api.ts, engine/model.ts, canvas/types.ts
136. Stereo and query marks are one keyed layer · canvas/render/marks-layer.ts, marks-stereo.ts, marks-query.ts, renderer.ts
137. Marks take the widest free gap and turn aside from labels · canvas/render/marks-stereo.ts, marks-query.ts
138. The mark toggles go through the display state · canvas/marks-options.ts, canvas/types.ts, app/canvas.ts
139. Query, stereo group and R-group edits are made in the window · app/chem-edits.ts
140. The chemistry commands, their menus and the canvas menu · app/chem-commands.ts, app/menus.ts, app/commands-shell.ts, canvas/context.ts
141. Engine commands commit the reply's transaction once · app/chem-commands.ts
142. The query and stereo dialogs are built once · ui/periodic-grid.ts, atom-list-dialog.ts, rgroup-dialog.ts, abbreviation-dialog.ts, stereo-popover.ts, query-menus.ts, markush-dialog.ts
143. The structure check is a keyed panel with named fixes · ui/structure-check.ts, app/canvas-commands.ts
144. The properties section shows each method · ui/analysis-properties.ts, app/analysis-text.ts, ui/analysis-panel.ts
145. The isotope plot is keyed by offset from the monoisotopic peak · ui/isotope-plot.ts
146. Set Reaction Roles rewrites only the lists that changed · chem/reaction-roles.ts, ui/roles-dialog.ts, app/reaction-commands.ts
147. SMARTS export copies in the desktop shell · app/chem-commands.ts exportSmarts
148. Icons, stylesheets and strings of 0.6.0 · ui/icons.ts, styles/chem-marks.css, styles/chem-ui.css, index.html, i18n/keys/part06.json
149. The shell starts the engine folder on macOS · src-tauri/src/packaged.rs, src-tauri/src/main.rs, src-tauri/tauri.macos.conf.json
150. The splash floor stays at 2.6 s · src-tauri/src/reveal.rs, public/splash.html
151. The dark page is one attribute set before first paint · canvas/dark-page.ts, index.html
152. The whole drawing svg is filtered, the marks live beside it · canvas/render/renderer.ts, styles/canvas-view.css
153. Pictures are un-inverted by one colour matrix · canvas/dark-page.ts initDarkPage, styles/canvas-view.css
154. The dark-page command and its switches · app/canvas-commands.ts, app/menus.ts, canvas/context.ts, ui/prefs
155. Scaling a selection scales its sizes and styles too · canvas/tools/scale.ts scaleSelection
156. Corner handles, a frame and a readout · canvas/tools/scale.ts, canvas/view.ts, canvas/tools/select.ts
157. Scale commands, the dialog and the labels preference · app/canvas-commands.ts scaleCommands, ui/scale-dialog.ts, ui/prefs
158. Panel rows reserve the value column and wrap · styles/panel.css, styles/chem-ui.css, styles/dialogs.css
159. A container query stacks long values, not JS · styles/panel.css .fc-ap-body
160. Wrap points and the m/z row · ui/analysis-properties.ts glued, ionMz
161. Ink tokens for status text in light themes · styles/tokens.css, the status text rules
162. Menus that do not fit fold into More menus · ui/menu.ts MenuBar fold, live, step
163. The title bar measures the menu row · ui/titlebar.ts fitMenuRow, styles/shell.css, styles/titlebar.css, app.ts
164. Escape goes to an open bar menu first · canvas/view.ts ours, ui/menu.ts menuBarOpen
165. Grid lattices, the window default and snap state · canvas/grid.ts
166. The grid is one svg in the paper, drawn as page paths · canvas/grid-layer.ts GridLayer, planGrid
167. Snapping keeps bond geometry and lands lattice atoms · canvas/grid.ts snapStart, latticeDirections, snapRingCentre, tools
168. Grid commands, the dialog and the preferences · app/grid-commands.ts, ui/grid-dialog.ts, ui/prefs, app/menus.ts
169. One save path for every exported file · app/save-file.ts saveFile, saveFiles
170. The drawing inside a picture is a plain document · app/embedded-source.ts
171. Pictures come from the document model, off screen · app/picture.ts pictureSvg
172. PNG is the export SVG drawn into a canvas · app/picture.ts picturePng
173. The export dialog and the File > Export commands · ui/export-dialog.ts, app/export-commands.ts
174. Print sizes the paper to the page · app/print.ts printPicture, styles/print.css
175. The import report is a toast with a details panel · ui/import-report.ts, app/documents.ts
176. The clipboard payload is a document with a paste plan · app/clip-data.ts extractClip, pastePlan
177. Text formats out through the export route, in through parse · app/clip-formats.ts clipText, parseClipText
178. Several clipboard flavours with platform fallbacks · app/clip-system.ts writeClipboard, readClipboard
179. Keyboard copy and paste go through the DOM events · app/clipboard.ts mountClipboard, app/commands-shell.ts
180. The desktop windows may use the clipboard from script · src-tauri/src/main.rs chrome
181. Cut, Copy, Paste and Select All are system items on macOS · ui/native-menu.ts ALWAYS_NATIVE
182. Command state reaches the engine within 120 ms · app/catalogue.ts mirrorCatalogue
183. Standardise: a client, a dialog with a preview and one command · engine/standardise-api.ts, ui/standardise-dialog.ts, app/standardise-command.ts
184. Duplicate goes through the paste plan · app/canvas-commands.ts
185. File > Import inserts files into the open drawing · app/import-files.ts mountImport, freeSpot; app/clipboard.ts insert; app/commands-shell.ts import
186. Stylesheets, icons and strings of 0.7.0 · styles/clipboard.css, styles/standardise.css, styles/print.css, ui/icons.ts, index.html, i18n/keys/part07.json, part08.json
187. The window draws agent pictures with the export renderer · app/agent-window.ts render, rasterise
188. selection and show are window tools too · app/agent-window.ts selected, show
189. Window modules add their own window tools · app/window-tools.ts addWindowTool
190. The window mirrors the engine's call log · app/agent-calls.ts
191. Agent activity is one panel built once and patched by row · ui/agent-activity.ts
192. The editing chip shows who is changing this drawing, with Stop · ui/agent-chip.ts
193. What an agent changed flashes in a keyed marks layer · canvas/agent-marks.ts
194. Wiring Agent activity, and flashing what was drawn into a new drawing · app/agent-activity.ts
195. The Agents dialog carries the token · ui/agents-dialog.ts
196. The copied prompt explains the token without holding it · ui/chat-panel.ts PROMPT
197. A lone hydride is written hydrogen first · canvas/render/label.ts labelSide, chem/valence.ts HYDRIDE_FIRST
198. Engine messages after a translated prefix are translated too · app.ts errText and the module errText helpers
199. Analysis warnings and Standardise details translate one by one · ui/analysis-properties.ts, ui/standardise-dialog.ts
200. The agent activity stylesheet and the strings of 0.8.0 · styles/agent-activity.css, index.html
201. names-api is the only caller of the names routes · engine/names-api.ts namesApi
202. Structure from Name previews live in a dialog of fixed height · ui/name-dialog.ts NameDialog, DEBOUNCE_MS, PX_PER_POINT
203. The window inserts a name through its own client · ui/name-dialog.ts insertStructureFromName, insertName
204. A pasted name is offered, not inserted · ui/name-dialog.ts offerName, app/clipboard.ts pasteName
205. The Name section and Copy Name · ui/analysis-name.ts mountAnalysisName, app/name-commands.ts copyName
206. A spectrum is an object kind that knows the zoom · canvas/render/objects.ts ObjectCtx.scale, scaled, watch; renderer.ts
207. Spectrum data is cached by range and points, never stored · canvas/render/spectrum-data.ts SpectrumCache, pointsFor
208. The plot is keyed groups, and the trace keeps its node · canvas/render/spectrum.ts plotSpecs, canvas/render/spectrum-axes.ts
209. Peak labels follow the technique · canvas/render/spectrum.ts peakSpecs, multipletSpecs, msAutoLabels
210. Atom links both ways, in an overlay layer · canvas/spectrum-links.ts SpectrumLinkLayer, spectrumLinks
211. The Spectrum editor docks beside the canvas and patches its plot · ui/spectrum-panel.ts mountSpectrumPanel
212. Linking a peak: the selection first, else clicks on atoms · ui/spectrum-panel.ts, chem/spectrum-ops.ts linkOps
213. The engine picks and integrates; the window commits views and links · engine/spectra-api.ts, chem/spectrum-ops.ts, app/spectrum-commands.ts
214. Spectrum files come in through Open and Insert · app/spectrum-import.ts, app/documents.ts OPEN_EXTENSIONS, ui/home.ts STRUCTURE_ACCEPT
215. Exports and copies wait for spectrum data · app/picture.ts spectraReady, canvas/render/spectrum.ts preloadSpectrum
216. Copy and paste carry spectra · app/clip-data.ts extractClip, pastePlan
217. The NMR commands find the structure and wait for the new object · app/nmr-commands.ts, engine/nmr-api.ts
218. Predicted spectra name their method on the page and in the editor · canvas/render/spectrum-axes.ts spectrumTitle, ui/spectrum-panel.ts
219. Menus and the spectrum context menu · app/menus.ts, canvas/context.ts
220. The dialog text rule stays off canvas text · styles/dialogs.css p.fc-text
221. Stylesheets, icons and strings of 0.9.0 · styles/names.css, styles/spectrum.css, index.html, ui/icons.ts
222. 3Dmol.js loads only when a 3D view opens · ui/view3d-lib.ts load3dmol, types/3dmol.d.ts
223. One client for every 3D route · engine/three-api.ts threeApi, untilRev, methodLabel
224. The viewer wraps 3Dmol and maps its camera · ui/view3d-viewer.ts Scene3dViewer, viewToCamera, cameraToView
225. The molblock route first, a local molfile when it is missing · chem/conformer-mol.ts conformerMolblock
226. The panel floats over the canvas and patches itself · ui/view3d-panel.ts View3dPanel, styles/view3d.css
227. Display follows the source; waters stay hidden · ui/view3d-viewer.ts atomStyle
228. Surfaces, and ESP that says what it is · ui/view3d-panel.ts setSurface, setEsp
229. Measurements are computed from what is shown · chem/geom3d.ts, ui/view3d-panel.ts measureAtoms
230. The Conformers and Dihedral Scan dialogs · ui/view3d-dialogs.ts, ui/scan-plot.ts ScanPlot
231. model3d is a page object like an image · canvas/render/model3d.ts, canvas/tools
232. A snapshot is written only after the person changes the view · ui/view3d-panel.ts model3dViewOps, WRITE_DELAY_MS
233. The page keeps the old snapshot until the new one loads · canvas/render/model3d.ts snapshotHref, ui/view3d-panel.ts applyObject
234. Spin respects reduced motion; the background follows the theme · ui/view3d-panel.ts, ui/view3d-viewer.ts
235. FormChem writes glTF itself · io/glb.ts writeGlb, sceneMesh, chem/elements3d.ts
236. PNG of the view, opaque or transparent · ui/view3d-panel.ts export, app/view3d-commands.ts exportView
237. The 3D commands and menus · app/view3d-commands.ts, app/canvas.ts, app/commands-shell.ts, app/menus.ts
238. Extract Ligand and Export 3D Structure · app/view3d-commands.ts, ui/structure3d-dialogs.ts
239. Structure files in Open, Import and the 3D menu · app/documents.ts OPEN_EXTENSIONS, ui/home.ts STRUCTURE_ACCEPT
240. The window applies the stale-conformer rule to its own edits · engine/stale.ts, engine/client.ts commit, confirm
241. Copy, paste and Duplicate carry conformers and 3D objects · app/clip-data.ts
242. Picture exports wait for 3D snapshots · app/picture.ts
243. 3D strings go to t() as whole sentences · ui/view3d-panel.ts, i18n/keys/part14.json
244. 3dmol is the one new dependency · package.json, package-lock.json
245. The database workspace is a full-window layer on the Home host · ui/database/workspace.ts show, hide; app.ts
246. Keys inside the workspace stop there · ui/database/workspace.ts key
247. Records page in blocks of 100 and stale blocks stay shown · ui/database/record-source.ts
248. One selection for every view · ui/database/selection.ts DbSelection
249. The table pools rows keyed by uid; widths are CSS variables · ui/database/table.ts paint, saveWidth
250. Editing a value in its cell · ui/database/table.ts startEdit; columns.ts
251. Thumbnails in a reserved box, inked for the theme on screen · ui/database/thumbs.ts thumbSrc, thumbTheme
252. Gallery tiles and the scaled form · ui/database/gallery.ts, form-view.ts
253. Short menus borrow the context menu · ui/database/menu.ts popMenu
254. A live change refetches only what it touched · ui/database/workspace.ts liveChange
255. The database dialogs · ui/database/new-dialog.ts, open-dialog.ts, settings-dialog.ts, fields-dialog.ts
256. A duplicate is one shape, and at most 24 are drawn · engine/database-api.ts DuplicateError; app/database-commands.ts addOnce
257. Record details, files and Open in Drawing · ui/database/record-dialog.ts, open-drawing.ts
258. Views, sections and toolbars join through seams · ui/database/workspace-types.ts
259. The search bar's plain text query · ui/database-find/query-text.ts quickQuery; search-bar.ts
260. A structure query is the drawing's own molfile · ui/database-find/drawing.ts
261. The query builder's tree · ui/database-find/query-model.ts toQuery; term-editor.ts; query-builder.ts
262. Hit lists and saved queries in the left column · ui/database-find/hitlists.ts, queries.ts
263. The import dialog keeps one size · ui/database-find/import-dialog.ts
264. Exports and the one-time download · ui/database-find/export-dialog.ts, files.ts downloadOnce
265. The plot patches circles keyed by uid · ui/database-find/plot.ts, plot-math.ts
266. The toolbar fits five views · styles/database.css, database-find.css
267. The notebook list is pooled like the table · ui/notebook/entry-list.ts
268. The entry editor is built once and never overwrites a focused field · ui/notebook/entry-editor.ts
269. Edit Scheme opens the scheme as a drawing with Save to Entry · ui/notebook/scheme-view.ts
270. The notebook's own client and markup preview · ui/notebook/notebook-api.ts, markup.ts
271. Labels go beside icons, never into them · ui/notebook/entry-editor.ts, ui/database-find/search-bar.ts
272. .fcdb in Open, drops and browser uploads · app/documents.ts DocumentHooks.openDatabase; engine/database-api.ts openUpload
273. Menus, the gear menu and Home's database buttons · app/menus.ts; ui/database/workspace.ts more; ui/home.ts runButton
274. Two icons and one token from the find module · ui/icons.ts marquee, trendLine; styles/tokens.css --warning-fill
275. The view key is loaded before the app mounts · io/window-key.ts loadViewKey
276. The mark, favicon and splash follow the new icon · ui/brand.ts, public/favicon.svg, public/splash.html
277. One client for the structure routes and the live links · app/live-structures.ts structuresApi, followLiveLinks
278. Copy as Live Structure is one clipboard write; browsers keep only some flavours · app/live-structures.ts copyLiveStructure, liveHtml
279. A live drawing saves to its item, also when it closes · app/live-structures.ts saveLive; app/documents.ts DocumentHooks.save
280. Drops and the live flavour alone on paste · app/live-structures.ts mountLiveDrops
281. Deep links reach only the main window · app.ts followDeepLinks; app/live-structures.ts handleDeepLink, deepLinkTarget
282. Star and Save as Template name the structure, not the drawing · app/live-structures.ts addToLibrary, starStructure
283. The Structure Library is built once and tiles are patched by id · ui/library-dialog.ts; styles/library.css
284. The file changed bar sits over the stage · ui/file-changed-bar.ts mountFileChangedBar
285. The accessibility key route runs before the canvas's · canvas/a11y/controller.ts installA11yKeys; index.ts prepareA11y
286. The focus is the view's keyboard cursor · canvas/a11y/controller.ts CanvasA11y
287. Spoken atoms use fresh derived data only · canvas/a11y/speech.ts, elements.ts; controller.ts describe
288. One announcer for the window; the canvas prompts are relayed · ui/a11y-announcer.ts; controller.ts relayCanvasPrompts
289. Navigation follows the graph · canvas/a11y/nav.ts
290. The focus ring is one patched path pair · canvas/a11y/ring.ts FocusRing
291. Two more element palettes in the renderer · canvas/render/atom.ts ELEMENT_PALETTES, setElementPalette
292. The palette is per device and switches without a flash · canvas/a11y/palette.ts; commands.ts PALETTE_COMMAND_IDS; ui/prefs/sections.ts
293. The Structure Summary speaks and shows · ui/structure-summary.ts; canvas/a11y/describe-api.ts, commands.ts describeStructure
294. The accessibility keys and the database workspace · app.ts mount order; canvas/a11y/commands.ts
295. Hit targets of 24 pixels and focus outlines · styles/a11y.css
296. The HELM dialog validates as the person types · ui/helm-dialog.ts helmDialog, insertHelmRead
297. Copy as HELM copies only what reads back · app/helm-commands.ts copyHelm
298. The xtb and CREST dialogs are built once and polled · ui/xtb-dialog.ts openXtbDialog; app/xtb-commands.ts
299. The tight-binding Preferences rows refresh when Preferences opens · ui/prefs/xtb.ts; ui/prefs/index.ts
300. Where the phase 12 commands sit in the menus · app/menus.ts
301. Files the system hands over open through the Open Recent path · app/system-open.ts registerSystemOpen
302. The shell accepts what Open accepts, as absolute paths · src-tauri/src/main.rs OPENABLE, system_paths
303. Roles: FormChem's own types are Editor, the rest Viewer and Alternate · src-tauri/tauri.conf.json fileAssociations
304. The Linux desktop entry passes files with %U · src-tauri/linux/formchem.desktop
305. The MIME package defines FormChem's types and the chemistry types · src-tauri/linux/ai.nodemode.formchem.xml
306. macOS document icons come through Info.plist · src-tauri/Info.plist, tauri.macos.conf.json
307. Windows document icons come from an NSIS hook · src-tauri/windows/hooks.nsh, tauri.windows.conf.json
308. Home's demo cards fill reserved slots keyed by id · ui/home-demos.ts mountHomeDemos
309. Help > Demos shows Home at the Demos · app/commands-shell.ts demos; ui/home.ts showDemos
310. The browser demos import the window's code through build shims · demos/shared/
311. Picking a template arms the Template tool; anchors come from the structure · ui/template-dialog.ts, canvas/tools/template.ts
312. Glassware has its own gallery; Home finds templates by InChIKey · ui/glassware-dialog.ts, ui/home-templates.ts
313. Bond clicks stop at full valence and flag crowded atoms · canvas/tools/build.ts isFull, valenceRoom, isCrowded
314. The new bond kinds need no format change · canvas/tools/build.ts BOND_KINDS
315. A double-click cycles the order as one undo step · canvas/tools/bond.ts
316. Ring gestures and ring shapes · canvas/tools/ring.ts, build.ts RingSpec.shape, toggleKekule
317. Drawing modes live in localStorage · canvas/tools/modes.ts
318. Drill-down, integral groups, triple-click, pivot and smart guides · canvas/tools/select.ts
319. Nudges reach the selection after a click · canvas/tools/select.ts NUDGE; canvas/a11y/controller.ts
320. Clean Up reports overlaps; flips say what they did · app/canvas-commands.ts
321. Keyboard Shortcuts lists hover keys and conflicts; About lists data sources · ui/help-dialogs.ts
322. Hover panels without imports, the pending tip and the repeat label · canvas/tools/hotkeys.ts
323. Atom and bond properties are dialogs; the element tool reads the last pick · ui/atom-properties.ts, periodic-grid.ts
324. Atom numbers are stored, not derived · canvas/render/atom.ts
325. The abbreviation library is virtualised · ui/abbreviation-dialog.ts
326. Applying a style rescales each fragment about its own centre · app/style-commands.ts applyStyleDraft
327. The style panel shows lengths in the chosen unit · ui/style-dialog.ts
328. Vertical labels, the allene dot and centred labels · canvas/render/label.ts
329. Butt caps, mitre kites and cut ends · canvas/render/bond.ts mitreHalves, wedgeCorner
330. Justified text, the normal override and the formatted editor · canvas/render/text.ts; canvas/text-editor.ts; tools/label.ts
331. The colour picker starts with an emphasis red · ui/colour-picker.ts
332. The grid starts hidden; atoms snap only on request · canvas/grid.ts
333. Page edits are single transactions; auto-grow grows both ways · app/documents.ts; canvas/view.ts pageBox
334. Headers and footers are HTML on the paper, SVG in pictures · ui/page-furniture.ts; app/picture.ts
335. The page strip is keyed by page id · ui/page-strip.ts
336. Undo restores the selection of its step · engine/client.ts setSelectionHooks
337. Table cells edit through the text editor · canvas/table-edit.ts
338. TLC editing uses the renderer's lane layout · canvas/tools/tlc.ts
339. One picture path and FormChem's own encoders · app/picture.ts pictureFile; app/picture-raster.ts
340. Export starts from Preferences every time · ui/export-dialog.ts
341. The Print dialog · app/print.ts
342. Copy adds a molfile flavour · app/clip-system.ts writeClipboard, promoteConnectionTable
343. Conditions follow their arrow · canvas/tools/transform.ts arrowFollowers, keepConditionsCentred
344. Reaction marks come from a registered source · canvas/render/marks-reaction.ts
345. Spectra tables in one fixed table · ui/analysis-spectra.ts
346. Table densities are written with the amount · ui/stoich-panel.ts
347. Found values and the InChIKey row · ui/analysis-panel.ts mountFound; ui/analysis-properties.ts
348. The 3D View: handles, tabs, offscreen renders and the live link · ui/view3d-viewer.ts, view3d-render.ts, view3d-panel.ts
349. Element data and constants are transcribed, with sources · ui/periodic-table-data.ts, constants-dialog.ts
350. Moving many atoms is one op; crossings are swept once · canvas/tools/draft.ts moveAtoms; canvas/render/renderer.ts SWEEP_AT
351. Integration: registrations, menus and keys · app.ts, app/canvas.ts, app/menus.ts, app/commands-shell.ts
352. A dialog that lost focus still hears Escape · ui/dialogs.ts watchStrayKeys
353. The 3D View fills the window · ui/view3d-panel.ts setMax, setSide
354. A panel with nothing bound picks up the first structure · ui/view3d-panel.ts bind
355. A middle press in the 3D View never pastes · app/clipboard.ts middleIn3d

## 1. Dependencies are the template's, nothing more · _v0.1.0 (package.json)

Runtime dependencies are @tauri-apps/api 2.12.1, @xterm/xterm 6.0.0 and @xterm/addon-fit 0.11.0 (the dock terminal in phase 2). Dev dependencies are typescript 7.0.2 and vite 8.3.5. All are pinned exactly as formdeck pins them, so one family upgrade moves every app together. There is no @tauri-apps/cli and no `tauri` script: the build scripts call the CLI themselves, and adding it later means @tauri-apps/cli 2.12.1 plus the script. `npm audit --audit-level=low` reports no vulnerabilities, and package-lock.json carries version 0.1.0 in both fields.

## 2. System fonts first, no web font · _v0.1.0 (styles/tokens.css, index.html)

The font stacks lead with system fonts (-apple-system, SF Pro, then Inter, Segoe UI, system-ui), so no web font is fetched and nothing can swap after first paint. That is why index.html has no font preload links. The cost is that Linux without Inter shows the system face. If the owner wants bundled Inter and JetBrains Mono, add @fontsource/inter 5.3.0 and @fontsource/jetbrains-mono 5.3.0 (both OFL-1.1) with formdeck's fonts.css, and a preload for the two weights used above the fold.

## 3. Seventeen family themes · _v0.1.0 (ui/themes.ts THEMES, index.html PROFILES and LIGHT)

formdeck has 16 profiles; the survey's "17" counted its interface line. To give FormChem the 17 the plan asks for, the 17th is formvis's `nineties` (labelled 90s, light), the next family theme in formvis and formVFX order. It is in `THEMES` and in both tables of the pre-paint script, so choosing it paints right on first frame. The default is `studio` with accent `#f97316`. The shared key `nodemode_ui_settings` is unchanged, and `watchSharedTheme()` follows the storage event, so changing the theme in another Form app restyles this one live.

## 4. One z-index scale and the shell tokens · _v0.1.0 (styles/tokens.css)

The whole formdeck z scale is kept, and `--z-toast: 3000` moved into the scale block so no raw number is left anywhere. formdeck's `--fd-9` to `--fd-18` became `--fc-9` to `--fc-18`, and `--fd-titlebar-h` became `--fc-titlebar-h` (44px). New tokens are `--fc-status-h` (28px; formdeck derived it from a slide token that is dropped), `--fc-handle`, `--fc-sel`, `--fc-guide`, `--fc-pasteboard`, and `--fc-stage-min-w` and `--fc-stage-min-h`, which reserve the canvas size so the stage never grows when the canvas mounts. Slide-only tokens (strip, props, notes, thumb, tabs, options) and the leftover `--cv-*` block are not carried. Density classes are `html.fc-density-compact` and `html.fc-density-comfortable`.

## 5. base.css is split out of tokens.css · _v0.1.0 (styles/base.css)

formdeck keeps the reset and the shared floating-surface rules inside tokens.css. Here tokens.css holds only variables, and base.css holds the reset, body font, `[hidden]`, `.icon`, reduced motion, `#overlay-root` (fixed, at the menu z token, pointer-events none with children auto), `#toast-root`, `.fc-toast` and the glass rule for `.fc-menu, .fc-dd-pop, .fc-flyout, .fc-search-pop, .fc-pop`. The split lets a later stylesheet be checked for raw z-index numbers by looking at one file. Toasts keep formdeck's order, oldest at the bottom.

## 6. The app grid has three rows, the dock adds a fourth later · _v0.1.0 (styles/shell.css, app.ts)

`.fc-app` rows are title bar, workspace and status. The terminal dock agent adds its row the way formdeck's terminal.css does: `:root[data-ft-dock="open"] .fc-app { grid-template-rows: var(--fc-titlebar-h) minmax(0,1fr) var(--ft-dock-h) var(--fc-status-h) }` plus the right-side variant, and mounts with `dock.mount(shell().root, shell().status)`. The workspace is a grid of stage column and panel; the panel has width 0 until the Analysis panel exists, and the stage has a dot grid and a reserved minimum size. `startApp()` is idempotent and returns the mount hosts (`ShellHosts`), so later modules mount into named hosts instead of querying the DOM.

## 7. Title bar layout and native menus · _v0.1.0 (styles/shell.css, index.html)

The title bar grid is brand, menubar, document slot, title tools. `.has-native-menus` hides the menubar and drops to three columns, formdeck's rule. index.html sets that class before first paint unless localStorage `formchem.menusInWindow` is '1' (formdeck's key renamed), so the bar never reflows when the setting is read. The dock reservation also reads `formchem.dock`; formdeck's old `formdeck_dock_*` fallbacks are dropped. The document title input `.fc-doc-title` is mounted hidden, because there is no document yet, and phase 2 shows it with `setHidden`.

## 8. Overlay title bar and drag regions · _v0.1.0 (index.html, app.ts, styles/tokens.css, styles/shell.css)

On macOS under Tauri the title bar is an overlay: the page row is 38px and the traffic lights sit in it. The pre-paint script adds `has-overlay-titlebar` to `<html>` for that case, so the row is never 44px first and 38px after. `--traffic-w` is 0 by default and 64px under that class, and the bar's left padding is `calc(var(--traffic-w) + var(--space-2))`, which gave 72px in the emulated check. Tauri only drags when the pressed element itself carries `data-tauri-drag-region`, so app.ts puts it on `.fc-titlebar`, `.fc-menubar`, `.fc-doc-slot` and `.fc-title-tools` and not on buttons, which stay clickable. A phase 2 module that adds a non-interactive wrapper inside the bar must add the attribute to it too.

## 9. The window key contract · _v0.1.0 (io/window-key.ts)

The window proves itself to the engine with header `X-Formchem-Window-Key`, kept in sessionStorage `formchem-window-key` and read first from the injected global `window.__FORMCHEM_WINDOW_KEY`. `POST /api/window/key` and `POST /api/window/ticket` are formdeck's endpoints. The module patches `window.fetch` for same-origin `/api/*` and `/mcp` so no caller can forget the header. The backend guard and the desktop shell must use exactly these names. `ui-settings.ts` (formdeck's mirror of localStorage to `/api/settings`) is not ported; the Preferences work in phase 2 may want it.

## 10. A generic live client · _v0.1.0 (io/live.ts LiveClient)

formdeck's LiveClient knows decks. This one is generic: the path is `/api/live?ticket=...`, it sends `{t:'hello', kind:'window', name}` on open, records `clientId` from the engine's own hello, and reconnects with backoff from 250ms doubling to 5s. While offline it queues every message except hello, sub, unsub and ping, so a command sent during a reconnect is not lost and a stale subscribe is not replayed twice. `onStatus` calls its handler at once with the current state, so the status bar can show "Connecting to the engine" without a flash of the wrong state.

## 11. The registry is DOM-free · _v0.1.0 (commands/registry.ts)

`CommandRegistry` takes a `KeyLike` instead of a KeyboardEvent and finds macOS through a guarded `navigator` check, so the command line tool or a worker can import it. `register(...defs)` throws on a duplicate id and returns an unregister function. Key combos are written `Mod+,` style: `formatKeys` shows glyphs on macOS and Ctrl+ elsewhere, and `acceleratorOf` turns Mod into CmdOrCtrl for Tauri menus. `catalogue()` is what `api.mirrorCommands` posts to `/api/commands/catalogue` so agents see the same list as the menus.

## 12. app.ts registers no commands · _v0.1.0 (app.ts)

No command is registered in phase 1, so phase 2 never meets a "duplicate command" error. The brand carries `data-cmd="home"` and does nothing until someone registers `home`. Clicks on any `[data-cmd]` inside #app run the command if it exists, and the window keydown calls `commands.dispatch(e)` except while typing without Mod. The shell has a single `startApp()` entry and floating UI goes to `#overlay-root`, a direct child of body, never inside the grid.

## 13. Language storage and the empty locale files · _v0.1.0 (i18n/index.ts, i18n/keys/part00.json, i18n/locales)

The storage key is `formchem_lang` (underscore, as formdeck's `formdeck_lang` was). There are 26 languages: English plus 25 locale folders, each with `part00.json` equal to `{}`. Values are keyed by the index of the English string, as in formdeck, so the translation pass fills the files without touching code. The skip list for `i18n_tool` is formdeck's with the `fc-` prefix; the slide-only classes `.fd-strip-scroll` and `.fd-notes-text` are dropped. `setLanguage(code)` stores and reloads, which avoids a half-translated window.

## 14. The mark is inline and unique per call · _v0.1.0 (ui/brand.ts brandMark)

`brandMark(size, label)` returns inline SVG with class `fc-mark`, and its gradient id is `fc-mark<N>-g`, unique per call. Two marks on one page (title bar and Home, later) would otherwise share an id, and the second would paint with the first's gradient or none when the first is hidden. `PRODUCT_NAME` is 'FormChem'. Icons stay inline `currentColor` SVG in `ui/icons.ts`: the map is formdeck's 210 names, byte for byte, with `icon(name, size)` falling back to `info`. No icon library is used. formvis's caption icons are not in the map; add them if Windows and Linux custom caption buttons are ever built.

## 15. Vite: loopback only, strict ports, one proxy · _v0.1.0 (vite.config.ts)

`server.host` is false, the dev port is 5220 and the preview port 5221, both with `strictPort`, so a busy port is an error and never a silent move to a port the engine's CORS list does not allow. `/api` is proxied to 127.0.0.1:8220 with `ws: true`, which also carries the live socket, and `/mcp` is proxied the same way, formdeck's shape. tsconfig adds `resolveJsonModule` for the locale files and includes vite.config.ts in the check.

## 16. Shell windows are built through chrome() · _v0.1.0 (src-tauri/src/main.rs chrome)

Every app window (main and `doc-N`) goes through one `chrome()` helper: on macOS `TitleBarStyle::Overlay` with `hidden_title(true)`, title "FormChem", minimum size 980x640 (formdeck's MIN_LOGICAL), the reveal background, and an `on_page_load(Finished)` that places the traffic lights. An app-wide `on_window_event` places them again on Resized, Focused, ThemeChanged and ScaleFactorChanged for every window except the splash. Windows and Linux keep native decorations for now. Title changes go through the `set_window_title` command, not `document.title` alone, because AppKit relays the title bar out after a title change and moves the lights. Only parse-checked with rustfmt; no cargo build was run.

## 17. Traffic lights are placed on both axes · _v0.1.0 (src-tauri/src/traffic_lights.rs)

Ported from formvis: left inset 14, row height 38, and the placement is applied again after 120 ms (`SETTLE`). Tao's own `traffic_light_position` is not used, because it sizes the title bar container to the button height plus y and only moves buttons sideways, and it re-applies itself on every draw. This code sizes the container to the whole 38px row and sets each button's origin on both axes, so the lights sit centred in the same row the page draws. It uses objc2-foundation 0.3 for `NSRect`, macOS only.

## 18. The splash stays until the page is ready · _v0.1.0 (src-tauri/src/reveal.rs, frontend/public/splash.html)

The splash stays until the page calls `app_ready` and at least 2.6 seconds have passed since launch, with a 20 second fallback reveal. On macOS and Linux the main window is created visible at alpha 0, because a hidden webview stops animation frames and the page would never reach its first frame. `revealApp()` in `ui/dom.ts` invokes `app_ready` with `{ bg: [r,g,b] | null }` after the first real frame, so the window background matches the theme. The splash page defines `window.formchemSplashDone()`; the shell calls it, then waits 220 ms for the bar to finish. The splash is transparent, 360x200, with corners rounded in Rust on macOS.

## 19. The shell commands that remain · _v0.1.0 (src-tauri/src/main.rs)

Kept from formdeck: `system_fonts` (labels and text annotations may use installed fonts), `open_window` (labels `doc-N`, cascaded 28px), `print_window` and `app_ready`. Dropped: `open_presenter`, `swap_presenter` and `monitor_count`, which exist only for the slide show. Added from formvis: `set_window_title`. Files to open arrive at launch as repeated `?open=<path>` parameters, and later through `window.__formchemOpen(paths)`, retried every 250 ms for 15 seconds until the page defines it; until 0.13.0 no page code read either, and the receiver is `frontend/src/app/system-open.ts` (entry 301). `formchem://window-closed` is emitted with the label on every window Destroyed.

## 20. Loopback only, and the engine handshake · _v0.1.0 (src-tauri/src/engine_start.rs, tauri.conf.json, capabilities)

`loopback_url` and the capability accept only `http://127.0.0.1:*`; formdeck also accepted localhost, but a single spelling is easier to audit. The shell starts the sidecar `formchem-engine` with `FORMCHEM_PORT=0`, `FORMCHEM_PORT_PREFER=8221`, `FORMCHEM_WINDOW_KEY_STDOUT=1` and `FORMCHEM_SHELL_PID`, reads the address `http://127.0.0.1:<port>` and the line `formchem-window-key: <key>` from stdout, and never shows lines containing `window-key` in the failure dialog. Exit code 2 means another engine holds the data folder. The log is `<data>/Logs/formchem-engine.log`. Only `FORMCHEM_DATA_DIR` and `~/formchem` are read; formdeck's legacy folder names are gone, and so is its `#[cfg(test)]` module.

## 21. File associations and the chemical mime types · _v0.1.0 (src-tauri/tauri.conf.json)

`.fchem` is the Editor with mime `application/x-formchem`. `.mol`, `.sdf`, `.rxn`, `.cdxml`, `.cdx` and `.smi` are Viewer, rank Alternate, so FormChem is offered but never takes the default from a dedicated chemistry app. Their mime types are the registered chemical ones: chemical/x-mdl-molfile, chemical/x-mdl-sdfile, chemical/x-mdl-rxnfile, chemical/x-cdxml, chemical/x-cdx and chemical/x-daylight-smiles. The bundle category is Productivity, because no family app uses a science category and the family apps use Productivity, GraphicsAndDesign, Video and Utility; the Linux deb section is `science`. AppImage `bundleMediaFramework` is false and deb and rpm carry no gstreamer recommends, since FormChem plays no media.

## 22. Entitlements, Info.plist and the Flatpak · _v0.1.0 (src-tauri/entitlements.plist, Info.plist, flatpak/)

entitlements.plist has only the two hardened-runtime exceptions the frozen engine needs (formvis's set); formdeck's audio-input and camera entitlements are dropped because FormChem uses neither. Info.plist keeps only `NSSupportsAutomaticGraphicsSwitching`, so the app stays on the integrated GPU, and has no camera, microphone or local network strings. The Flatpak drops `--socket=pulseaudio` (no sound) and keeps `--share=network` and `--filesystem=home`. The metainfo carries one release line, 0.1.0 dated 2026-12-02, and the homepage `https://formai.tools/download/?utm_source=github`. Cargo.lock was made with `cargo generate-lockfile` and resolves tauri 2.12.7, tauri-build 2.7.6, tauri-plugin-updater 2.14.1, tauri-plugin-shell 2.6.0, wry 0.57.4 and objc2-app-kit 0.3.2.

## 23. Icons are drawn from the mark · _v0.1.0 (assets/icon_src/build.py, assets/formchem_mark.svg)

`build.py` renders the mark with cairosvg and writes ICO and PNG with Pillow and its own ICNS writer, as formdeck's build.py does, so no npm registry call is needed. The full rasters are the mark as drawn with its own margin of 4 of 64. The macOS variant crops to the tile, draws it 824px on a 1024px canvas (100px margin, the family's Apple grid margin) with a drop shadow, and builds icon.icns from it; icon.ico (16 to 256) comes from the full mark. formdeck ships no Windows Square logo files, so none are made. cairosvg (LGPL-3.0-or-later) and Pillow (MIT-CMU) are build-time only, used in a throwaway venv, and are never shipped. The `--web` flag also writes the favicon and touch icons into frontend/public; it was not run, so those rasters are not made yet and the manifest points at favicon.svg.

## 24. Menus follow the guide-literal shape · _v0.2.0 (ui/menu.ts, styles/menu.css)

`menu.ts` takes the shape of formvis's menu: `MENU_SHARE`, `MENU_PAD`, `menuCap`, `barFloor` (reads `.fc-menubar`), `openAt` with the bar floor, `openUnder` for bar menus, `openBeside` for submenus and `showMore` for the fade hint. A card is `.fc-menu` holding `.fc-menu-list` and `.fc-menu-more`, exported as `MENU_CARD` so Home or the Export split can build the same card. Every menu is capped at 75 percent of the window, sits below the bar, and shows the "more" pill only while rows remain below the fold. formdeck's hover-aim triangle is kept (`track`, `cameFrom`, `within`, `AIM_MS = 260`) so a pointer can cross to a submenu or slide between bar buttons. formdeck's `openAt(x, y, below)` flag is not used; the bar calls `openUnder(r.left, r.bottom + 4)`. The card's glass comes from base.css's shared `.fc-menu` rule, and `--fc-menu-more` is registered with `@property` so the pill fades without a layout step. Rows carry `data-cmd`; the app's click delegation lives on `#app` and menus live in `#overlay-root`, so a row never runs twice. Labels go through `t()` on refresh, and a language change reloads the window, so there is no relabel pass.

## 25. Menu keyboard and the focused row · _v0.2.0 (ui/menu.ts PopupMenu.nav, MenuBar)

formdeck has no menu keyboard, so it is ported from formvis's MenuBar: F10, Alt alone (focus lands on the first bar button and first letters are underlined through `html.is-menu-mnemonics`), Alt plus a letter (not on macOS), arrows across the bar and through rows, Right or Enter into a submenu, Left or Escape out, Home, End, PageUp, PageDown, Tab to close, and type-ahead. The row logic is `PopupMenu.nav(e)` so the context menu shares it. A focused row is focused with `preventScroll` and then scrolled with `scrollIntoView({ block: 'nearest' })`, which honours the list's `scroll-padding-block-end: min(88px, 40%)` while `has-more` is set, so an arrowed-to row never sits under the fade. End reaches the last row, scrolls the list to its end and drops the hint. The `MenuBar` listens to `commands.onChange` and patches an open menu (`update()`), then rechecks the hint, so rows added after opening do not leave a stale pill.

## 26. The row cache knows which commands exist · _v0.2.0 (ui/menu.ts setItems)

`setItems` keys its row cache on the item list plus which ids are registered (a JSON replacer marks missing ids), so a command registered later shows up instead of being cached away. Missing ids are skipped, empty submenus are dropped, and separators are drawn only between rows (never leading, trailing or doubled). This matters because many ids in the menu list belong to later versions and are not registered until their phase.

## 27. modalOpen looks for visible dialogs only · _v0.2.0 (ui/menu.ts modalOpen)

formdeck asks its dialog module whether a dialog is open; FormChem's menu module asks the DOM instead. The first version matched `[aria-modal="true"]:not([hidden])`, which also matched the dialog frame inside a hidden scrim, so once any dialog, the palette or the extension modal had been built, F10, Alt and the native menu rows were blocked for good. It now counts `dialog[open]` or `[aria-modal="true"]` that has no `[hidden]` ancestor. The dialogs keep their markup, so the check and the markup have to stay in step.

## 28. One shared right-click menu · _v0.2.0 (ui/context-menu.ts, styles/menu.css)

There is one standalone `PopupMenu` with class `is-context`, layered at `--z-context`. `openContextMenu(x, y, items, { keyboard?, onClose? })` returns false and opens nothing when no row resolves. `bindContextMenu(el, build)` handles `contextmenu` and the keyboard route (the ContextMenu key and Shift+F10, which open at the target's corner with the first row focused); returning null from `build` lets the event through. It closes on outside press, blur, resize, Escape and Tab. Home cards and the Export split use it; the stage has no right-click menu until the drawing tools.

## 29. Native menus on macOS and Menus in Window · _v0.2.0 (ui/native-menu.ts, app.ts)

`NativeMenus(commands, getMenus)` is formdeck's port: an app menu named FormChem (About with the copyright and Apache-2.0, Settings bound to `preferences` and Mod+comma, Services, Hide, Hide Others, Show All, Quit), the def's own menus, and a Window menu that merges Minimize, Zoom, Fullscreen, the def's items and Bring All to Front (set with `setAsWindowsMenuForNSApp`). Help is set with `setAsHelpMenuForNSApp` even when empty so macOS adds its search field. `preferences` is dropped from File in the native build (it lives in the app menu), separators are tidied, and `commands.onChange` triggers `refresh`, which rebuilds only when the shape changed. The in-window `MenuBar` is always built: `html.has-native-menus` hides it, and it is the fallback if the native build fails. `wantsNativeMenus()` is Tauri on macOS with the in-window switch off. The switch is localStorage `formchem.menusInWindow`, read by index.html before first paint; `setMenusInWindow` is the one writer, shared by the command and Preferences, and a change applies at the next start. Not run in a real macOS window: no Tauri build exists here.

## 30. The twelve menus are one list · _v0.2.0 (app/menus.ts)

`buildMenus(extensionItems?, recentItems?)` returns the whole `MenuDef[]`: File, Edit, View, Insert, Structure, Reaction, Arrange, Analysis, 3D, Window, Extensions, Help. File and View items are functions so Open Recent and the macOS-only Menus in Window entry are read at each open. Open Recent is the recent ids, a separator and `open-recent`, or only `open-recent` when the list is empty. Extensions falls back to `ext-panel`, `ext-reload`, `ext-manage` when the host gives nothing. Both native and in-window menus read this one list, so they cannot drift.

## 31. The title bar menu bar clips instead of overlapping · _v0.2.0 (styles/shell.css, app.ts)

Found in a browser run: twelve menus need 660 px. At 1280 px the Help button ran under Undo, and at 1000 px Window, Extensions and Help ran under the gear and panel buttons. Under 1440 px `.fc-menu-btn` has 6 px padding and no gap, the brand name hides under 1200 px, and `.fc-menubar` clips and scrolls horizontally with its scrollbar hidden; app.ts turns a vertical wheel over an overflowing bar into a horizontal scroll. All twelve fit at 1280 px (590 of 590); at 1000 and 800 the bar clips and nothing overlaps. No edge fade shows that a menu is clipped.

## 32. Every shell command is registered once, later ones are off · _v0.2.0 (app/commands-shell.ts)

All 106 ids of the command list are registered in one place, with labels as functions that call `t()` so a language switch needs no re-register. Groups are the menu names. Commands that belong to a later version are registered with `enabled: () => false` and a no-op `run`, with `when` and `description` naming the version from the plan (save, save-as and close-document 0.3.0; canvas, arrange, zoom, rulers, duplicate, delete, find, insert-smiles, clean and flips 0.4.0; reaction and insert arrow, shape, table, image 0.5.0; check-structure, abbreviations, stereo and analysis 0.6.0; import, every export, print and copy-as 0.7.0; insert-name 0.9.0; 3D 0.10.0; demos 0.13.0). The version for `find` is a guess, the plan does not place it. Registering them now means the menus, Find a Command, the catalogue and the MCP list show the real shape of the app, and an agent sees "later" instead of an unknown id. `ext-panel`, `ext-reload` and `ext-manage` come from the extensions host's `baseCommands()`, so the shell does not register them twice; `view-terminal` gained `checked` through an optional `terminalOpen` dep.

## 33. Edit commands carry no keys · _v0.2.0 (app/commands-shell.ts)

Undo, redo, cut, copy, paste and select-all have no key bindings in the registry, because `dispatch` calls `preventDefault` for any matching combo, even for a disabled command, and that would kill native Mod+Z, X, C, V and A inside text fields. The menus show the standard accelerators as text instead. Cut and copy are enabled only when a text field has focus and a selection, paste when a field has focus; they run `document.execCommand`, and paste reads `navigator.clipboard.readText()` and inserts with `insertText`, because `execCommand('paste')` is blocked in browsers. Without a field they fall through to the document hooks, which phase 4 fills. Menu rows must not steal focus on pointerdown, or these read as disabled. Keys that are bound: preferences Mod+comma, view-terminal Mod+backtick, claude-code Shift+Mod+backtick, agent-chat Alt+Mod+J, command-palette Shift+Mod+P, help F1, shortcuts Mod+slash, and home Alt+Mod+H.

## 34. Command state outside the registry · _v0.2.0 (app/commands-shell.ts commandStateChanged, ui/titlebar.ts)

The registry's `onChange` fires on register and on key changes only, so state that moves elsewhere (focus, a panel opening, the dock) is announced with `commandStateChanged()`, a document event named `fc:command-state`. commands-shell dispatches it on focusin and focusout; the Analysis panel on toggle. The title bar re-syncs on `onChange`, `onRun`, that event and window focus, batched in a microtask. A module whose `enabled()` depends on outside state should call it too. `open-recent` takes `{ path }` and without one shows Home. `preferences` reads "Settings..." on macOS and "Preferences..." elsewhere, while the title bar gear keeps the tooltip "Settings" everywhere.

## 35. Title bar tools and the Export split button · _v0.2.0 (ui/titlebar.ts, app.ts)

Undo and redo use `.fc-icon-btn`, the rest `.fc-tt-btn`. A button title is rebuilt from the registry: `Label (keys)` and, when disabled, the reason on a second line. A button whose id is not registered stays disabled. `is-on` follows `registry.checked`, and the Analysis button mirrors it in `aria-pressed`. The Export main part runs `export-png`, which is off until 0.7.0, so `.is-half-off` drops the call-to-action glow while the chevron (`export-menu`) stays live. The chevron opens `openContextMenu` under `tools.exportAnchor()` with the six export ids; a click on the chevron within 250 ms of the menu closing does not reopen it, because the outside press closes it first, so the chevron toggles. `setDocTitle(text)` sets the document title value, `document.title` and the Tauri `set_window_title` command, so the traffic lights are re-placed after a title change. When the overlay title bar is on, `.fc-sep` gets the drag attribute; buttons never do.

## 36. Find a Command · _v0.2.0 (ui/command-palette.ts, styles/palette.css)

The palette is a self-contained modal (`.fc-palette-scrim` at `--z-modal`, inside `#overlay-root`) because no shared Dialog existed when it was written; it can move onto `ui/dialogs.ts` later. Every typed word must appear in the label, id, group or `when` text (score 10 and up), otherwise a subsequence match on the label scores under 10. Twelve fixed rows are reused and patched with `setText` and `setClass`, so typing never rebuilds the list, and the list re-filters on `commands.onChange` while open. Disabled rows are dimmed with the reason and do nothing on Enter or click. The palette hides `command-palette` itself and disabled `ext:` commands. It is built hidden at start (`mountPalette`) so the first open has no build step. Escape and a click on the scrim close it and focus returns to where it was. A dedicated `--z-palette` token (1200) was offered but not needed.

## 37. The Analysis panel and the status bar · _v0.2.0 (ui/analysis-panel.ts, ui/status.ts, styles/panel.css)

The `.fc-panel` column animates its width from 0 to `var(--fc-panel-w, 296px)` while `.fc-ap` inside keeps the full width, so its content never reflows and the stage shrinks smoothly. The `is-animated` class is added two frames after mount, so a remembered open state paints open at start with no slide. Closed content is `inert` and hidden from assistive tech. Below 900 px the panel floats over the stage at `--z-rail`. `setAnalysis(values | null)` is how phase 6 fills formula, exact mass, molecular weight, m/z and elemental analysis; null puts the dashes back. The open state is localStorage `formchem.analysisOpen`. The status bar patches `.fc-st-version` to `FormChem <VERSION>` and `.fc-st-engine` from the live socket with `t()` and a title; the idle hint is "Press <palette keys> to find a command" and is recomputed when keys are rebound. `setHint` pins a hint and `flashHint` shows one for 2.4 s. app.ts's old `watchEngine` is gone, because running both would patch the same nodes twice.

## 38. One Dialog base with a focus trap · _v0.2.0 (ui/dialogs.ts, styles/dialogs.css)

`Dialog`, `confirmAction`, `promptName` and `anyDialogOpen` are formdeck's, plus a Tab focus trap (formdeck had none), an `aria-label` from the title, `html.fc-modal-open` while any dialog is open, and `focus({ preventScroll: true })` so a long dialog keeps its top in view. `Dialog.open` re-appends the scrim to `#overlay-root` only while it is hidden, so a dialog opened from another stacks above it and no visible node moves. formdeck's SaveChanges dialog is not ported because there are no documents yet. The shared helpers `copyText`, `segSet`, `segOn`, `copyButtonHtml` and `flashCopied` moved here from formdeck's dialogs-file.ts. dialogs.css holds `.fc-field`, `.fc-input`, `.fc-note`, `.fc-text`, `.fc-badge` and `.fc-kv`; the generic controls formdeck kept in shell.css (`.fc-seg`, `.fc-check`, `.fc-swatch`, `.fc-search`) are scoped under `.fc-dialog` so other modules' rules cannot clash with them.

## 39. Preferences is bound once and patched · _v0.2.0 (ui/prefs/index.ts, sections.ts, store.ts, icons.ts)

The layout and the rail-to-section wire are formdeck's PreferencesDialog with `fc-` classes. The eight sections are General, Interface, Drawing, Chemistry, 3D, Files, Network and Plugins. Section bodies are markup in `sections.ts` with `data-pref` (engine keys), `data-local`, `data-agents`, `data-c` (Claude Code path and folder) and `data-p` (Codex, Cursor and Antigravity paths). The dialog binds them once; `syncPrefs()` patches values in place on open, after every save and when settings reload, and `syncLook()` patches theme, accent, language, density and the menus checkbox on open and when another Form app changes the shared theme. The first open waits up to 400 ms for GET /api/settings so stored values, not defaults, are what first paints. "Check for a new version at start" in Plugins and "Check for updates at start" in Network are two checkboxes on the one key `checkUpdates`. Later phases read keys with `pref(key)` or `loadSettings()` and listen for `PREFS_EVENT` (`formchem:prefs-changed`). Menus in Window shows only on the macOS desktop app, and the Plugins row for Extensions runs `ext-manage` and hides while that command is missing. Drawing style presets are plain labels (1996 journal style, Compact journal style, Presentation, Large print), with no publisher names. The rail icons that did not exist (`pfDrawing`, `pfChemistry`, `pf3d`, `pfNetwork`) were added to icons.ts at integration, and `railIcon()` is now a thin call to `icon()`. Under 1040 px the rail shows icons only; under 640 px the rail and its wire hide. Window-only keys are `formchem.menusInWindow`, `formchem.prefsRailCollapsed` and `formchem.skippedUpdate`.

## 40. Reset All Preferences keeps the shared theme · _v0.2.0 (ui/prefs)

Reset removes localStorage `formchem.*` and `formchem_*`, writes the defaults to the engine and reloads. Unlike formdeck it does not remove `nodemode_ui_settings`, because the theme is shared with the other Form apps, and the dialog text says so. Agent access, the Claude Code path and the program paths are not reset: they are sealed or machine specific, and the window should change them on purpose.

## 41. Help, Shortcuts, What's New, Report an Issue and About · _v0.2.0 (ui/help-dialogs.ts)

Keyboard Shortcuts lists `commands.catalogue()` grouped in menu order (File through Help, then any other group, an empty group as Other); later commands show dimmed. formdeck's key rebinding is not ported, since the brief asks for a list; the registry's `setKeys` and the engine `keys` setting are ready if it is wanted. What's New is a local list (`NEWS_020`) and fetches nothing. Report an Issue opens a new-issue URL on github.com/nodemode-dev/formchem with the person's text, system info and the last 50 session errors (collected by `watchErrors`, also `noteError`) in a code block, cut to about 6000 characters so the URL stays under GitHub's limit; FormChem sends nothing itself. About follows formvis: the mark, "FormChem" and the version, the tagline, the engine line from /api/version (version, Python, RDKit, Indigo, or "Engine offline. Start it with ./formchem boot."), links, Apache-2.0 with the copyright, and a collapsed "Third-party notices" that fetches /api/notices only when opened into a fixed 280 px box so nothing jumps.

## 42. Updates go through two shell commands · _v0.2.0 (ui/updates.ts, src-tauri/src/main.rs, build.rs, capabilities)

The window has no `@tauri-apps/plugin-updater`; `updates.ts` uses formvis's contract, `invoke('check_for_update')` returning `{ status, version, message, notes }` with status current, available, unconfigured or failed, and `invoke('install_update')`. At integration both commands were ported into main.rs (registered in `generate_handler`, `build.rs` APP_COMMANDS and the capability), and both refuse while the updater public key is empty, which is the case until the first release. The shell's own start-up check and its dialog were removed, so the window's `checkUpdatesAtStart` is the only automatic check, and it runs only when the Network switch is on and the window is in Tauri. A manual Help, Check for Updates runs even when the switch is off, because the person asked. Skip this version stores `formchem.skippedUpdate` and keeps the start-up check silent for that version. In a browser the dialog says updates are checked by the desktop app and offers Downloads. The Rust was parse-checked with rustfmt only; no cargo build was run.

## 43. Agents and MCP dialog · _v0.2.0 (ui/agents-dialog.ts)

formdeck's dialog with tabs All at once, Claude Code, Codex, Cursor and Claude Desktop. The MCP URL is `http://127.0.0.1:<port>/mcp`, where the port is `location.port` when the engine serves the window (desktop) and 8220 otherwise, then corrected from `port` in GET /api/capabilities. The install line is `./formchem agents install`, and Claude Desktop uses `./formchem mcp` over stdio. The starter-prompt button is dropped because there is no drawing to describe yet. The seal notice shows when GET /api/settings reports `sealBroken`. The Claude Code status line reads GET /api/agent/claude/status and says the engine did not answer when the route is missing, so that route and its `{ installed, path, version, binNote }` shape must stay.

## 44. Home is an overlay that patches its lists · _v0.2.0 (ui/home.ts, ui/home-cards.ts, styles/home.css)

Home has Start, Recent, Templates, Databases and Trash views, opened from the brand and by Alt+Mod+H, and it is open at start because no document exists. It fetches its own lists: `refresh()` runs on every `open()`, guarded by a sequence number so a slow reply never overwrites a newer one. If the engine is unreachable the empty states show; they start as `is-loading` (same box, transparent text) so nothing jumps. Grids are patched with `patchList` keyed by item id, so the same card node survives a refresh (checked with a probe); Start shows the first 8 recent and databases, the pages show all. Empty-state boxes sit beside the grid so `patchList` never touches them. A card preview is 4:3 because structures are not slide-shaped; a `thumb` URL shows an image swapped with `swapMedia`, otherwise a dashed blank with the kind icon shows. The eight template category chips are toggles shared by Start and Templates with the search box. The hero is FormPortal's `section.family` look: two columns, a dashed line and three washes over the surface. Dropping a file on the hero uses an enter and leave depth counter so child elements do not flicker the glow, only drags carrying Files react, and a drop elsewhere on Home is prevented so the webview never navigates to a file. The nav width is `--fc-home-nav-w` (180 to 420 px, dragging under 120 hides it, arrows on the separator), stored as `formchem.homeNav` and `formchem.homeNavHidden`. Under the macOS overlay title bar the nav gets a 24 px spacer for the lights and the main column a 24 px drag strip. Below 720 px the nav becomes a horizontal strip. The brand stacks "FormChem" over "by nodemode.ai" because one line was cut at 232 px. Icons not in the set (`home`, `molecule`, `flask`, `database`) were moved into icons.ts at integration. Native file drops may be intercepted by Tauri before the webview; if so the shell must forward them to `openFiles`.

## 45. Home does not use data-cmd and stacks above the shell · _v0.2.0 (ui/home.ts, styles/base.css, app.ts)

The Home host is inside `#app`, and app.ts runs any `[data-cmd]` click inside it, so Home buttons use `data-a` and call hooks (`HomeHooks`) instead; the paste button carries `data-run` for `runCommand`. Home sits at `--z-home`, above `#overlay-root`, so dialogs, menus and toasts opened from Home would be hidden. base.css already had formdeck's `body.nm-home` rules; they now key on `body.fc-home-open`, which Home sets while shown, and raise `#overlay-root` and `#toast-root` to `--z-home-modal`. CSS for generic class names (`.fc-chip`, `.fc-badge`, `.fc-card`, the search box) is scoped under `.fc-home`. While Home is shown the document title is FormChem.

## 46. The dock module is vendored whole · _v0.2.0 (frontend/src/dock/, backend/app/services/agent_lookup.py)

`frontend/src/dock/` is formdeck's shared module at 2.2.1, copied byte for byte with `cp`: `MANIFEST.json`, `CONTRACT.md` and 15 module files. All 15 SHA-256 values in the manifest match, and `setup/agents.py sync --check` verifies them. Nothing in it is edited, so a family fix is a re-copy. FormChem's differences live in the adapter, never in the module.

## 47. The dock adapter holds FormChem's words and consent · _v0.2.0 (dock-adapter.ts)

`DOCK_KEY` is `formchem.dock` with no legacy keys, matching the index.html pre-paint script, which reads only that key. `KINDS` are shell, claude, codex, cursor and antigravity. `formchemDock(host, dock)` makes every `DockHost` field optional: the chat pane mounts `ChatPanel`, `layerOpen` looks for a dialog in `#overlay-root` or a non-empty Home host (integration also counts the palette), and `allowed` and `choose` post `agentsAllowed` or `agentsBlocked` to /api/settings, where the engine seals them. `reserveDock()` reserves the dock's grid space before first paint. The second argument returns the Dock so the chat pane can open Claude Code with a resume id. On the window side of consent, `watchConsent()` answers live `tool` messages named `consent` (a `toolResult` with `{allowed, once?}` or an error when withdrawn) and `consentGone`; `outsideAgents.answer()` also sends `consentAnswer`. The window tool dispatcher must skip the name `consent` and not answer it as unknown (see entry 51). Docked terminals sit in a fourth grid row, so the three-row grid of entry 6 became four rows at the bottom and a second column on the right.

## 48. The chat pane · _v0.2.0 (ui/chat-panel.ts, styles/terminal.css)

formdeck's pane with `fc-` names and `t()` throughout. The "From Claude Code..." picker is an inline select in the chat settings, because formdeck's was a deck dialog. Copy prompt and Copy MCP command work without hooks (the port comes from /api/capabilities, falling back to 8220). The conversation id is `general` until documents exist. terminal.css holds the dock grid rows, the chat pane and chat styles together (formdeck kept chat in chat.css), plus scoped `.ft-dock` rules for inputs and notes; formdeck's palette rules were not carried because the palette has its own sheet.

## 49. The extensions host · _v0.2.0 (extensions/host.ts, extensions/host-bridge.ts, styles/extensions.css)

`host-bridge.ts` is formdeck's kit copied byte for byte and never edited. formvis carries a newer revision of the same kit (it rejects pending calls with CANCELLED on a second `host.hello` and limits `broadcast` to frames with a granted `document` permission); if the family moves to it, re-copy it whole. `host.ts` is the class `FormchemExtensions`, a singleton through `mountExtensions(wiring)` and `extensions()`. It does not register `ext-panel`, `ext-reload` and `ext-manage`; it exposes `baseCommands()`, `togglePanel()`, `panelOpen()`, `reload()` and `manage()`, and it registers and unregisters the dynamic `ext:<id>:<command>` ids itself, skipping an id that already exists. `menuItems()` returns the dynamic ids, a separator and the three base ids. The list is polled through GET /api/extensions/stamp (two file times) every 2 s while the window has focus, and the full list is fetched only when the stamp changed. The pane is built once, hidden, appended to the workspace in grid column 3 after the Analysis panel (`.fc-workspace.has-ext-pane` sets three columns), and rows and tabs are patched with `patchList`. A small local `Modal` in `#overlay-root` serves the consent question, `dialog` panels and the downloads-name prompt, so the host does not depend on `ui/dialogs.ts`. `ext.theme` is re-sent on the shared theme event with formdeck's token map. `extensions.css` is imported only by index.html, not by host.ts, or it would load twice. In Tauri, `files.save` calls `invoke('plugin:dialog|save')` directly, because `@tauri-apps/plugin-dialog` is not a dependency; it needs `dialog:allow-save`, which the capability already carries.

## 50. Extension commands, documents and undo · _v0.2.0 (extensions/host.ts)

`document.read` answers `{ product: 'formchem', page: null, writable: false, mode: 'view', what }` and `document.apply` refuses with -32004 and "the document is not writable", as form.md says for a read-only host; the bridge's own -32602 check on `ops` runs first. `app.run` goes through `commands.call(id, args)` and refuses unknown ids, ids starting `ext:` or `ext-`, risky commands, disabled commands and a call that did not run. Arguments are checked against the command's `params` (unknown key, required, type, enum, min and max) and answer -32602; formdeck used a catalogue module FormChem does not have. `wiring.step(label, run)` wraps a mutating command run by an extension so phase 3 can make each change one undo step; without it the command just runs. `emit` sends `document.changed`, `selection.changed` and `document.opened` (the first two debounced 120 ms), and nothing calls it until documents exist.

## 51. The window answers engine tool calls · _v0.2.0 (app/window-tools.ts, app/catalogue.ts, app/handoffs.ts)

`answerWindowTools(registry, live)` answers `{t:'tool'}` messages: `run_command` through `commands.call`, the extension tools through `extensions().agent`, nothing for the name `consent`, and a refusal for a call past its `until`. `mirrorCatalogue` posts the catalogue to the engine 600 ms after registration and after every registry change, again on reconnect and every 2 minutes, with `missing` listing menu ids that are not registered; the integration run mirrored 110 commands in 12 groups with none missing. `showHandoffs` shows an agent's handoff as a toast and a 6 s status hint (`<agent> is ready for you: <note>`), asks `{t:'handoffs'}` on every connect, shows up to 3 stored ones and dedupes by agent, state, time and note, so a note posted while no window was open still appears.

## 52. What a command does when there is nothing to act on · _v0.2.0 (app.ts)

There are no documents in 0.2.0, so: `new-document` closes Home and shows the empty editor; `open` picks files with a browser file input and toasts "Opening drawings arrives in 0.3.0 with documents"; `open-recent` with a path, Home file drops and recent cards toast the same. `new-window` uses Tauri `open_window` or `window.open`, `close-window` closes the Tauri window or calls `window.close()`, and `next-window` cycles Tauri windows (a toast in a browser). `show-grid` toggles `.fc-stage.is-gridless` and stores `formchem.showGrid`. Open Recent: app.ts registers `recent:<id>` for the first 10 library items whenever Home reports a new library, and rebuilds the native menus. The Home card menu registers `home-card-open` (off until 0.3.0) and `home-card-forget` ("Remove from Recent") only while the menu is open and unregisters them a tick after it closes, because the menu closes before it runs the row; this keeps them out of the palette.

## 53. Start-up order in app.ts · _v0.2.0 (app.ts startApp)

The order is: `watchErrors`, theme, shell hosts, click and key delegation, grid state, `reserveDock` and the Dock (mounted before the status bar; `layerOpen` is a dialog, the palette or Home), the extensions host and its base commands, `registerShellCommands`, the title bar tools, the Analysis panel, the status bar, the palette, the menus (in-window bar always, native menus when wanted), Home opened, window tools, the catalogue mirror, handoffs, `live.connect`, `revealApp`, and finally `checkUpdatesAtStart` in a timeout after the reveal. Commands are registered before the menus are built so rows resolve, and the reveal comes last so the window is never shown half built. In the integration run at 4x CPU and 1280x720 the body was app-ready 824 ms after load, the status read "Engine ready" at 900 ms, and no console errors appeared.

## 54. Stylesheet order, tokens and icons added in phase 2 · _v0.2.0 (index.html, styles/tokens.css, ui/icons.ts)

index.html loads tokens, base, shell, menu, dialogs, prefs, home, titlebar, palette, panel, extensions, light-mode, scrollbars, responsive, dock-tokens, dock/dock.css and terminal, in that order. menu.css comes before responsive.css so the coarse-pointer row height still wins, and the dock sheets come after responsive.css as in formdeck. Tokens added: `--fc-panel-w: 296px` and `--fc-ext-w: 340px`; no new z-index layer was needed (the palette uses `--z-modal`, Home uses the existing `--z-home` and `--z-home-modal`). shell.css lost its duplicate `.has-native-menus .fc-menubar` rule, since menu.css keeps it. Icons added to icons.ts: home, molecule, flask, database, pfDrawing, pfChemistry, pf3d and pfNetwork. No new dependency came in with phase 2; package.json and Cargo.lock are unchanged, so the notices file did not change either. NOTICE.md gained rows for the Form Extension Contract kit, the dock module 2.2.1 and the agent program finder 1.1.0.

## 55. 509 new strings in part01.json · _v0.2.0 (i18n/keys/part01.json, setup/i18n_tool.py)

Every phase 2 string goes through `t()`, and 509 new English strings live in `i18n/keys/part01.json`. The other 25 languages are not translated yet: `./formchem i18n check` reports only missing translations (13025 gaps) and exits 1 for that reason alone. Brand and program names (FormChem, Codex, Cursor, Antigravity, file paths, code) carry `translate="no"` or stay untranslated. The scanner change that kept junk keys out of the list is in the backend log.

## 56. model.ts and ops.ts are the window half of the format contract · _v0.3.0 (engine/model.ts, engine/ops.ts)

The decisions behind the shape (objects in one map keyed by id, ops that carry their own inversion, derived data never in the file, the root keys ops refuse) are in docs/FORMAT.md and backend entries 35 to 38; this entry is only what is different in the window. The TypeScript ops are pure: they copy the path they change and share the rest, so the old document is untouched and the renderer can find what changed by comparing references. Documents are therefore immutable in the window. Engine-originated transactions are applied with `applyTransaction(doc, tx, { validate: false })` because the engine already validated them; local ones are made with `makeTransaction` and validated before they are sent. `touched(ops)` reports per object whether it changed whole, by atom ids or by bond ids, and it is the renderer's patch list. Validation error strings are identical to the engine's. Arimo stands in for Arial and Helvetica, Tinos for Times, so the bundled fonts had to include Tinos.

## 57. The client keeps a confirmed document and a current one · _v0.3.0 (engine/client.ts)

`EngineDocumentClient` holds `confirmed` (the engine's state at `rev`) and `current`, which is confirmed plus the person's pending local transactions. A local edit shows at once and is sent on the live socket (REST when the socket is down). When the echo or the ack arrives, the pending ops are applied to `confirmed` and `current` keeps its object identity if nothing interleaved, so the renderer sees no change at all and nothing flashes. A remote transaction while edits are pending re-stacks them on the new confirmed document and emits one synthetic `tx` whose ops are the inverse of the old pending, the remote ops and the re-normalised pending, so `touched()` on it names every path to patch. Pending changes that no longer apply are dropped with a `rejected` event. `commit()` clears the preview, because the gesture's commit replaces it. The window always goes through the session and never builds an `EngineDocumentClient` itself.

## 58. Arrivals are applied in revision order · _v0.3.0 (engine/client.ts)

The `tx` broadcast, `txAck`, REST answers and undo or redo responses all go into slots keyed by revision and are applied strictly in order, so an ack that overtakes an earlier remote transaction waits for it. A transaction that changes nothing is acked at the current revision and not broadcast, so an ack at or below the reached revision just drops the pending change. A window skips a `tx` whose `client` is its own id. REST posts are chained in commit order, and undo, redo, save and close first wait (at most 3 seconds) for pending changes to settle, so the engine's history order is what the person saw. `canUndo` is also true while a local change is pending.

## 59. Rejects, gaps and reconnects · _v0.3.0 (engine/client.ts resync)

A `txReject` of the newest pending edit applies its inverse (a `tx` event with ops and inverse swapped, `local: true`) and then `rejected`; an older one re-stacks. A revision missing for 1.5 seconds, or the socket reopening after a close, calls `resync()`: it fetches the snapshot, drops pending changes the engine already acknowledged, resends those it cannot have seen (revision unchanged, or set-only transactions whose values are not in the snapshot) and reports the rest as `rejected` with "connection dropped". Transactions with ins, del or move after a reconnect with a changed revision are not resent, because the engine does not dedupe by transaction id and a second application could change the document twice. The fake-socket checks passed; the reconnect path was not run against a real engine.

## 60. Derived data is adopted only at its revision · _v0.3.0 (engine/client.ts)

A derived message older than `rev` is ignored, a newer one is held (up to 8 revisions) and adopted when that revision arrives, and an equal one replaces `derived` and emits. `chem/valence.hydrogenCount` and `chem/formula` trust whatever `derived` they are given, so callers pass it only when `derived.rev === client.rev`. This is what keeps a pending edit from showing the previous structure's hydrogens or formula. `derivedFor(fid)` gives one fragment's cache.

## 61. The session owns the open documents · _v0.3.0 (engine/session.ts)

`session.create()`, `open(path)`, `attach(id)`, `activate(id)` and `close(id)` are the only way the window opens documents; `onActive(fn)` fires at once with the current value, so a late subscriber (the canvas, the Analysis panel) needs no special first call. A live `closed` message drops the document, disposes its client and activates the most recently used other one. `opened` and `saved` refresh the recent list through `GET /api/library/recent`, debounced 250 ms, so File > Open Recent follows saves made in any window. New and Open return the document info without the document, so the session follows with a GET.

## 62. The window computes what it draws without the engine · _v0.3.0 (chem/)

Plan revision: no WebAssembly RDKit this turn. The window has plain TypeScript for what it must draw at once, on every pointer move, with no round trip: implicit hydrogens from a default valence table, ring perception for double bond placement, and label text and sides. The engine's RDKit service stays the authority for everything else (valence errors, aromaticity, identifiers, masses, layout, parsing), and its answer replaces the window's guess when it arrives. The folder is DOM-free and `graph.ts` caches the adjacency per fragment object in a WeakMap, so an edit that creates a new fragment object is the only thing that invalidates it. The i18n scanner skips `frontend/src/engine` and `frontend/src/chem`, since they never call `t()` and the scan had made 180 junk keys out of element symbols, font names and validation messages.

## 63. Hydrogens are the smallest allowed valence · _v0.3.0 (chem/valence.ts)

An atom gets the smallest allowed valence at or above (bond orders plus radical electrons), and the hydrogens are the difference. Aromatic bonds count n + 1 for n aromatic bonds (one of them is the double), or n when the atom already has a double bond; that is the spec's "1.5 rounded per perception" for two and three aromatic bonds. A pyrrole type [nH] therefore needs `hydrogens: 1`, and the engine's answer replaces the guess anyway. String orders (dative, zero, hydrogen, ionic) count 0. Hypervalent allowances (N 5, Cl 3, 5, 7, Br 3, 5) are accepted with `hypervalent: true` and no hydrogens; above them `error: true`.

## 64. Charges shift valence within the period · _v0.3.0 (chem/elements.ts valenceRule, chem/valence.ts)

Charge shifting is isoelectronic: for the p block, group minus charge picks the neighbour's allowed list (N+ like C, O- like F, S+ like P, B- like C); the s block drops by |charge|; d and f block elements get no implicit hydrogens and no errors (`allowed: null`), the same choice the engine makes for metals. The engine's list and the window's list must agree, or a label would change when the derived cache arrives.

## 65. Which carbons show a label, and which side the text reads from · _v0.3.0 (chem/valence.ts, chem/label-text.ts)

A carbon shows its label for: show carbon set to always, a typed label, a query, an isotope, a radical, a charge (option `chargedCarbon`, default true; the spec makes it a style option), no bonds (CH4), two bonds collinear within 10 degrees, and terminal methyls when `terminal_carbon` is `ch3` or `me`. The label reverses (HO, H2N) when every neighbour is more than 0.1 bond lengths to the right; an isolated O, S, Se, Te or halogen also reads hydride first (H2O, HCl), which is my own choice because the spec says nothing about isolated atoms. Typed labels reverse by tokens (CO2Me to MeO2C, NHBoc to BocHN) and a single token such as Boc stays; a label with an isotope prefix is never reversed. A trailing charge in a typed label takes one digit as the magnitude only when the rest is a single element (Fe2+) or the digit follows another digit (SO42-); otherwise the digit is a subscript (SO3-). The charge text is ASCII `-`; the renderer may draw a true minus.

## 66. Rings are an exact minimum cycle basis · _v0.3.0 (chem/rings.ts)

Horton candidates (a BFS tree per root, an edge, disjoint paths) over the ring core (degree one atoms pruned), sorted by size, then GF(2) elimination on bond bitsets until the cyclomatic number is reached. That is exact for fused, bridged and cage systems of any size: cubane gives five four-rings and norbornane two five-rings. The result is cached per fragment object. A simpler shortest-path-per-bond search was enough for the renderer's own copy (see the renderer entries), but this one is what the window's chemistry uses.

## 67. Where the second line of a double bond goes · _v0.3.0 (chem/rings.ts doubleBondSide)

An explicit `double` position wins. Ring bonds go toward the centroid of the ring with the most double bonds, then the smaller ring, then the nearer centroid. A chain bond with either end terminal is centred; a bond whose two ends are both labelled (non-carbon, or a labelled carbon, overridable) is centred; otherwise the side with more substituents, ties to the first substituent's side. Order 1.5 gets a side too, for its dashed inner line. Left and right are as seen walking from `a` to `b` on screen (y down), and `sideNormal(a, b, side)` gives the unit offset. Checked on benzene, naphthalene (Kekule and aromatic), cyclohexene, acetic acid and trans-2-butene: every ring double falls inside its ring.

## 68. The quick formula and the element palette · _v0.3.0 (chem/formula.ts, chem/elements.ts)

`quickFormula` is a Hill formula (C, H, then alphabetical; alphabetical with no carbon) that counts isotopes under their element, skips `*` and `R#`, and counts superatoms through their expansion with the external bonds attached to the `attach` atoms. It is shown dimmed in the status bar until the engine's formula for the same revision arrives, so the bar is never empty and never wrong for long. The element palette is our own: two shades per element (light page, dark canvas), carbon returns null so it takes the text colour, and unlisted metals, noble gases and others fall back to three category colours.

## 69. DocumentActions is the one place documents are opened, saved and closed · _v0.3.0 (app/documents.ts, app/commands-shell.ts, ui/home.ts)

Home's New drawing, Open file, recent cards, the card menu, the hero drop and Paste SMILES, and the File menu all call `DocumentActions`: new, open by path, open by the Tauri dialog or a browser file input (an upload), save, Save As (Tauri save dialog with a `.fchem` filter; in a browser, a name prompt then a save by name), Save a Copy, close, undo, redo and insert SMILES. Having one place means a person cannot reach a different behaviour through a different door. It follows `session.onActive`: Home hides when a drawing becomes active and shows again when the last one closes (not at start), the title and dirty mark follow, `commandStateChanged()` runs on every document event, and the Analysis panel is fed. Save, Save As, Save a Copy and Close are enabled only while a drawing is open ("Open or create a drawing first" otherwise); Insert SMILES is always enabled. A close that is cancelled from the save question keeps the drawing open. `session.onRecent` refreshes Home's library, because a drawing saved while Home was closed was missing from File > Open Recent (0 rows before the fix, 1 after).

## 70. Saving with a name renames the drawing · _v0.3.0 (app/documents.ts)

A save that carries a name first commits one "Rename Drawing" transaction, so the title, the window title and the file name always agree. In a browser there is no file path to choose, so the name is the whole Save As. A drawing that has a saved path saves silently on the next Ctrl+S.

## 71. Insert SMILES is one transaction, placed on the page · _v0.3.0 (app/documents.ts insertSmiles)

The window asks the engine to parse (`POST /api/chem/parse`, at the drawing's style bond length) and refuses with the parser's own warning when nothing came back, and only after a successful parse is a drawing created (so Paste SMILES never leaves an empty one behind). Then one transaction, "Insert Structure from SMILES": `set objects[fid]` plus `ins pages[{id}].order` for each fragment, with all fragments shifted together so their joint box is centred on the page (its size, or `pageSizeFor()` for auto). One transaction means one undo step. From 0.4.0 the placement uses the visible centre of the view instead (see the wiring entries).

## 72. Save changes has three answers · _v0.3.0 (ui/dialogs.ts askSaveChanges)

`confirmAction` can give only two answers, and closing a dirty drawing needs three, so `askSaveChanges(name)` returns `save`, `discard` or `cancel` (Save, Don't Save, Cancel). It reuses the one Dialog base with its focus trap.

## 73. The title bar shows the drawing, its dirty mark and a rename field · _v0.3.0 (ui/titlebar.ts setDocTitle, styles/titlebar.css)

`setDocTitle(text, dirty)` sets `.fc-doc-slot.is-dirty`, which shows an accent dot; the space is reserved with a transparent `::after`, so there is no jump when the mark appears. The window title is `* Name - FormChem`. Renaming in the field commits one "Rename Drawing" transaction on Enter or blur, and Escape restores the old name; the field is never overwritten while it has focus. Process note: the two dirty-dot rules at the end of titlebar.css were appended with a shell heredoc and not with the Edit tool (commit 5861f92); the content is what an Edit would have written.

## 74. The Analysis panel reads the derived cache · _v0.3.0 (ui/analysis-panel.ts, ui/status.ts, app.ts)

`setAnalysisSource(client | null)`, `setAnalysisScope(fragmentIds | null)` and `refreshAnalysis()`. A null scope means the first page, with group children included. Values are patched with `setText` in a microtask after a tx, reset or derived event, never rebuilt. The derived cache must match `client.rev` and cover every fragment in scope; otherwise only the status bar shows the quick formula, dimmed (`setStatusFormula(text, pending)` fills `.fc-st-formula`, hidden when empty). One fragment shows its derived formula, mass (2 decimals), exact mass (4), m/z when charged, and elemental analysis. Several fragments sum the masses, take the formula from `documentCounts` with the derived hydrogens, weight the analysis by mass and compute m/z as summed exact mass over |total charge|. Measured: panel formula C9H8O4 and mass 180.16 within 0.07 to 0.107 s of inserting aspirin, and back to dashes within 0.04 s of an undo. `elemental_analysis` is read from the derived cache (backend entry 59).

## 75. Edit commands leave text fields alone · _v0.3.0 (app/commands-shell.ts FIELD_NATIVE, app.ts)

Undo (Mod+Z), redo (Shift+Mod+Z and Mod+Y), cut, copy, paste and select all are in `FIELD_NATIVE`: the window's keydown handler does not dispatch them while a text field has focus, because the registry's dispatch would call `preventDefault` and break the browser's own field undo and clipboard. Run from a menu with a field focused, undo and redo call `execCommand` on the field. Checked in the title field: typing then Ctrl+Z undid the typing only. Not checked: native menu accelerators in the Tauri shell.

## 76. Extensions read and change the active drawing · _v0.3.0 (extensions/host.ts)

The host is wired with `document: () => session.active`. `document.read` supports `all` (document plus derived when fresh), `page`, `selection` (empty lists until the canvas exists) and `json`; the head carries id, title, rev, dirty, path, page, `writable: true`, mode `edit`, format and format_version. `document.apply` has to fit the vendored bridge, which insists on `{command, args}`: `command` is `set`, `ins`, `del` or `move` with the op's fields in `args`, or `op` carries the whole op; the result is committed as one transaction with the given label, and a validation refusal is error -32004 with the first message. `document.opened` and `document.changed` carry `{id, title, rev, dirty}`. Undo grouping for mutating `app.run` commands is not wired: a mutating command already commits one transaction per run. Not run: any real extension.

## 77. The renderer patches keyed nodes and never rebuilds · _v0.4.0 (canvas/render/renderer.ts, canvas/render/svg.ts)

The renderer is SVG and updates by diffing records by reference, which works because ops are pure with structural sharing. Per fragment it finds the changed atoms and bonds (scanning a map only when its reference changed), marks changed atoms plus their neighbours for label layout, marks the bonds incident to them and the bonds of rings through them for geometry, and re-perceives rings only when a bond's ends change. Each atom, bond, ring circle, text object and overlay mark is a keyed `<g>` holding a list of NodeSpecs; a node is touched only when its spec JSON differs from the last one, and then `patchChildren` changes its attributes one by one. There is no `innerHTML` anywhere. Style changes, font epoch changes (fonts finished loading) and object colour changes re-lay out the whole fragment but still patch only the nodes that differ. Measured with 300 atoms and 300 bonds (765 nodes): first update 16 to 39 ms, a one-atom move median 0.2 to 0.6 ms with 5 DOM mutation records and 3 patched nodes, and a preview update 1.3 to 2.3 ms; with the CPU slowed four times the move median stayed under 3.4 ms. Preview ops are applied with `applyOps` and drawn in the normal layers, and the preview layer outlines what they touch; a preview that fails to apply is ignored. The root group carries ONE transform, `translate(x y) scale(zoom)`, and the layers are page, bonds, atoms, text, selection, hover, warnings and preview (a `stereo` layer joined in the wiring step).

## 78. The renderer has its own implicit hydrogens and ring perception · _v0.4.0 (canvas/render/valence.ts, canvas/render/rings.ts)

The renderer was written beside the window chemistry and keeps its own small copies, so it can run in a harness with nothing else loaded. Valence.ts is a local table (charge shifts N+ 4, O- 1, C+ and C- 3, B- 4; radicals subtract) used unless the engine's `implicit_h` arrived for the fragment currently drawn; after the next edit the dirty atoms fall back to the table until the engine answers. Rings.ts takes, for each bond whose ends both have two or more neighbours, the shortest path between its ends avoiding that bond (BFS, at most 24), unique by atom set. Fused systems give every smallest ring and a fusion bond belongs to both. This is cheaper than the exact basis in `chem/rings.ts`; the two were not compared beyond the harness structures (benzene, naphthalene, aspirin, caffeine), so there are now two ring perceptions to keep in step. Ring adjacency is keyed by bond id, so a bond edit does not rebuild unrelated rings.

## 79. Bond ends clip against label glyphs, caps are round · _v0.4.0 (canvas/render/bond.ts, canvas/render/label.ts)

Bond ends clip against each glyph box of the label (the pieces, not their union), inflated by the margin width. Caps are round everywhere and the line is pulled back half a line width at a label, in place of true mitre joins: the per-bond node model cannot mitre across nodes, and a bond is one keyed node so that moving one atom touches only the incident bonds. The cost is visible only at very high zoom on sharp angles. `labelBox(frag, atom)` returns the unexpanded label rectangle in page points (null for an unlabelled atom) and is what the view's hit testing uses.

## 80. Stereo, dashed, dative and aromatic bond drawing · _v0.4.0 (canvas/render/bond.ts)

Wedge: point at `a`, wide end 1.5 times the bold width, the corners extended to meet adjacent bonds at an unlabelled wide end, and both corners kept outside the label at a labelled wide end. Hash: perpendicular strokes at hash spacing from the wide end, at least 3, with length growing from the line width. Hollow: an outlined triangle. Wavy: quadratic half waves, 4 periods per bond length, amplitude 1.5 times the line width. Bold is a bold-width bar; dashed uses dash and gap of 0.6 times the hash spacing; plain hashed is constant bold-width strokes. Dative: a shaft plus a notched head (6 and 2.5 times the line width, floors 3 and 1.2 pt). Zero, hydrogen and ionic bonds are dotted, `either` is a crossed double and quadruple is four lines. An aromatic 1.5 bond is a dashed inner line placed like a double, or a circle when `aromatic_circle` is set and every bond of a ring of five or more is 1.5 (radius the inradius minus 1.5 times the spacing, floor 40 percent). The double bond side rule is the same as `chem/rings.ts` (entry 67) with the inner line ending on the bisector of the adjacent bond, shortened by the spacing when there is none, or clipped to the label.

## 81. Bond crossings and the hairline floor · _v0.4.0 (canvas/render/bond.ts, styles/canvas.css)

Where two bonds cross, the lower one (by `z`, then id) is cut by the margin width plus half the upper bond's drawn width (spec 8.7). Crossing sets are incremental per fragment: a sweep on a full redraw and one bond against all the others on an edit. Bond strokes carry class `fc-ln` and `stroke-width: max(var(--fc-lw), 1px / var(--fc-zoom))`, so at a low zoom a 0.6 pt line never disappears; the true width stays in the `stroke-width` attribute so export still gets it. `setViewport` sets `--fc-zoom` (zoom times devicePixelRatio) on the svg.

## 82. Atom labels, charges, lone pairs and map numbers · _v0.4.0 (canvas/render/label.ts, canvas/render/atom.ts)

The attachment symbol is centred on the atom with the middle of its cap height on the atom's y. Reversal and typed label tokens follow the window chemistry (entry 65), with isotope as leading digits, subscripts for trailing digits and a trailing `n+` or `n-` as the charge. An isolated carbon shows CH4 (13CH4 with an isotope); a collinear two-bond carbon shows C. The charge superscript follows the H count; if a bond would pass through it (nitro N+) or the person dragged it (`charge_angle`), it moves into the largest free angular gap outside the label. A charge on a labelled atom whose label is typed text (`SO3-`) keeps the typed position. Charge marks on unlabelled atoms sit at 0.4 bond lengths, lone pairs at 0.33 (or just outside a label) with dot diameter 1.2 and separation 1.5, and map numbers are 70 percent size in the largest remaining gap. Not drawn yet: vertical labels (option off by default), allene dot style, query bond tags, reacting centre marks, abbreviation expansions, arrows, plus signs, brackets, shapes and the other 0.5.0 object kinds.

## 83. Text objects are one text element with placed tspans · _v0.4.0 (canvas/render/text.ts)

One `<text>` per object with absolutely positioned tspans (no accumulated `dy`, so a single run never moves another), wrapping at word boundaries when `w` is set, alignment left, centre or right (`j` justified is drawn left for now), `formula` runs subscripting digits after a letter or a closing bracket, sub and sup at 75 percent with shifts of -25 and +40 percent, and rotation about the box centre. Measuring goes through one cached canvas text measurer, reset when fonts finish loading. `objectBox(id)` is an optional renderer method the view uses for text bounds.

## 84. Arimo and Tinos are bundled, under the OFL · _v0.4.0 (public/fonts, styles/canvas.css)

Labels and export use Arimo (standing in for Arial) and Tinos (for Times) so output measures the same on every OS; `canvas.css` declares the @font-face rules with `font-display: block`, so text never flashes in a fallback face. The brief and the first FORMAT.md said Apache-2.0, but google/fonts moved both families from `apache/` to `ofl/` (SIL Open Font License 1.1) in April 2026. OFL allows bundling in software if the licence and copyright stay with the files; both licence texts sit beside the fonts, and NOTICE.md has a row for each. Files: Arimo as two variable fonts (upright and italic, weight 400 to 700) and Tinos in four static files, about 3.3 MB, TTF and not converted to woff2. Tinos has no licence file in google/fonts, so its text was written from the same OFL with the copyright line from its METADATA.pb.

## 85. One gesture is one commit, built on a Draft · _v0.4.0 (canvas/tools/draft.ts, canvas/tools/common.ts)

Every tool builds a `Draft` from `ctx.client.doc`: a working copy that applies each op as it is added, so later ops in the same gesture see earlier ones (a new atom, then a bond to it). While dragging the tool previews `draft.ops`, and on pointer up it makes one `client.commit`, so a gesture is one undo step. Ops are sent un-normalised because commit normalises them. Escape during a drag clears the preview and commits nothing. New objects go to the page the context names (`ctx.page()`, added to the contract at wiring), falling back to the page holding the hovered or selected objects, then the first page. The chain count note and the marquee are preview-only objects (`o_preview_note`, `o_preview_marquee`) and are never committed.

## 86. Hover keys win, and two letters make an element · _v0.4.0 (canvas/tools/hotkeys.ts)

The canvas offers a key to `tool.key(ctx, e, hover)` first; only when that returns false and nothing is hovered do the rail's tool keys switch tools (V, B, R and so on). So O over an atom sets oxygen and O over empty canvas does nothing special. The first letter of an element commits at once with `coalesce: "label:[atom id]"`; a second letter within 600 ms that forms a symbol commits again with the same key, so the engine merges both into one undo step (N then A gives Na). A second letter that does not form a symbol is a new command: N, wait, A gives the any-atom query, as the spec's acceptance asks. Charge keys use the same coalesce key. Shift plus a digit is read from `KeyboardEvent.code` (`Digit3` to `Digit8`) because `key` is `#` or `$` on some layouts, and letters read `code` first so dead-key layouts still work. Not bound because they need UI owned elsewhere: atom number display (`'`), properties panels (`/`) and the abbreviation picker (`=`). The full key table is in HOVER_KEY_MAP and in the canvas skill's hover-keys reference.

## 87. Bond growth, snapping and order cycling · _v0.4.0 (canvas/tools/bond.ts, canvas/tools/build.ts)

A click on empty canvas makes a two-atom bond at 30 degrees (spec 4.2.1). A click on an atom grows a bond in the best direction: no neighbours 30 degrees; one neighbour the chain angle (120) on the trans side of that neighbour's other neighbour, else upward; collinear after a triple bond, or for a double next to a double (allene); two or more neighbours the bisector of the largest gap, so ring atoms point outward. Dragging snaps to 15 degree page steps from a lone atom and to 30 degree steps relative to the first neighbour bond otherwise, preferring the ideal direction within 15 degrees; Alt is free. Dropping on an atom joins it (merging fragments when they differ), dropping on an already bonded atom raises the order by one up to triple, and a new end within 0.25 bond lengths of an atom of the same fragment closes onto it. Clicking a bond cycles single, double, triple (a styled bond becomes plain single); the double tool on a double cycles the second line auto, right, left, centre; wedge or hash on the same stereo swaps `a` and `b`. Growth is refused at 6 neighbours, with no valence check: the chemistry belongs to the engine, which warns.

## 88. Rings and chains · _v0.4.0 (canvas/tools/ring.ts, canvas/tools/chain.ts, canvas/tools/build.ts)

A ring on empty space is centred on the click with a flat bottom edge, for even and odd sizes (spec 7.1). On an atom it is spiro; Alt-click attaches it through a new bond; on a bond it is fused on the side with fewer atoms within 2.5 bond lengths (ties go up), or toward the pointer when dragged. Ring vertices within 0.25 bond lengths of an existing atom reuse it. Benzene gets Kekule doubles placed greedily from the edge after a shared bond, so fused rings stay Kekule (naphthalene: 10 atoms, 11 bonds, 5 doubles, every atom in exactly one double); Ctrl or Cmd-click places aromatic 1.5 bonds instead. The chain tool snaps its axis to 15 degrees (Alt free), puts bonds at plus and minus (180 minus the chain angle) over 2 to the axis, takes the count from projected travel over (L cos 30) rounded, and takes the phase from the pointer's side of the axis; digits typed during the drag fix the count (last two digits), shown by the preview note. Hover digit chains never merge into nearby atoms, because they promise exactly n atoms, while bond tool growth does.

## 89. Labels are interpreted, not parsed · _v0.4.0 (canvas/tools/edit.ts interpretLabel, canvas/tools/label.ts)

`interpretLabel` reads a bare symbol (case-normalised, with optional isotope prefix and charge suffix), a charge alone (`+`, `2-`), D and T, and `XHn` forms (which set `hydrogens` and keep the label); any other text is stored as the label with the first element as `element`, or `*`. Full abbreviation parsing waits for the 0.6.0 expansions, and the engine already expands known labels (backend entry 46), so a typed `OTs` is drawn as typed and measured correctly. Generic and query hover keys: R sets `*` with `generic: "R"`; A, Q, X and M set `*` with `query.generic` and the letter as label; D sets H with isotope 2 and label D.

## 90. Deleting, moving, flipping and nudging · _v0.4.0 (canvas/tools/edit.ts, select.ts, transform.ts)

Deleting an atom deletes its bonds in the same transaction; deleting a bond also deletes bare carbons left with no bonds; an emptied fragment leaves the page order, and so does an emptied group. In the select tool, Delete with a selection deletes the selection, else the hovered atom or bond. Dragging one atom moves just that atom (Shift with one neighbour rotates it about the neighbour in 15 degree steps, Alt free) and merges it into an atom it lands on within 0.25 bond lengths; otherwise Shift constrains to horizontal or vertical, and Ctrl or Cmd-drag duplicates. Flip inverts wedges (wedge to hash and back) by default so the stereochemistry is kept (spec 10.3), `{ keepWedges: true }` mirrors the molecule, labels stay upright and arrows negate `bend`. Nudge is 1 pt, 10 pt with Shift and 0.1 pt with Alt, which follows this turn's brief; spec section 3 has Alt as 10 and Shift as 0.1. The constants are `NUDGE` in select.ts, and nudges carry `coalesce: "nudge"` so held keys are one undo step. Double click (select a fragment) is detected as two downs within 400 ms and 8 px because the tool contract has no dblclick.

## 91. The view owns the viewport, the paper and the keys · _v0.4.0 (canvas/view.ts, styles/canvas-view.css)

`CanvasView` draws the page paper (an HTML div behind the SVG, with the grid), the band and the keyboard cursor (a second SVG above), and leaves the renderer only document content plus selection and hover marks. Viewport: `screen = doc * zoom + (x, y)` in CSS pixels from the stage's top left, and 100 percent is `96 / 72`. The renderer is called at most once per animation frame and only after a change; while idle nothing runs (checked). `setClient` defers `tool.activate` until a client exists, because `ToolContext.client` must be a real client. Panning and zooming keep at least 48 px of the page on screen, and resizing the stage keeps the centre fixed. Ctrl or Cmd plus wheel (a trackpad pinch arrives as Ctrl plus wheel) zooms by exp(-delta times 0.006) with delta clamped to 60, so one mouse notch is about 1.35 times; Zoom In and Out walk fixed steps from 5 to 4800 percent. Keys are heard on window keydown in the capture phase: Escape goes to `tool.key`, then cancels a running gesture (preview cleared, band cleared, tool re-activated), then clears the selection. The canvas grid is a 7.2 pt document grid on the paper (spec A 3), stepping by 5 when lines would be closer than 6 px, and the shell's screen-space dot grid is hidden beneath it.

## 92. Hit testing runs on the model, not on the DOM · _v0.4.0 (canvas/hit.ts)

Hit testing uses the document geometry, so it works before the renderer has drawn, in a harness, and for objects the DOM does not carry. An atom's radius is the larger of 0.3 bond lengths and 5 px, and a shown label (from `renderer.labelBox`) also counts; a bond's tolerance is its drawn half width plus 3 px (spec A 14.2). Atoms win over bonds, and locked and hidden objects never hit. `ignoreAtoms` takes atom ids or `selectionKey(frag, atom)` strings, and bonds touching an ignored atom are skipped too. Selecting a whole fragment also puts the fragment id into `objects`. A partial region selects atoms inside and bonds with both ends inside; with Alt it also selects bonds crossing the region and their atoms. Text bounds come from the renderer's optional `objectBox` when it has one and are estimated from runs otherwise.

## 93. Keyboard drawing and the live region · _v0.4.0 (canvas/view.ts)

Spec A 14.2 asks for drawing without a pointer. With the canvas focused, Tab walks fragments in reading order (rows of 3 bond lengths, then x) and puts the cursor on the leftmost atom; Tab past the last one leaves the canvas, so there is no focus trap. Arrows walk to the neighbour within 67.5 degrees, Mod plus arrows walk bonds, and Enter then an arrow grows a 14.4 pt bond at the 30 degree step nearest the arrow, weighted 1.5 times toward the 120 degree chain angle (Up after a horizontal bond gives the 60 degree zigzag, not a right angle); growing onto an existing atom bonds to it. The cursor is the hover, so hover hotkeys act on it. A polite live region announces moves with the element and bond count; formula announcements need the derived cache and are not done.

## 94. Context menus register short-lived commands · _v0.4.0 (canvas/context.ts)

PopupMenu items are command ids only, so the atom and bond rows register `canvas-menu:*` commands when the menu opens and unregister them one task after it closes (PopupMenu closes before it runs the command). That keeps them out of the command palette. Quick element picks are C H N O S P F Cl Br I, which clear label, hydrogens and isotope; charge is clamped to plus or minus 15 and removed at 0; a bond's order 1, stereo none and position auto are stored by removing the key; Reverse swaps `a` and `b`. Rows whose command is not registered are skipped by the menu, so the view works before the shell registers cut, copy and paste.

## 95. The tool rail groups tools and cycles with Shift · _v0.4.0 (ui/tool-rail.ts, styles/tool-rail.css)

`mountToolRail(host, view)` prepends the rail to `.fc-stage-col` and adds `has-rail`. Tools are grouped (select, bond, chain, ring, atom, text, eraser, hand, zoom; aliases are accepted and unknown groups get a button after the known ones). A group's key picks among the group's tools that have no key of their own, so V means select even after L picked the lasso, and Shift plus the key cycles the group. Flyouts open on a 350 ms hold, a right-click or ArrowRight, and the rail uses a roving tabindex with Up, Down, Home and End. `ToolDef.keys` means tool-switch shortcuts only; hover hotkeys belong in `Tool.key`. The rail's commands (`tool-select`, `tool-bond` and so on, `tool-<group>-next`, and `tool:<id>`) are registered by the canvas wiring, in the group Tools. The rail added no tokens and no icons of its own.

## 96. Four additions to the canvas contract · _v0.4.0 (canvas/types.ts)

The contract owner changed canvas/types.ts when the pieces met. `ToolContext.page(): Id` (the view answers with its active page; `draftFor` falls back to `currentPage` only when that page is gone). `RenderState.rev` and `RenderState.display` (`colorByElement`, `carbonLabels` none, terminal or all, `aromaticCircle`, `valenceWarnings`, `stereoLabels`). The `Band` type moved here, with an optional `ToolContext.band?(b)` that the view implements. And `Tool.handle?(ctx): Point | null`, which the view draws in its overlay (the select tool returns `rotateHandle()`). Each was a workaround in a note until then: the renderer's freshness test for derived data, `setPage`, preview-only marquee objects and the handle position.

## 97. One viewport convention for tools, view and renderer · _v0.4.0 (canvas/tools/view.ts)

The tools were written for screen = (doc minus (x, y)) times zoom, while the view and renderer use screen = doc times zoom plus (x, y). Left alone, panning and the zoom tool would have drifted, because `TOOLS` carries `hand` and `zoom` and the view then prefers those to its own built-ins. `zoomAbout` and `HandTool` now follow the view's convention; the view's own hand and zoom stay as the fallback when the injected tools lack those ids. Checked by zooming with Ctrl and wheel from 4.000 to 5.733 px per pt: the document point under the pointer drifted 0.083 pt.

## 98. The renderer adopts derived data only at the settled revision · _v0.4.0 (canvas/view.ts settledRev, canvas/render/renderer.ts)

The renderer had no document revision, so it guessed freshness from "derived arrived while this fragment object was current". `RenderState.rev` makes it exact: `settledRev()` sends `client.rev` only when the client has no unconfirmed transaction and no preview, and otherwise -1. The renderer takes a fragment's derived data only when `derived.rev === state.rev` (and no preview is showing), and then uses its implicit H while the fragment object is unchanged. A pending edit therefore never shows stale hydrogens, and fragments the edit did not touch keep the engine's.

## 99. Display preferences are folded into the style · _v0.4.0 (canvas/render/renderer.ts shownStyle, canvas/render/stereo.ts)

The Preferences display switches reach the renderer as `RenderState.display`. `shownStyle()` folds them into the resolved style: colour by element ORs the style flag, aromatic circle ORs, terminal carbons switch `line` to `ch3`, `all` adds an internal `all_carbons` flag that `carbonDisplay` reads in label.ts, and stereo labels switch `none` to `cip`. `display` is part of the style cache key, so a change re-lays out once and then patches only the nodes that differ, with no flash. `valenceWarnings: false` hides the warning marks. Stereo labels are in render/stereo.ts: italic (R) and (S) 0.45 bond lengths from the atom's bonds (or outside its label), (E) and (Z) half a bond length off the bond's middle away from the fragment centre, at 70 percent of the label size, in a keyed `stereo` layer between text and selection. They are drawn only for fragments whose derived cache was adopted, so there are no stale labels. Checked: (S) for L-alanine, N blue #2f4fd8, O red #d01c1c, and zero stereo labels after switching off.

## 100. The rotate handle belongs to the view · _v0.4.0 (canvas/view.ts, canvas/tools/select.ts)

The select tool returns the handle position (`rotateHandle`, 24 screen px above the selection's top centre, grabbed within 8 px), and the view draws it in screen space (`.fc-canvas-handle`, a 4.5 px circle with a stem down to the selection) so it never scales with the page and never enters the document. It is re-placed on every frame that redraws, after every tool gesture and on tool change, hidden during marquee and lasso, and follows the previewed drawing while moving or rotating. Checked: a rotation by the handle gave 45.0 degrees (15 degree snap) in one transaction. The handle uses the panel background as fill, so its look on dark pages is not checked.

## 101. Tool keys and icons were corrected at wiring · _v0.4.0 (canvas/tools/index.ts, ui/icons.ts)

Two mismatches were found when the tools met the rail. The tools' keys were lower case but the command registry's combos are upper case, so V, B and R never matched; and label, chain, eraser, hand and zoom sat in groups the rail does not know. Now select is V, lasso L, bond-single B, chain C, benzene R, label A (group atom), text T, eraser E, hand H and zoom Z, and the keys B C R A E H Z L V produce the right tools in the running window. The chemistry tool icons live in ui/icons.ts under the names the tools use (lasso, hand, bondSingle, bondDouble, bondTriple, bondWedge, bondHash, bondWavy, bondBold, bondDashed, bondDative, bondAromatic, chain, ring3 to ring8, ringBenzene, atomLabel); the rail's private icon map is gone and `chemIcon()` is a thin wrapper over `icon()` with an alias table. All are inline SVG with currentColor, as the rules require.

## 102. mountCanvas and the canvas commands · _v0.4.0 (app/canvas.ts, app/canvas-commands.ts, app/commands-shell.ts)

`mountCanvas(h, homeOpen)` builds the renderer and `CanvasView` in `.fc-stage` with `TOOLS` and `select` as the default, mounts the rail in `.fc-stage-col`, wraps the rail's commands with `enabled: a drawing is open and Home is closed`, follows `session.onActive(c => view.setClient(c))`, turns the selection into `setAnalysisScope(fragment ids or null)` plus `commandStateChanged()`, and sends the Preferences event to `view.setDisplay`. The commands now registered, replacing the disabled `later()` placeholders: zoom-in (Mod+=), zoom-out (Mod+-), zoom-fit (Mod+0), zoom-100 (Mod+1), duplicate (Mod+D), delete (Delete and Backspace), flip-horizontal and flip-vertical, rotate-90, align-left to align-bottom, distribute-h and distribute-v, clean-structure, layout-structure, check-structure, show-analysis and insert-text; Select All got Mod+A and stays native in text fields. Zoom Fit is the whole page, because fitting the content blew a small structure up to 800 percent. Duplicate is `duplicateSelection` plus a 10 pt shift in one transaction and selects the copy. Delete uses the tools' `deleteSelection`, which also removes bare carbons. Aspirin was drawn with the mouse and hover keys only (benzene template, bond tool clicks, hover O, hover 2): 14 transactions, and its InChIKey BSYNRYMUTXBXSQ-UHFFFAOYSA-N matches RDKit's for the same SMILES.

## 103. Clean Up and Lay Out use the engine's layout route · _v0.4.0 (app/canvas-commands.ts)

`clean-structure` posts to `/api/chem/layout` with `clean: true` and the selected atom ids per fragment (every page fragment when nothing is selected); `layout-structure` is the same route without `clean`, on the whole fragments the selection touches. The returned coordinates and any wedge swaps are applied in ONE transaction, so a re-layout can never leave a wedge meaning the opposite. If the drawing changed while the request was out, the result is thrown away, because the coordinates would belong to an older document. Checked: after dragging one atom so a bond was 17.37 pt, Clean Up made all ten bonds 14.4 pt in one transaction and kept the InChIKey. Not checked: a result that carries wedge swaps (the route and op path ran only with none).

## 104. Check Structure lists what the engine found · _v0.4.0 (app/canvas-commands.ts, styles/dialogs.css)

The dialog lists valence errors and derived warnings with a Select link per row (`.fc-check-list`, `.fc-check-row`, `.fc-check-text`), and says "not finished" when the derived cache is stale instead of showing an old answer. An oxygen with three bonds gave "O: valence 3, allowed 2" and a warning mark on the canvas, and the link selects exactly that atom.

## 105. New drawings take the default style preset · _v0.4.0 (app/documents.ts)

DocumentActions gained `placement(client)` (the page and the visible centre in points), `inserted(client, frags)` (selects the inserted fragments) and `preset()`. Insert SMILES now centres on the visible centre of the view (0.0 pt off in the check) and selects what it inserted. The Drawing preference maps to a preset: journal1996 to `journal-1996`, journalCompact to `journal-b`, presentation to `large-screen`, largePrint to `new-document`; the preference values are not preset ids, so the map is explicit. The numeric Drawing preferences (bond length, widths, label size) are not applied to new drawings yet, only the preset is. Choosing Presentation and then New Drawing gave preset `large-screen` with bond length 30.

## 106. The live view hides the renderer's page · _v0.4.0 (styles/canvas-view.css)

The renderer draws a page rectangle for export, and in the live view it painted over the view's own paper and hid the grid, so Show Grid did nothing. canvas-view.css hides that layer in the view only; export still draws it.

## 107. 150 new strings in part03.json · _v0.4.0 (i18n/keys/part03.json)

`./formchem i18n scan --write` wrote part03.json for the canvas, tool, menu and command strings (part02.json holds the 23 document and Analysis strings of 0.3.0). The locales still need the translations for part02 and part03; none were written by hand here.

## 108. One registry draws every object kind · _v0.5.0 (canvas/render/objects.ts, paint.ts, renderer.ts)

`OBJECT_KINDS` maps each object kind to `{ view, deps?, derived? }`. A view takes the object and an `ObjectCtx` (the document, its style, the drawn chemistry from `docChem(doc)`, a `boxOf(id)` for other objects and the media cache) and returns `{ specs, box }`: keyed node specs and the drawn bounds. The renderer has one `objects` layer between `page` and `bonds`, so filled shapes and pictures sit behind structures and an arrow placed after a structure in z-order still stays under its labels; text and captions go through the same registry into the text layer. A kind is re-laid out only when the object record, the style, the font epoch or its `deps` change (an anchored arrow lists the fragments it points at, a caption its target), and the nodes are then patched, never rebuilt. A view that throws on malformed imported data draws nothing for that object instead of stopping the frame. `paint.ts` holds what the kinds share: `dashArray`, `strokeAttrs`, `fillPaint` (solid and linear gradient), `rotation`, `withRotation`, `rotatedBox` and `label` (one line of text with its box). Object strokes reuse the hairline class `fc-ln`, so no CSS was added.

## 109. Node specs nest children · _v0.5.0 (canvas/render/svg.ts)

Gradients and clip paths are elements inside the node that uses them, so `NodeSpec.kids` carries nested children and `patch` walks them recursively with the same keyed rules. Without it a gradient fill or a cropped picture would have needed a `defs` layer and global ids, which collide between drawings and break when a node is moved between layers.

## 110. Arrows are one curve model · _v0.5.0 (canvas/render/arrow.ts)

Every arrow is a line or a circular arc built from its tail, head and signed `bend` (`bentCurve`), with `subCurve`, `offsetCurve`, `reverseCurve` and `curveSamples` on that one model, so all 15 types bend the same way and heads sit on the curve's tangent. Heads follow FORMAT's defaults (length 6 times the line width, half width 2.5 times) with a notch at 75 percent of the length. Equilibrium is two shafts at the style's bond spacing (the clean-room acceptance asks for exactly the double bond spacing): the upper carries `head`, the lower, reversed, carries `tail`, both `half_left` by default so the barbs face out; unbalanced shortens the lower one to `shorter` (0.6), centred. Retro is two shafts at the larger of the bond spacing and 2.5 line widths ending on an open chevron. `reversible`, `resonance`, `fragmentation` and `dissociation` draw as FORMAT now states; an `arc` with no bend sweeps 180 degrees.

## 111. Anchors resolve against the drawn chemistry · _v0.5.0 (canvas/render/anchors.ts, canvas/render/atom.ts)

`anchorPoint` turns an anchor into a point from the drawn geometry, not the stored coordinates alone: an atom anchor is the atom centre, a bond anchor the bond midpoint, a `between` anchor the midpoint of the two atoms (a forming bond), and a lone pair anchor the pair's drawn centre, which is why `AtomView.pairs` now keeps the centres the atom view placed. When an atom shows no pairs, the lone pair end takes a free direction away from its neighbours. `arrowEnds` trims anchored ends along the curve by 0.15 bond lengths of the anchored fragment, capped at 40 percent of the arrow, so short mechanism arrows keep a visible shaft. `anchorDeps` lists the fragments an arrow depends on, so moving an atom re-lays out only the arrows anchored to its fragment; a MutationObserver showed one transaction moving an anchored atom produced attribute changes on that atom's label, the arrow and nothing else.

## 112. Brackets, shapes, lines, TLC plates and orbitals · _v0.5.0 (canvas/render/bracket.ts, shape.ts, line.ts, tlc.ts, orbital.ts, plus.ts)

Brackets put `label` (else `repeat` for a multiple group, else a semantic tag, `n` for `sru`) at the lower right, italic when it is one lower case letter, and `charge_label` with `connect` (unless `ht`) at the upper right. Shapes draw `round_rect` with a radius of 10 percent of the shorter side by default, regular polygons of 3 to 12 sides with a flat bottom for even counts, and `path` in the box's own space; fills, opacity, drop shadow and rotation come from paint.ts. Smooth lines convert a Catmull-Rom spline to cubic Beziers so the curve passes through every stored point, and `linePoints` gives the sampled outline the hit test uses. TLC lanes sit at (i + 1) / (n + 1) of the plate width, the rule the TLC tool uses, so no lane position is stored; Rf labels go beside a spot, or once per value at the plate's right edge when a lane is too narrow, so labels never cover the next lane. Orbitals fill the phase lobe solid and the other at 30 percent (`filled`), one lobe only (`shaded`) or none (`hollow`); `phase` swaps them, and an orbital with `atom` centres on that atom every frame. The plus kind draws plus, equals, dot and bullet at 0.6 bond lengths unless `size` is set.

## 113. Images draw from a media cache with a placeholder · _v0.5.0 (canvas/render/image.ts)

`MediaCache` loads each media id once from `/api/documents/{doc}/media/{id}` (`setMediaUrl(fn)` swaps the URL for a desktop shell) and asks for a new frame when a load ends. Until the picture has loaded the image draws a dashed box with a cross in its own size (and the media name once loading failed), so nothing jumps when it arrives. Crop is a clip path on the image, opacity and rotation are attributes. The engine's media routes landed at integration (backend log 72).

## 114. Bounds without a renderer · _v0.5.0 (canvas/render/bounds.ts, canvas/render/group.ts)

`objectBox(obj, doc)` and `objectBoxById(doc, id)` run the same view code as drawing, cached per object and document reference, so tools, hit testing and Arrange get the box that is drawn, bracket labels, TLC labels, arrow arcs and rotation included, without a renderer. Fragments use their atom positions. A group draws nothing (its members draw themselves, integral or not) and its box is the union of its children.

## 115. A z-order change moves only the nodes out of place · _v0.5.0 (canvas/render/renderer.ts inOrder)

When the page order changed (a new arrow, a caption, a template, any z-order command), the renderer re-appended every fragment, text and object node in all four layers, which a MutationObserver in the running app showed as the whole drawing detached and attached again. `inOrder(parent, want)` walks the wanted order and calls `insertBefore` only for a node that is not already next, so drawing a curved arrow now touches only the hover marks and a Ctrl-click caption removes no node at all. This is the zero-flash rule applied to stacking.

## 116. Objects are hit by what is drawn · _v0.5.0 (canvas/hit-objects.ts, canvas/hit.ts)

`hitObject(obj, p, tol, doc?)` answers a distance in points within `tol`, else null; `objectDistance` gives the raw distance. Arrows measure to shafts, marks and heads (inside a head is 0); lines to their sampled outline; a filled shape is hit anywhere inside and an unfilled one only on its outline, with rotation honoured; brackets on their two sides; orbitals by a circle of radius `size`; images by their rotated rectangle; groups by their nearest child. hit.ts calls it for those kinds and keeps its own rules for chemistry. The old arrow box in hit.ts read `bend` (degrees) as a length, so a 90 degree arrow 60 pt long claimed a 2700 pt box and took clicks meant for the shapes under it; arrows now fall back to the rendered box from bounds.ts.

## 117. Annotation tools share one gesture shape · _v0.5.0 (canvas/tools/objects.ts BoxTool)

Every annotation tool previews with `client.preview` and commits once on pointer up through `commitDraft`, so one gesture is one undo step; Escape cancels any gesture and a tool change cancels too. The preview keeps one object id per gesture (`this.oid`), so the renderer patches one keyed node during a drag instead of creating one per pointer move. `BoxTool` is the shared drag-to-size tool: Shift makes it square, Alt draws from the centre, and a click places a default box (3 bond lengths; rectangles 3 by 2.25). New objects are not selected after creation, as with the bond, ring and text tools. Helpers in objects.ts: `snapEnd` (15 degrees), `boxFrom`, `fragmentOfHit`, `fragmentAt`, `outermostGroup`, `ensureMediaMap`, and `clicks(p)`, which reads the view's click count through a cast because `ToolPointer.clicks` is not in canvas/types.ts yet.

## 118. Reaction arrows and electron-pushing arrows · _v0.5.0 (canvas/tools/arrow.ts, canvas/tools/curved.ts)

Arrows are free by default and Shift snaps to 15 degrees (the task brief; the clean-room text has snap by default with Alt free, and the brief won). Alt picks the other kind (`ARROW_KINDS`): forward to dashed, equilibrium to unbalanced, resonance to reversible, no-go cross to slash. A click places a 4 bond length arrow. Forward, dashed, resonance, reversible and plain write `head` and `tail` explicitly; equilibrium, retro and no-go leave their heads to the renderer by `type`. The rail's arrow key is W because A is the atom label tool in this build. Curved arrows start on an atom, a bond or (when the atom shows lone pairs) lone pair 0; Ctrl or Cmd at the press anchors the atom instead. The head lands on an atom, a bond, or empty space within 0.35 bond lengths of the midpoint of two atoms of one fragment 0.5 to 3 bond lengths apart, which gives a `between` anchor for a forming bond. The bend is 90 degrees, bulging away from the nearest atom near the chord's midpoint that is not an anchor; Alt flips it. The fishhook barb is `half_left`, Shift gives `half_right`. Lone pair index 0 is a guess: the renderer decides where pairs sit.

## 119. Plus signs, brackets, tables, TLC plates and orbitals · _v0.5.0 (canvas/tools/plus.ts, bracket.ts, table.ts, tlc.ts, orbital.ts, shape.ts, line.ts)

A plus sign snaps its centre to the vertical centre of a fragment, group, text, caption or image within 3 bond lengths across and 0.75 down (`reactionLine`); Alt places it exactly. A bracket drag records `fragment` and `atoms` when the box holds atoms of one fragment, and exactly two crossing bonds make it `semantic: "sru"` with `label: "n"`; a click on a structure brackets the whole fragment 0.4 bond lengths outside its atoms, and a double-click on a bracket edits its label (empty removes it). Tables use 48 by 18 pt cells fitted to the drag (1 to 50 each way), filling the box exactly; Shift sets `header`. TLC lanes are max(1, floor(width / 20 pt)), the reading of the spec's "one lane for a narrow plate, plus one per 20 pt"; a click on a plate adds a spot to the nearest lane with Rf rounded to 0.01 through one `ins`. Orbital size is a factor of the bond length (s 0.6, sigma and pi 1.2, others 1), p and pi stand at 90 degrees unless dragged, and an orbital dropped on an atom stores `atom`. Shapes write `fill: null` and leave `stroke` to the style; the polygon has 6 sides. The line tool draws a line by drag and a polyline by clicks, ended by a double-click, a click on the first point or a tool change (which commits a polyline of two or more points); Enter cannot end it yet because the view's keyboard cursor takes Enter first.

## 120. The image tool and its swappable uploader · _v0.5.0 (canvas/tools/image.ts)

`pickImage` opens the file chooser, `uploadMedia` posts the bytes to `POST /api/documents/{id}/media`, and only after the engine answers does the tool commit ONE transaction that sets `media[id]` (creating the map when absent) and adds the image, so placing a picture is one undo step and a failed upload changes nothing (the toast reads "Could not add the image: [reason]"). The size is the picture's pixels times 0.75, capped at 240 pt on the longer side for a click; a dragged box fits the picture inside it keeping its aspect. When the engine sends no `w`, `h` the tool takes them from the decoded picture. `setMediaUploader(fn)` swaps the uploader for a desktop shell or a scratch check. Insert > Image places the picture's top-left at the view centre (`placeImage`), not its centre.

## 121. Captions are placed from their target; x, y are a cache · _v0.5.0 (canvas/render/caption.ts, canvas/tools/caption.ts, canvas/tools/transform.ts)

The caption tool writes `target` (the fragment, not its group), `offset` (from the target's bottom centre to the caption's top centre, half a bond length down) and a matching `x`, `y`; Ctrl or Cmd-click adds `{ auto: true, value: n }` with n one more than the highest number on any caption, as a bold run. The renderer places an attached caption from the target's drawn box and `offset` and ignores `x`, `y`, so every move by the window, an agent or a clean-up keeps it attached. Two fixes followed in the running app. Moving the caption alone changed only its cache and it snapped back, so `mapSelection` now maps captions last and rewrites `offset` from the target box before and after the move. Moving the structure left the cache behind, so marquee, align and anything else that read `x`, `y` found the caption at its old place; the same transaction now refreshes `x`, `y` of every caption whose target moved (checked: y 318 to 278, and a later caption drag rewrote `offset` by +30). FORMAT states the rule.

## 122. Handles belong to the select tool and are drawn by the view · _v0.5.0 (canvas/tools/handles.ts, canvas/tools/select.ts, canvas/view.ts)

`objectHandles(doc, selection)` returns `{ object, kind, at }` in document points: tail, head and bend for one selected arrow, one per point for a line, and eight box handles (nw to w) for shapes, images, brackets, TLC plates and tables. The select tool grabs them within 8 screen px before the rotate handle, shows the matching resize cursor on hover (`HANDLE_CURSORS`) and commits one transaction per drag (`dragHandle`). An arrow end dragged by its handle drops that end's anchor; Shift snaps ends to 15 degrees and the bend to 15 degree steps; a bend under 3 degrees clears it. Box handles ignore `rot` (rotated boxes resize in their unrotated frame), tables scale columns and rows, and images keep their aspect. The view draws them as 7 px squares (a circle for the bend) in the handle path while Select or Lasso is active and the selection is that one object, in screen space so they never scale with the page.

## 123. A click selects the outermost group · _v0.5.0 (canvas/tools/select.ts, canvas/tools/draft.ts)

A click on any member selects the outermost group, so the selection holds only the group id and `mapObject` moves each member once; Alt-click or a double-click reaches the member. The marquee already selected groups as units through `topLevelObjects`. Deleting or erasing a group was rejected by validation (FORMAT rule 3: its members are in no page order, so without the group they were reachable from no page), so `removeObject` now removes a group's members with it. Ctrl-drag duplicate still skips groups because `duplicateSelection` does not copy them. Not built: a highlight for the whole group, drill-down by a second click, Escape walking up a level.

## 124. Object commands work per container · _v0.5.0 (app/object-commands.ts)

`objectCommandDefs(host, enabled)` registers bring-front (Shift+Mod+]), bring-forward (Mod+]), send-backward (Mod+[), send-back (Shift+Mod+[), group (Mod+G) and ungroup (Shift+Mod+G); `CanvasView` satisfies `ObjectCommandHost` structurally. Z-order handles every container on its own: selected items in a page order move within it, selected members of a group move within its `children`, relative order is kept, and the `move` ops get their from and to from a working copy so every op is valid when it applies. A new group goes where its frontmost member was. Ungroup takes a selected group, or the direct parent of a selected member, and skips groups nested inside another group being ungrouped. `alignObjects` and `distributeObjects` do what the existing align and distribute commands do without a canvas, for agents. Flip and rotate already mapped arrows (bend negated on a flip), lines, boxed objects and groups in transform.ts, so nothing was added there.

## 125. Stoichiometry has one source in the window, and a typed scale wins · _v0.5.0 (chem/stoich.ts, chem/stoich-ops.ts, canvas/render/table.ts)

Phase 5 produced three computations: the engine's stoich.py, a renderer module for the drawn grid and the panel's chem/stoich.ts. The renderer's let the limiting reagent's typed amount beat `scale_mmol`, so the panel and the drawn table could show different numbers for the same step. canvas/render/stoich.ts is deleted and render/table.ts draws the grid from `computeStoich` in chem/stoich.ts, which follows the engine and FORMAT: `scale_mmol` is the reference when present, else the limiting reagent's typed amount divided by its typed equiv (default 1); limiting is `limiting` when set, else the reactant with the fewest mmol per coefficient among those with a typed amount, else the first reactant; theoretical yield is the reference times the product coefficient over the limiting coefficient. Only typed values are stored: stoich-ops.ts writes one transaction per typed cell ("Edit Stoichiometry"), and typing mass, volume or equiv clears the other two of that component, typing a scale clears the limiting reagent's typed amounts, typing an amount on the limiting reagent clears `scale_mmol`, and 0 clears a field. That transaction rule makes the two readings of "reference" coincide for anything the window writes. Molecular weight: typed `mw`, else the derived `mw` at the current revision, else the engine's stoich route (asked 400 ms after a revision when a row still lacks one; a 404 with the default detail stops further calls for the session), else `averageMass` from the IUPAC abridged weights of 76 elements (null when a fragment holds `*` or `R#`). AC11.1 (8.19 mmol, 9.83 mmol, 0.713 mL) and AC11.2 (86.9 %) hold in the window, the engine and the drawn grid.

## 126. The stoichiometry panel is a reserved workspace row · _v0.5.0 (ui/stoich-panel.ts, styles/stoich.css)

The panel is row 2 of `.fc-workspace` spanning every column, opened by height the way the Analysis panel opens by width, because `.fc-stage-col` turns into a row once the tool rail mounts and the 296 px side panel is far too narrow for ten columns. It is mounted once (`mountStoichPanel(h.workspace)`); rows are keyed by component id through `patchList`; inputs are patched with `setValue` and never while focused; computed values live in `placeholder`, so typing never rebuilds anything (row and input node identity was unchanged after four commits). The step is `stepFor(doc, selection, page)`: the step whose arrow or roles touch the selection, else the first on the page, else the first in the drawing, the same rule the Reaction commands use. The open state is `formchem.stoichOpen`. Insert as table calls the engine's `POST .../stoich-table` when a table bound to the step exists (rows rewritten in place, one undo step); the first insert is a local transaction from the computed grid. Earlier every click added another table.

## 127. The template dialog, thumbnails and Home section · _v0.5.0 (ui/template-dialog.ts, ui/template-thumb.ts, ui/home-templates.ts, styles/templates.css)

Thumbnails come from a light SVG renderer of their own (`templateThumb`), not a CanvasView per card: fragments with labels, ring-side double bonds, wedges and hashes, plus shapes, lines, text and groups, with `vector-effect: non-scaling-stroke`. They are drawn lazily by an IntersectionObserver into reserved 84 to 92 px tiles and cached as one SVG string per template for the session, so a list of 206 never jumps. Inserting is one transaction (a `set` per object and an `ins` into the page order per top-level id) centred on the view's placement, then the fragments are selected; with no drawing open, one is created with the person's preset and style and the template is fetched again at that drawing's bond length. The Home section uses its own classes and data attributes (`.fc-tl-card[data-tl-id]`, `.fc-chip[data-tl-cat]`), so Home's delegated handlers never see them; Home's old chips, search box, filter code and `CATEGORIES` were removed and the Templates badge counts the library (206). Not built: fusing a template onto a clicked atom or bond, collision avoidance, substructure search of templates, and saving a selection as a user template.

## 128. The Reaction menu runs on the engine's routes · _v0.5.0 (engine/reactions-api.ts, app/reaction-commands.ts)

reactions-api.ts is a typed client for every reaction route and sends the live client id, so the engine's broadcast of the route's transaction is recognised as the window's own. `registerReactionCommands({view, homeOpen})` adds perceive-reactions, map-atoms (perceiving first when the page has no stored step), clear-mapping, check-reaction (a dialog with elements, charge, mass, warnings, the co-product hint and a Balance button when coefficients are suggested), balance-reaction, copy-reaction-smiles, copy-reaction-rxn, export-reaction-smiles, export-reaction-rxn and paste-reaction (the clipboard, falling back to a prompt). Export downloads a Blob in a browser; the desktop window has no file system plugin, so it asks the native save dialog for a path and the engine's `POST .../export {format, path}` writes the file. Set Reaction Roles stays a disabled placeholder with the reason "until then Perceive Reactions sets the roles from the drawing" and is retargeted to 0.6.0.

## 129. Wiring the drawn objects into the shell · _v0.5.0 (ui/tool-rail.ts, ui/icons.ts, app/menus.ts, app/canvas-commands.ts, app/commands-shell.ts, ui/home.ts, app.ts)

`RAIL_GROUPS` gains arrow (W), symbol (P), bracket (K) and orbital (O) in one family and shape (G), table, tlc and image in the next, after Text; the keys avoid the rail's V B C R A T E H Z and the hover keys only fire over atoms and bonds, so W, P, K, G and O were free (Mod+G is Group, a different combination). ui/icons.ts has 24 new glyphs in the 24 box at the shared 1.6 stroke (the polygon is a pentagon so it differs from ring6). insert-arrow, insert-shape and insert-table pick their tool, add-reaction-arrow picks the forward arrow, insert-image places a picture at the visible centre, insert-template opens the library or, with `{id}`, inserts that template; the placeholders for them and the six arrange ids are gone. View gets Stoichiometry Panel; the Reaction menu is Add Reaction Arrow, Perceive Reactions, Set Reaction Roles, then mapping, balance, stoichiometry, and Insert Reaction from Clipboard with the Copy Reaction As and Export Reaction submenus. The macOS native menu is built from the same `buildMenus` definitions, so it needed no change. The rail has 17 slots now; it fits at 900 px tall, shorter windows were not checked.

## 130. A drawing draws as soon as it becomes active · _v0.5.0 (canvas/view.ts setClient)

`setClient` marked only the viewport dirty. A drawing opened from Home arrives with its derived data already in the snapshot, so no later event marked the render dirty and the page stayed empty until the pointer moved over the canvas (seen on 0.4.0 too). `setClient` now sets `renderDirty`; 55 to 94 nodes were drawn right after opening with no pointer movement.

## 131. The derived reactions slot in the window model · _v0.5.0 (engine/model.ts)

`Derived.reactions?` (step id to `DerivedReactionCheck`, with `BalanceSide` for elements, charge and mass) mirrors the engine's new top-level slot (backend log 74). The client adopts it with the rest of the derived message at its revision; the Check Balance dialog still asks the route, because it also wants the suggestion, which the cache does not carry.

## 132. Strings of 0.5.0 are not keyed yet · _v0.5.0 (i18n/keys)

About a hundred new strings (tool labels, rail groups, panel headings, Reaction command labels and toasts, template dialog text) go through `t()` but have no key in i18n/keys, and a few are plain literals still to wrap: the drawn grid's column headers and role words in canvas/render/table.ts (`STOICH_COLUMNS`), the disabled reasons of the reaction commands, and the undo labels the tools and the engine write. `./formchem i18n scan` finds the first group. The drawn grid's words are written into the document, so translating them is a product decision (journal output is usually English). Unit words and template names are `translate="no"`.

## 133. The Tauri CLI is a pinned dev dependency · _v0.6.0 (package.json, package-lock.json)

Entry 1 left `@tauri-apps/cli` out on the idea that the build scripts call the CLI themselves. They call `frontend/node_modules/.bin/tauri`, which only exists when package.json lists the CLI, so `./build_app` on a fresh Mac stopped at "the Tauri CLI did not install" (backend log 97). The CLI is now `devDependencies["@tauri-apps/cli"] = "2.12.6"`, pinned exactly like the rest. The rule for every future bump: the CLI's major.minor equals the `tauri` crate's in `src-tauri/Cargo.lock` (2.12.7 today), because Tauri refuses to build across minor versions; build_app and `desktop_check` enforce it. package-lock.json gained the CLI and its per-platform binary packages (218 lines); the CLI ships under Apache-2.0 or MIT, like @tauri-apps/api, and is a build tool, not part of the bundle.

## 134. One client for the analysis routes, read defensively · _v0.6.0 (engine/analysis-api.ts)

`analysisApi` is the only module that calls `/api/analysis/*` (abbreviations, properties, cip, stereo groups, wedges, check, expand, contract, hydrogens, substructure, isotope pattern, Markush, SMARTS export), and `sourceFor(doc, fid)` builds the request (the fragment, the document's expansions and the R-group member fragments). The window and the engine were written in parallel, so the replies are read through small readers (`propertiesOf`, `stereoOf`, `checkOf`, `txOf`, `warningsOf`) that accept the draft and the final shapes; at integration they were reconciled against the live routes: properties from `rows` (the method tooltip is "note (RDKit call)", units `A2` and `cm3/mol` shown as Å² and cm³/mol) with `values` as fallback, stereo from `atoms` plus `bonds`, and an issue's `fix` kept as the command name (`fixCommand`). A shape change in the router is fixed here and nowhere else.

## 135. The analysis replies are typed in the contract · _v0.6.0 (engine/client-api.ts, engine/model.ts, canvas/types.ts)

client-api.ts gained the wire types of the analysis replies (`PerFragmentReply`, `PropRow`, `RuleVerdict`, `FragmentProps`, `StereoUnit`, `StereoReport`, `CheckIssueReply`, `CheckReply`, `IsotopePeak`, `IsotopeAdduct`, `IsotopePattern`, `EngineTxReply`, `MarkushReply`, `SmartsReply`). model.ts gained `AtomQuery.smarts` (an opaque SMARTS atom query, written by SMARTS import) and `RGroupDef.attach` (member fragment id to its attachment atom ids), following FORMAT, and the engine's model.py the same `RGroupDef`. `RenderDisplay` gained optional `enhancedStereo`, `queryMarks` and `groupColours` (entry 138). The model already had `stereo_groups`, `chiral`, `rgroups`, bond `query` and `topology` and `Expansion.source` from 0.3.0, so no other contract change was needed.

## 136. Stereo and query marks are one keyed layer · _v0.6.0 (canvas/render/marks-layer.ts ChemMarks, marks-stereo.ts, marks-query.ts, renderer.ts syncStereo)

`ChemMarks` replaces the CIP-only stereo layer (canvas/render/stereo.ts is deleted). It owns one `Keyed` group in the stereo layer and caches each fragment's mark specs by the fragment record, its `cip`, style, colour, the options and the font epoch (and the objects map when the fragment has R-groups, because member labels depend on other fragments). A change re-specs only the fragments whose inputs changed and patches only marks whose spec key changed; an unchanged fragment costs a list comparison. `stereoMarkSpecs` draws (R)/(S) under the label, E/Z beside the bond, the group label (abs, and1, or2) as a second line and the chiral flag under the structure; `queryMarkSpecs` draws haloed tags for atom queries (`[C,N,O]`, `not [Cl,Br]`, A, Q, X, M, rb2, s*, u, H1, arom or aliph), bond queries (S/D, S/A, D/A, any, ring, chain), the R-group summary under the scaffold, `R1 =` beside each member and wavy attachment marks, in `QUERY_COLOUR` purple. Marks carry explicit fill attributes, not CSS colours, so an SVG export later carries them. `syncStereo` still runs after `syncFragment`, so label boxes are current; the cache does not key on boxes.

## 137. Marks take the widest free gap and turn aside from labels · _v0.6.0 (canvas/render/marks-stereo.ts, canvas/render/marks-query.ts)

A mark goes into the widest angular gap around its atom after the slots `atom.ts` already takes (charge, radical, lone pairs, map number), then steps outward until it clears every neighbouring label box. After contracting ibuprofen's acid to CO2H, the (S) and and1 marks landed on the CO2H label, because stepping outward along a crowded gap never left the label's side; marks now first turn up to 50 degrees within the free gap, then step out. A query tag and a stereo mark on the same atom take different gaps, and on a very crowded atom a tag can still touch a bond (its halo keeps it legible).

## 138. The mark toggles go through the display state · _v0.6.0 (canvas/marks-options.ts, canvas/types.ts RenderDisplay, app/canvas.ts display)

Show Enhanced Stereo Groups, group colours and Show Query Features are per-window view choices stored in localStorage `formchem.marks` (`marksView`, `setMarksView`, `onMarksView`, event `fc:marks-options`), not document data. A toggle must reach the renderer through `setDisplay`, which ignores a display whose values did not change, so the three flags are fields of `RenderDisplay` and `app/canvas.ts display()` fills them; `onMarksView` calls `view.setDisplay(display())`. The renderer falls back to `marksView()` when the display lacks them. Show Stereochemistry is still the style's `stereo_labels`; `cip_enhanced` turns the group labels on regardless of the toggle.

## 139. Query, stereo group and R-group edits are made in the window · _v0.6.0 (app/chem-edits.ts)

Atom lists and not-lists, generic atom queries and their flags, query bonds and topology, stereo groups (set, join, clear), the chiral flag, R-group definitions and R# atoms are plain field edits FORMAT fully defines, so pure op builders make them in the window as one transaction with no engine round trip (`atomQueryOps`, `atomListOps`, `bondQueryOps`, `bondTopologyOps`, `stereoGroupOps`, `clearStereoGroupOps`, `chiralFlagOps`, `rgroupOps`, `rgroupAtomOps`). They emit only sets that change something. Stereo group ops never leave an empty and/or group; an `abs` group without atoms means every other centre (FORMAT's example), so assigning atoms to abs only removes them from and/or groups. `setAtomList` sets the element to the first list member for an include list, so the drawing and the SMILES show a sensible member (a known oddity: [S, N] on an O draws SH); a not-list keeps the element. Defining an R-group on an ordinary atom converts it to `R#` with the lowest free number in the document and drops its label and query in the same transaction.

## 140. The chemistry commands, their menus and the canvas menu · _v0.6.0 (app/chem-commands.ts registerChemCommands, CHEM_MENU_ITEMS, chemContextItems; app/menus.ts; app/commands-shell.ts; canvas/context.ts)

`registerChemCommands({host, homeOpen})` registers 25 commands plus the per-kind query bond ids (`set-query-bond-any` and the rest). Their ids were later() placeholders in commands-shell.ts (expand-abbreviation, contract-abbreviation, add-hydrogens, remove-hydrogens, show-stereo, compute-properties, copy-analysis, and set-reaction-roles for entry 146); registering both throws `duplicate command`, so the placeholders and the unused `'0.6.0'` LATER text were removed. `CHEM_MENU_ITEMS` places them: Edit gets Find Substructure and Copy as SMARTS; View the three Show toggles (Show Stereochemistry moved there from Structure); Structure gets the abbreviation and hydrogen commands, Assign Wedges and the Enhanced Stereo and Query submenus between Lay Out and Check Structure; Analysis gets Compute Properties and Copy Analysis. The macOS native menu is built from the same `buildMenus` definitions. `chemContextItems(host, hit, temp)` adds the Atom Query, Enhanced Stereo, Query Bond and R-group items to the atom and bond right-click menus, and a multi-atom selection gets Contract Abbreviation; temporary ids use the prefix `canvas-menu:chem-`. `CanvasMenuHost` was widened with `page()`, `style()`, `toClient()` and `focus()` so the view passes as a `ChemHost` without a cast. Find Substructure with atoms of one fragment selected uses them (and the bonds among them) as the query and searches the other fragments; with nothing selected it asks for SMARTS.

## 141. Engine commands commit the reply's transaction once · _v0.6.0 (app/chem-commands.ts)

Hydrogens, expand, contract, wedges and the check's fixes ask the engine, which answers `tx.ops`. The window collects the ops of every fragment asked, then, before committing, checks that the client is the same and that every fragment record it sent is still the current one; if the person drew meanwhile, it commits nothing and says "The drawing changed while the engine worked; try again." Otherwise it commits all the ops as one transaction, so one command is one undo step across several fragments, and shows the first engine warning as a toast. Expand is sent in document mode (the document id and the fragment), because the window sent the fragment alone at first and the engine then could neither delete the expansion record after its last use nor check new ids against the other fragments. Properties for several fragments are asked as one merged fragment (ids are unique in a document), so masses and counts sum the engine's way.

## 142. The query and stereo dialogs are built once · _v0.6.0 (ui/periodic-grid.ts, ui/atom-list-dialog.ts, ui/rgroup-dialog.ts, ui/abbreviation-dialog.ts, ui/stereo-popover.ts, ui/query-menus.ts, ui/markush-dialog.ts)

`createPeriodicGrid(onPick)` builds 118 buttons by period and group with the f-block rows once, moves with the arrow keys and patches only the pressed state (`set(selected)`). `askAtomList` resolves `{list, not}` (an empty list clears) or null; `askRGroup` resolves `{n, def}` (def null removes) and validates occurrence (`1`, `1-3`, `>0`, comma lists) before Apply. `askAbbreviation` reserves its library list at nine rows and shows placeholder rows only after 200 ms, so the dialog's height is the same loading and loaded (278 px measured). `openStereoPopover` is non-modal, in `#overlay-root` at `--z-menu`, with an abs/and/or segment, a group number stepper and the existing groups as chips; it closes on Escape, an outside pointerdown and window blur. `query-menus.ts` builds the canvas menu's submenus in its temporary-command shape, with checked states read from the live fragment. The Markush dialog is a keyed list of fixed height with Copy SMILES.

## 143. The structure check is a keyed panel with named fixes · _v0.6.0 (ui/structure-check.ts showStructureCheck; app/canvas-commands.ts)

The 0.4.0 check (entry 104) was a modal dialog that rebuilt its body on every open; `showStructureCheck({run, select, fix, scopeLabel})` is a non-modal panel with issue rows keyed by fragment, code and ids, grouped by severity. A click selects the atoms and bonds and leaves the panel open; Check Again re-runs and patches the rows (zero element mutations when nothing changed, the row node reused). The engine names the repairing command (`fix: "wedges"` or `"expand"`) instead of sending a transaction, so a Fix button calls that route for the issue's atoms and commits its reply as one "Fix Structure" step; reading a tx there first meant Fix never showed. When `/api/analysis/check` answers 404 or 405 the panel falls back to the derived cache's valence errors and warnings. canvas-commands.ts lost the old `check-structure` def, `problemRows`, `checkDialog` and `checkStructure`.

## 144. The properties section shows each method · _v0.6.0 (ui/analysis-properties.ts mountAnalysisProperties, app/analysis-text.ts PROPERTY_ROWS, formatAnalysisText; ui/analysis-panel.ts)

`mountAnalysisProperties(host)` is mounted once under the Analysis panel body and returns `{update, current, copyText, destroy}`. Updates are debounced 120 ms, stale requests are aborted, the last values stay in place and are dimmed only after 200 ms (`pendingClass`), and every value cell has a reserved width from `PROPERTY_ROWS`, so the section never jumps (574 px tall across selection changes). Each row's tooltip carries the method. The panel refreshes the section only while it is open (opening triggers a refresh), so a closed panel costs no engine calls. The five 0.4.0 window-side rows are kept for the status bar formula but hidden, because the section repeats them and the window's formula counted D as H. `formatAnalysisText` builds the Copy Analysis text with methods, the Lipinski verdict (derived from MW, cLogP, HBD and HBA when the engine sends no rule list) and the isotope lines.

## 145. The isotope plot is keyed by offset from the monoisotopic peak · _v0.6.0 (ui/isotope-plot.ts mountIsotopePlot)

The plot is one SVG of reserved size (240 by 92) built once. Sticks are keyed by their nominal offset from the monoisotopic peak (M, M+1, M+2), so a new selection with the same number of peaks patches heights and labels instead of replacing nodes; the base peak is in the accent colour, m/z labels are thinned so they never overlap, and each stick has a title tooltip with mass and abundance. Under it sit the monoisotopic mass and three fixed adduct rows ([M+H]+, [M+Na]+, [M-H]-), and old values dim while a request is out. The m/z row of the properties stays a dash for neutral species; the adduct rows carry the useful values.

## 146. Set Reaction Roles rewrites only the lists that changed · _v0.6.0 (chem/reaction-roles.ts reactionRoleOps, canTakeRole; ui/roles-dialog.ts askReactionRoles; app/reaction-commands.ts setRoles)

The command finds the step touching the selection (perceiving first when the page has none) and lists one keyed row per step member and selected object with a role select. Fragments, text, captions, groups, images, shapes and tables can take a role; the step's arrow cannot. `reactionRoleOps` moves each changed id out of every role list and into its new one, sets only the lists that differ, sets `explicit: true` so perception keeps the roles, and in the same transaction drops `coefficients` entries no longer on either side and `stoich` components, `limiting` and `product` that no longer fit, so the grid never points at a non-member. With `{role, objects}` the command acts without the dialog, which is how agents use it through `run_command`. Undo restores the old lists and `explicit: false`.

## 147. SMARTS export copies in the desktop shell · _v0.6.0 (app/chem-commands.ts exportSmarts)

In a browser Export SMARTS downloads a `.sma` Blob. The desktop window has no file writer (the reaction export asks the engine to write the file, frontend entry 128), and the engine has no SMARTS export route that writes, so in Tauri it copies the SMARTS and says that saving arrives with the file formats in 0.7.0.

## 148. Icons, stylesheets and strings of 0.6.0 · _v0.6.0 (ui/icons.ts, styles/chem-marks.css, styles/chem-ui.css, index.html, i18n/keys/part06.json)

Twelve glyphs in the shared 24 box were added: stereoCentre, stereoGroup, hydrogenAdd, hydrogenRemove, expandAbbr, contractAbbr, atomList, queryBond, rgroup, assignWedges, substructure and periodicTable (the last unused so far). chem-marks.css and chem-ui.css load after canvas-view.css and take every z-index from tokens. part06.json keys 154 strings (commands, submenus, dialogs, panels, toasts, undo labels and the property method sentences); plural forms are still built as a number plus a word, as elsewhere in the app.

## 149. The shell starts the engine folder on macOS · _v0.7.0 (src-tauri/src/packaged.rs engine_folder; src-tauri/src/main.rs setup; src-tauri/tauri.macos.conf.json)

The one-file sidecar unpacked several hundred megabytes at every launch and macOS scanned every library again (backend log 99), which made the owner's app take about 30 seconds to open. On macOS the engine is now a folder that Tauri ships as a resource: `tauri.macos.conf.json` empties `externalBin` and adds `"engine": "engine"` to the resources (LICENSE, NOTICE.md and THIRD-PARTY-NOTICES.txt as in tauri.conf.json), so it lands in `FormChem.app/Contents/Resources/engine`. `engine_folder()` returns `<exe dir>/../Resources/engine/formchem-engine` (the app bundle) or `<exe dir>/engine/formchem-engine` (where `tauri dev` copies resources), and main.rs runs it with `app.shell().command(program)`; without it the shell falls back to `.sidecar("formchem-engine")`, which is what Linux and Windows still use. The environment (`FORMCHEM_PORT=0`, `FORMCHEM_PORT_PREFER=8221`, `FORMCHEM_WINDOW_KEY_STDOUT=1`, `FORMCHEM_SHELL_PID`), the output events, the 90 s address wait and the Windows job object are unchanged. A Rust-side `shell().command` is not scope-checked, so the capabilities did not change. The engine log stays at `FORMCHEM_DATA_DIR` or `~/formchem/Logs` (FormVis's portable mode, which logs beside the program, has no FormChem counterpart), and the engine's own "started without its app" relaunch already looks in `../../MacOS`, which from `Resources/engine` is `Contents/MacOS/FormChem`. Ported from FormVis 2.9.0 (Apache-2.0, same owner).

## 150. The splash floor stays at 2.6 s · _v0.7.0 (src-tauri/src/reveal.rs SPLASH_MIN, BAR_FINISH; public/splash.html)

`SPLASH_MIN` (2.6 s) counts from the first line of `main`, so it runs at the same time as the engine start; it is a floor, not a wait added after the engine. The page's `app_ready` waits for fonts, visible images (capped at 1.5 s) and two animation frames, and `BAR_FINISH` adds 220 ms. With the one-folder engine the expected macOS open time is max(2.6 s, engine start plus page load) plus 0.22 s. 2.6 s is the family value and matches the bar animation in splash.html; to show the window sooner, lower both together.

## 151. The dark page is one attribute set before first paint · _v0.7.0 (canvas/dark-page.ts darkPageOn, setDarkPage, onDarkPage, initDarkPage; index.html)

The owner asked for a dark page like FormTxt's `view.darkPage` (Apache-2.0, same owner), on by default with an off switch. The state is `data-page-dark` on the root, read by `darkPageOn()`, stored in `formchem.darkPage` (missing or `1` is on, `0` is off), and the `storage` event keeps other windows in step. The pre-paint script in index.html sets the attribute before any stylesheet, the way FormTxt does, so a hard reload or Home followed by New drawing never shows a white frame (checked with a CDP screencast and probes at first rAF, DOMContentLoaded, first paint and first contentful paint). Reset All Preferences removes the key, so the dark page comes back on.

## 152. The whole drawing svg is filtered, the marks live beside it · _v0.7.0 (canvas/render/renderer.ts; styles/canvas-view.css)

WebKit does not apply CSS filter functions such as `invert()` and `hue-rotate()` to SVG child elements, so a filter per layer would leave black ink on a dark paper in the macOS app. CSS filters do work on the outer `<svg>` box, so `filter: invert(0.9) hue-rotate(180deg)` (`invert(1)` with the AMOLED Black theme, `data-oled`) goes on `.fc-canvas-paper` and the whole `.fc-canvas-svg`, inside `@media screen` so printing never sees it. To keep the orange selection and hover, the preview and the red warnings in their real colours, the renderer now puts those four layers into a sibling `svg.fc-canvas.fc-canvas-marks` with its own `g.fc-root`, which gets the same transform and `--fc-zoom`; it paints above the drawing by DOM order at `--z-local-2` (no new token), and `destroy()` removes it. When the drawing svg has no parent at mount, the layers stay in it as before. Rulers, find marks, handles, the marquee and the key cursor were already in the unfiltered `.fc-canvas-overlay`. The hue rotation keeps hues and inverts lightness, so O shows light red and N light blue, and no renderer colour changed. The paper ring and shadow are pre-inverted, and the HTML text editor box gets dark colours so editing a label does not flash white. Measured under 4x CPU throttling while dragging an atom of Taxol: about 0.5 ms more main-thread time per frame and under 0.1 ms more raster, no dropped frames, so ink and paper were not moved into renderer custom properties.

## 153. Pictures are un-inverted by one colour matrix · _v0.7.0 (canvas/dark-page.ts initDarkPage; styles/canvas-view.css)

FormTxt un-inverts images with `invert(1) hue-rotate(180deg)` on the image, which is a filter function on an SVG child and ignored by WebKit. `initDarkPage(host)` adds a zero-size `svg.fc-canvas-defs` (zero size, not `display: none`, which breaks filter references) holding two `feColorMatrix` filters, `#fc-page-undark` and `#fc-page-undark-oled`, which SVG `image` elements reference by url, a form both WebKit and Chromium apply. The matrix is the exact inverse of the page filter in one pass, `1.25 (I - 2A) c + 1.125` with A the luminance rows 0.213, 0.715, 0.072 (`(I - 2A) c + 1` with OLED), avoiding the extra clamp of a two-step chain. The page filter cannot produce very saturated light colours, so pure yellow comes back beige and pure red brick, and whites show at about 90 percent; FormTxt has the same limit, and the command says pictures stay "close to their real colours". Exports never see any of this (entry 171).

## 154. The dark-page command and its switches · _v0.7.0 (app/canvas-commands.ts dark-page; app/menus.ts; canvas/context.ts; ui/prefs/sections.ts, ui/prefs/index.ts)

`dark-page` (View, icon `moon`, `checked`, param `on`, returns `{on}`) sits right after Show Grid in the View menu and the canvas background menu, and Preferences > Interface has a Page group with a `data-local="darkPage"` checkbox that follows `onDarkPage`, so it stays right when the menu toggles while Preferences is open. Every change calls `commandStateChanged()`, so the in-window menus and the macOS native menu, built from the same definitions, refresh their check marks.

## 155. Scaling a selection scales its sizes and styles too · _v0.7.0 (canvas/tools/scale.ts scaleSelection, scaleTargets, clampScale; canvas/tools/handles.ts setBox)

The owner asked for a way to make a structure larger on the sheet. Positions move through the existing `mapSelection`; sizes always scale (shapes, images, brackets, TLC plates and tables through `setBox`, the 0.5.0 handle resize step factored out of `dragHandle`, plus shape radius, plus-sign and orbital size and arrow `shorter`). A whole fragment (all its atoms selected) also gets its `bond_length` override, because bond spacing, wedge and charge distances derive from it; a partly selected fragment only moves atoms. With Scale Labels and Text with Structures on (the default, because the owner wants the structure visibly larger), per-object style overrides scale too, written as the object's partial `style`: line and bold widths, hash spacing, margin width, absolute bond spacing and the whole label font for fragments; caption font, run sizes and wrap width for text, which is re-centred (captions keep their top centre so `offset` stays right); widths and head sizes for arrows and brackets; widths, fonts, padding and cell sizes for tables and TLC plates. A field that comes back within 0.006 of the document value is dropped and an empty override removed, so scaling and scaling back leave no residue; values round to 0.01. The factor is clamped to 5 to 2000 percent. No contract file changed. transform.ts lost its coordinate-only `scaleSelection` and the unused `scaleBy`.

## 156. Corner handles, a frame and a readout · _v0.7.0 (canvas/tools/scale.ts scaleHandles, scaleHandleAt, scaleFromDrag, SCALE_HANDLE_PAD_PX; canvas/view.ts placeHandle, setReadout; canvas/tools/select.ts mode scale)

Four corner handles, drawn by `placeHandle` into the same `.fc-canvas-handle` path and 7 px squares as the 0.5.0 object handles, show for the select and lasso tools only when the rotate handle shows (never during a marquee) and only when the selection holds a structure (`hasStructure`). They sit 8 screen px outside the atom bounds, so the nearest corner is at least 17 px from the rotate handle, more than two 8 px hit slops; single-object handles exist only for selections without atoms, so they never meet. There are no side handles: structures scale uniformly. A thin `.fc-canvas-frame` joins the corners unless the selection is one boxed object, whose dashed box already frames it. The drag projects the pointer on the corner diagonal; the anchor is the opposite corner (`Alt`: the centre), rounded to 1 percent (`Shift`: 10 percent), previewed through `previewDraft` and committed as one Scale transaction on release; Escape cancels with the revision unchanged. Hit order: object handle, scale corner, rotate handle. The readout ("Scale 150%", "Bond 21.6 pt") is one `.fc-scale-readout` node created once in `#overlay-root` (fixed, `--z-raised`, pointer-events none) and patched by `setReadout`; tools reach it through `ViewToolContext.readout`, so canvas/types.ts did not change. A MutationObserver saw no element removed during a drag.

## 157. Scale commands, the dialog and the labels preference · _v0.7.0 (app/canvas-commands.ts scaleCommands; ui/scale-dialog.ts; ui/prefs/store.ts ENGINE_DEFAULTS; app/menus.ts)

`scale-selection {percent | bond_length, labels?}` (both is an error; no params opens the dialog with linked percent and bond-length fields) answers a plain sentence for agents ("Scaled to 138.9%, bond length 20.0 pt") and flashes the same in the status hint. `scale-up` (`Alt+Mod+=`, x 1.1) and `scale-down` (`Alt+Mod+-`, divides by 1.1 so the pair cancels exactly; the label says 10% as the owner asked) leave `Mod+=` and `Mod+-` to zoom, and `Mod+[` and `Mod+]` were taken by Bring Forward and Send Backward. `scale-labels` toggles the `scaleLabels` preference (default true, also in Preferences > Drawing > Scaling and in the dialog). With nothing selected, every top-level structure on the page scales about its own centre, so a scheme keeps its layout and the arrows stay put. The Arrange menu gets the four items, which also feed the macOS native menu through `accelerator()`. Icons `scale`, `scaleUp` and `scaleDown` were added.

## 158. Panel rows reserve the value column and wrap · _v0.7.0 (styles/panel.css .fc-ap-row; styles/chem-ui.css .fc-apx-row, .fc-iso-head, .fc-iso-ion; styles/dialogs.css .fc-kv)

The owner saw the Analysis panel's "Elemental analysis" label run into its value. On 0.6.0 the Properties rows cut long values with an ellipsis and truncated labels at 240 px. Every label and value row is now a grid of `minmax(0, max-content) minmax(min(<reserved>, 50%), 1fr)`: the label takes its natural width and wraps when it must (`overflow-wrap: anywhere` only breaks a word longer than the column), the value column never drops below its reserved width (the `PROPERTY_ROWS` width in ch, capped at half the row), values are right-aligned with tabular figures and wrap inside their own column. Labels and values therefore cannot overlap, whatever the value text or language. Monospace was dropped from analysis values, ion labels and the isotope header (tabular figures in the UI font align digits and are narrower) and kept for SMILES and check codes. The same grid fixes the Agents and MCP dialog's key and value rows, the reaction roles rows and the Markush list, which cut paths, formulas and SMILES. In the check panel the problem code moved under its message, because an unbreakable code had squeezed German messages to three words a line.

## 159. A container query stacks long values, not JS · _v0.7.0 (styles/panel.css .fc-ap-body container fc-ap)

`.fc-ap-body` is an inline-size container. Under 340 px of content (a panel under about 372 px, which includes the 296 px default) Elemental analysis and Lipinski put the value under the label, so the second line exists from the first paint (a dash) and Taxol's value fits on it; under 250 px the isotope header stacks with a reserved line for the monoisotopic mass. The empty hint now hides as soon as a structure is in scope, in the same frame as the edit, instead of when the values arrive, so the properties no longer move up 48 px afterwards; a 25 ms sampler of every row's box saw one layout change at the edit and none when properties and the isotope pattern landed. Under 600 px of window width the panel uses `min(--fc-panel-w, 100vw)`. 1lh was avoided on purpose for older Safari.

## 160. Wrap points and the m/z row · _v0.7.0 (ui/analysis-properties.ts glued, ionMz)

`glued()` puts a no-break space between an element symbol and its percentage and between a number and its unit, on screen only (Copy Analysis text is untouched), so a wrapped Elemental analysis never leaves "C" at the end of one line and "61.89" on the next. The m/z row was a dash for every structure, because the properties reply has no `mz` key; `ionMz()` shows "[M+H]+ 854.3382" for a neutral molecule from the isotope pattern's adducts (falling back to the exact mass plus the proton, 1.007276467) and the [M] ion for a charged one (falling back to the exact mass over |charge|). "[M+H]+" is chemical notation in a `translate="no"` cell, not a string.

## 161. Ink tokens for status text in light themes · _v0.7.0 (styles/tokens.css --ok-ink, --warn-ink, --danger-ink; styles/chem-ui.css, base.css, dialogs.css, extensions.css, terminal.css, shell.css)

In the Light, Sand and 90s themes the Lipinski verdict (`--warn`) and the check counts were nearly invisible: the status colours are tuned as fills and borders on dark surfaces. The ink tokens equal `--ok-soft`, `--warn` and `--danger-text` in dark themes and are mixed toward `--text-primary` in `body.theme-light`, so dark themes look exactly as before. They are used for text only: the Lipinski verdict, the check counts and icons, `.fc-note.is-error`, error toasts, the copied tick, extension state and refusal text, chat errors and the danger button hover. Borders, dots and the find mark keep the plain colours. Left on purpose: `.fc-btn-danger` resting text (`--danger-soft`, not equal to the ink in dark themes) and `.fc-chat-tool-state` (an icon on `--ok`).

## 162. Menus that do not fit fold into More menus · _v0.7.0 (ui/menu.ts MenuBar fold, live, step, open, reveal)

At 1440 px with the Analysis panel open, Help was clipped to "H" behind the document title. The bar now ends with a More menus button (`.fc-menu-overflow`, icon `more3`) whose items are computed when it opens, one submenu per folded menu with its live items (File's recent list, View, Extensions), following FormWeb's More menus scheme; they inherit the bar floor, the 75 percent height cap and the more-below pill. `fold(room)` only toggles `.is-folded` on whole buttons from the right: `position: absolute; visibility: hidden` takes a folded button out of the flow and the tab order but keeps its width, which `fold` reads on every pass, so there is no width cache to go stale after a density or font change, and nothing is rebuilt (0 nodes added or removed over a 159-step resize sweep). Arrows, Home and End, Left and Right between open menus and Alt alone skip folded buttons through `live(i)` and `step(from, dir)`; opening a folded menu (Alt+letter, a typed letter, F10 with File folded) opens More, reveals that menu's submenu and focuses its first row.

## 163. The title bar measures the menu row · _v0.7.0 (ui/titlebar.ts fitMenuRow; styles/shell.css; styles/titlebar.css .is-tight; app.ts)

`fitMenuRow(bar, menus)` observes the title bar with a ResizeObserver; the room for the row is the bar's content width minus three column gaps, `--fc-title-min`, the brand and the tools. If every menu fits, nothing changes; otherwise `.is-tight` hides the brand name, folds the Analysis label to its icon and tightens the buttons (the set of the 1439 px breakpoint), and then menus fold from the right. The callback runs after layout and before paint, so no frame shows an unfitted row, and only the title bar is observed, so there is no ResizeObserver loop. It refits on `document.fonts` `loadingdone`. The brand and tools columns became `max-content`, because `auto` let the grid squeeze the tools and threw the arithmetic off; the menu row is `overflow: clip` with a 3 px negative margin and padding so focus rings are not clipped, and the 0.6.0 wheel scroller is gone. `.is-tight` is scoped to `:root:not(.has-native-menus)`, so the macOS system menu path is untouched. Results: in English at 980 px Window, Extensions and Help fold, at 1024 and 1180 Extensions and Help, from 1280 all twelve show (tight at 1440); German folds a little more. 1180 folds one more than 1024 because the 1099 px breakpoint lowers the title minimum from 160 to 96 px; left so above 1100 px the stated minimum holds.

## 164. Escape goes to an open bar menu first · _v0.7.0 (canvas/view.ts ours; ui/menu.ts menuBarOpen)

The canvas listens for keys on window in the capture phase, and its `ours()` guard checked modals and the context menu but not bar menus, so with the canvas focused the select tool took Escape (clear selection) and stopped it before `MenuBar.key` saw it: File stayed open. Arrow keys could also reach the tool while a bar menu was open. `ours()` now also returns false when `menuBarOpen()`.

## 165. Grid lattices, the window default and snap state · _v0.7.0 (canvas/grid.ts latticeOf, cleanSpec, withType, docSpec, resolveGrid, windowGrid, snapOn, onGridChange)

The owner asked for grid types, patterns and sizes. A drawing's grid is `style.grid` (`{type, spacing, major, strength}`), read straight from `doc.style.grid` by `docSpec`, never through `resolveStyle`, so presets and object overrides never carry a grid; the style already holds `units` and `background`, there is one per document, "Apply to This Drawing" is one `set` op and one undo step, and new pages need nothing. A document without it shows the window default and writes nothing, so old documents load and save unchanged (a new drawing stays at revision 0). The window keeps `formchem.showGrid` (default on), `formchem.snapToGrid` (default off) and `formchem.gridDefault` (lines, 7.2 pt, major 5, normal) in localStorage with one change event that also follows `storage`. Spacing is stored in points or `"bond"`: the square family defaults to 7.2 pt (the old fixed step) and the isometric and hex family to the bond length; switching type within a family keeps the spacing, across families resets it (`withType`). Isometric and hex use the pointy orientation (vertical lines and lines at 30 and 150 degrees, hexagons with vertical sides), because FormChem's bonds and chains run at plus and minus 30 degrees. Everything is clamped through `cleanSpec`; FORMAT got no validation rule.

## 166. The grid is one svg in the paper, drawn as page paths · _v0.7.0 (canvas/grid-layer.ts GridLayer, planGrid, GRID_MIN_PX; styles/tokens.css --fc-grid-*)

`<svg class="fc-canvas-grid">` sits inside `.fc-canvas-paper`, so panning moves only the paper (zero grid mutations and zero stage childList changes over 24 wheel pans under 4x throttling). Line types draw as two page-sized paths, minor and major, with `crispEdges`, because a Chrome SVG pattern with a fractional tile size or offset is resampled and every 1 px line becomes a 2 px blur; the segment count depends on page size and spacing, not zoom (about 3000 for hex on Letter), with a pattern fallback above 12000. Dots and crosses use one pattern tile. Every attribute is patched through `setAttr`, keyed on type, spacing, major, strength, zoom, sub-pixel offset and page size, so only zoom or a grid change touches it. Under 4 px a minor cell hides; square grids coarsen by the major count (or 5) and isometric by 2, and hex hides, since no sub-lattice of a honeycomb is a useful honeycomb. The ink is page-relative (`--fc-grid-ink` and the strength tokens), not the theme's `--grid-color`, which several themes set to 4 to 6 percent white and which vanished on the white sheet; the dark page filter inverts it with the paper, so no extra rule was needed.

## 167. Snapping keeps bond geometry and lands lattice atoms · _v0.7.0 (canvas/grid.ts snapStart, snapPoint, settlePoint, latticeDirections, snapRingCentre, snapShift; canvas/tools)

New structures start on a grid point (bond click and drag, chain, ring centre). On square grids bonds and chains keep the bond length and the 15 degree steps, so only the start atom is on a point and the rest settle only within 2 percent of a cell. On isometric and hex grids whose spacing equals the bond length, bond directions snap to the lattice directions (30 + 60k degrees; on hex only the three that lead to corners from that corner's parity), chain axes to multiples of 60, the start corner is chosen so the first bond leads to a corner, and a chain whose first atom would land on a hexagon centre is mirrored; six-membered rings dropped on empty canvas turn 30 degrees and centre on a lattice point (on hex a hexagon centre), so all six atoms land on points. Moves snap the grabbed atom, the nearer bond end, an arrow or line end, a plus or orbital centre or the nearest box corner, and on hex keep the grabbed corner's parity so a whole structure stays on the honeycomb. Handle drags (not the arc bend) and new arrows, shapes, brackets, tables and TLC plates snap. Shift keeps its meaning (axis lock, angle steps) and snapping is skipped while it constrains; Alt bypasses everywhere, matching the bond and chain tools' free angle, which also means the arrow tool's alternate kind and the box tools' from-centre drawing come with it. Scale corners and rotation do not snap. Measured: 32 of 32 atoms on lattice points for chains, bonds and a dropped benzene on the four lattice types; an Alt-drawn chain 0 of 12.

## 168. Grid commands, the dialog and the preferences · _v0.7.0 (app/grid-commands.ts; ui/grid-dialog.ts; ui/prefs/sections.ts; app/menus.ts GRID; canvas/context.ts; app/commands-shell.ts show-grid)

Commands: `snap-to-grid {on?}`, `grid-type {type, scope?}`, `grid-spacing {value, unit?, scope?}` (a number or `"bond"`), `grid-settings {type?, spacing?, unit?, major?, strength?, scope?}` (no params opens the dialog) and the radio items `grid-lines`, `grid-dots`, `grid-crosses`, `grid-isometric`, `grid-isometric-dots`, `grid-hex` and `grid-hex-dots`; `scope: "default"` changes the window default instead of the drawing, and `show-grid` gained `{on?}`. View gets one `GRID` submenu in place of Show Grid, which the macOS native menu builds from the same definitions, and the empty-canvas menu gains Snap to Grid and Grid Settings. The dialog's scrim is `fc-scrim-clear` (transparent, no blur, dialog on the right), so `setGridPreview` shows the change on the page, cleared on Cancel, Escape and close. app.ts keeps the stage's `is-gridless` class in step through `onGridChange`. The unused `GRID_TYPE_COMMANDS` list was removed at integration.

## 169. One save path for every exported file · _v0.7.0 (app/save-file.ts saveFile, saveFiles, safeFileName)

`saveFile({name, mime, data, kind})` shows the native save dialog in the desktop shell (`plugin:dialog|save`, as Save As does) and asks the engine to write through `POST /api/files/write` with `picked: true` (backend log 115); in a browser it downloads a Blob. `saveFiles` (Each structure) asks for one folder with `plugin:dialog|open {directory: true}` and writes each file. A cancelled dialog returns `{saved: false}` and shows nothing. The last folder is kept in `formchem.saveFolder` and offered as the next default. `dialog:allow-save` and `dialog:allow-open` were already in the capability, so nothing changed there. Export SMARTS moved onto this path, so it saves a file in the desktop app instead of copying (entry 147 is superseded).

## 170. The drawing inside a picture is a plain document · _v0.7.0 (app/embedded-source.ts subsetDocument, sourceText, readSourceText, embedInSvg, embedInPng, extractSource, SOURCE_MIME)

The payload is a document.json with one page and only the exported objects, `meta.embedded = {scope, from}`, under `application/x-formchem+json`, the same mime the clipboard uses, so a picture's source and a clipboard payload paste through one reader. `subsetDocument(doc, page, pick, scope)` takes the whole page, a list of top-level objects or the canvas selection (a partly selected fragment keeps only its selected atoms and the bonds between them; groups bring their children; reaction steps keep only included members). Images render in the picture, but `sourceText` leaves them and `media` out, because their bytes are not carried. Carriers match the engine's readers (backend log 116); `extractSource` sniffs SVG, PNG, PDF and EPS so the window can read a dropped or pasted file without the engine.

## 171. Pictures come from the document model, off screen · _v0.7.0 (app/picture.ts pictureSvg, PictureOptions, Picture)

`pictureSvg(doc, derived, opts)` mounts a fresh renderer on a hidden stage (fixed, off screen, visibility hidden, removed afterwards), renders the subset document with no selection, no hover and no valence warnings, and clones only the content layers (objects, bonds, atoms, text, stereo). It never reads the live canvas, so the dark page filter cannot reach an export: SVG and PNG exported with the dark page on and off are byte-identical. Class styles that matter are inlined before classes are stripped (group and flag marks 600, query and R-group marks 500, map numbers at 0.85 opacity); the screen-only hairline minimum is not exported, so exports use the true line width. Bounds are the union of the renderer's model boxes and `getBBox()` of each content layer (which catches CIP and query marks) plus the margin (6 pt by default); `crop: false` uses the fixed page rectangle for printing. Fonts: `'subset'` asks the engine for WOFF subsets and falls back to the full TTF per face, `'full'` embeds the TTF (for PNG rasterising), `'none'` embeds nothing. Scale is a percent of real size, and the SVG states width and height in pt. A placed picture that cannot be read is left out with a warning.

## 172. PNG is the export SVG drawn into a canvas · _v0.7.0 (app/picture.ts picturePng, pngSize)

The export SVG with full fonts is drawn into a canvas at `width_pt / 72 * dpi`, twice across two animation frames so the data-URI fonts inside the SVG image are in place, after `document.fonts.load` for all eight faces, because label layout measures with canvas text metrics. `embedInPng` then adds pHYs (the exact dpi), `tEXt Software=FormChem` and the iTXt source. Sizes are capped at 16384 px a side and 120 Mpx, with a warning. Against the canvas at 100 percent, a 300 dpi PNG resampled to 96 dpi differed by a mean 3.46 of 255 (antialiasing and the screen hairline minimum). PNG rasterising of an SVG with data-URI fonts in WebKit was not run.

## 173. The export dialog and the File > Export commands · _v0.7.0 (ui/export-dialog.ts; app/export-commands.ts registerExportCommands; app/menus.ts EXPORT; app.ts EXPORT_ITEMS)

Commands: `export-png` (also the title bar's main export button), `export-svg`, `export-pdf`, `export-eps` (new), `export-picture` (the dialog, starting at the last format), `export-cdxml`, `export-mol`, `export-smiles` and `print` (`Mod+P`). The chemistry exports call `GET /api/documents/{id}/export?...&as=json` and save through entry 169, showing warn and error report items in the toast. The dialog has format, scope (Whole page, Selection, Each structure), resolution for PNG, background, scale, margin and "Keep the editable drawing inside the file", remembered in `formchem.exportPicture` (never Selection as the remembered scope); its size line is an estimate from the live renderer's model boxes. The 0.7.0 placeholders in commands-shell.ts were removed; `import` stayed a placeholder for the parallel Import work (entry 185). There is no printer icon, so Print has none.

## 174. Print sizes the paper to the page · _v0.7.0 (app/print.ts printPicture; styles/print.css)

Print builds the page picture (a fixed page whole and white, an auto page as its content plus the page margins; with a selection, only the selection in its place on the page), puts it into a persistent `.fc-print-host` `<img>` as a blob SVG, which isolates the subset `@font-face` rules from the app's own Arimo, sets `@page { size: W H; margin: 0 }` in a print-only style element and prints. A browser calls `window.print()`; the desktop shell calls the existing `print_window` command (`WebviewWindow::print`), because WKWebView ignores `window.print()`. print.css hides everything but the host in print media. In Chromium the printed PDF was one A4 page with the scheme at real size.

## 175. The import report is a toast with a details panel · _v0.7.0 (ui/import-report.ts showImportReport, showImportReportOf, closeImportReport; app/documents.ts; ui/home.ts STRUCTURE_ACCEPT)

After File > Open, an upload or a recent file that was imported, `showImportReportOf(name, meta)` reads `meta.imported.report` and shows a toast ("opened with notes" or how many things were lost or changed) with a Details action for 12 s; Details opens a non-modal panel in `#overlay-root` that reuses the structure check classes (`fc-popover fc-check-panel`, z-index through `.fc-popover`) with severity counts and one row per code. It skips `.fchem` names, so a saved drawing that kept `meta.imported` does not show an old report. The Open filters gained RD, SMARTS, CXSMILES, InChI and the picture formats.

## 176. The clipboard payload is a document with a paste plan · _v0.7.0 (app/clip-data.ts extractClip, pastePlan, CLIP_MIME, CLIP_KIND)

`extractClip(doc, page, selection)` returns a mini document.json that passes `validate`: the selection, or the whole page when nothing is selected, with partly selected fragments cut to their selected atoms and stereo groups filtered, the source's resolved style, every abbreviation expansion its atoms use (nested ones too), the media records of its pictures, R-group definitions filtered to copied members, and the reaction steps whose arrow was copied, with members, coefficients and stoichiometry filtered; `meta.clipboard = {kind, from, page}`. `pastePlan(target, page, clip, {at, keepStyle, media, offset})` translates the clip so its bounds centre lands on `at` (through `translateSelection` on a Draft over the clip, so every object kind moves the way a drag moves it), gives fresh ids to every object, atom, bond, reaction and step and remaps every reference (bond ends, stereo groups, R-group members and attachments, caption targets, arrow anchors, bracket atoms, orbital atom, table cells, stoichiometry, group children, reaction members). Expansions are reused when identical, kept when their id is free, renamed otherwise. The difference between the source style and the target's goes into each pasted object's `style`, so a structure copied from a 14.4 pt drawing into a 30 pt one keeps its look. A picture whose bytes cannot be found is left out rather than pointing at nothing.

## 177. Text formats out through the export route, in through parse · _v0.7.0 (app/clip-formats.ts clipText, parseClipText, looksLikeName, looksLikeSmarts)

`clipText(clip, format)` asks `POST /api/chem/export` and falls back only on 404 or 405 to the older routes (convert, the analysis molfile and SMARTS routes, the reaction step export), so the branch worked before and after the formats engine merged; a reaction clip turns SMILES into reaction SMILES and Molfile into RXN, and one-line formats are trimmed. `parseClipText(text)` tries, in order: native JSON, reaction text (`$RXN` or `>` in the first token) through the reaction import route, everything `/api/chem/parse` detects, then SMARTS when the text looks like a query. Notes come from the import report's warn and error items only. Pasted text structures take the target's bond length and no style override. Names are not read (plan Q7 is open): a name-like text pastes as a text object with a toast saying names are not read yet.

## 178. Several clipboard flavours with platform fallbacks · _v0.7.0 (app/clip-system.ts writeClipboard, readClipboard, flavoursOfTransfer, htmlFlavour, WEB_CLIP_MIME, HTML_SOURCE_ATTR)

`writeClipboard(sync, rich, event)` first writes the synchronous flavours (text/plain SMILES from the derived cache, text/html carrying the payload, the native JSON as a DataTransfer custom type) into the copy event, or into one it raises with `execCommand('copy')`; then it writes everything through `navigator.clipboard.write` with one `ClipboardItem` whose values are promises, so Safari and WKWebView keep the user activation while the engine and the renderer work, keeping only types `ClipboardItem.supports` accepts and retrying with the basic types if the item is refused. The HTML flavour is `<div data-formchem-source="base64(JSON)"><img src="data:image/png;base64,..."></div>`: Chromium re-encodes clipboard PNGs and drops their iTXt chunk, but the attribute and the data URL survive its HTML sanitiser, so the HTML picture is the real carrier of the drawing, and in WebKit the origin-scoped custom type changes with the desktop port. Measured: Chromium writes and reads every flavour; WebKitGTK 2.52 writes the custom type as `org.webkitgtk.WebKit.custom-pasteboard-data` and reads pictures only through the Clipboard API; `image/svg+xml` is sanitised in Chromium (metadata and fonts dropped), so Copy as SVG also writes the full SVG as text/plain, which pastes back editable. Image bytes travel as data URLs in the async custom flavour up to 16 MB, otherwise paste fetches them from the source drawing while it is open. The reference suite's OS clipboard formats are not written: a web page cannot register them.

## 179. Keyboard copy and paste go through the DOM events · _v0.7.0 (app/clipboard.ts mountClipboard, choicesOf; app/commands-shell.ts cut, copy, paste; ui/paste-special-dialog.ts; app/menus.ts)

The paste event gives every flavour without a permission prompt, while `navigator.clipboard.read()` prompts in Chromium and shows a callout in WebKit, so the keyboard path uses the events and the menu commands use the Clipboard API (a click is a user gesture). The controller answers `copy`, `cut` and `paste` (and `beforecopy`, `beforecut`, `beforepaste`, which WebKit needs to enable the commands without a text selection) when no text field has focus, no dialog is open and no text outside the canvas is selected. A capture keydown listener stops the app's own dispatch of Mod+C, X and V without preventing the default. Paste lands at the pointer over the canvas, at the right-click point when it comes from the canvas menu (within 20 s), else at the view centre; repeated pastes cascade by 10 pt; one transaction each (`Paste`, `Paste Text`, `Cut`), selected. With no drawing open, paste creates one. Copy and Copy As are enabled whenever a drawing is open (an empty page gives a note). Copy As lists SMILES, CXSMILES, Molfile, InChI, InChIKey, SMARTS, SVG, PNG and CDXML (`copy-*`, with Copy as SMARTS moved in from the end of Edit), and `paste-special` (`Shift+Mod+V`) lists the ways to paste with the raw clipboard types under them. The four 0.7.0 Copy As placeholders were removed.

## 180. The desktop windows may use the clipboard from script · _v0.7.0 (src-tauri/src/main.rs chrome enable_clipboard_access)

Without it, WebKitGTK refused every script paste (`execCommand('paste')` false, `clipboard.read` NotAllowedError), so Edit > Paste and Paste Special could not work in the Linux app. `.enable_clipboard_access()` on every window makes wry set WebKitGTK's `javascript-can-access-clipboard` and auto-allow WebView2's clipboard-read permission; macOS ignores it. It is a builder method of the tauri 2 crate already pinned, so no dependency changed.

## 181. Cut, Copy, Paste and Select All are system items on macOS · _v0.7.0 (ui/native-menu.ts ALWAYS_NATIVE, NativeMenus selectstart; app/clipboard.ts)

A muda `PredefinedMenuItem` for Cut, Copy, Paste or Select All is bound to the AppKit selectors `cut:`, `copy:`, `paste:` and `selectAll:` with the system key equivalents, and goes down the responder chain to the WKWebView, which raises real `beforecopy` and `copy` (and the cut and paste pairs) events with the pasteboard data, so no Paste callout. `ALWAYS_NATIVE` makes those four predefined items always, not only while a text field has focus; `undo` and `redo` stay predefined only in text fields, because WebKit's `undo:` acts on its own stack, not on the drawing's history. In WKWebView a Cmd key first reaches the page as keydown and goes back to the menu when the page does not prevent it, so clipboard.ts now stops the app's dispatch of Mod+C, X and V on the macOS desktop too. `selectAll:` outside a text field fires `selectstart` on the body; NativeMenus cancels that (only with no pointer button down, no text field focused and the body as target) and runs `select-all`, which selects the drawing. Evidence: WebKitGTK 2.52 driven with `webkit_web_view_execute_editing_command`, the GTK counterpart of the selectors, fired trusted copy, cut and paste events and a cancellable `selectstart`. With "Menus in Window" on macOS sets no menu, so Tauri's default macOS menu, with the same predefined items, applies. The canvas right-click Paste still reads through the Clipboard API and may get WebKit's Paste callout.

## 182. Command state reaches the engine within 120 ms · _v0.7.0 (app/catalogue.ts mirrorCatalogue, STATE_MS)

The full mirror ran on registry changes, live reconnects and every two minutes, so the engine refused `undo` and `duplicate` for agents right after a keyboard paste. Besides it, a state pass now runs at most 120 ms after a transaction, reset, derived, dirty or saved event of the active document (preview events ignored), a change of active document, `COMMAND_STATE_EVENT` (selection, client, panels, grid, dark page) and `registry.onRun`; it diffs enabled and checked flags against what was last sent and posts only the changes to `POST /api/commands/state` (backend log 129). The full mirror's signature now includes `checked`. Measured: `undo` enabled in the engine 0.096 s after a keyboard redo.

## 183. Standardise: a client, a dialog with a preview and one command · _v0.7.0 (engine/standardise-api.ts standardiseApi; ui/standardise-dialog.ts askStandardise; app/standardise-command.ts registerStandardiseCommand; app/canvas.ts; app/menus.ts)

Structure > Standardise... (after Check Structure) opens a checklist of the steps with their methods as tooltips, the scope sentence (the selection, or every structure on the page together) and before and after SMILES from a preview call; Apply re-runs the route and commits its ops through `client.commit` as one undo step after checking that no fragment changed meanwhile, as engine commands do (entry 141). The chosen steps are kept in `formchem.standardise.steps`. `standardise {steps?}` without steps opens the dialog and so waits for the person; with steps it runs directly. Step labels come from the engine and pass through `t()`; the result toast lower-cases them only in English, because German capitalises nouns.

## 184. Duplicate goes through the paste plan · _v0.7.0 (app/canvas-commands.ts duplicate)

Duplicate now runs `extractClip` and `pastePlan` with a 10 pt offset, so the copy keeps stereo groups, R-groups, expansions and reaction steps with remapped ids. The older `duplicateSelection` in canvas/tools/select.ts still serves Alt-drag and drops fragment-level data; it is worth moving onto the plan.

## 185. File > Import inserts files into the open drawing · _v0.7.0 (app/import-files.ts mountImport, freeSpot; app/clipboard.ts insert, insertDrawing; app/documents.ts dialogOpenPaths; app/commands-shell.ts import; ui/import-report.ts)

File > Import... (`import {path?}`) picks one or more files (the Open list: `OPEN_EXTENSIONS` in the desktop dialog through `dialogOpenPaths(multiple, title)` in app/documents.ts, `STRUCTURE_ACCEPT` in the browser), asks the engine to read each one without opening it (`POST /api/documents/import`, backend log 132) and inserts it into the active drawing, a new one only when none is open, through the clipboard's paste plan: `ClipboardApi.insert(clip, {label, keepStyle, spot, alsoSelect})` gives fresh ids, carries expansions, media and reactions, and keeps earlier plans of the same run selected. Each file is one undo step ("Import [name]"), and everything a run brought in stays selected and is revealed. app/import-files.ts `freeSpot()` places a file to the right of the page content (top aligned) when it fits inside the page margins, else below it, else at the first free spot found in bond-length steps with a two-bond gap to every object box, else below the content past the page bottom (the drawing grows; nothing overlaps); auto-size pages always take the right. Chemistry files take the target drawing's style, as pasted SMILES does; `.fchem` files and pictures keep theirs per object, as a native paste does. The import report shows with "imported with notes". There is no shortcut, because Ctrl+Shift+I opens the browser and webview inspector. The `later()` placeholder and the last 0.7.0 LATER text are gone.

## 186. Stylesheets, icons and strings of 0.7.0 · _v0.7.0 (styles/clipboard.css, styles/standardise.css, styles/print.css, index.html, ui/icons.ts, i18n/keys/part07.json, part08.json)

Three stylesheets were added and linked in index.html (standardise.css and clipboard.css after chem-ui.css, print.css after terminal.css); every z-index still comes from tokens. The new icons are `scale`, `scaleUp` and `scaleDown`; the grid, dark page, export and clipboard commands reuse existing glyphs. The i18n scanner was taught template placeholders and the `h()` and `x()` wrappers (backend log 131), which found 282 more strings; `i18n/keys/part07.json` keys them (the 0.7.0 strings and older Home, Help, About, Agents, Chat, Preferences and stoichiometry texts the scan could not see), and `NOT_TEXT` with three narrow `NOT_TEXT_RE` rules keeps code, MIME types, font names and report lines out of the scan. No scan can see the texts the engine writes and the window shows (import and export report items, structure check, Standardise, balance, Markush, stereo and file errors), so `part08.json` keys them as the window renders them, with pattern keys for counts and names; it also holds whole-sentence keys for the toasts built from pieces (import, scale, copy, paste, export), which `KEYED_WHOLE` keeps out of the scan so translators can reorder name, count and format. `part09.json` keys File > Import and its engine messages. The parallel translators add the 25 languages. Command and parameter descriptions stay English agent text.

## 187. The window draws agent pictures with the export renderer · _v0.8.0 (app/agent-window.ts render, rasterise, DEFAULT_DPI, DPI_RANGE, MARGIN, SECOND_PAINT_MS; app/picture.ts pictureSvg, pngSize; app/embedded-source.ts subsetDocument)

The engine sends the whole document and its derived cache with the `render` window tool (backend entry 134), so the window never needs the drawing to be open or active. `subsetDocument(doc, page, ids)` cuts the objects asked for (or the page), and `pictureSvg` draws them off screen with the same code as File > Export, in the person's display preferences (`display()` from app/canvas.ts, now exported), so the agent sees exactly what the person would export: wedges, aromatic circles, arrows, plus signs, text and brackets. The background is white by default (black on white reads best for a model), fonts are subset through `/api/pictures/fonts` as in export because an SVG drawn as an image cannot use the page's fonts, and `embedSource` is off. Width and height fit by scale for SVG and by dpi for PNG (18 to 1200). PNG is rasterised here rather than with `picturePng`: that waits on requestAnimationFrame, which never fires in a hidden or background window, and the agent would hang. The image is painted twice 30 ms apart with setTimeout, because the embedded fonts of an SVG image can be ready only after its first paint.

## 188. selection and show are window tools too · _v0.8.0 (app/agent-window.ts selected, show, registerAgentWindow)

`selection` answers the active drawing's id, page, the fragment and object ids touched by the selection (`fragmentsTouched` plus whole objects) and the atom and bond keys, for `render {scope: "selection"}` and `get_structure {selection: true}`. `show` attaches a drawing the engine made or opened for an agent, leaves Home and activates it when the window did not have it yet or when asked to focus; it is idempotent, because the engine cannot know which drawings a window holds (backend entry 136). Their answers are agent-facing English, sent back to the engine, never shown in the window, so they need no i18n keys.

## 189. Window modules add their own window tools · _v0.8.0 (app/window-tools.ts addWindowTool, windowTool, ADDED; app.ts)

`windowTool` answered `run_command` and the extension tools from one switch in window-tools.ts. A small registry lets a module answer its own tool without window-tools.ts importing the canvas or the picture code: `addWindowTool(name, fn)` returns its remover, `windowTool` looks there after `run_command`. app.ts calls `registerAgentWindow` right after `answerWindowTools`.

## 190. The window mirrors the engine's call log · _v0.8.0 (app/agent-calls.ts AgentCalls, agentCalls, CALLS_CAP, WINDOW_TOOLS, parse)

One store per window, filled by `GET /api/agents/calls` whenever the live socket opens and kept current by `agentCall`, `agentUndoable`, `agentAccess` and `agentCallsCleared`, capped at the engine's 400. `undoable(call)` is true only for the call the engine named on top of that drawing's undo stack, so the panel never offers an undo the engine would refuse. Each `call` event carries `touched`: all objects for a new call, or only those added by a newly attributed transaction (else all again), so marks flash what changed now, not the whole history of the call. `ended` marks the moment a running call finishes.

## 191. Agent activity is one panel built once and patched by row · _v0.8.0 (ui/agent-activity.ts AgentActivityPanel, SHOWN, ACTIVITY_OPEN_KEY, duration, clock)

The panel sits absolutely in `.fc-stage` at the bottom right, at `--z-local-5`, so it floats over the canvas without moving it. Rows are keyed by call id through `patchList`; an update of an existing call patches only that row's text, status and buttons, so a running call that ends does not rebuild the list (checked with a MutationObserver: the first row stayed the same element across updates). At most 200 of the 400 kept calls are shown, with a line that says so. Each row shows tool, argument summary, duration, status, agent, drawing title and time, the first line of the result as its tooltip, Undo when the store says so, and "Undone" struck through after. The agent filter, Clear, and a strip of stopped agents with Allow again sit above the list. Whether it is open survives a reload (`formchem.agentActivityOpen`).

## 192. The editing chip shows who is changing this drawing, with Stop · _v0.8.0 (ui/agent-chip.ts AgentChip, LINGER_MS, LOOK_BACK)

The person must be able to see who is changing the drawing in front of them and stop it in one click. The chip lives in `.fc-doc-slot` beside the document title and shows for a writing call on the active drawing (its doc matches, or it is a window tool, which has no doc until its transaction arrives) while it runs, and for 3 s after it ended with a transaction; never for a stopped agent or an undone call. The newest 40 calls are looked at. It also sets `.fc-stage.is-agent-editing`, which lights the canvas edge with `.fc-stage::after` (no other rule used that pseudo-element). The chip's main button opens Agent activity, Stop calls `POST /api/agents/stop`. One timer re-checks when the next linger ends, so nothing polls.

## 193. What an agent changed flashes in a keyed marks layer · _v0.8.0 (canvas/agent-marks.ts AgentMarks, FLASH_MS, FADE_MS, PAD_PT)

A document layer `fc-agent-marks` (`view.docLayer`, `Keyed`, like the Find marks) holds one rounded rectangle per touched object around its bounds (`objectBounds` with the renderer's own box when it has one), padded 3 pt, for 2.2 s, then a 0.4 s fade. A mark whose box did not change is not re-patched. Under reduced motion the fade is skipped and the mark is simply removed, and the chip's pulse and the edge animation are off (computed `animation-name: none` checked).

## 194. Wiring Agent activity, and flashing what was drawn into a new drawing · _v0.8.0 (app/agent-activity.ts mountAgentActivity, reveal, PENDING_MS, PANEL_GAP; app.ts; app/menus.ts)

`mountAgentActivity` builds the panel, the chip and the marks, registers the `agent-activity` command (Window menu after Agents and MCP, icon `history`, checked while open) and starts the store. A row click activates the call's drawing, selects what it changed (fragments whole, other objects by id), reveals the box clear of the panel and flashes it; when the drawing is not in this window or the objects are gone, a toast says so. A call that creates a drawing sends its transaction before `show` activates that drawing, so its touched ids used to be dropped as "another drawing"; they now wait per drawing and flash when it becomes active within 10 s (integration fix 6b9dc2e).

## 195. The Agents dialog carries the token · _v0.8.0 (ui/agents-dialog.ts SETUP, TOKEN_HOLDER, token)

The setup lines for Claude Code (`--header "Authorization: Bearer ..."`), Codex (`http_headers`) and Cursor (`headers`) are filled with the token from `GET /api/agents/token` (window key), or `<token>` when the call fails; the install and Claude Desktop notes say the token is written or sent for you. Two notes say HTTP needs the token and what Agent Activity does, and a button opens it. The dialog is the one place the window shows the token, because it is where the person copies setup lines.

## 196. The copied prompt explains the token without holding it · _v0.8.0 (ui/chat-panel.ts PROMPT)

The chat panel's prompt for an outside agent named only the MCP URL, so such an agent hit the 401 and had to read the error to recover. It now says the endpoint needs the agent token, from `./formchem agents token` in the FormChem folder, or to connect with `./formchem mcp`. The token itself stays out of the prompt: it would sit in the clipboard and in agent transcripts.

## 197. A lone hydride is written hydrogen first · _v0.8.0 (canvas/render/label.ts labelSide; chem/valence.ts HYDRIDE_FIRST)

`labelSide` put the hydrogens of any unbonded atom on the right, so reaction SMILES drew water as OH2. It now uses the rule chem/valence.ts already had for formula text: O, S, Se, Te, F, Cl, Br and I write their hydrogens first; N, P and C after (NH3, CH4, NH4+). Only an atom with no neighbour and no typed label is affected. `HYDRIDE_FIRST` is exported for it, and the engine measures the box the same way (backend entry 162). Checked in the window and in the render tool: H2O, H2S, HCl, HF, HBr, HO-, NH3, CH4, NH4+.

## 198. Engine messages after a translated prefix are translated too · _v0.8.0 (app.ts errText; app/clipboard.ts, canvas-commands.ts, chem-commands.ts, standardise-command.ts, documents.ts, export-commands.ts, reaction-commands.ts; ui/agent-chip.ts, agent-activity.ts; ui/prefs/index.ts, agents-dialog.ts, updates.ts; canvas/tools/image.ts, ui/home.ts, ui/stoich-panel.ts)

A toast read "Could not ...:" in the person's language and then the engine's sentence in English. Each module's local `errText` now returns `t(message)`, so an engine sentence with a key translates and any other passes through unchanged. The shared `errText` in ui/prefs/store.ts stays raw, because updates.ts matches it against a regular expression, and is wrapped `t(errText(e))` at its seven display sites; the three inline `e.message` toasts get `t()` too. Not changed: extensions/host.ts (extension errors also go back to agents) and app/agent-window.ts (its answers go to the engine for the agent).

## 199. Analysis warnings and Standardise details translate one by one · _v0.8.0 (ui/analysis-properties.ts; ui/standardise-dialog.ts; styles/chem-ui.css .fc-apx-note-item; styles/standardise.css .fc-std-part)

A joined sentence of several warnings has no key, so it never translated. The Analysis note now patches each warning as a keyed `.fc-apx-note-item` span (`patchList`), and the Standardise dialog splits a step's `detail` on "; " into `.fc-std-part` spans keyed by index; CSS draws the separators (`+ ::before` with a space or "; "), so the look did not change and the engine's API did not either.

## 200. The agent activity stylesheet and the strings of 0.8.0 · _v0.8.0 (styles/agent-activity.css; index.html; i18n/keys)

agent-activity.css (linked in index.html after standardise.css) styles the panel, the chip, the stage edge and the marks from tokens only (`--z-local-5` for the panel, accent mixes for the chip and the edge) with one `prefers-reduced-motion` block. No icon was missing: `agent`, `close`, `undo`, `stop` and `history` existed. The chip and panel strings use the named placeholders `{agent}`, `{tool}`, `{n}` and `{total}`, replaced after `t()`, so their keys keep the names as written; `./formchem i18n scan` does not see them and they are listed in the integration notes for the keys. The undo labels of agent calls (Draw from SMILES, Add atom and the rest) come from the engine and show in Edit > Undo.

## 201. names-api is the only caller of the names routes · _v0.9.0 (engine/names-api.ts namesApi, NAMES, StructureFromName, NamesOfStructure, NameItem, confidence, notes)

As with reactions-api and analysis-api, one module owns the shapes of `/api/names/to-structure`, `/to-name`, `/engines` and the insert route, and normalises what comes back (unknown confidence values read as `none`, missing notes as an empty list), so the dialog, the Name section, Copy Name and the paste path never parse engine JSON themselves. `insert` exists for completeness; the window's own inserts go through its client (entry 203).

## 202. Structure from Name previews live in a dialog of fixed height · _v0.9.0 (ui/name-dialog.ts NameDialog, nameDialog, resolveName, confidenceLabel, methodLabel, engineLabel, DEBOUNCE_MS, PX_PER_POINT; styles/names.css)

The dialog resolves the name 220 ms after typing pauses (requests that come back out of order are dropped) and shows the preview, the formula, the confidence, the method and "FormChem names 0.9.0", the notes (what was assumed) or the refusal with the unread part marked. The preview reuses the template library's SVG thumbnail renderer (`templateThumb`, `thumbBounds`) instead of mounting a canvas, scaled by the fragment's own bounds at 2.6 px per point and capped by the box, so a small molecule is not blown up and a large one fits. The message area is reserved, so the dialog stays 504 px tall through every state (measured): the empty prompt, a preview, a refusal and the medium-confidence note do not move the buttons. Method and confidence labels are translated through `t()`; the engine's note and refusal texts are passed through `t()` too, with their English as the key.

## 203. The window inserts a name through its own client · _v0.9.0 (ui/name-dialog.ts insertStructureFromName, insertName; ui/template-dialog.ts placeTemplateOps, TemplateHooks)

The resolved fragment is placed with `placeTemplateOps` and the same hooks object Insert Template uses, so selection and placement match Insert Template exactly, and the change is one undo step labelled "Insert Structure from Name: [name]". The engine's insert route (with the 0.8.0 agent placement in free space) is for agents and other clients; the window wants the person's view, not free space somewhere on the page.

## 204. A pasted name is offered, not inserted · _v0.9.0 (ui/name-dialog.ts offerName; app/clipboard.ts ClipboardDeps.pasteName, pasteFlavours; app/clip-formats.ts looksLikeName; app.ts)

Spec 16.3 asks for a one-line confirmation before a pasted name becomes a structure, because a pasted word that happens to be a name ("caffeine" in a sentence) should not silently turn into a drawing. `offerName` resolves the text first; when it reads, it opens Structure from Name pre-filled with the preview, confidence and method, and Enter draws it as one undo step; when it does not, it answers false and the text pastes as text with the short note. The 0.8.0 toast that said names were not read yet left the code; its locale entries can go.

## 205. The Name section and Copy Name · _v0.9.0 (ui/analysis-name.ts mountAnalysisName, NameSection, nameSource, nameTitle, currentNameSection, DEBOUNCE_MS; ui/analysis-panel.ts; app/name-commands.ts registerNameCommands, nameCommandDefs, copyName, namedFragments)

The section is mounted once above Properties and patched with `patchList` per name row (Common name, Systematic, each with its method label), debounced 160 ms behind the selection, with its pending state on the existing nodes, so opening the panel or changing the selection removes no node (checked with a MutationObserver). A structure the namer refuses shows the engine's reason instead of a blank. `copy-name` (Edit > Copy Name) copies the first name (`kind` trivial or systematic picks one), and every copied name was checked to read back to the same InChIKey for aspirin, isobutanol, benzoic acid and cholesterol. `insert-name` replaced the 0.9.0 placeholder in commands-shell.ts, since the registry throws on a duplicate id.

## 206. A spectrum is an object kind that knows the zoom · _v0.9.0 (canvas/render/objects.ts ObjectCtx.scale, ObjectKindDef.scaled, watch; canvas/render/renderer.ts setViewport; canvas/render/spectrum.ts spectrumKind)

Every other object kind draws the same at any zoom, so the renderer never told kinds the zoom. A spectrum must ask for finer data when the person zooms in, so the context gained `scale` (a power-of-two bucket, 2 to the power of round(log2(zoom x device pixel ratio))), kinds can declare `scaled` (re-render when the bucket changes, not on every wheel tick) and `watch` (a subscription the renderer holds for the kind and drops on destroy; spectra subscribe to their data cache). The bucket keeps wheel zoom to one re-request per doubling. `docCtx` (bounds and hit testing) has no scale, so those paths read the cache and never request.

## 207. Spectrum data is cached by range and points, never stored · _v0.9.0 (canvas/render/spectrum-data.ts SpectrumCache, spectrumCache, pointsFor, sourceSig, shown, otherModes, MIN_POINTS, MAX_POINTS, MAX_ENTRIES)

Points come from the engine's data route and are never written to the document (FORMAT.md). The cache key is the drawing, the object, a signature of its source, the y mode, the range and the points bucket (the plot width times the scale, 64 to 8192); 96 entries are kept. While a finer request is in flight the best cached resolution is drawn, and one `epoch` bump per settle (microtask-batched) re-renders. At integration a y-mode toggle or an edit of the structure behind a predicted spectrum still changed the key and drew "Loading spectrum" for a moment; the cache now keeps the last points per object and y mode as a fallback (`shown`) and fetches the other y mode ahead (`otherModes`), so neither adds a status node and the trace keeps its node.

## 208. The plot is keyed groups, and the trace keeps its node · _v0.9.0 (canvas/render/spectrum.ts plotSpecs, pagePaint, wantFor, tracePath; canvas/render/spectrum-axes.ts frameOf, ticks, niceStep, decreasingX, defaultX, xTitle, yTitle)

A spectrum renders as `g.fc-spec-axes`, a clip path, `g.fc-spec-traces` (overlays, then the main trace, one path each), `g.fc-spec-ann` and `g.fc-spec-status`, so when finer data arrives only the trace path's `d` changes (checked: the same node before and after a canvas zoom, `d` from 7586 to 60588 characters). `plotSpecs` is shared by the page and the editor, so both draw the same plot. Ticks are nice steps (1, 2, 2.5, 5 times a power of ten); the default direction per technique (IR, Raman and NMR decreasing, UV-Vis and MS increasing) is only a fallback, because the engine's `view.x_from` already says which value is at the left. Axis titles prefer the engine's labels and show cm-1 as cm⁻¹. The axes group is patched by position, not by key: a y-mode toggle re-creates the tick labels, tick path and title in one frame; not visible, but not keyed either (known).

## 209. Peak labels follow the technique · _v0.9.0 (canvas/render/spectrum.ts peakSpecs, integralSpecs, integralCurve, multipletSpecs, msAutoLabels, rotated, MS_LABELS)

NMR peak and multiplet labels sit in a top row with kinked leaders, as journals print them, because NMR lines crowd; IR labels in transmittance hang under the dips, since bands point down; an MS spectrum without picked peaks labels its 8 strongest sticks that do not collide. Integral curves are cumulative sums over the decimated points in the range, for display only; the values shown are the engine's. Labels use the class `fc-spec-text`, not `fc-text` (entry 220). At the default 360 by 187 pt size, 1H multiplet labels can touch (known).

## 210. Atom links both ways, in an overlay layer · _v0.9.0 (canvas/spectrum-links.ts spectrumLinks, LinkStore, SpectrumLinkLayer, mountSpectrumLinks, focusForAtom, focusForMark, marksOf, pageSpectra, PAD_PT)

Hovering an atom lights every peak, integral and multiplet linked to it in every spectrum on the page; hovering a mark's label on the page or a row in the editor rings its atoms. The highlights live in their own document layer (`fc-spec-links`), not in the object specs, so they never reach exports or the object renderer's keys, and the store holds only the focused marks and atoms and the atoms pending a link. A mark links to atoms of one structure (`{object, atoms}`), as FORMAT.md defines.

## 211. The Spectrum editor docks beside the canvas and patches its plot · _v0.9.0 (ui/spectrum-panel.ts mountSpectrumPanel, openSpectrumEditor, closeSpectrumEditor, setSpectrumEditorMode, spectrumEditorTarget, spectrumEditorRange, MODES, PEAK_SNAP_PX, IDLE_MS; canvas/tools/select.ts OBJECT_OPEN_EVENT)

The editor is a third workspace column built once, with its own plot from `plotSpecs` in `currentColor` so it follows the UI theme (the page plot follows the dark page filter like structures). Double-clicking a spectrum on the canvas dispatches `formchem:object-open`, which the editor listens for, so the select tool knows nothing about spectra. Modes: wheel zoom on x, drag to pan, Shift-drag or the box tool to zoom, double-click or Fit to reset, pick peaks over a dragged range, click to add a peak (snapping to the local extremum within 8 px) or a label to remove it, integrate a dragged range (NMR), type an integral's value. "Show this range on the page" commits `view.x_from` and `x_to`, or clears them at the full range. Opening it removes no node from the workspace (checked), and the plot's trace node is kept through zoom and pan.

## 212. Linking a peak: the selection first, else clicks on atoms · _v0.9.0 (ui/spectrum-panel.ts link mode; chem/spectrum-ops.ts linkOps, removeMarkOps, marksLinkedTo, findMark)

Link to Atoms links at once when the selected atoms lie in one structure, which is the quick path. Otherwise the editor waits for clicks on atoms in the drawing: they are captured before the active tool sees them, toggle with dashed rings, and Done or Enter commits one transaction ("Link Peak to Atoms"), Esc cancels. Capturing before the tool means a click to link never draws a bond by accident.

## 213. The engine picks and integrates; the window commits views and links · _v0.9.0 (engine/spectra-api.ts spectraApi, readSpectrumData, sourceDoc, editOf; chem/spectrum-ops.ts addPeakOps, viewOps, yModeOps, setList; app/spectrum-commands.ts registerSpectrumCommands, SPECTRUM_COMMAND_IDS)

Peak picking and integration need the full-resolution points, which only the engine holds, so `pick-peaks` and `integrate` call the routes and the engine applies the transaction (one undo step, sent with `client` so the window recognises its own change); a hand-placed peak, links, the view range and the y mode are plain document edits the window commits itself. During development a local stub (`engine/spectra-stub.ts`, behind a localStorage switch) stood in for the routes; at integration it was deleted with its branches in spectra-api.ts and the op builders only it used (`pickedPeakOps`, `integralScale`, `addIntegralOps`, `integralValueOps`). Every spectrum command takes `object` and otherwise uses the selected spectrum, then the one open in the editor, then the only spectrum on the page.

## 214. Spectrum files come in through Open and Insert · _v0.9.0 (app/spectrum-import.ts importSpectrumFile, SPECTRUM_EXTENSIONS; app/documents.ts OPEN_EXTENSIONS; ui/home.ts STRUCTURE_ACCEPT)

File > Open needs nothing new: the engine opens `.jdx`, `.dx` and `.jcamp` by extension. But the desktop Open dialog's filter listed no spectrum type at all and Home's accept list lacked `.jcamp`, so both gained them. Insert > Spectrum from File (`open-spectrum`) runs `/api/documents/import` (upload in the browser, a path from the desktop dialog) and then the clipboard's insert path, like File > Import, so the media data URL is uploaded and the paste plan remaps the ids.

## 215. Exports and copies wait for spectrum data · _v0.9.0 (app/picture.ts spectraReady, pictureSvg; canvas/render/spectrum.ts preloadSpectrum; engine/spectra-api.ts sourceDoc)

The off-screen export renderer draws synchronously, but spectrum points arrive asynchronously, so `spectraReady` preloads every spectrum at the export scale (with a time limit) and then sets the renderer's viewport at that scale, so the cache hit is exact and the exported SVG or PNG carries the trace. Copy as picture and selection exports render a subset document with its own id; `sourceDoc` asks `meta.embedded.from` or `meta.clipboard.from` first so the engine finds the object (object ids are unchanged in those subsets).

## 216. Copy and paste carry spectra · _v0.9.0 (app/clip-data.ts extractClip, pastePlan)

Copying a measured spectrum carries its media entry like an image. Pasting remaps `source.media`, a predicted source's fragment, and every peak, integral and multiplet atom link to the pasted ids, and gives the marks fresh `k` ids, because FORMAT.md puts them in the document's id space and pasting into the same drawing would otherwise duplicate them. The jcamp and specview branches made the same change; the integration kept one, the one with fresh mark ids.

## 217. The NMR commands find the structure and wait for the new object · _v0.9.0 (app/nmr-commands.ts registerNmrCommands, structureOf, predictedOf, arrived, ARRIVE_MS; engine/nmr-api.ts nmrApi)

`predict-nmr-1h`, `predict-nmr-13c` and `nmr-refresh` (Analysis menu; refresh also on a predicted spectrum's context menu) post to the engine's document routes, which apply the transaction. The structure is the `object` parameter, else the fragments of the selection (a selected predicted spectrum stands for its own fragment, so predicting 13C right after 1H still works), else the only fragment on the page; with two structures and none selected the commands are off. After the engine applies the change the command waits up to 3 s for the object to reach the mirror, then selects and reveals it, and toasts the method and version. Refresh says so when nothing changed.

## 218. Predicted spectra name their method on the page and in the editor · _v0.9.0 (canvas/render/spectrum-axes.ts spectrumTitle, nucleusText; ui/spectrum-panel.ts)

Every computed number the person sees shows its method and version (turn brief). The page title of a predicted spectrum reads "Predicted ¹H NMR, 400 MHz (FormChem increments 0.9.0)", and the editor header "1H NMR · Predicted · FormChem increments 0.9.0 · 400 MHz", also as its tooltip; a predicted overlay over a measured spectrum is drawn in its own colour with a legend row.

## 219. Menus and the spectrum context menu · _v0.9.0 (app/menus.ts SPECTRUM; canvas/context.ts)

Edit gains Copy Name after Copy As; Insert gains Structure from Name after Structure from SMILES and, last, Spectrum from File; Analysis gains Predict 1H NMR Spectrum, Predict 13C NMR Spectrum and Refresh Predicted Spectrum, and a Spectrum submenu (Edit Spectrum; Pick Peaks, Integrate; Link Peak to Atoms, Unlink Peak; Transmittance or Absorbance, Export Spectrum). Right-clicking a spectrum puts the commands that apply to it above the selection items: Integrate for NMR, the y-mode toggle for IR, Raman and UV-Vis, Refresh for a predicted one. No 0.9.0 placeholder is left in commands-shell.ts; the 0.10.0 ones stay.

## 220. The dialog text rule stays off canvas text · _v0.9.0 (styles/dialogs.css p.fc-text)

`.fc-text { font-size: var(--fc-13) }` in dialogs.css also matched SVG text with the class `fc-text` on the canvas (the default class of `label()`, TLC Rf and lane labels, captions) and overrode their font-size attribute on screen; exports were fine because classes are stripped there. Every HTML user is a `p.fc-text` (updates, the help dialogs), so the rule became `p.fc-text` (and `p.fc-text a`, `p.fc-text .fc-key`); `.fc-canvas .fc-text` in canvas.css is untouched.

## 221. Stylesheets, icons and strings of 0.9.0 · _v0.9.0 (styles/names.css, styles/spectrum.css; index.html; ui/icons.ts spectrum, peakPick, integral, boxZoom)

names.css (after templates.css) and spectrum.css (after stoich.css) use tokens only. Four icons were added, `spectrum`, `peakPick`, `integral` and `boxZoom`; the rest (hand, add, zoomFit, fitView, download, link, unlink, delete, close) existed. New window strings are listed per file in the integration notes for the keys; the axis titles, "Predicted", "Loading spectrum" and "Spectrum unavailable:" are drawn into the drawing and, like other drawing labels, are not translated. The engine's NMR and spectra warning and error texts are English sources passed through `t()`.

## 222. 3Dmol.js loads only when a 3D view opens · _v0.10.0 (ui/view3d-lib.ts load3dmol, webglAvailable, Lib3d, Viewer3d, Model3d, Atom3d; types/3dmol.d.ts)

The startup budget does not allow 581 kB of viewer for people who never open 3D. `load3dmol` imports `3dmol/build/3Dmol.es6-min.js` dynamically, so Vite gives it its own chunk, and the panel with its stylesheet is a second lazy chunk; the startup chunk grew by about 26 kB (the commands, `three-api.ts`, the model3d renderer). The package ships types for its main entry, not for the ES path, so `types/3dmol.d.ts` declares that path as a shorthand module and `view3d-lib.ts` casts it to a small typed interface of what FormChem calls; tsc passes with and without the package installed. `webglAvailable` is checked before loading, and the panel says "3D needs WebGL" instead of failing. Vite warns about a direct `eval` inside 3Dmol (its string callbacks, which FormChem never passes); `csp` is null in tauri.conf.json, so nothing breaks.

## 223. One client for every 3D route · _v0.10.0 (engine/three-api.ts threeApi, untilRev, methodLabel, FORCE_FIELDS, BuildAnswer, ConformersAnswer, MinimiseAnswer, ScanAnswer, ChargesAnswer, MolblockAnswer, StructureSummary, OpenAnswer, LigandAnswer, FileAnswer)

As with names, NMR and spectra, one module calls the engine's 3D routes (build, conformers, active, minimise, scan, measure, charges, molblock, structure, parse, open, extract-ligand, the file export and media text), with typed answers. The engine commits its own transaction and answers with `rev`; `untilRev(client, rev)` waits until that revision reaches the window's mirror over the live channel (4 s at most), so the panel redraws from the document, never from the answer, and an undo right after a build undoes the build. `methodLabel` joins method and engine version for every number the panel shows.

## 224. The viewer wraps 3Dmol and maps its camera · _v0.10.0 (ui/view3d-viewer.ts Scene3dViewer, Source3d, BlockRef, Surface3d, Mark3d, Camera3d, ViewerHooks, viewToCamera, cameraToView)

`Scene3dViewer` is the only code that touches 3Dmol: models from a molblock (with the atom map) or from PDB and mmCIF text (3Dmol's own `pdb` and `mcif` parsers for display), styles, surfaces, labels, picking by atom index, PNG capture and the scene for glTF. FORMAT.md asks for the camera as a 4 by 4 matrix plus zoom. 3Dmol's view is `[p.x, p.y, p.z, rz, q.x, q.y, q.z, q.w]` (model translation, camera distance, rotation quaternion), so `camera.matrix` is R(q) times T(p) in column order and `camera.zoom` is `rz`, the camera distance in ångström (larger is further, not a scale factor). The round trip is lossless; the integration wrote that meaning into FORMAT.md.

## 225. The molblock route first, a local molfile when it is missing · _v0.10.0 (chem/conformer-mol.ts conformerMolblock, activeConformer, LocalBlock; engine/three-api.ts molblock)

The panel shows a structure from `GET .../3d/molblock?format=mol` with its atom map. When the route answers 404 or 405 or the network fails, `conformerMolblock` writes the same V2000 block from document.json (atom ids identical, hydrogens `a1:h0`), so a drawing opened by an older engine or a disconnected window still shows its stored conformers. Picking the shown conformer uses `POST .../3d/active` and falls back to a local `set` commit the same way.

## 226. The panel floats over the canvas and patches itself · _v0.10.0 (ui/view3d-panel.ts View3dPanel, view3dPanel, isView3dOpen, View3dHost, View3dTarget, markup, open, close, bind, followSelection, queueSync, paintControls, paintConformers, paintMarks; styles/view3d.css)

The panel renders into `#overlay-root` at `--z-companion`, with a draggable header and CSS resize, so it sits over the drawing without taking canvas width (the Spectrum editor docks instead, because it works on the page's own plot). The markup is built once; selection changes rebind the viewer and patch the controls, the conformer list (keyed rows) and the measurement list, and the stage reserves its size so loading the viewer never moves the panel. With nothing to show it says why ("No 3D coordinates yet: Build 3D makes a conformer from the drawing."). It follows the selection unless bound to a model3d object; double-clicking one binds to it. The status line names the method and version after each run.

## 227. Display follows the source; waters stay hidden · _v0.10.0 (ui/view3d-viewer.ts atomStyle; ui/view3d-panel.ts setDisplay, DISPLAYS)

PDB and mmCIF models default to cartoon for the polymer, with ligands (hetero residues that are not water) as ball and stick with green carbons, so the ligand stands out from the protein; waters (HOH, WAT, DOD, H2O, TIP, TIP3, SOL) are hidden in every style and left out of glTF, because a few hundred red dots hide the binding site. Cartoon is disabled for a small molecule, which has no backbone to draw. Element colours come from `elements3d.ts`, shared with the glTF writer.

## 228. Surfaces, and ESP that says what it is · _v0.10.0 (ui/view3d-panel.ts setSurface, setEsp, SURFACES, SURFACE_OPACITY; engine/three-api.ts charges)

Van der Waals, solvent accessible and solvent excluded surfaces are 3Dmol's, at 0.72 opacity. ESP asks the engine for Gasteiger charges, maps them onto the block atoms (hydrogens from `h`), and colours the surface red (negative) to blue (positive) symmetric about zero; the legend names the route's label ("approximate, from empirical charges"), the method, the engine version and the range. ESP is off for PDB and mmCIF sources, because the charges route takes fragments. In the ES build `$3Dmol.SurfaceWorker` is undefined, so surfaces are computed on the main thread: instant for small molecules, a pause on a large protein.

## 229. Measurements are computed from what is shown · _v0.10.0 (chem/geom3d.ts distance, angle, dihedral, measure, formatMeasure, kindFor, MEASURE_ATOMS; ui/view3d-panel.ts pick, measureAtoms, marksNow, removeMark, setMeasure)

Picking atoms measures in the window with the engine's formulas (distance 3 decimals, angle and IUPAC-signed dihedral 1 decimal), so no round trip is needed and the numbers match `measure_3d`. Atoms are stored by block id (fragment atom id, `a1:h0`) or PDB serial as a string, as FORMAT.md says. On a bound model3d the measurements persist as its `labels`; on an unbound fragment they live in the panel for the session, because a fragment has no place for them in the format.

## 230. The Conformers and Dihedral Scan dialogs · _v0.10.0 (ui/view3d-dialogs.ts askConformers, openScan, scanKeepsConformers, ScanHost, ConformerAsk, ScanAsk; ui/scan-plot.ts ScanPlot)

Conformers asks for the count, the energy window and the force field, with a note that the ensemble is ETKDG with RMSD pruning. Dihedral Scan uses the four picked atoms, else the last dihedral measurement, and takes from, to and step; "Keep each point as a conformer (one undo step)" sends `store: true`, and then clicking a plot point shows that conformer. `ScanPlot` is a keyed SVG: axes, the curve and the minimum marker are patched in place as points arrive, so the plot never blinks between runs.

## 231. model3d is a page object like an image · _v0.10.0 (canvas/render/model3d.ts model3dKind, model3dView, model3dDeps, placeholder; canvas/render/objects.ts; canvas/tools/transform.ts, scale.ts, common.ts, handles.ts)

On the page a model3d is its snapshot PNG, drawn as an `image` (class `fc-model3d-snapshot`), or a dashed box with a cube and "3D" while it has none. It moves, resizes and scales with the image code paths (corner handles, the scale tool), which is why the four tool files changed by a line or two each. The dark page "undarks" it as it does pictures, so the 3D colours read the same in both.

## 232. A snapshot is written only after the person changes the view · _v0.10.0 (ui/view3d-panel.ts viewChanged, scheduleWrite, flushWrite, model3dViewOps, ViewState, WRITE_DELAY_MS)

Write-back happens after the person turns or zooms the viewer (pointer or wheel on it), changes the display, surface or measurements, or when a bound object has no snapshot yet; never on a programmatic redraw, and never while spinning (stopping the spin writes once). After 700 ms of quiet the panel captures a transparent PNG trimmed to the drawn pixels with 6 percent padding, uploads it through `POST .../media`, preloads it, and commits one transaction setting `media[id]`, `snapshot`, `camera`, `display`, `surface` and `labels`, removing the previous snapshot's media entry unless another object uses it. `coalesce: model3d-view:<id>` folds a burst of turns into one undo step. Exports, print and thumbnails then need no 3D renderer.

## 233. The page keeps the old snapshot until the new one loads · _v0.10.0 (canvas/render/model3d.ts snapshotHref, shown; ui/view3d-panel.ts applyObject)

`snapshotHref` remembers the last href shown per object, and while the new media is still loading the old one stays, so the page never shows the placeholder between two pictures. At integration a menu style command reopened the panel and its queued sync re-applied the stored `display` before the write-back, so the written snapshot kept the old style; `applyObject` now leaves display and surface alone while a write is pending or running. The integration's MutationObserver then saw the one image's href change twice, straight from the old media URL to the new one, with no placeholder, no removed image and no empty href.

## 234. Spin respects reduced motion; the background follows the theme · _v0.10.0 (ui/view3d-panel.ts setSpin, REDUCED; ui/view3d-viewer.ts)

Spin is disabled with a title that says why when `prefers-reduced-motion: reduce`, and turning reduced motion on stops a running spin. The viewer's background is the panel stage's computed colour (the theme surface), updated by a MutationObserver on the root element when the theme changes. Computed colours from `color-mix` arrive as `color(srgb r g b)` with channels from 0 to 1, which the parser handles alongside `rgb()`.

## 235. FormChem writes glTF itself · _v0.10.0 (io/glb.ts writeGlb, sceneMesh, srgbToLinear, Scene3d, SceneAtom, SceneBond, GlbOptions; chem/elements3d.ts colour3d, rgb3d, vdwRadius, ELEMENT_COLOURS_3D)

3Dmol has no glTF export, and a converter library would be a dependency for 215 lines. `writeGlb` builds one mesh with one primitive (POSITION, NORMAL, COLOR_0 as linear float RGB from the sRGB palette, uint32 indices), an unlit-looking PBR material (metallic 0, roughness 0.55), centred on the atom centroid, 1 Å = 1 cm (scale 0.01 m), which suits slides and 3D printing. Radii follow the display (space filling: van der Waals; ball and stick: 0.24 of van der Waals and 0.1 bonds; stick 0.14; wire 0.05); double and triple bonds are thinner parallel cylinders in the plane of a neighbour. Surfaces and cartoons are not exported. The file passed the Khronos glTF Validator with 0 errors and 0 warnings.

## 236. PNG of the view, opaque or transparent · _v0.10.0 (ui/view3d-panel.ts png, scene, title, toggleMenu; app/view3d-commands.ts exportView)

Export the 3D View offers PNG, PNG with a transparent background, and glTF; the PNG is the viewer's canvas at its on-screen size. Files go through the shared `saveFile` (desktop save dialog or browser download), named after the structure.

## 237. The 3D commands and menus · _v0.10.0 (app/view3d-commands.ts registerView3dCommands, VIEW3D_COMMAND_IDS, VIEW3D_MENU, show, insertView, openStructure; app/canvas.ts; app/commands-shell.ts; app/menus.ts DISPLAY_3D, SURFACE_3D)

22 commands in group 3D: `view-3d` (`Mod+3`, checked while open), `insert-3d-view`, `open-3d-structure`, `extract-ligand`, `build-3d`, `minimize-3d`, `conformers` (params `n`, `window`, `method`; no params opens the dialog), `dihedral-scan`, `measure-3d` (param `atoms`), five `style-` and five `surface-` commands, `export-3d-png` (param `transparent`), `export-gltf` and `export-3d-file`. The four reserved placeholders (`view-3d`, `build-3d`, `minimize-3d`, `conformers`) were deleted from commands-shell.ts, since the shell registers after the canvas and a duplicate id throws; `registerView3dCommands` also unregisters a placeholder it finds, for the other order. Engine3d's proposed `scan-3d`, `open-3d-file` and `export-3d` were not used: `dihedral-scan`, `open-3d-structure` and `export-3d-file` cover them. The 3D menu holds them all with Display and Surface submenus; Insert gains Insert 3D View and 3D Structure File..., File > Export gains Export 3D Structure....

## 238. Extract Ligand and Export 3D Structure · _v0.10.0 (app/view3d-commands.ts extractLigand, exportFile, fileModel, FILE_MIME, FILE_KIND; ui/structure3d-dialogs.ts askFile3d, askLigand, File3dAsk)

Extract Ligand works on the selected model3d, else the one the panel is bound to, and only on PDB or mmCIF sources. Without a `ligand` param it reads `GET .../3d/structure`: one ligand is taken at once, several open the Ligand dialog with `focus.residue` preselected. The fragment lands right of the model (x + w + 24 pt) and is selected; the toast gives the SMILES and "bond orders inferred" when the engine perceived them. Export 3D Structure uses the molblock route with `as=json`, so the text goes through `saveFile` like every other export; without `format` it opens a dialog (SDF preselected with several conformers, with Every conformer for SD records, PDB models and XYZ frames). A selected structure wins over the panel's PDB model; a selected PDB or mmCIF model saves its original bytes.

## 239. Structure files in Open, Import and the 3D menu · _v0.10.0 (app/documents.ts OPEN_EXTENSIONS; ui/home.ts STRUCTURE_ACCEPT; app/view3d-commands.ts openStructure)

`.pdb`, `.ent`, `.cif` and `.mmcif` joined the Open dialogs and Home's accept list; the engine decides what a file becomes. 3D Structure File... asks for a PDB, mmCIF, SDF or MOL file and sends it to `POST .../3d/open` with `place`, then shows it in the panel. Import of a PDB inserts through the clipboard path with the bytes as a data URI, which needed the media route to take structure files (backend log). The desktop file associations (tauri.conf.json) were left alone: bundle config.

## 240. The window applies the stale-conformer rule to its own edits · _v0.10.0 (engine/stale.ts graphSignature, watchConformers, staleConformerOps, isConformerDrop; engine/client.ts commit, confirm)

The engine appends conformer drops to transactions that change a graph, but `confirm()` applied the window's own ops on the echo, so the mirror kept stale conformers until a resync. Two fixes, both in: `stale.ts` mirrors `three_d/stale.py` field for field, and `client.commit` appends the `conformers` and `conformer` unsets to the window's own transaction before sending, so the engine trusts it and both sides agree at once; and `confirm()` takes the engine's echoed transaction and applies a trailing tail of conformer drops it did not send (only when every extra op is such a drop), emitting a rebase so the canvas and the panel see it. Add Explicit Hydrogens after a build sends one live frame with the unsets; Undo restores the conformers and the panel shows the model again.

## 241. Copy, paste and Duplicate carry conformers and 3D objects · _v0.10.0 (app/clip-data.ts extractClip, pastePlan)

Paste and Duplicate give atoms new ids, so a conformer's `coords`, `h`, `expanded` and `scan` atoms are re-keyed to the new ids, and a model3d bound to a copied fragment is bound to the copy. A model3d over a PDB file carries its media, so it pastes into another drawing with its file.

## 242. Picture exports wait for 3D snapshots · _v0.10.0 (app/picture.ts)

The export preload, which waited for image media, now also waits for each model3d's `snapshot`, so a PNG, SVG or PDF of a page with a 3D object never has an empty frame.

## 243. 3D strings go to t() as whole sentences · _v0.10.0 (ui/view3d-panel.ts, ui/view3d-dialogs.ts, ui/scan-plot.ts, ui/structure3d-dialogs.ts, app/view3d-commands.ts; i18n/keys/part14.json)

The keying step turned status lines and hints built from pieces (`Picked`, `Click`, `of`, `red`, `to blue`, `Extracted`) into whole templates passed to `t()` (`Picked {0} / {1}: {2}`, `ESP ({0}): {1}, red {2} e to blue +{3} e`, `Distance {0}: {1}`, `{0} conformers kept of {1}`, `Extracted {0}: {1} (bond orders inferred)`), wrote the five style descriptions out instead of lower-casing the label, and passes every engine warning through `t()` before joining a status line with ` · `, so a pattern key with a leading `{0}` cannot swallow untranslated parts. part14 holds 142 window strings, part15 66 engine texts. No new icons: `model3d`, `magic`, `layers`, `chartLine`, `orbit`, `ruler`, `search`, `fitView` and `download` existed.

## 244. 3dmol is the one new dependency · _v0.10.0 (package.json, package-lock.json)

`3dmol` 3.0.0 (BSD-3-Clause) with `pako` 2.2.0 and 1.0.11 (MIT AND Zlib), `upng-js` 2.1.0, `iobuffer` 5.4.0 and `netcdfjs` 3.0.0 (MIT); only `build/3Dmol.es6-min.js` ships (581 kB, 170 kB gzip). Its engines field asks for Node 24 and npm prints EBADENGINE on Node 22, a warning only. 2.5.5 was the fallback and was not needed. Installing in a worktree replaced the shared `node_modules` symlink with a real folder; the integration copied the five new packages into the shared tree, removed the folder and restored the link, so `npm ci` after merging the lock gives the same tree.

## 245. The database workspace is a full-window layer on the Home host · _v0.11.0 (ui/database/workspace.ts mountDatabaseWorkspace, Workspace.show, hide, close; styles/database.css; app.ts)

A table of 10,000 records needs the whole window, so the workspace is a fixed layer on `--z-home` like Home, mounted on the Home host. `show` adds `fc-home-open` (which turns the canvas keys off, as Home does) and `fc-db-open`, under which database.css raises `#overlay-root` and `#toast-root` to `--z-home-modal` so dialogs and toasts sit above it. `hide` removes `fc-home-open` only when Home is not showing; `close` closes the database in the engine (and releases its lock), `hide` only hides. Home's `onVisible(true)` hides the workspace, else a drawing opened from Home would stay covered. There is no hide on `session.onActive`, because an agent opening a drawing would otherwise pull the person out of the workspace.

## 246. Keys inside the workspace stop there · _v0.11.0 (ui/database/workspace.ts Workspace.key)

Keys the active pane handles stop at it; other unmodified keys stop propagating so single-letter tool keys never reach the hidden canvas; Mod shortcuts (save, the palette) still pass. Inside: arrows, Page Up and Down, Home and End (Shift extends), Mod+A, Delete or Backspace (asks), Enter (record details), F2 (edit the first field), Escape (clears the selection).

## 247. Records page in blocks of 100 and stale blocks stay shown · _v0.11.0 (ui/database/record-source.ts RecordSource)

A 10,000 record database cannot be fetched whole. Rows load in blocks of 100 (`GET records` with offset and limit), at most 3 requests in flight, and requests for blocks that scrolled away are aborted. A block being replaced stays on screen until its replacement arrives, so sorting moves rows instead of blanking them. `allUids` (Mod+A) pages by 500.

## 248. One selection for every view · _v0.11.0 (ui/database/selection.ts DbSelection; ui/database/internal.ts DbInternal)

Table, gallery, form and plot select the same records, so the selection, its anchor and focus live in one model that reports only the uids that changed, and each view patches just those. Built-in views get `DbInternal` (source, selection, edits, select all, delete); views from other modules get only the public workspace.

## 249. The table pools rows keyed by uid; widths are CSS variables · _v0.11.0 (ui/database/table.ts TableView.paint, saveWidth; ui/database/internal.ts setData)

Row nodes are pooled, keyed by uid and placed by `translateY`; a row whose block has not arrived is keyed `~index` and shows a loading bar as a cell background, so nothing shifts when data arrives. `setData` changes a text node's data instead of replacing the node (8ce8844: layout shift 0.0026 to 0 while scrolling 16,000 pixels at 4x throttling). Column widths and frozen offsets are CSS variables on the table root, so a resize changes one variable and no row; frozen columns are sticky cells. A field's width is saved to the field, a built-in column's width, visibility and the frozen count to localStorage `formchem.db.columns:[path]`, because built-ins are not field rows. Sorting by MW reused 19 row nodes and added none.

## 250. Editing a value in its cell · _v0.11.0 (ui/database/table.ts startEdit; ui/database/columns.ts)

Double-click on an editable field cell opens an editor in place (a select for choices, a date picker, a toggle for yes or no); double-click elsewhere opens the record. Enter and Tab save, Escape cancels, scrolling saves. `columns.ts` holds one column model for built-ins and fields with widths, alignment, formatting by type, parsing of typed edits ("IC50 takes a number") and the method of every computed number for the header's title.

## 251. Thumbnails in a reserved box, inked for the theme on screen · _v0.11.0 (ui/database/thumbs.ts thumbSrc, thumbTheme)

Pictures load into a fixed box that stays empty until the image decodes, so rows never shift. The theme comes from the `theme-light` body class, what is painted, not the saved setting, which can lag (02bddeb); a theme switch reloads the visible thumbnails. `v` is the record's modified time, so a changed structure gets a new URL.

## 252. Gallery tiles and the scaled form · _v0.11.0 (ui/database/gallery.ts GalleryView; ui/database/form-view.ts FormView)

Gallery tiles are a fixed 184 by 212, pooled by uid and placed by transform; captions are kept per database in localStorage. The form is laid out on the engine's 600 point canvas and scaled to fit by one `scale()` transform (0.4 to 1.6); it is rebuilt only when the layout changes, and paging patches the values. Items naming a built-in show it read-only; `button` items run their command id.

## 253. Short menus borrow the context menu · _v0.11.0 (ui/database/menu.ts popMenu, menuBelow)

Header, form and settings menus hold items that are not app commands, so they register temporary `db-menu:N` commands for the shared context menu and drop them on close, as app.ts does for Home cards.

## 254. A live change refetches only what it touched · _v0.11.0 (ui/database/workspace.ts liveChange)

`records` with known uids refetches only their blocks; unknown uids (added or deleted elsewhere) refetch the visible blocks and Info; `fields`, `info` and `forms` refetch Info; `hitlists` renames the current hit list. A change made outside the window patched the same row node within 1.5 s. `entries` is left to the notebook view, so the toolbar's entry count follows it only on the next Info.

## 255. The database dialogs · _v0.11.0 (ui/database/new-dialog.ts, open-dialog.ts, settings-dialog.ts, fields-dialog.ts)

New Database sends a full path `folder/Title.fcdb` with a folder, none without (the engine's Databases folder). Open Database lists the databases the engine knows, missing ones greyed, beside a path box and, in the desktop app, a file chooser, because a browser window has no paths. Settings shows the rules without saving on a read-only database. Fields moves a field by sending the neighbour's position; the computed property select has its own change listener (7309d20: Add Field stayed disabled for computed fields), and focus returns to the dialog after each engine call.

## 256. A duplicate is one shape, and at most 24 are drawn · _v0.11.0 (engine/database-api.ts DuplicateError, addRecord; app/database-commands.ts addOnce, addSelectionToDatabase; ui/database/duplicates-dialog.ts askDuplicate)

`io/api.ts` drops a `detail` that is not a string, so `addRecord` throws `DuplicateError` carrying the `duplicates` of the 409 and Add to Database uses it. The selection or the page goes as a molfile through the document export route. The dialog offers Open, Add as New Batch and Register Anyway; a common structure matched over a thousand records, so only 24 pictures are drawn and the count is said (87238bc).

## 257. Record details, files and Open in Drawing · _v0.11.0 (ui/database/record-dialog.ts openRecordDialog; ui/database/open-drawing.ts openMolfileAsDrawing; engine/database-api.ts addAttachment, linkAttachment)

The dialog shows the picture, keys with copy buttons, values and attachments; files over 50 MB are refused in the window before upload, and the desktop app links a path instead. Open in Drawing uploads the molfile as a new drawing and hides the workspace.

## 258. Views, sections and toolbars join through seams · _v0.11.0 (ui/database/workspace-types.ts DatabaseWorkspace, registerView, registerSidebar, registerToolbar, showView)

The workspace, search and plot, and the notebook were built side by side, so they meet only through these interfaces (6bb28b3). `showView(id)` (dc721db) shows the workspace and switches view, replacing the duck-typed probes for `setView` that dbfind and the notebook had. Orders: table 10, gallery 20, form 30, plot 40, notebook 50 (both had 40, 0a0a91f).

## 259. The search bar's plain text query · _v0.11.0 (ui/database-find/query-text.ts quickQuery, describeQuery; ui/database-find/search-bar.ts)

Plain text becomes an OR of `text contains` over uid, formula, SMILES and every text field; digits alone add `number = n`; a formula range such as `C6-8N1` adds a formula term. The Structure popover runs exact, substructure or similarity (threshold 0.7) on the drawing. `db-search` with `text` fills the box and runs the same query, so agents and the palette share one path. After `runQuery` the bar shows the hit list only if the context did not already switch to it.

## 260. A structure query is the drawing's own molfile · _v0.11.0 (ui/database-find/drawing.ts setFindDrawing, drawingStructure)

The query must be exactly what the person drew, so the selection, or the whole page, is exported as a molfile through the existing `GET /api/documents/{id}/export?format=molfile&as=json`. The canvas view cannot come through `DatabaseWorkspace`, so app.ts passes it with `setFindDrawing`.

## 261. The query builder's tree · _v0.11.0 (ui/database-find/query-model.ts toQuery, fromQuery, BuildError; term-editor.ts; query-builder.ts openQueryBuilder)

The builder edits All of, Any of and None of groups and turns them into DATABASE.md JSON: a None of group with several children is sent as `not(and(...))`, a group of one collapses to its child. Validation names the term at fault (a bad regex, a missing second value of between, an empty group) and keeps Search disabled. A kind change rebuilds only that row's controls; SMARTS is offered for substructure only; Take from Drawing stores the molfile in the term once.

## 262. Hit lists and saved queries in the left column · _v0.11.0 (ui/database-find/hitlists.ts, queries.ts)

Rows are keyed with `patchList` and patched on `hitlists` and `queries` live messages; an All records row clears the hit list; F2 renames, Delete asks; Keep toggles `saved`. Saved query folders start open and the shut ones are remembered in localStorage `formchem.dbQueryFoldersShut` (1de3463: a query saved into a new folder was hidden).

## 263. The import dialog keeps one size · _v0.11.0 (ui/database-find/import-dialog.ts openImport; styles/database-find.css .fc-dbf-imp-file)

One fixed stage holds the hint, the mapping table or the report, and the progress line has a fixed height, so nothing moves between steps; the file name line reserves 18 px (2117eda: the dialog grew 552 to 562 px when a file was chosen). Mapping values are `""`, `+label` or a field name. Mode defaults to New for an empty database, else Append. Stop cancels and keeps polling until the job ends; closing only stops polling. The left button reads Close once an import finished (7f3120b).

## 264. Exports and the one-time download · _v0.11.0 (ui/database-find/export-dialog.ts openExport; ui/database-find/files.ts desktop, pickBrowserFile, downloadOnce)

The desktop window saves to a picked path; the browser sends no path and fetches the one-time URL with the window key, then hands a blob to a link. V3000 is offered only for SD, structure as SMILES or InChI only for CSV, and a SMILES export sends no fields.

## 265. The plot patches circles keyed by uid · _v0.11.0 (ui/database-find/plot.ts; ui/database-find/plot-math.ts leastSquares, histogram, niceTicks, inPolygon)

Points are SVG circles in a map keyed by uid; ticks, bars and grid come from fixed pools. A selection change toggles classes only on circles that entered or left it (8a5108d: longest task 348 to 131 ms for 1,827 points), and the last fill written is kept in a WeakMap because the browser normalises `color-mix()` when read (6936a7d). A press on a point starts the lasso or rectangle and selects the point only when the pointer did not move (8d9ca90: a dense scatter could not be lassoed). The fit is ordinary least squares with R squared, the histogram Sturges bins, both named in the foot line. A selection becomes a hit list only through "Hit List from N Selected" or Enter.

## 266. The toolbar fits five views · _v0.11.0 (styles/database.css, styles/database-find.css)

With five views and the search bar the title shrank to nothing at 1400 px. View and search labels drop to icons (with titles) below 1800 px, action labels below 1400 px; the identity block keeps 200 px, the title 96 px and the count badge 92 px, so a live count does not move the toolbar (55f86ba). The icons stay when labels go (62bed5c).

## 267. The notebook list is pooled like the table · _v0.11.0 (ui/notebook/entry-list.ts)

Fixed 56 px slots hold 52 px rows from a pool moved by transform; entries load in chunks of 200, and old rows stay until the replacing chunk arrives (`shownGen`), so a search or a live refresh never blanks the list. Scrolling 302 entries created 7 pooled rows and removed none.

## 268. The entry editor is built once and never overwrites a focused field · _v0.11.0 (ui/notebook/entry-editor.ts; stoich-table.ts, products-table.ts, attachments-list.ts, versions.ts)

The editor is patched per entry. Text saves 600 ms after typing and on blur, other fields on change; `setValue` skips the focused field, and a reload is skipped while a patch is pending. Stoichiometry is read-only with its method and the engine's warnings; products, attachments and versions are keyed lists. The signed badge, the Modified after signing banner, Sign and both exports sit in the header.

## 269. Edit Scheme opens the scheme as a drawing with Save to Entry · _v0.11.0 (ui/notebook/scheme-view.ts)

Edit Scheme fetches `scheme.fchem` and opens it through the existing upload route and `session.attach`; a bar in `#overlay-root` on `--z-companion` offers Save to Entry and Back to Notebook while that drawing is active. Save to Entry patches the entry, trimmed to the first page; the opened copy is not saved as a file. The scheme picture comes from the window's own renderer and replaces the old one only when ready.

## 270. The notebook's own client and markup preview · _v0.11.0 (ui/notebook/notebook-api.ts; ui/notebook/markup.ts)

database-api.ts was a read-only contract without entry files, exports and the scheme package, so the notebook keeps a small client for those calls. The preview uses the same grammar as the engine's export (paragraphs, dash bullets, bold, italic over escaped text), so it matches the HTML file.

## 271. Labels go beside icons, never into them · _v0.11.0 (ui/notebook/entry-editor.ts, scheme-view.ts, products-table.ts, attachments-list.ts; ui/database-find/search-bar.ts, hitlists.ts, plot.ts, query-builder.ts)

`icon()` wraps its SVG in `span.icon`, so label setters that took the first span overwrote the icon and collapsed the buttons (94c4e44, fdbfe21). Labels are found with `span:not(.icon)`.

## 272. .fcdb in Open, drops and browser uploads · _v0.11.0 (app/documents.ts DocumentHooks.openDatabase, isDatabase, OPEN_EXTENSIONS; ui/home.ts STRUCTURE_ACCEPT; engine/database-api.ts openUpload)

`openPath` and `openFiles` hand an `.fcdb` to the workspace instead of the drawing importer. In a browser window the file is uploaded and opened with `adopt`, which moves it into the Databases folder (backend log). The desktop app has no Tauri drop handler; only Home's HTML drop area takes files.

## 273. Menus, the gear menu and Home's database buttons · _v0.11.0 (app/menus.ts; ui/database/workspace.ts more; ui/home.ts runButton; app/commands-shell.ts open)

File gains New Database, Open Database and Databases (`Shift+Mod+D`); Structure gains Add to Database; a Database menu has View As and Notebook submenus. The workspace covers the in-window menu bar, so its gear menu also offers Advanced Search, Save Query, Combine Hit Lists and New Notebook Entry (f726175). Home's empty Databases list carries New Database, hidden while loading so nothing moves, and the Databases page head offers Open and New. Every command id registers through its module's register function, because the registry rejects duplicates; only `open`'s description changed in commands-shell.ts.

## 274. Two icons and one token from the find module · _v0.11.0 (ui/icons.ts marquee, trendLine, chevronRight; styles/tokens.css --warning-fill)

icons.ts and tokens.css were closed while the find module was written, so it kept a local icon map and the read-only badge read `--warning-fill` with a raw fallback. Integration moved `marquee` and `trendLine` into icons.ts, used `chevronRight` for the tree, deleted find-icons.ts, and added `--warning-fill: #eab308`.

## 275. The view key is loaded before the app mounts · _v0.11.0 (io/window-key.ts loadViewKey; engine/database-api.ts thumbUrl, attachmentUrl)

The key that opens only thumbnails and attachments (backend log) is fetched right after the window key, before mount, so picture URLs are built synchronously and never race.

## 276. The mark, favicon and splash follow the new icon · _v0.11.0 (ui/brand.ts; public/favicon.svg; public/splash.html; assets/formchem_mark.svg)

The title bar, Home, About and the splash show a vector redraw of the owner's new card (a blue to violet to orange gradient with benzene, an arrow, phenol and spectrum peaks), checked rendered at 512 and 32 pixels, so they match the app icon.

## 277. One client for the structure routes and the live links · _v0.12.0 (app/live-structures.ts structuresApi, LibraryItem, LiveObject, LiveLink, liveLinkOf, onLiveLinks, onLibraryChanged, libraryChanged, followLiveLinks, openLiveStructure, mountLiveStructures)

Every call to `/api/structures` goes through `structuresApi`, typed from LIVE_STRUCTURES.md plus the extra fields the engine sends (`method`, `used`). The window keeps the map of open live drawings from `live-open` messages and `GET /api/structures/links` when the socket opens, so a reload or a second window still knows which drawing is live. No new icon: `link`, `pin`, `template`, `database` and `warning` already existed.

## 278. Copy as Live Structure is one clipboard write; browsers keep only some flavours · _v0.12.0 (app/live-structures.ts copyLiveStructure, picturesOf, snapshotOf, liveHtml, LIVE_MIME, WEB_LIVE_MIME, LIVE_HTML_ATTR)

The copy uses the clipboard writer of 0.7.0 once. The quick flavours are FormChem's own drawing and the HTML, so pasting back into FormChem is native; the rich ones are `web application/x-formai-structure+json`, `image/svg+xml`, `image/png` (512 pixels wide, source in iTXt), `text/html` with an `img` carrying `data-formai-structure` (base64 of the object), the SMILES as text and the molfile. Browsers refuse `chemical/x-mdl-molfile` and accept a custom type only with the `web ` prefix, so native apps see the HTML and the images; a native writer through the Tauri clipboard plugin is the later fix. Pictures come from the export path with the drawing embedded and subset fonts, then go to the engine with the item.

## 279. A live drawing saves to its item, also when it closes · _v0.12.0 (app/live-structures.ts saveLive, liveActive, LiveDeps; app/documents.ts DocumentHooks.save, DocumentActions.close; app.ts registerShellCommands saveDocument, saveAs)

Save follows `liveActive()`: it pictures the page and posts it to the item's save route, which raises rev; Save As makes an ordinary copy with `saveCopy`, so the live link stays. Closing an unsaved live drawing used to answer "Save changes?" with Save As; integ12 added `DocumentHooks.save?(): Promise<boolean> | null`, `close()` calls `this.hooks.save?.() ?? this.save()`, and app.ts passes `saveLive` for a live drawing (0b7241c). The title bar shows "Live structure from" the sibling with a tooltip naming the item and its revision.

## 280. Drops and the live flavour alone on paste · _v0.12.0 (app/live-structures.ts mountLiveDrops, readLiveObject, liveObjectOfTransfer, hasStructure)

0.7.0 already pastes pictures with a drawing inside and the HTML `img`. Added here: drops onto the canvas (a live object, picture files, HTML `img` data URLs) insert at the drop point, or open as a drawing when Alt is held or no drawing is open; other files open through the upload route. A paste listener in the capture phase handles only the live flavour, and only when no FormChem flavour is on the clipboard, so ordinary pastes are untouched.

## 281. Deep links reach only the main window · _v0.12.0 (app.ts followDeepLinks; app/live-structures.ts handleDeepLink, deepLinkTarget)

No npm package: the window calls the plugin's `get_current` command through `@tauri-apps/api` `invoke` and listens for `deep-link://new-url`, and only in the window labelled `main`, because every `doc-N` window would otherwise open the same link. `handleDeepLink` accepts `formai://formchem/edit?id=...&from=...` and lets other `formai` hosts (the extension host's links) pass. Chromium parses the link as host `formchem`, path `/edit`. The shell side is backend entry 277.

## 282. Star and Save as Template name the structure, not the drawing · _v0.12.0 (app/live-structures.ts addToLibrary, starStructure, saveTemplateToLibrary)

Starring water inside the aspirin drawing named the item after the drawing; a selection now skips the drawing title and uses the fragment's name or formula (68ab8f7). Save as Template asks for the name first. Both add the pictures the window drew.

## 283. The Structure Library is built once and tiles are patched by id · _v0.12.0 (ui/library-dialog.ts openStructureLibrary, registerStructureLibrary, copyLiveObject, TABS, matches; styles/library.css)

Tabs, the search box and the buttons are built once; tiles are patched with `patchList` keyed by item id, and an `img` source changes only when rev changes, so a refresh after Star keeps every node (checked with a probe attribute that survived). Tiles have fixed 132 pixel rows and an 88 pixel picture box, white in both themes because item pictures are black ink on transparent. library.css is imported by the three modules that use it, like view3d.css (7695a9c).

## 284. The file changed bar sits over the stage · _v0.12.0 (ui/file-changed-bar.ts mountFileChangedBar, FileChangedBar)

Built once inside `.fc-stage` like the find bar, absolutely placed at the top centre with `--z-local-5`, so it takes no layout space: the canvas rectangle was identical before and after it showed (layout shift 0). It belongs to the stage, so it is not in `#overlay-root`. Reload is disabled when the file is missing. The handler type was widened to the live client's (602366e).

## 285. The accessibility key route runs before the canvas's · _v0.12.0 (canvas/a11y/controller.ts installA11yKeys, KeyResult; canvas/a11y/index.ts prepareA11y, mountA11y; app.ts startApp)

The view listens for keydown on the window in the capture phase and owns Tab, the arrows and Mod with an arrow. Listeners on one target run in registration order, so `prepareA11y()` installs the accessibility route before `mountCanvas`. Handled keys get `preventDefault` only: `stopImmediatePropagation` broke the menu bar's Alt-alone detection (Alt+Arrow then focused the menu bar on Alt keyup). Tab past the last atom returns `leave`, which lets the browser move focus out (no trap) but stops the view's own fragment walk.

## 286. The focus is the view's keyboard cursor · _v0.12.0 (canvas/a11y/controller.ts CanvasA11y, mountCanvasA11y, sync)

The focused atom or bond is the view's existing keyboard cursor (`setKeyCursor`), so the hover keys and Enter-plus-arrow growth act on it with no new canvas API. The controller mirrors the view's armed state for growth (Enter arms, the next plain arrow passes to the view). It speaks again when the focused record changes (a hover key changed it), not on derived updates, so the reader is not chatty.

## 287. Spoken atoms use fresh derived data only · _v0.12.0 (canvas/a11y/speech.ts describeAtom, describeBond, selectedText; canvas/a11y/elements.ts elementName; controller.ts describe)

Implicit hydrogens, CIP labels and aromatic rings come from the derived cache only when its revision equals the client's and nothing is unconfirmed; otherwise the window's own valence is used. Without that, O typed over a methyl was spoken as "Oxygen. 3 hydrogens". Every part is one whole sentence through `t()`, and all 118 element names are spoken words rather than symbols a reader would spell out.

## 288. One announcer for the window; the canvas prompts are relayed · _v0.12.0 (ui/a11y-announcer.ts mountAnnouncer, announce, lastAnnouncement; canvas/a11y/controller.ts relayCanvasPrompts; styles/a11y.css .fc-canvas.has-a11y .fc-canvas-live)

One polite and one assertive live region; a repeated text is cleared for a frame so it is spoken again. The canvas's own live region is hidden so a move is not spoken twice, and its three drawing prompts ("Press an arrow key...", "No room for a bond..." and "No bond in that direction...") are relayed by a MutationObserver (3870f6b).

## 289. Navigation follows the graph · _v0.12.0 (canvas/a11y/nav.ts fragmentsInReadingOrder, atomOrder, stepAtom, moveAtom, moveBond, focusExists, ARROWS)

An arrow moves to the bonded neighbour nearest its direction within 90 degrees; a bond step continues from the bond's far end. Atoms are walked fragment by fragment in reading order. Tab from a focused bond enters the order at the bond's first end, and Shift+Tab goes to the atom before it (f585b76). Pure functions over the document.

## 290. The focus ring is one patched path pair · _v0.12.0 (canvas/a11y/ring.ts FocusRing)

A white halo under an accent stroke, at least 12 pixels in radius, a capsule for bonds; patched in place on viewport changes. Eleven focus moves under 4x throttling added or removed no node in the canvas SVG.

## 291. Two more element palettes in the renderer · _v0.12.0 (canvas/render/atom.ts ELEMENT_PALETTES, setElementPalette, ElementPalette)

The renderer's colours were the `CPK` map in atom.ts (chem/elements.ts `elementColour` is not used there). Standard is that map unchanged. High contrast keeps every element at 7.38:1 or more on white (N 10.9, O 7.4, S 8.9, P 8.2, F and Cl 8.3, Br 11.9, I 12.3). Colour-blind safe takes the Okabe-Ito blue #0072b2 (N), vermillion #d55e00 (O), bluish green #009e73 (halogens) and reddish purple #cc79a7 (P); orange, yellow and sky blue are under 2.4:1 on white, so S, Se, B and Si keep the ink colour.

## 292. The palette is per device and switches without a flash · _v0.12.0 (canvas/a11y/palette.ts PALETTE_KEY, storedPalette, applyPalette, initPalette, watchPalette; canvas/a11y/commands.ts PALETTE_COMMAND_IDS; ui/prefs/sections.ts accessibility)

The choice lives in localStorage `formchem.elementPalette`, like the dark page, and is read before the canvas exists, so the first fills are already right. The renderer's style key does not include the palette, so a change bumps the measure epoch (`measure.reset()`): the renderer re-lays out and patches only the fills that differ, 0 nodes added or removed per switch. The Preferences select carries `data-a11y-palette`, not `data-pref`, because the key is not an engine setting. integ12 added three checked commands for View > Element Colours (4940544); Reset All Preferences clears the key and the running window keeps its palette until reload.

## 293. The Structure Summary speaks and shows · _v0.12.0 (ui/structure-summary.ts openStructureSummary, summaryText, summaryParts; canvas/a11y/describe-api.ts describeFragments; canvas/a11y/commands.ts describeStructure, a11yCommandDefs)

Describe both speaks the summary and opens a dialog with one row per part and its method beneath, focus on the text so a reader reads it, Copy, and Escape back to the canvas. A screen reader may read it twice (the live region, then the focused text); left so, because either alone fails one kind of reader.

## 294. The accessibility keys and the database workspace · _v0.12.0 (app.ts startApp mountDatabaseWorkspace, mountA11y homeOpen; canvas/a11y/commands.ts)

The commands are off while Home or the database workspace shows: the workspace now mounts before `prepareA11y` so the check can see it, after Ctrl+Alt+A and Ctrl+Alt+S reached the hidden canvas behind it (1bdf647). Describe Structure moved from Alt+Mod+D to Alt+Mod+S because macOS takes Option-Command-D for the Dock (6488371); the 312 registered commands share no combination.

## 295. Hit targets of 24 pixels and focus outlines · _v0.12.0 (styles/a11y.css)

Under 24 pixels were the dialog colour swatches and the Preferences colour button (22 by 22); both are 24 now, rail tools keep a 24 pixel minimum, and every dialog control shows a 2 pixel outline on keyboard focus. Checked in the summary dialog, the tool rail at both densities and Preferences at standard density.

## 296. The HELM dialog validates as the person types · _v0.12.0 (ui/helm-dialog.ts helmDialog, helmApi, insertHelmRead, insertHelm, monomerCount, massLine)

It reuses the names dialog's `.fc-nd-*` classes, so there is no new stylesheet, and the masses row reserves its height while empty. The engine answers a syntax error as data, so the dialog marks the character where reading stopped. Insert goes through `placeTemplateOps` and one commit (one undo step), reading again at the new drawing's bond length when a drawing is created. Typing a valid then an invalid string under 4x throttling kept the dialog body at 429.55 pixels.

## 297. Copy as HELM copies only what reads back · _v0.12.0 (app/helm-commands.ts copyHelm, helmCommandDefs, registerHelmCommands)

The engine offers HELM only when it rebuilds to the same InChIKey; otherwise the toast gives the reason and the unmatched piece's formula. The command throws to the caller only when params are passed, as Copy Name does for agents; from a menu it toasts.

## 298. The xtb and CREST dialogs are built once and polled · _v0.12.0 (ui/xtb-dialog.ts openXtbDialog; app/xtb-commands.ts xtbApi, registerXtbCommands, XTB_COMMAND_IDS, jobRunning)

One dialog per kind, built once; polling every 600 ms patches the status line, the progress bar and the log text only. The log has a fixed height and the status line reserves two lines, so the dialog height and the log top stayed the same on every sample during a run. The engine's long not-found text goes to the tooltip and the line keeps one sentence (6348eb2). Closing the dialog does not stop the job: polling continues and a toast reports the end. With params the commands run without the dialog and wait.

## 299. The tight-binding Preferences rows refresh when Preferences opens · _v0.12.0 (ui/prefs/xtb.ts xtbPrefsHtml, mountXtbPrefs; ui/prefs/sections.ts threeD; ui/prefs/index.ts show)

The section sits at the end of 3D and each row shows what the engine found: version and path, a bad path, or where to get the program. `show()` asks for a fresh status, so a program installed while FormChem runs appears.

## 300. Where the phase 12 commands sit in the menus · _v0.12.0 (app/menus.ts COPY_AS, File, View, Insert, Structure, 3D, Window)

Copy As gains Copy as HELM after SMARTS and Copy as Live Structure after PNG (written "Copy as" like its neighbours, 6e5c900); File gains Save as Template to Library; View the four accessibility rows and the Element Colours submenu right after the zoom rows (no Accessibility submenu, so the Preferences note "View > Focus Structure" stays true); Insert gains Biopolymer from HELM after Structure from Name; Structure gains Star Structure; 3D the xtb and CREST rows after Measure; Window gains Structure Library. Edit Live Structure is for agents and links and stays out of the menus.

## 301. Files the system hands over open through the Open Recent path · _v0.13.0 (app/system-open.ts registerSystemOpen, takeLaunchPaths, PARAM; app.ts startApp)

The shell has always passed files as `?open=<path>` at launch and through `window.__formchemOpen(paths)` later (entry 19), but no page code read either, so a double-clicked file opened nothing. `registerSystemOpen(open, shown)` reads every `open` parameter once and strips them with `history.replaceState` (a reload must not reopen them), defines `window.__formchemOpen`, and opens paths one after another on a promise queue, so two files never race the session. It acts only in Tauri: a crafted `?open=` link in a browser tab must not open local files. app.ts calls it right after the deep link listener with `docs.openPath` and `dbws.hide`: `shown` runs after a drawing opens, because a drawing sent while the database workspace showed opened behind it (c75592d). An `.fcdb` goes through `openPath` to `openDatabase`, which returns no client, so `shown` is not called and the workspace stays in front.

## 302. The shell accepts what Open accepts, as absolute paths · _v0.13.0 (src-tauri/src/main.rs OPENABLE, openable, system_paths, hand_over)

`OPENABLE` knew seven extensions, so a `.fcdb`, PDB, mmCIF or JCAMP file was dropped before the window saw it; it now holds the same 30 as `OPEN_EXTENSIONS` in `app/documents.ts` (keep the two in step). `system_paths` serves both the launch arguments and the single-instance handler: a relative path is joined to the working folder (the engine refuses relative paths, and launch used to pass them on unchanged), and a `file://` argument becomes a path, because the desktop entry now passes URLs (entry 304).

## 303. Roles: FormChem's own types are Editor, the rest Viewer and Alternate · _v0.13.0 (src-tauri/tauri.conf.json bundle.fileAssociations)

`.fchem` and `.fcdb` are Editor types with their own MIME types (`application/x-formchem`, `application/x-formchem-database`) and exported UTIs (`ai.nodemode.formchem.document`, `ai.nodemode.formchem.database`). MOL, SDF, RXN, CDXML, CDX, SMILES, PDB, CIF, mmCIF and JCAMP-DX are Viewer with rank Alternate, so FormChem appears in Open With and never takes a type from the program that owns it. `.cif` and `.mmcif` are separate entries because their MIME types differ. `.helm` is left out: the engine has no path that opens a HELM file (importers.FORMATS has none), and the HELM dialog reads notation. `.dx` and `.ent` open when handed over but are not associated (`.dx` is also OpenDX's).

## 304. The Linux desktop entry passes files with %U · _v0.13.0 (src-tauri/linux/formchem.desktop; tauri.conf.json bundle.linux.deb and rpm desktopTemplate)

Tauri's default template writes `Exec=formchem` with no field code, so a file manager's Open With started FormChem with no file. The template adds `%U` rather than `%F` so that `formai://` links still reach the deep link plugin from the packaged entry; entry 302 turns the `file://` URLs back into paths.

## 305. The MIME package defines FormChem's types and the chemistry types · _v0.13.0 (src-tauri/linux/ai.nodemode.formchem.xml; tauri.conf.json bundle.linux files)

shared-mime-info knows only `chemical/x-pdb`, so without a package Linux file managers could not tie the other types to FormChem. The package defines `application/x-formchem` by glob and by magic (`mimetypeapplication/x-formchem` at offset 30, the zip's first entry), `application/x-formchem-database` by glob and by `SQLite format 3` with `FCDB` at offset 68 (the database's application id), and the `chemical/x-*` types under the names chemical-mime-data uses, so a system that has it merges cleanly. The deb and rpm install it with the hicolor mimetypes icons named `ai.nodemode.formchem.document` and `ai.nodemode.formchem.database`; the package's `<icon>` names them, and the dpkg and rpm triggers of shared-mime-info and the icon cache pick both up. `update-mime-database` and `gio info` typed every sample, including an `.fcdb` with no extension.

## 306. macOS document icons come through Info.plist · _v0.13.0 (src-tauri/Info.plist CFBundleDocumentTypes, UTExportedTypeDeclarations; tauri.macos.conf.json resources)

Tauri 2's file association has no icon field. Info.plist, which Tauri merges over its generated keys, carries the whole document type list with `CFBundleTypeIconFile` and the exported types with `UTTypeIconFile`, and the macOS config ships `fchem.icns` and `fcdb.icns` into Contents/Resources. FormChem's own types use LSHandlerRank Owner. The list must stay in step with `bundle.fileAssociations` by hand. plistlib reads 12 document types and 2 exported types; no Mac build was made.

## 307. Windows document icons come from an NSIS hook · _v0.13.0 (src-tauri/windows/hooks.nsh NSIS_HOOK_POSTINSTALL; src-tauri/tauri.windows.conf.json)

Tauri's NSIS template writes every association's DefaultIcon as the app exe. The post-install hook rewrites `Software\Classes\FormChem Document` and `FormChem Database` (the template's class key is the association's `name`) to the shipped `.ico` files and tells the shell with SHChangeNotify; the template's own unassociate step deletes the class keys, so there is no uninstall hook. The MSI keeps the app icon: its WiX template has no association icon and no hook. formcompiler merges its signing settings into an existing `tauri.windows.conf.json`, so the hook and signing coexist. Not built on Windows.

## 308. Home's demo cards fill reserved slots keyed by id · _v0.13.0 (ui/home-demos.ts mountHomeDemos, render, fill, slots, remember, COUNT_KEY, DEFAULT_SLOTS, openDemo; styles/home-demos.css)

The section is built once with as many placeholder cards as the last listing had (`formchem.demoCount` in localStorage, 5 at first), and the listing turns them into real cards in place, keyed by demo id; extra slots are removed and missing ones created. Previews come as SVG text inside the listing and are set keyed by id and length, so refreshing does not reset an unchanged preview. Descriptions reserve two lines and the previews sit on white with dark ink like template thumbnails. Measured at 1600 by 1000 under 4x CPU throttling: the grid was 1100 by 548 before and after loading, layout shift 0.00015. `openDemo` posts to the open route and opens the answer as a new drawing.

## 309. Help > Demos shows Home at the Demos · _v0.13.0 (app/commands-shell.ts demos, ShellCommandDeps.demos; ui/home.ts showDemos; ui/home-demos.ts reveal; app.ts)

The `demos` command was a disabled "later, 0.13.0" placeholder. It now calls `home.showDemos()`, which opens Home at Start and scrolls the Demos section into view with the focus on the first card (smooth scrolling only without reduced motion). The menu already listed `demos` under Help, so menus.ts did not change.

## 310. The browser demos import the window's code through build shims · _v0.13.0 (demos/shared/vite-base.ts, offline-api.ts, local-client.ts, canvas.ts; demos/*/vite.config.ts)

The demos run the window's real canvas, tools, renderer, tokens and themes from `file://` without the engine, so they do not fork `frontend/src`: the Vite config resolves `io/api.ts` to an offline stand-in that refuses at once with a sentence, empties the locale globs, inlines Arimo instead of the `/fonts/` faces, stubs Tauri and (except in 3D) 3Dmol, and emits one IIFE script with classic tags so Chrome runs it from a file. `LocalDocumentClient` applies transactions with the window's own `ops.ts` in memory. The reasons per demo are in `demos/drawing/HASHOUT_LOG.md` (shared modules and drawing), `demos/reactions/HASHOUT_LOG.md` and `demos/3d/HASHOUT_LOG.md`.

## 311. Picking a template arms the Template tool; anchors come from the structure · _v0.14.0 (ui/template-dialog.ts armForCanvas; canvas/tools/template.ts attachAtAtom, fuseOnBond; app/canvas-commands.ts)

With a drawing open and "Place by clicking on the canvas" on (remembered, default on), a card arms the Template tool through the `formchem:template-tool` event instead of inserting at the view centre; agents and Home still call `insertTemplate`. No anchor fields were added to the template files: atom attachment uses the template's `*` atom, else its least connected atom, along the host atom's next free direction; bond fusion maps the template's first ring bond with two carbons (else any ring bond, else the first bond) onto the clicked bond by a similarity transform and mirrors it to the emptier side, or the side a drag picks. Template atoms that land within 0.25 bond lengths of an existing atom merge into it. Checked: cyclopentane on a benzene bond 6 to 9 atoms, on an atom 9 to 13, on empty space a new fragment.

## 312. Glassware has its own gallery; Home finds templates by InChIKey · _v0.14.0 (ui/glassware-dialog.ts loadGlassware, insertGlassware, openGlasswareDialog, registerGlasswareCommands; ui/home-templates.ts byKey)

Insert > Glassware... reuses the template card, thumbnail and placement helpers and inserts one drawing as one undo step (`insert-glassware {id}`). Home's Templates search also matches the stored InChIKey once 14 or more characters are typed, so a pasted key finds its compound. Template names are data and are not translated (`translate="no"` on the card).

## 313. Bond clicks stop at full valence and flag crowded atoms · _v0.14.0 (canvas/tools/build.ts isFull, valenceRoom, isCrowded; bond and chain tools)

A click grows a bond only while the atom has room: C and Si 4 minus the charge's size, N 3 and O 2 plus the charge, B 3, H and F 1; other elements and labelled, generic or query atoms keep the old six-neighbour limit, since S, P and the halogens can be hypervalent. The ignored click flashes "That atom has no room for another bond.". With three or more neighbours and a largest gap under 60 degrees the bond is still placed and the status bar says the atom is crowded (spec A 4.3 "flagged").

## 314. The new bond kinds need no format change · _v0.14.0 (canvas/tools/build.ts BOND_KINDS; ui/icons.ts bondQuadruple, bondHollow, bondHashed, bondCrossed)

Quadruple is order 4, hollow is `stereo: "hollow"` (a second click reverses it like a wedge), hashed is `hashed: true`, crossed is order 2 with `stereo: "either"`. The renderer already drew all four; only tools and icons were missing.

## 315. A double-click cycles the order as one undo step · _v0.14.0 (canvas/tools/bond.ts cycleOrder)

A second click within 400 ms on the same bond sets the order to the successor (1, 2, 3, 1) of the order before the first click, committed under the first click's coalesce key `bond-click:<bond>:<time>`, so the pair is one undo step. Each new single click gets a fresh key.

## 316. Ring gestures and ring shapes · _v0.14.0 (canvas/tools/ring.ts place, circleRing, RING_DRAG_STEP; canvas/tools/build.ts RingSpec.shape, shapeOnBond, fuseSide, toggleKekule, ringThrough)

Mod+click with benzene builds 1.5 bonds and sets `style.aromatic_circle` on that fragment (the renderer circles rings whose bonds are all 1.5 when the fragment asks). A drag from an atom turns the ring toward the pointer in 15 degree steps, Alt free. Shift+click swaps the Kekule form of the ring through the clicked bond or atom: even rings swap 1 and 2, odd rings (cyclopentadiene) rotate the pattern by one bond. Cyclopentadiene and the two chairs are fixed outlines at 14.4 pt scaled to the style bond length; the chairs reuse the chair template coordinates.

## 317. Drawing modes live in localStorage · _v0.14.0 (canvas/tools/modes.ts)

Fixed Bond Length (default on), Flip Keeps Wedges (default off) and Smart Guides (default on) are remembered under `formchem.tools.*` because the Preferences store belonged to another agent in that wave; they can move into Preferences later without changing behaviour.

## 318. Drill-down, integral groups, triple-click, pivot and smart guides · _v0.14.0 (canvas/tools/select.ts drillTarget, parentSelection, integralIn, schemeSelection, rotateDraft, smartGuides, GUIDE_PX, joinAtoms)

A triple-click (the view's click count) selects the outermost group, else the page's reaction scheme; a click on a selected group selects the next level under the pointer, and Escape selects the parent before clearing. Integral groups are never drilled into. Alt+click on an atom inside a multi-object selection sets the rotation pivot; the rotate handle shows its angle in the status bar (the view's readout has no angle field) and Shift rotates freely. Smart guides apply only when the dragged selection holds no chemistry: edges and centres snap within 4 screen px to other top-level objects, shown as preview lines that are never committed. Join Atoms merges two selected atoms of different fragments.

## 319. Nudges reach the selection after a click · _v0.14.0 (canvas/tools/select.ts NUDGE; canvas/a11y/controller.ts)

Alt 10 pt, Shift 0.1 pt, plain 1 pt (spec A 3; the modifiers were swapped). The keyboard layer took arrow keys whenever its cursor was set, which a click on an atom did, so nudges never reached the select tool; a pointerdown on the canvas now clears that cursor, and arrows stay with the cursor only when focus came from Tab or Focus Structure.

## 320. Clean Up reports overlaps; flips say what they did · _v0.14.0 (app/canvas-commands.ts relayout, overlapCount; flip commands)

After Clean Up or Lay Out, atom pairs closer than 0.3 bond lengths and bond crossings are counted before and after; new ones are reported in a toast, otherwise the status bar says the check passed (spec A 12). Flips say whether wedges were inverted (configuration kept) or kept (mirror image), with the count.

## 321. Keyboard Shortcuts lists hover keys and conflicts; About lists data sources · _v0.14.0 (ui/help-dialogs.ts)

Two sections come from `HOVER_KEY_MAP` (atom and bond hover keys) and a Key conflicts section lists every command key shared by two commands and every single-letter command key that is also a hover key (hover wins over an atom or bond); rows are keyed through `patchList`. The key map stays fixed (PARITY A-5.1.9). About gains a Data sources list: NMR increments, IR bands, EI fragment rules, solvent residual peaks (Fulmer et al. 2010) and the density table.

## 322. Hover panels without imports, the pending tip and the repeat label · _v0.14.0 (canvas/tools/hotkeys.ts setHoverPanels, onPendingElement, HOVER_KEY_MAP; ui/atom-properties.ts PendingTip)

The hover keys `/` and `=` call panels that `registerAtomPropertyCommands` registers, so hotkeys.ts imports no dialog. `onPendingElement` reports the two-letter reading, shown near the pointer for the rest of the 600 ms. Enter with nothing hovered reopens the label box at the last atom a hover key touched, filled with the last label typed through Enter or `=`; this path was type-checked, not driven (PARITY A-5.3-AC3).

## 323. Atom and bond properties are dialogs; the element tool reads the last pick · _v0.14.0 (ui/atom-properties.ts openAtomProperties; ui/bond-properties.ts openBondProperties; ui/periodic-grid.ts ELEMENT_TOOL_DEF, openElementPicker; canvas/tools/index.ts)

The panels are modal dialogs on `Dialog` with the existing field classes, so no stylesheet was needed; the bond panel sets the order (hydrogen among them) apart from the display. The view registers tool definitions once at construction, so the element tool reads the element last picked instead of being rebuilt; recent elements live in `formchem.recentElements` (8). Circled charges and lone pair bars flip document style values with one op, the same fields the style panel writes.

## 324. Atom numbers are stored, not derived · _v0.14.0 (canvas/render/atom.ts; docs/FORMAT.md atom show_number, number)

The apostrophe key and the panel write `number` explicitly when they turn a number on, so a drawing reads the same in a renderer that does not pass the atom's position. The number is drawn at 70 percent in the free gap. The contract change (FORMAT.md, model.ts, model.py together) was needed because no other field can hold a per-atom display flag.

## 325. The abbreviation library is virtualised · _v0.14.0 (ui/abbreviation-dialog.ts)

Window > Abbreviation Library... lists 221 or more rows over fixed 30 px rows inside a padding window, with a drawn preview, Remove and Define. Define takes a selection with one bond or a SMILES with `[*:1]` points and previews the result before saving.

## 326. Applying a style rescales each fragment about its own centre · _v0.14.0 (app/style-commands.ts applyStyleDraft, parseStyleFile; registerStyleCommands)

Document scope rescales every fragment on every page about its own atom box centre so its median bond length equals the style's (spec 9.4), using `mapSelection` so attached captions follow; the document style is replaced whole and keeps `style.grid`. Selection scope stores the style's values on each touched object as `style` overrides, so a selection can carry a different journal style. Discard overrides clears object `style`, run font and size and arrow widths; `bond_spacing_abs` is always dropped because the applied style gives spacing in percent. Style files are `.fcstyle` JSON (`format: "formchem-style"`, version 1), checked on read; importing stores the style as a document preset in one undo step.

## 327. The style panel shows lengths in the chosen unit · _v0.14.0 (ui/style-dialog.ts)

Lengths show in pt, mm, cm or in and are stored in points; editing a value switches the preset box to Custom. The panel is built once and patched with setValue and setChecked.

## 328. Vertical labels, the allene dot and centred labels · _v0.14.0 (canvas/render/label.ts labelSide, verticalSide, LabelModel.centred; docs/FORMAT.md style allene_dot, vertical_labels)

With `vertical_labels`, H stacks above or below when every bond comes from straight above or below (H on the free side, two or more H), and NH between left and right bonds goes below unless a bond comes from below (spec 8.6); typed labels keep their own order. `allene_dot` draws a collinear carbon between two carbons as a bullet with a tight clip box (0.16 em), so bonds stop at the margin. `label_side: "centre"` now centres the label; it drew as right before. Both style values are a contract change made together in FORMAT.md, model.ts and model.py, default off.

## 329. Butt caps, mitre kites and cut ends · _v0.14.0 (canvas/render/bond.ts mitreHalves, wedgeCorner)

Bond lines use butt caps (spec 8.1), so the half-width pull-backs that made up for round caps at labels are gone. At implicit carbons each reflex gap beside a plain line gets a mitre kite in two halves, capped at a mitre length of 2 x line width (60 degrees); below that, or next to a wedge, a round dot of half the line width fills the join. Gaps under 180 degrees need nothing. Bold bonds and hollow wedges now cut their ends to meet the neighbouring bond as solid wedges did.

## 330. Justified text, the normal override and the formatted editor · _v0.14.0 (canvas/render/text.ts; canvas/text-editor.ts openRuns; canvas/tools/label.ts editTextObject, newTextObject)

Align `j` spreads wrapped lines to the box width across word gaps; paragraph-final lines stay left. A run with `sub: false` written explicitly is "normal", so formula style no longer subscripts it (spec 5.3.9). The text tool opens texts and captions in the rich editor through `view.editor.openRuns` (Enter finishes, Shift+Enter breaks a line), with the plain editor as fallback; before, editing flattened every run into one and lost formatting. Atom labels stay plain strings (PARITY A-5.3.9).

## 331. The colour picker starts with an emphasis red · _v0.14.0 (ui/colour-picker.ts; set-colour)

The first swatch is #c00000 (6.5:1 on white) with a contrast readout, for atoms, bonds, objects and selected characters.

## 332. The grid starts hidden; atoms snap only on request · _v0.14.0 (canvas/grid.ts gridShown, snapAtomsOn, SNAP_ATOMS_KEY, snapAtomPoint, snapShift; canvas/tools/select.ts)

The grid is off unless a window stored `formchem.showGrid = 1`, so windows that chose keep their choice (spec A 3). Atom-placing snaps need Snap to Grid and Snap Atoms to Grid; free objects need only Snap to Grid. The select tool's single-atom drag and moved selections with atoms use the atom rule.

## 333. Page edits are single transactions; auto-grow grows both ways · _v0.14.0 (app/documents.ts addPageEdit, duplicatePageEdit, deletePageEdit, movePageEdit, pageSetupEdit, fitPageEdit; canvas/view.ts pageBox)

Duplicate goes through `extractClip` and `pastePlan`, so every object, atom, bond, anchor and reaction gets fresh ids. Delete removes every object reachable from the page order, groups included. Fit moves everything on the page, locked and hidden too, so the content starts at the margin, then sets the size to content plus twice the margin. An auto-grow page also grows left and up, so switching to auto-grow never moves an object (A-2.1-AC2).

## 334. Headers and footers are HTML on the paper, SVG in pictures · _v0.14.0 (ui/page-furniture.ts furnitureOf, furnitureSvg; canvas/view.ts placeFurniture; app/picture.ts PictureOptions.furniture; app/export-commands.ts)

On the canvas the two lines are HTML inside the paper, patched by a text and zoom key, 9 pt Arimo centred at the larger of 9 pt and half the margin from the edge. `furnitureOf` expands `{page}`, `{pages}`, `{file}` (the file name, else the title) and `{date}` (today, medium locale date). Print with a fixed page draws `furnitureSvg`; print passes `furnitureOf` of the source document so `{pages}` counts the whole drawing, not the printed subset. Cropped pictures carry none.

## 335. The page strip is keyed by page id · _v0.14.0 (ui/page-strip.ts; styles/pages.css)

Always 30 px at the stage bottom while a drawing is open (`view.setInsets({ bottom: 30 })`), so fit and reveal keep clear of it and adding pages never shifts the layout. Tabs are moved or patched, never rebuilt; HTML5 drag reorders; right-click opens the page menu; Left and Right on the tab list step pages. Buttons and tabs are at least 24 px.

## 336. Undo restores the selection of its step · _v0.14.0 (engine/client.ts setSelectionHooks, noteSelection, restoreSelection)

The client keeps the view's selection before each of its own commits and, one microtask later (after the tool sets the new one), the selection after it; undo restores the before and redo the after, pruned against the document. Steps by agents and other windows have no stored selection, so undoing them keeps the current one. Capped at 600 entries.

## 337. Table cells edit through the text editor · _v0.14.0 (canvas/table-edit.ts; canvas/tools/table.ts click)

The existing text editor opens on the cell; a capture keydown listener takes Tab, Shift+Tab and, with auto-grow in the last column, Enter before the editor does. Auto-grow widens the column and heightens the row to fit (caption font, `measure.width`), and Tab past the last cell adds a row in the same transaction as the text. Stoichiometry tables and cells that hold a structure are not edited here.

## 338. TLC editing uses the renderer's lane layout · _v0.14.0 (canvas/tools/tlc.ts tlcLayout)

The old `laneX` put lanes at w(i+1)/(n+1) while the renderer draws them at lane centres, so clicks missed. Spots drag (Rf live, across lanes), Alt duplicates, Shift resizes (diagonal stays round), Mod+click or Delete removes, and deleting a lane's last spot deletes the lane when another remains. Every edit writes `data.rf` (`[{ lane, label?, rf }]`) for notebooks and agents.

## 339. One picture path and FormChem's own encoders · _v0.14.0 (app/picture.ts pictureFile, keepsSource; app/picture-raster.ts; app/export-commands.ts)

Every picture export goes through `pictureFile`. SVG, PNG, PDF (not PDF/A) and EPS carry the drawing; TIFF, JPEG and WebP cannot. TIFF has FormChem's own LZW writer (codes widen when the next code reaches 2^n, clear at 4093, 64 KB strips), one-bit PNG goes through `CompressionStream('deflate')`, and JPEG gets a JFIF density patch: no new dependency. WebKit cannot encode WebP from a canvas, so WebP is refused there with a message.

## 340. Export starts from Preferences every time · _v0.14.0 (ui/export-dialog.ts; ui/prefs/store.ts transparentBackground)

Resolution, background and embedding start from Preferences > Files on every open, and the transparent background is now the default; format, scale, margin, one-bit, SVG text mode and PDF/A are remembered. The options row has a fixed 36 px minimum height, so switching formats never changes the dialog height (399 px for all seven).

## 341. The Print dialog · _v0.14.0 (app/print.ts PrintDialog, printLayout)

Paper (the drawing's page, Letter or A4 with an 18 pt margin), scale (fit, 100 percent or custom), tiling with 10 pt overlap up to 64 sheets, crop marks and a preview whose sheet rectangles are reused and hidden, never rebuilt. The print host is rebuilt per print because it is hidden and not part of the live view. It prints the current page.

## 342. Copy adds a molfile flavour · _v0.14.0 (app/clip-system.ts writeClipboard, promoteConnectionTable)

When Copy carries the drawing it also writes `web chemical/x-mdl-molfile` (or `x-mdl-rxnfile` for a reaction) and a `data-molfile` attribute in the HTML picture. Chromium drops the custom web type and falls back to the basic set, so there the molfile reaches other programs inside the HTML only. On paste a molfile flavour, or a foreign HTML `data-molfile`, wins over plain SMILES text.

## 343. Conditions follow their arrow · _v0.14.0 (canvas/tools/transform.ts arrowFollowers, mapSelection, keepConditionsCentred; canvas/tools/select.ts)

`mapSelection` moves a step's agents and conditions by the same mapping as their arrow when the arrow is selected and they are not, in one draft, so one undo step. Dragging an arrow end calls `keepConditionsCentred` so they stay centred while it stretches.

## 344. Reaction marks come from a registered source · _v0.14.0 (canvas/render/marks-reaction.ts; app/reaction-commands.ts setReactionMarkSource)

Reacting-centre marks per bond (formed two bars, broken a cross, order a circle, stereo a dashed circle, centre one bar, unchanged a thin bar) in teal; coefficients over 1 before the species at 0.25 bond length, in the label font; a badge on the arrow 12 percent from the tail, a green tick when balanced and fully mapped, amber "!" otherwise, with mapped/total under it when map numbers exist. The renderer hands `ChemMarks.sync` objects only, so page reactions and derived balance come from a source the reaction commands register. Badges appear only inside the live canvas, so exports carry coefficients and marks but no badge.

## 345. Spectra tables in one fixed table · _v0.14.0 (ui/analysis-spectra.ts; styles/analysis-spectra.css; ui/analysis-panel.ts)

1H, 13C, IR and MS tabs share one four-column table patched by key with 22 px rows; the solvent select keeps its space (hidden) on IR and MS, so the section height stays 376 px on every tab. 13C shows the DEPT-135 phase from the attached hydrogens. Solvent residual and water peaks (Fulmer et al., Organometallics 2010, 29, 2176) are italic reference rows; predicted shifts do not change with the solvent. Results are cached per fragment content and mode (64 entries).

## 346. Table densities are written with the amount · _v0.14.0 (ui/stoich-panel.ts stoichGrid)

The table density is the row's placeholder, with a title naming its source, and is written into the row when the person enters a mass, volume or equivalents, because the window's grid maths reads only typed densities. The grid copies as tab-separated text or saves as CSV (RFC 4180, CRLF) through the shared save path, 12 columns.

## 347. Found values and the InChIKey row · _v0.14.0 (ui/analysis-panel.ts mountFound; ui/analysis-properties.ts update; engine/analysis-api.ts RuleSet; app/analysis-text.ts)

The found section has one input per element, keyed through `patchList`, with the difference marked over 0.4; typed values are kept per formula. It sits after the name section because the hidden legacy rows rely on `dl[hidden] + .fc-apx` to drop that section's top border. `update(doc, fragments, inchikey?)` keeps the last key while derived data is stale, so the row never flashes a dash. Four adduct rows reuse the isotope plot's styles; Veber and Ghose rows come from `ruleSetOf`.

## 348. The 3D View: handles, tabs, offscreen renders and the live link · _v0.14.0 (ui/view3d-viewer.ts setColour, setOverride, findHBonds; ui/view3d-render.ts; ui/view3d-panel.ts liveLink; ui/view3d-tools.ts ConformerTable; styles/view3d.css)

Labels, marks and hydrogen bonds keep their own 3Dmol handles, so changing one never clears the others. Colour schemes and trace or ribbon are window state only, because FORMAT `display` allows five values. A PNG at any size is drawn in one pass by a second viewer in an offscreen host that copies source, frame, style, labels, surface and camera, so the visible view never resizes; stereo pairs turn by half the stereo angle each way (default 5 degrees). The side column is tabbed (Conformers, Measure, Energy, Surface, Model), each pane built once; Play previews without committing; the Cancel button is always present and only enabled or disabled. After a 2D edit the live link rebuilds 3D if the structure was shown in 3D and has no more atoms than the limit (500, range 50 to 20000).

## 349. Element data and constants are transcribed, with sources · _v0.14.0 (ui/periodic-table-data.ts; ui/periodic-table-window.ts; ui/constants-dialog.ts; styles/reference.css)

Names, configurations, Pauling electronegativity, oxidation states, states and families were transcribed from the PubChem periodic table (NCBI, public domain, retrieved 5 December 2026); weight intervals are CIAAW 2021; isotopes, radii and other weights come from RDKit through `/api/elements`. The About panel names the four sources with versions. Constants are CODATA 2022 plus the exact SI values; 1 kcal = 4.184 kJ.

## 350. Moving many atoms is one op; crossings are swept once · _v0.14.0 (canvas/tools/draft.ts moveAtoms, BULK_MOVE; canvas/render/renderer.ts SWEEP_AT)

Moving 8 or more atoms of a fragment writes one `set objects/<f>/atoms` op instead of two per atom, which had made each nudge copy the atoms map once per atom. When more than 48 bonds are dirty the renderer reruns the crossing sweep once and re-dirties bonds whose crossings changed. At 4x CPU throttling a 2,083-atom peptide nudged in 0.78 s (12.28 before) and undid in 0.07 s (3.36).

## 351. Integration: registrations, menus and keys · _v0.14.0 (app.ts; app/canvas.ts; app/menus.ts; app/commands-shell.ts; ui/icons.ts; ui/home.ts)

app.ts registers the glassware, page, annotation and style commands; app/canvas.ts the atom property and abbreviation commands. The periodic table and constants windows are registered by the 3D commands already; registering them again stopped the window with "duplicate command: periodic-table". A new Format menu holds styles, object style, colour, text, label position, table and TLC rows; the catalogue has 422 commands and no menu id is missing. `Mod+N`, `Mod+O` and `Mod+W` are bound; Join Atoms moved to `Shift+Mod+J` because `dock-adapter.ts` keeps `Mod+J` for the terminal dock; `Mod+B`, `Mod+I` and `Mod+U` format selected text. Seven icons were added in the existing stroke style. Home's Templates sub-heading names the whole-molecule library.

## 352. A dialog that lost focus still hears Escape · _v0.14.0 (ui/dialogs.ts watchStrayKeys)

The xtb and CREST dialogs disable Run while they look for the programs, and Chromium drops focus to the body without a blur, so Escape never reached the dialog. A capture-phase window listener closes the top dialog on Escape and gives Tab back to it when focus is outside.

## 353. The 3D View fills the window · _v0.14.1 (ui/view3d-panel.ts setMax, setSide, loadLayout, saveLayout, RESTORE_ICON; ui/view3d-viewer.ts zoomBy; styles/view3d.css .is-max, .is-noside, .fc-v3d-mouse)

The owner asked why the 3D View was a small popout. The floating geometry stays as it was; `.is-max` pins the same element between the title bar and the status bar with `!important` so the left and top a drag wrote inline survive for the way back. Layout is applied in the constructor while the panel is still hidden, so the first open paints in its final size with no jump. The choice lives in localStorage under `formchem-3d-layout` (wrapped in try and catch; a lost value falls back to full window). Hiding the side tools sets the second grid column to 0 and hides the aside with visibility, so the stage keeps its node and the ResizeObserver resizes the viewer. The mouse line names 3Dmol.js 3.0.0's own mapping (`_handleMouseMove`: left rotates, right or Shift zooms, middle or Ctrl pans, Ctrl+right slabs). The restore glyph is local to the panel because icons.ts has no inward arrows. Escape first leaves full window, then closes.

## 354. A panel with nothing bound picks up the first structure · _v0.14.1 (ui/view3d-panel.ts bind client.on)

A new drawing emits `selection` once from setClient while it is still empty, so the panel bound no fragment and Build 3D stayed disabled when a structure arrived by paste, an agent or a route. On each tx or reset, a panel bound to nothing asks the host for the page's sole or selected fragment again.

## 355. A middle press in the 3D View never pastes · _v0.14.1 (app/clipboard.ts middleIn3d)

Linux pastes the primary selection on a middle click, and the paste event does not land inside the WebGL host, so a preventDefault there is not enough. The clipboard module notes a middle press inside `.fc-v3d` and ignores a paste within 3 s of it; the auxclick default is also prevented in the stage, as the canvas does.

## 361. The window claims its key and signs its picture addresses · _v0.15.0 (io/window-key.ts claimCode, claimKey, loadSigningKey; io/signed-url.ts; engine/database-api.ts; app/live-structures.ts pictureUrl; canvas/render/image.ts; ui/view3d-panel.ts; ui/chat-panel.ts connect)

The window takes the claim code from `#claim=`, removes it from the address at once, and swaps it for the key; a reload uses the key kept in session storage. It then fetches the per-start signing key and signs every address an element loads (thumbnails, attachments, library pictures, drawing media, the chat stream) with expiry rounded up to 15-minute steps two steps ahead, so an address is stable for a while and the browser cache still works. The media cache keys on the plain address and signs only the `href`, so a new signature never empties a picture. The chat stream reopens after an error with a fresh signature; a stream closed on purpose stays closed.

## 362. Answers wait a moment, and Always is per tool · _v0.15.0 (dock-adapter.ts outsideAgents.answer, SETTLE_MS, consentAlwaysAll)

A question that arrives under the pointer cannot be answered by the click meant for the last one: answers in the first second after a question appears or leaves are dropped. Always no longer writes the allow-all setting; the engine records it for the one tool, and the dock's label says so.

## 365. The shared dock 2.3.0 · _v0.16.0 (src/dock/, setup/agents.py DOCK)

`frontend/src/dock/` is the family's dock 2.3.0 copied whole, `MANIFEST.json` and `CONTRACT.md` included; `./formchem agents sync --check` hashes all 15 files against the manifest. 2.3.0 adds the Grok tab, an Install button for a program that is missing (when the adapter gives `install`), and opens Claude Code first when the dock opens with no tab. `DOCK.tabs` in `setup/agents.py`, and so `agents/manifest.json`, lists `grok`. The dock's new words stay in English like the rest of its sentences; FormChem overrides only the five in `dock-adapter.ts` `strings`.

## 367. Grok in the adapter and in the lists of programs · _v0.16.0 (dock-adapter.ts OwnKind, KINDS, tabs, agentStatus; app.ts; ui/prefs/sections.ts; i18n keys part01, part07, part20)

`OwnKind` is `'antigravity' | 'grok'`; the adapter lists `grok` in `tabs().builtin`, its kinds and `agentStatus()`, and opens it through `/api/agent/grok/open`. The eight window sentences that named four programs name five; their keys were changed in place (same index) and every language's entry was rewritten the same way, with the list's case endings kept (Finnish, Hungarian, Turkish and Korean put Grok in the case the sentence needs). "Grok" is in `i18n_tool.py` `NOT_TEXT` like Antigravity, because the path field shows the program's name untranslated.

## 371. Install from the dock and the palette · _v0.16.0 (dock-adapter.ts install; app/commands-shell.ts INSTALLABLE; app.ts installAgent; i18n part23)

The adapter's `install(kind, {cols, rows})` posts to `/api/agents/install` and returns the tab record, which is all dock 2.3.0 needs to show the Install buttons, open the tab and start the program once it is found. The palette has Install Claude Code, Codex, Cursor, Antigravity and Grok (`install-<kind>`), marked `risky` so an agent's `run_command` is asked every time; each calls `dock.install`. The label is the pattern `Install {0}` with the program name untranslated.

## 372. The Windows installer stops the engine first · _v0.16.0 (src-tauri/windows/hooks.nsh NSIS_HOOK_PREINSTALL, NSIS_HOOK_PREUNINSTALL)

The engine is a separate program (`binaries/formchem-engine`, `externalBin`). When FormChem was running, or an engine outlived its window, the installer could not replace `formchem-engine.exe` and showed a stray error. Both hooks now run `"$SYSDIR\taskkill.exe" /F /T /IM formchem-engine.exe` (by its full path, so no PATH lookup), pop its result and wait 800 ms before files are replaced or removed. The hook file was already named in `tauri.windows.conf.json`; the post-install icon hook (entry 307) is unchanged. Not built on Windows.

## 373. The AppImage uses the system's Wayland libraries · _v0.16.0 (src-tauri/src/system_wayland.rs use_system_wayland; main.rs main)

`system_wayland.rs` is the family's file from FormVis with only the names changed (`FORMCHEM_BUNDLED_WAYLAND`, the `formchem:` message). It runs first in `main()` on Linux, before the launch mark, so an AppImage that would otherwise stop with "Could not create default EGL display" starts itself once more with the system's libwayland copies in `LD_PRELOAD`. It does nothing outside an AppImage, so deb, rpm and Flatpak are not affected; `FORMCHEM_BUNDLED_WAYLAND=1` keeps the AppImage's own copies. Not run on a real Wayland desktop.

## 374. The AppImage adds itself to the applications menu · _v0.16.0 (src-tauri/src/desktop_entry.rs; main.rs DESKTOP, desktop_entry_status, desktop_entry_set, setup; build.rs; capabilities/default.json; ui/desktop-entry.ts; ui/prefs/sections.ts, index.ts; app.ts; i18n part24)

`desktop_entry.rs` is the family's file unchanged. `DESKTOP` uses the bundle identifier `ai.nodemode.formchem`, the one-line summary and `Science;Chemistry;Education;`. `sync` runs in `setup` on Linux, after the Wayland restart in `main()` has already happened, and does nothing outside an AppImage (deb and rpm ship their own entry). The two commands are registered everywhere; off Linux they answer `{outcome: none, appimage: false, enabled: false, path: ""}`. Because the window is the engine's loopback page (a remote origin to Tauri), both are listed in `build.rs` `APP_COMMANDS` and allowed in the capability. In the window, `announceEntry` asks `desktop_entry_status` once in the main window (not in `doc-N` windows, and once per session so a reload does not repeat it) and, when the outcome is `added`, shows one toast with a Remove button through the app's own `toast` action; Remove calls `desktop_entry_set(false)`. Preferences, Interface has the group Applications Menu with "Add to the applications menu (AppImage)", hidden unless `appimage` is true. The notice names Preferences, which is what the dialog is called on Linux.

## 375. Interface size is the window's page zoom · _v0.16.0 (src-tauri/src/ui_scale.rs; main.rs chrome on_page_load, invoke_handler; build.rs; capabilities/default.json; ui/ui-scale.ts; ui/boot-scale.ts; main.ts)

`ui_scale.rs` and `ui-scale.ts` are the family's files unchanged. The desktop shell keeps the scale in `ui-scale.json` in the app's config folder and sets it as the web view's page zoom from `on_page_load` of every document window (`chrome`, so `main` and `doc-N` alike, before the page paints), which keeps text sharp and leaves each monitor's own scaling on top. The page is the engine's loopback origin, whose port changes between runs, so the shell's file and not `localStorage` is the source of truth there (`syncScale`). In a browser tab `bootScale` sets CSS `zoom` on the root from `localStorage` before anything else runs: `boot-scale.ts` is the first import of `main.ts`. FormChem had no interface scale before, so nothing is carried over. The commands are allowed in the capability with `core:webview:allow-set-webview-zoom`.

## 376. Interface Size in Preferences and the View menu, with no keys · _v0.16.0 (ui/prefs/sections.ts, index.ts syncScale; app/commands-shell.ts ui-zoom-in, ui-zoom-out, ui-actual-size; app/menus.ts INTERFACE_SIZE; app.ts; i18n part25)

Preferences, Interface has Interface Size: the presets 75, 90, 100, 110, 125 and 150% as a segmented control and a custom value from 50 to 200% in steps of 5; both follow `UI_SCALE_EVENT`, so a change from the menu shows at once. View > Interface Size has Zoom In, Zoom Out and Actual Size (commands in their own group, Interface Size, so the palette tells them from the drawing's Zoom In, Zoom Out and Actual Size). **Ctrl/Cmd `=`, `-`, `0` (and `1`) already zoom the drawing** (`zoom-in`, `zoom-out`, `zoom-fit`, `zoom-100`), so `scaleChord` is not bound and the interface size items carry no keys. In the desktop app the window reads the shell's scale once at start (`syncScale`), because `localStorage` belongs to an engine port that changes between runs. "View > Interface Size" in the note has a `>`, which `i18n_tool.py` does not scan, so it was keyed by hand in part25.

## 377. 26 themes, FORM-DARK and FormChem's accent for new people · _v0.16.0 (ui/themes.ts THEMES, DEFAULT_THEME, DEFAULT_ACCENT, EARLIER_THEME, EARLIER_ACCENT, ACCENTS, accentInk, readChoice, applyTheme; index.html boot; styles/tokens.css --text-on-accent; setup/i18n_tool.py NOT_TEXT; i18n part26)

FormChem offers 26 themes (19 dark, 7 light): its own extra 90s kept, and the family set filling the rest with FORM-DARK first; the family's Cocoa is the one dark theme left out to stay at 26. FORM-DARK carries the greys FormChem's AMOLED Black had, and AMOLED Black is now black on every surface (`--bg-tertiary` too). New people start on FORM-DARK with `#f57e95`, FormChem's hue in the family catalogue, now the first accent swatch. Saved choices are read as before: an appearance-3 record keeps its theme and accent; an appearance-2 record without a theme or with the old `#aba0d3` gets the earlier defaults Studio Dark and `#f97316`, not the new ones; no storage version changed. The inline boot script in index.html knows every new profile, the new defaults and the same appearance-2 rule, so the first frame matches. Text on accent-filled controls uses `--text-on-accent`, now `var(--accent-contrast)`, black or white from `accentInk()` (WCAG contrast); `--accent-ink` was already FormChem's accent-tinted text colour and stays. FORM-DARK is a family name and stays untranslated (`NOT_TEXT`); the eight new labels are translated in part26.

## 378. Dock buttons that stand alone, and long paths that wrap · _v0.16.0 (dock-adapter.ts classes.primaryButton; styles/terminal.css)

Dock 2.3.0 gives its Install buttons only `classes.primaryButton`, without `classes.button`, so FormChem's `fc-btn-primary` alone drew them as bare white boxes; `primaryButton` now carries `fc-btn fc-btn-sm fc-btn-primary`, which changes nothing where the dock already adds `button`. The engine's "not found" sentence lists every folder it looked in as one long word, which ran out of the More agents menu and the dock note; FormChem's own CSS lets those wrap anywhere (the vendored dock CSS is not edited). The README size line had drifted with this release's code and is current again.

## 379. The Chat's provider settings · _v0.17.0 (ui/chat-panel.ts MODES, Cfg, active, keyOf, local, label, paintSettings, onField, persist, removeProvider, saveKey, removeKey, fillModels; styles/terminal.css)

The three per-provider blocks (Anthropic, OpenAI-compatible, Ollama) became one Provider block over the engine's `providers` list: a picker with every preset and your own rows plus "Add your own provider...", Name (own rows only), Address (read-only for presets off this device), Model with the tested model list as suggestions, the key row and its note (the last four characters, an unreadable key's error in the danger ink, or "no key needed" for a local one), where keys are kept, and Remove this provider for your own rows. The picker's options are replaced only when the list changes; every other field is written only when its value differs and it is not focused. Mode, provider fields and keys persist through three separate calls (`/api/settings` `chat`, `PUT /api/chat/providers`, `PUT /api/chat/key`), so a key never travels with a settings write. The agent sentences name OpenCode and Grok Build.

## 380. FormChem's own titlebar on Linux and Windows, macOS menus only in the menu bar · _v0.17.0 (index.html boot; ui/caption-buttons.ts; ui/titlebar-mode.ts; app.ts dragsWindow, markDragRegions; ui/native-menu.ts wantsNativeMenus; app/menus.ts; app/commands-shell.ts; ui/prefs/index.ts, sections.ts)

CONTRACTS.md C4. The boot script decides the class before first paint from `window.__FORMCHEM_TITLEBAR`, which the shell injects per window: `has-overlay-titlebar has-native-menus` on macOS, `has-own-titlebar` or `has-desktop-titlebar` elsewhere, and `data-platform`, `data-form` on Android. `NativeMenus` no longer adds or removes the class, so a failed native build never falls back to an in-window bar on macOS, and Menus in Window (its command, View item, Preferences group and key) is gone. With `has-own-titlebar` the titlebar keeps its icon, menus, centred title and tools, gains minimise, maximise or restore and close in a fifth grid column, and eight resize edges in a fixed layer at `--z-overlay`, hidden while maximised; the existing `data-tauri-drag-region` marks now apply off macOS too, so dragging and double-click to maximise are Tauri's own. Preferences, Interface, Title Bar shows Use the desktop's titlebar only where `titlebar_get` says the setting exists (Linux).

## 381. The window on Android · _v0.17.0 (ui/android.ts onAndroid, formFactor, ask, saveToDevice, gpu, mountAndroid; styles/android.css; app.ts ANDROID_AGENTS, ANDROID_PROGRAMS, androidTabs, menuRow; app/system-open.ts; app/save-file.ts saveOnAndroid; app/documents.ts saveCopy; dock-adapter.ts tabs; ui/chat-panel.ts MODES)

The form factor comes from `window.__FORM_PLATFORM__`, set by the shell before any script and again on `form-platform`. Desktop form keeps the desktop layout; tablet and phone get the coarse-pointer sizes; phone also hides the brand name and the title slot, and the Analysis panel overlays the canvas as it already does under 900 px. `fitMenuRow` is skipped on Android, so no menu folds into More; the row scrolls sideways. Files from other apps arrive through the desktop's `__formchemOpen` hook, now installed on Android too. Exports write into the data folder through `/api/files/write` and go to Android's save sheet; Save a Copy saves the drawing in the app, then offers it to the device. New Terminal, Claude Code and the Install commands say "Not available on Android: agents run in Termux, from the dock", and xtb and CREST say they run only on a computer, through `commands.blocked`, which nothing else set. `data-gpu` records WebGPU, WebGL2 or neither; 3Dmol draws with WebGL2.

## 382. The dock's own tabs on Android · _v0.17.0 (ui/termux.ts; ui/ollama-tab.ts; dock-adapter.ts OFFERED, LABELS, ownTabs; app.ts firstRun)

On Android the dock offers only the Chat of its built-in tabs, plus a Termux tab (the shared Termux bridge: the agents Termux reports, each with a Start button, or the two setup steps and Allow) and an Ollama tab (checks the Ollama provider's address through `/api/chat/test`, and can make Ollama the Chat's provider). The first-run tour, which points at Claude Code's Install button, does not run there. On the desktop the dock adds OpenCode and Ollama tabs and labels Grok as Grok Build through the adapter's `strings` and per-program `label`, without editing the vendored module.

## 383. 67 new strings in every language · _v0.17.0 (i18n/keys/part27.json, locales/*/part27.json; setup/i18n_tool.py NOT_TEXT)

The agent sentences that name OpenCode and Grok Build replace the earlier ones as new keys; product names, the resize edge ids and the untranslated agent list on Home are in `NOT_TEXT`. Sentences the engine or the Android shell sends (where keys are kept, the Termux notes and steps, the Android refusals, Connected) are keyed whole so `t()` finds them when the window shows them.

## 384. The core chemistry in the window on Android, through RDKit.js · _v0.17.0 (engine/rdkit-window.ts; io/api.ts IN_WINDOW, post; engine/client.ts derivedIn; app/documents.ts WINDOW_READS, openInWindow, openPath; ui/android.ts readOnDevice; app/import-files.ts read; package.json @rdkit/rdkit)

The engine's RDKit has no Android build, so on Android `post` hands seven routes to `rdkit-window.ts` instead of the engine: `/api/chem/parse`, `derive`, `convert`, `export`, `layout`, `/api/analysis/properties` and `substructure`, answered in the engine's own shapes so no caller changed. The module is a dynamic import behind `onAndroid()`, so the desktop window never fetches it, and it starts the WebAssembly (the official `@rdkit/rdkit` build, pinned, its `.wasm` emitted by Vite as a hashed asset through `?url` and found by `locateFile`, never a CDN) on the first call, not at first paint. A body it does not cover (base64, reaction SMILES and files, InChI, CML, CDX, a document-scoped substructure query, export formats other than SMILES, CXSMILES, MOL, SDF, InChI and InChIKey) or a WebAssembly that fails to start goes on to the engine, which keeps answering "Not available on Android", so features RDKit.js cannot do keep their message. Fragments cross as V2000 MOL blocks the module writes and reads itself (atom order is the index map; abbreviations, generic atoms, `*` and R# are written as `*` and counted as excluded; zero, hydrogen, ionic and quadruple bonds are left out; `hydrogens` pins, query features and enhanced stereo groups do not cross, which V2000 cannot carry). Formula and masses come from the window's own `fragmentCounts` (so abbreviations count) with RDKit's per-element weights, which differ from the engine's CIAAW table in the last digits; the method line says RDKit.js. Layout keeps unselected atoms in place by a 2D rigid fit and flips a wedge only when the centre's CIP label changed, as the engine's `restereo` does.

The engine still sends `derived` with empty identifiers on Android. `derivedIn` is now the one place the client takes a derived record: on a computer it is the old assignment and emit; on Android it fills the record from RDKit.js against the confirmed document and emits only if the revision is still current, so the status bar and panels keep their placeholder until the real values replace them in place, and a stale fill is dropped. Import reads MOL, SDF and SMILES files picked in the window through the same parse, and Open does when the engine refuses them (it answers 501 or 400 depending on where the stood-in RDKit is reached, so any engine error counts). Files shared from other apps arrive as paths in the app's `Inbox`; when the engine refuses one, `openPath` asks the shell for its text through the bridge's `readText` (`ui/android.ts` `readOnDevice`, `Files.readText`: only inside the data folder, only those file types, at most 64 MiB) and opens it the same way. No engine route was added for it.

## 385. Vite 8.3.8, so npm audit passes again · _after v0.17.1, no version change (package.json devDependencies vite, package-lock.json)

GHSA-p4f5-76q4-ffq7 (critical): Vite 8.3.0 to 8.3.6 lets a dev server exposed to the network run code sent to it, and CI's `npm audit --audit-level=low` failed on 8.3.5. Vite moves to 8.3.8, still pinned exactly as entry 1 pins every dependency; 8.3.7 has the fix and 8.3.8 is the newest 8.3 release. Not 8.4.x, so the window stays on the minor it was built and checked with. The dev server was never exposed (`server.host` is false, entry 15) and Vite does not ship in the app, so no user was at risk; the move keeps the family rule of zero audit findings. The lockfile is npm's output (`npm install --save-exact vite@8.3.8`). Checked: `npm ci`, `npm audit --audit-level=low` (0 vulnerabilities), `npm run typecheck` and `npm run build` pass.

## 386. Home's side panel resizes as FormDeck's · _v0.18.0 (ui/home.ts sidePanel, NAV_DEFAULT)

Double-click or Enter on the edge goes back to 232 px, the arrows move it 8 px (32 with Shift), and hiding or showing the panel moves the focus to the button that undoes it. A drag that folds the panel away keeps the width it started with; it kept 180 px before.

## 387. Preferences move, and work from the keyboard · _v0.18.0 (ui/prefs-frame.ts; ui/prefs/index.ts; ui/titlebar.ts, ui/home.ts data-prefs-open)

`prefs-frame.ts` is the family's copy, shared with FormDeck: arrows, Home and End on the rail, focus kept inside, the window moved by its top bar and its place kept. `translate` moves the frame, so the rail, the wire and the port move with it and nothing is laid out again. It opens at the section it marks; it reopened at the top before. Every gear says whether Preferences is open.

## 388. The dock tour shows once · _v0.18.0 (app.ts keepTour, firstRun, agent-tour-again; dock-adapter.ts setDockTourSeen; ui/prefs/sections.ts plugins; routers/system.py agentTourSeen)

The dock marks the tour as seen in the window's storage, and only when it ends. The desktop window's storage belongs to its port, so a new port or an update lost it. The mark is now a setting in the engine, written when the tour starts. Until the settings are read no tour starts. `src/dock/` is the family's locked copy and did not change. Show agent dock tour again is in Preferences, Plugins and in the command list.

## 389. The desktop window's own settings survive a new port · _v0.18.0 (src-tauri/src/window_store.rs; main.rs open_main; build.rs, capabilities/default.json)

The family's `window_store.rs`: the shell keeps a copy of the main window's storage in its config folder and puts it back before the page runs, so nothing repaints. Drawing windows (doc-N) share the storage and get no script. No key is in that storage.

## 390. The Cocoa theme · _v0.18.0 (ui/themes.ts, index.html PROFILES; i18n part28)

The one family theme FormChem lacked, with the family's values in both tables, since `index.html` paints before the module loads. Part 28 also holds the tour's sentences, in every language.

## 391. Right-click never opens the browser's menu · _v0.18.1 (ui/browser-menu.ts; main.ts; public/splash.html; src-tauri/src/browser_menu.rs, main.rs chrome)

FormChem's window is a web page, so a right-click on anything without a menu of its own opened the web view's (Back, Refresh, Save as, Print). `browser-menu.ts` is the family's file unchanged. It listens on `document` in the bubble phase, so the canvas, the tool rail, page tabs, Home's cards and the database header open their own menus first. The browser's menu stays only where text is typed: `closest('input')` alone would also keep it on sliders, checkboxes and colour swatches, so the input types that take no text are left out by name. The terminal keeps it because xterm moves its text box under the pointer, so the menu there is Cut, Copy, Paste. Android is skipped: there a long press selects text and no browser menu exists. The splash has no module, so it carries one line of its own.

An extension's panel is a frame sandboxed without `allow-same-origin`, so the page cannot reach into it. The shell can: `browser_menu.rs`, the family's file unchanged, holds the same rule for frames only, and `chrome()` adds it with `initialization_script_for_all_frames`, so the main window and every drawing window have it. It listens on the frame's `window`, after the panel's own handlers, so a right-click menu an extension draws itself still opens. Nothing is written into the extension's files, and its sandbox and content security policy stay as they are. In a browser tab (FormChem run from its source folder) there is no shell, so the browser's menu still opens inside a panel there.

## 401. Typed labels: hydrogens first, and symbols that are also groups · _v0.19.1 (canvas/tools/edit.ts interpretLabel; canvas/tools/hotkeys.ts putLabel; ui/atom-properties.ts abbreviation; canvas/render/label.ts labelModel; chem/label-text.ts isTextLabel, GROUP_SYMBOLS; chem/formula.ts, valence.ts, stoich.ts; engine/rdkit-window.ts isDummy, write, read, exportText)

`HO`, `H2N`, `H3N+` and `HCl` now give the heavy atom with its hydrogens and keep the text as typed. `labelModel` turns such a label round when the atom has a bond, so the bond meets the heavy atom on either side; alone on the page it reads as typed. Ac, Pr, Np and Ts typed bare keep the label beside the element, which is what the engine's collision rule needs; with a mass number or a charge (`225Ac`, `Ac3+`) they stay the metal, and so do the two-letter hover keys and the periodic table. A label from the abbreviation picker that is in the library goes on a `*` atom, so Fm and a person's own entry named like an element work; anything else typed there is read as a typed label. Enter on an unchanged `*` label changes nothing.

`isTextLabel` is the window's copy of the engine's rule without the library. The provisional formula leaves such atoms out, and on Android, where no library runs, they are `*` atoms with the `incomplete` note in place of their first element. The Android molfile and SD writer adds the label as an alias line, and its export report carries the notes.

## 402. One formula for several structures · _v0.19.1 (ui/analysis-panel.ts engineCounts, combinedCounts)

With more than one structure on the page or in the selection, the panel added up the window's own counts, which do not know what an abbreviation holds, beside masses that came from the engine. It now adds the engine's formulas. The charge at the end of a formula is ambiguous (`O2-`), so its size comes from the exact mass over m/z. A formula with an isotope or a generic label cannot be added this way and still falls back to the window's counts.

## 403. Every mirror keeps the configuration · _v0.19.1 (canvas/tools/transform.ts invertWedges, MIRROR_TURN; canvas/tools/template.ts fuseOnBond; app/canvas-commands.ts stereoBondsIn; backend services/chem/superatom.py expand)

A hollow wedge is a wedge towards the viewer, but the flip turned only solid and hashed ones, so a centre drawn hollow became its mirror image while the status line said nothing. It now becomes hashed, and `data.hollow` on the bond brings the hollow look back at the next flip; drawing a solid wedge there and flipping drops the mark. Two other places mirror atoms and forgot the wedges: a template fused on the far side of a bond, and Expand Abbreviation when the mirrored layout has fewer clashes.

An orbital has a direction. A mirror sends the angle r to a fixed turn minus r, and the turn depends on the shape: p and sp 180 for left and right, pi 180 for up and down, d 90 for both, because its shaded lobes swap diagonals. s, dz2 and sigma look the same after minus r.

## 404. Joining keeps what belonged to the smaller structure · _v0.19.1 (canvas/tools/merge.ts; canvas/tools/draft.ts mergeFragments, replaceAtom; canvas/tools/select.ts mergeAtoms, duplicateSelection)

`mergeFragments` moved atoms and bonds and dropped the rest. Stereo groups now move with a free number where theirs is taken. A `racemic` or `relative` flag speaks for a whole structure, so on either side it is written out as a group of the centres it covered (the narrow ends of wedges); two racemates joined stay two independent groups. Name, data and R-group definitions fill what the larger structure does not have. Every reference to the structure is moved: captions, brackets, orbitals, arrow anchors, spectra, 3D objects, R-group members, and reaction steps with their coefficients and stoichiometry; in a step that already names the larger structure the smaller one is dropped. When two atoms become one, references to the lost atom go to the kept one. A copy made by dragging with Alt keeps its stereo groups and flag.

## 405. Several files into one folder · _v0.19.1 (app/save-file.ts saveFiles, writeAt; ui/existing-files-dialog.ts; backend routers/files.py taken_files, write_file)

The native save dialog asks before it replaces a file, a folder picker does not, so Each structure wrote over files with the same names. The window now asks the engine which names are taken before it writes the first file, and asks once for all of them; Cancel leaves the folder as it was. Every file that was not on that list is written with `exists: "number"`, so one that appears in between is not replaced either.

## 406. Home offers what was never saved · _v0.19.1 (ui/home-kept.ts; styles/home-kept.css; ui/home.ts refresh, open; engine/session.ts open, forget; app/documents.ts openPath; ui/dialogs.ts askChoice)

The engine had recovery copies and two routes for them, and nothing in the window called them. Home's start page now has two lists that show only when they hold something: Recovered drawings (copies left by a session that ended) and Unsaved drawings (open in the engine with unsaved changes, but not in this window). They load with the library and are painted in the same step, so Home changes once, and `forget` drops a closed drawing from the engine's list so it never flashes there. Discard asks first, because it deletes the only copy.

`openPath` sends `ask`, and the engine answers with the copy instead of opening the file when a newer one exists. Asking first, and not after the file is open, keeps the file's path free for the recovered drawing and Home from flashing between the two. Esc opens nothing and keeps both. `askChoice` is a dialog with any number of buttons; it fills its foot before it opens.

## 407. The last window asks before it closes · _v0.19.1 (app/close-guard.ts; app/documents.ts settleAll; ui/native-menu.ts; ui/updates.ts setBeforeInstall; src-tauri/src/close_guard.rs, main.rs, build.rs, capabilities/default.json; services/history.py autosave_due, autosave_all)

Only Close Drawing asked about unsaved changes; the close button, Alt+F4, Cmd+Q, Close Window and Restart and update ended the app at once. The shell now holds the close of the last document window and asks its page (`formchem://close-asked`); the page answers `heard`, goes through every drawing the engine lists as unsaved, also ones no window shows, and says `quit` when all are answered. A window that is not the last closes without a question, because its drawings stay open in the engine and Home lists them. Drawings answered with Don't Save are closed only when every question is answered, so Cancel on the second one keeps the first; before an update they stay as recovery copies, since a download can still fail.

The page says `ready` when its listener stands and a page load takes that back, so a window that is still loading closes as before. A page that hangs never says `heard`: a close or quit more than 8 seconds after one without an answer goes through. macOS gets its own Quit item, because the system's sends `terminate:`, which reaches neither a close request nor `ExitRequested` (FormCAD's and FormCut's logs). Quit in the Dock's menu, logging out and a crash still ask nothing, so the engine writes the first recovery copy at the next tick after the first change (5 seconds) instead of after the whole interval, and writes one for every unsaved drawing when it is stopped cleanly.

In a browser tab `beforeunload` asks, but not when FormChem reloads itself (`io/reload.ts`), and not on Android, where the page is not a tab.

## 408. A reload brings the drawings back · _v0.19.1 (app/reopen.ts; app.ts startApp; io/reload.ts; i18n/index.ts setLanguage; ui/prefs/index.ts reset)

A language change or Reset Preferences reloads the page, and the new page started with no drawings although the engine still had them. The ids of the open drawings and the active one are kept in `sessionStorage`, which belongs to one window and ends with it. They are used only when the page was reloaded: a tab opened with `window.open` starts with a copy of its opener's `sessionStorage` and must still start on Home. Home opens only when nothing came back, so it does not flash first.

## 409. The sentences of 0.19.1's file and import fixes in every language · _v0.19.1 (i18n part40; setup/i18n_tool.py NOT_TEXT; styles/dialogs.css .fc-dialog-foot)

Part 40 holds the strings of entries 406 and 407 and of the engine's entries 401 and 403, with the engine's own sentences that reach the window (what an import left out). The number leaves room for parts made at the same time. A dialog's buttons wrap when a language needs more room than the dialog has.

## 392. Every export on Android ends in a sheet · _v0.19.0 (ui/android.ts saveFolderToDevice, shownPath, ask; app/save-file.ts toOutbox, saveBlobToDevice, saveFolderOnAndroid; app/export-commands.ts; app/reaction-commands.ts; app/documents.ts; ui/notebook/entry-editor.ts; ui/database-find/export-dialog.ts; ui/database/record-dialog.ts; extensions/host.ts; i18n part34)

Several exports made a browser download, which a WebView drops, so nothing arrived while the window said it had. Every one now goes through the engine's outbox (backend entry 384) and the shell's sheet, and the notice waits for the sheet's answer and uses the name in it, since the person can change the name there. A cancel says nothing. The wait is one hour, not two minutes: a person may stay in the sheet, and the answer that came after the limit was lost.

"Each structure as its own file" is one folder with one sheet, not a sheet for each file. Save As keeps the drawing in FormChem and then offers the sheet; Save a Copy asks no name, since the sheet does; plain Save stays inside the app, where Home lists it. Paths of the app's private folder are not shown, as nobody can go there, and a path field became Choose. Molfile and SMILES come from RDKit.js. Print is off with its reason, as a page in a WebView cannot print.

The type given to the sheet is `application/octet-stream` for all but common types, so that Android does not add an ending to a name it does not know.

Open: a copy saved to the device does not follow later plain Saves, and a whole `.fcdb` database cannot be taken out on Android, only its records.

## 393. Fingers, the keyboard and an old WebView · _v0.19.0 (ui/touch.ts; ui/menu.ts; ui/context-menu.ts; ui/tool-rail.ts; ui/database/table.ts; canvas/hit.ts, view.ts, rulers.ts; canvas/tools; styles/android.css)

- Android's keyboard makes the window shorter. A menu or a table cell that closed on any resize closed itself when its field was tapped. On touch forms only a change of width closes; a change of height places it again. A label being typed on the page moves above the keyboard.
- `(pointer: coarse)` is false on a tablet that also takes a pen. `fitFinger` rewrites those rules when `data-form` is tablet or phone. It walks the style sheets at start and on `form-platform`, so a rule in a sheet loaded later is missed.
- A finger reaches 20 px, by `pointerType`, and the nearest handle wins; a mouse keeps its own numbers. The wider search runs only when the exact one found nothing, and only for a tap, so the eraser and a new bond's end stay exact. A drag that starts on the drawing still moves it when a small drawing's handles would cover it.
- An old WebView (seen in Chrome 113) gives a button's `align-items` another starting value than today's browsers, so `normal` is written out for Android, with no weight against a rule of its own.

Open: at 412 px only File and Edit fit in the title bar and the other menus need a sideways swipe. The 3D view's hint speaks of a mouse on touch forms too.

## 394. The window catches up after time in the background · _v0.19.0 (io/live.ts; io/api.ts; engine/session.ts; engine/client.ts; ui/chat-panel.ts; ui/view3d-panel.ts; ui/database/workspace.ts; ui/notebook/notebook.ts; ui/file-changed-bar.ts; app/live-structures.ts)

Android freezes an app in the background, and its socket can come back open but dead: `readyState` says open and nothing ever arrives. So the page asks and wants an answer: every 20 seconds while visible, on each return (`form-resume` and the browser's own events) and after each edit. No answer in 3 seconds on Android replaces the link, 15 on a computer, where a long calculation must not cut it. A new link makes every view load again what it may have missed.

After a change by request, a link that stays silent for 200 ms makes the window look at once, so the person's own change does not wait for the repair. An edit is sent on one path only, not queued and posted as well. Save waits up to 6 seconds for an unconfirmed edit, which is longer than the repair takes. The Chat's stream opens again after 40 silent seconds, two of the engine's keepalives. 3Dmol draws again on return, as Android may take its graphics away.

Open: a drawing that an agent closes while the link is dead stays on screen. Closing it on reconnect would also close everything after an engine restart.

## Not verified at 0.4.0

The lasso tool in the real window (its band path is the marquee's), touch pinch and Safari gesture events, the Tauri webview (dialogs, native accelerators, `contenteditable="plaintext-only"` in older WebKit), light themes, the rotate handle on dark pages, extensions against a real package, and socket drop with resync during an edit. The title field collapses to a sliver at 1280 px wide because the menu bar takes the room; it predates this work.

## Not verified at 0.5.0

The macOS native menu with the new Reaction submenus and the desktop export path (no Tauri build here), the frozen sidecar carrying the template data, the rail at window heights under 900 px, rotated-box resizing by handles, bracket tilt for crossing bonds that are not perpendicular, table cell editing, TLC spot dragging, orbital phase and fill choices, and the arrow head-size handles (none of the last five are built). Everything else in entries 108 to 131 was exercised in the built window served by the engine under 4x CPU throttling, with a MutationObserver over the app for the zero-flash rule.

## Not verified at 0.6.0

The macOS native menu with the new Structure, View and Analysis items and Export SMARTS in the desktop shell (no Tauri here). With the pinned CLI the owner's `./build_app` on macOS arm64 (Python 3.14.6, Node 24.16, Rust 1.97.1) built the desktop app; nothing was reported about running it. The isotope plot with very large molecules in the window (the route was timed, the plot was not). A `data.attach` member atom that is not a stub gets its wavy mark on its first bond; only stubs and declared `attach` ids were drawn and checked. Everything else in entries 134 to 148 was exercised in the built window served by the engine under 4x CPU throttling, through menus, dialogs and canvas clicks, with state read back from the engine and a MutationObserver showing no shell or canvas container removed.

## Not verified at 0.7.0

No macOS build was made, so none of the macOS paths ran: the one-folder engine in `Contents/Resources/engine` and the launch time against the old 30 seconds, `tauri dev` finding `target/debug/engine`, the dark page in WKWebView (the design avoids WebKit's known gap, but nobody has looked), the native menu with Scale, Grid, Dark Page, Export, Copy As and Paste Special, the predefined Cut, Copy, Paste and Select All, the native save and folder dialogs with `/api/files/write`, the multi-file open dialog of File > Import, `print_window`, PNG rasterising of a data-URI font SVG in WebKit, and the clipboard in WKWebView. Windows WebView2, Firefox and touch widths were not run, nor Ctrl+Alt+= where AltGr types a character. Scaling of images, TLC plates, tables, brackets and orbitals ran only through code shared with the 0.5.0 handles. `cargo check` passed on Linux with a placeholder sidecar. Everything else in entries 149 to 186 was exercised in the built window served by the engine in headless Chromium under 4x CPU throttling, with state read back from the engine and a MutationObserver showing no live container rebuilt.

## Not verified at 0.8.0

The desktop window was not run: the chip in the macOS overlay title bar, a `render` answered by a minimised or hidden WKWebView (the setTimeout path was chosen for it, untried), and WebKitGTK beyond `cargo check`. The agent UI strings were checked in English only; the errText path was checked in German with the 0.7.0 keys. Windows WebView2 was not run. Entries 187 to 200 were exercised in the built window in headless Chromium under 4x CPU throttling (the aspirin and acetic acid runs, Stop and Allow again, undo from the panel, the flashes into a new drawing), with no console errors and no live container rebuilt.

## Not verified at 0.9.0

The desktop window was not run: the Tauri file dialog of Insert > Spectrum from File and of File > Open with the spectrum filter, the native menus with Copy Name, Structure from Name, the predict commands and the Spectrum submenu, the export-spectrum download in WKWebView, and pasting a name from the system clipboard there. Copy as picture of a spectrum and Export Spectrum as a browser download were not exercised; multiplet labels were seen only on predicted spectra. The new strings were checked in English only; the translations land separately. Windows WebView2 and Firefox were not run. Entries 201 to 221 were exercised in the built window served by the engine in headless Chromium under 4x CPU throttling (ten names drawn and their InChIKeys compared, the Name section and Copy Name round trip, a pasted name, two IR files opened, predicted 1H and 13C of ethyl acetate with hover links both ways, a structure edit and Refresh, the y-mode toggle, the editor's zoom, peaks, integrals and links), with no console errors and a MutationObserver showing no live container rebuilt.

## Not verified at 0.10.0

The desktop window was not run: the save dialogs of Export 3D View as PNG and glTF and Export 3D Structure (only the browser download ran; `SUFFIXES` in routers/files.py lacked `.glb`, `.cif`, `.mmcif` and `.ent`, found by reading the code and added before the release, so those desktop saves should now pass), WebGL in WKWebView and WebKitGTK, the native 3D menu, and Open of `.pdb` and `.cif` from the Finder (the file associations do not list them). WebGL ran only as Chromium's SwiftShader software renderer, so speed on a real GPU and driver quirks are unknown. mmCIF was not opened in the panel (3Dmol's `mcif` parser); large proteins (main-thread surfaces, cartoon of thousands of residues) were not timed; undo of a coalesced snapshot write while the panel is open was reasoned about, not exercised (the panel re-applies the object's camera only when the person has not moved the view). The new strings were checked in English, with a lookup check of 68 rendered samples against the keys; the translations land separately. Windows WebView2 and Firefox were not run. Entries 222 to 244 were exercised in the built window served by the engine in headless Chromium with SwiftShader WebGL under 4x CPU throttling (ethanol build, minimise and the C-O measurement, butanol conformers, the butane scan, the three surfaces and ESP, PNG and glTF exports, Insert 3D View with restyling and turning, a PDB through Import and through 3D Structure File..., Extract Ligand, Export 3D Structure, a 3D SD file, the stale rule with undo, light theme and reduced motion), with only SwiftShader driver messages in the console.

## Not verified at 0.11.0

The desktop window was not run: the native Database menu, Choose folder and Choose file in New and Open Database, the import and export path pickers, Link File on records and entries, the entry export save dialog, and dropping an `.fcdb` on the desktop window (there is no Tauri drop handler; only Home's HTML drop area in the browser was tried). The in-window menu bar while the workspace shows is covered by it; the gear menu and toolbar carry the commands. Two windows on one database (live messages for a database a window has not opened, the toolbar's entry count after `entries`) were not exercised. A read-only database held by a second engine was not opened in the window. The table was scrolled with 10,000 records, not 100,000. Two databases with the same title look alike in the Open Database list (only the path tooltip differs). The consent prompt for `db_add_record` and `nb_add_entry` with a window open was not clicked. The HTML entry export was not printed. The new strings are English and not keyed on this base; the keying step and translations follow. Entries 245 to 276 were exercised by integ11 in the built window served by the engine in headless Chromium at 1400 by 880 under 4x CPU throttling (a 10,000 record SD import, table and gallery scrolling, benzene and similarity searches, the SD export and re-import, the plot lasso, Add to Database with a duplicate, a computed field, a notebook entry signed and changed, the HTML export, `.fcdb` by drop and by Open), and earlier by dbview, dbfind and notebook on fake engines and harnesses.

## Not verified at 0.12.0

No real screen reader (VoiceOver, NVDA, Orca): only the live region text was read back in Chromium, and spec C 9.4's 3D part (keyboard bond rotation) is not built. The desktop window was not run, so the native menus for the new rows, the macOS key glyphs for Alt+Cmd+[ and ], the native clipboard flavours (WKWebView may refuse `image/svg+xml` and the `web` custom type), dropping from Finder or another app onto the window, and a real `formai://` link through `followDeepLinks` are all unseen; Ctrl+Alt is AltGr on many European Windows layouts, so Ctrl+Alt+[ and ] may not be typeable there. No sibling app pasted a live structure. Reaction items were never copied as live structures. The xtb and CREST dialogs ran against stand-in programs, and their commands with params (no dialog) were type-checked, not driven. The Preferences dialog's hit targets were measured at standard density only. Paste has no HELM path (read from the code); the HELM dialog and `draw_from_helm` are the ways in.

## Not verified at 0.13.0

The system-open path ran only in the Linux deb under Xvfb (an `.fchem`, a relative `.mol`, a `file://` `.mol`, an `.fcdb`, a relative `.pdb` and a `.jdx`, each at launch and sent to the running app through the single-instance plugin); `RunEvent::Opened` on macOS, Windows argv and both platforms' document icons (entries 306 and 307) were not run, and the AppImage was built but its associations need an integrator (an AppImage cannot install a MIME package or icons). Under Xvfb the PDB's 3D object showed its placeholder (no WebGL snapshot), so its object was confirmed, not its rendering. Home's Demos were checked in headless Chromium under 4x throttling, but the mutation observer was attached after the cards had filled, so the no-flash evidence is the unchanged grid size, the layout shift total and screenshots; the cholesterol copy's 3D object showed its placeholder there too. The browser demos ran in headless Chromium from `file://` on Linux only (no Firefox or Safari, no real double-click on a desktop), the 3D demo on SwiftShader; label typing with the Atom Label and Text tools was not exercised. The new strings (Home's Demos, the five demo titles and descriptions) are English only; the keying step and translations come with 0.14.0.

## Not verified at 0.14.0

Every window check ran in headless Chromium at 4x CPU throttling on Linux; no desktop build was made, so WebKit (macOS, Linux Tauri) and WebView2 were not seen, and WebP export there is refused by design (entry 339). Not driven in a window: the repeat-label Enter (entry 322) and typing a new user label into the inline editor; the Undo Agent Changes dialog (the store and routes were run); TLC Shift resize and lane reordering, the page strip's drag reordering and the Object Style orbital rows (read and type-checked); the dihedral column, bond rotation from the slider and measurement pins in 3D (atom picking in WebGL was not driven); stereo-pair PNGs and the projection toggle were not inspected; Select Reaction Scheme on a real scheme; the chair tools fused on a bond; the overlap toast with real overlaps; printing on paper. `Alt+Mod+Tab` did not reach the window in headless Chromium, and Chromium keeps `Mod+N`, `Mod+W` and `Shift+Mod+J` in a browser tab. Copy was checked in Chromium only (no office program, no system clipboard outside Chromium, no Windows flavours). Four small layout shifts (about 0.003 in total) on the 3D pane hints were seen and not traced. The polish run did not open the Database, Window, Extensions and Help menus and skipped dialogs behind file pickers. The 0.13.0 and 0.14.0 strings were keyed and translated by a separate step at the same time as these notes.

## Not verified at 0.17.0

No desktop build and no APK were made, so the own titlebar, its caption buttons and resize edges, the Linux setting across a restart and macOS menus were type-checked and the shell compiled (`cargo check`), but no window was seen on any system. The Android window, its form factors, the Termux and Ollama tabs and the save sheet were not run on a device; the Kotlin compiled. Entry 384 ran in the built window in headless Chrome with `__FORM_PLATFORM__` set to Android and no engine (aspirin and L-alanine from SMILES to coordinates, identifiers, descriptors, SMARTS and drawn-query substructure hits, layout, MOL and InChI out and the MOL read back, the client filling an empty derived record), and without the flag no RDKit request was made; it did not run in a WebView on a device, against the real engine, or under throttling. The 25 translations of the new strings were written in one pass without a native reviewer.
