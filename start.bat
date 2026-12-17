@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js ist nicht installiert. Bitte von https://nodejs.org installieren.
  pause
  exit /b
)
if not exist node_modules\serialport (
  echo Erster Start: Zusatzpakete werden installiert ...
  call npm install
)
start "" cmd /c "timeout /t 2 >nul & start http://localhost:8080"
node server.js
pause
