const jwt = require('jsonwebtoken');
const config = require('../config');
const { User, ProjectMember } = require('../models');

// 认证：校验 JWT，并实时查库确认账号仍处于「启用」状态（禁用账号令牌立即失效）
async function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: '未登录或登录已过期' });
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch (e) {
    return res.status(401).json({ message: '未登录或登录已过期' });
  }
  const user = await User.findByPk(payload.id);
  if (!user) return res.status(401).json({ message: '未登录或登录已过期' });
  if (user.status === '禁用') return res.status(403).json({ message: '账号已被禁用' });
  req.user = user;
  next();
}

function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ message: '无权限执行该操作' });
  next();
}

async function isProjectMember(projectId, userId) {
  const row = await ProjectMember.findOne({ where: { projectId, userId } });
  return !!row;
}

// 项目访问权限：admin 或项目成员（项目 id 取自 req.params.id / req.params.projectId）
function projectMember(paramName = 'id') {
  return async (req, res, next) => {
    const projectId = parseInt(req.params[paramName], 10);
    if (req.user.role === 'admin') return next();
    if (await isProjectMember(projectId, req.user.id)) return next();
    return res.status(403).json({ message: '无权限访问该项目' });
  };
}

module.exports = { auth, adminOnly, projectMember, isProjectMember };
