# Terminal

The window has a terminal and agent dock: shell tabs, Claude Code tabs, Codex, OpenCode, Grok Build, Cursor and Antigravity tabs when the engine finds those programs, an Ollama tab, and a chat pane. A program that is not on the computer gets an Install button that runs its maker's installer in a new tab. On Android the shell tabs do not run; a Termux tab starts the agent programs inside Termux instead ([Android](Android)). One string in the vendored dock (the first-run tour) still says "Grok" rather than "Grok Build"; it comes from the shared module and is not edited here. The engine owns every process; the window draws output and sends keys. The dock is the family's shared module, at 2.3.0 here.

| Source path | What lives there |
| --- | --- |
| `frontend/src/dock/` | The family's shared dock module, the same bytes in every app and never edited here (`MANIFEST.json` holds each file's SHA-256) |
| `frontend/src/dock-adapter.ts`, `frontend/src/styles/dock-tokens.css` | FormChem's side: its words, storage key, sizes, routes, theme and keys |
| `backend/app/services/terminal.py`, `backend/app/routers/terminal.py` | Pseudo-terminal sessions (`ptyprocess` on macOS and Linux, `pywinpty` on Windows) and the routes and WebSocket that carry them |
| `backend/app/services/agent_lookup.py` | The family's shared agent finder, copied unchanged from formvis |

## Rules

- A terminal is code execution, so every route and socket refuses a Host or Origin that is not local, and only the FormChem window gets in: it sends the window key the engine makes at each start.
- Terminal output is appended to xterm's own nodes, never rebuilt.
- Every child process ends when its tab closes, the window goes away or the engine exits.
- Keys typed in the dock stay in the dock, except the dock's own chord and the keys the adapter lets through.

## The question an outside agent raises

When an outside agent asks to change something, one dialog in the middle of the window names the agent and what it asked to do, with every argument of the call, and Deny, Allow once and Always allow. An answer covers only the request shown; Always allow covers that one tool, for any outside agent, until FormChem restarts, and is not offered for window or extension commands or for files outside the folders agents may use. The buttons wait a moment after a new question appears, so a click meant for the last one cannot answer it.
