@echo off
title Alega Player - Prueba local
cd /d "%~dp0"
where powershell.exe >nul 2>nul
if errorlevel 1 (
  echo No encuentro Windows PowerShell.
  echo Avisa para preparar otra alternativa.
  pause
  exit /b 1
)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0SERVIDOR-LOCAL.ps1"
pause
