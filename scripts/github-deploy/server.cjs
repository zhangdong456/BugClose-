'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const assert = require('node:assert/strict');
const {setTimeout:delay} = require('node:timers/promises');
const {sha,atomic,ps,verify} = require('./release.cjs');
const {github,errorText} = require('./github.cjs');
const {engine,preflight} = require('./deploy.cjs');
const root = 'C:\\bugtracker';
const work = path.join(__dirname,'data');
const portFile = path.join(work,'port.json');
function log(text) {
  const line = new Date().toISOString()+' '+text;
  console.log(line);
  fs.mkdirSync(work,{recursive:true});
  const file = path.join(work,'updates.log');
  if (fs.existsSync(file) && fs.statSync(file).size>2e6) fs.renameSync(file,file+'.1');
  fs.appendFileSync(file,line+'\r\n');
}
function service(action) {
  const desired = action==='stop'?'Stopped':'Running';
  const command = '$ErrorActionPreference="Stop"; $s=Get-Service -Name BugTrackerApp; '+
    (action==='check' ? 'if ($s.Status -ne "Running") {throw "BugTrackerApp not running"}' :
    'if ($s.Status -ne "'+desired+'") { '+action+'-Service -InputObject $s; '+
    '$s.WaitForStatus("'+desired+'",[TimeSpan]::FromSeconds(45)) }');
  execFileSync(ps,['-NonInteractive','-NoProfile','-Command',command],{windowsHide:true,timeout:60000});
}
function install(dir) {
  const npm = path.join(path.dirname(process.execPath),'node_modules/npm/bin/npm-cli.js');
  execFileSync(process.execPath,[npm,'ci','--omit=dev','--ignore-scripts','--no-audit','--no-fund'],
    {cwd:dir,timeout:300000,windowsHide:true,stdio:'pipe'});
}
function health(port) {
  assert(Number.isInteger(port) && port>0 && port<=65535,'端口错误');
  const url = 'http://127.0.0.1:'+port;
  async function get(rel) {
    const r = await fetch(url+rel,{signal:AbortSignal.timeout(4000),redirect:'error',cache:'no-store'});
    assert(r.ok,'HTTP '+r.status);
    return Buffer.from(await r.arrayBuffer());
  }
  return async expected=>{
    const deadline = Date.now()+45000;
    for (;;) {
      try {
        const api = JSON.parse(await get('/api/public/config'));
        assert(typeof api.appName==='string','配置接口响应错误');
        assert(sha(await get('/index.html'))===expected,'线上首页与磁盘文件不一致');
        return;
      } catch (err) {
        if (Date.now()>deadline) throw Error('健康检查失败 '+errorText(err));
        await delay(1500);
      }
    }
  };
}

async function main(action) {
  assert(['init','auto','check','approve','rollback','probe'].includes(action),'无效操作');
  const pub = fs.readFileSync(path.join(__dirname,'publisher.pem'),'utf8');
  if (action==='probe' || action==='init') {
    const latest = await github(console.log).latest();
    if (latest) {
      const meta = verify(await latest.manifest(),pub);
      assert(meta.version===latest.version,'标签与签名版本不一致');
    }
    console.log('匿名访问 GitHub 成功，'+(latest?'最新签名版本 '+latest.version:'尚无正式版'));
    if (action==='probe') return;
    const port = Number(process.argv[3]);
    preflight(root);
    service('check');
    await health(port)(sha(fs.readFileSync(path.join(root,'client/dist/index.html'))));
    atomic(portFile,JSON.stringify(port));
    log('初始化通过，BugTrackerApp 和首页正常，监听端口 '+port);
    return;
  }
  const port = JSON.parse(fs.readFileSync(portFile,'utf8'));
  const run = engine({root,work,service,health:health(port),install,log});
  await run(github(log),pub,action,action==='approve'?process.argv[3]:undefined);
}
if (require.main===module) main(process.argv[2]).catch(err=>{
  if (process.argv[2]==='probe') console.error(errorText(err));
  else log('错误 '+errorText(err));
  process.exitCode=1;
});
module.exports = {health};
