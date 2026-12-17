# User Manual

This is the manual for the person using FormChem: drawing structures and reactions, working out what they are, and keeping them in drawings, databases and a lab notebook on your own computer. It describes FormChem v0.17.1 on macOS, Windows, Linux and Android. FormChem has no account and sends nothing anywhere unless you turn it on.

The repository also has a one-page manual, [`docs/MANUAL.md`](https://github.com/nodemode-dev/formchem/blob/main/docs/MANUAL.md). It describes v0.14.0. These pages follow it and add what changed in v0.15.0 to v0.17.1: agents asking you tool by tool, Grok Build, OpenCode and Ollama in the dock, model providers for the Chat, 26 themes and Interface Size, FormChem's own title bar on Windows and Linux, and the Android app.

## How to read these pages

- **Mod** means `Cmd` on macOS and `Ctrl` on Windows and Linux. **Alt** is `Option` on macOS.
- Menu paths are written File > Save. Every menu item is also in Find a Command (`Shift+Mod+P`), where you can type part of its name.
- Labels are written exactly as FormChem shows them, in English. Preferences > Interface > Language switches the window to one of 26 languages.

## The pages

| Page | What it covers |
| --- | --- |
| [Getting around](Manual-Getting-Around) | Installing, the first start, Home, the parts of the window, Preferences, themes and Interface Size |
| [Menus](Manual-Menus) | Every menu and every command in it, in the order FormChem shows them |
| [Drawing](Manual-Drawing) | The tools, hover keys, drawing with the keyboard, tidying, pages, grids and styles |
| [Reactions and annotations](Manual-Reactions-and-Annotations) | Reaction schemes, roles, mapping, balance, stoichiometry, arrows and the other drawn objects |
| [Chemistry](Manual-Chemistry) | Stereo and queries, the Analysis panel, names, NMR and spectra, 3D, HELM, xtb and CREST |
| [Databases and the notebook](Manual-Databases-and-Notebook) | Structure databases, searching, importing and exporting, notebook entries and signing |
| [Files, export and printing](Manual-Files-and-Export) | Saving, recovery copies, the formats FormChem opens, exporting, printing, the clipboard, live structures, where files live |
| [Agents and the Chat](Manual-Agents-and-Chat) | The agent dock, the Chat and its model providers, connecting Claude Code, Codex, OpenCode, Cursor, Antigravity and Grok Build, what agents may do, Agent Activity, extensions |
| [Android and touch](Manual-Android) | Installing the APK, phone, tablet and desktop layouts, what works on Android, saving through Android's save sheet, Termux |
| [Keyboard shortcuts](Manual-Keyboard) | Every key, the hover keys and the keys the system keeps |
| [Common tasks](Manual-Tasks) | Step by step: a structure, a reaction scheme, a figure for a paper, a database search, a notebook entry, an agent drawing for you |

## Desktop and browser

FormChem runs as a desktop app, or from its source folder in your browser at http://localhost:5220. Both use the same window and the same engine (the local program that holds your drawings and does the chemistry), and both keep files in the same data folder, `~/formchem`. The differences:

| | Desktop app | Browser |
| --- | --- | --- |
| Exporting and saving pictures | The system's save dialog | The file downloads |
| Menus | macOS: the system menu bar. Windows and Linux: FormChem's own title bar | In the window |
| Opening files by double-click | Yes, for `.fchem`, `.fcdb` and the chemistry files listed in [Files, export and printing](Manual-Files-and-Export) | No |
| Keys the browser keeps | None | `Mod+N`, `Mod+W` and `Shift+Mod+J` belong to the browser |
| Updates | Help > Check for Updates... | Update the source folder |

## Getting help

- Help > FormChem Help (`F1`) and Help > Keyboard Shortcuts (**Mod+/**) open in the window.
- Help > System Info shows the versions and folders; Help > Report an Issue... opens the issue page.
- [Troubleshooting](Troubleshooting) lists what to do when something goes wrong.
