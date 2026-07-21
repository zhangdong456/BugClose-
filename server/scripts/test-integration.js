/**
 * 前后端集成冒烟测试：模拟前端真实调用序列 + SPA/静态资源验证
 * 用法：
 *   node scripts/test-integration.js            —— 自管理模式：自动重建 bugtracker_test 并在 8090 起独立实例（默认）
 *   node scripts/test-integration.js <baseUrl>  —— 外部模式：打已运行的实例（需自行保证库干净）
 */
const EXTERNAL_BASE = process.argv[2];
const TEST_PORT = parseInt(process.env.TEST_PORT || '8090', 10);
const TEST_DB = process.env.TEST_DB_NAME || 'bugtracker_test';
const BASE = EXTERNAL_BASE || `http://127.0.0.1:${TEST_PORT}`;

let passed = 0, failed = 0;
const failures = [];
function ok(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ✔ ${name}`); }
  else { failed++; failures.push(name); console.log(`  ✘ ${name} ${extra}`); }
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
  const res = await fetch(BASE + path, { method, headers, body: payload, redirect: 'manual' });
  if (raw) return res;
  let json = null;
  try { json = await res.json(); } catch (e) { /* ignore */ }
  return { status: res.status, json, headers: res.headers };
}

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

async function main() {
  console.log(`\n== 集成冒烟 @ ${BASE} ==\n`);

  // 自管理模式：重建独立测试库 + 拉起独立实例（绝不触碰主库 bugtracker）
  let child = null;
  if (!EXTERNAL_BASE) {
    const { resetDatabase, startServer } = require('./_test-env');
    await resetDatabase(TEST_DB);
    child = await startServer({ port: TEST_PORT, dbName: TEST_DB });
  }

  try {
  // ---------- 1. SPA 与静态资源 ----------
  console.log('[SPA 托管]');
  let res = await fetch(BASE + '/');
  const indexHtml = await res.text();
  ok('GET / 返回 200 且为 index.html', res.status === 200 && indexHtml.includes('<div id="app">'));
  res = await fetch(BASE + '/project/1');
  const spaHtml = await res.text();
  ok('GET /project/1（SPA fallback）返回 index.html', res.status === 200 && spaHtml === indexHtml);
  res = await fetch(BASE + '/admin');
  ok('GET /admin（SPA fallback）200', res.status === 200);

  // 抽取并加载全部 JS/CSS 资源
  const assetUrls = [...indexHtml.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
  ok('index.html 引用了 JS/CSS 资源', assetUrls.length >= 2, JSON.stringify(assetUrls));
  for (const u of assetUrls) {
    res = await fetch(BASE + u);
    const ct = res.headers.get('content-type') || '';
    const expectCt = u.endsWith('.js') ? 'javascript' : u.endsWith('.css') ? 'css' : '';
    ok(`资源可加载 ${u.split('/').pop()}（${ct.split(';')[0]}）`, res.status === 200 && (!expectCt || ct.includes(expectCt)));
  }

  // ---------- 2. 首次登录强制改密（PRD 4.1） ----------
  console.log('[首次登录强制改密]');
  let r = await api('POST', '/api/auth/login', { body: { username: 'admin', password: 'admin123' } });
  ok('admin/admin123 登录', r.status === 200 && r.json.user.mustChangePassword === true);
  const admin = r.json.token;
  r = await api('POST', '/api/auth/change-password', { token: admin, body: { oldPassword: 'admin123', newPassword: 'Admin@123456' } });
  ok('强制改密成功', r.status === 200);
  r = await api('POST', '/api/auth/login', { body: { username: 'admin', password: 'Admin@123456' } });
  ok('新密码登录 mustChangePassword=false', r.status === 200 && r.json.user.mustChangePassword === false);
  const adminTok = r.json.token;

  // ---------- 3. 建员工 / 项目 / 成员 ----------
  console.log('[准备数据]');
  r = await api('POST', '/api/admin/users', { token: adminTok, body: { username: 'zhangsan', displayName: '张三', password: 'zs123456', role: 'staff' } });
  const userA = r.json.user;
  ok('创建员工张三', r.status === 200);
  r = await api('POST', '/api/admin/users', { token: adminTok, body: { username: 'lisi', displayName: '李四', password: 'ls123456', role: 'staff' } });
  const userB = r.json.user;
  ok('创建员工李四', r.status === 200);

  const coverForm = new FormData();
  coverForm.append('name', 'ERP 系统');
  coverForm.append('description', '企业资源计划平台');
  coverForm.append('coverFile', new Blob([PNG], { type: 'image/png' }), 'cover.png');
  r = await api('POST', '/api/projects', { token: adminTok, form: coverForm });
  ok('创建项目（coverFile 字段）', r.status === 200 && /^\/uploads\/.+\.png$/.test(r.json.project.cover || ''), JSON.stringify(r.json));
  const proj = r.json.project;

  // 封面 URL 免鉴权可访问（前端 <img> 依赖）
  res = await fetch(BASE + proj.cover);
  ok('封面 /uploads URL 免鉴权 200 + image/png', res.status === 200 && (res.headers.get('content-type') || '').includes('image/png'));

  r = await api('POST', `/api/projects/${proj.id}/members`, { token: adminTok, body: { userId: userA.id } });
  r = await api('POST', `/api/projects/${proj.id}/members`, { token: adminTok, body: { userId: userB.id } });
  ok('添加成员张三/李四', r.status === 200);

  // 员工登录并改密（新账号 mustChangePassword=true）
  r = await api('POST', '/api/auth/login', { body: { username: 'zhangsan', password: 'zs123456' } });
  const tokA0 = r.json.token;
  ok('张三首次登录 mustChangePassword=true', r.json.user.mustChangePassword === true);
  await api('POST', '/api/auth/change-password', { token: tokA0, body: { oldPassword: 'zs123456', newPassword: 'zs654321' } });
  r = await api('POST', '/api/auth/login', { body: { username: 'zhangsan', password: 'zs654321' } });
  const tokA = r.json.token;
  r = await api('POST', '/api/auth/login', { body: { username: 'lisi', password: 'ls123456' } });
  const tokB = r.json.token;

  // ---------- 4. 前端真实调用序列 ----------
  console.log('[项目列表 / 概况 / 各视图]');
  r = await api('GET', '/api/projects', { token: tokA });
  ok('张三项目列表（含统计）', r.status === 200 && r.json.list.length === 1 && r.json.list[0].memberCount === 3);
  r = await api('GET', `/api/projects/${proj.id}`, { token: tokA });
  ok('项目详情 + members', r.status === 200 && r.json.members.length === 3 && r.json.members.some((m) => m.username === 'admin'));
  r = await api('GET', `/api/projects/${proj.id}/overview`, { token: tokA });
  ok('概况（空项目全 0）', r.status === 200 && r.json.total === 0 && r.json.memberCount === 3);
  for (const view of ['all', 'todo', 'assigned', 'reported']) {
    r = await api('GET', `/api/projects/${proj.id}/issues?view=${view}`, { token: tokA });
    ok(`问题列表 view=${view}`, r.status === 200 && Array.isArray(r.json.list));
  }

  console.log('[建问题 → 立即传附件（新建弹窗流程）]');
  r = await api('POST', `/api/projects/${proj.id}/issues`, {
    token: tokA,
    body: { title: '登录页验证码不刷新', type: '缺陷', severity: '紧急', description: '点击验证码无反应', assigneeId: userB.id, planDate: '2026-07-21', dueDate: '2026-07-28' },
  });
  const issue = r.json.issue;
  ok('创建问题 seq=1', r.status === 200 && issue.seq === 1);
  const attForm = new FormData();
  attForm.append('files', new Blob([PNG], { type: 'image/png' }), '复现截图.png');
  attForm.append('files', new Blob([Buffer.from('console log')], { type: 'text/plain' }), 'console.txt');
  r = await api('POST', `/api/issues/${issue.id}/attachments`, { token: tokA, form: attForm });
  ok('问题创建后立即可传附件（files 字段）', r.status === 200 && r.json.attachments.length === 2);
  const pngAtt = r.json.attachments[0];
  const txtAtt = r.json.attachments[1];

  res = await fetch(BASE + pngAtt.url);
  ok('附件 /uploads URL 免鉴权 200 + image/png（<img> 依赖）', res.status === 200 && (res.headers.get('content-type') || '').includes('image/png'));
  res = await api('GET', `/api/attachments/${pngAtt.id}/download`, { token: tokB, raw: true });
  ok('下载接口：图片 inline', res.status === 200 && (res.headers.get('content-disposition') || '').startsWith('inline'));
  res = await api('GET', `/api/attachments/${txtAtt.id}/download`, { token: tokB, raw: true });
  ok('下载接口：文本 attachment 且带原始文件名', res.status === 200 && (res.headers.get('content-disposition') || '').includes('attachment') && decodeURIComponent(res.headers.get('content-disposition')).includes('console.txt'));

  console.log('[操作流转全套]');
  r = await api('POST', `/api/issues/${issue.id}/start`, { token: tokB });
  ok('李四开始工作', r.status === 200 && r.json.issue.workStatus === '进行中');
  r = await api('POST', `/api/issues/${issue.id}/assign`, { token: tokB, body: { assigneeId: userA.id } });
  ok('李四转交张三（workStatus 回未开始）', r.status === 200 && r.json.issue.workStatus === '未开始');
  r = await api('POST', `/api/issues/${issue.id}/start`, { token: tokA });
  r = await api('POST', `/api/issues/${issue.id}/complete`, { token: tokA });
  ok('张三完成 → 待审核', r.status === 200 && r.json.issue.status === '待审核');
  r = await api('POST', `/api/issues/${issue.id}/review`, { token: tokA, body: { approved: false, comment: ' still broken ' } });
  ok('张三打回 → 未解决', r.status === 200 && r.json.issue.status === '未解决');
  r = await api('POST', `/api/issues/${issue.id}/complete`, { token: tokA });
  r = await api('POST', `/api/issues/${issue.id}/review`, { token: tokA, body: { approved: true } });
  ok('张三审核通过 → 已解决', r.status === 200 && r.json.issue.status === '已解决');
  r = await api('POST', `/api/issues/${issue.id}/close`, { token: tokA });
  ok('张三关闭 → 已关闭', r.status === 200 && r.json.issue.status === '已关闭');
  r = await api('POST', `/api/issues/${issue.id}/comments`, { token: tokB, body: { content: '补充：验证码接口 500' } });
  ok('评论', r.status === 200);
  r = await api('GET', `/api/issues/${issue.id}`, { token: tokA });
  ok('详情日志覆盖全流程', (r.json.logs || []).length >= 8, JSON.stringify((r.json.logs || []).map((l) => l.action)));

  console.log('[归档切换（修复点回归）]');
  r = await (async () => {
    const fd = new FormData();
    fd.append('name', proj.name);
    fd.append('status', '归档');
    return api('PUT', `/api/projects/${proj.id}`, { token: adminTok, form: fd });
  })();
  ok('PUT 项目 name+status=归档（Admin.vue 修复后的调用）', r.status === 200 && r.json.project.status === '归档', JSON.stringify(r.json));
  r = await (async () => {
    const fd = new FormData();
    fd.append('name', proj.name);
    fd.append('status', '正常');
    return api('PUT', `/api/projects/${proj.id}`, { token: adminTok, form: fd });
  })();
  ok('恢复正常', r.status === 200 && r.json.project.status === '正常');

  console.log('[设置读写]');
  r = await api('GET', '/api/settings', { token: tokA });
  ok('员工读配置', r.status === 200 && r.json.maxAttachmentSizeMb === 10);
  r = await api('PUT', '/api/settings', { token: adminTok, body: { maxAttachmentSizeMb: 20 } });
  ok('admin 改配置为 20MB', r.status === 200 && r.json.maxAttachmentSizeMb === 20);
  r = await api('PUT', '/api/settings', { token: adminTok, body: { maxAttachmentSizeMb: 10 } });
  ok('恢复 10MB', r.status === 200);
  } finally {
    if (child) require('./_test-env').stopServer(child);
  }

  console.log(`\n== 集成冒烟结果: ${passed} 通过, ${failed} 失败 ==`);
  if (failures.length) {
    failures.forEach((f) => console.log('  - ' + f));
    process.exit(1);
  }
}

main().catch((e) => { console.error('冒烟脚本异常:', e); process.exit(1); });
