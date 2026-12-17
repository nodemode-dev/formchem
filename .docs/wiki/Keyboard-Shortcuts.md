# Keyboard Shortcuts

Every key bound in the v0.14.0 window, read from its live command registry: 78 bound keys, and no key shared by two commands. v0.16.0 added View > Interface Size (Zoom In, Zoom Out, Actual Size) without keys of its own, so the list is unchanged in v0.17.1. `Mod` is `Cmd` on macOS and `Ctrl` on Windows and Linux; `Alt` is `Option` on macOS. Help > Keyboard Shortcuts (**Mod+/**) shows the same list in the window, with the hover key tables and a Key conflicts section. The keys are fixed; they cannot be changed in Preferences.

## Tools

Tool letters act when the pointer is not on an atom or bond. `Shift` with the letter steps to the next tool of that group.

| Key | Tool | Key | Tool |
| --- | --- | --- | --- |
| `V` | Selection (`Shift+V` next) | `L` | Lasso |
| `B` | Bonds (`Shift+B` next) | `C` | Chain |
| `R` | Rings (`Shift+R` next) | `A` | Atom Label (`Shift+A` next) |
| `T` | Text (`Shift+T` next) | `W` | Arrows (`Shift+W` next) |
| `P` | Symbols (`Shift+P` next) | `K` | Brackets (`Shift+K` next) |
| `G` | Shapes (`Shift+G` next) | `O` | Orbitals (`Shift+O` next) |
| `E` | Eraser | `H` | Hand |
| `Z` | Zoom | | |

## With Mod

| Key | Command | Key | Command |
| --- | --- | --- | --- |
| `Mod+N` | New Drawing | `Mod+O` | Open... |
| `Mod+S` | Save | `Shift+Mod+S` | Save As... |
| `Mod+W` | Close Drawing | `Mod+P` | Print... |
| `Mod+Z` | Undo | `Mod+Y`, `Shift+Mod+Z` | Redo |
| `Mod+X` | Cut | `Mod+C` | Copy |
| `Mod+V` | Paste | `Shift+Mod+V` | Paste Special... |
| `Mod+A` | Select All | `Mod+D` | Duplicate |
| `Mod+F` | Find... | `Alt+Mod+F` | Replace... |
| `Mod+G` | Group | `Shift+Mod+G` | Ungroup |
| `Mod+]` | Bring Forward | `Shift+Mod+]` | Bring to Front |
| `Mod+[` | Send Backward | `Shift+Mod+[` | Send to Back |
| `Mod+B` | Bold (texts) | `Mod+I` | Italic (texts) |
| `Mod+U` | Underline (texts) | `Mod+,` | Preferences... |
| **Mod+/** | Keyboard Shortcuts | `Shift+Mod+P` | Find a Command... |
| `Mod+0` | Zoom to Fit | `Mod+1` | Actual Size |
| `Mod+=` | Zoom In | `Mod+-` | Zoom Out |
| `Mod+3` | 3D View | `` Mod+` `` | Terminal and Claude Code |
| `Mod+PageDown` | Next Page | `Mod+PageUp` | Previous Page |
| `Shift+Mod+D` | Databases | `Shift+Mod+E` | Periodic Table... (the element for the atom tool) |
| `Shift+Mod+J` | Join Atoms | `Shift+Mod+K` | Clean Up Structure |
| `` Shift+Mod+` `` | Claude Code | | |

## With Alt and Mod

| Key | Command | Key | Command |
| --- | --- | --- | --- |
| `Alt+Mod+H` | Home | `Alt+Mod+J` | Chat with Claude |
| `Alt+Mod+A` | Focus Structure | `Alt+Mod+S` | Describe Structure |
| `Alt+Mod+]` | Next Atom | `Alt+Mod+[` | Previous Atom |
| `Alt+Mod+=` | Scale Up 10% | `Alt+Mod+-` | Scale Down 10% |
| `Alt+Mod+Tab` | Switch Between Selection and Last Tool | | |

## Other keys

| Key | Command |
| --- | --- |
| `F1` | FormChem Help |
| `F3`, `Shift+F3` | Find Next, Find Previous |
| `Delete`, `Backspace` | Delete |
| arrow keys | nudge the selection 1 pt; `Alt` 10 pt, `Shift` 0.1 pt (unless the keyboard cursor is in a structure, when they move the cursor) |
| `Space` held | pan with any tool |
| `Escape` | close a menu or dialog, select the group around the selection, or leave the keyboard cursor |

In the text editor: `Mod+B`, `Mod+I`, `Mod+U`, `Mod+-` (subscript), `Shift+Mod+=` (superscript), `Mod+0` (normal); `Enter` finishes, `Shift+Enter` starts a new line. In a table cell: `Tab` and `Shift+Tab` move between cells.

## Hover keys

With the pointer on an atom or a bond, its hover keys win over the tool letters, and the status bar says so. The full tables are on [Drawing](Drawing#hover-keys); new in v0.14.0 are `'` (atom number), **/** (Atom Properties or Bond Properties), `=` (the abbreviation picker) and `Enter` with nothing under the pointer (reopen the last label).

## Keys the browser or system keeps

- `Mod+J` belongs to the terminal dock (as does `` Mod+` ``), so Join Atoms is `Shift+Mod+J`.
- In a browser tab Chromium keeps `Mod+N`, `Mod+W` and `Shift+Mod+J` (developer tools) for itself; they work in the desktop app.
- The operating system may keep `Alt+Mod+Tab`; Switch Between Selection and Last Tool is also in the Edit menu and the command palette.
