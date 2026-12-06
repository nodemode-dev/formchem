# Running FormChem while developing it

The commands a change needs, from the repository root.

```text
./formchem install                  backend venv (backend/venv) and frontend packages
./formchem                          engine 127.0.0.1:8220 and Vite on 5220 together
./formchem backend | frontend       one side
./formchem serve                    built frontend served by the engine (FORMCHEM_DIST)
./formchem doctor                   toolchain, installs and ports
./formchem convert IN OUT           the conversion command line (also batch, descriptors, render; docs/CLI.md)
./formchem agents sync --check      tools reference, skills mirror and agents/manifest.json in step
./formchem counts --check           the README size line in step with the code
cd frontend && npx tsc --noEmit     type-check
backend/venv/bin/python -m compileall -q backend/app setup
```

Scratch engines: `FORMCHEM_PORT=[port] FORMCHEM_DATA_DIR=[scratch]/data venv/bin/python -m uvicorn app.main:app --port [port]` from `backend/`; never point a check at `~/formchem`, the person's data folder.

On a shared machine, run heavy steps (type-check, build, browser checks) one at a time under a shared lock, and start a server outside that lock so it does not inherit it: a server started inside the lock holds it until it stops.
