/**
 * BugTracker API 全流程契约自测
 * 用法：
 *   node scripts/test-api.js              —— 自管理模式：自动重建 bugtracker_test 库并在 8090 起独立实例（默认，推荐）
 *   node scripts/test-api.js <baseUrl>    —— 外部模式：打已运行的实例（需自行保证库干净）
 */
const EXTERNAL_BASE = process.argv[2];
const TEST_PORT = parseInt(process.env.TEST_PORT || '8090', 10);
const TEST_DB = process.env.TEST_DB_NAME || 'bugtracker_test';
const BASE = EXTERNAL_BASE || `http://127.0.0.1:${TEST_PORT}`;

let passed = 0;
let failed = 0;
const failures = [];

function ok(name, cond, extra = '') {
  if (cond) {
    passed++;
    console.log(`  ✔ ${name}`);
  } else {
    failed++;
    failures.push(name + (extra ? ` — ${extra}` : ''));
    console.log(`  ✘ ${name} ${extra}`);
  }
}

async function api(method, path, { token, body, form, raw } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(BASE + path, { method, headers, body: payload });
  if (raw) return res;
  let json = null;
  try { json = await res.json(); } catch (e) { /* 非 JSON */ }
  return { status: res.status, json, headers: res.headers };
}

const PNG_BUF = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

function fileForm(field, files, extraFields = {}) {
  const form = new FormData();
  for (const [k, v] of Object.entries(extraFields)) form.append(k, v);
  for (const f of files) form.append(field, new Blob([f.buf], { type: f.type }), f.name);
  return form;
}

async function main() {
  console.log(`\n== BugTracker API 自测 @ ${BASE} ==\n`);

  // 自管理模式：重建独立测试库 + 拉起独立实例（绝不触碰主库 bugtracker）
  let child = null;
  if (!EXTERNAL_BASE) {
    const { resetDatabase, startServer } = require('./_test-env');
    await resetDatabase(TEST_DB);
    child = await startServer({ port: TEST_PORT, dbName: TEST_DB });
  }

  try {
  // ---------- 认证 ----------
  console.log('[认证]');
  let r = await api('POST', '/api/auth/login', { body: { username: 'admin', password: 'wrong' } });
  ok('错误密码登录返回 401「密码错误」', r.status === 401 && r.json.message === '密码错误', r.json && r.json.message);
  r = await api('POST', '/api/auth/login', { body: { username: 'no_such_user', password: 'whatever' } });
  ok('账户名不存在登录返回 401「账户名不存在」', r.status === 401 && r.json.message === '账户名不存在', r.json && r.json.message);
  r = await api('POST', '/api/auth/login', { body: { username: 'admin', password: 'admin123' } });
  ok('admin 登录成功', r.status === 200 && r.json.token && r.json.user.username === 'admin');
  ok('admin mustChangePassword=true', r.json.user && r.json.user.mustChangePassword === true);
  const admin = r.json.token;
  r = await api('GET', '/api/auth/me', { token: admin });
  ok('GET /auth/me 返回当前用户', r.status === 200 && r.json.user.role === 'admin');
  r = await api('GET', '/api/auth/me');
  ok('无 token 访问返回 401', r.status === 401);

  // ---------- 员工管理 ----------
  console.log('[员工管理]');
  r = await api('POST', '/api/admin/users', { token: admin, body: { username: 'user_a', displayName: '张三', password: 'pass123456', role: 'staff' } });
  ok('创建员工 A', r.status === 200 && r.json.user.username === 'user_a', JSON.stringify(r.json));
  const userA = r.json.user;
  r = await api('POST', '/api/admin/users', { token: admin, body: { username: 'user_b', displayName: '李四', password: 'pass123456', role: 'staff' } });
  const userB = r.json.user;
  ok('创建员工 B', r.status === 200);
  r = await api('POST', '/api/admin/users', { token: admin, body: { username: 'user_c', displayName: '王五', password: 'pass123456', role: 'staff' } });
  const userC = r.json.user;
  ok('创建员工 C（非项目成员）', r.status === 200);
  r = await api('POST', '/api/admin/users', { token: admin, body: { username: 'user_a', displayName: '重复', password: 'pass123456', role: 'staff' } });
  ok('重复 username 返回 400', r.status === 400);
  r = await api('POST', '/api/admin/users', { token: admin, body: { username: 'a!', displayName: 'x', password: 'pass123456', role: 'staff' } });
  ok('非法 username 返回 400', r.status === 400);
  r = await api('GET', '/api/admin/users', { token: admin });
  ok('员工列表含禁用、按 id 升序', r.status === 200 && r.json.list.length >= 4 && r.json.list.every((u, i, arr) => i === 0 || arr[i - 1].id < u.id));

  // 员工登录 & 改密码
  r = await api('POST', '/api/auth/login', { body: { username: 'user_a', password: 'pass123456' } });
  const tokA = r.json.token;
  ok('员工 A 登录', r.status === 200 && !!tokA);
  r = await api('POST', '/api/auth/login', { body: { username: 'user_b', password: 'pass123456' } });
  const tokB = r.json.token;
  r = await api('POST', '/api/auth/login', { body: { username: 'user_c', password: 'pass123456' } });
  const tokC = r.json.token;
  r = await api('POST', '/api/auth/change-password', { token: tokA, body: { oldPassword: 'wrong', newPassword: 'newpass123' } });
  ok('旧密码错误改密码返回 400', r.status === 400);
  r = await api('POST', '/api/auth/change-password', { token: tokA, body: { oldPassword: 'pass123456', newPassword: '12345' } });
  ok('新密码不足 6 位返回 400', r.status === 400);
  r = await api('POST', '/api/auth/change-password', { token: tokA, body: { oldPassword: 'pass123456', newPassword: 'newpass123' } });
  ok('A 修改密码成功', r.status === 200 && r.json.message === 'ok');
  r = await api('POST', '/api/auth/login', { body: { username: 'user_a', password: 'newpass123' } });
  ok('A 用新密码登录且 mustChangePassword=false', r.status === 200 && r.json.user.mustChangePassword === false);

  r = await api('GET', '/api/admin/users', { token: tokA });
  ok('staff 访问员工管理返回 403', r.status === 403);

  // ---------- 项目管理 ----------
  console.log('[项目管理]');
  r = await api('POST', '/api/projects', { token: admin, form: fileForm('coverFile', [{ buf: PNG_BUF, type: 'image/png', name: 'cover.png' }], { name: '订单系统', description: '订单中台项目' }) });
  ok('创建项目（含封面）', r.status === 200 && r.json.project.name === '订单系统' && /^\/uploads\//.test(r.json.project.cover || ''), JSON.stringify(r.json));
  const proj = r.json.project;
  r = await api('GET', `/api/projects/${proj.id}`, { token: admin });
  ok('创建者（admin）自动加入项目成员（2026-07-21 新增）', r.status === 200 && r.json.members.length === 1 && r.json.members[0].username === 'admin', JSON.stringify(r.json.members || r.json));
  r = await api('POST', '/api/projects', { token: admin, form: fileForm('coverFile', [], { name: '无封面项目' }) });
  ok('创建无封面项目 cover=null', r.status === 200 && r.json.project.cover === null);
  const proj2 = r.json.project;
  r = await api('POST', '/api/projects', { token: tokA, form: fileForm('coverFile', [], { name: '越权项目' }) });
  ok('staff 创建项目返回 403', r.status === 403);
  r = await api('POST', '/api/projects', { token: admin, form: fileForm('coverFile', [], {}) });
  ok('项目缺少 name 返回 400', r.status === 400);

  r = await api('POST', `/api/projects/${proj.id}/members`, { token: admin, body: { userId: userA.id } });
  ok('添加成员 A', r.status === 200 && r.json.message === 'ok');
  r = await api('POST', `/api/projects/${proj.id}/members`, { token: admin, body: { userId: userB.id } });
  ok('添加成员 B', r.status === 200);
  r = await api('POST', `/api/projects/${proj.id}/members`, { token: admin, body: { userId: userA.id } });
  ok('重复添加成员返回 400', r.status === 400);
  r = await api('POST', `/api/projects/${proj.id}/members`, { token: admin, body: { userId: 99999 } });
  ok('添加不存在用户返回 404', r.status === 404);

  r = await api('GET', `/api/projects/${proj.id}`, { token: tokA });
  ok('成员可查看项目详情与成员列表', r.status === 200 && r.json.members.length === 3 && r.json.members.some((m) => m.username === 'admin'));
  r = await api('GET', `/api/projects/${proj.id}`, { token: tokC });
  ok('非成员查看项目详情返回 403', r.status === 403);
  r = await api('GET', '/api/projects', { token: tokC });
  ok('非成员项目列表为空', r.status === 200 && r.json.list.length === 0);
  r = await api('GET', '/api/projects', { token: tokA });
  ok('成员项目列表仅含参与项目且带统计字段', r.status === 200 && r.json.list.length === 1 && r.json.list[0].memberCount === 3 && r.json.list[0].issueCount === 0);
  r = await api('GET', '/api/projects?keyword=订单', { token: admin });
  ok('admin 关键字搜索项目', r.status === 200 && r.json.list.some((p) => p.id === proj.id));
  r = await api('PUT', `/api/projects/${proj2.id}`, { token: admin, form: fileForm('coverFile', [], { name: '无封面项目', status: '归档' }) });
  ok('归档项目', r.status === 200 && r.json.project.status === '归档');

  // ---------- 问题：创建 ----------
  console.log('[问题·创建]');
  r = await api('POST', `/api/projects/${proj.id}/issues`, { token: tokC, body: { title: 'x', type: '缺陷', severity: '普通' } });
  ok('非成员提交问题返回 403', r.status === 403);
  r = await api('POST', `/api/projects/${proj.id}/issues`, { token: tokA, body: { type: '缺陷', severity: '普通' } });
  ok('缺少标题返回 400', r.status === 400);
  r = await api('POST', `/api/projects/${proj.id}/issues`, { token: tokA, body: { title: 'x', type: '其他', severity: '普通' } });
  ok('非法类型返回 400', r.status === 400);
  r = await api('POST', `/api/projects/${proj.id}/issues`, { token: tokA, body: { title: 'x', type: '缺陷', severity: '普通', assigneeId: userC.id } });
  ok('指派非项目成员返回 400', r.status === 400);
  r = await api('POST', `/api/projects/${proj.id}/issues`, {
    token: tokA,
    body: { title: '支付接口偶发超时', type: '缺陷', severity: '严重', description: '高峰期 10% 请求超时', assigneeId: userB.id, planDate: '2026-07-20', dueDate: '2026-07-25' },
  });
  ok('A 提交问题并指派 B', r.status === 200 && r.json.issue.seq === 1 && r.json.issue.status === '未解决' && r.json.issue.workStatus === '未开始', JSON.stringify(r.json.issue || r.json));
  const issue1 = r.json.issue;
  r = await api('POST', `/api/projects/${proj.id}/issues`, { token: tokA, body: { title: '优化首页加载', type: '提案' } });
  const issue2 = r.json.issue;
  ok('第二个问题 seq=2（省略 severity 默认为「紧急」即前端「中」）', r.status === 200 && issue2.seq === 2 && issue2.severity === '紧急', JSON.stringify(issue2));
  r = await api('POST', `/api/projects/${proj.id}/issues`, { token: tokA, body: { title: 'x', type: '缺陷', severity: '超高' } });
  ok('非法严重程度返回 400', r.status === 400);
  r = await api('POST', `/api/projects/${proj.id}/issues`, { token: tokA, body: { title: 'x', type: '缺陷', severity: '普通', planDate: '2026-02-31' } });
  ok('非法计划日期返回 400（不崩溃）', r.status === 400);
  r = await api('GET', '/api/projects/abc/issues', { token: tokA });
  ok('非法非数字项目 ID 返回 404（不崩溃）', r.status === 404);
  r = await api('GET', `/api/projects/${proj.id}/issues?assigneeId=abc`, { token: tokA });
  ok('非法非数字筛选参数返回 400（不崩溃）', r.status === 400);
  r = await api('GET', '/api/issues/not-a-number', { token: tokA });
  ok('非法非数字问题 ID 返回 404（不崩溃）', r.status === 404);

  // 并发 seq 唯一性
  const concurrent = await Promise.all([1, 2, 3, 4].map((i) =>
    api('POST', `/api/projects/${proj.id}/issues`, { token: tokA, body: { title: `并发问题${i}`, type: '任务', severity: '普通' } })
  ));
  const seqs = concurrent.map((c) => c.json.issue && c.json.issue.seq);
  ok('并发创建 4 个问题 seq 唯一且连续', concurrent.every((c) => c.status === 200) && new Set(seqs).size === 4 && Math.max(...seqs) === 6, JSON.stringify(seqs));

  // ---------- 问题：附件 ----------
  console.log('[附件]');
  r = await api('POST', `/api/issues/${issue1.id}/attachments`, {
    token: tokA,
    form: fileForm('files', [
      { buf: PNG_BUF, type: 'image/png', name: '截图.png' },
      { buf: Buffer.from('error log content'), type: 'text/plain', name: '日志.txt' },
    ]),
  });
  ok('上传 2 个附件（含中文名）', r.status === 200 && r.json.attachments.length === 2 && r.json.attachments[0].filename === '截图.png', JSON.stringify(r.json));
  const attPng = r.json.attachments[0];
  const attTxt = r.json.attachments[1];
  r = await api('POST', `/api/issues/${issue1.id}/attachments`, { token: tokA, form: fileForm('files', [{ buf: Buffer.from('MZ'), type: 'application/octet-stream', name: 'virus.EXE' }]) });
  ok('禁止扩展名（.EXE 大写）返回 400', r.status === 400);
  r = await api('POST', `/api/issues/${issue1.id}/attachments`, { token: tokC, form: fileForm('files', [{ buf: PNG_BUF, type: 'image/png', name: 'x.png' }]) });
  ok('非成员上传附件返回 403', r.status === 403);

  let dl = await api('GET', `/api/attachments/${attPng.id}/download`, { token: tokB, raw: true });
  ok('图片附件 inline 可预览', dl.status === 200 && (dl.headers.get('content-disposition') || '').startsWith('inline'));
  dl = await api('GET', `/api/attachments/${attTxt.id}/download`, { token: tokB, raw: true });
  ok('文本附件 attachment 下载', dl.status === 200 && (dl.headers.get('content-disposition') || '').startsWith('attachment'));
  dl = await api('GET', `/api/attachments/${attPng.id}/download`, { token: tokC, raw: true });
  ok('非成员下载附件返回 403', dl.status === 403);
  dl = await api('GET', `/api/attachments/${attPng.id}/download`, { raw: true });
  ok('未登录下载附件返回 401', dl.status === 401);
  dl = await fetch(BASE + attPng.url);
  ok('/uploads 静态目录可直接访问图片', dl.status === 200);

  // ---------- 问题：状态流转全流程 ----------
  console.log('[状态流转]');
  r = await api('POST', `/api/issues/${issue1.id}/start`, { token: tokA });
  ok('非处理人开始工作返回 403', r.status === 403);
  r = await api('POST', `/api/issues/${issue1.id}/start`, { token: tokB });
  ok('B 开始工作 → 进行中', r.status === 200 && r.json.issue.workStatus === '进行中');
  r = await api('POST', `/api/issues/${issue1.id}/start`, { token: tokB });
  ok('重复开始工作返回 400', r.status === 400);
  // 暂停工作（2026-08-08 新增）：进行中 → 未开始
  r = await api('POST', `/api/issues/${issue1.id}/pause`, { token: tokA });
  ok('非处理人暂停工作返回 403', r.status === 403);
  r = await api('POST', `/api/issues/${issue1.id}/pause`, { token: tokB });
  ok('B 暂停工作 → 未开始', r.status === 200 && r.json.issue.workStatus === '未开始');
  r = await api('POST', `/api/issues/${issue1.id}/pause`, { token: tokB });
  ok('未开始时暂停返回 400', r.status === 400);
  r = await api('POST', `/api/issues/${issue1.id}/start`, { token: tokB });
  ok('暂停后可重新开始 → 进行中', r.status === 200 && r.json.issue.workStatus === '进行中');
  r = await api('POST', `/api/issues/${issue1.id}/assign`, { token: tokB, body: { assigneeId: userC.id } });
  ok('转交给非成员返回 400', r.status === 400);
  // 2026-07-22 权限收紧：转交/指派仅当前处理人或提交人（或 admin）
  r = await api('POST', `/api/projects/${proj.id}/members`, { token: admin, body: { userId: userC.id } });
  ok('临时把 C 加为项目成员', r.status === 200);
  r = await api('POST', `/api/issues/${issue1.id}/assign`, { token: tokC, body: { assigneeId: userB.id } });
  ok('项目成员但非处理人/提交人转交返回 403', r.status === 403 && (r.json.message || '').includes('当前处理人或提交人'), JSON.stringify(r.json));
  r = await api('DELETE', `/api/projects/${proj.id}/members/${userC.id}`, { token: admin });
  ok('移除临时成员 C', r.status === 200);
  r = await api('POST', `/api/issues/${issue1.id}/assign`, { token: tokB, body: { assigneeId: userA.id } });
  ok('B 转交 A → workStatus 回到未开始', r.status === 200 && r.json.issue.assigneeId === userA.id && r.json.issue.workStatus === '未开始');
  r = await api('POST', `/api/issues/${issue1.id}/start`, { token: tokA });
  ok('A 开始工作', r.status === 200 && r.json.issue.workStatus === '进行中');
  r = await api('POST', `/api/issues/${issue1.id}/complete`, { token: tokA });
  ok('A 完成 → 待审核', r.status === 200 && r.json.issue.status === '待审核');
  ok('提交人=处理人时完成，workStatus 也回未开始', r.json.issue.workStatus === '未开始');
  r = await api('POST', `/api/issues/${issue1.id}/review`, { token: tokB, body: { approved: true } });
  ok('非提交人审核返回 403', r.status === 403);
  r = await api('POST', `/api/issues/${issue1.id}/review`, { token: tokA, body: { approved: false, comment: '仍复现' } });
  ok('提交人审核打回 → 未解决', r.status === 200 && r.json.issue.status === '未解决');
  // 新增需求：打回后重新指派给 B，验证「完成后自动转交提交人」
  r = await api('POST', `/api/issues/${issue1.id}/assign`, { token: tokA, body: { assigneeId: userB.id } });
  ok('打回后重新指派给 B', r.status === 200 && r.json.issue.assigneeId === userB.id && r.json.issue.workStatus === '未开始');
  r = await api('POST', `/api/issues/${issue1.id}/start`, { token: tokB });
  ok('B 开始工作', r.status === 200 && r.json.issue.workStatus === '进行中');
  r = await api('POST', `/api/issues/${issue1.id}/complete`, { token: tokB });
  ok('B 完成 → 待审核', r.status === 200 && r.json.issue.status === '待审核');
  ok('完成后自动转交给提交人 A 且 workStatus 回未开始', r.json.issue.assigneeId === userA.id && r.json.issue.workStatus === '未开始');
  r = await api('POST', `/api/issues/${issue1.id}/review`, { token: tokA, body: { approved: true } });
  ok('审核通过 → 已解决', r.status === 200 && r.json.issue.status === '已解决');
  ok('已解决时 workStatus 绝不为进行中', r.json.issue.workStatus === '未开始');
  r = await api('POST', `/api/issues/${issue1.id}/close`, { token: tokB });
  ok('非提交人关闭返回 403', r.status === 403);
  r = await api('POST', `/api/issues/${issue1.id}/close`, { token: tokA });
  ok('提交人关闭 → 已关闭', r.status === 200 && r.json.issue.status === '已关闭');
  r = await api('POST', `/api/issues/${issue1.id}/close`, { token: tokA });
  ok('重复关闭返回 400', r.status === 400);
  r = await api('POST', `/api/issues/${issue1.id}/complete`, { token: tokA });
  ok('已关闭后完成返回 400', r.status === 400);
  r = await api('POST', `/api/issues/${issue1.id}/start`, { token: tokA });
  ok('已关闭状态开始工作返回 400（禁止写入虚假开始日志）', r.status === 400);

  // ---------- 评论 / 日志 / 详情 ----------
  console.log('[评论·日志·详情]');
  r = await api('POST', `/api/issues/${issue1.id}/comments`, { token: tokB, body: { content: '已定位到连接池配置问题' } });
  ok('成员评论成功', r.status === 200 && r.json.comment.displayName === '李四');
  r = await api('POST', `/api/issues/${issue1.id}/comments`, { token: tokB, body: { content: '' } });
  ok('空评论返回 400', r.status === 400);
  r = await api('POST', `/api/issues/${issue1.id}/comments`, { token: tokC, body: { content: 'x' } });
  ok('非成员评论返回 403', r.status === 403);

  r = await api('GET', `/api/issues/${issue1.id}`, { token: tokA });
  const detail = r.json;
  ok('详情包含 projectName/comments/logs/attachments', r.status === 200 && detail.issue.projectName === '订单系统' && detail.comments.length === 1 && detail.attachments.length === 2);
  ok('操作日志最新记录在最上方', detail.logs.length > 1 && detail.logs[0].action === '评论' && detail.logs.every((log, i, logs) => i === 0 || logs[i - 1].id > log.id));
  const actions = (detail.logs || []).map((l) => l.action + (l.detail ? `:${l.detail}` : ''));
  const needLogs = ['创建问题', '上传附件:上传附件 2 个', '开始工作', '暂停工作', '转交:转交给 张三', '完成，提交审核', '自动转交', '审核打回', '审核通过', '关闭问题', '评论'];
  ok('日志完整记录全部操作', needLogs.every((n) => actions.some((a) => a.startsWith(n))), JSON.stringify(actions));

  // ---------- 附件排序（2026-07-26 新增） ----------
  console.log('[附件排序]');
  r = await api('GET', `/api/issues/${issue1.id}`, { token: tokA });
  ok('新上传附件按 max(sort)+1 递增（1,2）', r.status === 200 && r.json.attachments.length === 2 && r.json.attachments[0].sort === 1 && r.json.attachments[1].sort === 2, JSON.stringify((r.json.attachments || []).map((a) => a.sort)));
  r = await api('PUT', `/api/issues/${issue1.id}/attachments/order`, { token: tokA, body: { ids: [attTxt.id, attPng.id] } });
  ok('提交人调整附件顺序成功', r.status === 200 && r.json.message === 'ok', JSON.stringify(r.json));
  r = await api('GET', `/api/issues/${issue1.id}`, { token: tokA });
  ok('详情按 sort 顺序返回（txt 在前）', r.status === 200 && r.json.attachments[0].id === attTxt.id && r.json.attachments[1].id === attPng.id, JSON.stringify((r.json.attachments || []).map((a) => a.id)));
  r = await api('PUT', `/api/issues/${issue1.id}/attachments/order`, { token: tokC, body: { ids: [attPng.id] } });
  ok('无关人员调整顺序返回 403', r.status === 403);
  r = await api('PUT', `/api/issues/${issue1.id}/attachments/order`, { token: tokA, body: { ids: [attPng.id, 999999] } });
  ok('含不属于该问题的附件返回 400', r.status === 400);
  r = await api('PUT', `/api/issues/${issue1.id}/attachments/order`, { token: tokA, body: { ids: [attPng.id, attPng.id] } });
  ok('含重复附件 ID 返回 400', r.status === 400);
  r = await api('GET', `/api/issues/${issue1.id}`, { token: tokA });
  ok('附件对象返回上传者 ID（uploadedBy）', r.status === 200 && r.json.attachments.every((a) => a.uploadedBy === userA.id));
  r = await api('POST', `/api/issues/${issue1.id}/attachments`, { token: tokA, form: fileForm('files', [{ buf: PNG_BUF, type: 'image/png', name: '追加.png' }]) });
  ok('重排后再上传仍递增（sort=3）', r.status === 200 && r.json.attachments[0].sort === 3, JSON.stringify(r.json));

  // ---------- 列表筛选 / 视图 ----------
  console.log('[列表·筛选]');
  r = await api('GET', `/api/projects/${proj.id}/issues?view=reported`, { token: tokA });
  ok('视图 reported（我提交的）', r.status === 200 && r.json.total === 6 && r.json.list.every((i) => i.reporterId === userA.id));
  // 我的待办（2026-07-19 口径）：指派给我的 + 我提交但未指派处理人的，且 status∈未解决/待审核
  // 此时 proj 中：issue2 + 并发问题×4（均 A 提交未指派）= 5；issue1 已关闭不计
  r = await api('GET', `/api/projects/${proj.id}/issues?view=todo`, { token: tokA });
  ok('视图 todo 含我提交但未指派的（A=5）', r.status === 200 && r.json.total === 5 && r.json.list.every((i) => i.assigneeId === userA.id || (i.reporterId === userA.id && i.assigneeId === null)), String(r.json.total));
  r = await api('GET', `/api/projects/${proj.id}/issues?view=todo`, { token: tokB });
  ok('视图 todo（B 无待办=0）', r.status === 200 && r.json.total === 0);
  // 视图 assigned 新口径（2026-07-26）：当前处理人是我（任何状态）+ 我完成过的历史任务
  // proj 中 B 完成过 issue1（已关闭且处理人已转回 A），新口径下仍应出现在 B 的「分配给我」
  r = await api('GET', `/api/projects/${proj.id}/issues?view=assigned`, { token: tokB });
  ok('视图 assigned 含我完成过的历史任务（B→issue1，虽处理人已非 B）', r.status === 200 && r.json.total === 1 && r.json.list[0].id === issue1.id, JSON.stringify((r.json.list || []).map((i) => i.id)));
  r = await api('GET', `/api/projects/${proj.id}/issues?view=assigned`, { token: tokA });
  ok('视图 assigned 含当前指派给我的（A→issue1 已关闭仍显示）', r.status === 200 && r.json.list.some((i) => i.id === issue1.id));
  // 视图 active（2026-07-26 新增）：项目内所有 未解决/待审核，不限人
  r = await api('GET', `/api/projects/${proj.id}/issues?view=active`, { token: tokA });
  ok('视图 active=项目内未解决/待审核（issue1 已关闭不计 → 5）', r.status === 200 && r.json.total === 5 && r.json.list.every((i) => i.status === '未解决' || i.status === '待审核'), String(r.json && r.json.total));
  r = await api('GET', `/api/projects/${proj.id}/issues?view=active&status=待审核`, { token: tokA });
  ok('视图 active 叠加状态筛选 status=待审核 生效（=0）', r.status === 200 && r.json.total === 0, String(r.json && r.json.total));
  r = await api('GET', `/api/projects/${proj.id}/issues?view=todo&status=已关闭`, { token: tokA });
  ok('视图 todo 叠加状态筛选 status=已关闭 生效（=0）', r.status === 200 && r.json.total === 0, String(r.json && r.json.total));
  r = await api('GET', `/api/projects/${proj.id}`, { token: tokB });
  ok('项目详情含 activeIssueCount=5（活动问题角标）', r.status === 200 && r.json.project.activeIssueCount === 5, String(r.json.project && r.json.project.activeIssueCount));
  r = await api('GET', `/api/projects/${proj.id}/issues?status=已关闭`, { token: tokA });
  ok('按状态筛选', r.status === 200 && r.json.list.every((i) => i.status === '已关闭') && r.json.total === 1);
  r = await api('GET', `/api/projects/${proj.id}/issues?keyword=并发&page=1&pageSize=2`, { token: tokA });
  ok('关键字+分页', r.status === 200 && r.json.total === 4 && r.json.list.length === 2 && r.json.pageSize === 2);
  ok('列表项含 attachmentCount', r.json.list[0].attachmentCount !== undefined);
  // 关键字搜索扩展（2026-07-26 修复）：编号 + 描述内容 也可命中
  r = await api('GET', `/api/projects/${proj.id}/issues?keyword=2`, { token: tokA });
  ok('关键字按编号搜索（keyword=2 → seq=2）', r.status === 200 && r.json.list.some((i) => i.seq === 2), JSON.stringify((r.json.list || []).map((i) => i.seq)));
  r = await api('GET', `/api/projects/${proj.id}/issues?keyword=高峰期`, { token: tokA });
  ok('关键字按描述内容搜索（仅 issue1 描述含「高峰期」）', r.status === 200 && r.json.total === 1 && r.json.list[0].id === issue1.id, String(r.json && r.json.total));
  // 列排序（2026-07-26 新增）
  r = await api('GET', `/api/projects/${proj.id}/issues?sortBy=seq&sortOrder=asc`, { token: tokA });
  ok('排序：编号升序首条 seq=1', r.status === 200 && r.json.list[0].seq === 1);
  r = await api('GET', `/api/projects/${proj.id}/issues?sortBy=severity&sortOrder=desc`, { token: tokA });
  ok('排序：严重程度降序首条=严重', r.status === 200 && r.json.list[0].severity === '严重');
  r = await api('GET', `/api/projects/${proj.id}/issues?sortBy=severity&sortOrder=asc`, { token: tokA });
  ok('排序：严重程度升序首条=普通', r.status === 200 && r.json.list[0].severity === '普通');
  r = await api('GET', `/api/projects/${proj.id}/issues?sortBy=type&sortOrder=asc`, { token: tokA });
  ok('排序：类型升序首条=缺陷', r.status === 200 && r.json.list[0].type === '缺陷');
  r = await api('GET', `/api/projects/${proj.id}/issues?sortBy=status&sortOrder=desc`, { token: tokA });
  ok('排序：状态降序首条=已关闭', r.status === 200 && r.json.list[0].status === '已关闭');
  r = await api('GET', `/api/projects/${proj.id}/issues?sortBy=workStatus&sortOrder=asc`, { token: tokA });
  ok('排序：工作状态升序不报错（均为未开始，兜底 seq 升序首条=1）', r.status === 200 && r.json.list[0].seq === 1, String(r.status));
  r = await api('GET', `/api/projects/${proj.id}/issues?sortBy=workStatus&sortOrder=desc`, { token: tokA });
  ok('排序：工作状态降序不报错（兜底 seq 降序首条=6）', r.status === 200 && r.json.list[0].seq === 6, String(r.status));
  r = await api('GET', `/api/projects/${proj.id}/issues?sortBy=updatedAt&sortOrder=asc`, { token: tokA });
  ok('排序：修改时间升序不报错', r.status === 200 && r.json.list.length > 0, String(r.status));
  r = await api('GET', `/api/projects/${proj.id}/issues?sortBy=createdAt&sortOrder=asc`, { token: tokA });
  ok('排序：创建时间升序首条 seq=1', r.status === 200 && r.json.list[0].seq === 1);
  r = await api('GET', `/api/projects/${proj.id}/issues?sortBy=hack&sortOrder=asc`, { token: tokA });
  ok('非法 sortBy 回退默认排序（seq 倒序）', r.status === 200 && r.json.list[0].seq === 6);

  // ---------- 项目概况 ----------
  console.log('[项目概况]');
  r = await api('GET', `/api/projects/${proj.id}/overview`, { token: tokB });
  ok('概况统计正确', r.status === 200 && r.json.total === 6 && r.json['已关闭'] === 1 && r.json.memberCount === 3 && r.json.latestIssues.length === 5 && typeof r.json.severity['严重'] === 'number', JSON.stringify(r.json));

  // ---------- 编辑权限 ----------
  console.log('[编辑权限]');
  r = await api('PUT', `/api/issues/${issue2.id}`, { token: tokC, body: { title: '越权修改' } });
  ok('非项目成员编辑返回 403', r.status === 403);
  r = await api('PUT', `/api/issues/${issue2.id}`, { token: tokB, body: {
    title: '成员补充标题', status: '已关闭', workStatus: '进行中', assigneeId: userB.id, reporterId: userB.id,
  } });
  ok('非提交人、非处理人的成员可编辑，不能借此改处理人、提交人或状态', r.status === 200 &&
    r.json.issue.title === '成员补充标题' && r.json.issue.assigneeId === null && r.json.issue.reporterId === userA.id &&
    r.json.issue.status === '未解决' && r.json.issue.workStatus === '未开始' && r.json.issue.updatedByName === '李四');
  r = await api('PUT', `/api/issues/${issue2.id}`, { token: tokA, body: { title: '旧窗口修改', original: { title: issue2.title } } });
  ok('旧窗口覆盖他人已修改字段返回 409', r.status === 409);
  r = await api('PUT', `/api/issues/${issue2.id}`, { token: tokA, body: { description: '补充说明', original: { description: issue2.description } } });
  ok('修改其他字段保留最新标题', r.status === 200 && r.json.issue.title === '成员补充标题' && r.json.issue.description === '补充说明');
  r = await api('PUT', `/api/issues/${issue1.id}/attachments/order`, { token: tokB, body: { ids: [attPng.id, attTxt.id] } });
  ok('普通成员可在编辑已关闭工单时保存图片顺序', r.status === 200);
  r = await api('PUT', `/api/issues/${issue2.id}`, { token: tokA, body: { title: null } });
  ok('编辑问题传入 title=null 返回 400', r.status === 400);
  r = await api('PUT', `/api/issues/${issue2.id}`, { token: tokA, body: { severity: '紧急', title: '优化首页加载速度' } });
  ok('提交人编辑成功', r.status === 200 && r.json.issue.severity === '紧急' && r.json.issue.title === '优化首页加载速度');

  // ---------- 系统配置 ----------
  console.log('[系统配置]');
  // 免登录公开配置（2026-07-26 新增）：APP_NAME / SHOW_PLAN_DUE_DATES 来自 .env，重启生效
  r = await api('GET', '/api/public/config');
  ok('公开配置免登录可访问', r.status === 200 && typeof r.json.appName === 'string' && r.json.appName.length > 0 && typeof r.json.showPlanDueDates === 'boolean' && typeof r.json.showUpdatedTime === 'boolean', JSON.stringify(r.json));
  ok('公开配置默认值 BugClose + 显示日期 + 显示修改时间', r.json.appName === 'BugClose' && r.json.showPlanDueDates === true && r.json.showUpdatedTime === true);
  r = await api('GET', '/api/settings', { token: tokC });
  ok('任何登录用户可读配置（默认 10MB）', r.status === 200 && r.json.maxAttachmentSizeMb === 10);
  r = await api('PUT', '/api/settings', { token: tokA, body: { maxAttachmentSizeMb: 1 } });
  ok('staff 改配置返回 403', r.status === 403);
  r = await api('PUT', '/api/settings', { token: admin, body: { maxAttachmentSizeMb: 0 } });
  ok('非法配置值返回 400', r.status === 400);
  r = await api('PUT', '/api/settings', { token: admin, body: { maxAttachmentSizeMb: 1 } });
  ok('admin 改上限为 1MB', r.status === 200 && r.json.maxAttachmentSizeMb === 1);
  const bigBuf = Buffer.alloc(2 * 1024 * 1024, 7);
  r = await api('POST', `/api/issues/${issue2.id}/attachments`, { token: tokA, form: fileForm('files', [{ buf: bigBuf, type: 'application/octet-stream', name: 'big.bin' }]) });
  ok('超限附件被拒且提示含上限', r.status === 400 && (r.json.message || '').includes('附件大小超过限制（当前上限 1 MB）'), r.json && r.json.message);
  r = await api('POST', `/api/issues/${issue2.id}/attachments`, { token: tokA, form: fileForm('files', [{ buf: Buffer.alloc(512 * 1024, 1), type: 'application/zip', name: 'ok.zip' }]) });
  ok('1MB 以内附件可上传（配置立即生效）', r.status === 200 && r.json.attachments.length === 1);
  const attZip = r.json.attachments[0];
  r = await api('PUT', '/api/settings', { token: admin, body: { maxAttachmentSizeMb: 10 } });
  ok('恢复上限为 10MB', r.status === 200 && r.json.maxAttachmentSizeMb === 10);

  // ---------- 附件删除权限 ----------
  console.log('[附件删除]');
  r = await api('DELETE', `/api/attachments/${attZip.id}`, { token: tokB });
  ok('非上传者删除附件返回 403', r.status === 403);
  r = await api('DELETE', `/api/attachments/${attZip.id}`, { token: tokA });
  ok('上传者删除附件成功', r.status === 200 && r.json.message === 'ok');

  // ---------- 账号禁用 / 重置密码 ----------
  console.log('[禁用·重置]');
  r = await api('PUT', `/api/admin/users/1`, { token: admin, body: { status: '禁用' } });
  ok('admin 禁用自己返回 400', r.status === 400);
  r = await api('PUT', `/api/admin/users/1`, { token: admin, body: { role: 'staff' } });
  ok('admin 降级自己返回 400', r.status === 400);
  r = await api('PUT', `/api/admin/users/${userB.id}`, { token: admin, body: { displayName: null } });
  ok('编辑员工传入 displayName=null 返回 400', r.status === 400);
  r = await api('PUT', `/api/admin/users/${userB.id}`, { token: admin, body: { status: '禁用' } });
  ok('禁用员工 B', r.status === 200 && r.json.user.status === '禁用');
  r = await api('POST', '/api/auth/login', { body: { username: 'user_b', password: 'pass123456' } });
  ok('禁用账号登录返回 403「账号已被禁用」', r.status === 403 && r.json.message === '账号已被禁用');
  r = await api('GET', '/api/auth/me', { token: tokB });
  ok('禁用账号已有 token 立即失效', r.status === 403 && r.json.message === '账号已被禁用');
  r = await api('PUT', `/api/admin/users/${userB.id}`, { token: admin, body: { status: '启用' } });
  ok('重新启用 B', r.status === 200);
  r = await api('POST', '/api/auth/login', { body: { username: 'user_b', password: 'pass123456' } });
  ok('启用后 B 可登录', r.status === 200);
  r = await api('POST', `/api/admin/users/${userB.id}/reset-password`, { token: admin, body: { password: 'reset123456' } });
  ok('重置 B 密码', r.status === 200 && r.json.message === 'ok');
  r = await api('POST', '/api/auth/login', { body: { username: 'user_b', password: 'reset123456' } });
  ok('重置后 mustChangePassword=true', r.status === 200 && r.json.user.mustChangePassword === true);

  // ---------- 「分配给我」角标 assignedToMeCount ----------
  console.log('[分配给我角标]');
  r = await api('POST', '/api/projects', { token: admin, form: fileForm('coverFile', [], { name: '角标项目', description: 'assignedToMeCount 验证' }) });
  const proj3 = r.json.project;
  ok('创建角标验证项目', r.status === 200);
  await api('POST', `/api/projects/${proj3.id}/members`, { token: admin, body: { userId: userA.id } });
  await api('POST', `/api/projects/${proj3.id}/members`, { token: admin, body: { userId: userB.id } });
  const badgeOf = (list, pid) => {
    const p = (list || []).find((x) => x.id === pid);
    return p ? p.assignedToMeCount : null;
  };
  r = await api('GET', '/api/projects', { token: tokB });
  ok('初始 B 角标=0 且字段存在', badgeOf(r.json.list, proj3.id) === 0);
  const mk = (title, assigneeId) => api('POST', `/api/projects/${proj3.id}/issues`, { token: tokA, body: { title, type: '任务', severity: '普通', assigneeId } });
  const j1 = (await mk('角标问题1', userB.id)).json.issue;
  await mk('角标问题2', userB.id);
  const j3 = (await mk('角标问题3', userA.id)).json.issue;
  await mk('角标问题4'); // 不指派
  r = await api('GET', '/api/projects', { token: tokB });
  ok('B 视角列表 assignedToMeCount=2', badgeOf(r.json.list, proj3.id) === 2, String(badgeOf(r.json.list, proj3.id)));
  r = await api('GET', `/api/projects/${proj3.id}`, { token: tokB });
  ok('B 视角详情 assignedToMeCount=2', r.status === 200 && r.json.project.assignedToMeCount === 2);
  r = await api('GET', '/api/projects', { token: tokA });
  ok('A 视角列表 assignedToMeCount=2（j3 + 未指派的 j4）', badgeOf(r.json.list, proj3.id) === 2);
  r = await api('GET', `/api/projects/${proj3.id}`, { token: tokA });
  ok('A 视角详情 assignedToMeCount=2', r.status === 200 && r.json.project.assignedToMeCount === 2);
  r = await api('GET', '/api/projects', { token: tokC });
  ok('未参与项目的 C 视角列表不含该项目（=0）', badgeOf(r.json.list, proj3.id) === null);
  r = await api('POST', `/api/issues/${j1.id}/assign`, { token: tokB, body: { assigneeId: userA.id } });
  ok('B 转交 j1 给 A', r.status === 200);
  r = await api('GET', `/api/projects/${proj3.id}`, { token: tokB });
  ok('转交后 B 角标=1', r.json.project.assignedToMeCount === 1);
  r = await api('GET', `/api/projects/${proj3.id}`, { token: tokA });
  ok('转交后 A 角标=3（j1+j3+j4）', r.json.project.assignedToMeCount === 3);
  r = await api('POST', `/api/issues/${j3.id}/close`, { token: tokA });
  ok('A 关闭自己的问题 j3', r.status === 200 && r.json.issue.status === '已关闭');
  r = await api('GET', `/api/projects/${proj3.id}`, { token: tokA });
  ok('关闭后不再计入角标（待办口径）A=2（j1+j4）', r.json.project.assignedToMeCount === 2);

  // Bug 修复验证①：已完成（已解决）的任务不再出现在「分配给我」（即使是我提交的）
  r = await api('POST', `/api/issues/${j1.id}/start`, { token: tokA });
  ok('A 开始处理 j1 → 进行中', r.status === 200 && r.json.issue.workStatus === '进行中');
  r = await api('POST', `/api/issues/${j1.id}/complete`, { token: tokA });
  ok('提交人=处理人场景完成 → 待审核且 workStatus 回未开始', r.status === 200 && r.json.issue.status === '待审核' && r.json.issue.workStatus === '未开始');
  r = await api('POST', `/api/issues/${j1.id}/review`, { token: tokA, body: { approved: true } });
  ok('j1 审核通过 → 已解决且 workStatus 不为进行中', r.status === 200 && r.json.issue.status === '已解决' && r.json.issue.workStatus === '未开始');
  r = await api('GET', `/api/projects/${proj3.id}`, { token: tokA });
  ok('已解决后角标 A=1（未指派的 j4 仍计入待办）', r.json.project.assignedToMeCount === 1);
  // 视图 assigned 新口径（2026-07-26）：已解决/已关闭但「当前指派给我」或「我完成过的」仍显示
  // A 视角：j1（已解决，处理人=A 且 A 完成过）+ j3（已关闭，处理人=A）→ 2
  r = await api('GET', `/api/projects/${proj3.id}/issues?view=assigned`, { token: tokA });
  ok('视图 assigned 含已完结的经手任务（A 视角=j1+j3 → 2）', r.status === 200 && r.json.total === 2 && r.json.list.every((i) => [j1.id, j3.id].includes(i.id)), String(r.json && r.json.total));
  r = await api('GET', `/api/projects/${proj3.id}/issues?view=assigned`, { token: tokB });
  ok('视图 assigned（B 视角=角标问题2）', r.status === 200 && r.json.total === 1 && r.json.list[0].title === '角标问题2');
  r = await api('GET', `/api/projects/${proj3.id}/issues?view=todo`, { token: tokA });
  ok('视图 todo（A 仅剩未指派的 j4）', r.status === 200 && r.json.total === 1 && r.json.list[0].title === '角标问题4');

  // Bug 修复验证②：进行中的任务被关闭，workStatus 必须回未开始
  const j5 = (await mk('角标问题5', userB.id)).json.issue;
  r = await api('POST', `/api/issues/${j5.id}/start`, { token: tokB });
  ok('B 开始处理 j5 → 进行中', r.status === 200 && r.json.issue.workStatus === '进行中');
  r = await api('POST', `/api/issues/${j5.id}/close`, { token: tokA });
  ok('进行中直接关闭 → 已关闭且 workStatus 回未开始', r.status === 200 && r.json.issue.status === '已关闭' && r.json.issue.workStatus === '未开始');
  r = await api('GET', `/api/projects/${proj3.id}`, { token: tokB });
  ok('j5 已关闭不计入角标 B=1', r.json.project.assignedToMeCount === 1);

  // ---------- 已关闭任务重新开启 ----------
  console.log('[重新开启]');
  r = await api('POST', `/api/issues/${j5.id}/reopen`);
  ok('未登录重开返回 401', r.status === 401);
  r = await api('POST', '/api/issues/999999/reopen', { token: admin });
  ok('重开不存在的问题返回 404', r.status === 404);
  r = await api('POST', `/api/issues/${j5.id}/reopen`, { token: tokC });
  ok('非项目成员重开返回 403', r.status === 403);
  r = await api('POST', `/api/issues/${j5.id}/reopen`, { token: tokB });
  ok('处理人非创建者重开返回 403', r.status === 403);
  await api('POST', `/api/projects/${proj3.id}/members`, { token: admin, body: { userId: userC.id } });
  r = await api('POST', `/api/issues/${j5.id}/reopen`, { token: tokC });
  ok('普通项目成员重开返回 403', r.status === 403);
  await api('DELETE', `/api/projects/${proj3.id}/members/${userC.id}`, { token: admin });
  r = await api('POST', `/api/issues/${j5.id}/reopen`, { token: tokA });
  ok('创建者重开 → 未解决、未开始，保留原处理人', r.status === 200 && r.json.issue.status === '未解决' && r.json.issue.workStatus === '未开始' && r.json.issue.assigneeId === userB.id && r.json.issue.reporterId === userA.id && r.json.issue.updatedByName === '张三');
  r = await api('GET', `/api/issues/${j5.id}`, { token: tokA });
  ok('重开日志位于顶部，保留关闭历史', r.status === 200 && r.json.logs[0].action === '重新开启' && r.json.logs[0].displayName === '张三' && r.json.logs.some((log) => log.action === '关闭问题'));
  r = await api('GET', `/api/projects/${proj3.id}/issues?view=todo`, { token: tokB });
  ok('重开任务重新进入原处理人的待办', r.status === 200 && r.json.list.some((item) => item.id === j5.id));
  r = await api('GET', `/api/projects/${proj3.id}`, { token: tokB });
  ok('重开后处理人待办角标 B=2', r.status === 200 && r.json.project.assignedToMeCount === 2);
  r = await api('POST', `/api/issues/${j5.id}/reopen`, { token: tokA });
  ok('未解决任务不能重复重开', r.status === 400);
  r = await api('PUT', `/api/issues/${j5.id}`, { token: tokA, body: { title: '重开后补充的问题', description: '需要再次处理' } });
  ok('创建者重开后可以编辑', r.status === 200 && r.json.issue.title === '重开后补充的问题' && r.json.issue.description === '需要再次处理');
  r = await api('POST', `/api/issues/${j5.id}/assign`, { token: tokA, body: { assigneeId: userA.id } });
  ok('创建者重开后可以重新指派', r.status === 200 && r.json.issue.assigneeId === userA.id);
  r = await api('POST', `/api/issues/${j5.id}/start`, { token: tokA });
  ok('重开并指派后可以开始工作', r.status === 200 && r.json.issue.workStatus === '进行中');
  await api('POST', `/api/issues/${j5.id}/complete`, { token: tokA });
  r = await api('POST', `/api/issues/${j5.id}/start`, { token: tokA });
  ok('待审核状态开始工作返回 400', r.status === 400);
  r = await api('POST', `/api/issues/${j5.id}/reopen`, { token: tokA });
  ok('待审核任务不能重开', r.status === 400);
  await api('POST', `/api/issues/${j5.id}/review`, { token: tokA, body: { approved: true } });
  r = await api('POST', `/api/issues/${j5.id}/start`, { token: tokA });
  ok('已解决状态开始工作返回 400', r.status === 400);
  r = await api('POST', `/api/issues/${j5.id}/reopen`, { token: tokA });
  ok('已解决任务不能重开', r.status === 400);
  await api('POST', `/api/issues/${j5.id}/close`, { token: tokA });
  r = await api('POST', `/api/issues/${j5.id}/reopen`, { token: admin });
  ok('管理员可以重开其他人创建的已关闭任务', r.status === 200 && r.json.issue.status === '未解决' && r.json.issue.workStatus === '未开始');
  await api('POST', `/api/issues/${j5.id}/close`, { token: tokA });

  // 同一张带评论和附件的旧单，经多轮转交后仍应保留原始内容和每次完成记录。
  console.log('[转交后继续处理]');
  const ticket = `/api/issues/${issue1.id}`;
  const act = (token, action, body) => api('POST', `${ticket}/${action}`, { token, body });
  const assign = (token, who) => act(token, 'assign', { assigneeId: who.id });
  const ready = (result, who) => result.status === 200 && result.json.issue.assigneeId === who.id &&
    result.json.issue.status === '未解决' && result.json.issue.workStatus === '未开始';
  const before = (await api('GET', ticket, { token: tokA })).json;
  r = await assign(tokA, userC);
  ok('已关闭工单转交非成员失败', r.status === 400);
  r = await api('GET', ticket, { token: tokA });
  ok('无效转交不重开、不写日志', r.json.issue.status === '已关闭' && r.json.logs.length === before.logs.length);
  await api('POST', `/api/projects/${proj.id}/members`, { token: admin, body: { userId: userC.id } });
  ok('开单人转交已关闭单给 B，直接重开', ready(await assign(tokA, userB), userB));
  r = await act(tokB, 'complete');
  ok('曾完成过的 B 可再次直接完成，自动交 A 审核', r.status === 200 && r.json.issue.status === '待审核' && r.json.issue.assigneeId === userA.id);
  ok('A 将待审核单转交 C，恢复未解决、未开始', ready(await assign(tokA, userC), userC));
  r = await act(tokA, 'review', { approved: true });
  ok('重新转交后不能沿用上轮审核', r.status === 400);
  r = await act(tokB, 'complete');
  ok('历史处理人不能代 C 完成', r.status === 403);
  r = await act(tokC, 'start');
  ok('C 可开始测试', r.status === 200 && r.json.issue.workStatus === '进行中' && r.json.issue.status === '未解决');
  r = await assign(tokA, userC);
  ok('重复指派正在工作的同一人不打断进度', r.status === 200 && r.json.issue.workStatus === '进行中');
  r = await act(tokC, 'complete');
  ok('C 测试完成后自动回到 A 待审核', r.status === 200 && r.json.issue.assigneeId === userA.id &&
    r.json.issue.status === '待审核' && r.json.issue.workStatus === '未开始');
  await act(tokA, 'review', { approved: true });
  ok('审核通过后再次转给 B 也可继续处理', ready(await assign(tokA, userB), userB));
  await act(tokA, 'close');
  r = await act(tokA, 'assign', { assigneeId: userC.id, expectedStatus: '未解决' });
  ok('旧页面转交不能意外重开已关闭单', r.status === 409);
  r = await assign(tokB, userC);
  ok('非开单人的原处理人不能借转交重开已关闭单', r.status === 403);
  r = await api('PUT', ticket, { token: tokC, body: { description: '第三人补充说明' } });
  ok('普通成员可编辑已关闭单，保持关闭和原指派', r.status === 200 && r.json.issue.description === '第三人补充说明' &&
    r.json.issue.status === '已关闭' && r.json.issue.assigneeId === userB.id);
  ok('关闭后转给原处理人也能重新开始', ready(await assign(tokA, userB), userB));
  await act(tokA, 'close');
  ok('管理员可直接重开并转交', ready(await assign(admin, userC), userC));
  r = await api('GET', `/api/projects/${proj.id}/issues?view=todo`, { token: tokC });
  ok('重开后进入 C 的待办', r.json.list.some((i) => i.id === issue1.id));
  const simultaneous = await Promise.all([act(tokC, 'complete'), act(tokC, 'complete')]);
  ok('并发完成只成功一次', simultaneous.map((x) => x.status).sort().join(',') === '200,403');
  ok('待审核时 A 手动指派给自己也能开启新一轮', ready(await assign(tokA, userA), userA));
  r = await api('GET', ticket, { token: tokA });
  const after = r.json;
  ok('转交保留编号、创建时间、日期、评论、附件和原有日志',
    ['seq', 'reporterId', 'createdAt', 'title', 'planDate', 'dueDate'].every((k) => before.issue[k] === after.issue[k]) &&
    JSON.stringify(before.comments) === JSON.stringify(after.comments) && JSON.stringify(before.attachments) === JSON.stringify(after.attachments) &&
    JSON.stringify(before.logs) === JSON.stringify(after.logs.slice(-before.logs.length)));
  const added = after.logs.slice(0, after.logs.length - before.logs.length);
  ok('每轮完成和关闭后重开均有独立日志', added.filter((l) => l.action === '完成，提交审核').length === 3 &&
    added.filter((l) => l.action === '重新开启').length === 3);

  // ---------- 彻底删除问题（仅 admin） ----------
  console.log('[彻底删除]');
  r = await api('DELETE', `/api/issues/${issue2.id}`, { token: tokA });
  ok('staff 删除问题返回 403', r.status === 403);
  r = await api('DELETE', `/api/issues/${issue2.id}`, { token: admin });
  ok('admin 删除问题成功', r.status === 200 && r.json.message === 'ok');
  r = await api('GET', `/api/issues/${issue2.id}`, { token: admin });
  ok('删除后详情返回 404', r.status === 404);
  r = await api('DELETE', `/api/issues/${issue2.id}`, { token: admin });
  ok('重复删除返回 404', r.status === 404);
  r = await api('DELETE', `/api/issues/${issue1.id}`, { token: admin });
  ok('admin 删除带附件/评论/日志的问题', r.status === 200);
  dl = await api('GET', `/api/attachments/${attPng.id}/download`, { token: admin, raw: true });
  ok('删除后附件下载返回 404（附件行已清除）', dl.status === 404);
  r = await api('GET', `/api/projects/${proj.id}/overview`, { token: admin });
  ok('删除后项目概况总数减少（6→4）', r.status === 200 && r.json.total === 4, String(r.json && r.json.total));

  // ---------- 彻底删除员工 / 项目（仅 admin，2026-07-20 新增） ----------
  console.log('[删除员工·项目]');
  r = await api('DELETE', `/api/admin/users/${userC.id}`, { token: tokA });
  ok('staff 删除员工返回 403', r.status === 403);
  r = await api('DELETE', `/api/admin/users/1`, { token: admin });
  ok('删除自己返回 400', r.status === 400);
  r = await api('DELETE', `/api/admin/users/${userB.id}`, { token: admin });
  ok('有业务数据的员工删除返回 400（建议禁用）', r.status === 400 && (r.json.message || '').includes('禁用'), r.json && r.json.message);
  r = await api('DELETE', `/api/admin/users/${userC.id}`, { token: admin });
  ok('admin 删除无业务数据员工 C 成功', r.status === 200 && r.json.message === 'ok', `${r.status} ${JSON.stringify(r.json)}`);
  r = await api('DELETE', `/api/admin/users/${userC.id}`, { token: admin });
  ok('重复删除员工返回 404', r.status === 404);
  r = await api('POST', '/api/auth/login', { body: { username: 'user_c', password: 'pass123456' } });
  ok('被删员工无法再登录（401）', r.status === 401);

  r = await api('DELETE', `/api/projects/${proj2.id}`, { token: tokA });
  ok('staff 删除项目返回 403', r.status === 403);
  r = await api('DELETE', `/api/projects/${proj2.id}`, { token: admin });
  ok('admin 删除空项目成功', r.status === 200 && r.json.message === 'ok');
  r = await api('GET', `/api/projects/${proj2.id}`, { token: admin });
  ok('删除后项目详情返回 404', r.status === 404);
  r = await api('DELETE', `/api/projects/${proj3.id}`, { token: admin });
  ok('admin 删除含问题的项目（级联删除）', r.status === 200);
  r = await api('GET', `/api/projects/${proj3.id}/overview`, { token: admin });
  ok('删除后项目概况返回 404', r.status === 404);
  r = await api('GET', `/api/issues/${j5.id}`, { token: admin });
  ok('级联删除后项目内问题返回 404', r.status === 404);

  // 本进程直连测试库造数据（require 前指向 bugtracker_test，绝不碰主库）
  process.env.DB_NAME = TEST_DB;
  const { sequelize: tseq, Issue: TIssue, Attachment: TAttachment } = require('../src/models');

  // 在独立测试库中模拟 v12 手动转交保留旧状态的记录，确保升级无需回填数据。
  console.log('[旧版转交兼容]');
  for (const status of ['待审核', '已解决']) {
    const created = await api('POST', `/api/projects/${proj.id}/issues`, {
      token: tokA, body: { title: `旧版转交：${status}`, type: '任务', assigneeId: userA.id },
    });
    const id = created.json.issue.id;
    const url = `/api/issues/${id}`;
    await api('POST', url + '/complete', { token: tokA });
    if (status === '已解决') await api('POST', url + '/review', { token: tokA, body: { approved: true } });
    await api('POST', url + '/assign', { token: tokA, body: { assigneeId: userB.id } });
    await TIssue.update({ status }, { where: { id } });
    await api('POST', url + '/comments', { token: tokA, body: { content: '转交后补充' } });
    r = await api('GET', url, { token: tokB });
    ok(`旧版${status}转交可识别，查看不修改状态`, r.json.issue.hasLegacyTransfer === true &&
      r.json.issue.status === status && (await TIssue.findByPk(id)).status === status);
    if (status === '待审核') {
      r = await api('POST', url + '/start', { token: tokB });
      ok('旧版待审核转交可直接开始', r.status === 200 && r.json.issue.status === '未解决' && r.json.issue.workStatus === '进行中');
    }
    r = await api('POST', url + '/complete', { token: tokB });
    ok(`旧版${status}转交可完成并回到 A`, r.status === 200 && r.json.issue.status === '待审核' && r.json.issue.assigneeId === userA.id);
    r = await api('GET', url, { token: tokA });
    ok('新一轮自动交回审核后，旧转交记录不再生效', !r.json.issue.hasLegacyTransfer &&
      r.json.logs.filter((l) => l.action === '继续处理').length === 1);
  }

  // ---------- 老图片自动压缩（2026-07-22 新增） ----------
  console.log('[图片压缩]');
  const Jimp = require('jimp');
  const path2 = require('path');
  const fs2 = require('fs');
  const { uploadsDir } = require('../src/upload');
  const { compressOldImages } = require('../src/imageCompress');

  // 造一张 2000x1200 噪点 JPEG（>100KB，超龄后才应被压）
  const noise = await Jimp.create(2000, 1200, 0xffffffff);
  noise.scan(0, 0, 2000, 1200, function (x, y, idx) {
    this.bitmap.data[idx] = Math.floor(Math.random() * 256);
    this.bitmap.data[idx + 1] = Math.floor(Math.random() * 256);
    this.bitmap.data[idx + 2] = Math.floor(Math.random() * 256);
  });
  const noisyBuf = await noise.quality(92).getBufferAsync(Jimp.MIME_JPEG);
  ok('生成测试大图 >100KB', noisyBuf.length > 100 * 1024, String(noisyBuf.length));

  // 自建测试问题（彻底删除段已把存量问题删除，不依赖它们）
  r = await api('POST', `/api/projects/${proj.id}/issues`, { token: tokA, body: { title: '图片压缩验证', type: '任务', severity: '普通' } });
  const cIssue = r.json.issue;
  ok('创建图片压缩验证问题', r.status === 200 && !!cIssue);

  // 走真实上传接口入库：1 张大图 + 1 张小图
  r = await api('POST', `/api/issues/${cIssue.id}/attachments`, { token: tokA, form: fileForm('files', [
    { buf: noisyBuf, type: 'image/jpeg', name: 'big.jpg' },
    { buf: PNG_BUF, type: 'image/png', name: 'tiny.png' },
  ]) });
  ok('上传大图+小图附件', r.status === 200 && Array.isArray(r.json.attachments), JSON.stringify(r.json).slice(0, 160));
  const bigAtt = r.json.attachments.find((a) => a.filename === 'big.jpg');
  const tinyAtt = r.json.attachments.find((a) => a.filename === 'tiny.png');
  const beforeSize = bigAtt.size;

  // 新问题（未超龄）：图片不应被压
  let res0 = await compressOldImages({ logger: () => {} });
  let cur = await TAttachment.findByPk(bigAtt.id);
  ok('未超 2 个月任务的图片不压缩', res0.compressed === 0 && cur.size === beforeSize, `${beforeSize}→${cur.size}`);

  // 把问题创建时间改到 3 个月前 → 超龄
  const past = new Date();
  past.setMonth(past.getMonth() - 3);
  await TIssue.update({ createdAt: past }, { where: { id: cIssue.id } });
  res0 = await compressOldImages({ logger: () => {} });
  cur = await TAttachment.findByPk(bigAtt.id);
  const curTiny = await TAttachment.findByPk(tinyAtt.id);
  ok('超龄大图被压缩且体积至少减 40%', res0.compressed === 1 && cur.compressed === true && cur.size < beforeSize * 0.6, `${beforeSize}→${cur.size} (compressed=${res0.compressed})`);
  ok('磁盘文件同步变小且与库记录一致', fs2.statSync(path2.join(uploadsDir, cur.storedName)).size === cur.size);
  ok('小于 100KB 的旧附件跳过不压（体积不变）', res0.skipped >= 1 && curTiny.size === tinyAtt.size);
  const res1 = await compressOldImages({ logger: () => {} });
  ok('幂等：第二次扫描无可压图片', res1.compressed === 0 && res1.scanned === 0, JSON.stringify(res1));

  // ---------- 性能索引与封面替换清理验证 ----------
  console.log('[索引·封面清理]');
  const { ensureIndexes: runEnsureIndexes } = require('../src/models');
  await runEnsureIndexes(); // 验证重复执行幂等无异常
  const [idxRows] = await tseq.query(
    'SELECT TABLE_NAME AS tableName, INDEX_NAME AS indexName FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE()'
  );
  const idxSet = new Set(idxRows.map((row) => `${row.tableName}.${row.indexName}`));
  const needIdxs = [
    'issues.idx_issues_project_status',
    'issues.idx_issues_assignee_status',
    'issue_comments.idx_issue_comments_issue_id',
    'issue_logs.idx_issue_logs_user_action_issue',
    'attachments.idx_attachments_issue_sort',
    'project_members.idx_project_members_user_id',
  ];
  ok('关键业务性能索引均已建立且 ensureIndexes 幂等', needIdxs.every((k) => idxSet.has(k)), JSON.stringify([...idxSet]));

  const oldCoverName = path2.basename(proj.cover);
  const oldCoverFile = path2.join(uploadsDir, oldCoverName);
  ok('项目原封面文件存在于磁盘', fs2.existsSync(oldCoverFile));
  r = await api('PUT', `/api/projects/${proj.id}`, {
    token: admin,
    form: fileForm('coverFile', [{ buf: PNG_BUF, type: 'image/png', name: 'cover2.png' }], { name: '订单系统' }),
  });
  ok('替换项目封面成功且旧封面已清理', r.status === 200 && r.json.project.cover !== proj.cover && !fs2.existsSync(oldCoverFile));
  await tseq.close();
  } finally {
    if (child) require('./_test-env').stopServer(child);
  }

  // ---------- 汇总 ----------
  console.log(`\n== 结果: ${passed} 通过, ${failed} 失败 ==`);
  if (failures.length) {
    console.log('失败明细:');
    failures.forEach((f) => console.log('  - ' + f));
    process.exit(1);
  }
}

main().catch((e) => {
  console.error('测试脚本异常:', e);
  process.exit(1);
});
