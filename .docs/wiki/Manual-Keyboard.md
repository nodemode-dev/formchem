# Keyboard shortcuts

Every key FormChem binds, from its command registry. `Mod` is `Cmd` on macOS and `Ctrl` on Windows and Linux; `Alt` is `Option` on macOS. Help > Keyboard Shortcuts (**Mod+/**) shows the same list in the window. The keys cannot be changed. Part of the [User Manual](User-Manual); [Keyboard Shortcuts](Keyboard-Shortcuts) is the developer's reference.

## Tools

Tool letters work when the pointer is not on an atom or bond. `Shift` with the letter steps to the next tool of the group.

| Key | Tool | Key | Tool |
| --- | --- | --- | --- |
| `V` | Selection | `L` | Lasso |
| `B` | Bonds | `C` | Chain |
| `R` | Rings | `A` | Atom Label |
| `T` | Text | `W` | Arrows |
| `P` | Symbols | `K` | Brackets |
| `G` | Shapes | `O` | Orbitals |
| `E` | Eraser | `H` | Hand |
| `Z` | Zoom | `Space` held | Pan with any tool |

## Files and editing

| Key | Command | Key | Command |
| --- | --- | --- | --- |
| `Mod+N` | New Drawing | `Mod+O` | Open... |
| `Mod+S` | Save | `Shift+Mod+S` | Save As... |
| `Mod+W` | Close Drawing | `Mod+P` | Print... |
| `Mod+,` | Preferences... | `Alt+Mod+H` | Home |
| `Mod+Z` | Undo | `Shift+Mod+Z`, `Mod+Y` | Redo |
| `Mod+X` | Cut | `Mod+C` | Copy |
| `Mod+V` | Paste | `Shift+Mod+V` | Paste Special... |
| `Mod+A` | Select All | `Mod+D` | Duplicate |
| `Delete`, `Backspace` | Delete | `Alt+Mod+Tab` | Switch Between Selection and Last Tool |
| `Mod+F` | Find... | `Alt+Mod+F` | Replace... |
| `F3` | Find Next | `Shift+F3` | Find Previous |

## Structure, text and arranging

| Key | Command | Key | Command |
| --- | --- | --- | --- |
| `Shift+Mod+K` | Clean Up Structure | `Shift+Mod+J` | Join Atoms |
| `Shift+Mod+E` | Periodic Table... | `Mod+B`, `Mod+I`, `Mod+U` | Bold, Italic, Underline |
| `Mod+G` | Group | `Shift+Mod+G` | Ungroup |
| `Mod+]` | Bring Forward | `Shift+Mod+]` | Bring to Front |
| `Mod+[` | Send Backward | `Shift+Mod+[` | Send to Back |
| `Alt+Mod+=` | Scale Up 10% | `Alt+Mod+-` | Scale Down 10% |

## View, pages and windows

| Key | Command | Key | Command |
| --- | --- | --- | --- |
| `Mod+=` | Zoom In | `Mod+-` | Zoom Out |
| `Mod+0` | Zoom to Fit | `Mod+1` | Actual Size |
| `Mod+PageDown` | Next Page | `Mod+PageUp` | Previous Page |
| `Mod+3` | 3D View | `Shift+Mod+D` | Databases |
| `Alt+Mod+A` | Focus Structure | `Alt+Mod+S` | Describe Structure |
| `Alt+Mod+]` | Next Atom | `Alt+Mod+[` | Previous Atom |
| `` Mod+` `` | Terminal and Claude Code | `` Shift+Mod+` `` | Claude Code |
| `Alt+Mod+J` | Chat with Claude | `Shift+Mod+P` | Find a Command... |
| `F1` | FormChem Help | **Mod+/** | Keyboard Shortcuts |

View > Interface Size (Zoom In, Zoom Out, Actual Size) has no keys; `Mod` with `=`, `-` and `0` zoom the drawing.

## Other keys

- Arrow keys nudge the selection 1 pt; with `Alt` 10 pt, with `Shift` 0.1 pt.
- `Escape` closes a menu or dialog, selects the group around the selection, or leaves the keyboard cursor.
- In the text editor: `Mod+B`, `Mod+I`, `Mod+U`, `Mod+-` (subscript), `Shift+Mod+=` (superscript), `Mod+0` (normal); `Enter` finishes, `Shift+Enter` starts a new line.
- In a table cell: `Tab` and `Shift+Tab` move between cells.

## Hover keys

With the pointer on an atom or bond, its hover keys win over the tool letters ([Drawing](Manual-Drawing)).

## Keys the system keeps

- `Mod+J` belongs to the terminal dock, so Join Atoms is `Shift+Mod+J`.
- In a browser tab the browser keeps `Mod+N`, `Mod+W` and `Shift+Mod+J`; they work in the desktop app.
- The operating system may keep `Alt+Mod+Tab`; the command is also in the Edit menu.
- On many European Windows keyboards `Ctrl+Alt` is AltGr, so use the View menu for Next Atom and Previous Atom there.
