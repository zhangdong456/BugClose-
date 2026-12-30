@echo off
setlocal DisableDelayedExpansion
node.exe "%~dp0scripts\github-deploy\publisher.cjs" menu
set "result=%errorlevel%"
pause
exit /b %result%
