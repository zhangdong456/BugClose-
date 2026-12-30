'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const assert = require('node:assert/strict');

const repository = 'zhangdong456/BugClose-';
const maxPackage = 32 * 1024 * 1024;
const sha = data => crypto.createHash('sha256').update(data).digest('hex');
const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe');
function atomic(file, data) {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  const tmp = file + '.' + crypto.randomUUID() + '.tmp';
  fs.writeFileSync(tmp, data, {flag: 'wx'});
  fs.renameSync(tmp, file);
}

function files(root, rel) {
  const abs = path.join(root,rel);
  const stat = fs.lstatSync(abs);
  assert(!stat.isSymbolicLink(), '不允许链接 '+rel);
  if (stat.isFile()) return [rel];
  assert(stat.isDirectory());
  return fs.readdirSync(abs).sort().flatMap(name => files(root,rel+'/'+name));
}
function validate(entries) {
  const names = new Set();
  for (const [name, data] of entries) {
    assert(typeof name === 'string' && Buffer.isBuffer(data), '无效文件');
    const allowed = /^(client\/dist\/(index\.html|assets\/[\w.-]+)|server\/(package(-lock)?\.json|src\/[\w./-]+\.js))$/;
    assert(allowed.test(name) && name.split('/').every(p =>
      /^[\w-][\w.-]*$/.test(p) && !p.endsWith('.') && !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(p)),
      '禁止发布该路径 '+name);
    assert(!names.has(name.toLowerCase()), '重复文件');
    names.add(name.toLowerCase());
  }
  const map = new Map(entries);
  for (const key of ['client/dist/index.html','server/src/index.js','server/package.json','server/package-lock.json']) {
    assert(map.get(key)?.length, '文件缺失 '+key);
  }
  const links = [...map.get('client/dist/index.html').toString().matchAll(/(?:src|href)="\/(assets\/[^"]+)"/g)];
  assert(links.length && links.every(m => map.get('client/dist/'+m[1])?.length), '入口资源不完整');
  return map;
}
function pack(root, privateKey, version = Date.now()) {
  const entries = ['client/dist','server/src','server/package.json','server/package-lock.json']
    .flatMap(rel => files(root,rel)).map(rel => [rel,fs.readFileSync(path.join(root,rel))]);
  validate(entries);
  const raw = Buffer.from(JSON.stringify(entries.map(([name,b])=>[name,b.toString('base64')])));
  const payload = zlib.gzipSync(raw);
  assert(payload.length <= maxPackage && raw.length <= 4*maxPackage, '升级包过大');
  const meta = {format:1,repository,version,hash:sha(payload),size:payload.length};
  const message = JSON.stringify(meta);
  const signature = crypto.sign(null, Buffer.from(message), privateKey).toString('base64');
  return {payload,manifest:Buffer.from(JSON.stringify({message,signature})),meta};
}
function verify(manifest, publicKey) {
  const {message,signature} = JSON.parse(manifest);
  assert(crypto.verify(null,Buffer.from(message),publicKey,Buffer.from(signature,'base64')), '发布签名不匹配');
  const meta = JSON.parse(message);
  assert(meta.format===1 && meta.repository===repository && Number.isSafeInteger(meta.version) && meta.version>0 &&
    /^[a-f0-9]{64}$/.test(meta.hash) && Number.isInteger(meta.size) && meta.size>0 && meta.size<=maxPackage,
    '版本信息无效');
  return meta;
}
function unpack(payload,meta) {
  assert(payload.length===meta.size && sha(payload)===meta.hash, '升级包校验失败');
  const entries = JSON.parse(zlib.gunzipSync(payload,{maxOutputLength:4*maxPackage}));
  return validate(entries.map(([name,data])=>[name,Buffer.from(data,'base64')]));
}
module.exports = {repository,ps,atomic,sha,files,pack,verify,unpack};
