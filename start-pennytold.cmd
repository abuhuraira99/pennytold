@echo off
cd /d "%~dp0"
echo Starting Pennytold. The first time takes about a minute.
if not exist node_modules call npm.cmd install
call npm.cmd run build
start "" cmd /c "timeout /t 4 >nul & start http://localhost:5402/"
call npm.cmd run preview
pause
