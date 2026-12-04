@echo off
cd /d "%~dp0"
set "TMP=%~dp0.tmp"
set "TEMP=%~dp0.tmp"
set "BUN_INSTALL_CACHE_DIR=%~dp0.bun-cache"
if not exist "%~dp0.tmp" mkdir "%~dp0.tmp"
echo Restoring dependency links (first run only) ...
"%~dp0runtime\bun.exe" "%~dp0restore-links.js"
if errorlevel 1 (
  echo.
  echo Failed to restore dependency links. Try extracting with 7-Zip instead.
  pause
  exit /b 1
)
echo.
echo Starting dev server at http://127.0.0.1:5173/
echo Edit files under src\ or packages\ and the page reloads automatically.
echo Close this window (or press Ctrl+C) to stop.
echo.
"%~dp0runtime\bun.exe" "%~dp0node_modules\vite\bin\vite.js" --mode PAGES --host 127.0.0.1 --port 5173 --open
pause
