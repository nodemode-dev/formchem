@echo off
setlocal
cd /d "%~dp0.."
if not exist frontend\dist\index.html ( call setup\build_frontend.bat || exit /b 1 )
set "FORMCHEM_DIST=%cd%\frontend\dist"
cd backend
if not exist venv\Scripts\activate.bat ( echo [formchem] backend venv missing, run formchem.bat install & exit /b 1 )
call venv\Scripts\activate.bat
if not defined FORMCHEM_HOST set "FORMCHEM_HOST=127.0.0.1"
if not defined FORMCHEM_PORT set "FORMCHEM_PORT=8220"
echo [formchem] serving http://%FORMCHEM_HOST%:%FORMCHEM_PORT%
uvicorn app.main:app --host %FORMCHEM_HOST% --port %FORMCHEM_PORT%
