# Common tasks

Step by step, with the labels FormChem shows. Part of the [User Manual](User-Manual).

## Draw a structure and check it

1. On Home, press New drawing.
2. Press `R` and click the page: a benzene ring.
3. Press `B` and click a ring atom to grow a bond; click the new end to grow it further.
4. Point at an atom and press `O` to make it oxygen; point at a bond and press `2` to make it double.
5. Open the Analysis panel (the Analysis button in the title bar). Read the formula, molecular weight and InChIKey.
6. Structure > Check Structure lists any problems; press Fix on a row to repair it.
7. Structure > Clean Up Structure (`Shift+Mod+K`) tidies the drawing.
8. File > Save (`Mod+S`) and give it a name.

Faster: copy a SMILES such as `CC(=O)Oc1ccccc1C(=O)O` and press `Mod+V` on the page, or use Insert > Structure from Name... and type "aspirin".

## Draw a two-step reaction scheme

1. Draw the starting material, an arrow (`W`), the intermediate, another arrow and the product.
2. Type reagents above each arrow and conditions below with the Text tool (`T`).
3. Reaction > Perceive Reactions reads the steps.
4. Reaction > Space Reaction lines the scheme up with even gaps.
5. Reaction > Map Atoms marks what changes; the badge on each arrow turns green when a step is balanced and mapped.
6. Reaction > Stoichiometry Panel: type the mass of the limiting reagent and the equivalents of the others to get moles and yields.

## Make a figure for a paper

1. Format > Document Style... and pick the journal style; Apply Style to Document.
2. Arrange > Align and Distribute to line structures up; Arrange > Renumber Compounds for the compound numbers.
3. File > Export > Export as PDF... (or SVG for an editor). Keep "Keep the editable drawing inside the file" on so you can open the picture again later and edit it.
4. For a raster picture, Export as PNG... at 600 or 1200 dpi.

## Find structures in a database

1. File > New Database..., give it a title, press Create.
2. Database > Import Records..., choose an SD or CSV file, check the mapping, press Check, then Import.
3. Draw the substructure in a drawing and select it. File > Databases (`Shift+Mod+D`) switches to the database.
4. Press Structure beside the search bar and choose Substructure. The hits become a hit list.
5. Database > Export Records... writes the hits to an SD file.

## Record an experiment in the notebook

1. With a database open, Database > Notebook > New Notebook Entry..., choose the Reaction template.
2. In your drawing, draw the scheme and press New Scheme from Drawing.
3. Write the procedure, add the product with its mass and yield, attach the spectra files.
4. Database > Notebook > Sign Notebook Entry... when it is final.

## Look at a structure in 3D

1. Select the structure and press `Mod+3`.
2. Press Build 3D.
3. Choose Ball and Stick, then Conformers... to search conformers, or Measure to click atoms for distances and angles.
4. 3D > Insert 3D View puts the view on the page.

## Let an agent draw for you

1. Open the dock (`` Mod+` ``) and choose the Claude Code tab (or Codex, OpenCode, Grok Build). If it shows Install, press it and wait.
2. Ask, for example: "Draw caffeine in FormChem and check it with a render."
3. When the window asks, choose Allow once or Always (for that tool until FormChem restarts).
4. The new structure appears in the window. `Mod+Z` undoes the agent's change in one step; Window > Agent Activity lists every call.

## Save a drawing on Android

1. File > Save.
2. Android's save sheet opens. Choose a folder and a name.
3. Press Save. To cancel, go back; nothing is written.
