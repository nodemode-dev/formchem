@echo off
setlocal
cd /d "%~dp0.."
set "BAD=0"
where cargo >nul 2>nul || ( echo [formchem] problem: Rust is not installed, get it from https://rustup.rs & exit /b 1 )
where rustc >nul 2>nul || ( echo [formchem] problem: rustc is not on PATH, reinstall Rust with rustup & exit /b 1 )
set "RV="
set "CV="
set "HOST="
for /f "tokens=2" %%v in ('rustc -V') do set "RV=%%v"
for /f "tokens=2" %%v in ('cargo -V') do set "CV=%%v"
for /f "tokens=2" %%t in ('rustc -vV ^| findstr /b "host:"') do set "HOST=%%t"
echo [formchem] rustc %RV%, cargo %CV%, host %HOST%
if not "%RV%"=="%CV%" ( echo [formchem] problem: rustc %RV% and cargo %CV% come from different Rust installs, use one rustup toolchain & set "BAD=1" )
if defined RUSTFLAGS echo [formchem] warning: RUSTFLAGS is set, unset it if the desktop build fails
if defined CARGO_BUILD_TARGET echo [formchem] warning: CARGO_BUILD_TARGET is set, unset it if the desktop build fails
if defined CARGO_TARGET_DIR echo [formchem] warning: CARGO_TARGET_DIR is set, unset it if the desktop build fails
set "CLI="
if exist frontend\node_modules\.bin\tauri.cmd for /f "tokens=2" %%v in ('call frontend\node_modules\.bin\tauri.cmd --version 2^>nul') do set "CLI=%%v"
if not defined CLI echo [formchem] warning: could not read the Tauri CLI version, run formchem.bat install
for %%f in (fchem.ico fcdb.ico) do if not exist "src-tauri\icons\documents\%%f" ( echo [formchem] problem: document icon src-tauri\icons\documents\%%f is missing, run python assets\icon_src\build.py & set "BAD=1" )
if not exist src-tauri\windows\hooks.nsh ( echo [formchem] problem: src-tauri\windows\hooks.nsh is missing, the installer needs it for the document icons & set "BAD=1" )
if "%BAD%"=="1" ( echo [formchem] fix the problems above, then run formchem.bat desktop build again & exit /b 1 )
echo [formchem] desktop toolchain looks right
exit /b 0
