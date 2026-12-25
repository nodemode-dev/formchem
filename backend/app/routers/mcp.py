import asyncio
import base64
import copy
import functools
import hashlib
import json
import os
import re
import time
import unicodedata
import uuid
from pathlib import Path

from fastapi import APIRouter, Request, Response

from app.core import config
from app.routers import live
from app.routers.live import local_origin
from app.services import agent_abbrev, agent_balance, agent_db, agent_helm, agent_helm_out, agent_isotopes, agent_library, agent_notebook, agent_pages, agent_standardise, agent_xtb, bridge
from app.services import agent_paths, mcp_contract
from app.services.three_d import agent as agent_three_d
from app.services.hub import HUB, Client

router = APIRouter()
VERSIONS = ["2026-07-28", "2025-11-25"]
LEGACY = ["2025-06-18", "2025-03-26", "2024-11-05"]
DRAWING_FROM = "0.8.0"
HANDOFF_STATES = ("working", "ready", "question", "clear")
OPEN_ROWS = 40
STRUCTURE_ROWS = 200
MOLFILES_IN_TEXT = 3
SERVER = {"name": "formchem", "title": "FormChem", "version": config.VERSION}
CAPS = {"tools": {}, "resources": {}}
LIST_CACHE = {"ttlMs": 60_000, "cacheScope": "private"}
INSTRUCTIONS = ("FormChem is the structure drawing suite of the FormAI family, running on this computer; the person watches it in the FormChem window. "
                "get_context (or list_open_documents) lists the drawings open (id, title, path, unsaved changes, revision, fragments, formula). "
                "Draw directly: draw_from_smiles {smiles} (reaction SMILES draws a scheme) and draw_from_molfile {molfile} lay a structure out and place it clear of the page content as one undo step, "
                "and answer with the new ids, SMILES, InChIKey, formula, warnings and a picture; draw_from_name {name} does the same for a chemical name read offline, and name_structure names what is drawn. Check your work with render (a PNG or SVG of objects, the selection or the page, drawn by the window's own renderer when it is open), "
                "get_structure (SMILES, CXSMILES, InChI, InChIKey, molfile, formula, masses) and validate (the structure check). new_document, open_document, save_document and close_document handle drawings; "
                "convert and batch_convert convert files with the same code as ./formchem convert and batch. "
                "The window's own commands stay reachable through list_commands and run_command; reaction tools (perceive_reactions, map_reaction, export_reaction, reaction_stoichiometry) and analysis tools "
                "(compute_properties, stereo, substructure) work on a drawing directly; predict_nmr gives predicted 1H and 13C shifts and predict_spectrum places a predicted spectrum beside its structure; open_spectrum opens a JCAMP-DX file and spectrum_data, spectrum_peaks, spectrum_pick_peaks, spectrum_integrate and spectrum_export work on spectrum objects; extensions_list and extension_command reach Form extensions; handoff {state: ready or question, note} tells the person where your work stands. "
                "Edit tools change a drawing by id, one undo step per call, and answer with the structure and a picture: get_atoms lists the atom and bond ids; add_atom, add_bond, set_charge, set_atom, "
                "set_stereo, replace_substructure, delete, move, scale, align, clean_layout, add_arrow, add_text and add_reaction. "
                "3D tools work on a structure's stored conformers: build_3d, conformers_3d, minimise_3d, scan_dihedral and measure_3d; open_3d_structure opens PDB, mmCIF, SDF and MOL files, "
                "extract_ligand turns a bound ligand into a structure, export_3d writes MOL, SDF, PDB or XYZ. "
                "Structure databases (.fcdb files): db_list, db_create, db_open, db_import, db_search (substructure, similarity, exact, formula or a query node; answers the hit list and its first rows), "
                "db_get_record, db_add_record, db_update_record and db_export. "
                "Lab notebook entries live in the same database: nb_add_entry adds an open (unsigned) entry with a scheme from reaction SMILES or a drawing, nb_search finds entries by words or substructure. "
                "draw_from_helm {helm} draws a peptide or nucleic acid written in HELM 2 (PEPTIDE1{A.G.C}, RNA1{R(A)P.R(U)}, connections for disulfides) as atoms, one undo step. "
                "The shared structure library every Form app reads: library_list, library_add (favourite, template, recent or live) and live_structure_object (the JSON a sibling app stores). "
                "xtb_optimise and crest_conformers run xtb and CREST when the person installed them, and store the result as the structure's conformers. "
                "compute_surface, energy_terms_3d, rotate_bond_3d, repair_hydrogens_3d, render_3d (a PNG of the 3D view) and fetch_pdb {id} extend the 3D tools. "
                "standardise, balance_reaction, isotope_pattern and export_helm work on SMILES or a drawing; list_pages, add_page, delete_page, set_page, fit_page_to_drawing and list_objects handle pages; "
                "undo_agent_changes goes back to before an agent step; abbreviation_list, abbreviation_define and abbreviation_remove manage the abbreviation library; "
                "fuse_ring and attach_template build onto a drawn structure. space_reaction, fit_arrows_to_conditions and conditions_as_footnotes lay out perceived schemes; "
                "predict_ir_bands and predict_ms_fragments give indicative IR bands and EI fragment ions. "
                "Tools that change what the person sees ask the person in the window to allow agents the first time. Details: resource formchem://guide.")
WORKFLOW = [
    "1. get_context -> window open or not, agents allowed or not, open drawings, catalogue size, your last handoff",
    "2. draw_from_smiles {smiles}, draw_from_name {name} or draw_from_molfile {molfile} -> new object ids, structure and a picture (one undo step); new_document, open_document {path}, save_document, close_document",
    "3. edit by id: get_atoms -> atom and bond ids; add_atom, add_bond, set_charge, set_atom, set_stereo, replace_substructure, delete, move, scale, align, clean_layout, "
    "add_arrow, add_text, add_reaction (one undo step each)",
    "4. check: render {ids | scope} -> picture; get_structure {object} -> SMILES, InChIKey, molfile; validate -> issues by atom and bond id",
    "5. reactions: perceive_reactions, map_reaction, export_reaction, reaction_stoichiometry; analysis: compute_properties, stereo, substructure, name_structure, predict_nmr; files: convert, batch_convert",
    "6. spectra: predict_spectrum, open_spectrum, spectrum_data, spectrum_peaks, spectrum_pick_peaks, spectrum_integrate, spectrum_export",
    "7. 3D: build_3d {object} -> a conformer with energy and the stereo check; conformers_3d, minimise_3d, scan_dihedral, measure_3d; open_3d_structure {path}, extract_ligand, export_3d",
    "7a. databases: db_list -> open and known .fcdb files; db_open {path} or db_create {title}; db_search {db, smiles, mode} -> hit list and rows; db_get_record, db_add_record, db_update_record, db_import, db_export",
    "7b. notebook: nb_add_entry {db, title, template, reaction or doc, products} -> entry number, hash and stoichiometry (never signed); nb_search {db, query, substructure} -> entries newest first",
    "7c. biopolymers: draw_from_helm {helm} -> new ids, formula, masses with method, InChIKey; library: library_list {kind}, library_add {doc or smiles, kinds}, live_structure_object {id}",
    "7d. xtb: xtb_optimise {object, method, solvent, single_point} -> energy in Eh and kcal/mol, gap, converged; crest_conformers {object, ewin, keep} -> ensemble with populations (both need the programs installed)",
    "7e. more 3D: compute_surface, energy_terms_3d, rotate_bond_3d, repair_hydrogens_3d, render_3d (a PNG of the 3D view), fetch_pdb {id}",
    "7f. chemistry: standardise, balance_reaction, isotope_pattern {formula or smiles}, export_helm; pages: list_pages, add_page, set_page, delete_page, fit_page_to_drawing, list_objects; "
    "undo_agent_changes; abbreviations: abbreviation_list, abbreviation_define, abbreviation_remove; building: fuse_ring {bond, size}, attach_template {id, atom or bond}",
    "7g. schemes: space_reaction {reaction?, wrap?, wrap_mode?}, fit_arrows_to_conditions, conditions_as_footnotes (after perceive_reactions); predict_ir_bands, predict_ms_fragments {smiles or object}",
    "8. list_commands {text} and run_command {id} for the window's own menu commands; extensions_list and extension_command for Form extensions",
    "9. handoff {state: ready, note} when you are done; state question when you need the person's input",
]
GUIDE = f"""# FormChem agent guide

FormChem is a chemical structure drawing suite and a member of the FormAI family. The engine on this computer serves this MCP server; the person works in the FormChem window and sees every change there.

## What exists in this version
FormChem {config.VERSION} draws. Drawings are documents the engine owns (docs/FORMAT.md): the person opens them in the window, draws on the canvas with the tool rail and hover keys, and the engine's chemistry (RDKit) works out SMILES, InChIKey, formula, masses, elemental analysis and CIP labels after every change, shown in the Analysis panel with the calculated properties and the isotope pattern. Drawings hold reaction schemes with perceived or hand-set roles, stereo groups, query atoms and bonds, abbreviations and R-group definitions. Files in molfile, SDF, RXN, SMILES, CML and CDXML open as new drawings. Names are read and written offline (a dictionary of common names, a systematic parser and a round-trip-checked namer), JCAMP-DX spectra open as spectrum objects, and 1H and 13C NMR spectra are predicted by FormChem's own increment rules; every computed name and number carries its method and version. Structures carry 3D conformers built by the engine (RDKit ETKDGv3 with MMFF94, MMFF94s or UFF), shown in the 3D View and on the page as 3D objects; PDB and mmCIF files open as 3D objects with their ligands.

How an agent works on drawings:
- Drawing tools (since {DRAWING_FROM}): draw_from_smiles and draw_from_molfile put a structure or a reaction scheme on a drawing as one undo step, in free space right of or below what is there, and answer with the new object ids, the structure in machine form and a picture. With no drawing open they make one and show it in the window.
- Checking tools: render draws objects, the person's selection or the page as PNG or SVG (the window's own renderer when a window is open, so it is what the person sees; otherwise the engine's drawing of the structures). get_structure gives SMILES, CXSMILES, InChI, InChIKey, a molfile, formula and masses. validate runs the structure check. None of them change anything.
- Document tools: list_open_documents, new_document, open_document, save_document (never over another existing file) and close_document (never a drawing with unsaved changes).
- File tools: convert and batch_convert run the same conversion code as ./formchem convert and ./formchem batch, so their output is identical.
- run_command with the window's own commands, the same ones the menus run. Call list_commands first: it gives each id, its params and whether it is on right now. insert-smiles {{"smiles": "c1ccccc1O"}} adds a structure to the active drawing (or a new one) and selects it; new-document, open-recent {{"path"}}, save, undo, redo, select-all, delete, duplicate, flip-horizontal, flip-vertical, rotate-90, scale-selection {{"percent"}} or {{"bond_length"}} (makes structures larger or smaller on the sheet; zoom only changes the view), scale-up, scale-down, align-*, distribute-*, clean-structure, layout-structure, check-structure and the zoom commands act on the active drawing and the person's selection. Chemistry commands work the same way: add-hydrogens, remove-hydrogens, expand-abbreviation, contract-abbreviation, assign-wedges, set-stereo-group-and, set-atom-list, define-rgroup, enumerate-markush, set-reaction-roles {{"role", "objects"}}, copy-smarts and compute-properties. Each command is one undo step.
- The reaction tools below write reaction steps and atom mapping straight into a drawing and read reactions and stoichiometry back.
- The analysis tools below read a drawing: properties, the structure check, CIP stereo and substructure hits. They never change it.
- Form extensions, through extension_command: an extension may read the drawing and apply transactions to it.
- Edit tools (since {DRAWING_FROM}) change a drawing by id without a window: get_atoms names the atoms and bonds, the edit tools below each apply one transaction (one undo step) and answer with the structure in machine form and a picture.
Every change an agent makes is one undo step, so the person undoes a whole call with one Undo in the window. Ids of objects, atoms and bonds are stable: use the ids a tool returned, never positions.

## Tools
- get_context: app, version, whether a window is open, whether agents are allowed, the documents open in the window (id, title, path, unsaved changes, revision, fragment count, formula), the size of the command catalogue and your last handoff. Call it first.
- draw_from_smiles {{smiles, doc?, x?, y?, name?}}: draws SMILES, CXSMILES or reaction SMILES (a scheme with arrow and plus signs) with the scored 2D layout, as one undo step. x and y place the top-left corner in points; left out, FormChem finds free space. Returns ids, structure and a picture.
- draw_from_molfile {{molfile, doc?, x?, y?}}: draws a V2000 or V3000 molfile (or SD records), keeping its coordinates, as one undo step. Returns ids, structure and a picture.
- draw_from_name {{name, doc?, x?, y?, label?}}: draws the structure of a chemical name read offline (FormChem's dictionary of common names, then its systematic name parser), as one undo step. Returns ids, structure and a picture, plus the method, confidence, engine and version of the reading; a name it cannot read is refused with the character where reading stopped.
- name_structure {{smiles? | doc?, object? | selection?}}: the common name and the round-trip-checked systematic name of each structure, each with its method, confidence, engine and version, or the reason there is none. Read only.
- render {{doc?, scope?, ids?, format?, width?, height?, dpi?}}: a PNG (image) or SVG (text) of objects, the selection or the page, and which renderer drew it. Read only.
- get_structure {{doc?, object? | selection?}}: SMILES, CXSMILES, InChI, InChIKey, molfile (V3000 only when needed), formula, average and monoisotopic mass, m/z and elemental analysis per fragment. Read only.
- validate {{doc?, object?}}: the structure check (valence, charges, undefined stereo, overlaps, wedges, isotopes, query features, R-groups) with a valid verdict; check_structure is the same check under its older name. Read only.
- compute_properties {{doc?, object?}}: the calculated properties with their methods; properties is the same list under its older name. Read only.
- predict_nmr {{doc?, object? | smiles, nucleus?, frequency?}}: predicted 1H or 13C shifts with confidence, uncertainty, multiplicity and a journal line (FormChem increments, its own rules and no shift database), each value with its method and version. Read only.
- predict_spectrum {{doc?, object, nucleus?, frequency?, x?, y?}}: adds a predicted 1H or 13C spectrum beside the structure (one undo step), its multiplets, integrals or peaks linked to the atoms; the points come from the spectra data route, recomputed from the structure.
- open_spectrum {{text | base64 | path, name?}}: opens a JCAMP-DX file as a new drawing with one spectrum object per block (the file kept byte for byte) and shows it in the window.
- spectrum_data {{doc?, object?, from?, to?, points?, y_mode?}}: the decimated points, axes, direction, view, frequency and method of a measured or predicted spectrum. Read only.
- spectrum_peaks {{doc?, object?, detect?, from?, to?}}: the stored peaks, integrals and multiplets with their atom links; detect lists what the peak picker finds without adding it. Read only.
- spectrum_pick_peaks {{doc?, object?, from?, to?, max?, threshold?, prominence?, replace?}} and spectrum_integrate {{doc?, object?, from, to | ranges | id, value?}}: add peaks or NMR integrals as one undo step each.
- spectrum_export {{doc?, object?, format?, original?}}: the spectrum as JCAMP-DX or CSV text, or the original file. Read only.
- list_open_documents: the open drawings and which one the window shows. Read only.
- new_document {{title?}}, open_document {{path}}, save_document {{doc?, path?}}, close_document {{doc?}}: make, open, save and close drawings; new and opened drawings show in the window.
- convert {{input, from?, to, output?, v3000?, standardise?}}: converts structure text or a file; the result comes back as text or goes to output. batch_convert {{input_dir, to, output_dir?, standardise?, recursive?, v3000?}}: converts a folder with a failure report, as ./formchem batch does.
- list_commands {{text?, group?, id?, limit?}}: the window's command catalogue (the same commands as the menus, the title bar and the palette): id, label, group, what it does. Commands that arrive in a later version are listed as off.
- run_command {{id, params?, confirm?}}: runs one command in the open window, exactly as the person's click would. A command marked risky needs confirm true.
- extensions_list: the Form extensions FormChem found (installed by FormPortal or run from a folder by form.ext), their state and their commands.
- extension_command {{id, command, args?}}: runs a command an extension contributes, in the open window. The window asks the person to allow the extension the first time.
- handoff {{state?, note?}}: tells the person where your work stands: working, ready (done, for them to look at), question (you need their input; say what in note) or clear. It shows in the window. With no state it lists the current handoffs.
- perceive_reactions {{doc?, page?}}: works out the reaction steps from the arrows and the structures around them and writes them to the drawing (one undo step); steps set by hand are kept. Returns reaction and step ids.
- map_reaction {{doc?, reaction?, step?, mode?}}: maps reactant atoms to product atoms and marks broken, formed and changed bonds (one undo step); mode clear removes the mapping.
- export_reaction {{doc?, reaction?, step?, format?}}: a step as reaction SMILES or RXN (V2000 or V3000). Read only.
- reaction_stoichiometry {{doc?, reaction?, step?}}: moles, equivalents, masses, volumes, limiting reagent and yields from the amounts in the step's grid, with the balance check. Read only.
- properties {{doc?, object?}}: drug-like properties per fragment (cLogP, TPSA, donors, acceptors, rotatable bonds, rings, Lipinski, Veber), each with the RDKit method behind it. Read only.
- check_structure {{doc?, object?, query?}}: the structure check: issues with a code, a severity and the atom and bond ids. Read only.
- stereo {{doc?, object?}}: stereocentres, double bonds and axes with CIP labels, defined or not, and their enhanced stereo groups. Read only.
- substructure {{doc?, smarts | query_object, objects?, chirality?, max_hits?}}: substructure hits across the drawing's fragments by atom and bond id. Read only.
- get_atoms {{doc?, object?}}: every atom (element, x, y, charge, isotope, label, implicit H, CIP, bond ids) and bond (atoms, order, wedge, E or Z) by id, per fragment with formula, SMILES and InChIKey. Read only.
- add_atom {{element, bond_to?, order?, fragment?, x?, y?, doc?}}: one atom; with bond_to it sits at bond length in the freest direction (a zigzag for chains); without, it starts a new fragment. Makes a drawing when none is open.
- add_bond {{atom1, atom2, order?, stereo?}}: bonds two atoms (joining their fragments), or sets the order and wedge of the bond already between them; a wedge's narrow end is at atom1.
- set_charge {{atom, charge}} and set_atom {{atom, element?, isotope?, label?, radical?}}: change one atom.
- set_stereo {{atom, label R|S}} rewrites that centre's wedges to the wanted CIP label; {{bond, label E|Z}} mirrors the smaller side of a chain double bond. It refuses, with the reason, an atom that is not a stereocentre or a ring double bond.
- replace_substructure {{smarts, replacement, object?, all?}}: replaces the first match (all: every match) with a SMILES group, as RDKit ReplaceSubstructs does; the replacement's first atom, or the atom next to its *, takes the outside bonds. Untouched atoms keep ids and places.
- delete {{ids}}, move {{ids, dx, dy}}, scale {{ids?, percent | bond_length, labels?}}, align {{ids, mode}}: arrange atoms and objects; scale changes the drawing, not the zoom.
- clean_layout {{objects?, mode clean|layout}}: Clean Up or Lay Out through the scored layout, with the score before and after.
- add_arrow {{kind?, from, to?, bend?, head?, tail?}}: from and to are [x, y] or an object, atom or bond id. add_text {{text, x?, y?, style?, size?, align?, below?}}: free text, or a caption under a structure. add_reaction {{reaction_smiles, x?, y?}}: a whole scheme from reaction SMILES with its step recorded.
- build_3d {{object?, minimise?, method?}}: 3D coordinates from the 2D drawing (ETKDGv3, then MMFF94 unless asked otherwise) stored as the fragment's conformer, one undo step; answers with energy, method, engine version and whether every stereocentre was kept. A later edit to the structure's atoms or bonds drops its conformers.
- conformers_3d {{object?, n?, window?, keep?, method?}}: a conformer ensemble kept within an energy window, with relative energies and populations. minimise_3d {{object?, conformer?, method?}}: minimises the shown conformer.
- scan_dihedral {{object?, atoms, start?, end?, step?, store?}}: a relaxed dihedral scan, angle against relative energy; read only unless store. measure_3d {{object?, atoms}}: distance, angle or dihedral of a conformer. Read only.
- open_3d_structure {{path, as?, x?, y?}}: a PDB or mmCIF file as a 3D object (the file kept byte for byte), or SDF and MOL records as structures with their file coordinates. extract_ligand {{object?, ligand?}}: a ligand of that 3D object as a 2D structure with its coordinates. export_3d {{object?, format?, conformer?, output?}}: MOL, SDF, PDB or XYZ text with every hydrogen, or a new file.

## Asking the person
Tools that change a drawing or what the person sees (the drawing, document and edit tools, run_command, extension_command, the reaction writers and handoff with a state), and convert or batch_convert writing outside the temporary folder, ask the person in the FormChem window the first time: Deny, Allow once or Always allow. Read-only tools never ask. With no window open there is nobody to ask, and the call is refused with a sentence saying so, unless the person chose Always allow earlier. Agents started from FormChem's own Claude Code, Codex, Cursor or Antigravity tabs are already trusted and are never asked.

## Errors
Every error names the next step. Read it, do that, retry once. If get_context itself fails, the problem is the connection or the engine: ask the person to run ./formchem (or open the app).
"""
RESOURCES = [{"uri": "formchem://guide", "name": "guide", "title": "FormChem agent guide", "description": "What exists in this version, the tools, asking the person and errors.", "mimeType": "text/markdown"}]


class ToolError(Exception):
    pass


class Agent:
    def __init__(self, key: str, name: str):
        self.key = key
        self.name = name or "agent"
        self.inapp = False


SESSIONS: dict[str, Agent] = {}
HANDOFFS: dict[str, dict] = {}


_tool = mcp_contract.described


_S = {"type": "string"}
_DOC = {"type": "string", "description": "Drawing id from list_open_documents; may be left out when one drawing is open or the window shows one"}
_IDS = {"type": "array", "items": {"type": "string"}, "description": "Object ids: fragments, arrows, plus signs, text or groups"}
_FRAG = {"type": "string", "description": "Fragment id (or a 3D object bound to one); may be left out when the drawing has one structure"}
_FF = {"type": "string", "enum": ["MMFF94", "MMFF94s", "UFF"], "description": "Force field (default MMFF94; UFF when MMFF94 has no parameters)"}
TOOLS = [
    _tool("get_context", "FormChem's version, whether a window is open, whether agents are allowed, the drawings open in the window (id, title, path, unsaved changes, revision, fragment count, formula), "
          "the command catalogue size and your last handoff. Draw with draw_from_smiles and draw_from_molfile and check with render, get_structure and validate; "
          "get_atoms names atoms and bonds by id for the edit tools (add_atom, add_bond and the rest); "
          "run_command reaches the window's own commands; perceive_reactions and map_reaction write reactions; compute_properties, stereo and substructure read chemistry.", {},
          title="Read FormChem's context", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("render", "A picture of what the person sees: objects by id, the person's selection in the window or the whole page, as PNG (an image) or SVG (text). With a FormChem window open, the window's own "
          "renderer draws it, arrows, plus signs and text included; with none open the engine draws the structures in the journal style. The answer says which renderer drew it.",
          {"doc": _DOC, "scope": {"type": "string", "enum": ["object", "selection", "page"], "description": "object (the ids given), selection (what the person selected in the window) or page; default object when ids are given, else page"},
           "ids": _IDS, "format": {"type": "string", "enum": ["png", "svg"], "description": "png (default) or svg"},
           "width": {"type": "integer", "description": "Fit into this many pixels across (16 to 8192)"}, "height": {"type": "integer", "description": "Fit into this many pixels down (16 to 8192)"},
           "dpi": {"type": "integer", "description": "PNG resolution at 72 points to the inch (default 144; 18 to 1200)"}},
          title="Render a drawing as a picture", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("draw_from_smiles", "Draws a structure from SMILES or CXSMILES in a drawing with FormChem's scored 2D layout, placed in free space right of or below what is on the page, as one undo step. "
          "A reaction SMILES (reactants>agents>products) draws a scheme with an arrow and plus signs, as Insert Reaction does. With no drawing open it makes one and shows it in the window. "
          "Returns the new object ids with SMILES, CXSMILES, InChIKey, formula and warnings, and a picture to check.",
          {"smiles": {"type": "string", "description": "SMILES, CXSMILES or reaction SMILES, such as CC(=O)Oc1ccccc1C(=O)O; one structure per line"}, "doc": _DOC,
           "x": {"type": "number", "description": "Left edge in points (x to the right); left out: free space"}, "y": {"type": "number", "description": "Top edge in points (y down); left out: free space"},
           "name": {"type": "string", "description": "Name given to the new structure"}}, ["smiles"],
          title="Draw a structure from SMILES", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("draw_from_molfile", "Draws the structure of an MDL molfile (V2000 or V3000) or the first records of SD text in a drawing, keeping the file's own 2D coordinates at the drawing's bond length "
          "(laid out when it has none), placed in free space right of or below what is on the page, as one undo step. With no drawing open it makes one. Returns ids, SMILES, InChIKey, formula, warnings and a picture.",
          {"molfile": {"type": "string", "description": "Molfile or SD text, with its line breaks"}, "doc": _DOC,
           "x": {"type": "number", "description": "Left edge in points; left out: free space"}, "y": {"type": "number", "description": "Top edge in points; left out: free space"}}, ["molfile"],
          title="Draw a structure from a molfile", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("draw_from_name", "Draws the structure of a chemical name in a drawing, read offline by FormChem: a common name from its dictionary (aspirin, caffeine, THF, L-alanine, Taxol) "
          "or a systematic IUPAC name for the common classes (2,2,4-trimethylpentane, (2R)-butan-2-ol, ethyl propanoate, N,N-dimethylpropan-1-amine, pyridine-3-carboxylic acid). "
          "Laid out with the scored 2D layout and placed in free space right of or below what is on the page, as one undo step; with no drawing open it makes one. "
          "Returns the new ids, SMILES, InChIKey, formula and a picture, plus how the name was read: method (dictionary or systematic parser), confidence (high, or medium when "
          "a locant had to be assumed, with the assumption in the notes), engine and version. A name it cannot read is refused with the character where reading stopped; "
          "inverted index names and D-/L- outside the dictionary are refused too. Prefer draw_from_smiles when you know the SMILES.",
          {"name": {"type": "string", "description": "Chemical name, such as aspirin or 2-methylpropan-1-ol (up to 300 characters)"}, "doc": _DOC,
           "x": {"type": "number", "description": "Left edge in points; left out: free space"}, "y": {"type": "number", "description": "Top edge in points; left out: free space"},
           "label": {"type": "string", "description": "Name given to the new structure; default the name read"}}, ["name"],
          title="Draw a structure from a chemical name", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("name_structure", "Names structures without changing anything: for SMILES, one object (a fragment or group), the person's selection in the window, or every fragment of a drawing. "
          "Each answer lists the common name from FormChem's dictionary when there is one and the systematic IUPAC name from FormChem's rule-based namer, which is only given "
          "when it reads back to the same structure (same InChIKey); otherwise no name and the reason (for example salts, unlisted ring systems, stereo outside the parent chain). "
          "Every name carries its method, confidence, engine and version.",
          {"smiles": {"type": "string", "description": "SMILES to name instead of a drawing"}, "doc": _DOC,
           "object": {"type": "string", "description": "A fragment or group id; left out: every fragment"},
           "selection": {"type": "boolean", "description": "True: the fragments the person has selected in the FormChem window"}},
          title="Name a structure", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("get_structure", "The structures of a drawing in machine form: SMILES, CXSMILES, InChI, InChIKey, a molfile (V2000, or V3000 when the structure needs it), formula, average and monoisotopic mass, m/z of "
          "charged structures and elemental analysis, per fragment. For one object (a fragment or a group), the person's selection in the window (selection true) or every fragment. Does not change the drawing.",
          {"doc": _DOC, "object": {"type": "string", "description": "A fragment or group id; left out: every fragment"},
           "selection": {"type": "boolean", "description": "True: the fragments the person has selected in the FormChem window"}},
          title="Read a drawing's structures", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("validate", "Checks the structures of a drawing (spec 9.1 name for check_structure, the same check): valence errors, unusual charges, undefined stereocentres and double bonds, wedge problems, "
          "overlapping or crossing atoms and bonds, uncommon isotopes, query features in a plain drawing and R-group gaps. Each issue has a code, a severity (error, warning, info) and the atom and bond ids; "
          "valid is true when no fragment has an error. Does not change the drawing.",
          {"doc": _DOC, "object": {"type": "string", "description": "One fragment id; left out: every fragment"}},
          title="Validate a drawing's structures", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("compute_properties", "The calculated properties of a drawing's structures per fragment, each with the RDKit method behind it (spec 9.1 name for properties, the same list): formula, MW, exact mass, "
          "cLogP and molar refractivity (Crippen), TPSA, H-bond donors and acceptors, rotatable bonds, rings, aromatic rings, fraction Csp3, charge, stereocentres, Lipinski and Veber verdicts and elemental analysis. "
          "Does not change the drawing.",
          {"doc": _DOC, "object": {"type": "string", "description": "One fragment id; left out: every fragment"}},
          title="Calculate structure properties", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("predict_nmr", "Predicted 1H or 13C NMR of a structure with FormChem's own increment rules (method FormChem increments, no shift database): per-atom shifts with a confidence "
          "(high, medium, low) and an uncertainty in ppm, signals grouped by symmetry with multiplicity, J values and proton counts, a journal-style line, and warnings "
          "(exchangeable, diastereotopic, second order, rotamers). For a fragment of a drawing (doc, object) or SMILES. Does not change the drawing. Predicted values, never measured data.",
          {"doc": _DOC, "object": {"type": "string", "description": "Fragment id; may be left out when the drawing has one fragment"},
           "smiles": {"type": "string", "description": "SMILES instead of a drawing object, such as CCOC(C)=O"},
           "nucleus": {"type": "string", "enum": ["1H", "13C", "both"], "description": "Default 1H"},
           "frequency": {"type": "number", "description": "Spectrometer frequency in MHz for this nucleus (default 400 for 1H, 100 for 13C)"}},
          title="Predict an NMR spectrum", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("predict_spectrum", "Adds a predicted 1H or 13C NMR spectrum of a structure to the drawing beside it, as one undo step: a spectrum object whose source names the fragment, "
          "method, version and frequency, with multiplets and integrals (1H) or peaks (13C) linked to the structure's atoms; the curve is recomputed from the structure, never stored. "
          "Returns the spectrum id, the journal line and the warnings.",
          {"doc": _DOC, "object": {"type": "string", "description": "Fragment id from get_atoms or get_structure"},
           "nucleus": {"type": "string", "enum": ["1H", "13C"], "description": "Default 1H"},
           "frequency": {"type": "number", "description": "MHz; default 400 for 1H, 100 for 13C"},
           "x": {"type": "number", "description": "Left edge in points; left out: right of the structure"}, "y": {"type": "number", "description": "Top edge in points"}},
          ["object"], title="Add a predicted NMR spectrum", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("open_spectrum", "Opens a JCAMP-DX spectrum (IR, Raman, UV-Vis, MS or 1D NMR, every compression form, LINK files with several blocks) as a new drawing with one spectrum object "
          "per data block, the file kept byte for byte, and shows it in the window. Give the file as text, as base64 or as the absolute path of a .jdx, .dx or .jcamp file. "
          "Returns the drawing id and each spectrum's id, technique, nucleus and title, plus the reader's report.",
          {"text": {"type": "string", "description": "The JCAMP-DX file as text, starting with ##TITLE="},
           "base64": {"type": "string", "description": "The file's bytes as base64, instead of text"},
           "path": {"type": "string", "description": "Absolute path of a .jdx, .dx or .jcamp file, instead of text"},
           "name": {"type": "string", "description": "File name for the drawing's title, such as ir-ethyl-acetate.jdx"}},
          title="Open a JCAMP-DX spectrum", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("spectrum_data", "The points of a spectrum object (measured or predicted) as the window draws them: x and y decimated to at most points values with min-max buckets so no peak is lost, "
          "the axis labels and units, the direction (decreasing: the largest x at the left, as for IR wavenumbers and NMR ppm), the view, the y mode (transmittance or absorbance), "
          "the observe frequency for NMR, the method (the JCAMP-DX reader, or the predictor and its version) and the reader's report. Does not change the drawing.",
          {"doc": _DOC, "object": {"type": "string", "description": "Spectrum object id; may be left out when the drawing has one spectrum"},
           "from": {"type": "number", "description": "Range start in the x unit (cm-1, nm, m/z, ppm)"}, "to": {"type": "number", "description": "Range end in the x unit"},
           "points": {"type": "integer", "description": "Most points to return (16 to 2000, default 200)"},
           "y_mode": {"type": "string", "enum": ["transmittance", "absorbance"], "description": "IR, Raman and UV-Vis only; default the spectrum's own"}},
          title="Read a spectrum's points", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("spectrum_peaks", "The peaks, integrals and multiplets stored on a spectrum object, each with its id, position, label and the structure atoms it is linked to; "
          "with detect true it also runs FormChem's peak picker over the range and lists what it finds without adding anything. Does not change the drawing.",
          {"doc": _DOC, "object": {"type": "string", "description": "Spectrum object id; may be left out when the drawing has one spectrum"},
           "detect": {"type": "boolean", "description": "Also list the peaks the picker finds"},
           "from": {"type": "number", "description": "Detection range start in the x unit"}, "to": {"type": "number", "description": "Detection range end in the x unit"}},
          title="Read a spectrum's peaks", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("spectrum_pick_peaks", "Finds the peaks of a spectrum in a range (default all of it) and adds them to its peak list as one undo step, skipping peaks already there: "
          "minima for transmittance, maxima otherwise, sticks above 1 percent of the base peak for MS, NMR lines above six times the noise.",
          {"doc": _DOC, "object": {"type": "string", "description": "Spectrum object id; may be left out when the drawing has one spectrum"},
           "from": {"type": "number", "description": "Range start in the x unit"}, "to": {"type": "number", "description": "Range end in the x unit"},
           "max": {"type": "integer", "description": "Most peaks to add (default 50)"}, "threshold": {"type": "number", "description": "NMR detection floor in y units"},
           "prominence": {"type": "number", "description": "Smallest prominence in y units of the displayed mode"},
           "replace": {"type": "boolean", "description": "Replace the peak list instead of adding to it"}},
          title="Pick a spectrum's peaks", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("spectrum_integrate", "Adds NMR integrals over ranges as one undo step (trapezoid area after a straight baseline between the range ends), scaled like the existing integrals; "
          "with value the first new region reads value and the rest are rescaled. With id and value it renormalises an existing integral, for example to a proton count.",
          {"doc": _DOC, "object": {"type": "string", "description": "Spectrum object id; may be left out when the drawing has one spectrum"},
           "from": {"type": "number", "description": "Range start in ppm"}, "to": {"type": "number", "description": "Range end in ppm"},
           "ranges": {"type": "array", "items": {"type": "array", "items": {"type": "number"}}, "description": "Several [from, to] pairs at once, instead of from and to"},
           "value": {"type": "number", "description": "What the (first new, or the id) integral should read"},
           "id": {"type": "string", "description": "An existing integral id to renormalise to value"}},
          title="Integrate NMR ranges", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("spectrum_export", "A spectrum as a fresh JCAMP-DX 5.01 file (with its peak table when it has peaks), as CSV of every point in display order, or with original true the "
          "imported file untouched. The file comes back as text. Does not change the drawing.",
          {"doc": _DOC, "object": {"type": "string", "description": "Spectrum object id; may be left out when the drawing has one spectrum"},
           "format": {"type": "string", "enum": ["jdx", "csv"], "description": "Default jdx"},
           "original": {"type": "boolean", "description": "With jdx: the original imported file"}},
          title="Export a spectrum as text", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("convert", "Converts structures between file formats with the same code as ./formchem convert: input is structure text or the absolute path of a file; the result comes back as text, "
          "or is written to output (an absolute path; writing outside the temporary folder asks the person the first time, and an existing file is never written over). "
          "Reads SD, SMILES, CXSMILES, InChI, molfile, RXN, reaction SMILES, RD, CML, CDXML, CDX and .fchem; writes smiles, cxsmiles, sdf, molfile, inchi, inchikey, cml, rxn, rsmiles and fchem. "
          "Failures are reported per record.",
          {"input": {"type": "string", "description": "Structure text, or the absolute path of a structure file"}, "from": {"type": "string", "description": "Input format when it cannot be told from the text or the extension"},
           "to": {"type": "string", "description": "Output format: smiles, cxsmiles, sdf, molfile, inchi, inchikey, cml, rxn, rsmiles or fchem"},
           "output": {"type": "string", "description": "Absolute path to write; left out: the result comes back as text"},
           "v3000": {"type": "boolean", "description": "Write molfiles and SD records as V3000"},
           "standardise": {"type": "string", "description": "default (strip salts, neutralise, canonical tautomer, largest fragment) or step names, comma separated; left out: none"}}, ["input", "to"],
          title="Convert structures between formats", readOnlyHint=False, destructiveHint=True, idempotentHint=False, openWorldHint=False),
    _tool("batch_convert", "Converts every structure file in a folder with the same code and output as ./formchem batch, into output_dir (default: a converted folder inside input_dir), "
          "with a CSV report of failed records there. Writing outside the temporary folder asks the person the first time; a folder that already holds files is never written into. Returns a summary per file.",
          {"input_dir": {"type": "string", "description": "Absolute path of the folder to convert"}, "to": {"type": "string", "description": "Output format, as for convert"},
           "output_dir": {"type": "string", "description": "Absolute path of a new or empty folder for the results"},
           "standardise": {"type": "string", "description": "default or step names, comma separated; left out: none"},
           "recursive": {"type": "boolean", "description": "Also convert files in subfolders"}, "v3000": {"type": "boolean"}}, ["input_dir", "to"],
          title="Convert a folder of structure files", readOnlyHint=False, destructiveHint=True, idempotentHint=False, openWorldHint=False),
    _tool("list_open_documents", "The drawings open in FormChem: id, title, path, unsaved changes, revision, fragment count and formula, and which one the window shows. get_context gives the same list with the rest of the context.",
          {}, title="List the open drawings", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("new_document", "Makes a new empty drawing and shows it in the FormChem window. Returns its id for the drawing tools.",
          {"title": {"type": "string", "description": "Title of the drawing (default Untitled)"}},
          title="Make a new drawing", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("open_document", "Opens a file as a drawing and shows it in the window: a FormChem drawing (.fchem), a structure file (molfile, SDF, RXN, RD, SMILES, CXSMILES, CML, CDXML, CDX, InChI) or a picture "
          "FormChem exported with its drawing inside. A file already open is not opened twice. Returns the drawing's structures and a picture.",
          {"path": {"type": "string", "description": "Absolute path of the file"}}, ["path"],
          title="Open a file as a drawing", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("save_document", "Saves a drawing as a .fchem file: to its own file, to path, or, when it has none yet and no path is given, to a new file in FormChem's Drawings folder. "
          "It never writes over another file that exists: choose a new path, or ask the person to save over it in the window (File > Save As).",
          {"doc": _DOC, "path": {"type": "string", "description": "Absolute path to save to; .fchem is added when missing"}},
          title="Save a drawing to a file", readOnlyHint=False, destructiveHint=True, idempotentHint=True, openWorldHint=False),
    _tool("close_document", "Closes a drawing that has no unsaved changes, in the engine and in the window. A drawing with unsaved changes is not closed: save_document first, or ask the person to close it in the window.",
          {"doc": _DOC}, title="Close a drawing", readOnlyHint=False, destructiveHint=True, idempotentHint=False, openWorldHint=False),
    _tool("list_commands", "The window's command catalogue, the same commands as the menus, title bar and palette: id, label, group and what it does; commands of a later version are listed as off. "
          "text narrows by words (all must match), group by one group; id returns one command in full.",
          {"text": _S, "group": _S, "id": _S, "limit": {"type": "integer", "description": "Most rows to return (default 60)"}},
          title="List the window's commands", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("run_command", "Runs one command in the open FormChem window, exactly as the person's click would. Use list_commands to find the id. A command marked risky cannot be undone; pass confirm true for it.",
          {"id": {"type": "string", "description": "Command id from list_commands, such as preferences or show-grid"}, "params": {"type": "object", "description": "Parameters the command lists, if any"},
           "confirm": {"type": "boolean"}}, ["id"],
          title="Run a window command", readOnlyHint=False, destructiveHint=True, idempotentHint=False, openWorldHint=False),
    _tool("fuse_ring", "Fuses a ring onto a drawn bond in the active drawing, on the side with fewer atoms nearby, as one undo step (the window's fuse-ring command). Answers with the new atom ids. Needs the window.",
          {"bond": {"type": "string", "description": "Bond id, or fragment id/bond id, from get_atoms"}, "size": {"type": "integer", "description": "Ring size 3 to 8 (default 6)"},
           "benzene": {"type": "boolean", "description": "A benzene ring with alternating double bonds"}}, ["bond"],
          title="Fuse a ring onto a bond", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("attach_template", "Puts a template (ids from GET /api/templates, such as benzene or pyridine) into the active drawing as one undo step (the window's attach-template command): on atom it merges the "
          "template's least connected atom into that atom, on bond it fuses the template's first ring bond onto that bond, otherwise it is centred at x, y in points. Answers with the new atom ids. Needs the window.",
          {"id": {"type": "string", "description": "Template id"}, "atom": {"type": "string", "description": "Atom id (or fragment/atom) to attach at"},
           "bond": {"type": "string", "description": "Bond id (or fragment/bond) to fuse onto"}, "x": {"type": "number"}, "y": {"type": "number"}}, ["id"],
          title="Attach a template", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("extensions_list", "The Form extensions FormChem found (installed by FormPortal or run from a folder by form.ext): id, name, version, source, state (ready, needs-permission, refused with the reason) and the commands each contributes.",
          {}, title="List the Form extensions", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("extension_command", "Runs a command an extension contributes, in the open FormChem window, as the person's click on it in the Extensions menu would; the person is asked to allow the extension the first time. "
          "id and command come from extensions_list.",
          {"id": {"type": "string", "description": "Extension id"}, "command": {"type": "string", "description": "Command id the extension contributes"}, "args": {"type": "object", "description": "Arguments passed to the extension with the command"}},
          ["id", "command"], title="Run an extension command", readOnlyHint=False, destructiveHint=True, idempotentHint=False, openWorldHint=False),
    _tool("handoff", "Tells the person where your work stands: working (still on it), ready (done, for them to look at) or question (you need their input, say what in note); clear removes your handoff. "
          "It shows in the FormChem window. With no state, lists the current handoffs.",
          {"state": {"type": "string", "enum": list(HANDOFF_STATES)}, "note": {"type": "string", "description": "One short line for the person"}},
          title="Hand the work to the person", readOnlyHint=False, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("perceive_reactions", "Works out the reaction steps of a drawing from where its structures sit around the reaction arrows (before the tail: reactants, after the head: products, beside the arrow: agents and conditions text; "
          "plus signs join) and writes them to the drawing as one undo step. Steps someone set by hand are kept. Returns every reaction with its step ids.",
          {"doc": {"type": "string", "description": "Drawing id from get_context; may be left out when one drawing is open"}, "page": {"type": "string", "description": "Page id; all pages when left out"}},
          title="Perceive reaction steps", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("space_reaction", "Lays a perceived reaction scheme out in one row as one undo step: arrows horizontal, even gaps, plus signs between species, arrows stretched to their conditions; "
          "with wrap (a row width in points) the scheme continues on a new row, joined by a dogleg line or by repeating the last structure.",
          {"doc": _DOC, "page": _S, "reaction": {"type": "string", "description": "Reaction id; every reaction of the page when left out"},
           "wrap": {"type": "number", "description": "Row width in points, 72 to 20000"}, "wrap_mode": {"type": "string", "enum": ["dogleg", "repeat"]},
           "stretch": {"type": "boolean", "description": "Stretch arrows to fit their conditions (default true)"}},
          title="Space a reaction scheme", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("fit_arrows_to_conditions", "Lengthens reaction arrows so their agents and conditions fit above and below them, moving what follows along, as one undo step.",
          {"doc": _DOC, "page": _S, "step": {"type": "string", "description": "Step id; every step of the page when left out"}},
          title="Fit arrows to their conditions", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("conditions_as_footnotes", "Letters each step of a reaction (a), (b) above its arrow and moves the condition texts into one footnote under the scheme, as one undo step.",
          {"doc": _DOC, "page": _S, "reaction": {"type": "string", "description": "Reaction id; the first reaction of the page when left out"}},
          title="Move conditions into footnotes", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("predict_ir_bands", "Predicted IR absorption bands (wavenumber ranges by functional group, textbook values, indicative) for smiles or a drawn structure.",
          {"smiles": _S, "doc": _DOC, "object": _FRAG},
          title="Predict IR bands", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("predict_ms_fragments", "Predicted EI mass spectrum fragment ions (molecular ion, alpha cleavage, benzylic, McLafferty, common neutral losses; indicative) for smiles or a drawn structure.",
          {"smiles": _S, "doc": _DOC, "object": _FRAG},
          title="Predict MS fragments", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("map_reaction", "Maps the atoms of one reaction step (reactant atom to product atom numbers) and marks the bonds broken, formed or changed in order, as one undo step. "
          "mode discard (default) maps from scratch, keep keeps the numbers already drawn, alter may change them, clear removes the mapping.",
          {"doc": {"type": "string"}, "reaction": {"type": "string", "description": "Reaction id from perceive_reactions; the first reaction when left out"},
           "step": {"type": "string", "description": "Step id; the first step when left out"}, "mode": {"type": "string", "enum": ["discard", "keep", "alter", "clear"]}},
          title="Map a reaction's atoms", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("export_reaction", "One reaction step as reaction SMILES (format smiles) or an RXN file (rxn for V2000, rxnv3000), with its map numbers. Does not change the drawing.",
          {"doc": {"type": "string"}, "reaction": {"type": "string"}, "step": {"type": "string"}, "format": {"type": "string", "enum": ["smiles", "rxn", "rxnv3000"]}},
          title="Export a reaction step as text", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("reaction_stoichiometry", "The stoichiometry of one reaction step worked out from the amounts the person typed in its grid and the molecular weights: moles, equivalents, masses, volumes, "
          "the limiting reagent, theoretical yields and the percent yield, plus the balance check. Does not change the drawing.",
          {"doc": {"type": "string"}, "reaction": {"type": "string"}, "step": {"type": "string"}},
          title="Work out a reaction's stoichiometry", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("properties", "Drug-like properties of the structures in an open drawing, per fragment: formula, MW, exact mass, cLogP and molar refractivity (Crippen), TPSA, H-bond donors and acceptors, "
          "rotatable bonds, rings, aromatic rings, fraction Csp3, charge, stereocentres, Lipinski and Veber verdicts and elemental analysis; every value names the RDKit method behind it.",
          {"doc": {"type": "string", "description": "Document id from get_context (optional when one drawing is open)"}, "object": {"type": "string", "description": "One fragment id; absent: every fragment"}},
          title="Read drug-like properties", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("check_structure", "Checks the structures of an open drawing: valence errors, unusual charges, wedge problems, overlapping or crossing atoms and bonds, uncommon isotopes, query features in a plain drawing "
          "and R-group gaps; each issue has a code, a severity (error, warning, info) and the atom and bond ids it concerns.",
          {"doc": {"type": "string", "description": "Document id from get_context (optional when one drawing is open)"}, "object": {"type": "string", "description": "One fragment id; absent: every fragment"},
           "query": {"type": "boolean", "description": "True when the drawing is a search query, so query features are not reported"}},
          title="Check a drawing's structures", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("stereo", "Stereochemistry of an open drawing per fragment: each stereocentre, stereogenic double bond and axis with its CIP label (R, S, r, s, E, Z, M, P), whether it is defined, undefined or unknown, "
          "its enhanced stereo group (abs, and1, or1) and the CXSMILES that carries the groups.",
          {"doc": {"type": "string", "description": "Document id from get_context (optional when one drawing is open)"}, "object": {"type": "string", "description": "One fragment id; absent: every fragment"}},
          title="Read the stereochemistry", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("substructure", "Searches the fragments of an open drawing for a substructure given as SMARTS or as a query fragment drawn in the same drawing; returns every hit with its fragment id and the matched atom and bond ids.",
          {"doc": {"type": "string", "description": "Document id from get_context (optional when one drawing is open)"}, "smarts": {"type": "string", "description": "SMARTS pattern, such as C(=O)[OH]"},
           "query_object": {"type": "string", "description": "A fragment of the drawing to use as the query instead of smarts"},
           "objects": {"type": "array", "items": {"type": "string"}, "description": "Fragment ids to search; absent: all"},
           "chirality": {"type": "boolean"}, "max_hits": {"type": "integer", "description": "Most hits to return (default 1000)"}},
          title="Search for a substructure", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("get_atoms", "The atoms and bonds of a drawing's fragments by id, so edit tools can address them: per fragment its formula, SMILES and InChIKey; per atom the element, x and y in points "
          "(y down), charge, isotope, label, implicit hydrogens, CIP label and bond ids; per bond the two atom ids, order, wedge and E or Z. Does not change the drawing.",
          {"doc": _DOC, "object": {"type": "string", "description": "A fragment or group id; absent: every fragment of the drawing"}},
          title="List atoms and bonds by id", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("add_atom", "Adds one atom as one undo step. With bond_to it bonds to that atom and sits at the drawing's bond length in the freest direction (zigzag for chains, the widest gap at branches) "
          "unless x and y are given; without bond_to it starts a new fragment (or joins fragment, unbonded) in free space or at x, y. Returns the new atom and bond ids, the structure and a picture.",
          {"doc": _DOC, "element": {"type": "string", "description": "Element symbol such as C, N, O, Cl, or * for any atom"},
           "bond_to": {"type": "string", "description": "Atom id to bond the new atom to (get_atoms lists them)"},
           "order": {"description": "Bond order for bond_to: 1, 2, 3, 1.5 (aromatic) or single, double, triple, aromatic; default 1"},
           "fragment": {"type": "string", "description": "Fragment id to add to; absent: bond_to's fragment, or a new fragment"},
           "x": {"type": "number", "description": "Page x in points (right); give with y"}, "y": {"type": "number", "description": "Page y in points (down); give with x"}},
          ["element"], title="Add an atom", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("add_bond", "Bonds two atoms by id as one undo step; when they are already bonded it sets that bond's order and wedge instead. Atoms of two fragments are joined into one fragment. "
          "A wedge or hash has its narrow end at atom1.",
          {"doc": _DOC, "atom1": {"type": "string", "description": "First atom id (the narrow end of a wedge)"}, "atom2": {"type": "string", "description": "Second atom id"},
           "order": {"description": "1, 2, 3, 4, 1.5 (aromatic), single, double, triple, aromatic, dative, zero, hydrogen or ionic; default 1"},
           "stereo": {"type": "string", "enum": ["none", "wedge", "hash", "hollow", "wavy", "either"], "description": "Wedge drawn on the bond; default none"}},
          ["atom1", "atom2"], title="Add or change a bond", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("set_charge", "Sets the formal charge of one atom by id as one undo step; hydrogens follow from the valence.",
          {"doc": _DOC, "atom": {"type": "string", "description": "Atom id"}, "charge": {"type": "integer", "description": "Formal charge from -15 to 15; 0 removes it"}}, ["atom", "charge"],
          title="Set an atom's charge", readOnlyHint=False, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("set_atom", "Changes one atom by id as one undo step: its element (dropping a label, hydrogen count and isotope, as the window's element menu does), isotope, label text or radical.",
          {"doc": _DOC, "atom": {"type": "string", "description": "Atom id"}, "element": {"type": "string", "description": "New element symbol"},
           "isotope": {"type": "integer", "description": "Mass number; 0 for natural abundance"}, "label": {"type": "string", "description": "Text shown for the atom such as OH or D; empty shows the element"},
           "radical": {"type": "string", "enum": ["none", "doublet", "singlet", "triplet"]}}, ["atom"],
          title="Change an atom", readOnlyHint=False, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("set_stereo", "Sets a CIP label as one undo step: atom with R or S rewrites that centre's wedges so it reads as asked; bond with E or Z mirrors the smaller side of a chain double bond "
          "across the bond's line. Fails with the reason when the atom is not a stereocentre or the bond cannot be E or Z.",
          {"doc": _DOC, "atom": {"type": "string", "description": "Stereocentre atom id (label R or S)"}, "bond": {"type": "string", "description": "Double bond id (label E or Z)"},
           "label": {"type": "string", "enum": ["R", "S", "E", "Z"]}}, ["label"],
          title="Set a stereo label", readOnlyHint=False, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("replace_substructure", "Replaces what a SMARTS pattern matches with a SMILES group as one undo step, the way RDKit ReplaceSubstructs does: the matched atoms go and the replacement's first atom "
          "(or the atom bonded to its *) takes their bonds to the rest. Untouched atoms keep their ids and places; only the new part is laid out.",
          {"doc": _DOC, "smarts": {"type": "string", "description": "What to find, such as Cl, [OH] or C(=O)[OH]"},
           "replacement": {"type": "string", "description": "SMILES of what to put in, such as O, OC or *N(C)C"},
           "object": {"type": "string", "description": "Fragment or group to change; absent: every structure"},
           "all": {"type": "boolean", "description": "Replace every match (default: the first only)"}}, ["smarts", "replacement"],
          title="Replace a substructure", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("delete", "Deletes atoms, bonds and objects by id as one undo step, as the window's Delete does: an atom takes its bonds, a fragment left without atoms goes, and a group whose members all go is removed.",
          {"doc": _DOC, "ids": {"type": "array", "items": {"type": "string"}, "description": "Atom, bond and object ids (get_atoms, get_structure)"}}, ["ids"],
          title="Delete atoms, bonds and objects", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("move", "Moves atoms and objects by dx, dy points as one undo step (x right, y down); captions anchored to a moved structure follow it.",
          {"doc": _DOC, "ids": {"type": "array", "items": {"type": "string"}, "description": "Object ids (fragments, arrows, text) or atom ids"},
           "dx": {"type": "number", "description": "Points to the right (negative: left)"}, "dy": {"type": "number", "description": "Points down (negative: up)"}}, ["ids"],
          title="Move atoms and objects", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("scale", "Makes structures larger or smaller on the sheet as one undo step, without a window: by percent or to a median bond length, each about its own centre; with ids the chosen objects "
          "scale together, without them every structure of the drawing. labels true scales line widths, labels and text too. Zoom only changes the view; this changes the drawing.",
          {"doc": _DOC, "ids": {"type": "array", "items": {"type": "string"}, "description": "Object or atom ids; absent: every structure"},
           "percent": {"type": "number", "description": "New size in percent of the current size, 5 to 2000, such as 150"},
           "bond_length": {"type": "number", "description": "Wanted median bond length in points, such as 14.4 or 20"},
           "labels": {"type": "boolean", "description": "Scale line widths, atom labels and text too (default false)"}},
          title="Scale structures", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("align", "Lines up two or more objects (or groups of atoms of different fragments) as one undo step: left, centre or right edges, top, middle or bottom, "
          "or spaces three or more evenly with distribute_h or distribute_v.",
          {"doc": _DOC, "ids": {"type": "array", "items": {"type": "string"}, "description": "Object or atom ids"},
           "mode": {"type": "string", "enum": ["left", "centre", "right", "top", "middle", "bottom", "distribute_h", "distribute_v"]}}, ["ids", "mode"],
          title="Align objects", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("clean_layout", "Tidies structures as one undo step with the window's scored layout: mode clean (Clean Up: even bond lengths and angles, keeping place and shape; atom ids clean only those atoms) "
          "or layout (Lay Out: fresh 2D coordinates). Wedges the new geometry would invert are flipped; returns the layout score before and after (0 is best).",
          {"doc": _DOC, "objects": {"type": "array", "items": {"type": "string"}, "description": "Fragment, group or atom ids; absent: every structure"},
           "mode": {"type": "string", "enum": ["clean", "layout"], "description": "Default clean"}},
          title="Tidy the layout", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("add_arrow", "Adds an arrow as one undo step. from and to are [x, y] in points or ids: an object (the arrow starts and stops half a bond length outside it, on the line between the two), "
          "an atom or a bond (the end is anchored to it, for electron pushing). Without to, a straight arrow four bond lengths long points right. Reaction arrows become steps with perceive_reactions.",
          {"doc": _DOC, "kind": {"type": "string", "enum": ["forward", "equilibrium", "equilibrium_unbalanced", "reversible", "resonance", "retro", "nogo_cross", "nogo_slash", "dashed",
                                                             "curved", "fishhook", "arc", "plain", "fragmentation", "dissociation"], "description": "Default forward"},
           "from": {"description": "Tail: [x, y] in points, or an object, atom or bond id"}, "to": {"description": "Head: [x, y] in points, or an object, atom or bond id"},
           "bend": {"type": "number", "description": "Arc sweep in degrees, positive bulges left of tail to head; curved and fishhook default 90"},
           "head": {"type": "string", "enum": ["full", "half_left", "half_right", "open", "hollow", "none"]}, "tail": {"type": "string", "enum": ["full", "half_left", "half_right", "open", "hollow", "none"]},
           "page": {"type": "string", "description": "Page id for an arrow between points; default the first page"}}, ["from"],
          title="Add an arrow", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("add_text", "Adds text as one undo step: at x, y (top-left, points), as a caption under a structure with below, or in free space. style formula writes chemical subscripts "
          "(H2SO4) automatically; \\n breaks a line. Text above or below a reaction arrow becomes its conditions with perceive_reactions.",
          {"doc": _DOC, "text": {"type": "string", "description": "The words to place"}, "x": {"type": "number", "description": "Left in points"}, "y": {"type": "number", "description": "Top in points"},
           "style": {"type": "string", "enum": ["plain", "formula", "bold", "italic"]}, "size": {"type": "number", "description": "Font size in points (default the caption font)"},
           "align": {"type": "string", "enum": ["left", "centre", "right"]}, "below": {"type": "string", "description": "Fragment or object id to caption; the caption moves with it"},
           "page": {"type": "string", "description": "Page id; default the first page"}}, ["text"],
          title="Add text", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("add_reaction", "Draws a reaction scheme from reaction SMILES (reactants>agents>products) as one undo step: structures, plus signs, the arrow with agents above it, "
          "and the reaction step recorded with its roles. Placed in free space, or with its top-left at x, y. Makes a drawing when none is open.",
          {"doc": _DOC, "reaction_smiles": {"type": "string", "description": "Such as CCO.CC(=O)O>[H+]>CC(=O)OCC.O"},
           "x": {"type": "number", "description": "Left in points"}, "y": {"type": "number", "description": "Top in points"}, "page": {"type": "string", "description": "Page id; default the first page"}},
          ["reaction_smiles"], title="Draw a reaction scheme", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("build_3d", "Builds 3D coordinates for a structure from its 2D drawing as one undo step: ETKDGv3 embedding with a fixed seed (wedges, double-bond geometry and charges kept), then a force-field "
          "minimisation, stored as the fragment's one conformer. Answers with the energy, method and engine version, whether every drawn stereocentre was kept, clashes and warnings.",
          {"doc": _DOC, "object": _FRAG, "minimise": {"type": "boolean", "description": "Minimise after embedding (default true)"}, "method": _FF},
          title="Build a structure in 3D", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("conformers_3d", "Searches conformers of a structure as one undo step: an ETKDGv3 ensemble of n, near duplicates pruned by heavy-atom RMSD, each minimised, then those within window kcal/mol "
          "of the lowest, at most keep, replace the fragment's conformers; the lowest becomes the shown one. Answers with relative energies and Boltzmann populations at 298.15 K.",
          {"doc": _DOC, "object": _FRAG, "n": {"type": "integer", "description": "Conformers to embed, 1 to 1000 (default 50)"},
           "window": {"type": "number", "description": "Energy window in kcal/mol (default 10)"}, "keep": {"type": "integer", "description": "Most conformers kept, 1 to 200 (default 10)"}, "method": _FF},
          title="Search conformers", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("minimise_3d", "Minimises a stored conformer (the shown one by default) with a force field as one undo step and reports the energy before and after, the RMS gradient and whether it converged. "
          "A structure without 3D coordinates is built first.",
          {"doc": _DOC, "object": _FRAG, "conformer": {"type": "string", "description": "Conformer id (c...); default the shown one"}, "method": _FF},
          title="Minimise a conformer", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("scan_dihedral", "Relaxed scan of one dihedral: at each angle from start to end the four atoms' dihedral is held and everything else minimised; answers with angle against relative energy, "
          "the minimum and the barrier. Read-only unless store is true, which keeps one conformer per angle as one undo step.",
          {"doc": _DOC, "object": _FRAG, "atoms": {"type": "array", "items": {"type": "string"}, "description": "Four bonded atom ids in a row; a hydrogen at either end as a1:h0"},
           "start": {"type": "number", "description": "First angle in degrees (default -180)"}, "end": {"type": "number", "description": "Last angle in degrees (default 180)"},
           "step": {"type": "number", "description": "Step in degrees (default 10)"}, "method": _FF, "store": {"type": "boolean", "description": "Keep each point as a conformer (default false)"}},
          ["atoms"], title="Scan a dihedral", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("measure_3d", "Measures a stored conformer: two atoms give a distance in ångström, three an angle and four a signed dihedral in degrees. Atoms are fragment atom ids, hydrogens as a1:h0.",
          {"doc": _DOC, "object": _FRAG, "atoms": {"type": "array", "items": {"type": "string"}, "description": "Two to four atom ids"},
           "conformer": {"type": "string", "description": "Conformer id (c...); default the shown one"}}, ["atoms"],
          title="Measure a conformer", readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False),
    _tool("open_3d_structure", "Opens a PDB, mmCIF, SDF or MOL file into a drawing as one undo step: PDB and mmCIF become a 3D object over the file kept byte for byte (cartoon for a protein, "
          "ligands as ball and stick, waters hidden, the main ligand focused); SDF and MOL records become structures whose file coordinates are kept as their conformer. Answers with the chains, ligands and waters found.",
          {"doc": _DOC, "path": {"type": "string", "description": "Absolute path of the .pdb, .ent, .cif, .mmcif, .sdf or .mol file"},
           "as": {"type": "string", "enum": ["model", "fragment"], "description": "model (default for PDB and mmCIF) or fragment (default for SDF and MOL)"},
           "x": {"type": "number", "description": "Left in points; default free space"}, "y": {"type": "number", "description": "Top in points; default free space"}}, ["path"],
          title="Open a 3D structure file", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("extract_ligand", "Turns a ligand of a 3D object opened from a PDB or mmCIF file into a 2D structure beside it as one undo step: bond orders from a built-in template for common ligands, "
          "otherwise inferred from the geometry and reported; the file coordinates become its conformer. Answers with the new fragment id and its SMILES.",
          {"doc": _DOC, "object": {"type": "string", "description": "The 3D object (o...); may be left out when the drawing has one"},
           "ligand": {"type": "string", "description": "Ligand key chain:het:number such as A:ATP:301, or a het code; default the main ligand"}},
          title="Extract a ligand", readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False),
    _tool("export_3d", "Writes the 3D coordinates of a structure with every hydrogen as MOL (the shown conformer), SDF (every conformer, with energy and method data fields), PDB or XYZ; "
          "answers with the text, or writes it to output (never over an existing file).",
          {"doc": _DOC, "object": _FRAG, "format": {"type": "string", "enum": ["mol", "sdf", "pdb", "xyz"], "description": "Default sdf"},
           "conformer": {"type": "string", "description": "Conformer id, or all; default all for sdf, else the shown one"},
           "output": {"type": "string", "description": "Absolute path of a new file to write; left out, the text comes back"}},
          title="Export 3D coordinates", readOnlyHint=False, destructiveHint=True, idempotentHint=False, openWorldHint=False),
]
AGENT_MODULES = (agent_db, agent_notebook, agent_library, agent_helm, agent_xtb, agent_standardise, agent_balance, agent_isotopes, agent_helm_out,
                 agent_pages, agent_abbrev, agent_three_d)
for _module in AGENT_MODULES:
    TOOLS += _module.TOOLS
NAMES = {t["name"] for t in TOOLS}
MUTATING = {"run_command", "extension_command", "perceive_reactions", "map_reaction", "new_document", "open_document", "save_document", "close_document",
            "draw_from_smiles", "draw_from_molfile", "draw_from_name", "add_atom", "add_bond", "set_charge", "set_atom", "set_stereo", "replace_substructure",
            "delete", "move", "scale", "align", "clean_layout", "add_arrow", "add_text", "add_reaction", "predict_spectrum",
            "open_spectrum", "spectrum_pick_peaks", "spectrum_integrate",
            "build_3d", "conformers_3d", "minimise_3d", "open_3d_structure", "extract_ligand", "fuse_ring", "attach_template",
            "space_reaction", "fit_arrows_to_conditions", "conditions_as_footnotes"}


def _ok(text: str, data: dict | None = None) -> dict:
    out = {"content": [{"type": "text", "text": text}]}
    if data is not None:
        out["structuredContent"] = data
    return out


def _fail(text: str) -> dict:
    return {"content": [{"type": "text", "text": text}], "isError": True}


def _clip(s: str, n: int) -> str:
    s = " ".join(str(s).split())
    return s if len(s) <= n else s[: n - 1] + "…"


def _module_of(name: str):
    return next((m for m in AGENT_MODULES if name in m.NAMES), None)


def _mutating(name: str, args: dict) -> bool:
    module = _module_of(name)
    if module is not None:
        return module.mutating(name, args)
    if name in MUTATING:
        return True
    if name == "handoff":
        return bool(args.get("state"))
    if name == "convert":
        return bool(args.get("output")) and not _temporary(args.get("output"))
    if name == "batch_convert":
        return not _temporary(args.get("output_dir") or f"{args.get('input_dir') or ''}/converted")
    if name == "scan_dihedral":
        return args.get("store") is True
    if name == "export_3d":
        return bool(args.get("output")) and not _temporary(args.get("output"))
    return False


def _temporary(path: object) -> bool:
    from app.services import agent_convert
    return isinstance(path, str) and bool(path.strip()) and agent_convert.in_temp(path.strip())


def _inapp(request: Request) -> tuple[bool, str]:
    try:
        from app.services import claude_code
    except ImportError:
        return False, ""
    value = request.headers.get(claude_code.INAPP_HEADER, "")
    if not claude_code.is_inapp(value):
        return False, ""
    return True, claude_code.inapp_name(value)


def _agent(request: Request, params: dict) -> Agent:
    sid = request.headers.get("mcp-session-id")
    info = (params.get("_meta") or {}).get("io.modelcontextprotocol/clientInfo") or {}
    key = sid or f"anon-{info.get('name') or 'agent'}"
    a = SESSIONS.get(key)
    if a is None:
        a = SESSIONS[key] = Agent(key, info.get("name") or "agent")
    a.inapp, tab = _inapp(request)
    if a.inapp:
        a.name = tab
    HUB.seen_agent(a.name, a.key)
    return a


ASK_ARGS_MAX = 20_000
NAME_MAX = 60
EVERY_TIME = frozenset({"run_command", "extension_command"})
NO_ALWAYS = EVERY_TIME | {"xtb_optimise", "crest_conformers", "abbreviation_define", "abbreviation_remove"}
HIDDEN = frozenset({"Cc", "Cf", "Zl", "Zp", "Co", "Cs", "Cn"})
READ_PATHS = {"open_document": "path", "open_spectrum": "path", "open_3d_structure": "path", "db_import": "path", "db_open": "path"}
WRITE_PATHS = {"save_document": "path", "convert": "output", "export_3d": "output", "db_create": "path", "db_export": "path"}
FOLDER_PATHS = {"batch_convert": ("input_dir", "output_dir")}
PLAN = "_plan"


def _shown(value) -> str:
    text = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False, default=str)
    return "".join(f"\\u{{{ord(ch):04x}}}" if unicodedata.category(ch) in HIDDEN else ch for ch in text)


def _shown_path(path) -> str:
    return "".join(f"\\u{{{ord(ch):04x}}}" if unicodedata.category(ch).startswith("M") else ch for ch in _shown(str(path)))


def _ask_name(a: Agent) -> str:
    if a.inapp:
        return a.name
    name = _shown(unicodedata.normalize("NFKC", str(a.name or "agent")))
    return f"Outside agent: {name[:NAME_MAX]}"


secret_name = mcp_contract.secret_name


def carries_secret(args: object) -> bool:
    if isinstance(args, dict):
        return any(secret_name(k) or carries_secret(v) for k, v in args.items())
    if isinstance(args, list):
        return any(carries_secret(v) for v in args)
    return False


def _fingerprint(value) -> str:
    return "<hidden, " + hashlib.sha256(json.dumps(value, sort_keys=True, default=str).encode("utf-8")).hexdigest()[:8] + ">"


def _masked(value):
    if isinstance(value, dict):
        return {k: _fingerprint(v) if secret_name(k) else _masked(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_masked(v) for v in value]
    return value


def _describe_args(args: dict) -> str:
    parts = [f"{_shown(k)}={_fingerprint(v) if secret_name(k) else _shown(_masked(v))}" for k, v in args.items() if not str(k).startswith("_")]
    return ", ".join(parts) if parts else "no arguments"


def _asked(name: str, args: dict, paths: list[Path] | None = None, overwrite: bool = False) -> str:
    if paths:
        shown = ", ".join(_shown_path(p) for p in paths)
        head = f"{'write over' if overwrite else 'use'} {shown} with {name.replace('_', ' ')}" + ("" if overwrite else " (outside the folders agents may use)")
    elif name == "run_command" and args.get("id"):
        head = f"run the window command {_shown(str(args.get('id')))}"
    elif name == "extension_command" and args.get("command"):
        head = f"run the extension command {_shown(str(args.get('command')))} of {_shown(str(args.get('id') or ''))}"
    elif name == "handoff" and args.get("state"):
        head = f"post a {_shown(str(args.get('state')))} handoff in the window"
    else:
        head = f"use {name.replace('_', ' ')}"
    return f"{head} (tool {name}: {_describe_args(args)})"


async def _gate(a: Agent, name: str, args: dict, paths: list[Path] | None = None, overwrite: bool = False) -> str | None:
    from app.services import consent
    every_time = name in EVERY_TIME
    if a.inapp and not paths and not every_time:
        return None
    what = _asked(name, args, paths, overwrite)
    label = _ask_name(a)
    if len(what) + len(label) > ASK_ARGS_MAX:
        return (f"The arguments to {name} are too long to show the person in full in one question ({len(what):,} characters, at most {ASK_ARGS_MAX:,}). "
                "Split the work into smaller calls, then retry.")
    always_ok = name not in NO_ALWAYS and not carries_secret(args)
    return await consent.refusal(label, name, what, always_ok=always_ok, asked_every_time=bool(paths) or every_time, inapp=a.inapp and not every_time)


def _final_write(name: str, raw: Path, args: dict) -> Path:
    from app.core import files
    from app.services import package
    from app.services.database import schema
    if name == "save_document":
        return files.with_suffix(raw, package.EXT)
    if name == "db_create" and raw.suffix.lower() != schema.EXTENSION:
        return raw.with_name(raw.name + schema.EXTENSION)
    return raw


def _own_file(args: dict) -> Path | None:
    from app.services.store import STORE
    wanted = args.get("doc")
    sessions = list(STORE.sessions.values())
    s = STORE.sessions.get(wanted) if isinstance(wanted, str) else (sessions[0] if len(sessions) == 1 else None)
    return s.path if s is not None and s.path is not None else None


def _convert_input_is_path(value) -> bool:
    from app.services import agent_convert
    try:
        return agent_convert.is_path(value) or (isinstance(value, str) and os.path.isabs(value) and "\n" not in value and os.path.lexists(value))
    except agent_convert.ConvertError as exc:
        raise ToolError(str(exc)) from None


def _plan_paths(name: str, args: dict) -> dict:
    plan: dict = {"reads": {}, "writes": {}, "folders": {}, "touched": [], "overwrite": False}
    key = READ_PATHS.get(name)
    if key and args.get(key) is not None:
        p = agent_paths.real(agent_paths.exact(args[key], key))
        plan["reads"][key] = p
        plan["touched"].append(p)
    if name == "convert" and _convert_input_is_path(args.get("input")):
        p = agent_paths.real(agent_paths.exact(args["input"], "input"))
        plan["reads"]["input"] = p
        plan["touched"].append(p)
    key = WRITE_PATHS.get(name)
    if key and args.get(key) is not None:
        final = _final_write(name, agent_paths.exact(args[key], key), args)
        replace = name == "save_document" and _own_file(args) is not None and agent_paths.real(final) == _own_file(args)
        folder, leaf = agent_paths.write_plan(final, replace)
        target = Path(folder[0]) / leaf
        plan["writes"][key] = (folder, leaf, replace)
        plan["touched"].append(target)
        plan["overwrite"] = plan["overwrite"] or replace
    elif name == "save_document":
        own = _own_file(args)
        if own is not None:
            folder, leaf = agent_paths.write_plan(own, True)
            plan["writes"]["path"] = (folder, leaf, True)
            plan["touched"].append(Path(folder[0]) / leaf)
            plan["overwrite"] = True
    for key in FOLDER_PATHS.get(name, ()):
        if args.get(key) is not None:
            p = agent_paths.real(agent_paths.exact(args[key], key))
            plan["folders"][key] = p
            plan["touched"].append(p)
    if name == "batch_convert" and args.get("output_dir") is None and "input_dir" in plan["folders"]:
        plan["touched"].append(plan["folders"]["input_dir"] / "converted")
    if name in ("run_command", "extension_command"):
        inner = args.get("params") if name == "run_command" else args.get("args")
        found = sorted(mcp_contract.path_keys(inner)) if isinstance(inner, (dict, list)) else []
        if found:
            raise ToolError(f"{name} does not take file paths ({', '.join(found)}). Use the file tools (open_document, save_document, convert and the rest), "
                            "which check the folders agents may use.")
    return plan


def _handoff_line(h: dict) -> str:
    return f"{h['agent']}: {h['state']}" + (f" ({_clip(h['note'], 80)})" if h.get("note") else "") + f" at {h['at'][11:16]}"


def _documents() -> list[dict]:
    from app.services.store import STORE
    out = []
    for s in sorted(list(STORE.sessions.values()), key=lambda x: x.opened):
        with s.lock:
            frags = [k for k, o in (s.doc.get("objects") or {}).items() if isinstance(o, dict) and o.get("kind") == "fragment"]
            derived = s.derived if s.derived is not None and s.derived.get("rev") == s.rev else None
            found = (derived or {}).get("fragments") or {}
            formulas = [found[k].get("formula") for k in frags if isinstance(found.get(k), dict) and found[k].get("formula")]
            out.append({"id": s.id, "title": s.doc.get("title") or "Untitled", "path": str(s.path) if s.path else None, "dirty": s.dirty, "rev": s.rev,
                        "fragments": len(frags), "formula": " + ".join(formulas) if derived is not None else None})
    return out


def _document_line(d: dict) -> str:
    formula = d["formula"] if d["formula"] is not None else "still being worked out"
    return (f"- {d['id']} \"{_clip(d['title'], 60)}\"" + (" (unsaved changes)" if d["dirty"] else "") + f" · rev {d['rev']} · {d['fragments']} fragment"
            + ("" if d["fragments"] == 1 else "s") + (f" · {formula}" if d["fragments"] else "") + f" · {d['path'] or 'not saved yet'}")


async def t_get_context(a: Agent, args: dict) -> dict:
    from app.routers import commands as cat
    s = config.read_settings()
    wins = bridge.windows()
    away = sum(1 for c in wins if c.away)
    blocked = bool(s.get("agentsBlocked"))
    allowed = not blocked and (bool(s.get("agentsAllowed")) or any(c.agents for c in wins))
    lines = [f"FormChem {config.VERSION} · engine at /mcp · client {a.name}" + (" (FormChem's own tab)" if a.inapp else "")]
    if wins:
        lines.append(f"Window: {len(wins)} open" + (f" ({away} in the background)" if away else ""))
    else:
        lines.append("Window: none open (run_command, extension_command and the handoff display need it: ask the person to run ./formchem or open the app)")
    if a.inapp:
        lines.append("Agents: you run in FormChem's own tab, so you are never asked for permission")
    else:
        lines.append("Agents: " + ("blocked by the person (Preferences)" if blocked else "allowed" if allowed else "not yet allowed (your first change asks the person in the window)"))
    docs = _documents()
    if docs:
        lines.append(f"Documents: {len(docs)} open (draw on them with draw_from_smiles and draw_from_molfile, edit them by id with get_atoms and the edit tools, check them with render, get_structure and validate, "
                     "write reactions with perceive_reactions and map_reaction, read them with export_reaction, reaction_stoichiometry, compute_properties, stereo and substructure)")
        lines.extend(_document_line(d) for d in docs)
    else:
        lines.append("Documents: none open (draw_from_smiles makes one as it draws; new_document makes an empty one; open_document {path} opens a file)")
    count = cat.size()
    lines.append(f"Commands: {count} in the catalogue (list_commands)" if count else "Commands: the catalogue is empty until a window has opened (list_commands)")
    mine = HANDOFFS.get(a.name)
    if mine:
        lines.append("Your handoff: " + _handoff_line(mine))
    lines.append("Workflow:")
    lines.extend(WORKFLOW)
    return _ok("\n".join(lines), {"app": config.APP_NAME, "version": config.VERSION, "window": bool(wins), "windows": len(wins), "agentsAllowed": allowed, "agentsBlocked": blocked,
                                  "inapp": a.inapp, "documents": docs, "drawingTools": True, "drawingFrom": DRAWING_FROM, "commands": count, "handoff": mine})


async def _active_doc() -> str | None:
    from app.services import agent_out
    if not bridge.window_connected():
        return None
    try:
        return (await agent_out.selection()).get("doc")
    except agent_out.RenderError:
        return None


async def _doc_id(args: dict, create: bool = False) -> tuple[str, bool]:
    from app.services.store import STORE
    wanted = str(args.get("doc") or "").strip()
    if wanted:
        if wanted not in STORE.sessions:
            raise ToolError(f"No open drawing has the id {wanted}. list_open_documents lists the open drawings.")
        return wanted, False
    open_ids = list(STORE.sessions)
    if len(open_ids) == 1:
        return open_ids[0], False
    if open_ids:
        active = await _active_doc()
        if active in STORE.sessions:
            return active, False
        raise ToolError("Several drawings are open and no window shows one of them; give doc, an id from list_open_documents.")
    if not create:
        raise ToolError("No drawing is open. draw_from_smiles or new_document makes one; open_document {path} opens a file.")
    info = await STORE.new()
    return info["id"], True


def _id_list(value: object) -> list[str]:
    return [v for v in value if isinstance(v, str) and v] if isinstance(value, list) else []


async def t_render(a: Agent, args: dict) -> dict:
    from app.services import agent_out
    doc_id, _ = await _doc_id(args)
    ids = _id_list(args.get("ids"))
    scope = str(args.get("scope") or ("object" if ids else "page"))
    fmt = str(args.get("format") or "png")
    try:
        pic = await agent_out.render_image(doc_id, scope, ids, fmt, {k: args[k] for k in ("width", "height", "dpi") if args.get(k) is not None})
    except agent_out.RenderError as exc:
        raise ToolError(str(exc)) from None
    who = "the FormChem window's own renderer, as the person sees it" if pic["renderer"] == "window" else "the engine (RDKit in the journal style, structures only)"
    shown = ", ".join(pic["ids"][:8]) + (f" and {len(pic['ids']) - 8} more" if len(pic["ids"]) > 8 else "")
    text = f"{fmt.upper()} of the {scope} ({shown}) of {doc_id}, {pic['width']} x {pic['height']}, drawn by {who}." + "".join(f" {w}" for w in pic["warnings"])
    data = {"doc": doc_id, "scope": scope, "ids": pic["ids"], "format": fmt, "renderer": pic["renderer"], "width": pic["width"], "height": pic["height"], "warnings": pic["warnings"]}
    if fmt == "svg":
        svg = pic["bytes"].decode("utf-8")
        return {"content": [{"type": "text", "text": text}, {"type": "text", "text": svg}], "structuredContent": {**data, "svg": svg}}
    return {"content": [{"type": "text", "text": text}, {"type": "image", "data": base64.b64encode(pic["bytes"]).decode("ascii"), "mimeType": pic["mime"]}], "structuredContent": data}


async def _show(doc_id: str, focus: bool) -> bool:
    if not bridge.window_connected():
        return False
    out = await bridge.window_call("show", {"doc": doc_id, "focus": focus}, None, 20)
    return bool(out) and not out.get("isError")


def _shown_text(shown: bool) -> str:
    return "It shows in the FormChem window." if shown else "No FormChem window is open; the person sees it when they open one (Recent)." if not bridge.window_connected() else "The window did not show it; it is listed in the window's open drawings."


async def t_list_open_documents(a: Agent, args: dict) -> dict:
    docs = _documents()
    active = await _active_doc()
    if not docs:
        return _ok("No drawing is open. new_document or draw_from_smiles makes one; open_document {path} opens a file.", {"documents": [], "active": None, "window": bridge.window_connected()})
    lines = [f"{len(docs)} drawing{'' if len(docs) == 1 else 's'} open" + (f"; the window shows {active}" if active else "") + ":"]
    lines.extend(_document_line(d) + (" · shown in the window" if d["id"] == active else "") for d in docs)
    return _ok("\n".join(lines), {"documents": docs, "active": active, "window": bridge.window_connected()})


async def t_new_document(a: Agent, args: dict) -> dict:
    from app.services.store import STORE
    title = str(args.get("title") or "").strip()[:120] or None
    info = await STORE.new(title)
    shown = await _show(info["id"], True)
    return _ok(f"Made the drawing {info['id']} \"{info['title']}\". {_shown_text(shown)} Draw on it with draw_from_smiles {{doc: \"{info['id']}\"}}.",
               {"doc": info["id"], "title": info["title"], "shown": shown})


async def t_open_document(a: Agent, args: dict) -> dict:
    from app.services import agent_out
    from app.services.store import STORE, StoreError
    raw = str(args.get("path") or "").strip()
    if not raw:
        raise ToolError("Give path, the absolute path of the file to open.")
    named = args.get(NAMED)
    try:
        info = await STORE.open(raw, named)
    except StoreError as exc:
        raise ToolError(f"{exc} Give the absolute path of a file that exists.") from None
    raw = str(named or raw)
    doc_id = info["id"]
    shown = await _show(doc_id, True)
    s = STORE.get(doc_id)
    with s.lock:
        pages = s.doc.get("pages") or []
        ids = [i for i in (pages[0].get("order") or []) if isinstance(i, str)] if pages else []
    notes = [w.get("text") for w in info.get("warnings") or [] if isinstance(w, dict) and w.get("text")]
    text = (f"Opened {raw} as {doc_id} \"{info['title']}\" ({len(ids)} object{'' if len(ids) == 1 else 's'} on the first page). {_shown_text(shown)}"
            + (f" Notes from reading it: {'; '.join(notes[:5])}" + (f" (+{len(notes) - 5} more)." if len(notes) > 5 else ".") if notes else "")
            + (" A newer recovery copy of this file holds changes that were never saved; tell the person, who can open it under Recovered drawings on Home." if info.get("recovery") else ""))
    return await agent_out.write_result(doc_id, None, ids[:OPEN_ROWS], text, {"opened": raw, "title": info["title"], "shown": shown, "objectsOnPage": len(ids), "warnings": info.get("warnings") or []})


async def t_save_document(a: Agent, args: dict) -> dict:
    from app.core import files
    from app.services import package
    from app.services.store import STORE, StoreError, WouldOverwrite
    doc_id, _ = await _doc_id(args)
    s = STORE.get(doc_id)
    raw = str(args.get("path") or "").strip()
    target = None
    if raw:
        p = Path(raw).expanduser()
        if not p.is_absolute():
            raise ToolError("Give path as an absolute path, such as /Users/name/Documents/aspirin.fchem.")
        p = files.with_suffix(p, package.EXT)
        if p.exists() and (s.path is None or p.resolve() != s.path):
            raise ToolError(f"{p} already exists. FormChem does not write over another file for an agent: choose a new path, or ask the person to save over it in the window (File > Save As).")
        target = str(p)
    planned = (args.get(PLAN) or {}).get("path")
    writer = None
    if planned is not None:
        folder, leaf, replace = planned
        target = str(Path(folder[0]) / leaf)
        writer = functools.partial(agent_paths.write_in, folder, leaf, replace=replace)
    elif s.path is None and agent_paths.active():
        folder, leaf = agent_paths.write_plan(STORE.default_target(s))
        target = str(Path(folder[0]) / leaf)
        writer = functools.partial(agent_paths.write_in, folder, leaf)
    if writer is None and agent_paths.active():
        raise ToolError("FormChem could not check where this drawing would be saved. Give doc and path, then retry.")
    try:
        out = await STORE.save(doc_id, target, writer=writer)
    except WouldOverwrite as exc:
        raise ToolError(f"{exc} Nothing was written. Ask the person to choose Reload or Keep Mine in the window, or save to another path.") from None
    except StoreError as exc:
        raise ToolError(f"{exc} Choose another path and retry.") from None
    return _ok(f"Saved {doc_id} to {out['saved']} (rev {out['rev']}, {out['bytes']:,} bytes).", {"doc": doc_id, **out})


async def t_close_document(a: Agent, args: dict) -> dict:
    from app.services.store import STORE
    doc_id, _ = await _doc_id(args)
    if STORE.get(doc_id).dirty:
        raise ToolError(f"{doc_id} has unsaved changes. Save it first (save_document), or ask the person to close it in the window, where they choose whether to keep the changes.")
    await STORE.close(doc_id)
    return _ok(f"Closed {doc_id}.", {"doc": doc_id, "closed": True})


def _coord(args: dict, key: str) -> float | None:
    v = args.get(key)
    if v is None:
        return None
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not -100_000 <= v <= 100_000:
        raise ToolError(f"{key} is a number of points from -100000 to 100000, or left out for free space.")
    return float(v)


async def _draw(a: Agent, args: dict, text: str, fmt: str, label: str, what: str) -> dict:
    from app.services import agent_draw, agent_out
    from app.services.store import STORE
    x, y = _coord(args, "x"), _coord(args, "y")
    name = str(args.get("name") or "").strip()[:200] or None
    reaction = fmt == "smiles" and agent_draw.is_reaction(text)
    doc_id, created = await _doc_id(args, create=True)
    s = STORE.get(doc_id)
    with s.lock:
        doc = copy.deepcopy(s.doc)
    try:
        if reaction:
            ops, ids, record, notes = await asyncio.to_thread(agent_draw.reaction_ops, doc, text, "smiles", None, x, y)
        else:
            ops, ids, notes = await asyncio.to_thread(agent_draw.structure_ops, doc, text, fmt, None, x, y, name)
    except agent_draw.DrawError as exc:
        if created:
            await STORE.close(doc_id)
        raise ToolError(f"Could not read the {what}: {str(exc).rstrip('. ')}. Check it and retry.") from None
    done = await _apply(a, doc_id, "Draw Reaction from SMILES" if reaction else label, ops)
    shown = await _show(doc_id, created)
    head = (f"Drew {'a reaction scheme' if reaction else 'the ' + what} in {doc_id}" + (" (a new drawing)" if created else "") + f": {len(ids)} new object{'' if len(ids) == 1 else 's'}. "
            + ("" if shown or not bridge.window_connected() else "The window did not show the drawing. ") + "".join(f"Note: {n['text']} " for n in notes[:5] if n.get("text")))
    extra = {"created": created, "shown": shown, "notes": notes, "new": ids}
    if reaction:
        extra["reaction"] = record["id"]
    return await agent_out.write_result(doc_id, done, ids, head, extra)


async def t_draw_from_smiles(a: Agent, args: dict) -> dict:
    text = str(args.get("smiles") or "").strip()
    if not text:
        raise ToolError("Give smiles, such as CC(=O)Oc1ccccc1C(=O)O.")
    return await _draw(a, args, text, "smiles", "Draw from SMILES", "SMILES")


async def t_get_structure(a: Agent, args: dict) -> dict:
    from app.services import agent_out
    from app.services.store import STORE
    doc_id, _ = await _doc_id(args)
    with STORE.get(doc_id).lock:
        doc = copy.deepcopy(STORE.get(doc_id).doc)
    objects = doc.get("objects") or {}
    wanted = str(args.get("object") or "").strip()
    if args.get("selection") is True:
        try:
            found = await agent_out.selection(doc_id)
        except agent_out.RenderError as exc:
            raise ToolError(str(exc)) from None
        if found.get("doc") != doc_id or not found.get("ids"):
            raise ToolError("Nothing of this drawing is selected in the FormChem window. Ask the person to select the structure, or give object.")
        frags = agent_out.fragments_in(doc, list(found["ids"]))
    elif wanted:
        if wanted not in objects:
            raise ToolError(f"{wanted} is not an object of {doc_id}; give a fragment or group id (list_open_documents, or the ids a drawing tool returned), not an atom id.")
        frags = agent_out.fragments_in(doc, [wanted])
    else:
        frags = [k for k, o in objects.items() if isinstance(o, dict) and o.get("kind") == "fragment"]
    frags = [f for f in frags if objects[f].get("atoms")]
    if not frags:
        raise ToolError("There is no structure there. draw_from_smiles draws one.")
    rows = await asyncio.to_thread(agent_out.full_structures, doc_id, frags[:STRUCTURE_ROWS])
    lines = []
    for r in rows:
        lines += [f"{r['id']}" + (f" \"{r['name']}\"" if r.get("name") else "") + f": {r['formula']} · {r['atoms']} atoms",
                  f"  SMILES {r['smiles']}", f"  CXSMILES {r['cxsmiles']}", f"  InChI {r['inchi']}", f"  InChIKey {r['inchikey']}",
                  f"  MW {r['mw']} · monoisotopic {r['exact_mass']}" + (f" · m/z {r['mz']}" if r.get("mz") is not None else "")]
        lines += [f"  Note: {w['text']}" for w in r["warnings"][:6] if isinstance(w, dict) and w.get("text")]
        if len(rows) <= MOLFILES_IN_TEXT and r.get("molfile"):
            lines += [f"  Molfile ({r['molfile_version']}):", r["molfile"].rstrip("\n")]
    if len(rows) > MOLFILES_IN_TEXT:
        lines.append("Molfiles are in structuredContent (fragments[].molfile).")
    if len(frags) > STRUCTURE_ROWS:
        lines.append(f"{len(frags) - STRUCTURE_ROWS} more fragments left out; ask for one object at a time.")
    return _ok("\n".join(lines), {"doc": doc_id, "fragments": rows, "more": max(0, len(frags) - STRUCTURE_ROWS)})


async def _same_as(a: Agent, args: dict, fn) -> dict:
    doc_id, _ = await _doc_id(args)
    out = await fn(a, {"doc": doc_id, **({"object": args["object"]} if args.get("object") else {})})
    return {**out, "structuredContent": {"doc": doc_id, **(out.get("structuredContent") or {})}}


async def t_validate(a: Agent, args: dict) -> dict:
    out = await _same_as(a, args, t_check_structure)
    frags = out["structuredContent"].get("fragments") or {}
    errors = sum((r.get("counts") or {}).get("error", 0) for r in frags.values() if isinstance(r, dict))
    unread = [k for k, r in frags.items() if isinstance(r, dict) and "error" in r]
    valid = not errors and not unread
    head = "Valid: no errors." if valid else f"Not valid: {errors} error{'' if errors == 1 else 's'}" + (f", {len(unread)} fragment(s) could not be read" if unread else "") + "."
    out["content"] = [{"type": "text", "text": head + "\n" + out["content"][0]["text"]}]
    out["structuredContent"]["valid"] = valid
    return out


async def t_compute_properties(a: Agent, args: dict) -> dict:
    return await _same_as(a, args, t_properties)


async def _snapshot(args: dict) -> tuple[str, dict]:
    from app.services.store import STORE
    doc_id, _ = await _doc_id(args)
    s = STORE.get(doc_id)
    with s.lock:
        return doc_id, copy.deepcopy(s.doc)


def _number_arg(args: dict, key: str) -> float | None:
    v = args.get(key)
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None


async def t_predict_nmr(a: Agent, args: dict) -> dict:
    from app.services.nmr import predict as nmr_predict
    nucleus = str(args.get("nucleus") or "1H")
    if nucleus not in ("1H", "13C", "both"):
        raise ToolError("nucleus is 1H, 13C or both.")
    freq = _number_arg(args, "frequency")
    if str(args.get("smiles") or "").strip():
        from app.services.chem import DEFAULT_BOND_LENGTH, io
        try:
            parsed = io.read_text(str(args["smiles"]).strip(), "smiles", DEFAULT_BOND_LENGTH, (0.0, 0.0))
        except ValueError as exc:
            raise ToolError(f"smiles: {exc}") from None
        frag, exp = next((f for f in parsed.fragments if f.get("atoms")), None), None
        if frag is None:
            raise ToolError("The SMILES holds no structure.")
    else:
        doc_id, doc = await _snapshot(args)
        frags = [k for k, o in (doc.get("objects") or {}).items() if isinstance(o, dict) and o.get("kind") == "fragment" and o.get("atoms")]
        fid = str(args.get("object") or "").strip() or (frags[0] if len(frags) == 1 else "")
        if fid not in frags:
            raise ToolError("Give object, a fragment id from get_structure." if not fid else f"{fid} is not a fragment of {doc_id}.")
        frag, exp = doc["objects"][fid], doc.get("expansions")
    try:
        if nucleus == "both":
            out = await asyncio.to_thread(nmr_predict.predict_both, frag, freq, exp)
            lines = [out["1H"]["journal"], out["13C"]["journal"]]
        else:
            out = await asyncio.to_thread(nmr_predict.predict, frag, nucleus, freq, exp)
            lines = [out["journal"]] + [f"- {w['code']}: {w['text']}" for w in out["warnings"]]
    except nmr_predict.PredictError as exc:
        raise ToolError(str(exc)) from None
    return _ok("\n".join(lines), out)


async def t_predict_spectrum(a: Agent, args: dict) -> dict:
    from app.services.nmr import document as nmr_document
    doc_id, doc = await _snapshot(args)
    nucleus = str(args.get("nucleus") or "1H")
    if nucleus not in ("1H", "13C"):
        raise ToolError("nucleus is 1H or 13C.")
    try:
        ops, obj, result = await asyncio.to_thread(nmr_document.spectrum_ops, doc, str(args.get("object") or ""), nucleus,
                                                   _number_arg(args, "frequency"), _number_arg(args, "x"), _number_arg(args, "y"))
    except nmr_document.DocumentError as exc:
        raise ToolError(f"{exc} get_structure lists the fragment ids.") from None
    done = await _apply(a, doc_id, f"Predict {obj['nucleus']} NMR Spectrum", ops)
    rev = done["rev"] if done else None
    src = obj["source"]["predicted"]
    return _ok(f"Added predicted {obj['nucleus']} NMR spectrum {obj['id']} to {doc_id} (rev {rev}, one undo step; {src['method']} {src['version']}, {src['frequency']:g} MHz). "
               f"spectrum_data reads its points, spectrum_peaks its linked marks.\n{result['journal']}"
               + "".join(f"\n- {w['code']}: {w['text']}" for w in result["warnings"]),
               {"doc": doc_id, "id": obj["id"], "rev": rev, "object": obj, "journal": result["journal"], "warnings": result["warnings"]})


def _refused(exc: Exception) -> ToolError:
    detail = getattr(exc, "detail", None) or str(exc)
    if isinstance(detail, dict):
        detail = detail.get("message") or json.dumps(detail)
    return ToolError(str(detail))


async def _spectrum(args: dict):
    from fastapi import HTTPException
    from app.routers import spectra
    doc_id, doc = await _snapshot(args)
    found = [k for k, o in (doc.get("objects") or {}).items() if isinstance(o, dict) and o.get("kind") == "spectrum"]
    oid = str(args.get("object") or "").strip() or (found[0] if len(found) == 1 else "")
    if oid not in found:
        raise ToolError(f"{oid} is not a spectrum of {doc_id}." if oid else f"Give object, a spectrum id of {doc_id} ({', '.join(found[:8]) or 'it has none; open_spectrum or predict_spectrum adds one'}).")
    try:
        return doc_id, oid, await spectra._load(doc_id, oid)
    except HTTPException as exc:
        raise _refused(exc) from None


def _spectrum_body(args: dict, keys: tuple) -> dict:
    return {k: args[k] for k in keys if args.get(k) is not None}


def _mark_line(kind: str, m: dict) -> str:
    at = m.get("shift", m.get("x"))
    where = f"{m['from']:g} to {m['to']:g}" if "from" in m and "to" in m else f"{at:g}" if isinstance(at, (int, float)) else str(at)
    if "shift" in m and isinstance(m["shift"], (int, float)):
        where += f" (centre {m['shift']:g})"
    extra = f" = {m['value']:g}" if isinstance(m.get("value"), (int, float)) else f" {m['kind']}" if m.get("kind") else ""
    link = m.get("atoms") or {}
    linked = f" -> {link.get('object')} atoms {', '.join(link.get('atoms') or [])}" if link else ""
    return f"- {kind} {m.get('id')}: {where}{extra}{linked}"


async def t_open_spectrum(a: Agent, args: dict) -> dict:
    from fastapi import HTTPException
    from app.core import files
    from app.routers import documents, spectra
    from app.services.spectra import SUFFIXES
    from app.services.store import STORE, StoreError
    raw = str(args.get("path") or "").strip()
    target = None
    if raw:
        p = Path(raw).expanduser()
        if not p.is_absolute() or p.suffix.lower() not in SUFFIXES:
            raise ToolError("Give path as the absolute path of a .jdx, .dx or .jcamp file.")
        target = p
    else:
        try:
            data = spectra._decode(args)
        except HTTPException as exc:
            raise _refused(exc) from None
        name = files.safe_name(Path(str(args.get("name") or "Spectrum.jdx")).name, "Spectrum.jdx")
        if Path(name).suffix.lower() not in SUFFIXES:
            name = f"{name}.jdx"
        target = files.free_name(config.data_dir() / documents.IMPORTS, name)
        await asyncio.to_thread(files.write_atomic, target, data)
    try:
        info = await STORE.open(str(target), args.get(NAMED))
    except StoreError as exc:
        if not raw:
            files.remove_quietly(target)
        raise ToolError(f"{exc} Check that it is a JCAMP-DX file.") from None
    doc_id = info["id"]
    shown = await _show(doc_id, True)
    s = STORE.get(doc_id)
    with s.lock:
        objects = s.doc.get("objects") or {}
        rows = [{"id": k, "technique": o.get("technique"), "nucleus": o.get("nucleus"), "name": o.get("name")}
                for k, o in objects.items() if isinstance(o, dict) and o.get("kind") == "spectrum"]
    report = [r.get("text") for r in info.get("report") or [] if isinstance(r, dict) and r.get("text")]
    lines = [f"Opened {raw or name} as {doc_id} \"{info['title']}\" with {len(rows)} spectrum object{'' if len(rows) == 1 else 's'}. {_shown_text(shown)}"]
    lines += [f"- {r['id']}: {r['technique']}" + (f" {r['nucleus']}" if r["nucleus"] else "") + (f" \"{r['name']}\"" if r["name"] else "") for r in rows]
    lines += [f"Report: {t}" for t in report[:6]]
    return _ok("\n".join(lines), {"doc": doc_id, "title": info["title"], "spectra": rows, "shown": shown, "report": info.get("report") or []})


async def t_spectrum_data(a: Agent, args: dict) -> dict:
    from fastapi import HTTPException
    from app.routers import spectra
    doc_id, oid, _ = await _spectrum(args)
    points = args.get("points", 200)
    if isinstance(points, bool) or not isinstance(points, int) or not 16 <= points <= 2000:
        raise ToolError("points is a whole number from 16 to 2000.")
    mode = args.get("y_mode") if args.get("y_mode") in ("transmittance", "absorbance") else None
    try:
        d = await asyncio.to_thread(spectra._data, doc_id, oid, _number_arg(args, "from"), _number_arg(args, "to"), points, mode, False, None)
    except HTTPException as exc:
        raise _refused(exc) from None
    ax = d.get("axis") or {}
    xs = d.get("x") or []
    text = (f"{oid} ({d['technique']}{' ' + d['nucleus'] if d.get('nucleus') else ''}, {d['kind']}) \"{d.get('title') or ''}\": {len(xs)} of {d.get('total')} points, "
            f"x {ax.get('x', {}).get('label')} {d['direction']} left to right, y {ax.get('y', {}).get('label')}"
            + (f", {d['frequency']:g} MHz" if d.get("frequency") else "") + f". Method: {d['method']}.")
    keep = ("technique", "nucleus", "kind", "title", "frequency", "x", "y", "n", "total", "decimated", "range", "full", "direction", "view", "axis", "y_mode", "y_modes", "report", "method", "predicted")
    return _ok(text, {"doc": doc_id, "object": oid, **{k: d.get(k) for k in keep}})


async def t_spectrum_peaks(a: Agent, args: dict) -> dict:
    from fastapi import HTTPException
    from app.routers import spectra
    doc_id, oid, got = await _spectrum(args)
    obj = got.obj
    lines = [f"{oid} ({obj.get('technique')}{' ' + obj['nucleus'] if obj.get('nucleus') else ''})"
             + (f", predicted by {obj['source']['predicted'].get('method')} {obj['source']['predicted'].get('version')}" if "predicted" in (obj.get("source") or {}) else "") + ":"]
    marks = {}
    for key, kind in (("peaks", "peak"), ("integrals", "integral"), ("multiplets", "multiplet")):
        marks[key] = [m for m in obj.get(key) or [] if isinstance(m, dict)]
        lines += [_mark_line(kind, m) for m in marks[key]]
    if not any(marks.values()):
        lines.append("- no peaks, integrals or multiplets stored")
    data = {"doc": doc_id, "object": oid, **marks}
    if args.get("detect") is True:
        try:
            _, found, skipped, mode = await spectra.peak_ops(got, oid, _spectrum_body(args, ("from", "to")))
        except HTTPException as exc:
            raise _refused(exc) from None
        lines.append(f"Detected (not added): {', '.join(p.get('label') or str(p.get('x')) for p in found) or 'none new'}" + (f"; {skipped} already stored" if skipped else ""))
        data.update({"detected": found, "already": skipped, "y_mode": mode})
    return _ok("\n".join(lines), data)


async def t_spectrum_pick_peaks(a: Agent, args: dict) -> dict:
    from fastapi import HTTPException
    from app.routers import spectra
    doc_id, oid, got = await _spectrum(args)
    try:
        ops, added, skipped, mode = await spectra.peak_ops(got, oid, _spectrum_body(args, ("from", "to", "max", "threshold", "prominence", "replace")))
    except HTTPException as exc:
        raise _refused(exc) from None
    done = await _apply(a, doc_id, "Pick Peaks", ops)
    head = (f"Added {len(added)} peak{'' if len(added) == 1 else 's'} to {oid} (rev {done['rev']}, one undo step): {', '.join(p.get('label') or str(p.get('x')) for p in added)}."
            if done else f"No new peaks in that range of {oid}.") + (f" {skipped} were already there." if skipped else "")
    return _ok(head, {"doc": doc_id, "object": oid, "rev": done["rev"] if done else None, "peaks": added, "skipped": skipped, "y_mode": mode})


async def t_spectrum_integrate(a: Agent, args: dict) -> dict:
    from fastapi import HTTPException
    from app.routers import spectra
    doc_id, oid, got = await _spectrum(args)
    try:
        ops, rows, scale = await spectra.integral_ops(got, oid, _spectrum_body(args, ("from", "to", "ranges", "value", "id")))
    except HTTPException as exc:
        raise _refused(exc) from None
    done = await _apply(a, doc_id, "Integrate", ops)
    shown = "; ".join(f"{r['from']:g} to {r['to']:g} = {r['value']:g}" for r in rows if isinstance(r.get("value"), (int, float)))
    head = f"Integrals of {oid}" + (f" (rev {done['rev']}, one undo step)" if done else " (unchanged)") + f": {shown}."
    return _ok(head, {"doc": doc_id, "object": oid, "rev": done["rev"] if done else None, "integrals": rows, "scale": scale})


async def t_spectrum_export(a: Agent, args: dict) -> dict:
    from urllib.parse import unquote
    from fastapi import HTTPException
    from app.routers import spectra
    doc_id, oid, _ = await _spectrum(args)
    fmt = str(args.get("format") or "jdx")
    if fmt not in ("jdx", "csv"):
        raise ToolError("format is jdx or csv.")
    try:
        res = await asyncio.to_thread(spectra._export, doc_id, oid, fmt, args.get("original") is True, None, None, None)
    except HTTPException as exc:
        raise _refused(exc) from None
    body = bytes(res.body)
    name = unquote(res.headers.get("x-formchem-filename") or f"spectrum.{fmt}")
    text = body.decode("utf-8", "replace")
    return {"content": [{"type": "text", "text": f"{name} ({len(body):,} bytes, {fmt}) of {oid}:"}, {"type": "text", "text": text}],
            "structuredContent": {"doc": doc_id, "object": oid, "name": name, "format": fmt, "text": text}}


def _failures(rows: list[dict]) -> list[str]:
    return [f"  {r['file']} " + (f"record {r['record']}" if r.get("record") != "" else "file") + (f" ({r['name']})" if r.get("name") else "") + f": {r['message']}"
            for r in rows if r.get("status") == "failed"][:12]


async def t_convert(a: Agent, args: dict) -> dict:
    from app.services import agent_convert
    planned = (args.get(PLAN) or {}).get("output")
    place = (lambda _name, data: agent_paths.write_in(planned[0], planned[1], data)) if planned is not None else None
    try:
        out = await asyncio.to_thread(agent_convert.convert, str(args.get("input") or ""), str(args.get("from") or "") or None, str(args.get("to") or ""),
                                      str(args.get("output") or "").strip() or None, args.get("v3000") is True, agent_convert.steps_of(args.get("standardise")), place)
    except agent_convert.ConvertError as exc:
        raise ToolError(str(exc)) from None
    head = (f"Converted {out['written']:,} of {out['records']:,} record{'' if out['records'] == 1 else 's'} from {out['format_in']} to {out['format_out']}"
            + (f"; {out['failed']:,} failed" if out["failed"] else "") + (f"; standardise changed {', '.join(f'{n} by {k}' for k, n in out['standardised'].items())}" if out["standardised"] else "")
            + (f"; wrote {', '.join(out['written_to'][:3])}" + (f" and {len(out['written_to']) - 3} more" if len(out["written_to"]) > 3 else "") if out["written_to"] else "") + ".")
    lines = [head, *_failures(out["rows"])]
    if out["text"] is not None:
        lines.append(out["text"].rstrip("\n"))
    return _ok("\n".join(lines), out)


async def t_batch_convert(a: Agent, args: dict) -> dict:
    from app.services import agent_convert
    try:
        out = await asyncio.to_thread(agent_convert.batch_convert, str(args.get("input_dir") or ""), str(args.get("to") or ""), str(args.get("output_dir") or "").strip() or None,
                                      agent_convert.steps_of(args.get("standardise")), args.get("recursive") is True, args.get("v3000") is True)
    except agent_convert.ConvertError as exc:
        raise ToolError(str(exc)) from None
    lines = [f"{len(out['files'])} file{'' if len(out['files']) == 1 else 's'}, {out['written']:,} of {out['records']:,} records written to {out['output_dir']} in {out['seconds']:.2f} s"
             + (f"; {out['failed']:,} failed, listed in {out['report']}" if out["report"] else "") + "."]
    lines += [f"- {Path(f['source']).name} -> {f['target']}: {f['written']:,} of {f['records']:,}" + (f", {f['failed']:,} failed" if f["failed"] else "") for f in out["files"][:40]]
    lines += _failures([r for f in out["files"] for r in f["rows"]])
    return _ok("\n".join(lines), out)


async def t_draw_from_molfile(a: Agent, args: dict) -> dict:
    text = str(args.get("molfile") or "")
    if "M  END" not in text and "M END" not in text:
        raise ToolError("Give molfile, the whole text of a V2000 or V3000 molfile (or SD record) ending in M  END, with its line breaks.")
    return await _draw(a, args, text, "sdf" if "$$$$" in text else "molfile", "Draw from Molfile", "molfile")


async def t_draw_from_name(a: Agent, args: dict) -> dict:
    from app.services import names as name_engines
    text = str(args.get("name") or "").strip()
    if not text:
        raise ToolError("Give name, such as aspirin or 2-methylpropan-1-ol.")
    if len(text) > 300:
        raise ToolError("Names longer than 300 characters are not read; use draw_from_smiles.")
    found = await asyncio.to_thread(name_engines.engine().to_structure, text)
    if not found.ok:
        why = found.error["text"] if found.error else "no structure"
        raise ToolError(f"Could not read the name: {why} Check the spelling and locants, or use draw_from_smiles.")
    out = await _draw(a, {**args, "name": str(args.get("label") or text)}, found.smiles, "smiles", "Draw from Name", "structure")
    how = {k: v for k, v in found.as_dict().items() if k in ("smiles", "inchikey", "confidence", "method", "engine", "version", "warnings")}
    head = (f"Read \"{text}\" by {found.method} ({found.confidence} confidence, {found.engine} names {found.version}) as {found.smiles}. "
            + "".join(f"Note: {w['text']} " for w in found.warnings[:4]))
    if not out.get("isError"):
        out["content"][0]["text"] = head + out["content"][0]["text"]
        out.setdefault("structuredContent", {})["read"] = how
    return out


async def t_name_structure(a: Agent, args: dict) -> dict:
    from rdkit import Chem
    from app.routers.names import name_mol
    from app.services import agent_out
    from app.services.store import STORE
    smiles = str(args.get("smiles") or "").strip()
    rows = []
    doc_id = None
    if smiles:
        mol = Chem.MolFromSmiles(smiles)
        if mol is None:
            raise ToolError("smiles is not a valid SMILES.")
        rows.append({"id": None, "smiles": smiles, **await asyncio.to_thread(name_mol, mol)})
    else:
        doc_id, _ = await _doc_id(args)
        with STORE.get(doc_id).lock:
            doc = copy.deepcopy(STORE.get(doc_id).doc)
        objects = doc.get("objects") or {}
        wanted = str(args.get("object") or "").strip()
        if args.get("selection") is True:
            try:
                found = await agent_out.selection(doc_id)
            except agent_out.RenderError as exc:
                raise ToolError(str(exc)) from None
            frags = agent_out.fragments_in(doc, list(found.get("ids") or [])) if found.get("doc") == doc_id else []
        elif wanted:
            if wanted not in objects:
                raise ToolError(f"{wanted} is not an object of {doc_id}.")
            frags = agent_out.fragments_in(doc, [wanted])
        else:
            frags = [k for k, o in objects.items() if isinstance(o, dict) and o.get("kind") == "fragment" and o.get("atoms")]
        if not frags:
            raise ToolError("There is no structure there. draw_from_smiles or draw_from_name draws one.")
        for r in await asyncio.to_thread(agent_out.full_structures, doc_id, frags[:STRUCTURE_ROWS]):
            mol = Chem.MolFromSmiles(r["smiles"]) if r.get("smiles") else None
            named = await asyncio.to_thread(name_mol, mol) if mol is not None else {"names": [], "reason": "The fragment has no SMILES (labels or query features)."}
            rows.append({"id": r["id"], "smiles": r.get("smiles"), **named})
    lines = []
    for r in rows:
        head = f"{r['id']}: " if r["id"] else ""
        if r.get("names"):
            lines.append(head + "; ".join(f"{n['text']} ({n['kind']}, {n['method']}, {n['confidence']})" for n in r["names"]) + f" [{r.get('engine')} {r.get('version')}]")
        else:
            lines.append(head + f"no name: {r.get('reason') or 'unsupported'}")
    return _ok("\n".join(lines), {"doc": doc_id, "structures": rows})


def _param_line(c: dict) -> str:
    ps = c.get("params") or {}
    if not isinstance(ps, dict) or not ps:
        return ""

    def one(name: str, p: dict) -> str:
        kind = "|".join(str(v) for v in p["enum"]) if p.get("enum") else ("colour" if p.get("format") == "color" else p.get("type", "string"))
        rng = f" {p['min']}..{p['max']}" if p.get("min") is not None and p.get("max") is not None else ""
        return f"{name}{'' if p.get('required') else '?'}: {kind}{rng}"
    return " · params {" + ", ".join(one(n, p) for n, p in ps.items() if isinstance(p, dict)) + "}"


async def t_list_commands(a: Agent, args: dict) -> dict:
    from app.routers import commands as cat
    cid = str(args.get("id") or "").strip()
    if cid:
        found = cat.find(cid)
        if found is None:
            hint = cat.near(cid)
            raise ToolError(f"No command has the id {cid}." + (f" Did you mean {', '.join(hint)}?" if hint else "") + " Search with list_commands {text}.")
        return _ok(json.dumps(found, ensure_ascii=False), found)
    rows = cat.search(str(args.get("group") or ""), str(args.get("text") or ""))
    if not rows and not cat.size():
        return _ok("The catalogue is empty: the FormChem window has not sent it yet. Open the window, wait a few seconds, then ask again.", {"commands": []})
    limit = max(1, min(400, int(args.get("limit") or 60)))
    lines = [f"{c['id']} · {c.get('label', '')} · {c.get('group', '')}{' · risky' if c.get('risky') else ''}{' · off now' if c.get('enabled') is False else ''} · {c.get('when') or c.get('description', '')}{_param_line(c)}"
             for c in rows[:limit]]
    more = f"\n{len(rows) - limit} more; narrow with text or group." if len(rows) > limit else ""
    return _ok(f"{len(rows)} commands:\n" + "\n".join(lines) + more,
               {"commands": [{k: c.get(k) for k in ("id", "label", "group", "risky", "enabled", "params") if k != "params" or c.get("params")} for c in rows[:limit]]})


async def t_run_command(a: Agent, args: dict) -> dict:
    from app.routers import commands as cat
    cid = str(args.get("id") or "").strip()
    if not cid:
        raise ToolError("Give id, a command id from list_commands.")
    found = cat.find(cid)
    if found and found.get("risky") and args.get("confirm") is not True:
        raise ToolError(f"{cid} cannot be undone. Ask the person, then call again with confirm true.")
    out = await cat.execute(cid, args.get("params") if isinstance(args.get("params"), dict) else {})
    if not out["ok"]:
        return _fail(out["error"])
    result = out.get("result")
    return _ok(f"Ran {cid}." + (f" {result}" if isinstance(result, str) and result else ""), {"id": cid, "result": result})


async def _window_verb(cid: str, params: dict) -> dict:
    from app.routers import commands as cat
    out = await cat.execute(cid, {k: v for k, v in params.items() if v is not None})
    if not out["ok"]:
        return _fail(out["error"])
    result = out.get("result")
    return _ok(f"Ran {cid}." + (f" {json.dumps(result)}" if result is not None else ""), {"id": cid, "result": result})


async def t_fuse_ring(a: Agent, args: dict) -> dict:
    return await _window_verb("fuse-ring", {"bond": args.get("bond"), "size": args.get("size"), "benzene": args.get("benzene")})


async def t_attach_template(a: Agent, args: dict) -> dict:
    return await _window_verb("attach-template", {k: args.get(k) for k in ("id", "atom", "bond", "x", "y")})


def _extensions():
    try:
        from app.routers import extensions
    except ImportError:
        raise ToolError("This FormChem build has no extensions host, so there are no extensions to list or run.") from None
    return extensions


async def t_extensions_list(a: Agent, args: dict) -> dict:
    exts = _extensions()
    data = await exts.agent_list()
    rows = data["extensions"]
    if not rows:
        return _ok(f"No extensions for FormChem in {data['root']}. FormPortal installs them; form.ext's Run in App adds one from a folder.", data)
    lines = [f"{e['id']} · {e['name']} {e['version']} · {e['source']} · {e['state']}{(': ' + e['reason']) if e.get('reason') else ''}"
             + (f" · commands {', '.join(c['id'] for c in e.get('commands') or [])}" if e.get("commands") else "") for e in rows]
    return _ok(f"{len(rows)} extension{'' if len(rows) == 1 else 's'}" + ("" if data["live"] else " (no window is open, so consent states are not known)") + ":\n" + "\n".join(lines), data)


async def t_extension_command(a: Agent, args: dict) -> dict:
    ext_id = str(args.get("id") or "").strip()
    command = str(args.get("command") or "").strip()
    if not ext_id or not command:
        raise ToolError("Give id and command, from extensions_list.")
    exts = _extensions()
    out = await exts.agent_command(ext_id, command, args.get("args") if isinstance(args.get("args"), dict) else {})
    if not out["ok"]:
        return _fail(out["error"])
    return _ok(out.get("text") or f"Ran {ext_id}: {command}.", {"id": ext_id, "command": command, "result": out.get("result")})


def _handoff_list() -> list[dict]:
    return sorted(HANDOFFS.values(), key=lambda h: h["at"], reverse=True)


async def t_handoff(a: Agent, args: dict) -> dict:
    state = str(args.get("state") or "").strip()
    if state:
        if state not in HANDOFF_STATES:
            raise ToolError("state is working, ready, question or clear.")
        note = str(args.get("note") or "").strip()[:400]
        if state == "question" and not note:
            raise ToolError("A question needs note: say what you need from the person.")
        at = time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime())
        entry = None if state == "clear" else {"agent": a.name, "state": state, "note": note, "at": at}
        if entry is None:
            HANDOFFS.pop(a.name, None)
        else:
            HANDOFFS[a.name] = entry
        await HUB.broadcast_all({"t": "handoff", "agent": a.name, "state": state, "note": note, "at": at})
        shown = "Shown in the FormChem window." if bridge.window_connected() else "No FormChem window is open; the person sees it when they open one."
        return _ok(f"Handoff {state}{(': ' + _clip(note, 120)) if note else ''}. {shown}", {"handoff": entry, "shown": bridge.window_connected()})
    items = _handoff_list()
    return _ok("\n".join(_handoff_line(h) for h in items) if items else "No handoff from any agent.", {"handoffs": items})


def _drawing(args: dict) -> tuple[str, dict]:
    from app.services.store import STORE
    wanted = str(args.get("doc") or "").strip()
    if not wanted:
        open_ids = list(STORE.sessions)
        if len(open_ids) != 1:
            raise ToolError("Give doc, a drawing id from get_context." if open_ids else "No drawing is open. Open or create one first (run_command new-document or open-recent).")
        wanted = open_ids[0]
    try:
        s = STORE.get(wanted)
    except KeyError:
        raise ToolError(f"No open drawing has the id {wanted}. get_context lists the open drawings.") from None
    with s.lock:
        return wanted, copy.deepcopy(s.doc)


def _reaction_step(doc: dict, args: dict) -> tuple[dict, dict, dict]:
    from app.services.chem import reactions
    try:
        return reactions.find_step(doc, str(args.get("reaction") or "") or None, str(args.get("step") or "") or None)
    except reactions.ReactionError as exc:
        raise ToolError(f"{exc} perceive_reactions lists the reactions and their step ids.") from None


async def _apply(a: Agent, doc_id: str, label: str, ops: list[dict]) -> dict | None:
    from app.services import ops as opsmod
    from app.services.store import STORE
    if not ops:
        return None
    try:
        return await STORE.apply(doc_id, {"label": label, "ops": ops}, "agent", agent=a.name)
    except opsmod.OpError as exc:
        raise ToolError(f"The drawing refused the change: {exc}. Call get_context and try again.") from None


async def t_perceive_reactions(a: Agent, args: dict) -> dict:
    from app.services.chem import reactions
    doc_id, doc = _drawing(args)
    page = str(args.get("page") or "").strip()
    try:
        ops, summaries = await asyncio.to_thread(reactions.perceive_ops, doc, [page] if page else None)
    except reactions.ReactionError as exc:
        raise ToolError(str(exc)) from None
    done = await _apply(a, doc_id, "Perceive reactions", ops)
    _, after = _drawing({"doc": doc_id})
    lines = [f"{'Wrote' if done else 'No change to'} the reactions of {doc_id}" + (f" (rev {done['rev']}, one undo step)." if done else ".")]
    listing = []
    for p in after.get("pages") or []:
        for r in p.get("reactions") or []:
            for n, st in enumerate(r.get("steps") or []):
                lines.append(f"- reaction {r['id']} step {n + 1} {st['id']}{' (set by hand)' if st.get('explicit') else ''}: "
                             f"{' + '.join(st.get('reactants') or []) or 'nothing'} -> {' + '.join(st.get('products') or []) or 'nothing'}"
                             + (f" · agents {', '.join(st['agents'])}" if st.get("agents") else "") + (f" · conditions {', '.join(st['conditions'])}" if st.get("conditions") else ""))
            listing.append({"page": p.get("id"), **r})
    if not listing:
        lines.append("No reaction arrow has structures before or after it.")
    return _ok("\n".join(lines), {"doc": doc_id, "changed": bool(done), "rev": done["rev"] if done else None, "summary": summaries, "reactions": listing})


async def _scheme_edit(a: Agent, args: dict, label: str, build) -> tuple[str, dict | None, object]:
    from fastapi import HTTPException
    from app.services.chem import reactions
    doc_id, doc = _drawing(args)
    try:
        ops, info = await asyncio.to_thread(build, doc)
    except reactions.ReactionError as exc:
        raise ToolError(str(exc)) from None
    except HTTPException as exc:
        raise ToolError(str(exc.detail)) from None
    return doc_id, await _apply(a, doc_id, label, ops), info


def _done_text(doc_id: str, done: dict | None, what: str) -> str:
    return f"{what} in {doc_id} (rev {done['rev']}, one undo step)." if done else f"Nothing to change in {doc_id}."


async def t_space_reaction(a: Agent, args: dict) -> dict:
    from app.routers import reactions as rx
    body = {k: args[k] for k in ("page", "reaction", "wrap", "wrap_mode", "stretch") if args.get(k) is not None}
    doc_id, done, infos = await _scheme_edit(a, args, "Space reaction", lambda doc: rx._space(doc, body, None))
    return _ok(_done_text(doc_id, done, f"Spaced {len(infos)} reaction(s)"), {"doc": doc_id, "changed": bool(done), "reactions": infos})


async def t_fit_arrows_to_conditions(a: Agent, args: dict) -> dict:
    from app.services.chem import reactions, scheme

    def build(doc: dict):
        page = reactions.page_of(doc, str(args.get("page") or "") or None)
        want = args.get("step")
        steps = [st for r in page.get("reactions") or [] if isinstance(r, dict) for st in r.get("steps") or []
                 if isinstance(st, dict) and (not want or st.get("id") == want)]
        return scheme.stretch_ops(doc, page, steps, None)
    doc_id, done, stretched = await _scheme_edit(a, args, "Fit arrow to conditions", build)
    return _ok(_done_text(doc_id, done, "Fitted the arrows to their conditions"), {"doc": doc_id, "changed": bool(done), "stretched": stretched})


async def t_conditions_as_footnotes(a: Agent, args: dict) -> dict:
    from app.services.chem import reactions, scheme

    def build(doc: dict):
        page = reactions.page_of(doc, str(args.get("page") or "") or None)
        want = args.get("reaction")
        chosen = next((r for r in page.get("reactions") or [] if isinstance(r, dict) and (not want or r.get("id") == want)), None)
        if chosen is None:
            raise ToolError("The page has no such reaction: run perceive_reactions first.")
        return scheme.footnote_ops(doc, page, chosen, reactions.used_ids(doc))
    doc_id, done, info = await _scheme_edit(a, args, "Conditions as footnotes", build)
    return _ok(_done_text(doc_id, done, "Moved the conditions into a footnote"), {"doc": doc_id, "changed": bool(done), **(info or {})})


async def _predicted(args: dict, predict) -> dict:
    from fastapi import HTTPException
    from app.routers import reactions as rx
    if str(args.get("smiles") or "").strip():
        try:
            frag, expansions = rx._spectrum_structure({"smiles": str(args["smiles"])})
        except HTTPException as exc:
            raise ToolError(str(exc.detail)) from None
    else:
        _, doc = _drawing(args)
        frag, expansions = doc["objects"][_fragment_of(doc, args)], doc.get("expansions")
    return await asyncio.to_thread(predict, frag, expansions)


async def t_predict_ir_bands(a: Agent, args: dict) -> dict:
    from app.services.spectra import ir_bands
    out = await _predicted(args, ir_bands.predict)
    lines = [f"{b['low']}-{b['high']} cm-1 {b['intensity']}{' broad' if b.get('broad') else ''}: {b['assignment']} ({b['group']})" for b in out.get("bands") or []]
    return _ok(f"{len(lines)} predicted IR bands ({out.get('method')}, indicative):\n" + "\n".join(lines), out)


async def t_predict_ms_fragments(a: Agent, args: dict) -> dict:
    from app.services.spectra import ms_fragments
    out = await _predicted(args, ms_fragments.predict)
    lines = [f"m/z {i['mz']:.4f} {i['formula']} · {i['rule']}" for i in out.get("ions") or []]
    return _ok(f"{len(lines)} predicted EI ions ({out.get('method')}, indicative):\n" + "\n".join(lines), out)


async def t_map_reaction(a: Agent, args: dict) -> dict:
    from app.services.chem import mapping, reactions
    doc_id, doc = _drawing(args)
    _, reaction, step = _reaction_step(doc, args)
    mode = str(args.get("mode") or "discard")
    try:
        ops, info = await asyncio.to_thread(mapping.map_ops, doc, step, mode)
    except reactions.ReactionError as exc:
        raise ToolError(str(exc)) from None
    done = await _apply(a, doc_id, "Clear mapping" if mode == "clear" else "Map atoms", ops)
    if mode == "clear":
        text = f"Cleared {info['cleared']} map numbers in step {step['id']}." if done else f"Step {step['id']} had no map numbers."
    else:
        c = info.get("centres") or {}
        text = (f"Mapped step {step['id']} of reaction {reaction['id']}: {info['quality']}, {info['mapped']} map numbers; "
                f"{c.get('broken', 0)} bonds broken, {c.get('formed', 0)} formed, {c.get('order', 0)} changed in order." + ("" if done else " The drawing already showed this mapping."))
    return _ok(text, {"doc": doc_id, "reaction": reaction["id"], "step": step["id"], "changed": bool(done), "rev": done["rev"] if done else None, "mapping": info})


async def t_export_reaction(a: Agent, args: dict) -> dict:
    from app.services.chem import reactions, rxnio
    doc_id, doc = _drawing(args)
    _, reaction, step = _reaction_step(doc, args)
    fmt = str(args.get("format") or "smiles")
    try:
        text, warnings = rxnio.export_step(doc, step, fmt, str(doc.get("title") or ""))
    except reactions.ReactionError as exc:
        raise ToolError(str(exc)) from None
    notes = "".join(f"\nNote: {w['text']}" for w in warnings)
    return _ok(text + notes, {"doc": doc_id, "reaction": reaction["id"], "step": step["id"], "format": fmt, "text": text, "warnings": warnings})


async def t_reaction_stoichiometry(a: Agent, args: dict) -> dict:
    from app.services.chem import balance, stoich
    from app.services.store import STORE
    doc_id, doc = _drawing(args)
    _, reaction, step = _reaction_step(doc, args)
    derived = await asyncio.to_thread(STORE.derive_now, doc_id)
    view = stoich.compute(doc, reaction, step, derived)
    checked = balance.check(doc, step)
    lines = [f"Step {step['id']} of reaction {reaction['id']}" + (f", limiting reagent {view['limiting']}" if view["limiting"] else "") + ":"]
    for r in view["rows"]:
        parts = [r["role"], r["label"], f"MW {r['mw']:.2f}" if r["mw"] else "MW unknown"]
        if r.get("equiv"):
            parts.append(f"{stoich.sig3(r['equiv'])} equiv")
        for value in (stoich.amount_text(r["mmol"]), stoich.mass_text(r["mass_mg"]), stoich.volume_text(r.get("volume_ml"))):
            if value:
                parts.append(value)
        if r.get("yield_pct") is not None:
            parts.append(f"yield {r['yield_pct']:.1f}%")
        lines.append("- " + " · ".join(parts))
    lines.append("Balanced." if checked["balanced"] else "Not balanced.")
    lines.extend(f"Note: {w['text']}" for w in view["warnings"] + checked["warnings"])
    return _ok("\n".join(lines), {"doc": doc_id, "stoich": view, "check": checked})


def _analysis_source(args: dict, single: bool = False, keep: tuple = ()):
    from fastapi import HTTPException
    from app.routers import analysis
    doc = str(args.get("doc") or "").strip()
    if not doc:
        docs = _documents()
        if len(docs) != 1:
            raise ToolError("Give doc, a document id from get_context." if docs else "No drawing is open. Open one in the FormChem window, then retry.")
        doc = docs[0]["id"]
    body = {"doc": doc, **{k: args[k] for k in ("object", *keep) if args.get(k) is not None}}
    try:
        return analysis.source(body, single), body
    except HTTPException as exc:
        raise ToolError(str(exc.detail)) from None


async def _per_fragment(args: dict, fn) -> dict:
    from app.routers import analysis
    src, _ = _analysis_source(args)
    if not src.fragments:
        raise ToolError("This drawing has no structures yet.")
    return await asyncio.to_thread(analysis._each, src, lambda f: fn(f, src))


async def t_properties(a: Agent, args: dict) -> dict:
    from app.services.chem import props
    out = await _per_fragment(args, lambda f, src: props.compute(f, src.expansions))
    lines = []
    for fid, r in out["fragments"].items():
        if "error" in r:
            lines.append(f"{fid}: {r['error']}")
            continue
        v = r["values"]
        lines.append(f"{fid}: {v['formula']} · MW {v['mw']} · exact {v['exact_mass']} · cLogP {v['clogp']} (Crippen.MolLogP) · MR {v['mr']} · TPSA {v['tpsa']} · HBD {v['hbd']} · HBA {v['hba']} · "
                     f"rotatable {v['rotatable_bonds']} · rings {v['rings']} ({v['aromatic_rings']} aromatic) · Fsp3 {v['fraction_csp3']} · Lipinski {'pass' if r['lipinski']['pass'] else 'fail'} "
                     f"({r['lipinski']['violations']} violation{'' if r['lipinski']['violations'] == 1 else 's'}) · Veber {'pass' if r['veber']['pass'] else 'fail'}")
    return _ok("\n".join(lines), out)


async def t_check_structure(a: Agent, args: dict) -> dict:
    from app.services.chem import check
    is_query = args.get("query") is True
    out = await _per_fragment(args, lambda f, src: check.check(f, src.expansions, src.members, is_query))
    lines = []
    for fid, r in out["fragments"].items():
        if "error" in r:
            lines.append(f"{fid}: {r['error']}")
            continue
        c = r["counts"]
        lines.append(f"{fid}: {c['error']} error(s), {c['warning']} warning(s), {c['info']} note(s)")
        lines.extend(f"  {i['severity']} {i['code']}: {_clip(i['text'], 160)}" + (f" atoms {', '.join(i['atoms'][:8])}" if i.get("atoms") else "")
                     + (f" bonds {', '.join(i['bonds'][:8])}" if i.get("bonds") else "") for i in r["issues"])
    return _ok("\n".join(lines), out)


async def t_stereo(a: Agent, args: dict) -> dict:
    from app.services.chem import stereo
    out = await _per_fragment(args, lambda f, src: stereo.report(f, src.expansions))
    lines = []
    for fid, r in out["fragments"].items():
        if "error" in r:
            lines.append(f"{fid}: {r['error']}")
            continue
        parts = [f"{c['atom']} {c['label'] or '?'} ({c['state']}{', ' + c['group'] if c.get('group') else ''})" for c in r["centres"]]
        parts += [f"{b['bond']} {b['label'] or '?'} ({b['state']})" for b in r["double_bonds"] + r["axes"]]
        lines.append(f"{fid}: " + ("; ".join(parts) if parts else "no stereogenic units") + f" · {r['cxsmiles']}")
    return _ok("\n".join(lines), out)


async def t_substructure(a: Agent, args: dict) -> dict:
    from app.services.chem import search
    smarts = args.get("smarts")
    named = args.get("query_object")
    if not smarts and not named:
        raise ToolError("Give smarts, or query_object (a fragment of the drawing drawn as the query).")
    src, _ = _analysis_source(args, keep=("objects",))
    pattern = None
    if not smarts:
        pattern = src.members.get(str(named))
        if pattern is None:
            raise ToolError(f"{named} is not a fragment of this drawing.")
    targets = {k: f for k, f in src.fragments.items() if not pattern or k != pattern.get("id")}
    limit = max(1, min(100_000, int(args.get("max_hits") or search.MAX_HITS)))
    try:
        out = await asyncio.to_thread(search.substructure, targets, pattern, str(smarts) if smarts else None, src.expansions, limit, args.get("chirality") is True)
    except ValueError as exc:
        raise ToolError(str(exc)) from None
    lines = [f"{out['count']} hit{'' if out['count'] == 1 else 's'}" + (" (more were cut off)" if out["truncated"] else "") + f" for {out['smarts']}"]
    lines.extend(f"- {h['object']}: atoms {', '.join(h['atoms'][:12])}" for h in out["hits"][:50])
    return _ok("\n".join(lines), out)


LISTED_ATOMS = 400


def _atom_line(r: dict) -> str:
    extra = [f"{'+' if r['charge'] > 0 else ''}{r['charge']}" if r.get("charge") else "", f"isotope {r['isotope']}" if r.get("isotope") else "",
             f"label {r['label']}" if r.get("label") else "", f"H{r['h']}" if r.get("h") else "", f"CIP {r['cip']}" if r.get("cip") else ""]
    return f"  {r['id']} {r['element']} ({r['x']:.1f}, {r['y']:.1f})" + "".join(f" {e}" for e in extra if e) + (f" · bonds {', '.join(r['bonds'])}" if r["bonds"] else "")


def _bond_line(r: dict) -> str:
    return f"  {r['id']} {r['a']}-{r['b']} order {r['order']}" + (f" {r['stereo']}" if r.get("stereo") else "") + (f" {r['cip']}" if r.get("cip") else "")


async def t_get_atoms(a: Agent, args: dict) -> dict:
    from app.services import agent_edits
    from app.services.store import STORE
    doc_id, doc, _ = await _edit_doc(args)
    derived = await asyncio.to_thread(STORE.derive_now, doc_id)
    try:
        rows = agent_edits.listing(doc, derived, str(args.get("object") or "").strip() or None)
    except agent_edits.EditError as exc:
        raise ToolError(str(exc)) from None
    if not rows:
        return _ok(f"{doc_id} has no structures yet. add_atom, draw_from_smiles or add_reaction draws one.", {"doc": doc_id, "fragments": []})
    lines, shown = [], 0
    for f in rows:
        lines.append(f"{f['id']} on page {f['page']}: {f['formula'] or 'formula still being worked out'} · {f['smiles'] or ''} · {f['inchikey'] or ''}".rstrip(" ·"))
        lines.append(f" atoms ({len(f['atoms'])}):")
        for r in f["atoms"]:
            if shown < LISTED_ATOMS:
                lines.append(_atom_line(r))
            shown += 1
        lines.append(f" bonds ({len(f['bonds'])}):")
        lines.extend(_bond_line(r) for r in f["bonds"][:LISTED_ATOMS])
    if shown > LISTED_ATOMS:
        lines.append(f"{shown - LISTED_ATOMS} more atoms are in structuredContent; give object to list one fragment.")
    return _ok("\n".join(lines), {"doc": doc_id, "rev": (derived or {}).get("rev"), "fragments": rows})


async def _edit_doc(args: dict, create: bool = False) -> tuple[str, dict, bool]:
    doc_id, created = await _doc_id(args, create)
    wanted, doc = _drawing({"doc": doc_id})
    return wanted, doc, created


def _touched(info: dict) -> list[str]:
    out = []
    for key in ("fragment", "object", "fragments", "objects"):
        v = info.get(key)
        out += [v] if isinstance(v, str) else [i for i in v if isinstance(i, str)] if isinstance(v, list) else []
    return list(dict.fromkeys(out))


async def _edit(a: Agent, args: dict, fn, label: str, say, create: bool = False) -> dict:
    from app.services import agent_edits, agent_out
    from app.services.store import STORE
    doc_id, doc, created = await _edit_doc(args, create)
    try:
        ops, info = await asyncio.to_thread(fn, doc, args)
    except agent_edits.EditError as exc:
        if created:
            await STORE.close(doc_id)
        raise ToolError(str(exc)) from None
    done = await _apply(a, doc_id, label, ops)
    shown = await _show(doc_id, created) if done or created else False
    s = STORE.get(doc_id)
    with s.lock:
        ids = [i for i in _touched(info) if i in (s.doc.get("objects") or {})]
    text = say(info) if done else f"{say(info).rstrip('. ')}; nothing changed, so there is nothing to undo"
    return await agent_out.write_result(doc_id, done, ids, text, {"edit": info, "label": label, "created": created, "shown": shown})


def _order_text(order: object) -> str:
    return {1: "single", 2: "double", 3: "triple", 4: "quadruple", 1.5: "aromatic"}.get(order, str(order))


async def t_add_atom(a: Agent, args: dict) -> dict:
    from app.services import agent_edits

    def say(i: dict) -> str:
        where = f"bonded to {i['bond_to']} by {_order_text(i['order'])} bond {i['bond']}" if i.get("bond") else "as a new fragment" if i.get("new_fragment") else "unbonded"
        return f"Added {i['element']} atom {i['atom']} to fragment {i['fragment']}, {where}."
    return await _edit(a, args, agent_edits.add_atom, "Add atom", say, create=True)


async def t_add_bond(a: Agent, args: dict) -> dict:
    from app.services import agent_edits

    def say(i: dict) -> str:
        wedge = f", {i['stereo']}" if i.get("stereo") != "none" else ""
        if i.get("existing"):
            return f"{i['atom1']} and {i['atom2']} were already bonded by {i['bond']}; it is now {_order_text(i['order'])}{wedge}."
        return f"Bonded {i['atom1']} to {i['atom2']} with {_order_text(i['order'])} bond {i['bond']}{wedge}" + (f"; fragment {i['merged']} joined {i['fragment']}." if i.get("merged") else ".")
    return await _edit(a, args, agent_edits.add_bond, "Add bond", say)


async def t_set_charge(a: Agent, args: dict) -> dict:
    from app.services import agent_edits
    return await _edit(a, args, agent_edits.set_charge, "Set charge", lambda i: f"Charge of {i['atom']}: {i['was']} -> {i['charge']}.")


async def t_set_atom(a: Agent, args: dict) -> dict:
    from app.services import agent_edits
    return await _edit(a, args, agent_edits.set_atom, "Set atom",
                       lambda i: f"Changed {', '.join(i['changed'])} of {i['atom']}." if i["changed"] else f"{i['atom']} already reads so.")


async def t_set_stereo(a: Agent, args: dict) -> dict:
    from app.services import agent_edits

    def say(i: dict) -> str:
        if i.get("atom"):
            return f"{i['atom']} reads {i['label']}" + (f" (wedges set on {', '.join(i['wedges'])})." if i["wedges"] else " already.")
        moved = len(i.get("moved") or [])
        return f"Bond {i['bond']} reads {i['label']}" + (f" (was {i['was']}; {moved} atom{'' if moved == 1 else 's'} mirrored across it)." if moved else f" (was {i['was'] or 'undefined'}).")
    return await _edit(a, args, agent_edits.set_stereo, "Set stereo", say)


async def t_replace_substructure(a: Agent, args: dict) -> dict:
    from app.services import agent_edits

    def say(i: dict) -> str:
        parts = [f"Replaced {i['replaced']} match{'' if i['replaced'] == 1 else 'es'} of {i['smarts']} with {i['replacement']}:"]
        for fid, d in i["detail"].items():
            parts.append(f"{fid} lost {', '.join(d['removed'])} and gained {', '.join(d['added'])}, now {d['smiles'] or '?'}"
                         + (f" (RDKit ReplaceSubstructs reads {d['rdkit']})" if d.get("rdkit") else "") + ";")
        return " ".join(parts).rstrip(";") + "."
    return await _edit(a, args, agent_edits.replace_substructure, "Replace substructure", say)


def _plural(n: int, word: str) -> str:
    return f"{n} {word}{'' if n == 1 else 's'}"


async def t_delete(a: Agent, args: dict) -> dict:
    from app.services import agent_edits
    def say(i: dict) -> str:
        parts = ([_plural(i["atoms"], "atom")] if i["atoms"] else []) + ([_plural(i["bonds"], "bond")] if i["bonds"] else []) + \
            ([f"the object{'' if len(i['objects']) == 1 else 's'} {', '.join(i['objects'])}"] if i["objects"] else [])
        return "Deleted " + (", ".join(parts[:-1]) + " and " + parts[-1] if len(parts) > 1 else parts[0]) + "."
    return await _edit(a, args, agent_edits.delete, "Delete", say)


async def t_move(a: Agent, args: dict) -> dict:
    from app.services import agent_edits
    return await _edit(a, args, agent_edits.move, "Move", lambda i: f"Moved {', '.join(i['moved'][:12])}{' and more' if len(i['moved']) > 12 else ''} by ({i['dx']:g}, {i['dy']:g}) pt.")


async def t_scale(a: Agent, args: dict) -> dict:
    from app.services import agent_edits
    return await _edit(a, args, agent_edits.scale, "Scale",
                       lambda i: f"Scaled {_plural(i['targets'], 'structure')} to {i['percent']:g}%" + (f", median bond length now {i['bond_length']:.2f} pt." if i.get("bond_length") else "."))


async def t_align(a: Agent, args: dict) -> dict:
    from app.services import agent_edits
    return await _edit(a, args, agent_edits.align, "Align", lambda i: f"{i['mode'].replace('_', ' ').capitalize()}: {_plural(i['units'], 'object')} lined up.")


async def t_clean_layout(a: Agent, args: dict) -> dict:
    from app.services import agent_edits

    def say(i: dict) -> str:
        scores = "; ".join(f"{fid} score {s['before']:g} -> {s['after']:g}" for fid, s in i["scores"].items())
        return (f"{'Cleaned up' if i['mode'] == 'clean' else 'Laid out'} {', '.join(i['fragments'])}" + (f" ({scores})" if scores else "") + "."
                + "".join(f" Note: {n}" for n in i["notes"]))
    label = "Lay Out Structure" if str(args.get("mode") or "clean").strip().lower() == "layout" else "Clean Up Structure"
    return await _edit(a, args, agent_edits.clean_layout, label, say)


async def t_add_arrow(a: Agent, args: dict) -> dict:
    from app.services import agent_edits
    return await _edit(a, args, agent_edits.add_arrow, "Add arrow",
                       lambda i: f"Added {i['kind']} arrow {i['object']} from ({i['tail'][0]:.1f}, {i['tail'][1]:.1f}) to ({i['head'][0]:.1f}, {i['head'][1]:.1f}) on page {i['page']}.")


async def t_add_text(a: Agent, args: dict) -> dict:
    from app.services import agent_edits
    return await _edit(a, args, agent_edits.add_text, "Add text", lambda i: f"Added {i['kind']} {i['object']} at ({i['x']:.1f}, {i['y']:.1f}) on page {i['page']}.")


async def t_add_reaction(a: Agent, args: dict) -> dict:
    from app.services import agent_edits

    def say(i: dict) -> str:
        r = i["reaction"] or {}
        step = (r.get("steps") or [{}])[0]
        roles = "; ".join(f"{k} {', '.join(step[k])}" for k in ("reactants", "agents", "products") if step.get(k))
        return (f"Drew reaction {r.get('id')} (step {step.get('id')}, arrow {step.get('arrow')}): {roles}." + "".join(f" Note: {n}" for n in i["notes"][:3]))
    return await _edit(a, args, agent_edits.add_reaction, "Add reaction", say, create=True)


async def _three_d(a: Agent | None, fn, doc_id: str, *args):
    from fastapi import HTTPException
    from app.routers import three_d
    if a is not None:
        args = (*args[:-1], {**args[-1], "_agent": three_d.AgentCall(a.name)})
    try:
        out = fn(doc_id, *args)
        return await out if asyncio.iscoroutine(out) else out
    except HTTPException as exc:
        detail = exc.detail.get("message") if isinstance(exc.detail, dict) else exc.detail
        raise ToolError(str(detail)) from None


def _fragment_of(doc: dict, args: dict) -> str:
    objects = doc.get("objects") or {}
    wanted = str(args.get("object") or "").strip()
    if wanted:
        o = objects.get(wanted)
        source = o.get("source") if isinstance(o, dict) and o.get("kind") == "model3d" and isinstance(o.get("source"), dict) else {}
        return source["fragment"] if isinstance(source.get("fragment"), str) else wanted
    frags = [k for k, o in objects.items() if isinstance(o, dict) and o.get("kind") == "fragment" and o.get("atoms")]
    if len(frags) == 1:
        return frags[0]
    raise ToolError("Give object, the fragment id of the structure (get_structure or get_atoms lists them)." if frags else "This drawing has no structure yet; draw_from_smiles draws one.")


def _three_d_body(args: dict, keys: tuple) -> dict:
    return {k: args[k] for k in keys if args.get(k) is not None}


def _stereo_text(report: dict) -> str:
    st = report.get("stereo") or {}
    found = st.get("found") or {}
    if not found:
        return "no stereocentres or stereo double bonds"
    labels = ", ".join(f"{k} {v}" for k, v in sorted(found.items()))
    return (f"all {len(found)} stereo labels kept ({labels})" if st.get("kept") else f"stereo changed: lost {', '.join(str(x) for x in st.get('lost') or [])}")


def _warn_text(items: list) -> str:
    return "".join(f" Note: {w.get('text')}" for w in (items or [])[:5] if isinstance(w, dict) and w.get("text"))


async def t_build_3d(a: Agent, args: dict) -> dict:
    from app.routers import three_d
    doc_id, _ = await _doc_id(args)
    _, doc = _drawing({"doc": doc_id})
    fid = _fragment_of(doc, args)
    out = await _three_d(a, three_d.build_3d, doc_id, {"object": fid, **_three_d_body(args, ("minimise", "method"))})
    rep, c = out.get("report") or {}, out.get("conformer") or {}
    energy = f"{c['energy']:.2f} kcal/mol" if isinstance(c.get("energy"), (int, float)) else "no force-field energy (embedded only)"
    text = (f"Built 3D for {fid}: conformer {c.get('id')}, {energy}, {rep.get('method')} ({rep.get('engine')}), {rep.get('atoms')} atoms with hydrogens; "
            f"{_stereo_text(rep)}; {len(rep.get('clashes') or [])} clashes. One undo step (rev {out.get('rev')}).{_warn_text(rep.get('warnings'))}")
    return _ok(text, {"doc": doc_id, "object": fid, "changed": out.get("changed"), "rev": out.get("rev"), "conformer": c, "report": rep})


async def t_conformers_3d(a: Agent, args: dict) -> dict:
    from app.routers import three_d
    doc_id, _ = await _doc_id(args)
    _, doc = _drawing({"doc": doc_id})
    fid = _fragment_of(doc, args)
    out = await _three_d(a, three_d.conformers_3d, doc_id, {"object": fid, **_three_d_body(args, ("n", "window", "keep", "method"))})
    rep, rows = out.get("report") or {}, out.get("conformers") or []
    lines = [f"Kept {len(rows)} conformer{'' if len(rows) == 1 else 's'} of {fid} ({rep.get('embedded')} embedded, {rep.get('within_window')} within {rep.get('window')} kcal/mol), "
             f"{rep.get('method')} ({rep.get('engine')}); shown: {out.get('active')}. One undo step (rev {out.get('rev')}).{_warn_text(rep.get('warnings'))}"]
    lines += [f"- {r.get('id')}: +{r.get('relative', 0):.2f} kcal/mol, population {100 * (r.get('population') or 0):.1f}%" for r in rows[:20]]
    return _ok("\n".join(lines), {"doc": doc_id, "object": fid, "changed": out.get("changed"), "rev": out.get("rev"), "conformers": rows, "active": out.get("active"), "report": rep})


async def t_minimise_3d(a: Agent, args: dict) -> dict:
    from app.routers import three_d
    doc_id, _ = await _doc_id(args)
    _, doc = _drawing({"doc": doc_id})
    fid = _fragment_of(doc, args)
    out = await _three_d(a, three_d.minimise_3d, doc_id, {"object": fid, **_three_d_body(args, ("conformer", "method"))})
    rep, c = out.get("report") or {}, out.get("conformer") or {}
    before, after = rep.get("energy_before"), rep.get("energy_after")
    span = f"{before:.2f} to {after:.2f} kcal/mol" if isinstance(before, (int, float)) and isinstance(after, (int, float)) else f"{after} kcal/mol"
    text = (f"Minimised conformer {c.get('id')} of {fid} with {rep.get('method')} ({rep.get('engine')}): {span}, RMS gradient {rep.get('rms_gradient')}, "
            f"{'converged' if rep.get('converged') else 'not converged'}{' (built first)' if rep.get('built') else ''}. One undo step (rev {out.get('rev')}).{_warn_text(rep.get('warnings'))}")
    return _ok(text, {"doc": doc_id, "object": fid, "changed": out.get("changed"), "rev": out.get("rev"), "conformer": c, "report": rep})


async def t_scan_dihedral(a: Agent, args: dict) -> dict:
    from app.routers import three_d
    doc_id, _ = await _doc_id(args)
    _, doc = _drawing({"doc": doc_id})
    fid = _fragment_of(doc, args)
    atoms = _id_list(args.get("atoms"))
    if len(atoms) != 4:
        raise ToolError("Give atoms, four bonded atom ids in a row (get_atoms lists them).")
    store = args.get("store") is True
    out = await _three_d(a if store else None, three_d.scan_3d, doc_id, {"object": fid, "atoms": atoms, "store": store, **_three_d_body(args, ("start", "end", "step", "method"))})
    lo, hi = out.get("minimum") or {}, out.get("maximum") or {}
    barrier = f", barrier {hi['energy'] - lo['energy']:.2f} kcal/mol at {hi['angle']:.0f} degrees" if "energy" in hi and "energy" in lo else ""
    lines = [f"Scanned {'-'.join(atoms)} of {fid}: {len(out.get('points') or [])} points, minimum at {lo.get('angle')} degrees{barrier}, {out.get('method')} ({out.get('engine')})"
             + (f"; kept as conformers, one undo step (rev {out.get('rev')})." if store and out.get("changed") else "; nothing stored.") + _warn_text(out.get("warnings"))]
    lines += [f"- {p.get('angle'):.0f}: +{p.get('relative', 0):.2f} kcal/mol" for p in (out.get("points") or [])[:73]]
    return _ok("\n".join(lines), {"doc": doc_id, "object": fid, **{k: out.get(k) for k in ("points", "minimum", "maximum", "method", "engine", "warnings", "changed", "rev")}})


async def t_measure_3d(a: Agent, args: dict) -> dict:
    from app.routers import three_d
    doc_id, _ = await _doc_id(args)
    _, doc = _drawing({"doc": doc_id})
    fid = _fragment_of(doc, args)
    atoms = _id_list(args.get("atoms"))
    if not 2 <= len(atoms) <= 4:
        raise ToolError("Give atoms, two to four atom ids (hydrogens as a1:h0).")
    out = await _three_d(None, three_d.measure_3d, doc_id, fid, ",".join(atoms), str(args.get("conformer") or "") or None)
    text = f"{str(out.get('kind', '')).capitalize()} {'-'.join(atoms)} of {fid}: {out.get('value')} {out.get('unit')} (conformer {out.get('conformer')}, {out.get('method')})."
    return _ok(text, {"doc": doc_id, "object": fid, **out})


async def t_open_3d_structure(a: Agent, args: dict) -> dict:
    from app.routers import three_d
    from app.services import agent_out
    from app.services.store import STORE
    raw = str(args.get("path") or "").strip()
    p = Path(raw).expanduser()
    if not raw or not p.is_absolute():
        raise ToolError("Give path, the absolute path of a .pdb, .cif, .sdf or .mol file.")
    if not p.is_file():
        raise ToolError(f"{p} does not exist.")
    if p.stat().st_size > three_d.UPLOAD_LIMIT:
        raise ToolError(f"{p.name} is larger than {three_d.UPLOAD_LIMIT // (1024 * 1024)} MB.")
    data = await asyncio.to_thread(p.read_bytes)
    doc_id, created = await _doc_id(args, create=True)
    _, doc = _drawing({"doc": doc_id})
    page = (doc.get("pages") or [{}])[0].get("id")
    x, y = _coord(args, "x"), _coord(args, "y")
    if x is None or y is None:
        fx, fy = agent_out.free_spot(doc, page, 240.0, 180.0)
        x, y = (fx if x is None else x), (fy if y is None else y)
    fields = {"place": True, "x": x, "y": y, **_three_d_body(args, ("as",))}
    try:
        out = await _three_d(a, three_d.open_bytes, doc_id, data, p.name, fields)
    except ToolError:
        if created:
            await STORE.close(doc_id)
        raise
    shown = await _show(doc_id, created)
    s = out.get("summary") or {}
    if out.get("fragments") is not None:
        text = f"Opened {p.name} into {doc_id}: {len(out['fragments'])} structure(s) {', '.join(out['fragments'][:10])} with the file coordinates as their conformer. One undo step (rev {out.get('rev')})."
    else:
        chains = "; ".join(f"chain {c.get('id')} {c.get('polymer')} {c.get('residues')} residues" for c in s.get("chains") or []) or "no polymer chains"
        ligs = ", ".join(g.get("key", "") for g in s.get("ligands") or []) or "none"
        text = (f"Opened {p.name} ({out.get('format')}) into {doc_id} as 3D object {(out.get('object') or {}).get('id')}: {s.get('atoms')} atoms, {chains}; ligands {ligs}; "
                f"{s.get('waters', 0)} waters (hidden). One undo step (rev {out.get('rev')}). {_shown_text(shown)}")
    data_out = {k: v for k, v in out.items() if k not in ("tx",)}
    return _ok(text + _warn_text(s.get("warnings")), {"doc": doc_id, "created": created, "shown": shown, **data_out})


async def t_extract_ligand(a: Agent, args: dict) -> dict:
    from app.routers import three_d
    doc_id, _ = await _doc_id(args)
    _, doc = _drawing({"doc": doc_id})
    objects = doc.get("objects") or {}
    wanted = str(args.get("object") or "").strip()
    models = [k for k, o in objects.items() if isinstance(o, dict) and o.get("kind") == "model3d" and isinstance((o.get("source") or {}).get("media"), str)]
    if not wanted:
        if len(models) != 1:
            raise ToolError("Give object, the 3D object opened from a PDB or mmCIF file." if models else "This drawing has no 3D object from a PDB or mmCIF file; open_3d_structure opens one.")
        wanted = models[0]
    o = objects.get(wanted) or {}
    body = {"object": wanted, "x": float(o.get("x", 72)) + float(o.get("w", 0)) + 24, "y": float(o.get("y", 72)), **_three_d_body(args, ("ligand",))}
    out = await _three_d(a, three_d.extract_ligand, doc_id, body)
    lig = out.get("ligand") or {}
    text = (f"Extracted ligand {lig.get('key') or args.get('ligand') or ''} of {wanted} as fragment {out.get('fragment')}: {out.get('smiles')} "
            f"(bond orders {'from the template table' if out.get('bonds') == 'template' else 'inferred from the geometry'}). One undo step (rev {out.get('rev')}).{_warn_text(out.get('warnings'))}")
    return _ok(text, {"doc": doc_id, **{k: v for k, v in out.items() if k != "tx"}})


async def t_export_3d(a: Agent, args: dict) -> dict:
    from app.core import files
    from app.services.three_d import ThreeDError, export, molecule
    doc_id, _ = await _doc_id(args)
    _, doc = _drawing({"doc": doc_id})
    fid = _fragment_of(doc, args)
    fmt = str(args.get("format") or "sdf")
    conformer = str(args.get("conformer") or "") or ("all" if fmt == "sdf" else None)
    try:
        frag = molecule.find_fragment(doc, fid)
        out = await asyncio.to_thread(export.write, frag, molecule.expansions_of(doc), fmt, conformer)
    except ThreeDError as exc:
        raise ToolError(str(exc)) from None
    raw = str(args.get("output") or "").strip()
    info = {"doc": doc_id, "object": fid, "format": out.get("format"), "count": out.get("count"), "conformer": out.get("conformer"), "filename": out.get("filename")}
    if not raw:
        return _ok(f"{fmt.upper()} of {fid} ({out.get('count')} conformer(s)):\n{out['text']}", {**info, "text": out["text"]})
    target = Path(raw).expanduser()
    if not target.is_absolute():
        raise ToolError("Give output as an absolute path.")
    if target.exists():
        raise ToolError(f"{target} already exists. FormChem does not write over another file for an agent: choose a new path.")
    planned = (args.get(PLAN) or {}).get("output")
    if planned is not None:
        written = await asyncio.to_thread(agent_paths.write_in, planned[0], planned[1], out["text"].encode("utf-8"))
    else:
        written = await asyncio.to_thread(files.write_atomic, target, out["text"].encode("utf-8"))
    return _ok(f"Wrote {out.get('count')} conformer(s) of {fid} as {fmt.upper()} to {written}.", {**info, "written": str(written)})


async def _send_handoffs(client: Client, msg: dict) -> None:
    await client.send({"t": "handoffs", "items": _handoff_list()})


live.HANDLERS["handoffs"] = _send_handoffs
HANDLERS = {name[2:]: fn for name, fn in globals().items() if name.startswith("t_") and callable(fn)}


async def call_tool(a: Agent, name: str, args: dict) -> dict:
    from app.services import agent_log, consent
    entry = await agent_log.begin(a.name, a.inapp, name, args, _mutating(name, args) and name != "handoff")
    stopped = consent.stopped(a.name, a.inapp)
    result = None
    try:
        result = _fail(f"The person stopped {a.name}'s access to FormChem from the window. Tell them what you were about to do and ask them to allow you again "
                       "(Agent Activity, in the Window menu), then retry.") if stopped else await _dispatch(a, name, args)
        return result
    finally:
        said = result if result is not None else _fail("The call ended before it finished.")
        await agent_log.end(entry, said, stopped or bool(said.pop("_refused", False)))


TOOL_BY_NAME = {t["name"]: t for t in TOOLS}
KEEP_SNAPSHOT = frozenset({"db_import"})
NAMED = "_named"


def _batch_inputs(folder: Path, recursive: bool) -> None:
    from app.services import batch
    try:
        _, found = batch.batch_files(folder, None, recursive)
    except Exception as exc:
        raise ToolError(f"FormChem could not list the files in {folder}: {type(exc).__name__}. Check the folder, then retry.") from None
    for f in found:
        st = os.lstat(f)
        if os.path.islink(f) or st.st_nlink > 1:
            raise agent_paths.OutsideAgentFolders(f"{f} is a link; FormChem does not follow links for an agent. Copy the files into a plain folder.")
        agent_paths.check(f)


def _prepared(name: str, args: dict, plan: dict) -> tuple[dict, list[Path]]:
    out = dict(args)
    copies: list[Path] = []
    for key, real in plan["reads"].items():
        if name == "db_open":
            out[key] = str(agent_paths.check(real))
            continue
        copy = agent_paths.snapshot(real)
        copies.append(copy)
        out[key] = str(copy)
        out[NAMED] = real
    for key, real in plan["folders"].items():
        out[key] = str(agent_paths.check_folder(real) if key == "input_dir" else real)
    if name == "batch_convert" and "input_dir" in plan["folders"]:
        _batch_inputs(plan["folders"]["input_dir"], out.get("recursive") is True)
    if plan["writes"]:
        out[PLAN] = plan["writes"]
    return out, ([] if name in KEEP_SNAPSHOT else copies)


async def _dispatch(a: Agent, name: str, args: dict) -> dict:
    bad = mcp_contract.bad_args(TOOL_BY_NAME[name], args)
    if bad:
        return _fail(bad)
    if config.read_settings().get("agentsBlocked"):
        return {**_fail("The person has blocked agents in FormChem. They can change it in Agents."), "_refused": True}
    try:
        if name == "save_document":
            args = {**args, "doc": (await _doc_id(args))[0]}
        plan = _plan_paths(name, args)
    except (ToolError, agent_paths.OutsideAgentFolders) as exc:
        return _fail(str(exc))
    away = agent_paths.outside(plan["touched"])
    approved = agent_paths.approve(away)
    asked = list(dict.fromkeys([*away, *([plan["touched"][-1]] if plan["overwrite"] else [])]))
    if asked or (_mutating(name, args) and (not a.inapp or name in EVERY_TIME)):
        refused = await _gate(a, name, args, asked, plan["overwrite"])
        if refused:
            return {**_fail(refused), "_refused": True}
    gated = agent_paths.gate(agent_paths.granted(), approved)
    copies: list[Path] = []
    try:
        args, copies = await asyncio.to_thread(_prepared, name, args, plan)
        module = _module_of(name)
        if module is not None:
            return await module.call(name, args, a.name)
        return await HANDLERS[name](a, args)
    except (ToolError, agent_paths.OutsideAgentFolders) as exc:
        return _fail(str(exc))
    except (ValueError, TypeError, KeyError) as exc:
        return _fail(f"{name}: bad arguments ({type(exc).__name__}: {_clip(str(exc), 200)}).")
    except Exception as exc:
        return _fail(f"{name} failed: {type(exc).__name__}: {_clip(str(exc), 300)}")
    finally:
        agent_paths.ungate(gated)
        for copy in copies:
            agent_paths.drop_snapshot(copy)


@router.post("/mcp")
async def mcp(request: Request) -> Response:
    if not local_origin(request.headers.get("origin")):
        return Response(status_code=403, content=json.dumps(_err(None, -32600, "Origin not allowed")), media_type="application/json")
    if request.scope.get("formchem_caller") not in ("window", "agent", "tab"):
        return Response(status_code=403, content=json.dumps(_err(None, -32001, "FormChem's MCP server needs its agent key.")), media_type="application/json")
    try:
        msg = json.loads(await request.body())
    except ValueError:
        return Response(content=json.dumps(_err(None, -32700, "Parse error")), media_type="application/json", status_code=400)
    if isinstance(msg, list):
        return Response(content=json.dumps(_err(None, -32600, "Batches are not supported")), media_type="application/json", status_code=400)
    if not isinstance(msg, dict):
        return Response(content=json.dumps(_err(None, -32600, "Invalid request")), media_type="application/json", status_code=400)
    req_id, method, params = msg.get("id"), msg.get("method"), msg.get("params") or {}
    if req_id is None:
        return Response(status_code=202)
    meta = params.get("_meta") or {}
    version = meta.get("io.modelcontextprotocol/protocolVersion") or request.headers.get("mcp-protocol-version") or "2025-11-25"
    modern = version == "2026-07-28"
    headers = {}
    if method == "initialize":
        asked = params.get("protocolVersion")
        sid = uuid.uuid4().hex
        while len(SESSIONS) > 500:
            SESSIONS.pop(next(iter(SESSIONS)))
        SESSIONS[sid] = Agent(sid, (params.get("clientInfo") or {}).get("name") or "agent")
        if HUB.seen_agent(SESSIONS[sid].name, sid):
            await HUB.broadcast_all({"t": "agents", "names": HUB.agent_names()})
        headers["Mcp-Session-Id"] = sid
        out = _res(req_id, {"protocolVersion": asked if asked in VERSIONS + LEGACY else VERSIONS[1], "capabilities": CAPS, "serverInfo": SERVER, "instructions": INSTRUCTIONS}, False)
    elif version not in VERSIONS + LEGACY:
        out = _err(req_id, -32602, f"Unsupported protocol version {version}; supported: {', '.join(VERSIONS)}")
    elif method == "server/discover":
        out = _res(req_id, {"supportedVersions": VERSIONS, "capabilities": CAPS, "_meta": {"io.modelcontextprotocol/serverInfo": SERVER}, "instructions": INSTRUCTIONS}, True)
    elif method == "ping":
        out = _res(req_id, {}, modern)
    elif method == "tools/list":
        out = _res(req_id, {"tools": TOOLS, **(LIST_CACHE if modern else {})}, modern)
    elif method == "tools/call":
        name, args = params.get("name"), params.get("arguments") or {}
        if name not in NAMES or not isinstance(args, dict):
            out = _err(req_id, -32602, f"No tool named {name}")
        else:
            out = _res(req_id, await call_tool(_agent(request, params), name, args), modern)
    elif method == "resources/list":
        out = _res(req_id, {"resources": RESOURCES, **(LIST_CACHE if modern else {})}, modern)
    elif method == "resources/templates/list":
        out = _res(req_id, {"resourceTemplates": [], **(LIST_CACHE if modern else {})}, modern)
    elif method == "resources/read":
        uri = params.get("uri")
        if uri == "formchem://guide":
            out = _res(req_id, {"contents": [{"uri": uri, "mimeType": "text/markdown", "text": GUIDE}]}, modern)
        else:
            out = _err(req_id, -32002, f"Resource not found: {uri}")
    elif method == "prompts/list":
        out = _res(req_id, {"prompts": [], **(LIST_CACHE if modern else {})}, modern)
    else:
        out = _err(req_id, -32601, f"Method not found: {method}")
    return Response(content=json.dumps(out, ensure_ascii=False), media_type="application/json", headers=headers)


@router.get("/mcp")
def mcp_get() -> Response:
    return Response(status_code=405, headers={"Allow": "POST, DELETE"})


@router.delete("/mcp")
def mcp_delete(request: Request) -> Response:
    if request.scope.get("formchem_caller") not in ("window", "agent", "tab"):
        return Response(status_code=403)
    SESSIONS.pop(request.headers.get("mcp-session-id") or "", None)
    return Response(status_code=204)


def _res(req_id, result: dict, modern: bool) -> dict:
    return {"jsonrpc": "2.0", "id": req_id, "result": {**result, **({"resultType": "complete"} if modern else {})}}


def _err(req_id, code: int, message: str) -> dict:
    return {"jsonrpc": "2.0", "id": req_id, "error": {"code": code, "message": message}}
