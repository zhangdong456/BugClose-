# -*- coding: utf-8 -*-
"""按云服务器目录结构打包本次升级内容（2026-10-17 v11，仅含本轮改动）。"""
import os
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "BugClose-升级包-2026-10-17-v11.zip")

# 本轮改动文件（相对 ROOT 的路径 → zip 内路径相同，解压可直接覆盖 D:\bugtracker）
FILES = [
    # 后端：操作日志倒序、创建者/管理员重新开启已关闭任务
    r"server\src\routes\issues.js",
    r"server\scripts\test-api.js",
    # 前端源码（dist 另行整体打包）
    r"client\src\api\index.js",
    r"client\src\components\issue\IssueDrawer.vue",
    # 文档
    r"docs\API.md",
    r"docs\功能测试报告.md",
]

# 本轮无新增 npm 依赖，不打 node_modules
NODE_MODULES_DIRS = []

README = """============================================================
 BugClose 缺陷管理平台 · 升级包 v11（2026-10-17，仅含本轮改动）
============================================================

【本次升级内容】
1. 操作日志倒序显示：最新修改记录始终在最上方。
2. 已关闭任务新增「重新开启」按钮，仅创建者和管理员可以操作。
   重开后恢复为「未解决 / 未开始」，保留原处理人、内容和历史记录，
   可继续编辑、指派和开始工作，并写入「重新开启」日志。
3. 重开任务重新进入活动问题及处理人的待办，列表和角标随操作刷新。

【适用版本】
基于已部署 v10 的本次增量升级；同时更新后端与 client/dist 前端产物。
无数据库结构变更、无新增依赖，无需迁移、无需 npm install。
API 契约测试 197/197、集成冒烟 40/40、前端构建通过。

【升级步骤】（在阿里云 Windows 服务器上操作）
1. 先备份现有 server/src/routes/issues.js、client/dist 及数据库。
2. 停止后端服务：管理员 cmd 执行
   D:\\bugtracker\\nssm.exe stop BugTrackerApp
3. 将本 zip 解压，覆盖到 D:\\bugtracker\\ （保持目录结构，
   选择"全部替换"）。本轮无数据库变更、无新增依赖，
   无需执行迁移 bat、无需 npm install。
4. 启动后端服务：管理员 cmd 执行
   D:\\bugtracker\\nssm.exe start BugTrackerApp
   确认状态为 SERVICE_RUNNING。
5. 浏览器强制刷新（Ctrl+F5）验证：
   - 编辑任务并发表评论，打开操作日志，确认最新记录在最上面。
   - 创建者关闭任务后点击「重新开启」，确认状态恢复为未解决、
     工作状态为未开始，随后可编辑、转交并开始工作。
   - 用处理人或普通成员登录，确认无法重开他人创建的任务；
     管理员可以重开，原有日志仍然保留。
   - 确认重新开启的任务回到活动问题与原处理人的待办。

【回滚】
停止服务，恢复备份的后端文件和 client/dist，再启动服务。
回滚代码不会自动撤销升级后发生的任务状态修改。

【包含文件】
server\\src\\routes\\issues.js    （日志倒序、重新开启接口）
server\\scripts\\test-api.js      （契约自测 197 断言）
client\\dist\\                    （前端构建产物，整体覆盖）
client\\src\\api\\index.js
client\\src\\components\\issue\\IssueDrawer.vue
docs\\API.md / docs\\功能测试报告.md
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
