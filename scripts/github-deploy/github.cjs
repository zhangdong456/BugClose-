'use strict';
const https = require('node:https');
const assert = require('node:assert/strict');
const {setTimeout:wait} = require('node:timers/promises');
const {repository} = require('./release.cjs');

const manifestName = 'bugclose-manifest.json';
const packageName = 'bugclose-package.gz';
const tag = version => 'bugclose-v' + version;
const releasesUrl = 'https://api.github.com/repos/' + repository + '/releases?per_page=30';

function errorText(err) {
  // 不将下载重定向中的临时签名写入日志。
  return String(err.message || err.code || err).split('\n')[0]
    .replace(/https?:\/\/\S+/gi,'[URL]').slice(0,300);
}
async function read(url,limit,timeout) {
  const signal = AbortSignal.timeout(timeout);
  for (let i=0; i<=4; i++) {
    const target = new URL(url);
    assert(target.protocol==='https:' && !target.port && !target.username && !target.password &&
      (['api.github.com','github.com'].includes(target.hostname) ||
       target.hostname.endsWith('.githubusercontent.com')), '拒绝非 GitHub 链接');
    const headers = {'User-Agent':'BugClose-Windows-Updater','Cache-Control':'no-cache',
      Accept:target.hostname==='api.github.com'?'application/vnd.github+json':'application/octet-stream'};
    const res = await new Promise((resolve,reject)=>{
      https.get(target,{headers,signal},resolve).once('error',reject);
    });
    const status = res.statusCode;
    if (status!==200) {
      res.destroy();
      if ([301,302,303,307,308].includes(status) && res.headers.location) {
        url = new URL(res.headers.location,target).href;
        continue;
      }
      const detail = status===429 || res.headers['x-ratelimit-remaining']==='0'
        ? '，GitHub 限流，等待后续轮询' : '';
      throw Object.assign(Error('GitHub HTTP '+status+detail),{status});
    }
    let size = 0;
    const buffers = [];
    for await (const buf of res) {
      size += buf.length;
      assert(size<=limit,'下载超出大小限制');
      buffers.push(buf);
    }
    return Buffer.concat(buffers);
  }
  throw Error('GitHub 下载重定向次数过多');
}

function github(log=()=>{},request=read,sleep=wait) {
  // 一轮正常检查只需一次匿名 API 请求。附件通过固定仓库地址下载。
  async function asset(version,name,size) {
    const url = 'https://github.com/'+repository+'/releases/download/'+tag(version)+'/'+name;
    for (let attempt=0;;attempt++) {
      try {
        const data = await request(url,size,120000);
        if (data.length!==size) throw Error('附件下载不完整');
        return data;
      } catch (err) {
        if (attempt>=3 || err.code==='ERR_ASSERTION' ||
            (err.status && err.status<500 && err.status!==408)) throw err;
        log(errorText(err)+'。重试下载 '+name+'（'+(attempt+1)+'/3）');
        await sleep(2000 * (2**attempt));
      }
    }
  }
  return {
    async latest() {
      const releases = JSON.parse(await request(releasesUrl,4*1024*1024,30000));
      assert(Array.isArray(releases),'GitHub 版本列表不正确');
      const release = releases.filter(r=>r.draft===false && r.prerelease===false &&
        /^bugclose-v\d{13}$/.test(r.tag_name)).sort((a,b)=>b.tag_name.localeCompare(a.tag_name))[0];
      if (!release) return null;
      const version = Number(release.tag_name.slice('bugclose-v'.length));
      const uploaded = name=>release.assets.find(a=>a.name===name && a.state==='uploaded');
      const manifestSize = uploaded(manifestName)?.size;
      const packageSize = uploaded(packageName)?.size;
      assert(Number.isInteger(manifestSize) && manifestSize>0 && manifestSize<=16384 &&
        Number.isInteger(packageSize) && packageSize>0,'正式版附件不完整');
      return {
        version,
        manifest:()=>asset(version,manifestName,manifestSize),
        download(size) {
          assert(size===packageSize,'附件大小与签名不符');
          return asset(version,packageName,size);
        }
      };
    }
  };
}
module.exports = {github,tag,manifestName,packageName,errorText};
