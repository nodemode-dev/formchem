@echo off
setlocal
set "FORMCHEM_CALLER_DIR=%cd%"
cd /d "%~dp0"
set "CMD=%~1"
set "ARG=%~2"
set "REST="
set "REST2="
set "SEEN=0"
:collect
shift
if "%~1"=="" goto :dispatch
set REST=%REST% %1
if "%SEEN%"=="1" set REST2=%REST2% %1
set "SEEN=1"
goto :collect
:dispatch
if "%CMD%"=="" set "CMD=boot"
if /i not "%CMD% %ARG%"=="run mcp" goto :command
set "CMD=mcp"
set REST=%REST2%
:command
if /i "%CMD%"=="boot" ( call setup\boot_all.bat %REST% & goto :eof )
if /i "%CMD%"=="dev" ( call setup\boot_all.bat %REST% & goto :eof )
if /i "%CMD%"=="install" ( call setup\install_all.bat %REST% & goto :eof )
if /i "%CMD%"=="install-desktop" ( call setup\install_desktop.bat %REST% & goto :eof )
if /i "%CMD%"=="backend" ( call setup\boot_backend.bat %REST% & goto :eof )
if /i "%CMD%"=="frontend" ( call setup\boot_frontend.bat %REST% & goto :eof )
if /i "%CMD%"=="build" ( call setup\build_frontend.bat %REST% & goto :eof )
if /i "%CMD%"=="serve" ( call setup\serve.bat %REST% & goto :eof )
if /i "%CMD%"=="freeze" ( call setup\freeze_backend.bat %REST% & goto :eof )
if /i "%CMD%"=="desktop" (
  if "%ARG%"=="" ( call setup\desktop_dev.bat & goto :eof )
  if /i "%ARG%"=="dev" ( call setup\desktop_dev.bat %REST2% & goto :eof )
  if /i "%ARG%"=="build" ( call setup\desktop_build.bat %REST2% & goto :eof )
  if /i "%ARG%"=="check" ( call setup\desktop_check.bat %REST2% & goto :eof )
  call :usage
  exit /b 2
)
if /i "%CMD%"=="doctor" ( call setup\doctor.bat %REST% & goto :eof )
if /i "%CMD%"=="counts" ( call setup\counts.bat %REST% & goto :eof )
if /i "%CMD%"=="claude" ( python setup\claude_launch.py %REST% & goto :eof )
if "%CMD%"=="convert" ( call setup\convert.bat %* & goto :eof )
if "%CMD%"=="batch" ( call setup\convert.bat %* & goto :eof )
if "%CMD%"=="descriptors" ( call setup\convert.bat %* & goto :eof )
if "%CMD%"=="render" ( call setup\convert.bat %* & goto :eof )
if "%CMD%"=="db" ( call setup\convert.bat %* & goto :eof )
if "%CMD%"=="edit-live" ( call setup\convert.bat %* & goto :eof )
if /i "%CMD%"=="cli" ( python setup\catalogue.py %REST% & goto :eof )
if /i "%CMD%"=="i18n" ( python setup\i18n_tool.py %REST% & goto :eof )
if /i "%CMD%"=="mcp" if "%REST%"==" --check" ( backend\venv\Scripts\python.exe backend\formchem_engine.py run mcp --check & goto :eof )
if /i "%CMD%"=="mcp" ( python setup\mcp_stdio.py %REST% & goto :eof )
if /i "%CMD%"=="agents" ( python setup\agents.py %REST% & goto :eof )
if /i "%CMD%"=="clean" ( call setup\clean.bat %REST% & goto :eof )
if /i "%CMD%"=="help" ( call :usage & exit /b 0 )
if /i "%CMD%"=="-h" ( call :usage & exit /b 0 )
if /i "%CMD%"=="--help" ( call :usage & exit /b 0 )
echo [formchem] unknown command: %CMD%
echo.
call :usage
exit /b 2
:usage
set "VER="
for /f "tokens=2 delims='" %%v in ('findstr /b /c:"export const VERSION" frontend\src\version.ts 2^>nul') do set "VER=%%v"
echo formchem %VER%, chemical structure drawing suite
echo.
echo usage: formchem.bat [command] [options]
echo.
echo   (none) ^| boot ^| dev  boot backend (8220) and frontend (5220) together
echo   install [--lite]    install backend and frontend (--lite skips the engine's optional packages)
echo   install-desktop     install PyInstaller and check the Rust and Tauri toolchain
echo   backend             boot the backend only
echo   frontend            boot the frontend only
echo   build               production build of the frontend into frontend\dist
echo   serve               serve the built frontend from the backend on 127.0.0.1:8220
echo   freeze              freeze the backend into the Tauri sidecar binary formchem-engine
echo   desktop dev^|build^|check  run, bundle (takes --config FILE) or check the toolchain for the desktop app
echo   doctor              check the toolchain, installs and ports
echo   counts [--check]    the README's code sizes (--check: exit 1 if README.md has drifted)
echo   claude [args]       Claude Code in this terminal with FormChem's MCP tools attached
echo   convert IN OUT [--from FMT] [--to FMT] [--standardise [STEPS]] [--errors FILE] [--jobs N]
echo                       convert a structure file (SD, SMILES, CXSMILES, InChI, molfile, RXN, CML, CDXML, CDX, .fchem) without the window;
echo                       --formats lists the formats, --steps the standardise steps (cleanup, normalise, salts, largest, reionise,
echo                       neutralise, tautomer, isotopes, stereo, strip_h; the default set without a list)
echo   batch DIR --to FMT [--out DIR] [--jobs N] [--standardise [STEPS]] [--recursive]
echo                       convert every structure file in a folder (default DIR\converted, with formchem-batch-report.csv)
echo   descriptors IN --csv OUT [--props LIST]  calculated properties of every record as CSV (--list for the columns and methods)
echo   render IN --out DIR [--format svg^|png] [--size W[xH]]  one image per record in the journal style (PNG at 300 dpi)
echo                       failed records never stop a run: they are listed, or written to --errors FILE; exit 1 when nothing was written
echo   db create^|info^|import^|search^|export  structure databases (.fcdb) without the window (formchem db --help)
echo   edit-live ID ^| --object FILE [--from APP]  open a live structure from the shared library for editing (FormChem must be running)
echo   cli list^|describe^|run^|batch  the window's command catalogue from a terminal (the window must be open)
echo   i18n check^|scan^|export^|import  the translations: check for gaps, find new strings, or a language as CSV for a native reviewer and back
echo   run mcp [--check]   FormChem over MCP's stdio transport, for Claude Desktop and other MCP clients (mcp alone works too; --check prints one line: the app, its version and how many tools it lists)
echo   agents install^|sync^|token  set up Claude Code, Codex, Cursor and Antigravity to draw with FormChem (install), refresh the skills (sync), or print the HTTP MCP token (token)
echo   clean [--all]       remove build output (--all also venv and node_modules)
echo   help                this text
exit /b 0
