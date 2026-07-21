@echo off
:: ============================================================
::  删除修复旧的脏数据.bat —— 清理「已完结但工作状态=进行中」的历史脏数据
::  适用：阿里云 Windows Server（BugClose 缺陷管理平台）
::  背景：2026-07-19 修复规则 —— 任务进入 待审核/已解决/已关闭 后，
::        workStatus 绝不能为"进行中"。代码已修复，本脚本只清理
::        修复之前产生的旧数据，执行一次即可（可重复执行，无副作用）。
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
echo  第 1 步：查看受影响的脏数据（可能为 0 行）
echo ============================================
%MYSQL% --default-character-set=gbk -u root -p bugtracker -e "SELECT id, project_id, seq, title, status, work_status FROM issues WHERE status IN ('待审核','已解决','已关闭') AND work_status='进行中';"
if %errorlevel% neq 0 (
  echo.
  echo [错误] 连接数据库失败，请检查密码或 MySQL 服务是否已启动。
  pause
  exit /b 1
)

echo.
echo ============================================
echo  第 2 步：执行清理（workStatus 强制回「未开始」）
echo ============================================
%MYSQL% --default-character-set=gbk -u root -p bugtracker -e "UPDATE issues SET work_status='未开始' WHERE status IN ('待审核','已解决','已关闭') AND work_status='进行中'; SELECT ROW_COUNT() AS 已修复行数;"
if %errorlevel% neq 0 (
  echo.
  echo [错误] 清理执行失败。
  pause
  exit /b 1
)

echo.
echo ============================================
echo  清理完成！如上面 SELECT 结果为 0 行，说明本就没有脏数据。
echo ============================================
pause
