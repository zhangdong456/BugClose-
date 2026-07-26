# -*- coding: utf-8 -*-
"""按云服务器目录结构打包本次升级内容（2026-07-26 v8，仅含本轮改动）。"""
import os
import zipfile

ROOT = r"C:\work\AIWorkSpace\Kimi\WorkBUG"
OUT = os.path.join(ROOT, "BugClose-升级包-2026-07-26-v8.zip")

# 本轮改动文件（相对 ROOT 的路径 → zip 内路径相同，解压可直接覆盖 D:\bugtracker）
FILES = [
    # 后端：workStatus 排序修复 / 附件排序 sort / 修改时间开关
    r"server\src\config.js",
    r"server\src\routes\public.js",
    r"server\src\routes\issues.js",
    r"server\src\models\index.js",
    r"server\scripts\test-api.js",
    r"server\scripts\_test-env.js",
    r"server\.env.example",
    # 前端源码（dist 另行整体打包）
    r"client\src\utils\appConfig.js",
    r"client\src\api\index.js",
    r"client\src\components\issue\IssueListPanel.vue",
    r"client\src\components\issue\IssueDrawer.vue",
    # 云端一次性迁移脚本（GBK+CRLF，双击即用）
    r"scripts\云服务器\迁移-v8附件排序字段.bat",
    # 文档
    r"docs\API.md",
    r"docs\功能测试报告.md",
    r"AI.md",
    r"README.md",
]

# 本轮无新增 npm 依赖，不打 node_modules
NODE_MODULES_DIRS = []

README = """============================================================
 BugClose 缺陷管理平台 · 升级包 v8（2026-07-26，仅含本轮改动）
============================================================

【本次升级内容】
1. 修复：点「工作状态」列排序报「请求失败，请稍后重试」。
2. 编辑问题弹窗增强：已上传的图片直接显示，可拖拽重新排序、
   可删除；已上传的附件也显示并可删除（新图片/新附件仍是
   点「保存」后随问题一并上传）。
3. .env 新增修改时间显示开关：SHOW_UPDATED_TIME=false 后，
   任务列表「修改时间」列与详情「修改时间」字段隐藏。
4. 仓库新增 README.md（GitHub 开源介绍与部署文档）与
   server\\.env.example（配置模板）。
5. 配置模板参考（.env 现有三项）：
       APP_NAME=你的平台名
       SHOW_PLAN_DUE_DATES=true
       SHOW_UPDATED_TIME=true

【升级步骤】（在阿里云 Windows 服务器上操作）
※ 本轮含数据库变更，顺序很重要：先停服务 → 覆盖文件 →
  执行迁移 bat → 再启动服务！
1. 停止后端服务：管理员 cmd 执行
   D:\\bugtracker\\nssm.exe stop BugTrackerApp
2. 备份（建议）：备份 D:\\bugtracker\\server\\uploads 目录和数据库。
3. 将本 zip 解压，覆盖到 D:\\bugtracker\\ （保持目录结构，
   选择"全部替换"）。本轮无新增依赖，无需 npm install。
4. 【必做】双击 scripts\\云服务器\\迁移-v8附件排序字段.bat，
   输入 MySQL root 密码（给 attachments 表加 sort 列，只执行一次；
   若提示 Duplicate column 说明已执行过，可忽略）。
5. 启动后端服务：双击 scripts\\云服务器\\关闭重启服务器.bat，确认
   状态为 SERVICE_RUNNING（若显示 SERVICE_PAUSED，先执行
   sc.exe continue BugTrackerApp 或 taskkill /F /IM node.exe 后再启动）。
6. 浏览器强制刷新（Ctrl+F5）验证：
   - 点「工作状态」列表头可以正常升/降排序；
   - 打开带图片的问题 → 编辑，已上传图片显示在编辑弹窗里，
     可拖拽换顺序、可删除，保存后详情画廊顺序同步；
   - .env 配 SHOW_UPDATED_TIME=false 重启后列表不再有修改时间列。

【包含文件】
server\\src\\config.js            （SHOW_UPDATED_TIME 配置项）
server\\src\\routes\\public.js    （公开配置接口下发 showUpdatedTime）
server\\src\\routes\\issues.js    （workStatus 排序修复 + attachments/order 接口 + 上传 sort 递增）
server\\src\\models\\index.js     （attachments.sort 列）
server\\scripts\\test-api.js      （契约自测 175 断言）
server\\scripts\\_test-env.js     （测试环境钉死外部配置项）
server\\.env.example             （配置模板，新增）
client\\dist\\                    （前端构建产物，整体覆盖）
client\\src\\（utils\\appConfig.js / api\\index.js /
  IssueListPanel.vue / IssueDrawer.vue）
scripts\\云服务器\\迁移-v8附件排序字段.bat （数据库一次性迁移）
docs\\API.md / docs\\功能测试报告.md
AI.md / README.md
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
