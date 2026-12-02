@echo off
setlocal
cd /d "%~dp0"
set "LITE=0"
for %%A in (%*) do if /i "%%~A"=="--lite" set "LITE=1"
set "PY="
python -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 12) else 1)" >nul 2>nul && set "PY=python"
if not defined PY py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 12) else 1)" >nul 2>nul && set "PY=py -3"
if not defined PY ( echo [formchem] Python 3.12 or newer is required & exit /b 1 )
if not exist venv ( %PY% -m venv venv || exit /b 1 )
call venv\Scripts\activate.bat
python -m pip install --upgrade pip || exit /b 1
pip install -r requirements.txt || exit /b 1
if "%LITE%"=="1" exit /b 0
if exist requirements_optional.txt ( pip install -r requirements_optional.txt || echo [formchem] the optional packages did not install; the engine runs without them )
exit /b 0
