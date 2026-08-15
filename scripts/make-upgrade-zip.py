# -*- coding: utf-8 -*-
"""按云服务器目录结构打包本次升级内容（2026-08-15 v10，仅含本轮改动）。"""
import os
import zipfile

ROOT = r"C:\work\AIWorkSpace\Kimi\WorkBUG"
OUT = os.path.join(ROOT, "BugClose-升级包-2026-08-15-v10.zip")

# 本轮改动文件（相对 ROOT 的路径 → zip 内路径相同，解压可直接覆盖 D:\bugtracker）
FILES = [
    # 后端：登录失败拆分具体原因（账户名不存在/密码错误）
    r"server\src\routes\auth.js",
    r"server\scripts\test-api.js",
    # 前端源码（dist 另行整体打包）
    r"client\src\api\http.js",
    r"client\src\components\issue\CreateIssueDialog.vue",
    r"client\src\components\issue\IssueDrawer.vue",
    # 文档
    r"docs\API.md",
    r"docs\功能测试报告.md",
    r"AI.md",
    r"PRD.md",
    r"README.md",
]

# 本轮无新增 npm 依赖，不打 node_modules
NODE_MODULES_DIRS = []

README = """============================================================
 BugClose 缺陷管理平台 · 升级包 v10（2026-08-15，仅含本轮改动）
============================================================

【本次升级内容】
1. 登录失败明确提示原因：账户名不存在 / 密码错误 / 账号已被禁用，
   登录页直接弹出错误信息（此前密码错误时页面无任何提示）。
2. 新建问题必须指定处理人：未选择时无法提交，自动切到
   「人员与计划」页签并在处理人下拉下方显示红色提示。
3. 新建/编辑问题弹窗的图片框中，双击任意图片弹出大图查看器，
   按原图查看并支持缩放、旋转、左右翻页，提交前可二次确认图片。

【升级步骤】（在阿里云 Windows 服务器上操作）
1. 停止后端服务：管理员 cmd 执行
   D:\\bugtracker\\nssm.exe stop BugTrackerApp
2. 备份（建议）：备份 D:\\bugtracker\\server\\uploads 目录和数据库。
3. 将本 zip 解压，覆盖到 D:\\bugtracker\\ （保持目录结构，
   选择"全部替换"）。本轮无数据库变更、无新增依赖，
   无需执行迁移 bat、无需 npm install。
4. 启动后端服务：双击 scripts\\云服务器\\关闭重启服务器.bat，确认
   状态为 SERVICE_RUNNING（若显示 SERVICE_PAUSED，先执行
   sc.exe continue BugTrackerApp 或 taskkill /F /IM node.exe 后再启动）。
5. 浏览器强制刷新（Ctrl+F5）验证：
   - 用错误密码登录，页面弹出「密码错误」；用不存在的账户登录，
     弹出「账户名不存在」；
   - 新建问题不选处理人点提交，自动切到「人员与计划」页签并出现
     红色「必须指定处理人」提示；
   - 新建/编辑问题弹窗里双击图片，弹出大图查看器，可缩放、翻页。

【包含文件】
server\\src\\routes\\auth.js      （登录失败拆分具体原因）
server\\scripts\\test-api.js      （契约自测 180 断言）
client\\dist\\                    （前端构建产物，整体覆盖）
client\\src\\（api\\http.js / CreateIssueDialog.vue / IssueDrawer.vue）
docs\\API.md / docs\\功能测试报告.md
AI.md / PRD.md / README.md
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
