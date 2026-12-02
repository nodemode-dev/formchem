@echo off
setlocal
cd /d "%~dp0.."
set "FC_NEXT="
for %%A in (%*) do call :scan "%%~A"
call setup\build_frontend.bat || exit /b 1
call setup\freeze_backend.bat || exit /b 1
if not exist src-tauri\icons\icon.ico call frontend\node_modules\.bin\tauri.cmd icon assets\formchem_icon.png
call frontend\node_modules\.bin\tauri.cmd build %* %FORMCHEM_TAURI_ARGS% || exit /b 1
echo [formchem] bundles are in src-tauri\target\release\bundle
exit /b 0
:scan
if defined FC_NEXT ( set "FORMCHEM_TARGET=%~1" & set "FC_NEXT=" & exit /b 0 )
if /i "%~1"=="--target" set "FC_NEXT=1"
exit /b 0
