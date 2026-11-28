const bcrypt = require('bcryptjs');
const { Op } = require('sequelize');
const { User, Issue, IssueComment, IssueLog, Attachment, ProjectMember, toPublicUser } = require('../models');
const { auth, adminOnly } = require('../middleware/auth');
const { createRouter, parsePositiveInt } = require('../middleware/asyncHandler');
const { writeLog } = require('../middleware/log');

const router = createRouter();
router.use(auth, adminOnly);

// GET /api/admin/users
router.get('/users', async (req, res) => {
  const list = await User.findAll({ order: [['id', 'ASC']] });
  res.json({ list: list.map(toPublicUser) });
});

// POST /api/admin/users
router.post('/users', async (req, res) => {
  const { username, displayName, password, role } = req.body || {};
  if (typeof username !== 'string' || !/^\w{4,32}$/.test(username)) {
    return res.status(400).json({ message: '用户名须为 4-32 位字母、数字或下划线' });
  }
  if (!displayName || !String(displayName).trim()) return res.status(400).json({ message: '姓名不能为空' });
  if (String(displayName).trim().length > 50) return res.status(400).json({ message: '姓名不能超过 50 个字符' });
  if (typeof password !== 'string' || password.length < 6) return res.status(400).json({ message: '密码长度不能少于 6 位' });
  if (!['admin', 'staff'].includes(role)) return res.status(400).json({ message: '角色不合法' });
  const exists = await User.findOne({ where: { username } });
  if (exists) return res.status(400).json({ message: '用户名已存在' });
  const user = await User.create({
    username,
    displayName: String(displayName).trim(),
    passwordHash: await bcrypt.hash(password, 10),
    role,
    status: '启用',
    mustChangePassword: true,
  });
  await writeLog(null, req.user.id, '创建员工', `创建账号 ${username}（${user.displayName}）`);
  res.json({ user: toPublicUser(user) });
});

// PUT /api/admin/users/:id
router.put('/users/:id', async (req, res) => {
  const userId = parsePositiveInt(req.params.id);
  if (!userId) return res.status(404).json({ message: '用户不存在' });
  const user = await User.findByPk(userId);
  if (!user) return res.status(404).json({ message: '用户不存在' });
  const { displayName, role, status } = req.body || {};
  const isSelf = user.id === req.user.id;
  if (isSelf && status === '禁用') return res.status(400).json({ message: '不能禁用自己' });
  if (isSelf && role && role !== 'admin') return res.status(400).json({ message: '不能降级自己' });
  if (displayName !== undefined) {
    if (typeof displayName !== 'string' || !displayName.trim()) {
      return res.status(400).json({ message: '姓名不能为空' });
    }
    const trimmed = displayName.trim();
    if (trimmed.length > 50) return res.status(400).json({ message: '姓名不能超过 50 个字符' });
    user.displayName = trimmed;
  }
  if (role !== undefined) {
    if (!['admin', 'staff'].includes(role)) return res.status(400).json({ message: '角色不合法' });
    user.role = role;
  }
  if (status !== undefined) {
    if (!['启用', '禁用'].includes(status)) return res.status(400).json({ message: '状态不合法' });
    user.status = status;
  }
  await user.save();
  await writeLog(null, req.user.id, '编辑员工', `编辑账号 ${user.username}（${user.displayName}）`);
  res.json({ user: toPublicUser(user) });
});

// POST /api/admin/users/:id/reset-password
router.post('/users/:id/reset-password', async (req, res) => {
  const userId = parsePositiveInt(req.params.id);
  if (!userId) return res.status(404).json({ message: '用户不存在' });
  const user = await User.findByPk(userId);
  if (!user) return res.status(404).json({ message: '用户不存在' });
  const { password } = req.body || {};
  if (typeof password !== 'string' || password.length < 6) return res.status(400).json({ message: '密码长度不能少于 6 位' });
  user.passwordHash = await bcrypt.hash(password, 10);
  user.mustChangePassword = true;
  await user.save();
  await writeLog(null, req.user.id, '重置密码', `重置 ${user.username} 的密码`);
  res.json({ message: 'ok' });
});

// DELETE /api/admin/users/:id（彻底删除员工账号；有业务数据的账号拒绝删除，建议禁用）
router.delete('/users/:id', async (req, res) => {
  const userId = parsePositiveInt(req.params.id);
  if (!userId) return res.status(404).json({ message: '用户不存在' });
  const user = await User.findByPk(userId);
  if (!user) return res.status(404).json({ message: '用户不存在' });
  if (user.id === req.user.id) return res.status(400).json({ message: '不能删除自己' });
  if (user.role === 'admin') return res.status(400).json({ message: '不能删除管理员账号' });
  const [issueCnt, commentCnt, logCnt, attCnt] = await Promise.all([
    Issue.count({ where: { [Op.or]: [{ reporterId: user.id }, { assigneeId: user.id }, { updatedBy: user.id }] } }),
    IssueComment.count({ where: { userId: user.id } }),
    // 只统计挂在问题上的日志；登录等全局日志（issueId 为空）不阻止删除，随账号一并清理
    IssueLog.count({ where: { userId: user.id, issueId: { [Op.not]: null } } }),
    Attachment.count({ where: { uploadedBy: user.id } }),
  ]);
  if (issueCnt || commentCnt || logCnt || attCnt) {
    return res.status(400).json({
      message: `该员工存在业务数据（问题 ${issueCnt} / 评论 ${commentCnt} / 日志 ${logCnt} / 附件 ${attCnt}），不能删除，建议改为禁用`,
    });
  }
  await ProjectMember.destroy({ where: { userId: user.id } });
  await IssueLog.destroy({ where: { userId: user.id, issueId: null } });
  await user.destroy();
  await writeLog(null, req.user.id, '删除员工', `彻底删除账号 ${user.username}（${user.displayName}）`);
  res.json({ message: 'ok' });
});

module.exports = router;
