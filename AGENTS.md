# FormChem for Codex, Cursor, Antigravity and other agents

FormChem exposes an MCP server at http://127.0.0.1:8220/mcp (stdio: `./formchem mcp`, which runs `setup/mcp_stdio.py`). Configs: .codex/config.toml, .cursor/mcp.json, .mcp.json, and for Antigravity ~/.gemini/config/mcp_config.json. Run `./formchem agents install` to install them and the skills for your home folder too.

Work in the app with six tools: get_context · list_commands · run_command · extensions_list · extension_command · handoff to the person (question when you need their input). Reading is open; changing tools make the window ask the person. The chemistry tools arrive with the chemistry phases. The skill packs live in .agents/skills: formchem-harness (using FormChem) and formchem-skillset (developing FormChem). The document contract will be docs/FORMAT.md from 0.3.0.

Clean room (details in CLAUDE.md): FormChem is written only from the owner's clean-room specifications. Never open, run, decompile or read the private documentation of the commercial suite it replaces, and never copy its names, icons, templates or text. Vendor names appear only to name file formats.

Developing FormChem follows CLAUDE.md: surgical edits, near-zero comments with rationale in the HASHOUT logs, no tests unless the owner asks, no emoji, inline SVG icons, tokens-only z-index, zero DOM flash, Conventional Commits with the version bump last. Skills under .agents/skills are mirrored from .claude/skills with `./formchem agents sync`, and are made through the god-tier-skill-creator pipeline with zero validator FAIL.
