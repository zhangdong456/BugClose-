const express = require('express');
const path = require('path');
const fs = require('fs');
const { Op } = require('sequelize');
const { sequelize, Project, ProjectMember, Issue, IssueComment, IssueLog, Attachment, User, toPublicUser } = require('../models');
const { auth, adminOnly, projectMember } = require('../middleware/auth');
const { coverUpload, uploadsDir } = require('../upload');
const { writeLog } = require('../middleware/log');

const router = express.Router();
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

const countAttrs = {
  include: [
    [sequelize.literal('(SELECT COUNT(*) FROM project_members WHERE project_members.project_id = Project.id)'), 'memberCount'],
    [sequelize.literal('(SELECT COUNT(*) FROM issues WHERE issues.project_id = Project.id)'), 'issueCount'],
  ],
};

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
async function assignedCountByProject(userId) {
  const rows = await Issue.findAll({
    attributes: ['projectId', [sequelize.fn('COUNT', sequelize.col('id')), 'cnt']],
    where: todoWhere(userId),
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
    const memberships = await ProjectMember.findAll({ where: { userId: req.user.id }, attributes: ['projectId'] });
    where.id = { [Op.in]: memberships.map((m) => m.projectId) };
  }
  const [list, countMap] = await Promise.all([
    Project.findAll({ where, attributes: countAttrs, order: [['id', 'ASC']] }),
    assignedCountByProject(req.user.id),
  ]);
  res.json({
    list: list.map((p) => ({ ...projectJson(p), assignedToMeCount: countMap.get(p.id) || 0 })),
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
  if (!validateProjectBody(req, res)) return;
  const { name, description } = req.body;
  const project = await Project.create({
    name: String(name).trim(),
    description: description || '',
    cover: req.file ? `/uploads/${req.file.filename}` : null,
  });
  // 创建者（当前管理员）自动加入项目成员
  await ProjectMember.findOrCreate({ where: { projectId: project.id, userId: req.user.id } });
  await writeLog(null, req.user.id, '创建项目', `创建项目「${project.name}」`);
  res.json({ project: projectJson(project) });
});

// GET /api/projects/:id
router.get('/:id', projectMember('id'), async (req, res) => {
  const project = await Project.findByPk(req.params.id);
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
    members: members.map((m) => toPublicUser(m.user)),
  });
});

// PUT /api/projects/:id（admin）
router.put('/:id', adminOnly, coverUpload, async (req, res) => {
  const project = await Project.findByPk(req.params.id);
  if (!project) return res.status(404).json({ message: '项目不存在' });
  if (!validateProjectBody(req, res)) return;
  const { name, description, status } = req.body;
  project.name = String(name).trim();
  if (description !== undefined) project.description = description;
  if (status !== undefined) project.status = status;
  if (req.file) project.cover = `/uploads/${req.file.filename}`;
  await project.save();
  await writeLog(null, req.user.id, '编辑项目', `编辑项目「${project.name}」`);
  res.json({ project: projectJson(project) });
});

// DELETE /api/projects/:id（admin，彻底删除：问题/评论/日志/附件/成员一并清除，不可恢复）
router.delete('/:id', adminOnly, async (req, res) => {
  const project = await Project.findByPk(req.params.id);
  if (!project) return res.status(404).json({ message: '项目不存在' });
  const issues = await Issue.findAll({ where: { projectId: project.id }, attributes: ['id'] });
  const issueIds = issues.map((i) => i.id);
  const atts = issueIds.length
    ? await Attachment.findAll({ where: { issueId: { [Op.in]: issueIds } } })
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
    await fs.promises.unlink(path.join(uploadsDir, att.storedName)).catch(() => {});
  }
  if (project.cover) {
    const stored = String(project.cover).replace(/^\/uploads\//, '');
    if (stored && !stored.includes('..') && !stored.includes('/') && !stored.includes('\\')) {
      await fs.promises.unlink(path.join(uploadsDir, stored)).catch(() => {});
    }
  }
  await writeLog(null, req.user.id, '删除项目', `彻底删除项目「${project.name}」（含 ${issueIds.length} 个问题）`);
  res.json({ message: 'ok' });
});

// GET /api/projects/:id/overview
router.get('/:id/overview', projectMember('id'), async (req, res) => {
  const project = await Project.findByPk(req.params.id);
  if (!project) return res.status(404).json({ message: '项目不存在' });
  const issues = await Issue.findAll({
    where: { projectId: project.id },
    attributes: ['status', 'severity'],
  });
  const byStatus = { 未解决: 0, 待审核: 0, 已解决: 0, 已关闭: 0 };
  const bySeverity = { 普通: 0, 紧急: 0, 严重: 0 };
  issues.forEach((i) => {
    byStatus[i.status] = (byStatus[i.status] || 0) + 1;
    bySeverity[i.severity] = (bySeverity[i.severity] || 0) + 1;
  });
  const memberCount = await ProjectMember.count({ where: { projectId: project.id } });
  const latest = await Issue.findAll({
    where: { projectId: project.id },
    include: [{ model: User, as: 'reporter', attributes: ['displayName'] }],
    order: [['seq', 'DESC']],
    limit: 5,
  });
  res.json({
    total: issues.length,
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
  const project = await Project.findByPk(req.params.id);
  if (!project) return res.status(404).json({ message: '项目不存在' });
  const { userId } = req.body || {};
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
  const project = await Project.findByPk(req.params.id);
  if (!project) return res.status(404).json({ message: '项目不存在' });
  const deleted = await ProjectMember.destroy({ where: { projectId: project.id, userId: req.params.userId } });
  if (!deleted) return res.status(404).json({ message: '该用户不是项目成员' });
  await writeLog(null, req.user.id, '移除成员', `将用户 #${req.params.userId} 移出项目「${project.name}」`);
  res.json({ message: 'ok' });
});

module.exports = router;
