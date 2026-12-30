'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {atomic,sha,files,verify,unpack} = require('./release.cjs');
const index = 'client/dist/index.html';
const source = 'server/src';
const modules = 'server/node_modules';
const deps = ['server/package.json','server/package-lock.json'];
const normalized = data => data.toString().replace(/\r\n/g,'\n');
function regular(file,dir=false) {
  const stat = fs.lstatSync(file);
  assert(!stat.isSymbolicLink() && (dir ? stat.isDirectory() : stat.isFile()),'部署路径不安全 '+file);
}
function preflight(root) {
  for (const rel of ['','client','client/dist','client/dist/assets','server',source,modules]) {
    regular(path.join(root,rel),true);
  }
  for (const rel of [index,'server/.env','server/src/index.js',deps[0]]) regular(path.join(root,rel));
}
function plan(root,entries) {
  preflight(root);
  const old = files(root,source);
  assert(old.every(rel=>rel.endsWith('.js')),'server/src 有未管理文件，请先人工核对');
  const changed = new Set(old.filter(rel=>!entries.has(rel)));
  for (const [rel,b] of entries) {
    if (!rel.startsWith('server/')) continue;
    const target = path.join(root,rel);
    if (fs.existsSync(target)) {
      regular(target);
      if (normalized(fs.readFileSync(target))===normalized(b)) continue;
    }
    changed.add(rel);
  }
  const review = [...changed].filter(rel=>rel.startsWith('server/src/models/') || rel==='server/src/seed.js');
  const replace = [];
  if ([...changed].some(rel=>rel.startsWith(source+'/'))) replace.push(source);
  if (deps.some(rel=>changed.has(rel))) replace.push(...deps,modules);
  return {review,replace};
}
function engine({root,work,service,health,install,log}) {
  const target = rel=>path.join(root,rel);
  const stateFile = path.join(work,'state.json');
  let state = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile)) : {high:0,current:0};
  function save(next) {
    atomic(stateFile, JSON.stringify(next,null,2));
    state = next;
  }
  const backup = tx=>path.join(work,'versions',String(tx.version));
  const check = () => health(sha(fs.readFileSync(target(index))));
  // 每个旧目录通过同卷改名保存。中途退出时按目录是否存在判断已经完成的步骤。
  async function restore(tx) {
    const dir = backup(tx);
    if (tx.replace.length) await service('stop');
    for (const rel of tx.replace) {
      const old = path.join(dir,'old',rel);
      const displaced = path.join(dir,'rejected',rel);
      if (fs.existsSync(old) || tx.absent.includes(rel)) {
        if (fs.existsSync(target(rel))) {
          fs.mkdirSync(path.dirname(displaced),{recursive:true});
          fs.renameSync(target(rel),displaced);
        }
        if (fs.existsSync(old)) fs.renameSync(old,target(rel));
      }
    }
    atomic(target(index),fs.readFileSync(path.join(dir,'old',index)));
    if (tx.replace.length) await service('start');
    await check();
    const {pending,...rest} = state;
    save({...rest,current:tx.from});
    log('已回滚并验证旧版 '+tx.from+'，已阻止重复安装 '+tx.version);
  }
  async function run(channel,publicKey,action,approval) {
    if (state.pending) {
      log('恢复未完成的事务 '+state.pending.version);
      return restore(state.pending);
    }
    if (action==='rollback') {
      assert(state.last,'没有可回滚的已安装版本');
      preflight(root);
      const {last,...rest} = state;
      save({...rest,pending:last});
      return restore(last);
    }
    const next = await channel.latest();
    if (!next) {
      if (action!=='auto') log('尚无可用的 BugClose 正式版');
      return;
    }
    const {version} = next;
    if (version<=state.high) {
      if (action!=='auto') log('没有可安装的新版本，当前 '+state.current+'，已处理到 '+state.high);
      return;
    }
    if (action==='auto' && state.waiting===version) return;
    const meta = verify(await next.manifest(),publicKey);
    assert(meta.version===version,'发布标签与签名版本不一致');
    const entries = unpack(await next.download(meta.size),meta);
    const {review,replace} = plan(root,entries);
    if (review.length && String(version)!==approval) {
      save({...state,waiting:version});
      throw Error('暂停版本 '+version+'，请核对数据库兼容性和备份后再手动批准 '+review.join(', '));
    }
    await check();
    const dir = backup({version});
    const stage = path.join(dir,'new');
    const old = path.join(dir,'old');
    const tx = {version,from:state.current,replace,absent:replace.filter(rel=>!fs.existsSync(target(rel)))};
    // 仅清理此未开始事务的私有暂存目录。
    if (fs.existsSync(dir)) fs.rmSync(dir,{recursive:true});
    for (const [rel,data] of entries) {
      if (rel.startsWith('server/')) atomic(path.join(stage,rel),data);
    }
    if (replace.includes(modules)) {
      log('依赖有变化，在暂存目录执行 npm ci');
      await install(path.join(stage,'server'));
      regular(path.join(stage,modules),true);
    }
    atomic(path.join(old,index),fs.readFileSync(target(index)));
    for (const [rel,data] of entries) {
      if (!rel.startsWith('client/dist/assets/')) continue;
      if (fs.existsSync(target(rel))) {
        regular(target(rel));
        assert(fs.readFileSync(target(rel)).equals(data),'静态资源同名异内容 '+rel);
      } else atomic(target(rel),data);
    }
    log('开始安装 '+version+(replace.length?'，更新后端':'，仅更新前端'));
    save({...state,high:version,pending:tx});
    try {
      if (replace.length) await service('stop');
      for (const rel of replace) {
        fs.mkdirSync(path.dirname(path.join(old,rel)),{recursive:true});
        if (!tx.absent.includes(rel)) fs.renameSync(target(rel),path.join(old,rel));
        fs.renameSync(path.join(stage,rel),target(rel));
      }
      atomic(target(index),entries.get(index));
      if (replace.length) await service('start');
      await check();
      save({high:version,current:version,last:tx});
    } catch (err) {
      log('升级失败，尝试恢复 '+tx.from);
      await restore(tx);
      throw err;
    }
    log('安装成功，健康检查通过 '+version);
    // 只保留最近一次可回滚备份，不触碰历史前端哈希资源。
    const versions = path.join(work,'versions');
    for (const name of fs.readdirSync(versions)) {
      if (/^\d+$/.test(name) && Number(name)<version) {
        fs.rmSync(path.join(versions,name),{recursive:true,force:true});
      }
    }
  }
  return run;
}
module.exports = {engine,preflight,plan};
