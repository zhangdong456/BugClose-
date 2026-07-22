@echo off
:: ============================================================
::  迁移-v6附件压缩标记字段.bat —— attachments 表加 compressed 列
::  适用：阿里云 Windows Server（BugClose 缺陷管理平台）
::  背景：2026-07-22 起新增「超 2 个月任务的图片自动压缩一半」
::        功能，需要在 attachments 表增加 compressed 标记列，
::        避免重复压缩。执行一次即可（列已存在时会报错，属正常，
::        说明之前已经执行过）。
::  重要：请在覆盖 v6 升级包后、重启后端服务【之前】执行！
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
echo  执行迁移：attachments 表增加 compressed 列
echo ============================================
%MYSQL% --default-character-set=gbk -u root -p bugtracker -e "ALTER TABLE attachments ADD COLUMN compressed TINYINT(1) NOT NULL DEFAULT 0; SHOW COLUMNS FROM attachments LIKE 'compressed';"
if %errorlevel% neq 0 (
  echo.
  echo [提示] 如果上方错误信息是 Duplicate column name 'compressed'，
  echo        说明该列已存在（之前执行过本脚本），可以忽略，直接重启服务。
  echo        如果是其他错误（如连接失败），请检查密码或 MySQL 服务。
  pause
  exit /b 1
)

echo.
echo ============================================
echo  迁移完成！现在可以重启后端服务了。
echo ============================================
pause
