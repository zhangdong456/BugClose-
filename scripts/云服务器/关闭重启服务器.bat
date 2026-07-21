@echo off
:: ============================================================
::  关闭重启服务器.bat —— 重启 BugTracker 后端服务（BugTrackerApp）
::  适用：阿里云 Windows Server（BugClose 缺陷管理平台）
::  场景：同步了新代码 / 修改了 .env 配置 / 服务异常时，双击重启。
::  说明：后端是用 NSSM 注册的 Windows 服务（服务名 BugTrackerApp），
::        本脚本会自动请求管理员权限，重启后显示服务状态。
:: ============================================================

:: 自动提权
net session >nul 2>&1
if %errorlevel% neq 0 (
  echo 需要管理员权限，正在请求提权...
  powershell -Command "Start-Process '%~f0' -Verb RunAs"
  exit /b
)

set NSSM=D:\bugtracker\nssm.exe
set SVC=BugTrackerApp

if not exist %NSSM% (
  echo [错误] 找不到 NSSM：%NSSM%
  echo 请确认 NSSM 放置路径，或修改本脚本中的 NSSM 变量。
  pause
  exit /b 1
)

sc query %SVC% >nul 2>&1
if %errorlevel% neq 0 (
  echo [错误] 找不到 Windows 服务 %SVC%，尚未用 NSSM 注册。
  echo 请先按《阿里云Windows部署指南》第 7 节注册服务。
  pause
  exit /b 1
)

echo ============================================
echo  正在重启后端服务：%SVC%
echo ============================================
echo.
echo [1/3] 停止 %SVC% ...
%NSSM% stop %SVC%
echo 等待进程完全退出 ...
timeout /t 3 /nobreak >nul

echo.
echo [2/3] 启动 %SVC% ...
%NSSM% start %SVC%
timeout /t 3 /nobreak >nul

echo.
echo [3/3] 当前服务状态：
%NSSM% status %SVC%

echo.
echo ============================================
echo  若状态为 SERVICE_RUNNING 即重启成功。
echo  应用日志：D:\bugtracker\server\service.log
echo ============================================
pause
