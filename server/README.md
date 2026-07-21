# BugTracker Server — Bug 提交管理平台后端

Node.js + Express + Sequelize + MySQL。实现 `docs/API.md`（冻结版）全部契约。

## 目录结构

```
server/
├── .env / .env.example      # 配置（数据库、JWT 密钥、端口）
├── package.json
├── src/
│   ├── index.js             # 入口：连库 → sync 建表 → 种子 → 监听
│   ├── config.js            # 配置：命令行 > 环境变量 > 默认值
│   ├── seed.js              # 幂等种子：admin/admin123 + maxAttachmentSizeMb=10
│   ├── upload.js            # multer：封面/附件上传、扩展名黑名单、动态大小上限
│   ├── models/index.js      # 8 张表 + 关联 + 序列化 + settings 读写
│   ├── middleware/
│   │   ├── auth.js          # JWT 认证（查库校验禁用）、adminOnly、projectMember
│   │   └── log.js           # issue_logs 写入
│   └── routes/
│       ├── auth.js          # 登录 / me / 改密码
│       ├── admin.js         # 员工管理（仅 admin）
│       ├── projects.js      # 项目 CRUD / 概况 / 成员
│       ├── issues.js        # 问题 CRUD / 状态流转 / 评论 / 附件
│       └── settings.js      # 系统配置
├── scripts/test-api.js      # 全流程契约自测（92 项断言）
└── uploads/                 # 附件存储（uuid + 原扩展名，DB 存原始文件名）
```

## 启动 / 停止

### MySQL（本地开发实例）

- Windows 服务方式注册失败（需要管理员权限），当前为**后台进程方式**运行。
- 数据目录：`C:\work\AIWorkSpace\Kimi\WorkBUG\.mysql-data`，端口 3306，root / root123456，库 `bugtracker`（utf8mb4 / utf8mb4_unicode_ci）。

```bat
:: 启动
C:\work\AIWorkSpace\Kimi\WorkBUG\scripts\start-mysql.bat
:: 停止
C:\work\AIWorkSpace\Kimi\WorkBUG\scripts\stop-mysql.bat
```

> 注意：该 MySQL 8.4 实例初始化后首次启动需删除数据目录下的 undo_001/undo_002
> 才能正常拉起（MySQL 已知问题，本脚本初始化时已处理，正常运行后无需再操作）。

### API 服务

```bat
:: 启动（默认 8080，日志写到 server/server.log）
C:\work\AIWorkSpace\Kimi\WorkBUG\scripts\start-server.bat [端口]
:: 停止
C:\work\AIWorkSpace\Kimi\WorkBUG\scripts\stop-server.bat [端口]
```

或直接前台运行：

```bash
cd server
npm install
npm run dev                      # = node src/index.js
node src/index.js --port 7100    # 命令行 > 环境变量 PORT > 默认 8080
node src/index.js --host 127.0.0.1 --port 8080
```

## 配置（.env）

| 变量 | 默认 | 说明 |
|---|---|---|
| DB_HOST / DB_PORT | 127.0.0.1 / 3306 | MySQL 地址 |
| DB_NAME / DB_USER / DB_PASS | bugtracker / root / root123456 | 数据库 |
| JWT_SECRET | dev 默认值 | 生产必须替换，JWT 有效期 7 天 |
| PORT / HOST | 8080 / 0.0.0.0 | 监听地址，命令行 `--port/--host` 可覆盖 |

`.env` 缺失也能启动（全部有默认值）。

## 种子数据

- 账号 `admin` / `admin123`，role=admin，`mustChangePassword=true`（首次登录强制改密）。
- settings：`maxAttachmentSizeMb = 10`。

## 自测

```bash
node scripts/test-api.js            # 默认打 http://127.0.0.1:8080
node scripts/test-api.js http://127.0.0.1:7100
```

覆盖：登录/改密、员工 CRUD 与权限、项目/成员、问题创建（并发 seq 唯一）、
附件（中文名/黑名单/动态大小上限/inline 预览）、状态流转全流程
（未解决→待审核→打回→已解决→已关闭）、评论、操作日志、列表筛选与视图、
项目概况、配置热生效、禁用账号令牌失效、重置密码。最近一次结果见 TEST-RESULTS.md。

## 部署形态

- `/api/**` 接口；`/uploads/**` 附件静态目录（无 index）；`client/dist` 存在时自动托管并 SPA fallback。
- 错误格式统一 `{ "message": "中文描述" }`，状态码 400/401/403/404/500。
