@echo off
cd /d "%~dp0"
set "TMP=%~dp0.tmp"
set "TEMP=%~dp0.tmp"
set "BUN_INSTALL_CACHE_DIR=%~dp0.bun-cache"
if not exist "%~dp0.tmp" mkdir "%~dp0.tmp"
"%~dp0runtime\bun.exe" "%~dp0restore-links.js"
echo.
echo Rebuilding static site into dist\pages ...
"%~dp0runtime\bun.exe" run build:PAGES
echo.
echo Done. Output is in dist\pages
pause
