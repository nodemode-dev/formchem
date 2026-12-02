@echo off
setlocal
cd /d "%~dp0.."
if not defined FORMCHEM_PORT set "FORMCHEM_PORT=8220"
start "formchem backend" cmd /k "cd /d %cd%\backend && boot_backend.bat"
start "formchem frontend" cmd /k "cd /d %cd%\frontend && boot_frontend.bat"
echo [formchem] frontend http://localhost:5220 and backend http://127.0.0.1:%FORMCHEM_PORT%
