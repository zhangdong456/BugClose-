@echo off
REM Start BugTracker API server (background process mode)
set PORT_TO_CHECK=%1
if "%PORT_TO_CHECK%"=="" set PORT_TO_CHECK=8080
netstat -ano | findstr ":%PORT_TO_CHECK% " | findstr "LISTENING" >nul
if %errorlevel%==0 (
  echo API server already listening on %PORT_TO_CHECK%
  exit /b 0
)
cd /d C:\work\AIWorkSpace\Kimi\WorkBUG\server
if "%PORT_TO_CHECK%"=="8080" (
  start "BugTrackerAPI" /min cmd /c "node src\index.js > server.log 2>&1"
) else (
  start "BugTrackerAPI%PORT_TO_CHECK%" /min cmd /c "node src\index.js --port %PORT_TO_CHECK% > server-%PORT_TO_CHECK%.log 2>&1"
)
echo API server starting on %PORT_TO_CHECK%...
