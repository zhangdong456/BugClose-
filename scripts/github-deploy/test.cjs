'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const crypto = require('node:crypto');
const {atomic,pack,sha,verify,unpack} = require('./release.cjs');
const {engine} = require('./deploy.cjs');
const {health} = require('./server.cjs');
const {release,publisherKey,newKey} = require('./publisher.cjs');
const {github,tag,manifestName,packageName} = require('./github.cjs');
const version = i=>1700000000000+i;

function folder(t,verifyFiles) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(),'bugclose-test-'));
  t.after(()=>{
    try { verifyFiles?.(); }
    finally { fs.rmSync(base,{recursive:true,force:true}); }
  });
  return base;
}
function scenario(t) {
  const base = folder(t,()=>{
    assert.equal(read('server/.env'),'secret');
    assert.equal(read('server/uploads/file.png'),'attachment');
    assert.equal(read('server/service.log'),'log');
  });
  const root = path.join(base,'site'), work = path.join(base,'work'), dev = path.join(base,'dev');
  const index = 'client/dist/index.html';
  const js = 'server/src/index.js';
  const model = 'server/src/models/index.js';
  const lock = 'server/package-lock.json';
  const put = (rel,text)=>atomic(path.join(dev,rel),text);
  const read = rel=>fs.readFileSync(path.join(root,rel),'utf8');
  const html = name=>'<script src="/assets/'+name+'.js"></script>';
  put(js,'old'); put(lock,'{}'); put(model,'columns');
  put('server/package.json','{}'); put(index,html('a')); put('client/dist/assets/a.js','a');
  put('server/.env','secret'); put('server/uploads/file.png','attachment'); put('server/service.log','log');
  put('server/node_modules/lib/test.js','original');
  fs.cpSync(dev,root,{recursive:true});
  put(index,html('b')); put('client/dist/assets/b.js','b');
  const privateKey = newKey(), pub = crypto.createPublicKey(privateKey);
  const objects = new Map();
  const listings = [];
  const request = async (url,limit,timeout)=>{
    if (url.startsWith('https://api.github.com/')) {
      return Buffer.from(JSON.stringify(listings));
    }
    assert.equal(timeout,120000);
    const name = url.split('/').at(-1);
    assert(objects.has(name));
    return objects.get(name);
  };
  const channel = github(()=>{},request,async()=>{});
  const send = async i=>{
    const prepared = pack(dev,privateKey,version(i));
    await release(base,'a'.repeat(40),prepared,pub,channel,(exe,args)=>{
      assert.equal(exe,'gh');
      assert.deepEqual(args.slice(0,5),['release','create',tag(version(i)),manifestName,packageName]);
      const assets = [manifestName,packageName].map(name=>{
        const data=fs.readFileSync(path.join(base,name));
        objects.set(name,data);
        return {name,size:data.length,state:'uploaded'};
      });
      listings.push({tag_name:args[2],draft:false,prerelease:false,assets});
    });
    return prepared;
  };
  const calls = [];
  const options = {root,work,log:()=>{},service:op=>calls.push(op),
    install:dir=>atomic(path.join(dir,'node_modules/lib/test.js'),'updated'),
    health:async expected=>{assert.equal(expected,sha(read(index)));if (read(js)==='bad') throw Error('bad');}};
  const run = (action='auto',approve)=>engine(options)(channel,pub,action,approve);

  return {root,work,dev,put,read,index,model,html,js,lock,run,send,calls,channel,objects,listings,request,options,privateKey,pub};
}
test('无正式版、纯前端更新、重复轮询、人工回退且不重装',async t=>{
  const s=scenario(t);
  await s.run();
  await s.send(101);
  await s.run(); await s.run();
  assert.equal(s.read(s.index),s.html('b'));
  assert.equal(s.read('client/dist/assets/a.js'),'a');
  await s.run('rollback'); await s.run();
  assert.equal(s.read(s.index),s.html('a'));
  assert.deepEqual(s.calls,[]);
});
test('跨版本、后端、依赖切换与回滚',async t=>{
  const s=scenario(t);
  await s.send(100);
  s.put(s.js,'new'); s.put(s.lock,'{"lockfileVersion":3}');
  await s.send(102); await s.run();
  assert.equal(s.read(s.js),'new');
  assert.equal(s.read('server/node_modules/lib/test.js'),'updated');
  await s.run('rollback');
  assert.equal(s.read(s.js),'old');
  assert.equal(s.read('server/node_modules/lib/test.js'),'original');
  assert.deepEqual(s.calls,['stop','start','stop','start']);
});
test('新版本健康检查失败后自动恢复，下一版本能继续更新',async t=>{
  const s=scenario(t);
  s.put(s.js,'bad'); await s.send(103);
  await assert.rejects(s.run(),/bad/); await s.run();
  assert.equal(s.read(s.js),'old'); assert.equal(s.read(s.index),s.html('a'));
  assert.deepEqual(s.calls,['stop','start','stop','start']);
  s.put(s.js,'fixed'); await s.send(104); await s.run();
  assert.equal(s.read(s.js),'fixed');
});
test('恢复中断的事务时无需先连接 GitHub',async t=>{
  const s=scenario(t);
  s.put(s.js,'bad'); await s.send(105);
  const normal = s.options.service;
  let stops=0;
  s.options.service=op=>{if(op==='stop' && ++stops===2) throw Error('power loss');};
  await assert.rejects(s.run(),/power loss/);
  s.options.service=normal;
  s.channel.latest=()=>{throw Error('offline');};
  await s.run();
  assert.equal(s.read(s.js),'old'); assert.equal(s.read(s.index),s.html('a'));
});
test('篡改、错误公钥、越界文件、缺少资源均阻断',async t=>{
  const s=scenario(t);
  await s.send(106);
  const manifest=s.objects.get(manifestName);
  assert.throws(()=>verify(manifest,crypto.createPublicKey(newKey())),/签名/);
  const meta=verify(manifest,s.pub);
  s.objects.get(packageName)[0]^=1;
  await assert.rejects(s.run(),/校验失败/);
  const tampered=JSON.parse(manifest);
  tampered.message=tampered.message.replace('17000','27000');
  s.objects.set(manifestName,Buffer.from(JSON.stringify(tampered)));
  await assert.rejects(s.run(),/签名/);
  assert.equal(s.read(s.index),s.html('a'));
  s.put(s.index,s.html('absent'));
  assert.throws(()=>pack(s.dev,s.privateKey),/入口资源/);
  s.put('server/src/.env','no');
  assert.throws(()=>pack(s.dev,s.privateKey),/禁止发布/);
});
test('数据库变更需核准准确版本，依赖预装失败不停止服务',async t=>{
  const s=scenario(t);
  s.put(s.model,'columns changed'); await s.send(107);
  await assert.rejects(s.run(),/暂停版本/);
  await assert.rejects(s.run('approve','106'),/暂停版本/);
  assert.deepEqual(s.calls,[]);
  await s.run('approve',String(version(107)));
  assert.equal(s.read(s.model),'columns changed');
  s.put(s.lock,'{"different":true}'); await s.send(108);
  s.options.install=()=>{throw Error('npm offline');};
  await assert.rejects(s.run(),/npm offline/);
  assert.deepEqual(s.calls,['stop','start']);
});
test('正式包不含配置、附件、日志或本地依赖，拒绝草稿和预发布',async t=>{
  const s=scenario(t);
  const r=await s.send(109);
  const names=[...unpack(r.payload,r.meta).keys()];
  assert.equal(names.some(n=>/uploads|node_modules|[.]env|[.]log/.test(n)),false);
  const base=s.listings[0];
  s.listings.push({...base,tag_name:tag(version(110)),draft:true},
    {...base,tag_name:tag(version(111)),prerelease:true},{...base,tag_name:'other-tag'});
  assert.equal((await s.channel.latest()).version,version(109));
  base.tag_name=tag(version(112));
  await assert.rejects(s.run(),/标签与签名/);
  assert.deepEqual(s.calls,[]);
});
test('瞬时中断和短读会重试，持续失败最多重试三次，限流不立即重试', async t=>{
  const s=scenario(t);
  await s.send(113);
  let attempts=0;
  const simulate=async (type)=>{
    attempts=0;
    const channel=github(()=>{},async (url,limit,timeout)=>{
      if (url.endsWith(packageName)) {
        attempts++;
        if (type==='limit') throw Object.assign(Error('limited'),{status:429});
        if (attempts===1 || type==='offline') throw Error('network');
        if (attempts===2) return Buffer.from('partial');
      }
      return s.request(url,limit,timeout);
    },async()=>{});
    return engine(s.options)(channel,s.pub,'auto');
  };
  await assert.rejects(simulate('limit'),/limited/);assert.equal(attempts,1);
  await assert.rejects(simulate('offline'),/network/);assert.equal(attempts,4);
  assert.equal(s.read(s.index),s.html('a'));
  await simulate('slow');assert.equal(attempts,3);
  assert.equal(s.read(s.index),s.html('b'));
});
test('Windows 当前用户签名密钥加密保存且可重复使用',{skip:process.platform!=='win32'},t=>{
  const base=folder(t);
  assert.throws(()=>publisherKey(false,base),/尚未建立/);
  const secret=publisherKey(true,base);
  assert.equal(publisherKey(true,base),secret);
  assert(!fs.readFileSync(path.join(base,'BugClosePublisher','GitHub',require('./release.cjs').repository,'signing.bin')).includes('PRIVATE KEY'));
});
test('本机 HTTP 健康检查实际读取 API 与入口',async t=>{
  const app=http.createServer((req,res)=>res.end(req.url==='/index.html'?'home':'{"appName":"测试"}'));
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
  t.after(()=>app.close());
  await health(app.address().port)(sha('home'));
});
