@echo off
cd /d "%~dp0.."
setlocal
if exist "runtime\node.exe" set "PATH=%CD%\runtime;%PATH%"
node fflogs.mjs --interactive --phase 4
if errorlevel 1 pause
