# Accessibility

How to draw and read structures in FormChem from the keyboard and with a screen reader, and how to choose element colours that stay apart, from 0.12.0: the keys, what FormChem says, the Structure Summary, the palettes, focus and hit targets, and what has not been checked with a real screen reader.

## Contents

- Keyboard focus on the drawing
- Building a structure with the keyboard
- What FormChem says
- The Structure Summary
- Element colours
- Focus outlines and hit targets
- Not verified
- Where the code lives

## Keyboard focus on the drawing

View > Focus Structure (`Alt+Mod+A`; `Mod` is Cmd on macOS and Ctrl elsewhere) puts the keyboard focus on the first atom of the drawing and draws a ring around it: a white halo under an accent stroke, readable at any zoom, shaped as a capsule around a bond. On an empty drawing it says how to start.

| Key | What it does |
| --- | --- |
| Tab, Shift+Tab | the next or previous atom, fragment by fragment in reading order; Tab past the last atom leaves the drawing |
| an arrow key | the bonded neighbour nearest that direction (within 90 degrees) |
| Ctrl, Cmd or Alt with an arrow | the bond nearest that direction; the next step continues from the bond's far end |
| Space | adds the focused atom or bond to the selection, or takes it out |
| Enter | on an empty drawing, adds a carbon; on an atom, arms a new bond: the next arrow draws it in that direction |
| an element key (O, N, Cl...) and the other hover keys | act on the focused atom, as they do on the atom under the pointer |
| Escape | clears the focus |
| `Alt+Mod+]`, `Alt+Mod+[` | View > Next Atom and Previous Atom, the same as Tab and Shift+Tab from the menu |
| `Alt+Mod+S` | View > Describe Structure (below) |

The keys work while a drawing is shown. While Home or the database workspace covers the drawing, they do nothing.

## Building a structure with the keyboard

Ethanol, with no mouse:

1. `Alt+Mod+A`. FormChem says "The drawing is empty. Press Enter to add a carbon atom, then Enter and an arrow key to add bonds."
2. Enter adds a carbon: "Carbon. 4 hydrogens. No bonds. Not in a ring. Atom 1 of 1."
3. Enter, then Right: a second carbon to the right, focused.
4. Enter, then Up: a third atom above it.
5. O: the focused atom becomes oxygen: "Oxygen. 1 hydrogen. Single bond to Carbon. Not in a ring. Atom 3 of 3."
6. `Alt+Mod+S`: "Formula C2H6O. Name: ethanol. Neutral overall. No rings. Functional groups: alcohol. No stereocentres."

## What FormChem says

Every move is spoken through one polite live region that the whole window shares (urgent messages use a second, assertive one). For an atom, in this order: the element by name ("Carbon", not "C"; an R-group or label by its label), its charge ("Negative charge.", "Positive charge of 2."), its hydrogens, its isotope ("Isotope of mass 13."), its bonds by order and neighbour ("2 single bonds to Carbon. Double bond to Oxygen."), its ring ("Not in a ring.", "In an aromatic 6-membered ring.", "In 2 rings, of sizes 5, 6."), its R or S label ("Stereo label S.") and its place ("Atom 2 of 6."). For a bond: its order and ends ("Single bond between Carbon and Oxygen."), its ring and how a wedge is drawn ("Drawn as a hashed wedge, away from the viewer."). When a key has nothing to move to, it says so ("No bond in that direction. Press Enter, then an arrow key, to add one."). Space says "Selected." or "Not selected.".

Hydrogen counts, rings and R or S labels come from the engine's latest perception only when it matches what is drawn; while the engine is still working, FormChem counts hydrogens itself, so a label typed a moment ago is never spoken from old data. Every sentence goes through the translation table and is spoken in the window's language.

## The Structure Summary

View > Describe Structure (`Alt+Mod+S`) speaks a summary of the drawing (or the selection) and shows it in a dialog with the text focused, so a screen reader reads it. It holds, each with the method and version that produced it:

- the formula, and the name when FormChem's name engine has one (dictionary or systematic, with its confidence);
- the overall charge and the number of separate molecules or ions;
- the ring systems: named when the ring atoms alone match one of FormChem's 51 ring skeletons (benzene, pyridine, indole, piperidine, purine, adamantane and others), otherwise described by kind and sizes ("A fused system of 3 rings, sizes 6, 6, 6."), with the heteroatoms in them;
- the functional groups from FormChem's own table of 42, each atom counted once (an ester's oxygen is not also an ether);
- the stereocentres and stereo double bonds with their CIP labels.

Copy copies the text; Escape returns focus to the drawing. A screen reader may read the summary twice: once from the live region and once from the focused text.

## Element colours

Preferences > Interface > Element colours, or View > Element Colours, chooses one of three palettes. They apply when Colour atoms by element is on (Preferences > Drawing), to the canvas, pictures, exports and the clipboard. The choice is kept on this computer and applied before the first drawing appears; switching changes only the atom colours, nothing moves.

| Element | Standard | High contrast | Colour-blind safe |
| --- | --- | --- | --- |
| N | #2f4fd8 | #0026b3 | #0072b2 (Okabe-Ito blue) |
| O | #d01c1c | #b00000 | #d55e00 (vermillion) |
| S | #a88400 | #5c4700 | ink |
| P | #d06a00 | #8a3300 | #cc79a7 (reddish purple) |
| F, Cl | #3a9a2a, #1f9a1f | #005c13 | #009e73 (bluish green) |
| Br, I | #8a2a1a, #6a1f8a | #6e1400, #4f0f80 | #009e73 |
| B, Si, Se | #c06a5a, #8a7a5a, #a06a00 | #7a2e1f, #4a4030, #5c3a00 | ink |

High contrast keeps every element colour at 7.38:1 or more against the white page. The colour-blind palette uses the four Okabe-Ito colours that stay at 3:1 or more on white; the paler Okabe-Ito hues (orange, yellow, sky blue) are under 2.4:1, so those elements keep the ink colour and are told apart by their labels. Carbon and hydrogen are always ink.

## Focus outlines and hit targets

Every dialog control shows a 2 pixel outline when it has keyboard focus. Dialog colour swatches and the custom accent button are 24 by 24 pixels; tool rail buttons are 32 pixels (28 in the compact density) and never under 24. The command palette (`Shift+Mod+P`) reaches every command by name, including the ones above.

## Not verified

- No real screen reader (VoiceOver, NVDA, Orca) has been run: what is described above was read back from the live region in Chromium.
- The desktop app's webview and the macOS key glyphs for `Alt+Cmd+[` and `]` were not seen.
- On many European Windows keyboards Ctrl+Alt is AltGr, so `Ctrl+Alt+[` and `]` may not be typeable; use View > Next Atom and Previous Atom or the command palette.
- Moving and rotating in the 3D View from the keyboard is not built.
- Hit targets in Preferences were measured at the standard density only.

## Where the code lives

| Path | What |
| --- | --- |
| `frontend/src/canvas/a11y/` | the key route, navigation, spoken atoms and bonds, the focus ring, palettes and the commands |
| `frontend/src/ui/a11y-announcer.ts` | the shared live regions |
| `frontend/src/ui/structure-summary.ts` | the Structure Summary dialog |
| `frontend/src/canvas/render/atom.ts` | the three palettes |
| `frontend/src/styles/a11y.css` | focus ring, outlines, hit targets, screen-reader-only text |
| `backend/app/services/describe.py`, `routers/describe.py` | `POST /api/describe`: formula, name, rings, groups and stereo with their methods |
