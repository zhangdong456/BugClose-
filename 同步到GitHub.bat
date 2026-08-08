@echo off
setlocal enabledelayedexpansion
chcp 65001 >nul
title 同步到 GitHub
cd /d "%~dp0"

echo ========================================
echo   正在同步工作区到 GitHub...
echo ========================================
echo.

REM 检查是否有改动
git status --porcelain >nul 2>&1
if errorlevel 1 (
    echo [错误] 当前目录不是 Git 仓库！
    pause
    exit /b 1
)

for /f %%i in ('git status --porcelain') do set HAS_CHANGE=1
if not defined HAS_CHANGE (
    echo 没有检测到任何改动，无需同步。
    echo.
    pause
    exit /b 0
)

echo 检测到以下改动：
git status -s
echo.

REM 提交信息：可手动输入，直接回车则用时间戳
set "MSG="
set /p MSG=请输入提交说明（直接回车使用默认时间戳）：
if "%MSG%"=="" (
    for /f "tokens=2 delims==" %%a in ('wmic os get localdatetime /value ^| find "="') do set "DT=%%a"
    set "MSG=同步更新 !DT:~0,4!-!DT:~4,2!-!DT:~6,2! !DT:~8,2!:!DT:~10,2!"
)

echo.
echo [1/3] git add ...
git add -A

echo [2/3] git commit ...
git commit -m "%MSG%"
if errorlevel 1 (
    echo [提示] 提交失败或没有可提交的内容。
    pause
    exit /b 1
)

echo [3/3] git push ...
git push origin main
if errorlevel 1 (
    echo.
    echo [错误] 推送失败！可能是网络问题或远程有新提交。
    echo 可先尝试执行: git pull --rebase origin main 后重跑本脚本。
    pause
    exit /b 1
)

echo.
echo ========================================
echo   同步完成！提交信息: %MSG%
echo ========================================
pause
