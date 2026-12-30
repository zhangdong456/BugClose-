'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {createInterface} = require('node:readline/promises');
const {repository,ps,files,sha,pack,verify,unpack,atomic} = require('./release.cjs');
const {github,tag,manifestName,packageName,errorText} = require('./github.cjs');
const root = path.resolve(__dirname,'../..');
const output = path.join(root,'BugClose-GitHub-Server.zip');

function newKey() {
  return crypto.generateKeyPairSync('ed25519').privateKey.export({format:'pem',type:'pkcs8'});
}
// 密钥仅在这个 Windows 用户下使用，经匿名管道交给 DPAPI。
function publisherKey(create=false, base=process.env.LOCALAPPDATA) {
  const file = path.join(base,'BugClosePublisher','GitHub',repository,'signing.bin');
  function dpapi(action, input) {
    const command = '$ErrorActionPreference="Stop"; Add-Type -AssemblyName System.Security; '+
      '$b=[Convert]::FromBase64String([Console]::In.ReadToEnd());'+
      '$r=[Security.Cryptography.ProtectedData]::'+action+
      '($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser);'+
      '[Console]::Write([Convert]::ToBase64String($r))';
    const result = execFileSync(ps,['-NoProfile','-NonInteractive','-Command',command],
      {input:input.toString('base64'),encoding:'ascii',windowsHide:true,stdio:'pipe'});
    return Buffer.from(result,'base64');
  }
  if (!fs.existsSync(file)) {
    assert(create,'当前用户尚未建立签名密钥，请使用原发布电脑或先生成并安装服务器包');
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,dpapi('Protect',Buffer.from(newKey())),{flag:'wx'});
  }
  return dpapi('Unprotect',fs.readFileSync(file)).toString();
}
function makeInstaller(temp) {
  const pub = crypto.createPublicKey(publisherKey(true)).export({type:'spki',format:'pem'});
  const dir = path.join(temp,'server-tools');
  atomic(path.join(dir,'publisher.pem'),pub);
  for (const name of ['release.cjs','github.cjs','deploy.cjs','server.cjs','wizard.ps1']) {
    fs.copyFileSync(path.join(__dirname,name),path.join(dir,name));
  }
  for (const action of ['Install','Manage']) {
    const lines = [
      '@echo off','setlocal DisableDelayedExpansion',
      '"%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0wizard.ps1" -Mode '+action,
      'if errorlevel 1 pause',''
    ];
    atomic(path.join(dir,action+'.bat'),lines.join('\r\n'));
  }
  const manual = path.join(root,'docs/GitHub自动发布指南.md');
  if (fs.existsSync(manual)) {
    atomic(path.join(dir,'README.txt'),'\ufeff'+fs.readFileSync(manual,'utf8').replace(/\r?\n/g,'\r\n'));
  }
  const zip = path.join(temp,'server.zip');
  execFileSync(ps,['-NoProfile','-NonInteractive','-Command',
    '$ErrorActionPreference="Stop"; Add-Type -AssemblyName System.IO.Compression.FileSystem; '+
    '[IO.Compression.ZipFile]::CreateFromDirectory($env:BC_SERVER_DIR,$env:BC_SERVER_ZIP)'],
    {env:{...process.env,BC_SERVER_DIR:dir,BC_SERVER_ZIP:zip}});
  atomic(output,fs.readFileSync(zip));
  console.log('服务器安装包',output,'\n公钥文件 SHA-256',sha(pub));
}
function command(exe,args) {
  return execFileSync(exe,args,{cwd:root,encoding:'utf8',timeout:60000}).trim();
}
function remoteHead() {
  const local = command('git',['rev-parse','HEAD']);
  assert(command('git',['branch','--show-current'])==='main','请在 main 分支发布');
  assert(!command('git',['status','--porcelain','--untracked-files=all','--','client','server']),
    '前后端有未提交的修改，请先检查并同步到 GitHub');
  const remote = command('gh',['api','repos/'+repository+'/commits/main','--jq','.sha']);
  assert(local===remote,'本机提交与 GitHub main 不一致，请先同步');
  return local;
}
function build(temp,commit) {
  // 正式包从指定提交导出，防止夹带本机忽略文件、调试代码或本地配置。
  const serverFiles = ['server/src','server/package.json','server/package-lock.json'];
  const client = path.join(commit?temp:root,'client');
  if (commit) {
    const tar = path.join(temp,'source.tar');
    execFileSync('git',['archive','--format=tar','--output='+tar,commit,'client',...serverFiles],{cwd:root});
    execFileSync('tar.exe',['-xf',tar,'-C',temp]);
    const npm = path.join(path.dirname(process.execPath),'node_modules/npm/bin/npm-cli.js');
    execFileSync(process.execPath,[npm,'ci','--ignore-scripts','--prefer-offline','--no-fund','--no-audit'],
      {cwd:client,stdio:'inherit',timeout:300000});
  } else {
    for (const rel of serverFiles) fs.cpSync(path.join(root,rel),path.join(temp,rel),{recursive:true});
  }
  for (const rel of files(temp,'server/src')) {
    execFileSync(process.execPath,['--check',rel],{cwd:temp,stdio:'inherit'});
  }
  const vite = path.join(client,'node_modules/vite/bin/vite.js');
  assert(fs.existsSync(vite),'请先在 client 下执行 npm ci');
  execFileSync(process.execPath,[vite,'build','--outDir',path.join(temp,'client/dist'),'--emptyOutDir'],
    {cwd:client,stdio:'inherit'});
}
async function release(temp,commit,prepared,publicKey,channel=github(),send=execFileSync) {
  const last = await channel.latest();
  if (last) {
    const previous = verify(await last.manifest(),publicKey);
    assert(previous.version===last.version && prepared.meta.version>last.version,
      '无法确认版本顺序，请检查最新发布和本机时钟');
  }
  const {version} = prepared.meta;
  atomic(path.join(temp,manifestName),prepared.manifest);
  atomic(path.join(temp,packageName),prepared.payload);
  // gh 先创建草稿，上传全部附件后才公开。不要把临时目录作为通配符传入。
  send('gh',['release','create',tag(version),manifestName,packageName,'--repo',repository,
    '--target',commit,'--latest','--title','BugClose '+version,'--notes','Build '+commit],
    {cwd:temp,stdio:'inherit',timeout:600000});
}
async function choose() {
  const rl = createInterface({input:process.stdin,output:process.stdout});
  try {
    console.log('BugClose · GitHub 正式发布\n1  本地预演（包含未提交修改，不上传）\n2  发布已同步到 main 的版本\n3  重新生成服务器安装包');
    const choice = (await rl.question('输入编号，回车退出 > ')).trim();
    if (choice==='1') return 'preview';
    if (choice==='3') return 'installer';
    if (choice==='2') {
      console.log('将向公开仓库 '+repository+' 发布运行文件，服务器可自动安装。');
      if (await rl.question('确认上线请输入 PUBLISH > ')==='PUBLISH') return 'publish';
    }
    return null;
  } finally { rl.close(); }
}
async function main(action) {
  if (!action || action==='menu') action=await choose();
  if (!action) return;
  assert(['preview','installer','publish'].includes(action),'无效命令');
  const tempRoot = path.join(root,'temp');
  fs.mkdirSync(tempRoot,{recursive:true});
  const temp = fs.mkdtempSync(path.join(tempRoot,'gh-build-'));
  try {
    if (action==='installer') return makeInstaller(temp);
    const commit = action==='publish'?remoteHead():null;
    execFileSync(process.execPath,['--test','test.cjs'],{cwd:__dirname,stdio:'inherit'});
    build(temp,commit);
    const key = commit?publisherKey():newKey();
    const pub = crypto.createPublicKey(key);
    const prepared = pack(temp,key);
    const meta = verify(prepared.manifest,pub);
    console.log('已校验 %d 个运行文件，共 %d 字节。',unpack(prepared.payload,meta).size,meta.size);
    if (!commit) return console.log('预演通过，没有上传。');
    assert(remoteHead()===commit,'构建期间 main 发生变化，取消发布');
    await release(temp,commit,prepared,pub);
    console.log('已提交正式发布 '+tag(meta.version)+'，请在服务器日志核对安装结果。');
  } finally {
    if (path.dirname(temp)===tempRoot && path.basename(temp).startsWith('gh-build-')) {
      fs.rmSync(temp,{recursive:true,force:true});
    }
  }
}
if (require.main===module) main(process.argv[2]).catch(err=>{console.error(errorText(err));process.exitCode=1;});
module.exports = {newKey,publisherKey,build,release};
