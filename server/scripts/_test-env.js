/**
 * 测试环境自管理：重建独立测试库 + 拉起独立 API 实例
 * 安全红线：禁止对主库 bugtracker 执行 DROP。
 */
const { spawn } = require('child_process');
const path = require('path');
const mysql = require('mysql2/promise');

const MAIN_DB = 'bugtracker';

async function resetDatabase(dbName) {
  if (!/^\w+$/.test(dbName)) throw new Error('非法测试库名: ' + dbName);
  if (dbName === MAIN_DB) throw new Error('禁止重置主库 bugtracker！测试请用独立库（如 bugtracker_test）');
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: parseInt(process.env.DB_PORT || '3306', 10),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASS || 'root123456',
  });
  await conn.query(`DROP DATABASE IF EXISTS \`${dbName}\``);
  await conn.query(`CREATE DATABASE \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.end();
  console.log(`[test-env] 测试库 ${dbName} 已重建`);
}

async function waitReady(base, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await fetch(base + '/api/settings'); // 401 也说明已起来
      return;
    } catch (e) {
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  throw new Error('测试实例启动超时: ' + base);
}

async function startServer({ port, dbName }) {
  const env = {
    ...process.env,
    PORT: String(port),
    DB_NAME: dbName,
    // 默认库连接信息，与 .env 一致
    DB_HOST: process.env.DB_HOST || '127.0.0.1',
    DB_PORT: process.env.DB_PORT || '3306',
    DB_USER: process.env.DB_USER || 'root',
    DB_PASS: process.env.DB_PASS || 'root123456',
    // 钉死外部配置项，保证契约断言不受本机 server/.env 用户配置影响（process.env 优先于 dotenv）
    APP_NAME: 'BugClose',
    SHOW_PLAN_DUE_DATES: 'true',
    SHOW_UPDATED_TIME: 'true',
  };
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'index.js')], {
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (d) => process.stdout.write('[child] ' + d));
  child.stderr.on('data', (d) => process.stderr.write('[child-err] ' + d));
  const base = `http://127.0.0.1:${port}`;
  await waitReady(base);
  console.log(`[test-env] 测试实例已启动 ${base} (DB=${dbName}, pid=${child.pid})`);
  return child;
}

function stopServer(child) {
  if (!child) return;
  try {
    child.kill();
  } catch (e) { /* 忽略 */ }
  // Windows 上确保进程树退出
  try {
    spawn('taskkill', ['/F', '/T', '/PID', String(child.pid)], { stdio: 'ignore' });
  } catch (e) { /* 忽略 */ }
  console.log(`[test-env] 测试实例已停止 (pid=${child.pid})`);
}

module.exports = { resetDatabase, startServer, stopServer };
