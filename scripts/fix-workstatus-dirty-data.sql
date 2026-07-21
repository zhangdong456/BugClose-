-- Bug 修复配套数据清理（2026-07-19）：
-- 「任务已解决/已完成后 workStatus 绝不能为进行中」
-- 代码已修复（complete/review/close 强制回未开始 + Issue beforeSave 兜底），
-- 本脚本仅用于清理修复前可能产生的存量脏数据。在云服务器上部署新代码后执行一次即可。
-- 注意：中文 Windows 控制台（GBK）请用 gbk 连接执行；UTF-8 终端则用 utf8mb4，例如：
--   mysql --default-character-set=gbk -uroot -p bugtracker < fix-workstatus-dirty-data.sql
-- 也可以直接双击 scripts\云服务器\删除修复旧的脏数据.bat（交互式执行同样逻辑）。

-- 1) 先查看受影响数据（可选）
SELECT id, project_id, seq, title, status, work_status
FROM issues
WHERE status IN ('待审核', '已解决', '已关闭') AND work_status = '进行中';

-- 2) 清理：已完结（待审核/已解决/已关闭）的任务，workStatus 一律回「未开始」
UPDATE issues
SET work_status = '未开始'
WHERE status IN ('待审核', '已解决', '已关闭') AND work_status = '进行中';
