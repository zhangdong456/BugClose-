const { IssueLog } = require('../models');

// 写操作日志（issueId 可为 null，例如登录）
async function writeLog(issueId, userId, action, detail = '') {
  try {
    await IssueLog.create({ issueId, userId, action, detail: String(detail).slice(0, 500) });
  } catch (e) {
    console.error('写日志失败:', e.message);
  }
}

module.exports = { writeLog };
