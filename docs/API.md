# API 契约（前后端共同遵守，冻结版）

- Base URL：`/api`
- 认证：除登录与 `/api/public/**` 外所有接口带 `Authorization: Bearer <token>`（JWT）
- 错误格式统一：`{ "message": "中文错误描述" }`，HTTP 状态码 400/401/403/404/500
- 所有枚举字段直接存中文值：
  - `status`: `未解决` / `待审核` / `已解决` / `已关闭`
  - `severity`: `普通` / `紧急` / `严重`（数据库与接口保持原枚举值不变确保存量数据零迁移风险；前端展示文本统一映射为 `低` / `中` / `高`，新建默认「中」即 `紧急`，接口省略 `severity` 时亦默认 `紧急`）
  - `workStatus`: `未开始` / `进行中`
  - 不变式（2026-07-19 起强制）：status ∈ 待审核/已解决/已关闭 时，workStatus 必为 `未开始`（模型层 beforeSave 兜底保证）
  - `type`: `缺陷` / `任务` / `提案`（2026-07-21 由 `需求` 更名；数据库 ENUM 需执行 scripts\云服务器\迁移-问题类型需求改提案.bat 一次性迁移）
- 用户对象统一形状：`{ id, username, displayName, role, status, mustChangePassword }`
  - `role`: `admin` | `staff`；`status`: `启用` | `禁用`

## 公开配置（免登录，2026-07-26 新增）

### GET /api/public/config
- 免登录（登录页也要读）。值来自 `server/.env`，改后**重启服务**生效。
响应：`{ appName: "BugClose", showPlanDueDates: true, showUpdatedTime: true }`
- `appName`：平台名称，对应 `.env` 的 `APP_NAME`（默认 `BugClose`）。前端用它渲染浏览器标题、页头 Logo、登录页品牌名。
- `showPlanDueDates`：计划日期/截止日期功能开关，对应 `.env` 的 `SHOW_PLAN_DUE_DATES`（默认 `true`；配 `false/0/no/off` 即关闭）。关闭时前端隐藏提交问题、编辑问题、任务列表、详情字段面板中的计划/截止日期，且提交/保存时不再传这两个字段（存量数据保留，接口行为不变）。
- `showUpdatedTime`（2026-07-26 新增）：修改时间显示开关，对应 `.env` 的 `SHOW_UPDATED_TIME`（默认 `true`；配 `false/0/no/off` 即关闭）。关闭时前端隐藏任务列表「修改时间」列与详情字段面板「修改时间」行。

## 认证

### POST /api/auth/login
请求：`{ username, password }`
响应：`{ token, user }`
- 账户名不存在返回 401「账户名不存在」；密码错误返回 401「密码错误」（2026-08-15 拆分为具体原因，此前统一 401「用户名或密码错误」）。
- 禁用账号返回 403「账号已被禁用」。

### GET /api/auth/me
响应：`{ user }`

### POST /api/auth/change-password
请求：`{ oldPassword, newPassword }`（新密码 ≥6 位）
响应：`{ message: "ok" }`

## 管理员 - 员工管理（仅 admin）

### GET /api/admin/users
响应：`{ list: [user...] }`（含禁用，按 id 升序）

### POST /api/admin/users
请求：`{ username, displayName, password, role }`（username 唯一，4-32 位字母数字下划线）
响应：`{ user }`

### PUT /api/admin/users/:id
请求：`{ displayName?, role?, status? }`（不能禁用/降级自己）
响应：`{ user }`

### POST /api/admin/users/:id/reset-password
请求：`{ password }`，重置后被重置人 mustChangePassword=true
响应：`{ message: "ok" }`

### DELETE /api/admin/users/:id（2026-07-20 新增）
- 彻底删除员工账号，不可恢复。不能删除自己、不能删除 admin 角色账号。
- 存在业务数据（提交/处理过问题，或有评论、问题日志、附件）的账号返回 400「该员工存在业务数据（…计数），不能删除，建议改为禁用」——登录等全局日志不阻止删除，随账号一并清理；项目成员关系同步清除。
响应：`{ message: "ok" }`。

## 项目

### GET /api/projects?keyword=
- admin 返回全部项目；staff 只返回自己参与的项目。
响应：`{ list: [{ id, name, cover, description, status, memberCount, issueCount, assignedToMeCount, createdAt }] }`
- `cover` 为可访问 URL 或 null；`status`: `正常` | `归档`
- `assignedToMeCount`：该项目内**当前用户的待办**数量（status ∈ 未解决/待审核 中：assignee=当前用户 或 reporter=当前用户且未指派处理人），用于项目卡片红色角标。

### POST /api/projects（admin）
请求：multipart 表单 `name`(必填≤50) `description`(≤500) `coverFile`(可选图片 ≤2MB)
响应：`{ project }`

### PUT /api/projects/:id（admin）
同 POST，另可传 `status`。

### DELETE /api/projects/:id（admin，2026-07-20 新增）
- 彻底删除项目，不可恢复：项目内全部问题及其评论、日志、附件记录随事务级联删除，附件文件与项目封面从磁盘清除，成员关系一并清除；写全局审计日志「删除项目」。
响应：`{ message: "ok" }`。

### GET /api/projects/:id
- 仅 admin 或项目成员可见。
响应：`{ project: { id, name, cover, description, status, createdAt, assignedToMeCount, activeIssueCount }, members: [user...] }`
- `assignedToMeCount`：本项目内**当前用户的待办**数量（同列表口径），用于左侧"我的待办"菜单红色角标。
- `activeIssueCount`（2026-07-26 新增）：本项目内**所有人的** 未解决/待审核 问题总数（不限于当前用户），用于左侧"活动问题"菜单蓝色角标。

### GET /api/projects/:id/overview
响应：
```json
{
  "total": 10, "未解决": 3, "待审核": 2, "已解决": 4, "已关闭": 1,
  "severity": { "普通": 5, "紧急": 3, "严重": 2 },
  "memberCount": 4,
  "latestIssues": [{ "id", "seq", "title", "type", "status", "severity", "reporterName", "createdAt" }]  // 最近5条
}
```

### POST /api/projects/:id/members（admin）
请求：`{ userId }`（重复添加返回 400）
响应：`{ message: "ok" }`

### DELETE /api/projects/:id/members/:userId（admin）
响应：`{ message: "ok" }`

## 问题（issues）

### GET /api/projects/:id/issues
Query：`status, severity, workStatus, type, assigneeId, reporterId, keyword, view, sortBy, sortOrder, page=1, pageSize=20`
- `view`: `all`(默认) | `todo`(我的待办：分配给我 或 我提交但未指派处理人，且 status∈未解决,待审核) | `assigned`(分配给我，**2026-07-26 重定义**：当前处理人是我（任何状态）+ 历史上由我点过「完成」的任务，全部显示，不再按状态过滤) | `active`(活动问题，2026-07-26 新增：本项目内所有人的 未解决/待审核，不限人) | `reported`(我提交的)
- `keyword`（2026-07-26 修复）：**标题 / 描述内容 / 编号** 任一匹配（编号为纯数字精确匹配 seq；此前仅匹配标题，编号搜不到）。
- `sortBy`（2026-07-26 新增）：`seq | type | status | severity | workStatus | createdAt | updatedAt`；`sortOrder`: `asc | desc`（默认 desc）。枚举列按业务顺序排序：type `缺陷→任务→提案`，status `未解决→待审核→已解决→已关闭`，severity `普通→紧急→严重`，workStatus `未开始→进行中`；同值时按编号同向兜底。非法 sortBy 回退默认（seq 倒序）。
- 仅 admin 或项目成员。
响应：`{ total, page, pageSize, list: [issue...] }`
issue 形状：
```json
{
  "id", "seq", "projectId", "title", "type", "description",
  "status", "severity", "workStatus",
  "reporterId", "reporterName", "assigneeId", "assigneeName",
  "planDate", "dueDate", "createdAt", "updatedAt", "updatedByName",
  "attachmentCount"
}
```

### POST /api/projects/:id/issues
请求（JSON）：`{ title(必填≤200), type(必填), severity?(默认 紧急，前端展示为「中」), description(≤2000), assigneeId(前端必填，须为项目成员), planDate?, dueDate? }`
- 初始：status=未解决，workStatus=未开始，reporter=当前用户。
- `planDate`/`dueDate` 如提供须为合法 `YYYY-MM-DD` 日期，否则返回 400。
- 2026-08-15 起前端新建弹窗强制选择处理人（未选则红字提示并自动切到「人员与计划」页签）；服务端保持兼容旧客户端，未强制。
响应：`{ issue }`

### GET /api/issues/:id
响应：
```json
{
  "issue": { "...同上", "projectName" },
  "comments": [{ "id", "userId", "displayName", "content", "createdAt" }],
  "logs": [{ "id", "displayName", "action", "detail", "createdAt" }],
  "attachments": [{ "id", "filename", "size", "mime", "url", "sort", "uploadedBy", "uploadedByName", "createdAt" }]  // 按 sort ASC, id ASC 返回
}
```
- `attachments[].url` 形如 `/uploads/xxx`，图片前端可直接 `<img>` 预览。
- `logs` 按 `id DESC` 返回，最新操作在最上方；同一时间产生的日志也按新增顺序倒序展示。评论仍按 `id ASC` 返回。
- v13 兼容旧单。若有处理人、状态为待审核或已解决，且最后一条流转日志是手动「转交」或「指派」，详情额外返回 `issue.hasLegacyTransfer=true`。普通编辑、评论和附件日志不影响判断。读取时不改状态，已关闭单始终需要提交人或管理员重开。

### PUT /api/issues/:id
- 所有项目成员和 admin 可在任意状态编辑。非成员返回 403。此接口只保存下列业务字段，不能变更处理人、提交人或工作流状态。
- 请求体为 `{ title?, type?, severity?, description?, planDate?, dueDate?, original? }`。新版编辑器只传修改字段，`original` 含这些字段在打开编辑器时的原值。若同一字段已被改为另一值，返回 409，整次字段编辑不写入。旧版省略 `original` 仍可保存。
- 计划日期与截止日期为 `YYYY-MM-DD` 或 `null`，不做时区换算。日期开关关闭时前端不提交日期。
响应：`{ issue }`，写日志「编辑问题」。

### POST /api/issues/:id/comments
请求：`{ content(必填≤2000) }`（项目成员可评论）
响应：`{ comment }`，写日志「评论」。

### POST /api/issues/:id/start
- 仅当前处理人或 admin。未解决且未开始时，工作状态改为进行中。兼容 `hasLegacyTransfer=true` 的旧单，首次开始时记「继续处理」并恢复为未解决、进行中。其他状态返回 400。
响应：`{ issue }`，日志「开始工作」。

### POST /api/issues/:id/pause
- 仅当前处理人（或 admin）。workStatus 进行中→未开始；其他情况 400。
响应：`{ issue }`，日志「暂停工作」。

### POST /api/issues/:id/complete
- 仅当前处理人或 admin。未解决或符合 `hasLegacyTransfer=true` 的旧单可直接完成，无须先开始。每轮均进入待审核、未开始，旧单首次接续时另记「继续处理」。
- **自动转交**：若处理人≠提交人，处理人自动变更为提交人，写日志「自动转交」。
响应：`{ issue }`，日志「完成，提交审核」。

### POST /api/issues/:id/review
- 仅提交人（或 admin），且 status=待审核。
请求：`{ approved: true|false, comment? }`
- approved 为真时进入已解决，否则打回未解决。两种操作都将工作状态设为未开始。
响应：`{ issue }`，日志「审核通过」/「审核打回」。

### POST /api/issues/:id/assign
- 当前处理人、提交人或 admin 可调用。**已关闭问题仅提交人或 admin 可转交并重开**，其他人返回 403。项目访问权限仍须有效。
- 请求体为 `{ assigneeId, expectedStatus?, expectedAssigneeId? }`。目标必须是本项目成员。若传入的原状态或原处理人跟当前值不一致，返回 409。验证失败不改变指派、状态和日志。
- 手动转交给其他人时，恢复为「未解决 / 未开始」。从待审核、已解决、已关闭重新指派给同一人也恢复该状态。未解决且仍指派给原处理人时保留工作进度。
- 已关闭单转交时同时记录「重新开启」。完成后自动交回提交人仍为待审核，不触发手动转交逻辑。
- 成功返回 `{ issue }` 并记录「指派」或「转交」。编辑字段和各项工作流操作均在事务中锁定该问题行并校验，状态与对应操作日志一起提交。

### POST /api/issues/:id/close
- 仅提交人或 admin，且 status≠已关闭。status→已关闭，workStatus→未开始（进行中的任务被关闭时同样强制）。
响应：`{ issue }`，日志「关闭问题」。

### POST /api/issues/:id/reopen
- 仅提交人（创建者）或 admin，且 status=已关闭；仍需具有项目访问权限。其他成员（包括处理人）返回 403，非已关闭状态返回 400。
- status→未解决，workStatus→未开始，保留原处理人及任务内容，更新修改人；重新进入活动问题和相应处理人的待办，可继续编辑、指派及处理。
响应：`{ issue }`，日志「重新开启」。

### DELETE /api/issues/:id（仅 admin，2026-07-19 新增）
- 彻底删除问题，不可恢复：评论、日志、附件记录随事务一并删除，附件文件从磁盘清除；另写一条全局审计日志「删除问题」（含编号与标题）。
- staff 调用返回 403「只有管理员可以删除问题」；删除后再访问详情返回 404。
响应：`{ message: "ok" }`。

## 附件

### POST /api/issues/:id/attachments
- multipart，字段名 `files`，可多文件。
- 单文件大小 ≤ settings.maxAttachmentSizeMb（默认 10，后端强校验，超限 400）。
- 禁止扩展名：.exe .bat .cmd .sh .msi .dll .com .scr .ps1 .vbs .js（后缀不区分大小写）。
- 排序字段（2026-07-26 新增）：新附件 `sort` 取该问题 `max(sort)+1` 起递增；详情附件列表按 `sort ASC, id ASC` 返回。历史数据 sort=0，仍按上传先后展示。
响应：`{ attachments: [...] }`，写日志「上传附件 N 个」。

### PUT /api/issues/:id/attachments/order（2026-07-26 新增）
- 与编辑权限一致，所有项目成员和 admin 都可调整。删除附件仍限有项目访问权限的上传者或 admin。
- 请求：`{ ids: [attachmentId...] }`（≤500，必须全部属于该问题，否则 400）。
- 按数组顺序把附件 `sort` 重写为 1..N（编辑问题拖拽重排已上传图片后持久化）。
响应：`{ message: "ok" }`，写日志「调整附件顺序」。
- 数据库前置：`attachments` 表需有 `sort` 列（云端执行 scripts\云服务器\迁移-v8附件排序字段.bat 一次）。

### GET /api/attachments/:id/download
- 项目成员可下载；图片可直接浏览，其他类型 Content-Disposition: attachment。

### DELETE /api/attachments/:id
- 上传者（且具项目访问权限）或 admin。响应 `{ message: "ok" }`。

### 老图片自动压缩（服务端定时任务，2026-07-22 新增）
- 非接口，无前端入口：服务启动 30 秒后首跑，之后每 24 小时自动执行一次。
- 规则：所属问题创建时间**超过 2 个月**的图片附件（image/*），压缩至约一半体积——超过 1600px 宽先等比缩小，JPEG 质量 50；无透明通道的 PNG/BMP 转 JPEG（storedName 扩展名随之改 .jpg）；带透明通道的 PNG 保持 PNG（缩放 + 最高压缩级别）；<100KB、gif/webp 等格式跳过。
- 幂等：`attachments.compressed` 标记（0→1），压缩或跳过后不再重复处理；库中 `size`/`mime`/`storedName` 同步更新，下载与预览不受影响。
- 结果输出到后端日志（server.log）：`[图片压缩] 扫描 N，压缩 N，跳过 N，失败 N，节省 X MB`。
- 数据库前置：`attachments` 表需有 `compressed` 列（云端执行 scripts\云服务器\迁移-v6附件压缩标记字段.bat 一次）。

## 系统配置

### GET /api/settings
- 任何登录用户可读（前端上传前校验用）。
响应：`{ maxAttachmentSizeMb: 10 }`

### PUT /api/settings（admin）
请求：`{ maxAttachmentSizeMb }`（1-1024 整数）
响应：`{ maxAttachmentSizeMb }`

## 部署形态（重要）

- 后端 Express 同时托管：
  - `/api/**` 接口
  - `/uploads/**` 附件静态目录（上传到 `<server>/uploads`）
  - `client/dist` 前端构建产物（SPA fallback 到 index.html）
- 端口：环境变量 `PORT`，默认 `8080`；同时支持命令行 `--port 7100 --host 0.0.0.0` 参数覆盖（`npm run dev` 需能透传）。
- 数据库：MySQL，库名 `bugtracker`，字符集 utf8mb4；启动时 `sequelize.sync()` 自动建表并种子 admin（username `admin`，password `admin123`，mustChangePassword=true）和默认 settings。
- 前端 Vite dev 代理：`/api` 与 `/uploads` → `http://localhost:8080`。
