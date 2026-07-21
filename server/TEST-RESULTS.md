# API 契约自测结果

- 日期：2026-07-19（2026-07-19 更新：新增「分配给我」角标 assignedToMeCount 测试）
- 环境：Windows + MySQL 8.4.9（127.0.0.1:3306）+ Node v24.15.0
- 目标：自管理模式 —— 脚本自动重建独立测试库 `bugtracker_test`（**绝不触碰主库 bugtracker**）并在 8090 端口拉起独立 API 实例，测完自动停止
- 脚本：`server/scripts/test-api.js`（契约）、`server/scripts/test-integration.js`（集成冒烟）
- **结果：契约 104 项断言全部通过；集成冒烟 40 项断言全部通过；合计 144/144，0 失败**

## 运行方式

```bash
node scripts/test-api.js            # 自管理：重建 bugtracker_test + 起 8090 实例
node scripts/test-integration.js    # 同上
node scripts/test-api.js http://127.0.0.1:8080   # 外部模式：打已运行实例（需库干净）
```

安全红线：`scripts/_test-env.js` 内置守卫，禁止对主库 `bugtracker` 执行 DROP。

## 覆盖明细（按模块）

| 模块 | 通过项 | 关键场景 |
|---|---|---|
| 认证 | 5 | 错误密码 401；admin 登录（mustChangePassword=true）；/me；无 token 401 |
| 员工管理 | 12 | 创建 A/B/C；重复/非法 username 400；列表按 id 升序含禁用；改密（旧密码错/新密码短 400）；staff 访问 admin 接口 403 |
| 项目管理 | 12 | 含封面/无封面创建；staff 创建 403；缺 name 400；成员添加/重复 400/404；非成员 403 与空列表；memberCount/issueCount；关键字搜索；归档 |
| 问题创建 | 7 | 非成员 403；缺标题/非法类型/指派非成员 400；seq 项目内自增；并发 4 个 seq 唯一连续（唯一索引+事务） |
| 附件 | 8 | 多文件含中文名；.EXE 大写黑名单 400；非成员上传 403；图片 inline / 文本 attachment；非成员下载 403、未登录 401；/uploads 静态直出 |
| 状态流转 | 15 | 未解决→开始（进行中）→转交（回未开始）→开始→完成（待审核）→打回（未解决）→完成→审核通过（已解决）→关闭（已关闭）；越权 403；非法流转 400 |
| 评论/日志/详情 | 5 | 成员评论、空评论 400、非成员 403；详情四段结构；日志含 创建/上传附件 2 个/开始工作/转交给 张三/完成提交审核/审核打回/审核通过/关闭/评论 |
| 列表筛选 | 5 | view=reported/assigned；status 筛选；keyword+分页；attachmentCount |
| 项目概况 | 1 | total=6、已关闭=1、memberCount=2、latestIssues=5、severity 分布 |
| 编辑权限 | 2 | 非提交人/处理人 403；提交人编辑成功 |
| 系统配置 | 7 | 任意用户读；staff 写 403；非法值 400；改 1MB 后 2MB 附件被拒（提示「附件大小超过限制（当前上限 1 MB）」）；512KB 立即可传（配置热生效）；恢复 10MB |
| 附件删除 | 2 | 非上传者 403；上传者删除成功 |
| 禁用/重置 | 8 | 不能禁用/降级自己 400；禁用后登录 403「账号已被禁用」；已有 token 立即失效；启用恢复；重置密码后 mustChangePassword=true |
| 分配给我角标（assignedToMeCount） | 12 | 初始 0 且字段存在；B 视角列表/详情=2（2 个指派给 B）；A 视角列表/详情=1（1 个指派自己，1 个不指派不计）；未参与项目 C 视角列表不含该项目（=0）；转交后 B=1/A=2 实时变化；关闭后仍计入（口径含所有状态）。列表接口为一次 GROUP BY 聚合查询，无 N+1 |

## 附加验证

- `node src/index.js --port 7100`：命令行端口覆盖生效，登录接口正常（已验证后停止）。
- `client/dist` 存在时自动托管：`GET /` → 200，`GET /some/spa/route` → 200（SPA fallback）。

## 与契约的偏差

无。全部路由、字段、枚举、权限规则按 `docs/API.md` 逐条实现并通过断言。

## 复现步骤

```bat
C:\work\AIWorkSpace\Kimi\WorkBUG\scripts\start-mysql.bat
C:\work\AIWorkSpace\Kimi\WorkBUG\scripts\start-server.bat
cd C:\work\AIWorkSpace\Kimi\WorkBUG\server
node scripts\test-api.js
C:\work\AIWorkSpace\Kimi\WorkBUG\scripts\stop-server.bat
```

> 说明：自管理模式下脚本每次运行都会自动重建 `bugtracker_test` 并拉起独立实例，
> 幂等性自动保证，无需手工清库。外部模式（传 baseUrl）则要求目标库干净。
