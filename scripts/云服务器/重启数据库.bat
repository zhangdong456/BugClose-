@echo off
:: ============================================================
::  重启数据库.bat —— 重启云服务器上的 MySQL 服务
::  适用：阿里云 Windows Server（BugClose 缺陷管理平台）
::  说明：MySQL 在安装时已注册为 Windows 服务（默认名 MySQL84）。
::        本脚本会自动请求管理员权限，双击即用。
:: ============================================================

:: 自动提权（net stop/start 需要管理员）
net session >nul 2>&1
if %errorlevel% neq 0 (
  echo 需要管理员权限，正在请求提权...
  powershell -Command "Start-Process '%~f0' -Verb RunAs"
  exit /b
)

:: 自动识别服务名（MySQL84 / MySQL80 / MySQL）
set SVC=MySQL84
sc query MySQL84 >nul 2>&1 || set SVC=MySQL80
sc query %SVC%   >nul 2>&1 || set SVC=MySQL
sc query %SVC%   >nul 2>&1 || (
  echo [错误] 找不到 MySQL 服务（尝试过 MySQL84 / MySQL80 / MySQL）。
  echo 请打开"服务"管理器确认实际的 MySQL 服务名，再修改本脚本。
  pause
  exit /b 1
)

echo ============================================
echo  正在重启 MySQL 服务：%SVC%
echo ============================================
echo.
echo [1/2] 停止 %SVC% ...
net stop %SVC%
if %errorlevel% neq 0 (
  echo [错误] 停止失败，请打开"服务"管理器手动检查。
  pause
  exit /b 1
)
echo.
echo [2/2] 启动 %SVC% ...
net start %SVC%
if %errorlevel% neq 0 (
  echo [错误] 启动失败，请查看 MySQL 数据目录下的 .err 日志。
  pause
  exit /b 1
)

echo.
echo ============================================
echo  MySQL 服务 %SVC% 已成功重启！
echo ============================================
pause
