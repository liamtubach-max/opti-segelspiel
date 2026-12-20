@echo off
cd /d "%~dp0"
rem Mitgeliefertes Node.js (Windows-Download) hat Vorrang, sonst das installierte
set "NODE=node"
if exist "%~dp0node\node.exe" set "NODE=%~dp0node\node.exe"
if "%NODE%"=="node" (
  where node >nul 2>nul
  if errorlevel 1 (
    echo Node.js ist nicht installiert. Bitte von https://nodejs.org installieren
    echo oder den Windows-Download von https://liamtubach-max.github.io/opti-segelspiel nehmen.
    pause
    exit /b
  )
)
if not exist node_modules\serialport (
  echo Erster Start: Zusatzpakete werden installiert ...
  call npm install
)
start "" cmd /c "timeout /t 2 >nul & start http://localhost:8080"
"%NODE%" server.js
pause
