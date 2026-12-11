@echo off
setlocal
cd /d "%~dp0" || goto failed

where.exe npm.cmd >nul 2>&1
if errorlevel 1 (
    echo Node.js and npm are required to host the game.
    goto failed
)
if not exist "node_modules\vite\bin\vite.js" (
    call npm.cmd ci
    if errorlevel 1 goto failed
)

echo Keep this window open while hosting a room.
echo Share the Network address shown below with your opponent.
call npm.cmd run lan
if not errorlevel 1 exit /b 0

:failed
echo Xiangqi 3D LAN could not start. See the message above.
pause
exit /b 1
