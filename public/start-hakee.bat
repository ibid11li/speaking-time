@echo off
title Speaking Time server
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js is not installed on this computer.
  echo  The download page will open now. Install the LTS version,
  echo  then double-click this file again.
  start "" https://nodejs.org/en/download
  echo.
  pause
  exit /b
)
if not exist node_modules (
  echo  First time setup: installing... please wait.
  call npm install
)
echo.
echo  Speaking Time is starting. Do NOT close this window while you use the site.
echo  To stop the site: close this window.
echo.
start "" cmd /c "timeout /t 3 >nul & start http://localhost:3000"
node server.js
pause
