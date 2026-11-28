const path = require('path');
const fs = require('fs');
const { Op } = require('sequelize');
const { sequelize, Project, ProjectMember, Issue, IssueComment, IssueLog, Attachment, User, toPublicUser } = require('../models');
const { auth, adminOnly, projectMember } = require('../middleware/auth');
const { createRouter, parsePositiveInt } = require('../middleware/asyncHandler');
const { coverUpload, uploadsDir } = require('../upload');
const { writeLog } = require('../middleware/log');

const router = createRouter();
router.use(auth);

function projectJson(p) {
  const j = p.toJSON ? p.toJSON() : p;
  return {
    id: j.id,
    name: j.name,
    cover: j.cover || null,
    description: j.description,
    status: j.status,
    memberCount: j.memberCount !== undefined ? Number(j.memberCount) : undefined,
    issueCount: j.issueCount !== undefined ? Number(j.issueCount) : undefined,
    assignedToMeCount: j.assignedToMeCount !== undefined ? Number(j.assignedToMeCount) : undefined,
    activeIssueCount: j.activeIssueCount !== undefined ? Number(j.activeIssueCount) : undefined,
    createdAt: j.createdAt,
  };
}

function unlinkUploadedCover(req) {
  if (req.file && req.file.path) {
    fs.promises.unlink(req.file.path).catch(() => {});
  }
}

function unlinkStoredCover(coverUrl) {
  if (!coverUrl) return;
  const stored = String(coverUrl).replace(/^\/uploads\//, '');
  if (stored && !stored.includes('..') && !stored.includes('/') && !stored.includes('\\')) {
    fs.promises.unlink(path.join(uploadsDir, stored)).catch(() => {});
  }
}

// 「我的待办」口径（2026-07-19 修订）：未解决/待审核 中，指派给我的 + 我提交但未指派处理人的
function todoWhere(userId) {
  return {
    status: { [Op.in]: ['未解决', '待审核'] },
    [Op.or]: [
      { assigneeId: userId },
      { reporterId: userId, assigneeId: null },
    ],
  };
}

// 各项目中「指定用户的待办」问题数：一次 GROUP BY 聚合查询，避免 N+1
// 角标 assignedToMeCount 的口径 = 我的待办
async function assignedCountByProject(userId, projectIds = null) {
  if (Array.isArray(projectIds) && projectIds.length === 0) return new Map();
  const where = todoWhere(userId);
  if (Array.isArray(projectIds)) where.projectId = { [Op.in]: projectIds };
  const rows = await Issue.findAll({
    attributes: ['projectId', [sequelize.fn('COUNT', sequelize.col('id')), 'cnt']],
    where,
    group: ['projectId'],
    raw: true,
  });
  return new Map(rows.map((r) => [r.projectId, Number(r.cnt)]));
}

// GET /api/projects?keyword=
router.get('/', async (req, res) => {
  const where = {};
  if (req.query.keyword) where.name = { [Op.like]: `%${req.query.keyword}%` };
  if (req.user.role !== 'admin') {
    const memberships = await ProjectMember.findAll({ where: { userId: req.user.id }, attributes: ['projectId'], raw: true });
    if (memberships.length === 0) return res.json({ list: [] });
    where.id = { [Op.in]: memberships.map((m) => m.projectId) };
  }
  const list = await Project.findAll({ where, order: [['id', 'ASC']] });
  if (list.length === 0) return res.json({ list: [] });

  const projectIds = list.map((p) => p.id);
  const [memberRows, issueRows, countMap] = await Promise.all([
    ProjectMember.findAll({
      attributes: ['projectId', [sequelize.fn('COUNT', sequelize.col('user_id')), 'cnt']],
      where: { projectId: { [Op.in]: projectIds } },
      group: ['projectId'],
      raw: true,
    }),
    Issue.findAll({
      attributes: ['projectId', [sequelize.fn('COUNT', sequelize.col('id')), 'cnt']],
      where: { projectId: { [Op.in]: projectIds } },
      group: ['projectId'],
      raw: true,
    }),
    assignedCountByProject(req.user.id, projectIds),
  ]);
  const memberMap = new Map(memberRows.map((r) => [r.projectId, Number(r.cnt)]));
  const issueMap = new Map(issueRows.map((r) => [r.projectId, Number(r.cnt)]));

  res.json({
    list: list.map((p) => ({
      ...projectJson(p),
      memberCount: memberMap.get(p.id) || 0,
      issueCount: issueMap.get(p.id) || 0,
      assignedToMeCount: countMap.get(p.id) || 0,
    })),
  });
});

function validateProjectBody(req, res) {
  const { name, description, status } = req.body || {};
  if (!name || !String(name).trim()) {
    res.status(400).json({ message: '项目名称不能为空' });
    return false;
  }
  if (String(name).length > 50) {
    res.status(400).json({ message: '项目名称不能超过 50 个字符' });
    return false;
  }
  if (description !== undefined && String(description).length > 500) {
    res.status(400).json({ message: '项目描述不能超过 500 个字符' });
    return false;
  }
  if (status !== undefined && !['正常', '归档'].includes(status)) {
    res.status(400).json({ message: '项目状态不合法' });
    return false;
  }
  return true;
}

// POST /api/projects（admin）
router.post('/', adminOnly, coverUpload, async (req, res) => {
  if (!validateProjectBody(req, res)) {
    unlinkUploadedCover(req);
    return;
  }
  const { name, description } = req.body;
  let project;
  try {
    project = await Project.create({
      name: String(name).trim(),
      description: description || '',
      cover: req.file ? `/uploads/${req.file.filename}` : null,
    });
  } catch (e) {
    unlinkUploadedCover(req);
    throw e;
  }
  // 创建者（当前管理员）自动加入项目成员
  await ProjectMember.findOrCreate({ where: { projectId: project.id, userId: req.user.id } });
  await writeLog(null, req.user.id, '创建项目', `创建项目「${project.name}」`);
  res.json({ project: projectJson(project) });
});

// GET /api/projects/:id
router.get('/:id', projectMember('id'), async (req, res) => {
  const projectId = parsePositiveInt(req.params.id);
  if (!projectId) return res.status(404).json({ message: '项目不存在' });
  const project = await Project.findByPk(projectId);
  if (!project) return res.status(404).json({ message: '项目不存在' });
  const [members, assignedToMeCount, activeIssueCount] = await Promise.all([
    ProjectMember.findAll({
      where: { projectId: project.id },
      include: [{ model: User, as: 'user' }],
      order: [['userId', 'ASC']],
    }),
    Issue.count({ where: { projectId: project.id, ...todoWhere(req.user.id) } }),
    // 活动问题角标（2026-07-26）：本项目内所有人的 未解决/待审核 总数
    Issue.count({ where: { projectId: project.id, status: { [Op.in]: ['未解决', '待审核'] } } }),
  ]);
  res.json({
    project: { ...projectJson(project), assignedToMeCount, activeIssueCount },
    members: members.map((m) => toPublicUser(m.user)).filter(Boolean),
  });
});

// PUT /api/projects/:id（admin）
router.put('/:id', adminOnly, coverUpload, async (req, res) => {
  const projectId = parsePositiveInt(req.params.id);
  if (!projectId) {
    unlinkUploadedCover(req);
    return res.status(404).json({ message: '项目不存在' });
  }
  let project;
  try {
    project = await Project.findByPk(projectId);
  } catch (e) {
    unlinkUploadedCover(req);
    throw e;
  }
  if (!project) {
    unlinkUploadedCover(req);
    return res.status(404).json({ message: '项目不存在' });
  }
  if (!validateProjectBody(req, res)) {
    unlinkUploadedCover(req);
    return;
  }
  const { name, description, status } = req.body;
  const oldCover = project.cover;
  project.name = String(name).trim();
  if (description !== undefined) project.description = description;
  if (status !== undefined) project.status = status;
  if (req.file) project.cover = `/uploads/${req.file.filename}`;
  try {
    await project.save();
  } catch (e) {
    unlinkUploadedCover(req);
    throw e;
  }
  // 替换封面成功后清理旧封面文件，避免孤儿文件泄漏
  if (req.file && oldCover && oldCover !== project.cover) {
    unlinkStoredCover(oldCover);
  }
  await writeLog(null, req.user.id, '编辑项目', `编辑项目「${project.name}」`);
  res.json({ project: projectJson(project) });
});

// DELETE /api/projects/:id（admin，彻底删除：问题/评论/日志/附件/成员一并清除，不可恢复）
router.delete('/:id', adminOnly, async (req, res) => {
  const projectId = parsePositiveInt(req.params.id);
  if (!projectId) return res.status(404).json({ message: '项目不存在' });
  const project = await Project.findByPk(projectId);
  if (!project) return res.status(404).json({ message: '项目不存在' });
  const issues = await Issue.findAll({ where: { projectId: project.id }, attributes: ['id'], raw: true });
  const issueIds = issues.map((i) => i.id);
  const atts = issueIds.length
    ? await Attachment.findAll({ where: { issueId: { [Op.in]: issueIds } }, attributes: ['storedName'], raw: true })
    : [];
  const t = await sequelize.transaction();
  try {
    if (issueIds.length) {
      await IssueComment.destroy({ where: { issueId: { [Op.in]: issueIds } }, transaction: t });
      await IssueLog.destroy({ where: { issueId: { [Op.in]: issueIds } }, transaction: t });
      await Attachment.destroy({ where: { issueId: { [Op.in]: issueIds } }, transaction: t });
      await Issue.destroy({ where: { id: { [Op.in]: issueIds } }, transaction: t });
    }
    await ProjectMember.destroy({ where: { projectId: project.id }, transaction: t });
    await project.destroy({ transaction: t });
    await t.commit();
  } catch (e) {
    await t.rollback();
    throw e;
  }
  // 事务提交后清理磁盘文件（失败不阻断）：附件 + 封面
  for (const att of atts) {
    const safeName = path.basename(att.storedName || '');
    if (safeName && safeName === att.storedName) {
      await fs.promises.unlink(path.join(uploadsDir, safeName)).catch(() => {});
    }
  }
  unlinkStoredCover(project.cover);
  await writeLog(null, req.user.id, '删除项目', `彻底删除项目「${project.name}」（含 ${issueIds.length} 个问题）`);
  res.json({ message: 'ok' });
});

// GET /api/projects/:id/overview
router.get('/:id/overview', projectMember('id'), async (req, res) => {
  const projectId = parsePositiveInt(req.params.id);
  if (!projectId) return res.status(404).json({ message: '项目不存在' });
  const project = await Project.findByPk(projectId);
  if (!project) return res.status(404).json({ message: '项目不存在' });

  // SQL GROUP BY 聚合统计（最多返回 12 行），避免全表加载 Issue 到 Node 内存
  const [aggRows, memberCount, latest] = await Promise.all([
    Issue.findAll({
      where: { projectId: project.id },
      attributes: ['status', 'severity', [sequelize.fn('COUNT', sequelize.col('id')), 'cnt']],
      group: ['status', 'severity'],
      raw: true,
    }),
    ProjectMember.count({ where: { projectId: project.id } }),
    Issue.findAll({
      where: { projectId: project.id },
      include: [{ model: User, as: 'reporter', attributes: ['displayName'] }],
      order: [['seq', 'DESC']],
      limit: 5,
    }),
  ]);

  let total = 0;
  const byStatus = { 未解决: 0, 待审核: 0, 已解决: 0, 已关闭: 0 };
  const bySeverity = { 普通: 0, 紧急: 0, 严重: 0 };
  for (const row of aggRows) {
    const cnt = Number(row.cnt) || 0;
    total += cnt;
    byStatus[row.status] = (byStatus[row.status] || 0) + cnt;
    bySeverity[row.severity] = (bySeverity[row.severity] || 0) + cnt;
  }

  res.json({
    total,
    未解决: byStatus['未解决'],
    待审核: byStatus['待审核'],
    已解决: byStatus['已解决'],
    已关闭: byStatus['已关闭'],
    severity: bySeverity,
    memberCount,
    latestIssues: latest.map((i) => ({
      id: i.id,
      seq: i.seq,
      title: i.title,
      type: i.type,
      status: i.status,
      severity: i.severity,
      reporterName: i.reporter ? i.reporter.displayName : null,
      createdAt: i.createdAt,
    })),
  });
});

// POST /api/projects/:id/members（admin）
router.post('/:id/members', adminOnly, async (req, res) => {
  const projectId = parsePositiveInt(req.params.id);
  if (!projectId) return res.status(404).json({ message: '项目不存在' });
  const project = await Project.findByPk(projectId);
  if (!project) return res.status(404).json({ message: '项目不存在' });
  const userId = parsePositiveInt(req.body && req.body.userId);
  if (!userId) return res.status(400).json({ message: '请选择有效的用户' });
  const user = await User.findByPk(userId);
  if (!user) return res.status(404).json({ message: '用户不存在' });
  const exists = await ProjectMember.findOne({ where: { projectId: project.id, userId: user.id } });
  if (exists) return res.status(400).json({ message: '该成员已在项目中' });
  await ProjectMember.create({ projectId: project.id, userId: user.id });
  await writeLog(null, req.user.id, '添加成员', `将 ${user.displayName} 加入项目「${project.name}」`);
  res.json({ message: 'ok' });
});

// DELETE /api/projects/:id/members/:userId（admin）
router.delete('/:id/members/:userId', adminOnly, async (req, res) => {
  const projectId = parsePositiveInt(req.params.id);
  const userId = parsePositiveInt(req.params.userId);
  if (!projectId) return res.status(404).json({ message: '项目不存在' });
  if (!userId) return res.status(404).json({ message: '该用户不是项目成员' });
  const project = await Project.findByPk(projectId);
  if (!project) return res.status(404).json({ message: '项目不存在' });
  const deleted = await ProjectMember.destroy({ where: { projectId: project.id, userId } });
  if (!deleted) return res.status(404).json({ message: '该用户不是项目成员' });
  await writeLog(null, req.user.id, '移除成员', `将用户 #${userId} 移出项目「${project.name}」`);
  res.json({ message: 'ok' });
});

module.exports = router;
