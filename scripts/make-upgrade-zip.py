# -*- coding: utf-8 -*-
"""按云服务器目录结构打包本次升级内容（2026-07-21 v5，仅含本轮改动）。"""
import os
import zipfile

ROOT = r"C:\work\AIWorkSpace\Kimi\WorkBUG"
OUT = os.path.join(ROOT, "BugClose-升级包-2026-07-21-v5.zip")

# 本轮改动文件（相对 ROOT 的路径 → zip 内路径相同，解压可直接覆盖 D:\bugtracker）
FILES = [
    # 后端：建项目自动加成员 / 问题类型"需求"改"提案"
    r"server\src\routes\projects.js",
    r"server\src\routes\issues.js",
    r"server\src\models\index.js",
    r"server\scripts\test-api.js",
    r"server\scripts\test-integration.js",
    # 前端源码（dist 另行整体打包）
    r"client\src\views\Projects.vue",
    r"client\src\components\issue\CreateIssueDialog.vue",
    r"client\src\utils\format.js",
    # 云端一次性迁移脚本（GBK 编码，双击即用）
    r"scripts\云服务器\迁移-问题类型需求改提案.bat",
    # 文档
    r"docs\API.md",
    r"docs\功能测试报告.md",
    r"AI.md",
    r"PRD.md",
]

README = """============================================================
 BugClose 缺陷管理平台 · 升级包 v5（2026-07-21，仅含本轮改动）
============================================================

【本次升级内容】
1. 项目列表"大图标"卡片改为固定宽度（230px）靠左紧密排列，
   修复项目少时卡片被拉伸、间距过大的排版问题。
2. 管理员创建新项目时，当前管理员自动加入该项目成员。
3. 问题类型"需求"更名为"提案"（提交/筛选/展示全部同步）。
4. 提交问题的图片框支持剪贴板粘贴：点击一下图片框，然后
   Ctrl+V，截图或复制的图片自动加入图片列表（可继续拖拽排序）。

【升级步骤】（在阿里云 Windows 服务器上操作）
※ 本轮含数据库枚举变更，顺序很重要：先停服务 → 覆盖文件 →
  执行迁移 bat → 再启动服务！
1. 停止后端服务：管理员 cmd 执行
   D:\\bugtracker\\nssm.exe stop BugTrackerApp
2. 备份（建议）：备份 D:\\bugtracker\\server\\uploads 目录和数据库。
3. 将本 zip 解压，覆盖到 D:\\bugtracker\\ （保持目录结构，
   选择"全部替换"）。
4. 【必做】双击 scripts\\云服务器\\迁移-问题类型需求改提案.bat，
   输入 MySQL root 密码，看到"迁移完成"（把数据库里的"需求"
   类型改为"提案"，只执行一次，可重复执行无副作用）。
5. 启动后端服务：双击 scripts\\云服务器\\关闭重启服务器.bat，确认
   状态为 SERVICE_RUNNING（若显示 SERVICE_PAUSED，先执行
   sc.exe continue BugTrackerApp 或 taskkill /F /IM node.exe 后再启动）。
6. 浏览器强制刷新（Ctrl+F5）验证：
   - 我的项目 → 大图标：卡片固定宽度、靠左紧密排列；
   - 添加项目后进入项目详情 → 成员：admin 已在成员列表中；
   - 新建问题 → 问题类型下拉为：缺陷 / 任务 / 提案；
   - 新建问题 → 图片框：截图后点击框内，Ctrl+V 图片自动出现。

【包含文件】
server\\src\\routes\\projects.js   （建项目自动加成员）
server\\src\\routes\\issues.js     （类型校验"提案"）
server\\src\\models\\index.js      （type ENUM 改"提案"）
server\\scripts\\test-api.js / test-integration.js （自测 141+40 断言）
client\\dist\\                     （前端构建产物，整体覆盖）
client\\src\\views\\Projects.vue   （卡片固定列宽）
client\\src\\components\\issue\\CreateIssueDialog.vue （图片框粘贴上传）
client\\src\\utils\\format.js      （前端类型枚举"提案"）
scripts\\云服务器\\迁移-问题类型需求改提案.bat （数据库一次性迁移）
docs\\API.md / docs\\功能测试报告.md
AI.md / PRD.md
"""

count = 0
with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as z:
    for rel in FILES:
        src = os.path.join(ROOT, rel)
        assert os.path.isfile(src), f"缺失文件: {src}"
        z.write(src, rel.replace("\\", "/"))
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
