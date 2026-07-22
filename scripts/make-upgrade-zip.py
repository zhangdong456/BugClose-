# -*- coding: utf-8 -*-
"""按云服务器目录结构打包本次升级内容（2026-07-22 v6，仅含本轮改动）。"""
import os
import zipfile

ROOT = r"C:\work\AIWorkSpace\Kimi\WorkBUG"
OUT = os.path.join(ROOT, "BugClose-升级包-2026-07-22-v6.zip")

# 本轮改动文件（相对 ROOT 的路径 → zip 内路径相同，解压可直接覆盖 D:\bugtracker）
FILES = [
    # 后端：assigned 口径 / assign 权限 / 老图片压缩
    r"server\src\routes\issues.js",
    r"server\src\imageCompress.js",
    r"server\src\index.js",
    r"server\src\models\index.js",
    r"server\scripts\test-api.js",
    r"server\package.json",
    r"server\package-lock.json",
    # 前端源码（dist 另行整体打包）
    r"client\src\components\issue\IssueDrawer.vue",
    # 云端一次性迁移脚本（GBK+CRLF，双击即用）
    r"scripts\云服务器\迁移-v6附件压缩标记字段.bat",
    # 文档
    r"docs\API.md",
    r"docs\功能测试报告.md",
    r"AI.md",
    r"PRD.md",
]

# jimp 依赖树（纯 JS 无原生模块，整体携带，云端免 npm install）
NODE_MODULES_DIRS = [
    r"@jimp\bmp", r"@jimp\core", r"@jimp\custom", r"@jimp\gif", r"@jimp\jpeg",
    r"@jimp\plugin-blit", r"@jimp\plugin-blur", r"@jimp\plugin-circle", r"@jimp\plugin-color",
    r"@jimp\plugin-contain", r"@jimp\plugin-cover", r"@jimp\plugin-crop", r"@jimp\plugin-displace",
    r"@jimp\plugin-dither", r"@jimp\plugin-fisheye", r"@jimp\plugin-flip", r"@jimp\plugin-gaussian",
    r"@jimp\plugin-invert", r"@jimp\plugin-mask", r"@jimp\plugin-normalize", r"@jimp\plugin-print",
    r"@jimp\plugin-resize", r"@jimp\plugin-rotate", r"@jimp\plugin-scale", r"@jimp\plugin-shadow",
    r"@jimp\plugin-threshold", r"@jimp\plugins", r"@jimp\png", r"@jimp\tiff", r"@jimp\types",
    r"@jimp\utils", r"@tokenizer\token", r"any-base", r"base64-js", r"bmp-js", r"buffer",
    r"buffer-equal", r"centra", r"dom-walk", r"exif-parser", r"file-type", r"follow-redirects",
    r"gifwrap", r"global", r"ieee754", r"image-q", r"is-function", r"isomorphic-fetch", r"jimp",
    r"jpeg-js", r"load-bmfont", r"min-document", r"node-fetch", r"omggif", r"pako",
    r"parse-bmfont-ascii", r"parse-bmfont-binary", r"parse-bmfont-xml", r"parse-headers",
    r"peek-readable", r"phin", r"pixelmatch", r"pngjs", r"process", r"readable-web-to-node-stream",
    r"regenerator-runtime", r"sax", r"strtok3", r"timm", r"tinycolor2", r"token-types", r"tr46",
    r"utif2", r"webidl-conversions", r"whatwg-fetch", r"whatwg-url", r"xhr",
    r"xml-parse-from-string", r"xml2js", r"xmlbuilder",
]

README = """============================================================
 BugClose 缺陷管理平台 · 升级包 v6（2026-07-22，仅含本轮改动）
============================================================

【本次升级内容】
1. "分配给我"不再永久残留：任务已解决/已关闭后自动从
   "分配给我"列表移出，只保留未完结（未解决/待审核）的任务。
2. 转交/指派权限收紧：只有当前处理人或提交人（或管理员）
   可以转交/指派任务，其他项目成员看不到按钮、接口返回 403。
3. 老图片自动压缩：任务创建超过 2 个月后，任务里的图片
   自动压缩至约一半体积（服务器每天自动执行一次，首次在
   服务启动 30 秒后），结果记录在 server.log 的
   "[图片压缩]" 日志行。已压缩过的图片不会重复压缩。

【升级步骤】（在阿里云 Windows 服务器上操作）
※ 本轮含数据库变更，顺序很重要：先停服务 → 覆盖文件 →
  执行迁移 bat → 再启动服务！
1. 停止后端服务：管理员 cmd 执行
   D:\\bugtracker\\nssm.exe stop BugTrackerApp
2. 备份（建议）：备份 D:\\bugtracker\\server\\uploads 目录和数据库。
3. 将本 zip 解压，覆盖到 D:\\bugtracker\\ （保持目录结构，
   选择"全部替换"。含 server\\node_modules 下的 jimp 依赖，
   已整体打包，无需执行 npm install）。
4. 【必做】双击 scripts\\云服务器\\迁移-v6附件压缩标记字段.bat，
   输入 MySQL root 密码（给 attachments 表加 compressed 列，
   只执行一次；若提示 Duplicate column 说明已执行过，可忽略）。
5. 启动后端服务：双击 scripts\\云服务器\\关闭重启服务器.bat，确认
   状态为 SERVICE_RUNNING（若显示 SERVICE_PAUSED，先执行
   sc.exe continue BugTrackerApp 或 taskkill /F /IM node.exe 后再启动）。
6. 浏览器强制刷新（Ctrl+F5）验证：
   - "分配给我"里已解决/已关闭的任务不再出现；
   - 打开别人处理中的任务，看不到"转交"按钮（只有处理人和
     提交人能看到）；
   - server.log 启动 30 秒后出现 "[图片压缩] 扫描 N..." 日志行。

【包含文件】
server\\src\\routes\\issues.js     （assigned 口径 + assign 权限）
server\\src\\imageCompress.js      （老图片压缩模块，新增）
server\\src\\index.js              （接入每日压缩调度）
server\\src\\models\\index.js      （attachments.compressed 列）
server\\src\\node_modules\\（jimp 依赖树 80 个包，免 npm install）
server\\scripts\\test-api.js       （契约自测 152 断言）
server\\package.json / package-lock.json
client\\dist\\                     （前端构建产物，整体覆盖）
client\\src\\components\\issue\\IssueDrawer.vue （转交按钮权限）
scripts\\云服务器\\迁移-v6附件压缩标记字段.bat （数据库一次性迁移）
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
    # jimp 依赖树整体打包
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
