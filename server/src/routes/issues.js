const express = require('express');
const path = require('path');
const fs = require('fs');
const { Op } = require('sequelize');
const {
  sequelize, Project, Issue, IssueComment, IssueLog, Attachment, User,
  toIssueJson, toAttachmentJson,
} = require('../models');
const { auth, isProjectMember } = require('../middleware/auth');
const { attachmentUpload, decodeOriginalName, uploadsDir } = require('../upload');
const { writeLog } = require('../middleware/log');

const router = express.Router();
router.use(auth);

const ISSUE_STATUSES = ['未解决', '待审核', '已解决', '已关闭'];
const SEVERITIES = ['普通', '紧急', '严重'];
const TYPES = ['缺陷', '任务', '提案'];

const issueIncludes = [
  { model: User, as: 'reporter', attributes: ['displayName'] },
  { model: User, as: 'assignee', attributes: ['displayName'] },
  { model: User, as: 'updater', attributes: ['displayName'] },
];

async function loadIssue(id) {
  return Issue.findByPk(id, { include: issueIncludes });
}

// 校验当前用户可访问该问题所属项目（admin 或项目成员）
async function checkIssueAccess(req, res, issue) {
  if (req.user.role === 'admin') return true;
  if (await isProjectMember(issue.projectId, req.user.id)) return true;
  res.status(403).json({ message: '无权限访问该项目' });
  return false;
}

// ---------- 项目内问题列表与创建（/api/projects/:id/issues） ----------

// GET /api/projects/:id/issues
router.get('/projects/:id/issues', async (req, res) => {
  const projectId = parseInt(req.params.id, 10);
  const project = await Project.findByPk(projectId);
  if (!project) return res.status(404).json({ message: '项目不存在' });
  if (req.user.role !== 'admin' && !(await isProjectMember(projectId, req.user.id))) {
    return res.status(403).json({ message: '无权限访问该项目' });
  }
  const { status, severity, workStatus, type, assigneeId, reporterId, keyword, view } = req.query;
  const page = Math.max(1, parseInt(req.query.page || '1', 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(req.query.pageSize || '20', 10) || 20));

  const where = { projectId };
  if (status) where.status = status;
  if (severity) where.severity = severity;
  if (workStatus) where.workStatus = workStatus;
  if (type) where.type = type;
  if (assigneeId) where.assigneeId = parseInt(assigneeId, 10);
  if (reporterId) where.reporterId = parseInt(reporterId, 10);
  if (keyword) where.title = { [Op.like]: `%${keyword}%` };

  if (view === 'todo') {
    // 我的待办 = 需要我处理的（未解决/待审核）：指派给我的 + 我提交但未指派处理人的
    where.status = { [Op.in]: ['未解决', '待审核'] };
    where[Op.or] = [
      { assigneeId: req.user.id },
      { reporterId: req.user.id, assigneeId: null },
    ];
  } else if (view === 'assigned') {
    // 分配给我 = 指派给我的未完结任务（2026-07-22 修订：已解决/已关闭自动移出，不再永久残留）
    where.assigneeId = req.user.id;
    where.status = { [Op.in]: ['未解决', '待审核'] };
  } else if (view === 'reported') {
    where.reporterId = req.user.id;
  }

  const { count, rows } = await Issue.findAndCountAll({
    where,
    include: issueIncludes,
    attributes: {
      include: [[sequelize.literal('(SELECT COUNT(*) FROM attachments WHERE attachments.issue_id = Issue.id)'), 'attachmentCount']],
    },
    order: [['seq', 'DESC']],
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  res.json({ total: count, page, pageSize, list: rows.map(toIssueJson) });
});

// POST /api/projects/:id/issues
router.post('/projects/:id/issues', async (req, res) => {
  const projectId = parseInt(req.params.id, 10);
  const project = await Project.findByPk(projectId);
  if (!project) return res.status(404).json({ message: '项目不存在' });
  if (req.user.role !== 'admin' && !(await isProjectMember(projectId, req.user.id))) {
    return res.status(403).json({ message: '无权限访问该项目' });
  }
  const { title, type, severity, description, assigneeId, planDate, dueDate } = req.body || {};
  if (!title || !String(title).trim()) return res.status(400).json({ message: '标题不能为空' });
  if (String(title).length > 200) return res.status(400).json({ message: '标题不能超过 200 个字符' });
  if (!TYPES.includes(type)) return res.status(400).json({ message: '问题类型不合法' });
  if (!SEVERITIES.includes(severity)) return res.status(400).json({ message: '严重程度不合法' });
  if (description !== undefined && String(description).length > 2000) {
    return res.status(400).json({ message: '描述不能超过 2000 个字符' });
  }
  if (assigneeId && !(await isProjectMember(projectId, parseInt(assigneeId, 10)))) {
    return res.status(400).json({ message: '处理人必须是项目成员' });
  }

  // seq：项目内自增，唯一索引 (projectId, seq) + 事务保护，冲突时重试
  let issue = null;
  for (let attempt = 0; attempt < 5 && !issue; attempt++) {
    const t = await sequelize.transaction();
    try {
      const maxSeq = await Issue.max('seq', { where: { projectId }, transaction: t });
      issue = await Issue.create({
        projectId,
        seq: (maxSeq || 0) + 1,
        title: String(title).trim(),
        type,
        severity,
        description: description || '',
        status: '未解决',
        workStatus: '未开始',
        reporterId: req.user.id,
        assigneeId: assigneeId ? parseInt(assigneeId, 10) : null,
        planDate: planDate || null,
        dueDate: dueDate || null,
        updatedBy: req.user.id,
      }, { transaction: t });
      await t.commit();
    } catch (e) {
      await t.rollback();
      if (e.name === 'SequelizeUniqueConstraintError') continue;
      throw e;
    }
  }
  if (!issue) return res.status(500).json({ message: '分配问题编号失败，请重试' });

  await writeLog(issue.id, req.user.id, '创建问题', `创建问题 #${issue.seq}「${issue.title}」`);
  const full = await loadIssue(issue.id);
  res.json({ issue: toIssueJson(full) });
});

// ---------- 单问题操作（/api/issues/:id） ----------

// GET /api/issues/:id
router.get('/issues/:id', async (req, res) => {
  const issue = await loadIssue(req.params.id);
  if (!issue) return res.status(404).json({ message: '问题不存在' });
  if (!(await checkIssueAccess(req, res, issue))) return;
  const project = await Project.findByPk(issue.projectId);
  const comments = await IssueComment.findAll({
    where: { issueId: issue.id },
    include: [{ model: User, as: 'user', attributes: ['displayName'] }],
    order: [['id', 'ASC']],
  });
  const logs = await IssueLog.findAll({
    where: { issueId: issue.id },
    include: [{ model: User, as: 'user', attributes: ['displayName'] }],
    order: [['id', 'ASC']],
  });
  const attachments = await Attachment.findAll({
    where: { issueId: issue.id },
    include: [{ model: User, as: 'uploader', attributes: ['displayName'] }],
    order: [['id', 'ASC']],
  });
  const issueJson = { ...toIssueJson(issue), projectName: project ? project.name : null };
  delete issueJson.attachmentCount;
  res.json({
    issue: issueJson,
    comments: comments.map((c) => ({
      id: c.id,
      userId: c.userId,
      displayName: c.user ? c.user.displayName : null,
      content: c.content,
      createdAt: c.createdAt,
    })),
    logs: logs.map((l) => ({
      id: l.id,
      displayName: l.user ? l.user.displayName : null,
      action: l.action,
      detail: l.detail,
      createdAt: l.createdAt,
    })),
    attachments: attachments.map(toAttachmentJson),
  });
});

// PUT /api/issues/:id（提交人 / 处理人 / admin）
router.put('/issues/:id', async (req, res) => {
  const issue = await loadIssue(req.params.id);
  if (!issue) return res.status(404).json({ message: '问题不存在' });
  if (!(await checkIssueAccess(req, res, issue))) return;
  const isOwner = req.user.role === 'admin' || issue.reporterId === req.user.id || issue.assigneeId === req.user.id;
  if (!isOwner) return res.status(403).json({ message: '只有提交人、处理人或管理员可以编辑问题' });
  const { title, type, severity, description, planDate, dueDate } = req.body || {};
  if (title !== undefined) {
    if (!String(title).trim()) return res.status(400).json({ message: '标题不能为空' });
    if (String(title).length > 200) return res.status(400).json({ message: '标题不能超过 200 个字符' });
    issue.title = String(title).trim();
  }
  if (type !== undefined) {
    if (!TYPES.includes(type)) return res.status(400).json({ message: '问题类型不合法' });
    issue.type = type;
  }
  if (severity !== undefined) {
    if (!SEVERITIES.includes(severity)) return res.status(400).json({ message: '严重程度不合法' });
    issue.severity = severity;
  }
  if (description !== undefined) {
    if (String(description).length > 2000) return res.status(400).json({ message: '描述不能超过 2000 个字符' });
    issue.description = description;
  }
  if (planDate !== undefined) issue.planDate = planDate || null;
  if (dueDate !== undefined) issue.dueDate = dueDate || null;
  issue.updatedBy = req.user.id;
  await issue.save();
  await writeLog(issue.id, req.user.id, '编辑问题', `编辑问题 #${issue.seq}`);
  const full = await loadIssue(issue.id);
  res.json({ issue: toIssueJson(full) });
});

// POST /api/issues/:id/comments（项目成员）
router.post('/issues/:id/comments', async (req, res) => {
  const issue = await loadIssue(req.params.id);
  if (!issue) return res.status(404).json({ message: '问题不存在' });
  if (!(await checkIssueAccess(req, res, issue))) return;
  const { content } = req.body || {};
  if (!content || !String(content).trim()) return res.status(400).json({ message: '评论内容不能为空' });
  if (String(content).length > 2000) return res.status(400).json({ message: '评论不能超过 2000 个字符' });
  const comment = await IssueComment.create({ issueId: issue.id, userId: req.user.id, content: String(content).trim() });
  issue.updatedBy = req.user.id;
  await issue.save();
  await writeLog(issue.id, req.user.id, '评论', `评论问题 #${issue.seq}`);
  res.json({
    comment: {
      id: comment.id,
      userId: comment.userId,
      displayName: req.user.displayName,
      content: comment.content,
      createdAt: comment.createdAt,
    },
  });
});

// POST /api/issues/:id/start（当前处理人或 admin）
router.post('/issues/:id/start', async (req, res) => {
  const issue = await loadIssue(req.params.id);
  if (!issue) return res.status(404).json({ message: '问题不存在' });
  if (!(await checkIssueAccess(req, res, issue))) return;
  if (req.user.role !== 'admin' && issue.assigneeId !== req.user.id) {
    return res.status(403).json({ message: '只有当前处理人可以开始工作' });
  }
  if (issue.workStatus !== '未开始') return res.status(400).json({ message: '当前工作状态不能开始工作' });
  issue.workStatus = '进行中';
  issue.updatedBy = req.user.id;
  await issue.save();
  await writeLog(issue.id, req.user.id, '开始工作', `开始处理问题 #${issue.seq}`);
  const full = await loadIssue(issue.id);
  res.json({ issue: toIssueJson(full) });
});

// POST /api/issues/:id/complete（当前处理人或 admin，且 status=未解决）
router.post('/issues/:id/complete', async (req, res) => {
  const issue = await loadIssue(req.params.id);
  if (!issue) return res.status(404).json({ message: '问题不存在' });
  if (!(await checkIssueAccess(req, res, issue))) return;
  if (req.user.role !== 'admin' && issue.assigneeId !== req.user.id) {
    return res.status(403).json({ message: '只有当前处理人可以标记完成' });
  }
  if (issue.status !== '未解决') return res.status(400).json({ message: '只有未解决的问题才能标记完成' });
  issue.status = '待审核';
  // 任务已完成（待审核）：workStatus 绝不能停留「进行中」，无条件回未开始
  issue.workStatus = '未开始';
  issue.updatedBy = req.user.id;
  // 新增需求：完成后自动转交给提交人（处理人变更为提交人）
  const autoTransfer = issue.reporterId && issue.assigneeId !== issue.reporterId;
  if (autoTransfer) {
    issue.assigneeId = issue.reporterId;
  }
  await issue.save();
  await writeLog(issue.id, req.user.id, '完成，提交审核', `问题 #${issue.seq} 提交审核`);
  if (autoTransfer) {
    const full0 = await loadIssue(issue.id);
    await writeLog(issue.id, req.user.id, '自动转交', `完成后自动转交给提交人 ${full0.reporter ? full0.reporter.displayName : ''}`);
  }
  const full = await loadIssue(issue.id);
  res.json({ issue: toIssueJson(full) });
});

// POST /api/issues/:id/review（提交人或 admin，且 status=待审核）
router.post('/issues/:id/review', async (req, res) => {
  const issue = await loadIssue(req.params.id);
  if (!issue) return res.status(404).json({ message: '问题不存在' });
  if (!(await checkIssueAccess(req, res, issue))) return;
  if (req.user.role !== 'admin' && issue.reporterId !== req.user.id) {
    return res.status(403).json({ message: '只有提交人可以审核' });
  }
  if (issue.status !== '待审核') return res.status(400).json({ message: '只有待审核的问题才能审核' });
  const { approved, comment } = req.body || {};
  if (approved) {
    issue.status = '已解决';
    // 已解决：workStatus 绝不能为「进行中」
    issue.workStatus = '未开始';
    await writeLog(issue.id, req.user.id, '审核通过', comment ? `审核通过：${comment}` : '审核通过');
  } else {
    issue.status = '未解决';
    await writeLog(issue.id, req.user.id, '审核打回', comment ? `审核打回：${comment}` : '审核打回');
  }
  issue.updatedBy = req.user.id;
  await issue.save();
  const full = await loadIssue(issue.id);
  res.json({ issue: toIssueJson(full) });
});

// POST /api/issues/:id/assign（仅当前处理人或提交人或 admin，2026-07-22 收紧；处理人变化时 workStatus→未开始）
router.post('/issues/:id/assign', async (req, res) => {
  const issue = await loadIssue(req.params.id);
  if (!issue) return res.status(404).json({ message: '问题不存在' });
  if (!(await checkIssueAccess(req, res, issue))) return;
  if (req.user.role !== 'admin' && issue.assigneeId !== req.user.id && issue.reporterId !== req.user.id) {
    return res.status(403).json({ message: '只有当前处理人或提交人可以转交/指派该问题' });
  }
  const { assigneeId } = req.body || {};
  const target = await User.findByPk(assigneeId);
  if (!target) return res.status(404).json({ message: '用户不存在' });
  if (!(await isProjectMember(issue.projectId, target.id))) {
    return res.status(400).json({ message: '处理人必须是项目成员' });
  }
  const changed = issue.assigneeId !== target.id;
  const isTransfer = changed && issue.assigneeId !== null;
  issue.assigneeId = target.id;
  if (changed) issue.workStatus = '未开始';
  issue.updatedBy = req.user.id;
  await issue.save();
  await writeLog(
    issue.id, req.user.id,
    isTransfer ? '转交' : '指派',
    `${isTransfer ? '转交给' : '指派给'} ${target.displayName}`
  );
  const full = await loadIssue(issue.id);
  res.json({ issue: toIssueJson(full) });
});

// POST /api/issues/:id/close（提交人或 admin，且 status≠已关闭）
router.post('/issues/:id/close', async (req, res) => {
  const issue = await loadIssue(req.params.id);
  if (!issue) return res.status(404).json({ message: '问题不存在' });
  if (!(await checkIssueAccess(req, res, issue))) return;
  if (req.user.role !== 'admin' && issue.reporterId !== req.user.id) {
    return res.status(403).json({ message: '只有提交人或管理员可以关闭问题' });
  }
  if (issue.status === '已关闭') return res.status(400).json({ message: '问题已关闭' });
  issue.status = '已关闭';
  // 已关闭：workStatus 绝不能为「进行中」（进行中直接关闭的场景）
  issue.workStatus = '未开始';
  issue.updatedBy = req.user.id;
  await issue.save();
  await writeLog(issue.id, req.user.id, '关闭问题', `关闭问题 #${issue.seq}`);
  const full = await loadIssue(issue.id);
  res.json({ issue: toIssueJson(full) });
});

// DELETE /api/issues/:id（仅 admin，彻底删除：评论/日志/附件一并清除，不可恢复）
router.delete('/issues/:id', async (req, res) => {
  const issue = await loadIssue(req.params.id);
  if (!issue) return res.status(404).json({ message: '问题不存在' });
  if (req.user.role !== 'admin') return res.status(403).json({ message: '只有管理员可以删除问题' });
  const atts = await Attachment.findAll({ where: { issueId: issue.id } });
  const t = await sequelize.transaction();
  try {
    await IssueComment.destroy({ where: { issueId: issue.id }, transaction: t });
    await IssueLog.destroy({ where: { issueId: issue.id }, transaction: t });
    await Attachment.destroy({ where: { issueId: issue.id }, transaction: t });
    await issue.destroy({ transaction: t });
    await t.commit();
  } catch (e) {
    await t.rollback();
    throw e;
  }
  // 事务提交后再清理磁盘文件（失败不阻断）
  for (const att of atts) {
    await fs.promises.unlink(path.join(uploadsDir, att.storedName)).catch(() => {});
  }
  // 审计日志挂到全局（issueId=null），保留可追溯痕迹
  await writeLog(null, req.user.id, '删除问题', `彻底删除问题 #${issue.seq}「${issue.title}」（项目ID ${issue.projectId}）`);
  res.json({ message: 'ok' });
});

// ---------- 附件 ----------

// POST /api/issues/:id/attachments（multipart，字段 files）
router.post('/issues/:id/attachments', attachmentUpload, async (req, res) => {
  const issue = await loadIssue(req.params.id);
  if (!issue) {
    if (req.files) req.files.forEach((f) => fs.promises.unlink(f.path).catch(() => {}));
    return res.status(404).json({ message: '问题不存在' });
  }
  if (!(await checkIssueAccess(req, res, issue))) {
    if (req.files) req.files.forEach((f) => fs.promises.unlink(f.path).catch(() => {}));
    return;
  }
  if (!req.files || req.files.length === 0) return res.status(400).json({ message: '请选择要上传的文件' });
  const saved = [];
  for (const f of req.files) {
    const att = await Attachment.create({
      issueId: issue.id,
      filename: decodeOriginalName(f.originalname),
      storedName: f.filename,
      size: f.size,
      mime: f.mimetype || 'application/octet-stream',
      uploadedBy: req.user.id,
    });
    saved.push({ ...att.toJSON(), uploader: { displayName: req.user.displayName } });
  }
  issue.updatedBy = req.user.id;
  await issue.save();
  await writeLog(issue.id, req.user.id, '上传附件', `上传附件 ${saved.length} 个`);
  res.json({ attachments: saved.map(toAttachmentJson) });
});

// GET /api/attachments/:id/download（图片 inline 预览，其余 attachment 下载）
router.get('/attachments/:id/download', async (req, res) => {
  const att = await Attachment.findByPk(req.params.id);
  if (!att) return res.status(404).json({ message: '附件不存在' });
  const issue = await Issue.findByPk(att.issueId);
  if (!issue) return res.status(404).json({ message: '附件不存在' });
  if (req.user.role !== 'admin' && !(await isProjectMember(issue.projectId, req.user.id))) {
    return res.status(403).json({ message: '无权限访问该项目' });
  }
  const filePath = path.join(uploadsDir, att.storedName);
  if (!fs.existsSync(filePath)) return res.status(404).json({ message: '附件文件已丢失' });
  const disposition = att.mime.startsWith('image/') ? 'inline' : 'attachment';
  res.setHeader('Content-Type', att.mime);
  res.setHeader('Content-Disposition', `${disposition}; filename*=UTF-8''${encodeURIComponent(att.filename)}`);
  fs.createReadStream(filePath).pipe(res);
});

// DELETE /api/attachments/:id（上传者或 admin）
router.delete('/attachments/:id', async (req, res) => {
  const att = await Attachment.findByPk(req.params.id);
  if (!att) return res.status(404).json({ message: '附件不存在' });
  if (req.user.role !== 'admin' && att.uploadedBy !== req.user.id) {
    return res.status(403).json({ message: '只有上传者或管理员可以删除附件' });
  }
  const filePath = path.join(uploadsDir, att.storedName);
  await att.destroy();
  await fs.promises.unlink(filePath).catch(() => {});
  await writeLog(att.issueId, req.user.id, '删除附件', `删除附件「${att.filename}」`);
  res.json({ message: 'ok' });
});

module.exports = router;
