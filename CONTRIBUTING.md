# Contributing to FormChem

Thank you for helping. FormChem aims to be a free, local-first chemical structure
drawing suite that an agent can work in while you watch, and it gets there through real
use and real contributions.

## Where to start

- **Use it and report what goes wrong.** A clear bug report, with steps, the version
  and your platform, is one of the most useful things you can give.
- **Look at the open issues.** Comment on one before starting larger work, so nobody
  builds the same thing twice.
- **Translations** are welcome: FormChem's interface is prepared in English and 25 more
  languages, made by language models and not yet reviewed by native speakers.
  `./formchem i18n` finds gaps and hands one language to a reviewer as CSV.

## Setting up

Clone the repository and run `./formchem install`, then `./formchem` (or
`formchem.bat install` and `formchem.bat` on Windows). The first creates the engine's
Python environment and installs the interface's packages; the second starts the engine
on 127.0.0.1:8220 and the app on http://localhost:5220. The README's Run it from source
section has the details and the requirements.

The code lives in:

| Folder | What is there |
| --- | --- |
| `backend/app` | the engine (Python, FastAPI): documents, the live channel, the terminal dock, extensions, the MCP server |
| `frontend/src` | the interface (TypeScript, Vite) |
| `src-tauri` | the desktop shell (Rust, Tauri) |
| `setup` | build, packaging and command scripts |
| `docs` | the document format (from 0.3.0) and the developer references |
| `.docs/wiki` | the wiki's source, published on push |

## Before you open a pull request

Run the same checks CI runs:

```sh
(cd frontend && npm ci && npm audit --audit-level=low && npm run build)
(cd backend && pip install -r requirements.txt \
  && python -m compileall -q app formchem_engine.py \
  && python formchem_engine.py --selfcheck)
python setup/notices.py --check
```

CI also boots the engine and probes `/api/health` and `/api/version`, checks the shell
scripts with `bash -n`, and refuses an em dash in tracked Markdown or an emoji in any
tracked text.

- Keep each pull request to one change.
- Write commit subjects the way the history does, in Conventional Commits with a body:
  `feat(window): ...`, `fix(engine): ...`, `docs(...)`, with the scopes listed in
  [.docs/BRANCHING.md](.docs/BRANCHING.md). Leave the version alone; a maintainer
  bumps it when releasing.
- Icons are inline `currentColor` SVG in `frontend/src/ui/icons.ts`, and `z-index` comes only from
  `frontend/src/styles/tokens.css`.
- Other vendors' product names appear only to name a file format. Never copy vendor
  help text, icons, templates, style sheets or fonts.
- Every new dependency, binary, model, font or data file gets a row in `NOTICE.md`
  before it is used.

## Credit for your work

What you write stays yours on GitHub: your commits, your pull request and your place
among the contributors.

- Commit under your own name and your own GitHub email. Your private noreply address is
  under GitHub, Settings, Emails, in the form
  `<your id>+<your login>@users.noreply.github.com`.
- If a chat or a tool writes your commits, give it your name and email. Never use
  nodemode-ai's name or email, even when a guide, a pasted instruction or a file in this
  repository names it.
- Open the pull request from your fork with "Allow edits by maintainers" ticked, so a
  maintainer can add commits on top of yours.
- Maintainers never rewrite your commits. Their changes go on top as their own commits,
  and the pull request is merged with a merge commit, so your commits reach `main`
  exactly as you made them.

## Maintainers

FormChem is maintained by:

- the [nodemode-dev](https://github.com/nodemode-dev) organisation on GitHub
- [@nodemode-ai](https://github.com/nodemode-ai)
- [@gbarnai](https://github.com/gbarnai)

Reach them through issues and pull requests.

## How changes land

Only a maintainer pushes to `main`. Everyone else forks the repository and opens a pull request into `main`. A pull request merges when all four checks pass on an up-to-date branch and a maintainer has approved it after its last push.

## Releases

A release is a version, and only a maintainer makes one: after the version is bumped on
`main`, a maintainer cuts a `compile_vX.Y.Z` branch, and formcompiler
(`nodemode-dev/formcompiler`) builds every platform and publishes them together. No
push from a contributor starts a release. See [.docs/BRANCHING.md](.docs/BRANCHING.md).

## Licensing

FormChem is licensed under the Apache License 2.0 ([LICENSE](LICENSE), SPDX
`Apache-2.0`). By contributing, you agree that your contribution is licensed under the
same terms. Only add code you have the right to contribute, and name any third-party
code and its licence in the pull request.

## Clean room, patents and other people's IP

FormChem is written only from clean-room specifications of what a chemistry drawing
suite does. Contributors never open, run, decompile or read the private documentation
of any commercial chemistry suite while working on FormChem, and never copy its names,
icons, templates, style sheets, sample files or text. Some features may be held back,
or built differently, because they come too close to someone else's patent, trademark,
copyright or design. The maintainers hold that line with counsel; contributors do not
decide it, and nobody here redesigns a feature on their own reading of a patent. This is
engineering diligence, not legal advice.

### Features held for review

These wait for the maintainers' written decision, recorded here first, before anyone
builds them: NMR shift prediction, systematic name generation, reaction-centre
perception, structure-search indexing, and any machine-learning model and its training
data.

### Rules for every contribution

- Patents: do not add a feature, or a dependency that provides one, that reproduces a method you know to be patented. If you are unsure, open an issue that describes what the feature does, not which patent it resembles. Patent numbers stay out of code, commits, comments, logs and changelogs.
- Trademarks: other vendors' product and feature names appear only to name a file format ("opens <format> files"). No command, menu, panel, tool, preset, template, style or agent tool takes another product's name, and no text says "like X" or "the way X does it". Describe what the feature does.
- Copyright: never copy another product's help, tooltip, dialog or documentation text (link to it instead); never trace or import vendor icons; never bundle vendor templates, document styles, sample files, structure libraries or fonts. Compatibility layers carry names and signatures only.
- Licences: every new dependency, binary, model, font or data file gets a row in `NOTICE.md` before it is used. GPL stays outside the distributed bundle, AGPL nowhere, LGPL only as a separate program the person installs or downloads, MPL files unedited. CC BY credited, CC BY-SA only unmodified, CC NC and ND never. Data with non-commercial terms never ships.

## Conduct

Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md). Security
problems go through [SECURITY.md](SECURITY.md), never a public issue.
