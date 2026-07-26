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
  // 平台名称（浏览器标题/页头/登录页品牌名），.env 配 APP_NAME，重启服务生效
  appName: (process.env.APP_NAME || 'BugClose').trim() || 'BugClose',
  // 计划日期/截止日期功能开关：.env 配 SHOW_PLAN_DUE_DATES=false 则全界面隐藏，重启服务生效
  showPlanDueDates: !['false', '0', 'no', 'off'].includes(
    String(process.env.SHOW_PLAN_DUE_DATES || 'true').trim().toLowerCase()
  ),
  // 修改时间显示开关：.env 配 SHOW_UPDATED_TIME=false 则列表与详情不再显示修改时间，重启服务生效
  showUpdatedTime: !['false', '0', 'no', 'off'].includes(
    String(process.env.SHOW_UPDATED_TIME || 'true').trim().toLowerCase()
  ),
};
