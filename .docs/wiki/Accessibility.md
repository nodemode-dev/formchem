# Accessibility

From 0.12.0 FormChem can be used from the keyboard alone, speaks what it focuses through your screen reader, describes a whole structure in words, and offers element colours that stay apart. The full guide is [`docs/ACCESSIBILITY.md`](https://github.com/nodemode-dev/formchem/blob/main/docs/ACCESSIBILITY.md).

## Keys

`Mod` is Cmd on a Mac and Ctrl elsewhere.

| Key | What it does |
| --- | --- |
| `Alt+Mod+A` | View > Focus Structure: the focus ring goes onto the drawing |
| Tab, Shift+Tab | next or previous atom, in reading order |
| an arrow | the bonded atom in that direction |
| Ctrl, Cmd or Alt with an arrow | the bond in that direction |
| Space | select or deselect the focused atom or bond |
| Enter, then an arrow | draw a new bond in that direction (Enter on an empty drawing adds a carbon) |
| O, N, Cl and the other hover keys | change the focused atom |
| `Alt+Mod+]`, `Alt+Mod+[` | View > Next Atom, Previous Atom |
| `Alt+Mod+S` | View > Describe Structure |

## What you hear

Each move is spoken, for example "Oxygen. 1 hydrogen. Single bond to Carbon. Not in a ring. Atom 3 of 3." Describe Structure speaks and shows the formula, the name, the charge, the ring systems (named when FormChem knows them: benzene, pyridine, piperidine and others), the functional groups and the stereocentres with their R or S labels, each with the method behind it; Copy copies the text.

## Element colours

Preferences > Interface > Element colours, or View > Element Colours: Standard, High contrast (every element colour at 7:1 or more on white) or Colour-blind safe (the Okabe-Ito blue, vermillion, bluish green and reddish purple). They apply when Colour atoms by element is on, also to pictures and copies.

## Focus and targets

Every dialog control shows a 2 pixel outline from the keyboard; colour swatches and tool buttons are at least 24 pixels.

## Not yet

- Checked by reading what FormChem says, not with VoiceOver, NVDA or Orca.
- On many European Windows keyboards Ctrl+Alt is AltGr, so `Ctrl+Alt+[` and `]` may not type; use the View menu or the command palette.
- The 3D View has no keyboard rotation yet.
