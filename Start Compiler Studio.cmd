@echo off
cd /d "%~dp0"
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 20 or later, then launch compiler studio again.
  pause
  exit /b 1
)
node server.mjs --open
if errorlevel 1 pause
