# BugClose · 用 GitHub Releases 更新 Windows 服务器

**同步源码不会上线。** 本机执行正式发布后，服务器才会获取带有本机签名的运行文件。目标仓库为 https://github.com/zhangdong456/BugClose- ，末尾的短横线属于仓库名。仓库和发布附件对所有人公开，服务器无需 GitHub 账号、Token、Git 或 GitHub CLI。

## 服务器只需安装一次

1. 先独立备份数据库、附件和原应用。若服务器上的代码曾单独修改，先将需要保留的改动合并回本机。确认没有另一套任务在更新同一网站。
2. 将本机生成的 BugClose-GitHub-Server.zip 复制到服务器并完整解压到管理员专用目录。不要放在网站、附件目录或普通用户可写的位置。只使用自己的发布电脑生成的安装包。
3. 确认 BugTrackerApp 服务正在运行，C:\bugtracker 下已有 server\.env、server\src、server\node_modules、server\package.json 和 client\dist\assets、client\dist\index.html。需要 Windows PowerShell 5.1、任务计划程序和系统级 Node.js 18+（含 npm，建议使用受支持的 LTS）。向导使用 C:\Program Files\nodejs\node.exe。
4. 双击 Install.bat，允许管理员提权。输入本机 Node 服务的 HTTP 端口，回车默认为 80。可在服务器浏览器打开 http://127.0.0.1:80/api/public/config 验证，应返回含 appName 的 JSON。若实际端口为 8080，将地址中的 80 换为 8080。
5. 输入 INSTALL。向导检查 GitHub 公开访问、签名、应用目录、服务状态、配置接口和首页内容。成功后会注册 BugClose-GitHub-Update 计划任务，每 2 分钟检查一次。若已有合格的发布，下一次检查就可能安装。首次没有发布时显示“尚无正式版”是正常的。
6. 保留解压文件，双击 Manage.bat 选 1 可立即检查并安装，选 2 查看记录。任务在 SYSTEM 账户下运行，远程桌面断开后仍可工作。日志位于 C:\Program Files\BugCloseGitHubUpdater\data\updates.log，时间为 UTC。

## 本机发布

本机需要 Git、GitHub CLI、Node.js、npm、Windows 自带的 tar.exe 和 PowerShell。首次使用可运行 gh auth status 检查发布电脑的登录状态，未登录时使用 gh auth login。服务器不需要这个步骤。

1. 在项目根目录双击「GitHub自动发布.bat」，选 1 预演。它从当前工作区构建，包含未提交修改，使用临时密钥，不上传。若前端依赖缺失，先在 client 下运行 npm ci。
2. 检查 git status 和 git diff，确认改动适合公开。可以用「同步到GitHub.bat」提交并推送到 main，建议输入清楚的提交说明。该同步工具会暂存全部未忽略改动，请在运行前核对清单。如果已同步则跳过。
3. 再次双击「GitHub自动发布.bat」，选 2，输入 PUBLISH。正式版要求 client 和 server 没有待提交的改动，且当前 main 提交与远端一致。工具从该提交导出代码，在临时目录安装前端锁定依赖、构建、检查后端语法、运行部署回归测试并签名。业务功能仍需单独验收。
4. 成功后，在 https://github.com/zhangdong456/BugClose-/releases 可以看到 bugclose-v 加 13 位时间戳的正式版。等待下一次轮询，或在服务器双击 Manage.bat 选 1。用选项 2 核对“安装成功”后面的版本号，刷新网页验证。上传成功只表示发布完成。
5. 在已明确授权发布时，命令行入口为 node scripts/github-deploy/publisher.cjs publish。此命令不自动提交或推送源码。选项 3 只用于重新生成服务器安装包，日常发布无需重装。

## 签名和运行范围

- 安装包只包含更新工具及 Ed25519 公钥。私钥由本机 Windows 当前用户的 DPAPI 保护，保存在 %LOCALAPPDATA%\BugClosePublisher\GitHub\zhangdong456\BugClose-\signing.bin，位于项目外。请保留原发布电脑和 Windows 用户配置文件。换电脑、重装系统或丢失密钥前需要安排密钥迁移和重新配对。不要把私钥或账号凭据放进仓库、附件或聊天。
- 服务器查询最近 30 条发布，选取匹配标签的最新正式版，忽略草稿、预发布和其他标签。仅下载对应版本的 bugclose-manifest.json 和 bugclose-package.gz。签名、版本、文件清单和 SHA-256 均通过才切换。普通轮询每次只请求 1 次 API，公共出口 IP 的匿名额度与其他程序共享。附件单次超时 120 秒，短读和临时网络故障最多额外重试 3 次，限流时等下一轮。
- 正式附件只含 client/dist/index.html、client/dist/assets 下的静态文件、server/src 下的 JS、server/package.json 和 package-lock.json。不会打包本地 .env、上传目录、数据库、日志或签名私钥。公开仓库中的源码和前端产物仍须避免硬编码密钥。
- 前端先写入新资源，再替换首页，保留旧资源。若服务器后端和依赖清单一致，无需重启。后端更新会短暂停止并启动 BugTrackerApp。首次缺少 package-lock.json 或依赖清单发生变化时，先在暂存目录执行 npm ci --omit=dev --ignore-scripts，需要可访问 npm 源，预装失败不会停服。若应用需要原生依赖安装脚本，须先单独评估。
- 应用默认按 LocalSystem 运行，若使用独立服务账户，请核实对新文件的读取权限。应用目录应只允许可信账户写入，不能是目录链接。不要同时运行两套更新程序。

## 异常处理

- 若 GitHub 限流、网络超时或服务账户无法访问网络，在日志查看原因，稍后复测。选 5 暂停自动更新，选 6 恢复。选 7 注销任务，保留本地配置与备份。
- 健康检查失败时自动尝试回滚，中断事务会在下一次运行优先恢复。选 3 并输入 ROLLBACK 可手动恢复最近一次安装前的应用，回退版本不会被立即重新安装。修复后重新发布新版本。回滚不恢复数据库或附件。
- 若模型或 seed.js 有变化，工具暂停该版本并记录原因。确认已备份数据库、完成必要迁移且兼容新旧版本后，选 4 并输入日志中的数字版本号。工具不会自动执行迁移 SQL，也不能识别所有代码中的数据改动。后端重启仍会照常运行应用自身的初始化和定时任务。
