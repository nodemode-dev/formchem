# Android and touch

FormChem for Android is new in v0.17.0; use v0.19.0 or later, since the versions before it did not start. It is the same window as on a computer, with part of the chemistry missing, and it has not yet been checked on a device by the FormChem project: treat it as a test version. Part of the [User Manual](User-Manual); the developer's page is [Android](Android).

## Installing

1. You need Android 14 or later on a 64-bit ARM (arm64) phone or tablet.
2. Download `formchem-X.Y.Z-android-arm64.apk` from the release (formai.tools/download, or formcompiler's release page).
3. Open it. When Android asks, allow your browser or file manager to install apps.
4. Open FormChem from your app list. The first start takes a little longer while the engine starts inside the app.

## Layouts

FormChem picks a layout from your screen:

| Screen | Layout |
| --- | --- |
| A window at least 1024 dp wide with a mouse or touchpad (DeX, Chromebook-class and large-screen Android) | The desktop layout |
| A tablet, at least 600 dp wide | The desktop layout, touch-sized |
| A phone | One column, with the Analysis panel over the canvas |

The full menu row shows on every screen and scrolls sideways when it does not fit.

## What works

- Drawing, pages, text, arrows and the other annotations, styles and printing layout.
- Saving and opening `.fchem` drawings, opening `.fcdb` databases.
- SMILES, CXSMILES, MOL and SDF: insert, paste, open, import, and files shared from other apps.
- Lay Out and Clean Up, canonical SMILES, InChI and InChIKey, formula, masses, elemental analysis, R/S and E/Z labels, the Analysis panel's descriptors with Lipinski, Veber and Ghose, substructure search in the drawing, and Copy As SMILES, CXSMILES, MOL, SDF, InChI and InChIKey.
- 3D viewing (WebGL2).
- The Chat with a model provider.

## What says "Not available on Android"

Reactions, names, standardising, NMR and spectrum predictions, 3D builds, HELM, database chemistry and similarity search. xtb and CREST run only on a computer. The terminal tabs, Claude Code as the Chat's engine and the Install buttons for agent programs are not on Android either. Use the desktop app for these.

## Opening files

- In FormChem: File > Open shows Android's file picker.
- From another app: share a file to FormChem, or open it with FormChem. FormChem accepts its own drawings and databases and MOL, SDF, RXN, SMILES, CML, CDX, CDXML, PDB, CIF, mmCIF and JCAMP-DX files. MOL, SDF and SMILES open as drawings; the others need the engine's chemistry and may say "Not available on Android".

## Saving and exporting

File > Save keeps the drawing inside FormChem, where Home lists it. To put a file on the device, use File > Save As..., File > Save a Copy... or File > Export: they open Android's save sheet. Pick a folder (Downloads, a cloud drive, an SD card) and a name, then press Save. Cancelling the sheet puts nothing on the device.

- Each structure as its own file asks for one folder and puts all the files there.
- A copy you saved on the device does not change when you press Save again in FormChem; save it once more.
- Print is not available: export a PDF and print it from another app.

Your theme, language and panel sizes stay when you close FormChem and open it again.

## Agents on the device (Termux)

Claude Code, Codex, OpenCode and Grok Build can run on the device inside Termux:

1. Install Termux.
2. Open the agent dock and choose the Termux tab. It shows two setup steps until Termux allows FormChem to run commands in it; follow them.
3. The tab then shows a Start button for each agent program Termux has. Each opens in a Termux session.

The Ollama tab reaches an Ollama server by its address and can make it the Chat's provider.

## Touch

Tap a tool, then tap or drag on the page as you would click or drag with a mouse. A tap near an atom, a bond or a handle is enough. Hold a finger still to open the menu for what is under it. Hover keys need a keyboard; with a keyboard attached, they work as on a computer. Without one, select an atom or bond and use the menus.
