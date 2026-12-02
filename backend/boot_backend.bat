@echo off
setlocal
cd /d "%~dp0"
if not exist venv\Scripts\activate.bat ( echo [formchem] backend venv missing, run formchem.bat install & exit /b 1 )
call venv\Scripts\activate.bat
if not defined FORMCHEM_HOST set "FORMCHEM_HOST=127.0.0.1"
if not defined FORMCHEM_PORT set "FORMCHEM_PORT=8220"
uvicorn app.main:app --reload --host %FORMCHEM_HOST% --port %FORMCHEM_PORT%
