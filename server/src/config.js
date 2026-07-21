// 全局配置：命令行参数 > 环境变量(.env) > 默认值
require('dotenv').config();

function parseCliArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--port') out.port = parseInt(argv[++i], 10);
    else if (arg.startsWith('--port=')) out.port = parseInt(arg.slice(7), 10);
    else if (arg === '--host') out.host = argv[++i];
    else if (arg.startsWith('--host=')) out.host = arg.slice(7);
  }
  return out;
}

const cli = parseCliArgs(process.argv.slice(2));

module.exports = {
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: parseInt(process.env.DB_PORT || '3306', 10),
    name: process.env.DB_NAME || 'bugtracker',
    user: process.env.DB_USER || 'root',
    pass: process.env.DB_PASS || 'root123456',
  },
  jwtSecret: process.env.JWT_SECRET || 'bugtracker-dev-secret-do-not-use-in-prod',
  jwtExpiresIn: '7d',
  // 优先级：命令行 > 环境变量 > 默认 8080
  port: cli.port || parseInt(process.env.PORT || '8080', 10),
  host: cli.host || process.env.HOST || '0.0.0.0',
};
