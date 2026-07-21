@echo off
REM Stop BugTracker API server by listening port
set PORT_TO_CHECK=%1
if "%PORT_TO_CHECK%"=="" set PORT_TO_CHECK=8080
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":%PORT_TO_CHECK% " ^| findstr "LISTENING"') do (
  echo killing PID %%a on port %PORT_TO_CHECK%
  taskkill /F /PID %%a
)
