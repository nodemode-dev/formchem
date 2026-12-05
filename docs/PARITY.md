# FormChem parity with the clean-room specs

This file scores FormChem 0.12.0 (main `bf54fcc`) row by row against the three clean-room specifications that describe the reference chemistry suite: spec A (the drawing and document canvas), spec B (the chemistry engine and file formats) and spec C (the suite beyond the 2D canvas). Every numbered requirement and every acceptance criterion in those specs is one row. Phase 14 (0.14.0) uses the rows scored Partial or None in the v1 slice as its work list.

## How the rows were scored

Evidence comes from reading the code and `CHANGELOG.md`, not from the other documents in `docs/`. Where a check was cheap it was run on 5 December 2026 against the 0.12.0 tree: engine functions called from a short script with the engine's own Python, the command line (`./formchem convert`), or values read straight from the code. Those rows say "checked". A row that leans on a check an earlier build agent recorded in its notes says so ("turn 2 harness", "integ5" and so on) and is not marked checked.

Each row has six columns:

- **Id**: spec C's own ids (`C-DB-04`) and acceptance criteria (`C-DB-04-AC1`, numbered in the order the spec lists them). Spec B's acceptance criteria keep their ids (`B-AC5.3`); its requirements are named by section (`B-5.1`). Spec A has no ids, so its requirements are named by section and, for numbered lists, by item (`A-4.1.7`), and its acceptance criteria by section (`A-3-AC2`).
- **Requirement**: a short name.
- **Slice**: v1, v2 or v3, by the release slicing rules below.
- **Score**: Full, Partial, None, or Decision (a deliberate difference, with its reason in the last column).
- **Evidence**: the file and symbol, route, command id, menu item or MCP tool that delivers it, and the version it landed in.
- **Missing**: for Partial and None, what is missing in one line; for Decision, the reason.

Paths are relative to the repo root; `frontend/src/` and `backend/app/` are shortened to `fe/` and `be/`.

## Release slicing

Spec C section 10 is the only release plan in the three specs. It puts "the 2D editor from Areas A and B" in v1, so:

- Spec A and spec B rows are v1, except where the spec itself defers something: spec B section 17 ("lower priority") is v2, and spec B's limits on its first release (5.1 square planar and octahedral labels, 12.1 second-order NMR and other nuclei) are not rows.
- The "goes further" lists (spec A 17, spec B 19) are v2, unless an item restates something spec C section 10 or section 9 P0 puts in v1 (agent tools, batch and headless use, the documented open format, local-first privacy, keyboard and screen reader drawing, determinism), which is v1, or a v3 item (real-time collaboration), which is v3.
- Spec C rows take the slice section 10 gives them, section 9 takes its P0, P1 and P2 marks (v1, v2, v3), and a requirement section 10 does not list takes the slice of its area (C-DB-15 is v1 with the database; C-3D-83, "very large structure streaming", is v3). Where section 10 slices inside one requirement (C-3D-34 "PNG and glTF only", C-3D-62 "1D scan only", C-3D-81 "cartoon and ligand focus", C-DB-09 "table and gallery"), the acceptance criteria for the deferred part carry the later slice.
