# -*- coding: utf-8 -*-
"""按云服务器目录结构打包本次升级内容（2026-11-27 v12，仅含本轮改动）。"""
import os
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "BugClose-升级包-2026-11-27-v12.zip")

# 本轮改动文件（相对 ROOT 的路径 → zip 内路径相同，解压可直接覆盖 D:\bugtracker）
FILES = [
    # 后端：异步异常兜底与参数校验、模型安全幂等索引、路由 Bug 修复与查询性能优化、图片压缩安全加固
    r"server\src\index.js",
    r"server\src\models\index.js",
    r"server\src\upload.js",
    r"server\src\imageCompress.js",
    r"server\src\middleware\asyncHandler.js",
    r"server\src\middleware\auth.js",
    r"server\src\routes\admin.js",
    r"server\src\routes\auth.js",
    r"server\src\routes\issues.js",
    r"server\src\routes\projects.js",
    r"server\src\routes\public.js",
    r"server\src\routes\settings.js",
    r"server\scripts\test-api.js",
    # 前端源码（dist 另行整体打包）
    r"client\src\api\index.js",
    r"client\src\stores\auth.js",
    r"client\src\utils\format.js",
    r"client\src\components\AppHeader.vue",
    r"client\src\components\CreateProjectDialog.vue",
    r"client\src\components\SeverityTag.vue",
    r"client\src\components\issue\CreateIssueDialog.vue",
    r"client\src\components\issue\IssueDrawer.vue",
    r"client\src\components\issue\IssueListPanel.vue",
    r"client\src\components\project\OverviewPanel.vue",
    r"client\src\views\Admin.vue",
    r"client\src\views\ProjectDetail.vue",
    r"client\src\views\Projects.vue",
    # 文档
    r"docs\API.md",
    r"docs\功能测试报告.md",
]

# 本轮无新增 npm 依赖，不打 node_modules
NODE_MODULES_DIRS = []

README = """============================================================
 BugClose 缺陷管理平台 · 升级包 v12（2026-11-27，仅含本轮改动）
============================================================

【本次升级内容】
1. 任务严重程度展示文案调整（零数据库改动、存量数据 100% 无损）：
   - 三个等级「普通 / 紧急 / 严重」界面文本统一更换为「低 / 中 / 高」
     （覆盖新建/编辑弹窗、列表筛选、任务表格、详情抽屉、项目概况统计卡片）。
   - 新建任务默认严重程度设为「中」（底层仍沿用数据库原 ENUM，接口缺省亦默认「中」）。
2. 严重隐藏 Bug 修复：
   - 统一 Express 4 异步路由与中间件异常捕获，并严格校验整数 ID、日期与空值，
     消除非法参数或瞬时异常导致的后端进程崩溃风险。
   - 修复「待审核/已解决/已关闭」任务误调开始工作仍返回 200 并写虚假日志的问题。
   - 修复「我的待办」「活动问题」视图下顶部状态筛选下拉框失效的问题。
   - 修复编辑弹窗他人已上传图片误显示无确认删除按钮、按显示名误判删除权限、
     以及仅改标题等字段时重复写入「调整附件顺序」日志的问题。
   - 修复老图片自动压缩非原子写盘与写库失败可能丢图的问题（改为异步 I/O + 原子替换
     + 写库失败回滚 + 防重入锁 + 事件循环让出）。
   - 修复附件下载流异常、项目封面替换/校验失败孤儿文件泄漏、`/uploads` 静态目录安全头、
     路由切换项目不刷新、前端列表/详情竞态、操作按钮防连点、Blob URL 内存泄漏等隐患。
3. 性能优化：
   - 后端启动时自动幂等补建 12 个缺失的普通非唯一业务索引（优先 InnoDB 在线 DDL，
     不修改任何表列与存量数据，权限不足或异常仅日志警告不阻断启动）。
   - 问题列表、项目列表与项目概况统计全部改用 SQL GROUP BY 聚合，消除逐行相关子查询
     与项目概况全表拉入内存统计的瓶颈；`view=assigned` 与老图片压缩过滤下推至 SQL。
   - 消除列表页 3 个子组件重复请求 `/api/settings`，并支持超过 20 个附件自动分批上传。

【适用版本】
基于已部署 v11 的增量升级；同时更新后端源码与 client/dist 前端产物。
无数据库表结构列/枚举变更、无存量数据改写、无新增 npm 依赖，无需执行迁移脚本、无需 npm install。
API 契约测试 214/214、集成冒烟 40/40、前端构建通过，并已通过独立子 Agent 逐行安全审查。

【升级步骤】（在阿里云 Windows 服务器上操作）
1. 先备份现有 D:\\bugtracker\\server\\src、client\\dist 及数据库（常规安全习惯）。
2. 停止后端服务：管理员 cmd 执行
   D:\\bugtracker\\nssm.exe stop BugTrackerApp
3. 将本 zip 解压，覆盖到 D:\\bugtracker\\ （保持目录结构，选择"全部替换"）。
   注意：解压会新增 server\\src\\middleware\\asyncHandler.js，不会触碰 .env、uploads 与数据库文件。
4. 启动后端服务：管理员 cmd 执行
   D:\\bugtracker\\nssm.exe start BugTrackerApp
   确认状态为 SERVICE_RUNNING，并检查 server\\server.log 确认无报错
   （首次启动会看到「[db] 已自动补建 N 个性能索引」，纯普通索引，不改任何数据）。
5. 浏览器强制刷新（Ctrl+F5）验证：
   - 打开「新建问题」，确认严重程度选项为「低 / 中 / 高」且默认选中「中」。
   - 打开任务列表、项目概况与历史任务详情，确认旧任务的严重程度均正常显示为「低 / 中 / 高」，
     历史数据完整无损；筛选与按严重程度排序正常。
   - 在「我的待办」「活动问题」视图下用顶部「状态」下拉筛选，确认筛选生效。
   - 编辑带图片的旧任务仅修改标题后保存，确认不会多出「调整附件顺序」日志。

【回滚】
停止服务，恢复备份的 server\\src 目录（并删除新增的 server\\src\\middleware\\asyncHandler.js）
与 client\\dist，再启动服务即可无损回滚（补建的普通性能索引完全兼容旧版本，无需删除）。

【包含文件】
server\\src\\index.js / models\\index.js / upload.js / imageCompress.js
server\\src\\middleware\\asyncHandler.js（新增） / auth.js
server\\src\\routes\\admin.js / auth.js / issues.js / projects.js / public.js / settings.js
server\\scripts\\test-api.js      （契约自测 214 断言）
client\\dist\\                    （前端构建产物，整体覆盖）
client\\src\\...                  （前端改动源码，共 13 个文件）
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
