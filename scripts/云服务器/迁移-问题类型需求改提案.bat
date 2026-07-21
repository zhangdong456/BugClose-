@echo off
:: ============================================================
::  迁移-问题类型需求改提案.bat —— 问题类型「需求」更名「提案」
::  适用：阿里云 Windows Server（BugClose 缺陷管理平台）
::  背景：2026-07-21 起问题类型枚举由 缺陷/任务/需求 改为
::        缺陷/任务/提案。本脚本完成数据库枚举变更与存量数据
::        改名，执行一次即可（可重复执行，无副作用）。
::  重要：请在覆盖 v5 升级包后、重启后端服务【之前】执行！
::  说明：运行时会提示输入 MySQL root 密码（部署时设置的那个）。
:: ============================================================

set MYSQL="C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe"
if not exist %MYSQL% (
  echo [错误] 找不到 MySQL 客户端：%MYSQL%
  echo 请确认 MySQL 安装路径，或修改本脚本中的 MYSQL 变量。
  pause
  exit /b 1
)

echo ============================================
echo  执行迁移：扩枚举 - 数据改名 - 收枚举
echo  （前后各显示一次计数，便于核对）
echo ============================================
%MYSQL% --default-character-set=gbk -u root -p bugtracker -e "SELECT COUNT(*) AS 迁移前_需求类型数 FROM issues WHERE type='需求'; ALTER TABLE issues MODIFY COLUMN type ENUM('缺陷','任务','需求','提案') NOT NULL; UPDATE issues SET type='提案' WHERE type='需求'; ALTER TABLE issues MODIFY COLUMN type ENUM('缺陷','任务','提案') NOT NULL; SELECT COUNT(*) AS 迁移后_提案类型数 FROM issues WHERE type='提案';"
if %errorlevel% neq 0 (
  echo.
  echo [错误] 迁移执行失败，请检查密码或 MySQL 服务是否已启动。
  pause
  exit /b 1
)

echo.
echo ============================================
echo  迁移完成！现在可以重启后端服务了。
echo ============================================
pause
