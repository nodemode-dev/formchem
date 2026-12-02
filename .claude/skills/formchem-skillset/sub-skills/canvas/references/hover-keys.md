# Hover keys and tool keys

The keyboard map of the canvas as the code implements it. `HOVER_KEY_MAP` in `frontend/src/canvas/tools/hotkeys.ts` is the source; this page mirrors it with the rules around it. Change the code first, then this page, then the Keyboard Shortcuts dialog if it lists the key.

## Contents

- How a key is routed
- Keys on a hovered atom
- Keys on a hovered bond
- Tool keys (nothing hovered)
- Keys left free
- Changing the map

## How a key is routed

1. The view (`canvas/view.ts`) listens on window keydown in the capture phase while a drawing is open and Home is closed.
2. Escape goes to the active tool first, then cancels a running gesture (preview cleared, nothing committed), then clears the selection.
3. Any other key without Ctrl or Cmd goes to `tool.key(ctx, e, hover)`. Hover keys are handled there through `hoverKey` in `hotkeys.ts` for whatever is under the pointer or the keyboard atom cursor. A tool that returns true wins (the view calls preventDefault and stopPropagation).
4. When the tool returns false and nothing is hovered, letters switch tools through the rail's commands. So every tool must return false for letters when `hover.kind` is `none`.
5. Shift plus digit is read from `KeyboardEvent.code` (`Digit3` to `Digit8`), because `key` gives `#`, `$` and so on; letters also read `code` first so layouts with dead keys work.

Every hover key commits one transaction. Two-letter elements and charge keys carry `coalesce: "label:[atom id]"`, so the second letter merges into the first letter's undo step.

## Keys on a hovered atom

| Keys | Action |
| --- | --- |
| C N O S P F I H B K | set that element |
| L | chlorine |
| Shift+B | bromine |
| R | generic R group (`*` with `generic: "R"`) |
| A Q X M | query any atom, heteroatom, halogen, metal (`*` with `query.generic`) |
| D | deuterium (H, isotope 2, label D) |
| letter, then letter within 600 ms | two-letter element when the pair is a symbol (N A = Na, C L = Cl, S I = Si, B R = Br); otherwise the second letter is a new command |
| 1 to 9 | attach a zig-zag carbon chain of that many atoms (never merges into nearby atoms) |
| Shift+3 to Shift+8 | attach a saturated ring through a new bond |
| Alt+Shift+3 to Alt+Shift+8 | spiro ring at the atom |
| Alt+B | attach phenyl |
| + and - | formal charge up or down by 1 |
| . | toggle a radical dot |
| : | add a lone pair (cycles 0 to 4) |
| Enter | type a label (opens the text editor at the atom) |
| Space | revert to implicit carbon |
| Delete, Backspace | delete the atom and its bonds |

## Keys on a hovered bond

| Keys | Action |
| --- | --- |
| 1 2 3 | single, double, triple |
| 4 | aromatic (1.5) |
| 0 | query any bond |
| W | solid wedge; again reverses it (swaps `a` and `b`) |
| H | hashed wedge; again reverses it |
| Y | wavy |
| B | toggle bold |
| D | toggle dashed |
| C L R | double bond centred, left, right |
| F | bring to front at crossings (bond `z`) |
| Shift+3 to Shift+8 | fuse a saturated ring of that size |
| Shift+B | fuse a benzene ring |
| Delete, Backspace | delete the bond and any bare carbon left alone |

## Tool keys (nothing hovered)

The rail registers one command per group (`tool-select` V, `tool-bond` B, `tool-chain` C, `tool-ring` R, `tool-atom` A, `tool-text` T, `tool-eraser` E, `tool-hand` H, `tool-zoom` Z), `tool-[group]-next` on Shift plus the group key to cycle inside a group, and `tool:[id]` for every tool with its own `keys` (L for the lasso). A group key picks the group's tool that has no key of its own, so V means select even after L picked the lasso. `ToolDef.keys` are tool-switch keys only; hover keys never go there.

## Keys left free

Atom `'` (atom numbers), `/` (properties panel) and `=` (abbreviation picker) return false today so the canvas can bind them when that UI lands.

## Changing the map

1. Edit `ATOM_LETTERS`, `BOND_LETTERS`, `BOND_DIGITS` or the branch in `hoverKey`, and the matching row of `HOVER_KEY_MAP`.
2. Keep one transaction per key press, with the coalesce key for anything typed in sequence.
3. Check the letter does not steal a tool key when nothing is hovered.
4. Update this page.
