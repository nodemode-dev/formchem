@echo off
setlocal
cd /d "%~dp0.."
set "ROOT=%cd%"
if not exist backend\venv\Scripts\activate.bat ( echo [formchem] backend venv missing, run formchem.bat install & exit /b 1 )
call backend\venv\Scripts\activate.bat
python -c "import PyInstaller" >nul 2>nul || ( echo [formchem] PyInstaller missing, run formchem.bat install-desktop & exit /b 1 )
set "TRIPLE="
if defined FORMCHEM_TARGET ( set "TRIPLE=%FORMCHEM_TARGET%" ) else ( for /f "tokens=2" %%t in ('rustc -vV 2^>nul ^| findstr /b "host:"') do set "TRIPLE=%%t" )
if not defined TRIPLE ( echo [formchem] rustc not found, install Rust or set FORMCHEM_TARGET & exit /b 1 )
if not exist frontend\dist\index.html ( call setup\build_frontend.bat || exit /b 1 )
if not exist THIRD-PARTY-NOTICES.txt ( echo [formchem] THIRD-PARTY-NOTICES.txt missing, run python setup\notices.py & exit /b 1 )
set "FONTS="
if exist "%ROOT%\backend\app\fonts" set FONTS=--add-data "%ROOT%\backend\app\fonts;fonts"
set "WINDOWED=--noconsole"
if "%FORMCHEM_ENGINE_WINDOWED%"=="0" set "WINDOWED="
cd backend
if exist build\pyinstaller rmdir /s /q build\pyinstaller
if exist dist-engine rmdir /s /q dist-engine
pyinstaller --noconfirm --clean --onedir --contents-directory formchem-engine-files %WINDOWED% --add-data "%ROOT%\setup\mcp_stdio.py;." --name formchem-engine --distpath dist-engine --workpath build\pyinstaller --specpath build\pyinstaller --add-data "%ROOT%\frontend\dist;frontend_dist" --add-data "%ROOT%\THIRD-PARTY-NOTICES.txt;." --add-data "%ROOT%\backend\app\data\templates;templates" --add-data "%ROOT%\backend\app\data;app\data" --collect-submodules app --collect-submodules uvicorn --collect-all rdkit --collect-all indigo --collect-submodules fontTools %FONTS% "%ROOT%\backend\formchem_engine.py" || exit /b 1
if not exist "%ROOT%\src-tauri\binaries" mkdir "%ROOT%\src-tauri\binaries"
dist-engine\formchem-engine\formchem-engine.exe --selfcheck || exit /b 1
if exist "%ROOT%\src-tauri\binaries\formchem-engine-files" rmdir /s /q "%ROOT%\src-tauri\binaries\formchem-engine-files"
xcopy /e /i /q /y dist-engine\formchem-engine\formchem-engine-files "%ROOT%\src-tauri\binaries\formchem-engine-files" >nul || exit /b 1
copy /y dist-engine\formchem-engine\formchem-engine.exe "%ROOT%\src-tauri\binaries\formchem-engine-%TRIPLE%.exe" >nul || exit /b 1
echo [formchem] sidecar ready: %ROOT%\src-tauri\binaries\formchem-engine-%TRIPLE%.exe
