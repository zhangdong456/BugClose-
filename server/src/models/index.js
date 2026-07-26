const { Sequelize, DataTypes } = require('sequelize');
const config = require('../config');

const sequelize = new Sequelize(config.db.name, config.db.user, config.db.pass, {
  host: config.db.host,
  port: config.db.port,
  dialect: 'mysql',
  logging: false,
  define: { underscored: true, charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' },
});

const User = sequelize.define('User', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  username: { type: DataTypes.STRING(32), allowNull: false, unique: true },
  passwordHash: { type: DataTypes.STRING(100), allowNull: false },
  displayName: { type: DataTypes.STRING(50), allowNull: false },
  role: { type: DataTypes.ENUM('admin', 'staff'), allowNull: false, defaultValue: 'staff' },
  status: { type: DataTypes.ENUM('启用', '禁用'), allowNull: false, defaultValue: '启用' },
  mustChangePassword: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
}, { tableName: 'users', updatedAt: false });

const Project = sequelize.define('Project', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  name: { type: DataTypes.STRING(50), allowNull: false },
  cover: { type: DataTypes.STRING(255), allowNull: true },
  description: { type: DataTypes.STRING(500), allowNull: false, defaultValue: '' },
  status: { type: DataTypes.ENUM('正常', '归档'), allowNull: false, defaultValue: '正常' },
}, { tableName: 'projects', updatedAt: false });

const ProjectMember = sequelize.define('ProjectMember', {
  projectId: { type: DataTypes.INTEGER, primaryKey: true },
  userId: { type: DataTypes.INTEGER, primaryKey: true },
}, { tableName: 'project_members', timestamps: false });

const Issue = sequelize.define('Issue', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  projectId: { type: DataTypes.INTEGER, allowNull: false },
  seq: { type: DataTypes.INTEGER, allowNull: false },
  title: { type: DataTypes.STRING(200), allowNull: false },
  type: { type: DataTypes.ENUM('缺陷', '任务', '提案'), allowNull: false },
  description: { type: DataTypes.TEXT, allowNull: false, defaultValue: '' },
  status: { type: DataTypes.ENUM('未解决', '待审核', '已解决', '已关闭'), allowNull: false, defaultValue: '未解决' },
  severity: { type: DataTypes.ENUM('普通', '紧急', '严重'), allowNull: false, defaultValue: '普通' },
  workStatus: { type: DataTypes.ENUM('未开始', '进行中'), allowNull: false, defaultValue: '未开始' },
  reporterId: { type: DataTypes.INTEGER, allowNull: false },
  assigneeId: { type: DataTypes.INTEGER, allowNull: true },
  planDate: { type: DataTypes.DATEONLY, allowNull: true },
  dueDate: { type: DataTypes.DATEONLY, allowNull: true },
  updatedBy: { type: DataTypes.INTEGER, allowNull: true },
}, {
  tableName: 'issues',
  indexes: [{ unique: true, fields: ['project_id', 'seq'] }],
  hooks: {
    // 兜底：任务进入 待审核/已解决/已关闭 后，workStatus 绝不允许为「进行中」
    beforeSave(issue) {
      if (['待审核', '已解决', '已关闭'].includes(issue.status) && issue.workStatus === '进行中') {
        issue.workStatus = '未开始';
      }
    },
  },
});

const IssueComment = sequelize.define('IssueComment', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  issueId: { type: DataTypes.INTEGER, allowNull: false },
  userId: { type: DataTypes.INTEGER, allowNull: false },
  content: { type: DataTypes.TEXT, allowNull: false },
}, { tableName: 'issue_comments', updatedAt: false });

const IssueLog = sequelize.define('IssueLog', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  issueId: { type: DataTypes.INTEGER, allowNull: true },
  userId: { type: DataTypes.INTEGER, allowNull: false },
  action: { type: DataTypes.STRING(50), allowNull: false },
  detail: { type: DataTypes.STRING(500), allowNull: false, defaultValue: '' },
}, { tableName: 'issue_logs', updatedAt: false });

const Attachment = sequelize.define('Attachment', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  issueId: { type: DataTypes.INTEGER, allowNull: false },
  filename: { type: DataTypes.STRING(255), allowNull: false },
  storedName: { type: DataTypes.STRING(255), allowNull: false },
  size: { type: DataTypes.INTEGER, allowNull: false },
  mime: { type: DataTypes.STRING(100), allowNull: false, defaultValue: 'application/octet-stream' },
  uploadedBy: { type: DataTypes.INTEGER, allowNull: false },
  // 老图片自动压缩标记（2026-07-22）：超 2 个月任务的图片压缩后置 1，避免重复压缩
  compressed: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  // 图片排序（2026-07-26）：编辑问题时拖拽排序持久化；新上传取 max(sort)+1 追加在尾；0 为历史数据
  sort: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
}, { tableName: 'attachments', updatedAt: false });

const Setting = sequelize.define('Setting', {
  key: { type: DataTypes.STRING(50), primaryKey: true },
  value: { type: DataTypes.STRING(255), allowNull: false },
}, { tableName: 'settings', timestamps: false });

// 关联
Project.hasMany(ProjectMember, { foreignKey: 'projectId' });
ProjectMember.belongsTo(Project, { foreignKey: 'projectId' });
ProjectMember.belongsTo(User, { foreignKey: 'userId', as: 'user' });
User.hasMany(ProjectMember, { foreignKey: 'userId' });

Issue.belongsTo(Project, { foreignKey: 'projectId', as: 'project' });
Issue.belongsTo(User, { foreignKey: 'reporterId', as: 'reporter' });
Issue.belongsTo(User, { foreignKey: 'assigneeId', as: 'assignee' });
Issue.belongsTo(User, { foreignKey: 'updatedBy', as: 'updater' });

IssueComment.belongsTo(User, { foreignKey: 'userId', as: 'user' });
IssueLog.belongsTo(User, { foreignKey: 'userId', as: 'user' });
Attachment.belongsTo(User, { foreignKey: 'uploadedBy', as: 'uploader' });
Attachment.belongsTo(Issue, { foreignKey: 'issueId', as: 'issue' });

// 序列化
function toPublicUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    role: u.role,
    status: u.status,
    mustChangePassword: u.mustChangePassword,
  };
}

function toIssueJson(issue) {
  const j = issue.toJSON ? issue.toJSON() : issue;
  return {
    id: j.id,
    seq: j.seq,
    projectId: j.projectId,
    title: j.title,
    type: j.type,
    description: j.description,
    status: j.status,
    severity: j.severity,
    workStatus: j.workStatus,
    reporterId: j.reporterId,
    reporterName: j.reporter ? j.reporter.displayName : (j.reporterName || null),
    assigneeId: j.assigneeId,
    assigneeName: j.assignee ? j.assignee.displayName : (j.assigneeName || null),
    planDate: j.planDate,
    dueDate: j.dueDate,
    createdAt: j.createdAt,
    updatedAt: j.updatedAt,
    updatedByName: j.updater ? j.updater.displayName : (j.updatedByName || null),
    attachmentCount: j.attachmentCount !== undefined ? Number(j.attachmentCount) : undefined,
  };
}

function toAttachmentJson(att) {
  const j = att.toJSON ? att.toJSON() : att;
  return {
    id: j.id,
    filename: j.filename,
    size: j.size,
    mime: j.mime,
    url: `/uploads/${j.storedName}`,
    sort: j.sort,
    uploadedByName: j.uploader ? j.uploader.displayName : (j.uploadedByName || null),
    createdAt: j.createdAt,
  };
}

async function getSetting(key, def) {
  const row = await Setting.findByPk(key);
  return row ? row.value : def;
}

async function setSetting(key, value) {
  await Setting.upsert({ key, value: String(value) });
}

async function getMaxAttachmentSizeMb() {
  const v = parseInt(await getSetting('max_attachment_size_mb', '10'), 10);
  return Number.isFinite(v) && v > 0 ? v : 10;
}

module.exports = {
  sequelize,
  User,
  Project,
  ProjectMember,
  Issue,
  IssueComment,
  IssueLog,
  Attachment,
  Setting,
  toPublicUser,
  toIssueJson,
  toAttachmentJson,
  getSetting,
  setSetting,
  getMaxAttachmentSizeMb,
};
