const { Sequelize, DataTypes } = require('sequelize');
const config = require('../config');

const sequelize = new Sequelize(config.db.name, config.db.user, config.db.pass, {
  host: config.db.host,
  port: config.db.port,
  dialect: 'mysql',
  logging: false,
  pool: { max: 20, min: 0, acquire: 30000, idle: 10000 },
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
}, {
  tableName: 'project_members',
  timestamps: false,
  indexes: [{ name: 'idx_project_members_user_id', fields: ['user_id'] }],
});

const Issue = sequelize.define('Issue', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  projectId: { type: DataTypes.INTEGER, allowNull: false },
  seq: { type: DataTypes.INTEGER, allowNull: false },
  title: { type: DataTypes.STRING(200), allowNull: false },
  type: { type: DataTypes.ENUM('缺陷', '任务', '提案'), allowNull: false },
  description: { type: DataTypes.TEXT, allowNull: false, defaultValue: '' },
  status: { type: DataTypes.ENUM('未解决', '待审核', '已解决', '已关闭'), allowNull: false, defaultValue: '未解决' },
  // 保持数据库 ENUM 为 原值（普通/紧急/严重）确保线上存量数据零风险；前端文本映射为 低/中/高，默认「中」（紧急）
  severity: { type: DataTypes.ENUM('普通', '紧急', '严重'), allowNull: false, defaultValue: '紧急' },
  workStatus: { type: DataTypes.ENUM('未开始', '进行中'), allowNull: false, defaultValue: '未开始' },
  reporterId: { type: DataTypes.INTEGER, allowNull: false },
  assigneeId: { type: DataTypes.INTEGER, allowNull: true },
  planDate: { type: DataTypes.DATEONLY, allowNull: true },
  dueDate: { type: DataTypes.DATEONLY, allowNull: true },
  updatedBy: { type: DataTypes.INTEGER, allowNull: true },
}, {
  tableName: 'issues',
  indexes: [
    { unique: true, fields: ['project_id', 'seq'] },
    { name: 'idx_issues_project_status', fields: ['project_id', 'status'] },
    { name: 'idx_issues_assignee_status', fields: ['assignee_id', 'status'] },
    { name: 'idx_issues_reporter_assignee', fields: ['reporter_id', 'assignee_id'] },
    { name: 'idx_issues_project_updated', fields: ['project_id', 'updated_at'] },
  ],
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
}, {
  tableName: 'issue_comments',
  updatedAt: false,
  indexes: [
    { name: 'idx_issue_comments_issue_id', fields: ['issue_id'] },
    { name: 'idx_issue_comments_user_id', fields: ['user_id'] },
  ],
});

const IssueLog = sequelize.define('IssueLog', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  issueId: { type: DataTypes.INTEGER, allowNull: true },
  userId: { type: DataTypes.INTEGER, allowNull: false },
  action: { type: DataTypes.STRING(50), allowNull: false },
  detail: { type: DataTypes.STRING(500), allowNull: false, defaultValue: '' },
}, {
  tableName: 'issue_logs',
  updatedAt: false,
  indexes: [
    { name: 'idx_issue_logs_issue_id', fields: ['issue_id'] },
    { name: 'idx_issue_logs_user_action_issue', fields: ['user_id', 'action', 'issue_id'] },
  ],
});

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
}, {
  tableName: 'attachments',
  updatedAt: false,
  indexes: [
    { name: 'idx_attachments_issue_sort', fields: ['issue_id', 'sort', 'id'] },
    { name: 'idx_attachments_uploaded_by', fields: ['uploaded_by'] },
    { name: 'idx_attachments_compressed', fields: ['compressed'] },
  ],
});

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
IssueLog.belongsTo(Issue, { foreignKey: 'issueId', as: 'issue' });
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
    uploadedBy: j.uploadedBy,
    uploadedByName: j.uploader ? j.uploader.displayName : (j.uploadedByName || null),
    createdAt: j.createdAt,
  };
}

// 启动时幂等补建缺失的普通业务索引（仅 ADD INDEX，绝不修改任何表结构列或存量数据；异常仅警告不阻断启动）
const REQUIRED_INDEXES = [
  { table: 'project_members', name: 'idx_project_members_user_id', cols: ['user_id'] },
  { table: 'issues', name: 'idx_issues_project_status', cols: ['project_id', 'status'] },
  { table: 'issues', name: 'idx_issues_assignee_status', cols: ['assignee_id', 'status'] },
  { table: 'issues', name: 'idx_issues_reporter_assignee', cols: ['reporter_id', 'assignee_id'] },
  { table: 'issues', name: 'idx_issues_project_updated', cols: ['project_id', 'updated_at'] },
  { table: 'issue_comments', name: 'idx_issue_comments_issue_id', cols: ['issue_id'] },
  { table: 'issue_comments', name: 'idx_issue_comments_user_id', cols: ['user_id'] },
  { table: 'issue_logs', name: 'idx_issue_logs_issue_id', cols: ['issue_id'] },
  { table: 'issue_logs', name: 'idx_issue_logs_user_action_issue', cols: ['user_id', 'action', 'issue_id'] },
  { table: 'attachments', name: 'idx_attachments_issue_sort', cols: ['issue_id', 'sort', 'id'] },
  { table: 'attachments', name: 'idx_attachments_uploaded_by', cols: ['uploaded_by'] },
  { table: 'attachments', name: 'idx_attachments_compressed', cols: ['compressed'] },
];

async function ensureIndexes() {
  try {
    const [rows] = await sequelize.query(
      'SELECT TABLE_NAME AS tableName, INDEX_NAME AS indexName FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE()'
    );
    const existing = new Set(
      rows.map((r) => `${String(r.tableName).toLowerCase()}.${String(r.indexName).toLowerCase()}`)
    );
    let created = 0;
    for (const idx of REQUIRED_INDEXES) {
      if (existing.has(`${idx.table.toLowerCase()}.${idx.name.toLowerCase()}`)) continue;
      const colSql = idx.cols.map((c) => `\`${c}\``).join(', ');
      try {
        await sequelize.query(
          `ALTER TABLE \`${idx.table}\` ADD INDEX \`${idx.name}\` (${colSql}), ALGORITHM=INPLACE, LOCK=NONE`
        );
        created += 1;
      } catch (e) {
        const errno = e && e.original && e.original.errno;
        // 1061=Duplicate key name（并发已建）；1142=无 DDL 权限 / 1072=列不存在（确定性错误无需重试）
        if (errno === 1061) continue;
        if (errno === 1142 || errno === 1072) {
          console.warn(`[db] 索引 ${idx.table}.${idx.name} 创建跳过: ${e.message}`);
          continue;
        }
        try {
          await sequelize.query(`ALTER TABLE \`${idx.table}\` ADD INDEX \`${idx.name}\` (${colSql})`);
          created += 1;
        } catch (e2) {
          if (!(e2 && e2.original && e2.original.errno === 1061)) {
            console.warn(`[db] 索引 ${idx.table}.${idx.name} 创建跳过: ${e2.message}`);
          }
        }
      }
    }
    if (created > 0) console.log(`[db] 已自动补建 ${created} 个性能索引`);
  } catch (e) {
    console.warn('[db] 索引检查跳过:', e.message);
  }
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
  ensureIndexes,
  getSetting,
  setSetting,
  getMaxAttachmentSizeMb,
};
