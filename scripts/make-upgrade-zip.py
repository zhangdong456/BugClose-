# -*- coding: utf-8 -*-
"""按云服务器目录结构打包 v13 → v14 增量升级（纯前端 UI 暖雾白瓷改版，零后端/数据库改动）。"""
import os
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "BugClose-升级包-2026-12-28-v14.zip")

# 仅列出本轮修改。前端构建产物另行整体打包。
FILES = [
    r"client\src\styles\theme.css",
    r"client\src\utils\format.js",
    r"client\src\components\AppHeader.vue",
    r"client\src\components\ChangePasswordDialog.vue",
    r"client\src\components\CreateProjectDialog.vue",
    r"client\src\components\SeverityTag.vue",
    r"client\src\components\StatusTag.vue",
    r"client\src\components\TypeTag.vue",
    r"client\src\components\WorkStatusTag.vue",
    r"client\src\components\issue\CreateIssueDialog.vue",
    r"client\src\components\issue\IssueDrawer.vue",
    r"client\src\components\issue\IssueListPanel.vue",
    r"client\src\components\project\MembersPanel.vue",
    r"client\src\components\project\OverviewPanel.vue",
    r"client\src\views\Admin.vue",
    r"client\src\views\Login.vue",
    r"client\src\views\ProjectDetail.vue",
    r"client\src\views\Projects.vue",
]

NODE_MODULES_DIRS = []

README = r"""BugClose 缺陷管理平台
v14 增量升级包（2026-12-28）— Apple 暖雾白瓷极简 UI 升级

【变更说明】
本次升级为纯前端 UI 视觉改版（方案二：Apple 暖雾白瓷极简风格），
覆盖登录页、我的项目、项目详情（侧栏/概况/问题列表/详情抽屉/成员管理）、
后台管理及各类弹窗与标签组件。
- 后端代码零改动（server\ 目录无任何修改）。
- 数据库零改动（不建表、不改字段、不执行迁移、不触碰存量数据）。
- 不新增任何第三方依赖，不需要 npm install。
- 包中不含 .env、uploads、数据库文件和数据库脚本。

【适用范围与零重启说明】
适用于已经安装 v13（或兼容同一 API 契约的既有版本）且后端已按
server\src\index.js 托管 client\dist\ 的 Windows / Linux 服务器。
Windows 默认部署目录为 D:\bugtracker，Linux 默认目录为 /opt/bugclose。
由于 Express 启动时会执行建缺表/补索引/种子校验，并在约 30 秒后运行
历史图片压缩任务，本次纯前端静态升级和回滚均【无需重启后端服务】，
直接平滑更新静态目录即可避免升级过程引入任何额外的数据库或附件写入。
（注：此操作保证升级本身零写入，不干涉运行中既有用户业务或定时任务。）

【升级步骤（Windows 示例，无需重启后端）】
1. 在部署目录之外备份现有 D:\bugtracker\client\dist（如需同步源码再一并备份 client\src）。
2. 将本包解压至临时目录，保持目录层次，分两步平滑覆盖到 D:\bugtracker\：
   a) 先合并复制 client\dist\assets\ 中的新哈希文件到 D:\bugtracker\client\dist\assets\
      （暂保留旧哈希文件，避免正在浏览页面的用户加载异步分块时报错）。
   b) 再用新包中的 client\dist\index.html 覆盖 D:\bugtracker\client\dist\index.html 完成切换。
   c) client\src\ 仅按需同步用于源码留档，不影响运行态。
   切勿覆盖 server\、.env、uploads、node_modules 或用空目录替换整个项目。
3. 无需重启 BugTrackerApp 服务，也无需触碰 MySQL。
4. 通知用户用 Ctrl+F5 强制刷新浏览器，即可加载新版界面。

【升级步骤（Linux 示例，无需重启后端）】
1. 备份 /opt/bugclose/client/dist（按需备份 client/src）。
2. 先合并复制 client/dist/assets/* 到 /opt/bugclose/client/dist/assets/，
   再覆盖 /opt/bugclose/client/dist/index.html；client/src 仅按需合并。
3. 无需重启 bugclose 服务，通知用户 Ctrl+F5 强制刷新浏览器即可。

【验证方法】
线上环境仅做只读浏览验证；改密、新建/流转工单等写操作验收请在隔离测试库进行。
1. 登录页：暖雾白瓷卡片与输入框样式正常显示。
2. 我的项目：大图标/小图标切换、项目搜索、待办红点角标与封面/渐变首字母正常。
3. 项目详情：左侧暖雾导航（活动问题蓝角标、我的待办红角标）与 5 大指标卡 + 副指标带数据准确。
4. 问题列表与抽屉：多维筛选、排序、分页、点击行弹出悬浮圆角详情抽屉、历史评论/日志与附件预览正常。
5. 后台管理：员工管理、项目管理、系统配置标签页只读核对显示正常。

【回滚（无需重启后端）】
将备份的旧版 client\dist\index.html 覆盖回部署目录即可立即切回旧版（因旧哈希 assets 仍保留，
已打开页面不会中断；若曾清理过旧 assets，则先补回旧版 client\dist\assets 再恢复 index.html），
随后通知用户 Ctrl+F5 强制刷新。全程无需重启服务，也无需任何数据库回滚。

【包含文件】
client\dist\（完整生产构建产物）
client\src\（本轮修改的 18 个前端源码文件）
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
