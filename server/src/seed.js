const bcrypt = require('bcryptjs');
const { sequelize, User, Setting } = require('./models');

// 幂等种子：admin 账号 + 默认系统配置
async function ensureSeed() {
  const admin = await User.findOne({ where: { username: 'admin' } });
  if (!admin) {
    await User.create({
      username: 'admin',
      passwordHash: await bcrypt.hash('admin123', 10),
      displayName: '系统管理员',
      role: 'admin',
      status: '启用',
      mustChangePassword: true,
    });
    console.log('[seed] 创建 admin 账号（admin / admin123，首次登录需改密码）');
  }
  const sizeSetting = await Setting.findByPk('max_attachment_size_mb');
  if (!sizeSetting) {
    await Setting.create({ key: 'max_attachment_size_mb', value: '10' });
    console.log('[seed] 写入默认配置 maxAttachmentSizeMb=10');
  }
}

// 独立执行：node src/seed.js
if (require.main === module) {
  (async () => {
    await sequelize.authenticate();
    await sequelize.sync();
    await ensureSeed();
    console.log('[seed] 完成');
    process.exit(0);
  })().catch((e) => {
    console.error('[seed] 失败:', e);
    process.exit(1);
  });
}

module.exports = { ensureSeed };
