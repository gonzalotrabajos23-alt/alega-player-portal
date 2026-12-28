@echo off
title Alega Player - Prueba local
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 goto usepy
where python >nul 2>nul
if %errorlevel%==0 goto usepython
echo No encuentro Python en este ordenador.
echo Necesitamos Python para abrir el cargador local.
echo Puedes instalarlo desde https://www.python.org/downloads/windows/
pause
exit /b 1
:usepy
start "" "http://localhost:8000/integracion/cargar-ordenador-central.html"
py -m http.server 8000
goto end
:usepython
start "" "http://localhost:8000/integracion/cargar-ordenador-central.html"
python -m http.server 8000
:end
pause
