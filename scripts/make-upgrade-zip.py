# -*- coding: utf-8 -*-
"""按云服务器目录结构打包 v12 → v13 增量升级。"""
import os
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "BugClose-升级包-2026-12-24-v13.zip")

# 仅列出本轮修改。前端构建产物另行整体打包。
FILES = [
    r"server\src\middleware\auth.js",
    r"server\src\routes\issues.js",
    r"server\scripts\test-api.js",
    r"client\src\api\index.js",
    r"client\src\components\issue\IssueDrawer.vue",
    r"client\src\utils\format.js",
    r"docs\API.md",
    r"docs\功能测试报告.md",
]

NODE_MODULES_DIRS = []

README = r"""BugClose 缺陷管理平台
v13 增量升级包（2026-12-24）

【适用范围】
适用于已经安装 v12 的 Windows 服务器。默认目录为 D:\bugtracker。
请一起更新后端和 client\dist，确保网页按钮与后端权限一致。
本次不新增依赖，不需要 npm install、建表、迁移或批量修复工单。
包中不含 .env、uploads、数据库文件和数据库脚本。
server\scripts\test-api.js 仅供隔离测试使用，请勿在生产环境运行。

【升级步骤】
1. 在维护时段暂停写入，用管理员命令提示符停止应用服务。
   D:\bugtracker\nssm.exe stop BugTrackerApp
   D:\bugtracker\nssm.exe status BugTrackerApp
   确认服务已停止，保持 MySQL 运行。
2. 按现有备份流程备份数据库和 server\uploads，并备份现有 server\src、
   server\scripts、server\.env、client\dist、client\src 和 docs（如有）。
   确认备份可用后再继续，备份请放在部署目录之外。
3. 将本包解压至临时目录，保持目录层次，将同名文件覆盖到 D:\bugtracker\。
   例如 issues.js 应位于 D:\bugtracker\server\src\routes\issues.js。
   保留原有配置、依赖、附件和数据库，勿用空目录替换整个项目。
4. 启动并检查应用服务和日志。
   D:\bugtracker\nssm.exe start BugTrackerApp
   D:\bugtracker\nssm.exe status BugTrackerApp
   确认 SERVICE_RUNNING，检查 server\server.log 并访问登录页。
5. 通知用户用 Ctrl+F5 强制刷新，避免旧页面仍提交整张表单。

【验证方法】
建议用测试工单验证流程，已有业务单仅做查看核对。
1. A 开单给 B。B 完成后自动回到 A 待审核。A 手动转交 C，
   C 可开始、暂停或直接完成。完成后 A 还可以再次转给 B 或 C。
2. 待审核、已解决的单子手动转交后恢复「未解决 / 未开始」。
   进行中的单子重复选择当前处理人时保留进度。
3. 已关闭的单子可由开单人或管理员选择「转交并重开」，也可单独「重新开启」。
   转交时目标必须是项目成员，确认后接收人可在「我的待办」中处理。
4. 所有项目成员可编辑字段、添加和排序图片。多人修改同一字段发生冲突时，
   先复制未保存内容，再重新打开核对。审核、转交、删除仍按各自权限判断。
5. 旧版已转交但卡在待审核或已解决的单子，若最后一次流转记录为手动转交或指派，
   当前处理人可直接在详情开始或完成。查看不会重写历史。日志不足时，
   可由开单人再转交一次给原处理人。已关闭的单子需明确重开。
6. 对照升级前记录检查历史日志、评论、日期、附件及下载。计划和截止日期按原年月日显示。

【回滚】
停止 BugTrackerApp，恢复备份的 v12 应用代码、前端及相关文档，再启动并强制刷新。
此次升级无需数据库回滚。代码回滚时保留当前数据库和附件，避免覆盖升级后产生的新数据。
若业务数据需要单独恢复，请先保留现状并核对期间新增内容。

【包含文件】
server\src\middleware\auth.js
server\src\routes\issues.js
server\scripts\test-api.js
client\dist\（完整构建产物）
client\src\api\index.js
client\src\components\issue\IssueDrawer.vue
client\src\utils\format.js
docs\API.md
docs\功能测试报告.md
升级说明.txt
"""

count = 0
with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as z:
    for rel in FILES:
        src = os.path.join(ROOT, rel)
        assert os.path.isfile(src), f"缺失文件: {src}"
        z.write(src, rel.replace("\\", "/"))
        count += 1
    # 新增依赖目录（本轮为空，保留机制）
    nm_root = os.path.join(ROOT, "server", "node_modules")
    for rel_dir in NODE_MODULES_DIRS:
        src_dir = os.path.join(nm_root, rel_dir)
        assert os.path.isdir(src_dir), f"缺失依赖目录: {src_dir}"
        for dirpath, _, filenames in os.walk(src_dir):
            for fn in filenames:
                full = os.path.join(dirpath, fn)
                arc = os.path.relpath(full, ROOT).replace("\\", "/")
                z.write(full, arc)
                count += 1
    # 前端构建产物整体打包
    dist = os.path.join(ROOT, "client", "dist")
    assert os.path.isfile(os.path.join(dist, "index.html")), "缺少前端构建产物，请先构建 client"
    for dirpath, _, filenames in os.walk(dist):
        for fn in filenames:
            full = os.path.join(dirpath, fn)
            arc = os.path.relpath(full, ROOT).replace("\\", "/")
            z.write(full, arc)
            count += 1
    z.writestr("升级说明.txt", README)
    count += 1

print(f"OK: {OUT}")
print(f"文件数: {count}, 大小: {os.path.getsize(OUT)/1024/1024:.2f} MB")
