@echo off
setlocal
cd /d "%~dp0" || goto failed

set "XQ_LAUNCH_URL=http://127.0.0.1:5173/"
echo Opening Xiangqi 3D at %XQ_LAUNCH_URL%
powershell.exe -NoProfile -Command "try { $page = Invoke-WebRequest -Uri $env:XQ_LAUNCH_URL -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop; if ($page.Content.Contains('Xiangqi 3D')) { exit 0 } } catch {}; exit 1"
if not errorlevel 1 (
    if /i not "%BROWSER%"=="none" start "" "%XQ_LAUNCH_URL%"
    exit /b 0
)

where.exe npm.cmd >nul 2>&1
if errorlevel 1 (
    echo Node.js and npm are required. Install Node.js, then reopen this launcher.
    goto failed
)

if not exist "node_modules\vite\bin\vite.js" (
    echo Installing project dependencies...
    call npm.cmd ci
    if errorlevel 1 goto failed
)

call npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort --open
if not errorlevel 1 exit /b 0

:failed
echo Xiangqi 3D could not start. See the message above.
pause
exit /b 1
