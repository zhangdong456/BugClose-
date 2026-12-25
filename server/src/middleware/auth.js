const jwt = require('jsonwebtoken');
const config = require('../config');
const { User, ProjectMember } = require('../models');
const { parsePositiveInt } = require('./asyncHandler');

// 认证：校验 JWT，并实时查库确认账号仍处于「启用」状态（禁用账号令牌立即失效）
async function auth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ message: '未登录或登录已过期' });
    let payload;
    try {
      payload = jwt.verify(token, config.jwtSecret);
    } catch (e) {
      return res.status(401).json({ message: '未登录或登录已过期' });
    }
    const userId = parsePositiveInt(payload && payload.id);
    if (!userId) return res.status(401).json({ message: '未登录或登录已过期' });
    const user = await User.findByPk(userId);
    if (!user) return res.status(401).json({ message: '未登录或登录已过期' });
    if (user.status === '禁用') return res.status(403).json({ message: '账号已被禁用' });
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ message: '无权限执行该操作' });
  next();
}

async function isProjectMember(projectId, userId, transaction) {
  const pid = parsePositiveInt(projectId);
  const uid = parsePositiveInt(userId);
  if (!pid || !uid) return false;
  const row = await ProjectMember.findOne({ where: { projectId: pid, userId: uid }, transaction });
  return !!row;
}

// 项目访问权限：admin 或项目成员（项目 id 取自 req.params.id / req.params.projectId）
function projectMember(paramName = 'id') {
  return async (req, res, next) => {
    try {
      const projectId = parsePositiveInt(req.params[paramName]);
      if (!projectId) return res.status(404).json({ message: '项目不存在' });
      if (req.user.role === 'admin') return next();
      if (await isProjectMember(projectId, req.user.id)) return next();
      return res.status(403).json({ message: '无权限访问该项目' });
    } catch (err) {
      next(err);
    }
  };
}

module.exports = { auth, adminOnly, projectMember, isProjectMember };
