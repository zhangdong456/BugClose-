# 阿里云 Windows Server 部署指南（Bug 提交管理平台）

> 面向没有运维经验的使用者。照着每一步做即可从零部署到能通过公网访问。
> 全程只需要：一台阿里云 ECS（Windows）、一个浏览器、远程桌面（mstsc）。

---

## 0. 你需要准备什么

| 项 | 说明 |
|---|---|
| 阿里云账号 | 已实名认证 |
| 工程文件 | 本项目的 `server` 和 `client` 两个目录（见第 4 节） |
| 本地电脑 | Windows 自带"远程桌面连接"（按 Win 键搜 mstsc） |

---

## 1. 购买阿里云 ECS + 安全组放行端口

### 1.1 购买建议

1. 打开阿里云控制台 → 云服务器 ECS → 创建实例。
2. 推荐配置（20 人以内团队足够）：
   - 地域：选离公司最近的（如 华东1 杭州）
   - 实例规格：共享型 `ecs.s6-c1m2.small`（1 核 2G）起步；预算充足选 2 核 4G 更流畅
   - 镜像：**Windows Server 2022 数据中心版 64 位中文版**（2019 也可以）
   - 系统盘：高效云盘 40GB 起步（附件多的话选 100GB）
   - 带宽：按固定带宽 1~5 Mbps，或按使用流量付费
   - 登录密码：设置一个 **强密码并记下来**（远程桌面用，账号是 `Administrator`）
3. 付款后等 1~2 分钟实例状态变为"运行中"，记下**公网 IP**（下文用 `<服务器IP>` 代指）。

### 1.2 安全组放行端口

ECS 控制台 → 实例详情 → 安全组 → 配置规则 → 入方向 → 手动添加：

| 端口 | 授权对象 | 用途 |
|---|---|---|
| 3389 | 你的办公网络 IP（不要填 0.0.0.0/0） | 远程桌面 |
| **80** | 0.0.0.0/0 | 网站访问（本指南让后端直接监听 80 端口） |

> ⚠️ **3306（MySQL）绝对不要对公网开放**。MySQL 只给本机的 Node.js 用，不需要加任何安全组规则。
> 如果坚持用 8080 端口跑网站，就把 8080 也放行，访问地址变成 `http://<服务器IP>:8080`。

### 1.3 远程桌面登录服务器

本地按 Win+R 输入 `mstsc` → 计算机填 `<服务器IP>` → 用户名 `Administrator` → 输入 1.1 设置的密码。
看到 Windows 桌面即成功。下文所有"在服务器上"的操作都在这个远程桌面里进行。

---

## 2. 安装 MySQL 8

1. 在服务器上打开浏览器，下载 MySQL 安装器：
   `https://dev.mysql.com/downloads/installer/` → 选 **mysql-installer-community-8.x.x.x.msi**（300 多 MB 那个，离线版）。
2. 双击运行，安装类型选 **Server only**（只装服务器）→ Next → Execute。
3. 一路 Next，到 **Type and Networking** 页保持默认（端口 3306）。
4. 认证方式页保持默认（Use Strong Password Encryption）。
5. **Accounts and Roles** 页：设置 root 密码，例如 `Root@2026`（**记下来**，下文用 `<数据库密码>` 代指）→ Next。
6. Windows Service 页保持默认（服务名 `MySQL84`，**勾选开机自启**，默认已勾）→ Next → Execute → Finish。
   > MySQL 安装器已经把它注册成 Windows 服务并开机自启，之后不用管它了。
7. 建数据库：开始菜单打开 **MySQL 8.x Command Line Client**，输入 root 密码，执行：

```sql
CREATE DATABASE bugtracker CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
SHOW DATABASES;
```

看到列表里有 `bugtracker` 即成功。

---

## 3. 安装 Node.js LTS

1. 服务器浏览器打开 `https://nodejs.org/` → 下载 **LTS** 版 Windows Installer (.msi, 64-bit)。
2. 双击一路 Next 安装（保持勾选 Add to PATH）。
3. 验证：开始菜单搜 `cmd` 打开命令提示符，执行：

```bat
node -v
npm -v
```

能显示版本号（如 v22.x）即成功。

---

## 4. 拷贝工程到服务器

**要拷的目录**（从开发机打包这两个文件夹，用远程桌面直接复制粘贴即可，远程桌面支持剪贴板互通）：

```
server\        ← 后端代码（不要拷 node_modules 和 uploads）
client\        ← 前端代码（含 client\dist 构建产物）
```

- ⚠️ **不要拷 `server\node_modules`**（几百 MB 且平台相关），到服务器上重新 `npm install`。
- ⚠️ 拷 `client` 前，确认 `client\dist` 存在且是最新的。没有的话在开发机执行一次：

```bat
cd client
npm install
npm run build
```

- 建议在服务器上放到 `D:\bugtracker\` 目录下，最终结构：

```
D:\bugtracker\
├── server\
│   ├── src\  scripts\  package.json  .env（第 5 节创建）
└── client\
    └── dist\   ← 后端会自动托管这个目录
```

---

## 5. 配置 server\.env

在服务器 `D:\bugtracker\server\` 下新建文件 `.env`（用记事本，保存时编码选 UTF-8，文件名就是 `.env`）：

```ini
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=bugtracker
DB_USER=root
DB_PASS=<数据库密码>
JWT_SECRET=<换成一长串随机字符>
PORT=80
```

- `JWT_SECRET` 生成方法（在 cmd 里执行，会输出一串随机字符，复制粘贴过来）：

```bat
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

- 端口说明：`PORT=80` 则访问地址是 `http://<服务器IP>`；改成 `8080` 则是 `http://<服务器IP>:8080`（记得安全组放行对应端口）。

---

## 6. 安装依赖 & 首次启动验证

在 cmd 里执行：

```bat
cd /d D:\bugtracker\server
npm install
node src\index.js
```

首次启动会自动完成：**建表 → 种子数据（admin/admin123 + 附件上限 10MB）**，看到下面输出即成功：

```
[db] MySQL 连接成功 127.0.0.1:3306/bugtracker
[db] 数据表同步完成
[seed] 创建 admin 账号（admin / admin123，首次登录需改密码）
[web] 托管前端静态目录 D:\bugtracker\client\dist
[server] BugTracker API 已启动: http://0.0.0.0:80
```

**验证**：本地浏览器打开 `http://<服务器IP>`，应看到登录页。用 `admin` / `admin123` 登录，系统会**强制要求修改密码**，改完即进入系统。

> 先在服务器本机浏览器开 `http://127.0.0.1` 验证；不通说明程序问题，通但外网不通说明是安全组/防火墙问题（见第 8 节）。
> 验证完在 cmd 按 `Ctrl+C` 停掉，下一步把它注册成开机自启的服务。

---

## 7. 用 NSSM 注册成 Windows 服务（开机自启）

> MySQL 已经是服务了，这一步只处理 Node.js 后端。

1. 服务器浏览器下载 NSSM：`https://nssm.cc/release/nssm-2.24.zip`，解压，取其中 `win64\nssm.exe` 放到 `D:\bugtracker\`。
2. 管理员身份打开 cmd（开始菜单搜 cmd → 右键"以管理员身份运行"），执行：

```bat
D:\bugtracker\nssm.exe install BugTrackerApp "C:\Program Files\nodejs\node.exe" "D:\bugtracker\server\src\index.js"
D:\bugtracker\nssm.exe set BugTrackerApp AppDirectory "D:\bugtracker\server"
D:\bugtracker\nssm.exe set BugTrackerApp AppStdout "D:\bugtracker\server\service.log"
D:\bugtracker\nssm.exe set BugTrackerApp AppStderr "D:\bugtracker\server\service.log"
D:\bugtracker\nssm.exe set BugTrackerApp Start SERVICE_AUTO_START
D:\bugtracker\nssm.exe start BugTrackerApp
```

3. 验证：`D:\bugtracker\nssm.exe status BugTrackerApp` 显示 `SERVICE_RUNNING`，浏览器再开 `http://<服务器IP>` 能访问即可。以后重启服务器它会自动起来。

常用维护命令：

```bat
nssm stop BugTrackerApp      :: 停止
nssm restart BugTrackerApp   :: 重启（改了 .env 或升级代码后）
nssm remove BugTrackerApp    :: 卸载服务
```

也可以直接使用项目自带的三个维护脚本（`scripts\云服务器\`，GBK 编码，双击即用，自动请求管理员权限）：
- `重启数据库.bat`：重启 MySQL84 服务（自动识别 MySQL84/MySQL80/MySQL 服务名）
- `关闭重启服务器.bat`：通过 NSSM 重启 BugTrackerApp 后端服务并显示状态
- `删除修复旧的脏数据.bat`：清理「已完结但工作状态=进行中」的历史脏数据（2026-07-19 Bug 修复配套，执行一次即可）

---

## 8. 外网访问验证 & 常见问题排查

### 验证清单

1. 服务器本机 `http://127.0.0.1` 能开 → 程序 OK
2. 外网 `http://<服务器IP>` 能开 → 部署完成
3. admin 登录 → 强制改密码 → 后台管理建员工/项目 → 员工账号登录提交问题 → 全流程走一遍

### 常见问题

**① 外网打不开，服务器本机能打开**
- 检查安全组是否放行 80（或 8080）端口（1.2 节）。
- 检查 Windows 防火墙：控制面板 → Windows Defender 防火墙 → 高级设置 → 入站规则 → 新建规则 → 端口 → TCP 80 → 允许连接。

**② 服务器本机也打不开**
- cmd 执行 `D:\bugtracker\nssm.exe status BugTrackerApp` 看服务是否在跑；不在跑就手动 `node src\index.js` 前台跑一次看报错。
- 报错 `Access denied for user` → `.env` 里数据库密码不对。
- 报错 `ECONNREFUSED 3306` → MySQL 服务没起：开始菜单搜"服务"，找到 MySQL84 启动它。
- 报错 `Unknown database 'bugtracker'` → 第 2.7 步没做，去建库。

**③ 端口被占用（启动报错 EADDRINUSE）**
- 80 端口可能被 IIS 占用：开始菜单搜"服务" → 找到 `World Wide Web Publishing Service`（W3SVC）→ 停止并设为手动；或改用 `PORT=8080`。

**④ 附件上传失败 / 提示大小超限**
- 系统配置里的上限（后台管理 → 系统配置）默认 10MB，可调到最大 1024MB，保存立即生效。
- 上传被 400 拒绝且提示扩展名 → `.exe/.bat/.js` 等危险类型是设计禁止的。
- 若以后加了 nginx/IIS 反代遇到 413，需要在反代层调大 body 限制（直连 Node 不会有 413）。

**⑤ 忘记 admin 密码**
- 打开 MySQL Command Line Client，执行（把密码重置为 `admin123`，下次登录会强制改密）：

```sql
USE bugtracker;
UPDATE users SET password_hash='$2a$10$1.NHYIwWsNnF5oACsxVbQOGxXjfgm6anmtA79iPB3yYl0tNr4wM8u', must_change_password=1 WHERE username='admin';
```

> 上面的哈希就是 `admin123` 的 bcrypt 值。更稳妥的做法是用管理员账号登录后台直接"重置密码"；这里是连后台都进不去时的兜底 SQL。

**⑥ 改密后所有人被踢下线 / 想强制重登**
- 改 `.env` 的 `JWT_SECRET` 后重启服务即可（所有旧 token 失效）。

---

## 9. 可选：域名 + HTTPS

1. **域名备案**：服务器在中国大陆，域名必须先在阿里云完成 ICP 备案（控制台 → 备案系统，约 2~20 个工作日），未备案域名无法解析到国内 ECS 的 80/443。
2. 备案后：域名解析 A 记录指向 `<服务器IP>`。
3. **HTTPS** 两种做法（二选一）：
   - **nginx for Windows**（推荐）：下载 `https://nginx.org/en/download.html` 的 Windows 版，申请免费证书（阿里云 SSL 证书服务有免费额度），nginx 监听 443 做 SSL 终止，反向代理到 `http://127.0.0.1:8080`（此时 `.env` 改 `PORT=8080`）。
   - **IIS 反向代理**：装 IIS + URL Rewrite + Application Request Routing 模块，同样 443 终结 SSL 转发到 8080。
4. 内网使用（不绑域名）可以跳过本节，直接 `http://<服务器IP>` 用。

---

## 10. 日常维护

### 备份（建议每周一次）

```bat
:: 数据库备份（cmd 执行，会在当前目录生成 backup.sql）
"C:\Program Files\MySQL\MySQL Server 8.4\bin\mysqldump.exe" -u root -p bugtracker > D:\backup\bugtracker-%date:~0,4%%date:~5,2%%date:~8,2%.sql

:: 附件备份：把 D:\bugtracker\server\uploads 整个目录复制走
xcopy D:\bugtracker\server\uploads D:\backup\uploads\ /E /I /Y
```

恢复数据库：

```bat
"C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe" -u root -p bugtracker < D:\backup\bugtracker-20260719.sql
```

### 升级流程（拿到新版本代码后）

```bat
D:\bugtracker\nssm.exe stop BugTrackerApp
:: 1) 备份数据库和 uploads（见上）
:: 2) 覆盖 server\src、client\dist（dist 在开发机 npm run build 生成）
cd /d D:\bugtracker\server
npm install            :: 依赖有变化时执行，没变化可跳过
D:\bugtracker\nssm.exe start BugTrackerApp
```

启动时会自动 `sync` 建缺失的表/字段，无需手动执行 SQL。

### 日志

- 应用日志：`D:\bugtracker\server\service.log`（NSSM 写入）
- MySQL 日志：服务管理器里 MySQL84 的属性可查数据目录下的 `.err` 文件

---

## 附：部署后首次使用 checklist

1. ✅ `http://<服务器IP>` 打开登录页
2. ✅ admin/admin123 登录 → 强制改密码
3. ✅ 后台管理 → 员工管理：创建员工账号
4. ✅ 后台管理 → 项目管理：创建项目 → 项目详情 → 成员管理：把员工加入项目
5. ✅ 后台管理 → 系统配置：按需调整附件大小上限
6. ✅ 员工账号登录 → 提交问题（带附件）→ 流转全套走一遍
