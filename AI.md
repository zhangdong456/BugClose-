# AI.md — BugClose 缺陷管理平台 · 项目交接文档

> 新对话的 AI：**先完整读本文件**，再按需读 PRD.md / docs/API.md。本文件 = 技术栈 + 目录 + 约定 + 功能清单 + 坑。

## 1. 技术栈

- **后端**：Node.js + Express 4 + Sequelize 6 + MySQL 8（mysql2 驱动）；JWT(jsonwebtoken 9) + bcryptjs 认证；multer 1.4 文件上传；jimp 0.22 图片压缩（纯 JS，无原生依赖）；dotenv 配置
- **前端**：Vue 3（script setup）+ Vite 6 + Element Plus 2.9 + Pinia 2 + vue-router 4 + axios
- **数据库**：MySQL 8.4，库 `bugtracker`（utf8mb4）；测试库 `bugtracker_test`
- **部署目标**：阿里云 Windows Server，`D:\bugtracker`，NSSM 服务名 `BugTrackerApp`，生产监听 80 端口
- **本机 Node**：v24；npm 不在 Git Bash PATH，用 `cmd //c "cd /d <目录> && npm ..."`

## 2. 目录结构与职责

```
WorkBUG\
├── AI.md / PRD.md          # 本文件 / 需求文档（确认稿+确认记录，验收依据）
├── README.md               # GitHub 开源介绍+部署文档（给玩家看，AI 工作不用读）
├── docs\
│   ├── API.md                    # 前后端接口契约（唯一裁判，改接口必须同步）
│   ├── 功能测试报告.md            # 每轮改动追加测试章节
│   └── 阿里云Windows部署指南.md    # 含 NSSM 服务化、忘记密码兜底 SQL
├── scripts\
│   ├── start-mysql.bat / stop-mysql.bat        # 本机 MySQL 启停
│   ├── start-server.bat / stop-server.bat      # 本机 API 启停（日志 server\server.log）
│   ├── make-upgrade-zip.py                     # 一键打升级包（每轮改 OUT/FILES/README）
│   ├── fix-workstatus-dirty-data.sql           # 已完结任务 workStatus 脏数据清理（兜底）
│   └── 云服务器\  # 云端维护 bat（GBK+CRLF 编码，双击自动提权）
│       ├── 重启数据库.bat                      # 重启 MySQL84 服务
│       ├── 关闭重启服务器.bat                  # NSSM 重启 BugTrackerApp
│       ├── 删除修复旧的脏数据.bat              # 交互式执行 workStatus 清理 SQL
│       ├── 迁移-问题类型需求改提案.bat          # 问题类型 ENUM 一次性迁移（v5 用）
│       ├── 迁移-v6附件压缩标记字段.bat          # attachments 加 compressed 列（v6 用）
│       └── 迁移-v8附件排序字段.bat              # attachments 加 sort 列（v8 用）
├── server\
│   ├── src\index.js       # 入口：连库→sync()（无 alter）→种子→监听→启动图片压缩每日调度
│   ├── src\imageCompress.js # 老图片自动压缩（jimp）：超 2 个月任务的图片压约一半体积
│   ├── src\models\        # 8 表：users/projects/project_members/issues/issue_comments/issue_logs/attachments/settings
│   ├── src\routes\        # auth / public(免登录配置) / admin / projects / issues / settings
│   ├── src\middleware\    # auth.js（JWT + adminOnly + projectMember）、log.js（writeLog）
│   ├── src\upload.js      # multer 配置（附件大小每次查 settings 表）
│   ├── scripts\test-api.js        # 契约自测：自管理模式，重建 bugtracker_test + 8090 独立实例，不动主库
│   ├── scripts\test-integration.js# 集成冒烟：模拟前端真实调用序列
│   ├── scripts\_test-env.js       # 测试环境搭建/拆除工具
│   └── uploads\  .env（PORT=80）  server.log
├── client\
│   ├── src\views\         # Login / Projects / ProjectDetail / Admin
│   ├── src\components\    # AppHeader、CreateProjectDialog、project\、issue\（CreateIssueDialog/IssueListPanel/IssueDrawer 等）
│   ├── src\api\index.js   # axios 封装，全部接口函数
│   ├── src\stores\auth.js # Pinia 登录态（token 存 localStorage）
│   ├── src\utils\format.js# 枚举常量 + 展示工具（ISSUE_TYPES 等）
│   ├── src\utils\appConfig.js # 运行时外部配置（APP_NAME/日期开关，免登录拉取）
│   └── dist\              # 构建产物（升级包整体携带）
└── .mysql-data\           # 本机 MySQL 数据目录（勿删）
```

## 3. 关键约定

- **枚举直接存中文**：status=未解决/待审核/已解决/已关闭；severity=普通/紧急/严重；workStatus=未开始/进行中；type=缺陷/任务/提案（均为数据库 ENUM）
- **组件写法**：Vue 3 `<script setup>`；后端 CommonJS；API 返回 `{ message: 'ok' }` 表示成功
- **issue.seq**：项目内自增编号，事务 + (projectId, seq) 唯一索引 + 冲突重试
- **附件**：大小上限存 settings 表（maxAttachmentSizeMb，默认 10），multer 每次请求查库即改即生效；扩展名黑名单（exe/bat/cmd/sh 等，前后端各一份，见 format.js / upload.js）
- **状态流转**：提交→未解决；处理人点"完成"→待审核 **且自动转交给提交人**（写日志「自动转交」）；提交人审核通过→已解决 / 打回→未解决；提交人或 admin 关闭→已关闭
- **workStatus 暂停（2026-08-08 新增）**：处理人点"开始"→进行中后，原按钮位置出现"暂停"（`POST /issues/:id/pause`，仅处理人/admin，进行中→未开始，写日志「暂停工作」），与"开始"互斥同位切换
- **workStatus 不变式**：status ∈ 待审核/已解决/已关闭 时 workStatus 绝不能为进行中——完成/审核通过/关闭三处流转强制回未开始，Issue 模型 beforeSave 兜底
- **指派权限（2026-07-22 收紧）**：转交/指派仅当前处理人或提交人（或 admin）可操作，接口 403 + 前端按钮隐藏；被指派对象必须是本项目成员；成员由 admin 后台管理
- **外部配置（2026-07-26 新增）**：`server/.env` 的 `APP_NAME`（平台名，默认 BugClose，渲染浏览器标题/页头 Logo/登录页品牌名）、`SHOW_PLAN_DUE_DATES`（计划/截止日期开关，默认 true；false/0/no/off 关闭后提交/编辑/列表/详情四处全部隐藏且不再提交这两字段，存量数据保留）、`SHOW_UPDATED_TIME`（修改时间开关，默认 true；关闭后列表「修改时间」列与详情「修改时间」行隐藏）。均经免登录 `GET /api/public/config` 下发，前端启动时 `utils/appConfig.js` 拉取；**改 .env 后重启服务生效**；模板见 `server/.env.example`
- **附件排序（2026-07-26 新增）**：attachments.sort 列（默认 0；云端迁移 bat v8）；上传取 max(sort)+1 追加；详情按 sort ASC, id ASC 返回；`PUT /issues/:id/attachments/order`（提交人/处理人/admin）按 ids 数组重写 sort=1..N；编辑弹窗图片区为「已上传+新排队」混合列表，整体拖拽重排、旧图 popconfirm 即删，保存时先传新图再持久化顺序
- **视图与角标口径**：`assignedToMeCount` = 我的待办 = status∈未解决/待审核 中（指派给我的 + 我提交但未指派处理人的）；view=todo 同口径；view=assigned = 分配给我（**2026-07-26 重定义**：当前处理人是我（任何状态）+ 历史上我点过「完成」的任务（issue_logs「完成，提交审核」判定），全部显示不按状态过滤）；view=active = 活动问题（本项目所有人的 未解决/待审核）；`activeIssueCount` = 活动问题总数，挂"活动问题"菜单**蓝色**角标；"我的待办"红色角标挂菜单与项目卡片，0 不显示；项目列表页/详情页每 30s 静默轮询（document.hidden 暂停）
- **列表搜索与排序（2026-07-26）**：keyword = 标题/描述内容/编号 任一匹配（纯数字精确匹配 seq，修复此前仅匹配标题导致编号搜不到）；sortBy 白名单 seq/type/status/severity/workStatus/createdAt/updatedAt + sortOrder asc/desc，枚举列 FIELD() 业务序（缺陷→任务→提案、未解决→待审核→已解决→已关闭、普通→紧急→严重、未开始→进行中），同值按编号同向兜底，非法 sortBy 回退 seq 倒序
- **权限**：admin 全能；员工只看参与项目；开始工作/完成=处理人（或 admin）；审核=提交人（或 admin）；彻底删除问题/项目/员工=仅 admin
- **老图片压缩**：任务创建超 2 个月→图片附件自动压缩约一半（>1600px 缩放 + JPEG 质量 50；无透明 PNG/BMP 转 JPEG；<100KB 跳过）；attachments.compressed 幂等标记；启动 30s 首跑 + 每 24h
- **无站内通知**（需求方砍掉）；无自助注册；员工账号由 admin 创建
- **登录失败提示（2026-08-15）**：后端拆分 401「账户名不存在」/ 401「密码错误」、403「账号已被禁用」；http.js 的 401 拦截器在 /login 路径必须弹 ElMessage（其他页面 401 仍是清 token 跳登录页），勿改回静默

## 4. 已完成功能清单

| 功能 | 关键文件 |
|---|---|
| 登录/JWT/改密/首登强制改密；失败提示具体原因（账户名不存在/密码错误/已禁用） | server\src\routes\auth.js、client\src\views\Login.vue、client\src\api\http.js |
| 员工管理（建号/禁用/重置密码/彻底删除） | server\src\routes\admin.js、client\src\views\Admin.vue |
| 项目管理（建/改/归档/封面/彻底删除级联清理） | server\src\routes\projects.js、client\src\views\Projects.vue + Admin.vue |
| 建项目自动加入创建者为成员 | server\src\routes\projects.js（POST /） |
| 项目大图标/小图标视图（卡片固定 230px 列宽靠左排列） | client\src\views\Projects.vue |
| 成员管理（加/删成员） | server\src\routes\projects.js、client\src\components\project\MembersPanel.vue |
| 问题 CRUD + 三字段流转 + 指派/转交（仅处理人/提交人） | server\src\routes\issues.js、client\src\components\issue\* |
| 问题类型：缺陷/任务/提案 | server\src\models\index.js、client\src\utils\format.js |
| 我的待办/分配给我(当前指派+我完成过的)/我提交的/全部/活动问题 五视图 + 红蓝角标 + 30s 轮询 | server\src\routes\issues.js + projects.js、client\src\views\ProjectDetail.vue + Projects.vue |
| 平台名/日期开关外部配置（.env，重启生效，免登录接口下发） | server\src\config.js + routes\public.js、client\src\utils\appConfig.js + main.js |
| 列表创建时间列 + 七列服务端排序 + 标题/编号/内容搜索 | server\src\routes\issues.js、client\src\components\issue\IssueListPanel.vue |
| 编辑问题弹窗附件/图片（同提交问题交互；已上传图片可重排/删除，sort 持久化） | client\src\components\issue\IssueDrawer.vue、server\src\routes\issues.js（attachments/order） |
| 开源 README + .env.example（GitHub 玩家向，AI 不读） | README.md、server\.env.example |
| 评论 + 操作日志 | server\src\routes\issues.js、client\src\components\issue\IssueDrawer.vue |
| 附件上传/下载/删除（大小可配） | server\src\upload.js + routes\issues.js、settings |
| 提交问题图片框：按钮/拖拽/多图/自由排序/Ctrl+V 粘贴；双击图片放大原图（缩放/翻页，el-image-viewer） | client\src\components\issue\CreateIssueDialog.vue |
| 编辑问题弹窗图片框：已上传+新排队混合列表，双击图片同样放大原图查看 | client\src\components\issue\IssueDrawer.vue |
| 新建问题处理人必填（2026-08-15）：未选时自动切「人员与计划」页签+红字提示；仅前端约束，服务端保持兼容 | client\src\components\issue\CreateIssueDialog.vue |
| 详情图片画廊（缩略图+点击放大+翻页）与附件分区 | client\src\components\issue\IssueDrawer.vue |
| 列表"处理人"列 | client\src\components\issue\IssueListPanel.vue |
| 列表"创建人"列（2026-08-08 替换原"修改人"列）+ 严重程度/工作状态列加宽至 120 | client\src\components\issue\IssueListPanel.vue |
| 暂停工作（进行中→未开始，原"开始"按钮位置切换） | server\src\routes\issues.js（/pause）、client\src\components\issue\IssueDrawer.vue |
| 项目概况统计面板 | server\src\routes\projects.js（/overview）、ProjectDetail.vue |
| 仅 admin 彻底删除问题（级联+审计日志） | server\src\routes\issues.js（DELETE /:id）、IssueDrawer.vue |
| 仅 admin 删除项目（级联+清磁盘文件+审计日志） | server\src\routes\projects.js（DELETE /:id）、Admin.vue |
| 仅 admin 删除员工（有业务数据拒删建议禁用） | server\src\routes\admin.js（DELETE /users/:id）、Admin.vue |
| 老图片自动压缩（超 2 个月任务，每日任务，幂等） | server\src\imageCompress.js、models Attachment.compressed |
| 契约自测 180 断言 + 集成冒烟 40 断言 | server\scripts\test-api.js、test-integration.js |

## 5. 待办与下一步

- 无未完成事项。全部需求已交付，后续按用户要求迭代。

## 6. 已知坑点与注意事项

- **Windows bat 必须 GBK + CRLF**：LF 换行会让 cmd 行边界解析全乱（"xxx 不是内部或外部命令"连环报错）；经 bash 字符串生成 bat 时 `\b` 等转义会把路径写坏（`8.4\bin`→退格符）。正确做法：Python 写内容 → `replace('\n','\r\n')` → `.encode('gbk')` 直接写文件，并自检裸 LF=0、退格符=0。
- **MySQL 本机无 Windows 服务**：`scripts\start-mysql.bat` 拉起的 mysqld 是后台进程，可能被手动关窗杀掉；API 报 ECONNREFUSED 3306 先检查 mysqld 是否在跑。异常关闭后残留 undo_001/undo_002 会阻止下次启动，start-mysql.bat 已内置自动清理（仅在 3306 无监听时删）。
- **sequelize.sync() 不带 alter**：不会改已有表结构。改 ENUM/加列必须手动执行 SQL（配套迁移 bat：v5 类型改名、v6 attachments.compressed、v8 attachments.sort）。
- **自定义排序字面量必须用物理列名**：`underscored: true` 下 workStatus→`work_status`。`FIELD(\`Issue\`.\`workStatus\`,...)` 会直接 500（Unknown column），写成属性名是踩过的坑；用 sequelize.col/属性名走映射的（createdAt 等）则没问题。枚举排序列务必每个都加契约断言。
- **契约测试要钉死外部配置**：`server/.env` 被用户配了 APP_NAME 等后，测试子进程经 dotenv 也会读到。`_test-env.js` 已在 spawn env 中钉死 APP_NAME/SHOW_* 为默认值（process.env 优先于 dotenv），勿删。
- **ENUM 改名安全顺序**：扩枚举（新旧值共存）→ UPDATE 数据 → 收枚举。直接 UPDATE 新值会因旧枚举不含它而失败。
- **主库 bugtracker 有用户数据，不要 DROP/清空**；测试一律用 bugtracker_test（test-api.js 自动重建）。
- **admin 密码可能被用户改过**；重置 SQL 见部署指南（当前本机为 admin123）。
- **Git Bash 调接口防中文乱码**：请求体写文件后用 `curl.exe --data-binary @file`；curl -d 直接带中文会变乱码导致 400。
- **bat 里 mysql -p 交互读密码不从 stdin**：自动化测试 bat 时用临时副本把 `-p` 换成 `-p密码` 并删 pause，别用管道喂。
- **云端重启服务**：nssm restart 后若显示 SERVICE_PAUSED，先 `sc.exe continue BugTrackerApp` 或 `taskkill /F /IM node.exe` 再启动；正常应为 SERVICE_RUNNING。
- **改代码后**：后端改动重启 API 服务生效；前端改动必须 `npm run build` 重新构建 dist。
- **升级包**：`scripts\make-upgrade-zip.py` 每轮改 OUT 文件名、FILES 清单（只列本轮改动）、README 后运行；client/dist 与升级说明.txt 自动携带；v6 起还需携带 jimp 依赖树（node_modules 80 个包，纯 JS 无原生模块，云端免 npm install）。
- **AI.md 维护**：本文件只在用户明确表示要关闭对话或要求更新时才重写，不必每轮改动都更新。

## 7. 常用命令速查

```bash
# 本机起服务
scripts\start-mysql.bat && scripts\start-server.bat 8080   # 实际监听见 server\.env 的 PORT
# 契约自测（全绿标准）
cmd //c "cd /d C:\work\AIWorkSpace\Kimi\WorkBUG\server && node scripts\test-api.js"
# 集成冒烟
cmd //c "cd /d C:\work\AIWorkSpace\Kimi\WorkBUG\server && node scripts\test-integration.js"
# 前端构建
cmd //c "cd /d C:\work\AIWorkSpace\Kimi\WorkBUG\client && npm run build"
# 打升级包
python scripts\make-upgrade-zip.py
```

---

文档末尾时间锚点（仅供判断时效，读取时可忽略）：2026-08-15 更新；彼时契约 180/180、集成 40/40 全绿，升级包版本 v10。
