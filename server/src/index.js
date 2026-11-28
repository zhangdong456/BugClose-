const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const config = require('./config');
const { sequelize, ensureIndexes } = require('./models');
const { ensureSeed } = require('./seed');
const { uploadsDir } = require('./upload');

const authRoutes = require('./routes/auth');
const publicRoutes = require('./routes/public');
const adminRoutes = require('./routes/admin');
const projectRoutes = require('./routes/projects');
const issueRoutes = require('./routes/issues');
const settingsRoutes = require('./routes/settings');
const { scheduleImageCompression } = require('./imageCompress');

async function main() {
  // 1. 连接 MySQL
  await sequelize.authenticate();
  console.log(`[db] MySQL 连接成功 ${config.db.host}:${config.db.port}/${config.db.name}`);

  // 2. 建表 & 幂等补建缺失的性能索引（不改表结构列，不触碰任何存量数据）
  await sequelize.sync();
  await ensureIndexes();
  console.log('[db] 数据表同步完成');

  // 3. 种子数据（admin / 默认 settings）
  await ensureSeed();

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  // API 路由
  app.use('/api/auth', authRoutes);
  app.use('/api/public', publicRoutes); // 免登录：appName / showPlanDueDates
  app.use('/api/admin', adminRoutes);
  app.use('/api/projects', projectRoutes);
  app.use('/api', issueRoutes); // 内含 /projects/:id/issues、/issues/:id、/attachments/:id
  app.use('/api/settings', settingsRoutes);

  // API 404
  app.use('/api', (req, res) => res.status(404).json({ message: '接口不存在' }));

  // 附件静态目录（不设 index，加安全响应头防上传 HTML/SVG 直接打开执行脚本）
  app.use('/uploads', (req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (/\.(html?|xhtml)$/i.test(req.path)) {
      res.setHeader('Content-Disposition', 'attachment');
    } else if (/\.(svg|xml)$/i.test(req.path)) {
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    }
    next();
  }, express.static(uploadsDir, { index: false }));

  // 前端构建产物托管 + SPA fallback（dist 不存在时跳过）
  const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.use((req, res, next) => {
      if (req.method !== 'GET') return next();
      if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) return next();
      res.sendFile(path.join(clientDist, 'index.html'));
    });
    console.log(`[web] 托管前端静态目录 ${clientDist}`);
  } else {
    console.log('[web] client/dist 不存在，跳过前端静态托管');
  }

  // 统一错误处理
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error('[error]', err);
    if (res.headersSent) return next(err);
    res.status(err.status || 500).json({ message: err.expose ? err.message : '服务器内部错误' });
  });

  // 4. 监听端口（命令行 > 环境变量 > 默认 8080）
  app.listen(config.port, config.host, () => {
    console.log(`[server] BugTracker API 已启动: http://${config.host}:${config.port}`);
  });

  // 5. 老图片自动压缩：超 2 个月任务的图片压缩约一半体积（启动 30s 后首跑，之后每 24h）
  scheduleImageCompression();
}

main().catch((e) => {
  console.error('[fatal] 启动失败:', e);
  process.exit(1);
});
