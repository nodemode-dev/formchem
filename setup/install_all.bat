@echo off
setlocal
cd /d "%~dp0.."
echo [formchem] installing backend
pushd backend
call oc_install.bat %* || ( popd & exit /b 1 )
popd
echo [formchem] installing frontend
pushd frontend
call oc_install.bat %* || ( popd & exit /b 1 )
popd
echo [formchem] done. Boot with formchem.bat
