const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../config');
const { User, toPublicUser } = require('../models');
const { auth } = require('../middleware/auth');
const { createRouter } = require('../middleware/asyncHandler');
const { writeLog } = require('../middleware/log');

const router = createRouter();

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
    return res.status(400).json({ message: '用户名和密码不能为空' });
  }
  const user = await User.findOne({ where: { username } });
  if (!user) return res.status(401).json({ message: '账户名不存在' });
  if (!(await bcrypt.compare(password, user.passwordHash))) {
    return res.status(401).json({ message: '密码错误' });
  }
  if (user.status === '禁用') return res.status(403).json({ message: '账号已被禁用' });
  const token = jwt.sign({ id: user.id, role: user.role }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
  await writeLog(null, user.id, '登录', `${user.displayName} 登录系统`);
  res.json({ token, user: toPublicUser(user) });
});

// GET /api/auth/me
router.get('/me', auth, (req, res) => {
  res.json({ user: toPublicUser(req.user) });
});

// POST /api/auth/change-password
router.post('/change-password', auth, async (req, res) => {
  const { oldPassword, newPassword } = req.body || {};
  if (typeof oldPassword !== 'string' || typeof newPassword !== 'string' || !oldPassword || !newPassword) {
    return res.status(400).json({ message: '旧密码和新密码不能为空' });
  }
  if (newPassword.length < 6) return res.status(400).json({ message: '新密码长度不能少于 6 位' });
  if (!(await bcrypt.compare(oldPassword, req.user.passwordHash))) {
    return res.status(400).json({ message: '旧密码错误' });
  }
  req.user.passwordHash = await bcrypt.hash(newPassword, 10);
  req.user.mustChangePassword = false;
  await req.user.save();
  res.json({ message: 'ok' });
});

module.exports = router;
