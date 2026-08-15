# BugClose · 缺陷管理平台

一个轻量的公司内部 Bug 提交与跟踪系统：多项目管理、问题全流程流转（提交 → 处理 → 审核 → 关闭）、图片/附件、成员权限、操作日志，开箱即用。

> 平台名称、计划/截止日期、修改时间显示均可在 `.env` 外部配置，改成你自己团队的名字只需重启服务。

---

## 功能特性

- **项目管理**：多项目、封面、归档、成员管理；项目卡片红色待办角标
- **问题全流程**：`未解决 → (开始工作) → 待审核 → 已解决 / 已关闭`，完成后自动转交提交人审核，打回可 reopen
- **五视图切页**：所有问题 / 活动问题（蓝色角标）/ 我的待办（红色角标）/ 分配给我（当前指派 + 我完成过的）/ 我提交的
- **列表能力**：类型/状态/严重程度/工作状态/处理人/提交人多维筛选；标题 + 编号 + 内容搜索；编号、类型、状态、严重程度、工作状态、修改时间、创建时间七列点击排序（升/降）
- **图片与附件**：提交/编辑问题均支持按钮上传、拖拽、多图排序、Ctrl+V 粘贴截图；图片框内双击即可放大原图（支持缩放/翻页），提交前方便二次确认；详情图片画廊预览；已上传图片可在编辑时重排、删除；附件大小上限后台可配；危险扩展名黑名单
- **登录可感知**：登录失败明确提示原因（账户名不存在 / 密码错误 / 账号已被禁用）；新建问题必须指定处理人，否则红字提示并自动定位到对应页签
- **评论与日志**：每个问题完整操作日志时间线 + 评论
- **权限模型**：admin 全能（员工/项目/彻底删除）；员工仅参与项目；转交/指派仅当前处理人或提交人
- **省心运维**：超 2 个月任务的图片自动压缩约一半体积（每日任务、幂等）；老数据迁移 bat 齐全
- **外部配置化**：平台名称（浏览器标题/页头/登录页）、计划日期/截止日期功能开关、修改时间显示开关，均在 `.env` 配置，重启生效

## 技术栈

| 端 | 技术 |
|---|---|
| 后端 | Node.js + Express 4 + Sequelize 6 + MySQL 8（mysql2），JWT + bcryptjs，multer，jimp |
| 前端 | Vue 3（script setup）+ Vite + Element Plus + Pinia + vue-router + axios |
| 数据库 | MySQL 8（utf8mb4），启动时自动建表 + 种子 admin |

## 目录结构

```
├── server\            # 后端 Express（API + 托管前端 dist + 附件静态目录）
│   ├── src\index.js       # 入口：连库 → 自动建表 → 种子 → 监听
│   ├── src\models\        # 8 张表（users/projects/issues/attachments/...）
│   ├── src\routes\        # auth / public / admin / projects / issues / settings
│   ├── src\upload.js      # 附件上传（大小上限即改即生效）
│   └── scripts\           # 契约自测 / 集成冒烟
├── client\            # 前端 Vue3 + Vite
├── scripts\           # 本机/云服务器运维 bat（含数据库一次性迁移脚本）
└── docs\              # API 契约 / 功能测试报告 / 部署指南
```

## 快速开始（本地开发）

前置：Node.js ≥ 18、MySQL 8。

```bash
# 1. 后端
cd server
npm install
copy .env.example .env   # Windows；Linux 用 cp，按注释改数据库账号密码
npm run dev              # 默认监听 8080，首次启动自动建表并创建 admin

# 2. 前端（另开终端）
cd client
npm install
npm run dev              # Vite 已代理 /api 与 /uploads 到 8080
```

浏览器打开 Vite 提示的地址，默认账号 `admin / admin123`（首次登录强制改密）。员工账号由 admin 在「后台管理」创建，无自助注册。

## 配置项（server/.env）

| 变量 | 默认 | 说明 |
|---|---|---|
| `DB_HOST` `DB_PORT` `DB_NAME` `DB_USER` `DB_PASS` | `127.0.0.1` `3306` `bugtracker` `root` `root123456` | MySQL 连接 |
| `JWT_SECRET` | 内置开发值 | **生产必改**为随机长串 |
| `PORT` / `HOST` | `8080` / `0.0.0.0` | 监听端口/地址（也支持 `--port` 命令行覆盖） |
| `APP_NAME` | `BugClose` | 平台名称：浏览器标题、页头 Logo、登录页品牌名 |
| `SHOW_PLAN_DUE_DATES` | `true` | 计划日期/截止日期功能开关；`false` 则提交/编辑/列表/详情全部隐藏 |
| `SHOW_UPDATED_TIME` | `true` | 修改时间显示开关；`false` 则列表与详情不再显示修改时间 |

> 以上配置改动后**重启服务**生效（前端是构建产物，通过免登录接口 `/api/public/config` 运行时读取）。

## 生产部署

### Windows Server（NSSM 服务化）

1. 安装 Node.js 与 MySQL 8，创建数据库 `bugtracker`（utf8mb4）。
2. 拷贝工程到 `D:\bugtracker`：`server`（含 node_modules 或 `npm install --omit=dev`）、`client\dist`。
3. 编辑 `server\.env`：数据库账号、`JWT_SECRET`、`PORT=80`、`APP_NAME` 等。
4. 服务化（[NSSM](https://nssm.cc/)）：
   ```bat
   nssm install BugTrackerApp "C:\Program Files\nodejs\node.exe" "D:\bugtracker\server\src\index.js"
   nssm set BugTrackerApp AppDirectory D:\bugtracker\server
   nssm start BugTrackerApp
   ```
5. 验证：`netstat -ano | findstr :80` 监听中，浏览器访问服务器 IP。

### Linux 云服务器（systemd）

1. 安装 Node.js 与 MySQL 8，创建数据库 `bugtracker`（utf8mb4）。
2. 拷贝工程到 `/opt/bugclose`，`cd server && npm install --omit=dev`，`cd ../client && npm install && npm run build`（或直接使用仓库内的 `client/dist`）。
3. 编辑 `server/.env`（同上）。
4. systemd 单元 `/etc/systemd/system/bugclose.service`：
   ```ini
   [Unit]
   Description=BugClose Issue Tracker
   After=network.target mysql.service

   [Service]
   WorkingDirectory=/opt/bugclose/server
   ExecStart=/usr/bin/node src/index.js
   Restart=always
   EnvironmentFile=/opt/bugclose/server/.env

   [Install]
   WantedBy=multi-user.target
   ```
   ```bash
   systemctl daemon-reload && systemctl enable --now bugclose
   ```
5. 需要 80/443 时在前面套 Nginx 反代到 `127.0.0.1:8080`（`/api`、`/uploads`、前端静态均可由 Node 直接服务，也可只反代根路径）。

> 后端单进程即托管全部内容（API + 前端 dist + 附件目录 `/uploads`），无需额外静态服务器。附件物理文件在 `server/uploads/`，备份时请连同数据库一起备份。

## 数据库与升级

- **初始化**：首次启动 `sequelize.sync()` 自动建全部表 + 种子 admin，无需手工 SQL。
- **版本升级**：历史升级包内含 `scripts/云服务器/迁移-*.bat`（Windows 双击即用），用于给既有库补新增列（如 v6 附件压缩标记、v8 附件排序字段）；`sync()` 不会自动改已有表结构。顺序：停服务 → 覆盖文件 → 执行迁移 → 启服务。
- **备份**：备份数据库 + `server/uploads/` 目录即可完整还原。

## 测试

```bash
cd server
node scripts/test-api.js          # 契约自测（自动重建独立测试库 bugtracker_test + 独立端口实例，不碰主库）
node scripts/test-integration.js  # 集成冒烟（模拟前端真实调用序列）
```

## 许可

本项目以学习/内部使用为目的开源，具体许可由仓库所有者指定（未指定前请勿用于商业再分发）。
