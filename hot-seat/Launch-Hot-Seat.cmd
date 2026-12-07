@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul || (echo Install Node.js 24 LTS to run Hot Seat. & pause & exit /b 1)
start "" http://localhost:3125
node server.mjs
pause
