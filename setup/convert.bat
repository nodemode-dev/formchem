@echo off
setlocal
if not defined FORMCHEM_CALLER_DIR set "FORMCHEM_CALLER_DIR=%cd%"
cd /d "%~dp0..\backend"
if not exist venv\Scripts\python.exe ( echo [formchem] backend venv missing, run formchem.bat install & exit /b 1 )
venv\Scripts\python.exe -m app.cli %*
exit /b %ERRORLEVEL%
