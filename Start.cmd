@echo off
cd /d "%~dp0"
setlocal
if exist "runtime\node.exe" set "PATH=%CD%\runtime;%PATH%"
if "%~1"=="" (node app.mjs ui) else (node app.mjs ui --source "%~1")
if errorlevel 1 pause
