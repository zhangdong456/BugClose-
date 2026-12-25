const path = require('path');
const fs = require('fs');
const { Op } = require('sequelize');
const {
  sequelize, Project, Issue, IssueComment, IssueLog, Attachment, User,
  toIssueJson, toAttachmentJson,
} = require('../models');
const { auth, isProjectMember } = require('../middleware/auth');
const { createRouter, parsePositiveInt, isValidDateOnly } = require('../middleware/asyncHandler');
const { attachmentUpload, decodeOriginalName, uploadsDir } = require('../upload');
const { writeLog } = require('../middleware/log');

const router = createRouter();
router.use(auth);

const ISSUE_STATUSES = ['未解决', '待审核', '已解决', '已关闭'];
const SEVERITIES = ['普通', '紧急', '严重'];
const DEFAULT_SEVERITY = '紧急'; // 前端展示为「中」
const TYPES = ['缺陷', '任务', '提案'];

const issueIncludes = [
  { model: User, as: 'reporter', attributes: ['displayName'] },
  { model: User, as: 'assignee', attributes: ['displayName'] },
  { model: User, as: 'updater', attributes: ['displayName'] },
];

async function loadIssue(rawId, transaction) {
  const id = parsePositiveInt(rawId);
  if (!id) return null;
  return Issue.findByPk(id, { include: issueIncludes, transaction });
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
  const projectId = parsePositiveInt(req.params.id);
  if (!projectId) return res.status(404).json({ message: '项目不存在' });
  const project = await Project.findByPk(projectId);
  if (!project) return res.status(404).json({ message: '项目不存在' });
  if (req.user.role !== 'admin' && !(await isProjectMember(projectId, req.user.id))) {
    return res.status(403).json({ message: '无权限访问该项目' });
  }
  const { status, severity, workStatus, type, assigneeId, reporterId, keyword, view, sortBy, sortOrder } = req.query;
  const page = Math.max(1, parseInt(req.query.page || '1', 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(req.query.pageSize || '20', 10) || 20));

  const where = { projectId };
  const andConds = [];
  if (status) andConds.push({ status });
  if (severity) where.severity = severity;
  if (workStatus) where.workStatus = workStatus;
  if (type) where.type = type;
  if (assigneeId !== undefined && assigneeId !== '') {
    const aid = parsePositiveInt(assigneeId);
    if (!aid) return res.status(400).json({ message: '处理人参数不合法' });
    where.assigneeId = aid;
  }
  if (reporterId !== undefined && reporterId !== '') {
    const rid = parsePositiveInt(reporterId);
    if (!rid) return res.status(400).json({ message: '提交人参数不合法' });
    andConds.push({ reporterId: rid });
  }
  if (keyword && String(keyword).trim()) {
    // 关键字 = 标题 / 描述内容 / 编号 任一匹配（2026-07-26 修复：此前仅匹配标题，编号搜不到）
    const kw = String(keyword).trim();
    const kwConds = [
      { title: { [Op.like]: `%${kw}%` } },
      { description: { [Op.like]: `%${kw}%` } },
    ];
    if (/^\d+$/.test(kw)) {
      const seqNum = parsePositiveInt(kw);
      if (seqNum) kwConds.push({ seq: seqNum });
    }
    andConds.push({ [Op.or]: kwConds });
  }

  if (view === 'todo') {
    // 我的待办 = 需要我处理的（未解决/待审核）：指派给我的 + 我提交但未指派处理人的
    // 注意：推入 andConds 而非覆盖 where.status，避免顶部状态筛选下拉框在待办视图失效
    andConds.push({ status: { [Op.in]: ['未解决', '待审核'] } });
    andConds.push({
      [Op.or]: [
        { assigneeId: req.user.id },
        { reporterId: req.user.id, assigneeId: null },
      ],
    });
  } else if (view === 'assigned') {
    // 分配给我（2026-07-26 重定义）：当前处理人是我（任何状态）+ 历史上由我点过「完成」的任务，全部显示
    // 仅查当前项目下的日志，避免跨项目全表扫 issue_logs
    const completedRows = await IssueLog.findAll({
      attributes: [[sequelize.fn('DISTINCT', sequelize.col('IssueLog.issue_id')), 'issueId']],
      where: { userId: req.user.id, action: '完成，提交审核', issueId: { [Op.ne]: null } },
      include: [{ model: Issue, as: 'issue', attributes: [], where: { projectId }, required: true }],
      raw: true,
    });
    const completedIds = completedRows.map((r) => r.issueId);
    andConds.push(
      completedIds.length
        ? { [Op.or]: [{ assigneeId: req.user.id }, { id: { [Op.in]: completedIds } }] }
        : { assigneeId: req.user.id }
    );
  } else if (view === 'active') {
    // 活动问题（2026-07-26 新增）：本项目内所有 未解决/待审核 的问题，不限人
    andConds.push({ status: { [Op.in]: ['未解决', '待审核'] } });
  } else if (view === 'reported') {
    andConds.push({ reporterId: req.user.id });
  }
  if (andConds.length) where[Op.and] = andConds;

  // 列排序（2026-07-26 新增）：枚举列按业务顺序 FIELD() 排序，其余按字段直排
  // 注意：FIELD() 里必须用物理列名（underscored：work_status），用属性名会报 Unknown column
  const SORTABLE = {
    seq: 'seq',
    type: sequelize.literal("FIELD(`Issue`.`type`,'缺陷','任务','提案')"),
    status: sequelize.literal("FIELD(`Issue`.`status`,'未解决','待审核','已解决','已关闭')"),
    severity: sequelize.literal("FIELD(`Issue`.`severity`,'普通','紧急','严重')"),
    workStatus: sequelize.literal("FIELD(`Issue`.`work_status`,'未开始','进行中')"),
    createdAt: 'createdAt',
    updatedAt: 'updatedAt',
  };
  const dir = String(sortOrder || '').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  let order = [['seq', 'DESC']];
  if (sortBy && SORTABLE[sortBy]) {
    order = [[SORTABLE[sortBy], dir]];
    if (sortBy !== 'seq') order.push(['seq', dir]); // 同值时按编号同向兜底，保证分页稳定
  }

  // 拆分 COUNT（无多余 JOIN）与分页查询，并用一次批量 GROUP BY 替代逐行相关子查询统计附件数
  const [count, rows] = await Promise.all([
    Issue.count({ where }),
    Issue.findAll({
      where,
      include: issueIncludes,
      order,
      limit: pageSize,
      offset: (page - 1) * pageSize,
    }),
  ]);

  let attMap = new Map();
  if (rows.length > 0) {
    const issueIds = rows.map((r) => r.id);
    const attCounts = await Attachment.findAll({
      attributes: ['issueId', [sequelize.fn('COUNT', sequelize.col('id')), 'cnt']],
      where: { issueId: { [Op.in]: issueIds } },
      group: ['issueId'],
      raw: true,
    });
    attMap = new Map(attCounts.map((r) => [r.issueId, Number(r.cnt)]));
  }

  const list = rows.map((r) => ({ ...toIssueJson(r), attachmentCount: attMap.get(r.id) || 0 }));
  res.json({ total: count, page, pageSize, list });
});

// POST /api/projects/:id/issues
router.post('/projects/:id/issues', async (req, res) => {
  const projectId = parsePositiveInt(req.params.id);
  if (!projectId) return res.status(404).json({ message: '项目不存在' });
  const project = await Project.findByPk(projectId);
  if (!project) return res.status(404).json({ message: '项目不存在' });
  if (req.user.role !== 'admin' && !(await isProjectMember(projectId, req.user.id))) {
    return res.status(403).json({ message: '无权限访问该项目' });
  }
  const { title, type, severity, description, assigneeId, planDate, dueDate } = req.body || {};
  if (!title || !String(title).trim()) return res.status(400).json({ message: '标题不能为空' });
  if (String(title).length > 200) return res.status(400).json({ message: '标题不能超过 200 个字符' });
  if (!TYPES.includes(type)) return res.status(400).json({ message: '问题类型不合法' });
  const finalSeverity = (severity === undefined || severity === null || severity === '') ? DEFAULT_SEVERITY : severity;
  if (!SEVERITIES.includes(finalSeverity)) return res.status(400).json({ message: '严重程度不合法' });
  if (description !== undefined && description !== null && String(description).length > 2000) {
    return res.status(400).json({ message: '描述不能超过 2000 个字符' });
  }
  let parsedAssigneeId = null;
  if (assigneeId !== undefined && assigneeId !== null && assigneeId !== '') {
    parsedAssigneeId = parsePositiveInt(assigneeId);
    if (!parsedAssigneeId || !(await isProjectMember(projectId, parsedAssigneeId))) {
      return res.status(400).json({ message: '处理人必须是项目成员' });
    }
  }
  if (planDate && !isValidDateOnly(planDate)) {
    return res.status(400).json({ message: '计划日期格式不合法（需为 YYYY-MM-DD）' });
  }
  if (dueDate && !isValidDateOnly(dueDate)) {
    return res.status(400).json({ message: '截止日期格式不合法（需为 YYYY-MM-DD）' });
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
        severity: finalSeverity,
        description: description || '',
        status: '未解决',
        workStatus: '未开始',
        reporterId: req.user.id,
        assigneeId: parsedAssigneeId,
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

// 同一问题的编辑、转交和状态操作串行校验。先锁问题行，再判断当前处理人和状态，
// 问题与日志一并提交，避免并发完成/转交产生互相矛盾的状态或遗漏历史记录。
function changeIssue(apply) {
  return async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(404).json({ message: '问题不存在' });
    const user = req.user;
    const result = await sequelize.transaction(async (transaction) => {
      const issue = await Issue.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!issue) return { status: 404, message: '问题不存在' };
      if (user.role !== 'admin' && !(await isProjectMember(issue.projectId, user.id, transaction))) {
        return { status: 403, message: '无权限访问该项目' };
      }
      const entries = [];
      const log = (action, detail) => {
        entries.push({ issueId: id, userId: user.id, action, detail: detail.slice(0, 500) });
      };
      const error = await apply({ issue, user, body: req.body || {}, transaction, log });
      if (error) return error;
      issue.updatedBy = user.id;
      await issue.save({ transaction });
      await IssueLog.bulkCreate(entries, { transaction });
      return { issue: toIssueJson(await loadIssue(id, transaction)) };
    });
    if (result.status) return res.status(result.status).json({ message: result.message });
    res.json(result);
  };
}

// v12 及以前手动转交只改了处理人。仅承认最后一次流转确为手动指派/转交的旧单，
// 不把正常的自动交回审核、审核通过或已关闭单当作新一轮工作。读取时不写库。
const FLOW_ACTIONS = ['转交', '指派', '完成，提交审核', '自动转交', '审核通过', '审核打回', '关闭问题', '重新开启'];
async function hasLegacyTransfer(issue, { logs, transaction } = {}) {
  if (!issue.assigneeId || !['待审核', '已解决'].includes(issue.status)) return false;
  const last = logs
    ? logs.find((entry) => FLOW_ACTIONS.includes(entry.action))
    : await IssueLog.findOne({
      attributes: ['action'],
      where: { issueId: issue.id, action: { [Op.in]: FLOW_ACTIONS } },
      order: [['id', 'DESC']],
      transaction,
    });
  return last?.action === '转交' || last?.action === '指派';
}

// GET /api/issues/:id
router.get('/issues/:id', async (req, res) => {
  const issue = await loadIssue(req.params.id);
  if (!issue) return res.status(404).json({ message: '问题不存在' });
  if (!(await checkIssueAccess(req, res, issue))) return;
  const [project, comments, logs, attachments] = await Promise.all([
    Project.findByPk(issue.projectId),
    IssueComment.findAll({
      where: { issueId: issue.id },
      include: [{ model: User, as: 'user', attributes: ['displayName'] }],
      order: [['id', 'ASC']],
    }),
    IssueLog.findAll({
      where: { issueId: issue.id },
      include: [{ model: User, as: 'user', attributes: ['displayName'] }],
      order: [['id', 'DESC']],
    }),
    Attachment.findAll({
      where: { issueId: issue.id },
      include: [{ model: User, as: 'uploader', attributes: ['displayName'] }],
      order: [['sort', 'ASC'], ['id', 'ASC']], // 图片排序（2026-07-26）：sort 优先，同值按入库先后
    }),
  ]);
  const issueJson = { ...toIssueJson(issue), projectName: project ? project.name : null };
  if (await hasLegacyTransfer(issue, { logs })) issueJson.hasLegacyTransfer = true;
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

// PUT /api/issues/:id（所有项目成员 / admin）。状态、处理人等仍须走专用接口。
router.put('/issues/:id', changeIssue(({ issue, body, log }) => {
  const { title, type, severity, description, planDate, dueDate, original } = body;
  // 新版编辑器只提交改动字段及其原值。按字段比对，避免多人编辑互相覆盖，兼容旧请求。
  const fields = ['title', 'type', 'severity', 'description', 'planDate', 'dueDate'];
  if (original && fields.some((key) => body[key] !== undefined && original[key] !== undefined &&
      original[key] !== issue[key] && body[key] !== issue[key])) {
    return { status: 409, message: '要保存的字段已被他人修改，请复制你的修改后重新打开问题核对' };
  }
  if (title !== undefined) {
    if (typeof title !== 'string' || !title.trim()) return { status: 400, message: '标题不能为空' };
    if (title.length > 200) return { status: 400, message: '标题不能超过 200 个字符' };
    issue.title = title.trim();
  }
  if (type !== undefined) {
    if (!TYPES.includes(type)) return { status: 400, message: '问题类型不合法' };
    issue.type = type;
  }
  if (severity !== undefined) {
    if (!SEVERITIES.includes(severity)) return { status: 400, message: '严重程度不合法' };
    issue.severity = severity;
  }
  if (description !== undefined) {
    if (description !== null && String(description).length > 2000) return { status: 400, message: '描述不能超过 2000 个字符' };
    issue.description = description || '';
  }
  if (planDate !== undefined) {
    if (planDate && !isValidDateOnly(planDate)) return { status: 400, message: '计划日期格式不合法（需为 YYYY-MM-DD）' };
    issue.planDate = planDate || null;
  }
  if (dueDate !== undefined) {
    if (dueDate && !isValidDateOnly(dueDate)) return { status: 400, message: '截止日期格式不合法（需为 YYYY-MM-DD）' };
    issue.dueDate = dueDate || null;
  }
  log('编辑问题', `编辑问题 #${issue.seq}`);
}));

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

// 仅在旧版已转交的问题真正开始或完成时才接续这一轮，不批量修改旧数据。
async function prepareWork({ issue, user, transaction, log }, action) {
  if (user.role !== 'admin' && issue.assigneeId !== user.id) {
    return { status: 403, message: `只有当前处理人可以${action}` };
  }
  if (issue.status === '未解决') return;
  if (!(await hasLegacyTransfer(issue, { transaction }))) {
    return { status: 400, message: `只有未解决的问题才能${action}` };
  }
  log('继续处理', `接续旧版转交的问题 #${issue.seq}（原状态：${issue.status}）`);
  issue.status = '未解决';
  issue.workStatus = '未开始';
}

router.post('/issues/:id/start', changeIssue(async (ctx) => {
  const error = await prepareWork(ctx, '开始工作');
  if (error) return error;
  const { issue, log } = ctx;
  if (issue.workStatus !== '未开始') return { status: 400, message: '当前工作状态不能开始工作' };
  issue.workStatus = '进行中';
  log('开始工作', `开始处理问题 #${issue.seq}`);
}));

router.post('/issues/:id/pause', changeIssue(({ issue, user, log }) => {
  if (user.role !== 'admin' && issue.assigneeId !== user.id) {
    return { status: 403, message: '只有当前处理人可以暂停工作' };
  }
  if (issue.workStatus !== '进行中') return { status: 400, message: '当前工作状态不能暂停工作' };
  issue.workStatus = '未开始';
  log('暂停工作', `暂停处理问题 #${issue.seq}`);
}));

router.post('/issues/:id/complete', changeIssue(async (ctx) => {
  const error = await prepareWork(ctx, '标记完成');
  if (error) return error;
  const { issue, transaction, log } = ctx;
  // 完成自动回到开单人审核。只有手动指派才会开启新一轮工作。
  issue.status = '待审核';
  issue.workStatus = '未开始';
  log('完成，提交审核', `问题 #${issue.seq} 提交审核`);
  if (issue.reporterId && issue.assigneeId !== issue.reporterId) {
    issue.assigneeId = issue.reporterId;
    const reporter = await User.findByPk(issue.reporterId, { attributes: ['displayName'], transaction });
    log('自动转交', `完成后自动转交给提交人 ${reporter?.displayName || ''}`);
  }
}));

router.post('/issues/:id/review', changeIssue(({ issue, user, body, log }) => {
  if (user.role !== 'admin' && issue.reporterId !== user.id) {
    return { status: 403, message: '只有提交人可以审核' };
  }
  if (issue.status !== '待审核') return { status: 400, message: '只有待审核的问题才能审核' };
  const { approved, comment } = body;
  issue.status = approved ? '已解决' : '未解决';
  issue.workStatus = '未开始';
  const action = approved ? '审核通过' : '审核打回';
  log(action, comment ? `${action}：${comment}` : action);
}));

router.post('/issues/:id/assign', changeIssue(async ({ issue, user, body, transaction, log }) => {
  const canReopen = user.role === 'admin' || issue.reporterId === user.id;
  if (!canReopen && issue.assigneeId !== user.id) {
    return { status: 403, message: '只有当前处理人或提交人可以转交/指派该问题' };
  }
  if (issue.status === '已关闭' && !canReopen) {
    return { status: 403, message: '只有提交人或管理员可以转交并重新开启已关闭的问题' };
  }
  if ((body.expectedStatus !== undefined && body.expectedStatus !== issue.status) ||
      (body.expectedAssigneeId !== undefined && body.expectedAssigneeId !== issue.assigneeId)) {
    return { status: 409, message: '问题状态或处理人已变更，请重新打开问题核对后再转交' };
  }
  const assigneeId = parsePositiveInt(body.assigneeId);
  if (!assigneeId) return { status: 400, message: '请选择有效的处理人' };
  const target = await User.findByPk(assigneeId, { transaction });
  if (!target) return { status: 404, message: '用户不存在' };
  if (!(await isProjectMember(issue.projectId, target.id, transaction))) {
    return { status: 400, message: '处理人必须是项目成员' };
  }
  const previousStatus = issue.status;
  const changed = issue.assigneeId !== target.id;
  const isTransfer = changed && issue.assigneeId !== null;
  // 待审核、已解决、已关闭即便选回原处理人也要恢复工作；进行中重复选同一人保留进度。
  if (changed || previousStatus !== '未解决') {
    issue.status = '未解决';
    issue.workStatus = '未开始';
  }
  issue.assigneeId = target.id;
  if (previousStatus === '已关闭') log('重新开启', `重新开启问题 #${issue.seq}`);
  const action = isTransfer ? '转交' : '指派';
  const note = previousStatus === '未解决' ? '' : `（${previousStatus} → 未解决）`;
  log(action, `${action}给 ${target.displayName}${note}`);
}));

router.post('/issues/:id/close', changeIssue(({ issue, user, log }) => {
  if (user.role !== 'admin' && issue.reporterId !== user.id) {
    return { status: 403, message: '只有提交人或管理员可以关闭问题' };
  }
  if (issue.status === '已关闭') return { status: 400, message: '问题已关闭' };
  issue.status = '已关闭';
  issue.workStatus = '未开始';
  log('关闭问题', `关闭问题 #${issue.seq}`);
}));

router.post('/issues/:id/reopen', changeIssue(({ issue, user, log }) => {
  if (user.role !== 'admin' && issue.reporterId !== user.id) {
    return { status: 403, message: '只有提交人或管理员可以重新开启问题' };
  }
  if (issue.status !== '已关闭') return { status: 400, message: '只有已关闭的问题才能重新开启' };
  issue.status = '未解决';
  issue.workStatus = '未开始';
  log('重新开启', `重新开启问题 #${issue.seq}`);
}));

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
    const safeName = path.basename(att.storedName || '');
    if (safeName && safeName === att.storedName) {
      await fs.promises.unlink(path.join(uploadsDir, safeName)).catch(() => {});
    }
  }
  // 审计日志挂到全局（issueId=null），保留可追溯痕迹
  await writeLog(null, req.user.id, '删除问题', `彻底删除问题 #${issue.seq}「${issue.title}」（项目ID ${issue.projectId}）`);
  res.json({ message: 'ok' });
});

// ---------- 附件 ----------

// POST /api/issues/:id/attachments（multipart，字段 files）
router.post('/issues/:id/attachments', attachmentUpload, async (req, res) => {
  const cleanupFiles = () => {
    if (req.files) req.files.forEach((f) => fs.promises.unlink(f.path).catch(() => {}));
  };
  let issue;
  try {
    issue = await loadIssue(req.params.id);
    if (!issue) {
      cleanupFiles();
      return res.status(404).json({ message: '问题不存在' });
    }
    if (!(await checkIssueAccess(req, res, issue))) {
      cleanupFiles();
      return;
    }
  } catch (e) {
    cleanupFiles();
    throw e;
  }
  if (!req.files || req.files.length === 0) return res.status(400).json({ message: '请选择要上传的文件' });

  const saved = [];
  const t = await sequelize.transaction();
  try {
    // 新附件追加到排序末尾（max(sort)+1 起递增），历史数据 sort=0 仍按 id 排
    let nextSort = ((await Attachment.max('sort', { where: { issueId: issue.id }, transaction: t })) || 0) + 1;
    for (const f of req.files) {
      const att = await Attachment.create({
        issueId: issue.id,
        filename: decodeOriginalName(f.originalname),
        storedName: f.filename,
        size: f.size,
        mime: f.mimetype || 'application/octet-stream',
        uploadedBy: req.user.id,
        sort: nextSort++,
      }, { transaction: t });
      saved.push({ ...att.toJSON(), uploader: { displayName: req.user.displayName } });
    }
    issue.updatedBy = req.user.id;
    await issue.save({ transaction: t });
    await t.commit();
  } catch (e) {
    await t.rollback();
    cleanupFiles();
    throw e;
  }
  await writeLog(issue.id, req.user.id, '上传附件', `上传附件 ${saved.length} 个`);
  res.json({ attachments: saved.map(toAttachmentJson) });
});

// PUT /api/issues/:id/attachments/order（跟随问题编辑权限，删除附件仍限上传者或管理员）
// 编辑问题拖拽排序后持久化：body { ids: [attachmentId...] } 按数组顺序重排 sort（1..N）
router.put('/issues/:id/attachments/order', async (req, res) => {
  const issue = await loadIssue(req.params.id);
  if (!issue) return res.status(404).json({ message: '问题不存在' });
  if (!(await checkIssueAccess(req, res, issue))) return;
  const { ids } = req.body || {};
  if (!Array.isArray(ids) || ids.length > 500) return res.status(400).json({ message: 'ids 必须是长度 ≤500 的数组' });
  if (ids.length === 0) return res.json({ message: 'ok' });
  const attIds = ids.map((n) => parsePositiveInt(n)).filter((n) => n !== null);
  if (attIds.length !== ids.length || new Set(attIds).size !== attIds.length) {
    return res.status(400).json({ message: 'ids 含有非法或重复值' });
  }
  // 只允许重排本问题下的附件
  const owned = await Attachment.count({ where: { issueId: issue.id, id: { [Op.in]: attIds } } });
  if (owned !== attIds.length) return res.status(400).json({ message: '存在不属于该问题的附件' });
  const t = await sequelize.transaction();
  try {
    for (let i = 0; i < attIds.length; i++) {
      await Attachment.update({ sort: i + 1 }, { where: { id: attIds[i] }, transaction: t });
    }
    await t.commit();
  } catch (e) {
    await t.rollback();
    throw e;
  }
  issue.updatedBy = req.user.id;
  await issue.save();
  await writeLog(issue.id, req.user.id, '调整附件顺序', `调整问题 #${issue.seq} 附件顺序（${attIds.length} 个）`);
  res.json({ message: 'ok' });
});

// GET /api/attachments/:id/download（图片 inline 预览，其余 attachment 下载）
router.get('/attachments/:id/download', async (req, res) => {
  const attId = parsePositiveInt(req.params.id);
  if (!attId) return res.status(404).json({ message: '附件不存在' });
  const att = await Attachment.findByPk(attId);
  if (!att) return res.status(404).json({ message: '附件不存在' });
  const issue = await Issue.findByPk(att.issueId);
  if (!issue) return res.status(404).json({ message: '附件不存在' });
  if (req.user.role !== 'admin' && !(await isProjectMember(issue.projectId, req.user.id))) {
    return res.status(403).json({ message: '无权限访问该项目' });
  }
  const safeName = path.basename(att.storedName || '');
  if (!safeName || safeName !== att.storedName) return res.status(404).json({ message: '附件文件已丢失' });
  const filePath = path.join(uploadsDir, safeName);
  try {
    await fs.promises.access(filePath, fs.constants.R_OK);
  } catch {
    return res.status(404).json({ message: '附件文件已丢失' });
  }
  const disposition = att.mime.startsWith('image/') && !/svg/i.test(att.mime) ? 'inline' : 'attachment';
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', att.mime);
  res.setHeader('Content-Disposition', `${disposition}; filename*=UTF-8''${encodeURIComponent(att.filename)}`);
  const stream = fs.createReadStream(filePath);
  stream.on('error', (err) => {
    console.error('[download] 读取附件流失败:', err.message);
    if (!res.headersSent) res.status(500).json({ message: '附件读取失败' });
    else res.destroy();
  });
  stream.pipe(res);
});

// DELETE /api/attachments/:id（上传者且具项目访问权限，或 admin）
router.delete('/attachments/:id', async (req, res) => {
  const attId = parsePositiveInt(req.params.id);
  if (!attId) return res.status(404).json({ message: '附件不存在' });
  const att = await Attachment.findByPk(attId);
  if (!att) return res.status(404).json({ message: '附件不存在' });
  const issue = await Issue.findByPk(att.issueId);
  if (issue && !(await checkIssueAccess(req, res, issue))) return;
  if (req.user.role !== 'admin' && att.uploadedBy !== req.user.id) {
    return res.status(403).json({ message: '只有上传者或管理员可以删除附件' });
  }
  const safeName = path.basename(att.storedName || '');
  await att.destroy();
  if (safeName && safeName === att.storedName) {
    await fs.promises.unlink(path.join(uploadsDir, safeName)).catch(() => {});
  }
  await writeLog(att.issueId, req.user.id, '删除附件', `删除附件「${att.filename}」`);
  res.json({ message: 'ok' });
});

module.exports = router;
