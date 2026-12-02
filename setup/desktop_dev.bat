@echo off
setlocal
cd /d "%~dp0.."
set "TRIPLE="
if defined FORMCHEM_TARGET ( set "TRIPLE=%FORMCHEM_TARGET%" ) else ( for /f "tokens=2" %%t in ('rustc -vV 2^>nul ^| findstr /b "host:"') do set "TRIPLE=%%t" )
if not defined TRIPLE ( echo [formchem] rustc not found, run formchem.bat install-desktop & exit /b 1 )
if not exist "src-tauri\binaries\formchem-engine-%TRIPLE%.exe" ( call setup\freeze_backend.bat || exit /b 1 )
call frontend\node_modules\.bin\tauri.cmd dev %*
