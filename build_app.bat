@echo off
setlocal EnableExtensions EnableDelayedExpansion
set "CALLER=%FORMCHEM_CALLER_DIR%"
if not defined CALLER set "CALLER=%cd%"
cd /d "%~dp0"
set "ROOT=%cd%"
set "LOG=%ROOT%\build_app.log"
set "STEPFILE=%TEMP%\formchem_build_step_%RANDOM%.cmd"
set "OPEN=0"
set "DEBUG=0"
set "CLEAN=0"
set "REINSTALL=0"
set "YES=0"
set "BUNDLES="
set "TARGET="
set "TARGS="

:parse
if "%~1"=="" goto :start
if /i "%~1"=="--open" ( set "OPEN=1" & shift & goto :parse )
if /i "%~1"=="--debug" ( set "DEBUG=1" & shift & goto :parse )
if /i "%~1"=="--clean" ( set "CLEAN=1" & shift & goto :parse )
if /i "%~1"=="--reinstall" ( set "REINSTALL=1" & shift & goto :parse )
if /i "%~1"=="--yes" ( set "YES=1" & shift & goto :parse )
if /i "%~1"=="-y" ( set "YES=1" & shift & goto :parse )
if /i "%~1"=="--bundles" (
  if "%~2"=="" ( echo --bundles needs a value & call :usage & exit /b 2 )
  set "BUNDLES=%~2"
  shift & shift & goto :parse
)
if /i "%~1"=="--target" (
  if "%~2"=="" ( echo --target needs a value & call :usage & exit /b 2 )
  set "TARGET=%~2"
  shift & shift & goto :parse
)
if /i "%~1"=="--config" (
  if "%~2"=="" ( echo --config needs a value & call :usage & exit /b 2 )
  set "CFG=%~2"
  if exist "%CALLER%\%~2" set "CFG=%CALLER%\%~2"
  set TARGS=!TARGS! --config "!CFG!"
  shift & shift & goto :parse
)
if /i "%~1"=="--help" ( call :usage & exit /b 0 )
if /i "%~1"=="-h" ( call :usage & exit /b 0 )
echo unknown option: %~1
echo.
call :usage
exit /b 2

:start
if defined BUNDLES set TARGS=!TARGS! --bundles !BUNDLES!
if defined TARGET set TARGS=!TARGS! --target !TARGET!
if "%DEBUG%"=="1" set TARGS=!TARGS! --debug
if exist "%LOG%" del /q "%LOG%"
set "TEE=0"
where powershell >nul 2>nul && set "TEE=1"

echo.
echo [formchem] == checking the tools
where python >nul 2>nul || ( echo [formchem] Python 3.12 or newer is needed: https://www.python.org/downloads/ & exit /b 1 )
python -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 12) else 1)" || ( echo [formchem] Python 3.12 or newer is needed: https://www.python.org/downloads/ & exit /b 1 )
where node >nul 2>nul || ( echo [formchem] Node 20.19 or newer is needed: https://nodejs.org & exit /b 1 )
node -e "const [a, b] = process.versions.node.split('.').map(Number); process.exit(a > 20 || (a === 20 && b >= 19) ? 0 : 1)" || ( echo [formchem] Node 20.19 or newer is needed: https://nodejs.org & exit /b 1 )
if exist "%USERPROFILE%\.cargo\bin\cargo.exe" set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"
where cargo >nul 2>nul || call :rust || exit /b 1
if not exist THIRD-PARTY-NOTICES.txt ( echo [formchem] THIRD-PARTY-NOTICES.txt is missing, run python setup\notices.py after formchem.bat install & exit /b 1 )

if "%CLEAN%"=="1" (
  echo [formchem] removing earlier build output
  for %%p in (src-tauri\target frontend\dist backend\build backend\dist-engine) do if exist %%p rmdir /s /q %%p
  del /q src-tauri\binaries\formchem-engine-* 2>nul
)
if "%REINSTALL%"=="1" (
  echo [formchem] removing the installed packages so they install again
  for %%p in (backend\venv frontend\node_modules) do if exist %%p rmdir /s /q %%p
)

set "FC_CMD=call setup\install_all.bat"
call :step "installing the engine and the window" || goto :failed
set "FC_CMD=call setup\install_desktop.bat"
call :step "installing the desktop packages and checking the Tauri toolchain" || goto :failed
echo [formchem] the first build compiles several hundred Rust crates
set "FC_CMD=call setup\desktop_build.bat!TARGS!"
call :step "building the window, freezing the engine and building the desktop app" || goto :failed

set "OUT=src-tauri\target\release\bundle"
if defined TARGET set "OUT=src-tauri\target\%TARGET%\release\bundle"
if "%DEBUG%"=="1" ( set "OUT=src-tauri\target\debug\bundle" & if defined TARGET set "OUT=src-tauri\target\%TARGET%\debug\bundle" )
echo.
echo [formchem] done. The installers are in %OUT% (msi and nsis)
echo [formchem] the whole log is in %LOG%
if "%OPEN%"=="1" start "" "%OUT%"
exit /b 0

:step
echo.
echo [formchem] == %~1
set "FC_TITLE=%~1"
> "%STEPFILE%" echo @!FC_CMD! 2^>^&1
if "%TEE%"=="1" (
  powershell -NoProfile -ExecutionPolicy Bypass -Command "Add-Content -Path $env:LOG -Value ('[formchem] == ' + $env:FC_TITLE); & cmd /d /c $env:STEPFILE | Tee-Object -FilePath $env:LOG -Append; exit $LASTEXITCODE"
) else (
  call "%STEPFILE%"
)
set "RC=!errorlevel!"
del /q "%STEPFILE%" 2>nul
exit /b !RC!

:rust
if not "%YES%"=="1" ( echo [formchem] Rust is needed: https://rustup.rs, or run build_app.bat --yes to install it with winget & exit /b 1 )
where winget >nul 2>nul || ( echo [formchem] Rust is needed and winget is not available: install it from https://rustup.rs & exit /b 1 )
echo [formchem] installing Rust with rustup through winget
winget install --id Rustlang.Rustup -e --accept-source-agreements --accept-package-agreements || exit /b 1
set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"
where cargo >nul 2>nul || ( echo [formchem] Rust installed; open a new terminal and run build_app.bat again & exit /b 1 )
exit /b 0

:failed
echo.
echo [formchem] the build stopped at the step above; fix what it says and run build_app.bat again
echo [formchem] the whole log is in %LOG%
exit /b 1

:usage
echo build_app.bat [options]   build FormChem's desktop app on Windows, start to finish
echo   --debug             debug build (faster to compile, larger, unoptimised)
echo   --bundles LIST      bundle types, comma separated (default: msi,nsis)
echo   --config FILE       extra Tauri config merged into tauri.conf.json (may be given more than once)
echo   --target TRIPLE     Rust target to build for (default: this machine)
echo   --clean             remove earlier build output first
echo   --reinstall         remove and reinstall the Python and npm packages
echo   --yes               install Rust with winget without asking
echo   --open              open the folder with the installers when the build is done
echo Everything the steps print is also written to build_app.log.
exit /b 0
