@echo off
REM Stop local dev MySQL instance for BugTracker
set MYSQLADMIN=C:\Program Files\MySQL\MySQL Server 8.4\bin\mysqladmin.exe
"%MYSQLADMIN%" -h 127.0.0.1 -P 3306 -u root -proot123456 shutdown
