@echo off
REM Start local dev MySQL instance for BugTracker (background process mode)
set MYSQLD=C:\Program Files\MySQL\MySQL Server 8.4\bin\mysqld.exe
set DATADIR=C:\work\AIWorkSpace\Kimi\WorkBUG\.mysql-data
netstat -ano | findstr ":3306 " | findstr "LISTENING" >nul
if %errorlevel%==0 (
  echo MySQL already listening on 3306
  exit /b 0
)
REM MySQL 8.4 on Windows: stale undo tablespace files from an unclean shutdown
REM block startup ("Can't create UNDO tablespace ... already exists"). Safe to
REM delete them only when mysqld is NOT running (checked above); they are recreated.
if exist "%DATADIR%\undo_001" del /f "%DATADIR%\undo_001"
if exist "%DATADIR%\undo_002" del /f "%DATADIR%\undo_002"
start "BugTrackerMySQL" /min "%MYSQLD%" --datadir="%DATADIR%" --port=3306
echo mysqld starting...
