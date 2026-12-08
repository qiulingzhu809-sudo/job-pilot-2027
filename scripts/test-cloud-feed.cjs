const {mkdtempSync,mkdirSync,writeFileSync,readFileSync,copyFileSync,chmodSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {spawn}=require('node:child_process');
const {createServer}=require('node:http');
const {gzipSync}=require('node:zlib');
const {createHash}=require('node:crypto');
const assert=require('node:assert/strict');
const root=mkdtempSync(join(tmpdir(),'radar-cloud-reader-'));
async function main(){
let status={status:'pending'};
const server=createServer((req,res)=>{if(req.method==='POST'){let body='';req.on('data',c=>body+=c);req.on('end',()=>{status=JSON.parse(body);res.end('{}');});}else res.end(JSON.stringify(status));});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
try {
  mkdirSync(join(root,'scripts'));mkdirSync(join(root,'bin'));
  copyFileSync(join(__dirname,'pull-private-feed.mjs'),join(root,'scripts/pull-private-feed.mjs'));
  const bytes=gzipSync(JSON.stringify({jobs:[{company:'测试公司',role:'测试岗位'}]}));
  const manifest={sha256:createHash('sha256').update(bytes).digest('hex'),fetchedAt:'2026-12-08T08:00:00+08:00'};
  writeFileSync(join(root,'bin/gh'),'#!/usr/bin/env node\n'+`if(process.argv.some(x=>x.includes('git/blobs/')))process.stdout.write(JSON.stringify({encoding:'base64',content:'${bytes.toString('base64')}'}));else if(process.argv.some(x=>x.includes('jobs.json.gz')))process.stdout.write(JSON.stringify({sha:'a'.repeat(40)}));else process.stdout.write(JSON.stringify({...${JSON.stringify(manifest)},...(process.env.BAD_FEED?{sha256:'0'.repeat(64)}:{})}));`);
  chmodSync(join(root,'bin/gh'),0o755);
  writeFileSync(join(root,'scripts/sync-job-feed.mjs'),`import {appendFileSync,readFileSync} from 'node:fs';if(process.env.JOB_FEED_APPEND_ONLY!=='1')throw Error('must append');if(JSON.parse(readFileSync(process.env.JOB_FEED_URL)).jobs.length!==1)throw Error('bad data');appendFileSync(${JSON.stringify(join(root,'imports'))},'1');`);
  const env={...process.env,PATH:join(root,'bin')+':'+process.env.PATH,JOB_FEED_REPO:'test/private',JOB_RADAR_URL:`http://127.0.0.1:${server.address().port}`};
  const run=(extra={})=>new Promise((resolve,reject)=>{const child=spawn(process.execPath,[join(root,'scripts/pull-private-feed.mjs')],{env:{...env,...extra}});child.stdout.resume();child.stderr.resume();child.on('error',reject);child.on('exit',status=>resolve({status}));});
  assert.equal((await run()).status,0);assert.equal(readFileSync(join(root,'imports'),'utf8'),'1');
  assert.equal((await run()).status,0);assert.equal(readFileSync(join(root,'imports'),'utf8'),'1');
  // A fresh/reset database must import even when the downloaded manifest cache remains.
  status={status:'pending'};
  assert.equal((await run()).status,0);assert.equal(readFileSync(join(root,'imports'),'utf8'),'11');
  const before=readFileSync(join(root,'.runtime/feed/jobs.json'),'utf8');
  assert.equal((await run({BAD_FEED:'1'})).status,1);
  assert.equal(readFileSync(join(root,'.runtime/feed/jobs.json'),'utf8'),before);
  const logs=readFileSync(join(root,'.runtime/feed/sync-runs.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
  assert.equal(logs[1].unchanged,true);assert.equal(logs[3].status,'failed');
  console.log('PASS: private gzip download, SHA256 validation, append-only import, unchanged skip, failure preserves last successful feed');
}finally{server.close();rmSync(root,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
