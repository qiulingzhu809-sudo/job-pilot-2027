import assert from 'node:assert/strict';
let listener,executions=0,release;
const storage={};const tab={id:7,active:true,url:'https://fixture.invalid/apply',title:'虚构岗位申请表'};
globalThis.chrome={
  storage:{local:{setAccessLevel:async()=>{},get:async key=>key===null?structuredClone(storage):{[key]:structuredClone(storage[key])},set:async values=>Object.assign(storage,structuredClone(values)),remove:async keys=>{for(const key of keys)delete storage[key];}}},
  runtime:{id:'fixture',getURL:path=>'chrome-extension://fixture/'+path,onInstalled:{addListener(){}},onMessage:{addListener(fn){listener=fn;}}},
  tabs:{get:async()=>({...tab})},
  scripting:{executeScript:async request=>{executions++;if(release)await new Promise(resolve=>{release=resolve;});return [{result:{url:tab.url,title:tab.title,fields:[{path:'personal.name',label:'姓名',status:'filled',reason:'测试'}],mode:request.args[1].mode,at:new Date().toISOString()}}];}},
};
await import('../background.js');
const sender={id:'fixture',url:'chrome-extension://fixture/popup.html'};
const send=message=>new Promise(resolve=>listener(message,sender,resolve));
assert.equal(listener({type:'run'},{id:'fixture',url:'https://evil.invalid'},()=>{}),false);
assert.equal((await send({type:'import',profile:{personal:{name:'虚构'},contact:{email:'demo@example.com'}}})).ok,true);
const version=storage.profile.updatedAt;
let reply=await send({type:'run',tabId:7,mode:'fill',confirmed:true,confirmedUrl:'https://other.invalid',confirmedVersion:version});
assert.equal(reply.ok,false);assert.equal(executions,0);
reply=await send({type:'run',tabId:7,mode:'fill',confirmed:true,confirmedUrl:tab.url,confirmedVersion:'old'});
assert.equal(reply.ok,false);assert.equal(executions,0);
tab.active=false;
assert.equal((await send({type:'run',tabId:7,mode:'scan'})).ok,false);tab.active=true;
reply=await send({type:'run',tabId:7,mode:'fill',confirmed:true,confirmedUrl:tab.url,confirmedVersion:version});
assert.equal(reply.ok,true);assert.equal(executions,1);assert.equal(storage['report-7'].status,'complete');
assert.equal(storage['report-7'].profileVersion,version);
release=true;
const pending=send({type:'run',tabId:7,mode:'scan'});
while(typeof release!=='function')await new Promise(resolve=>setTimeout(resolve,1));
assert.equal((await send({type:'run',tabId:7,mode:'scan'})).ok,false);
assert.equal((await send({type:'clear'})).ok,false);
assert.equal((await send({type:'import',profile:{personal:{name:'replacement'}}})).ok,false);
release();release=null;await pending;
storage['report-8']={status:'complete',profileVersion:version};
const beforeInvalid=structuredClone(storage);
assert.equal((await send({type:'import',profile:{}})).ok,false);
assert.deepEqual(storage,beforeInvalid);
assert.equal((await send({type:'import',profile:{personal:{name:'新资料'}}})).ok,true);
assert.equal(storage.profile.personal.name,'新资料');
assert.equal(Object.keys(storage).some(key=>key.startsWith('report-')),false);
assert.equal((await send({type:'clear'})).ok,true);assert.equal(storage.profile,undefined);
console.log('PASS: trusted sender, current tab, URL/revision confirmation, result persistence, concurrent task protection');
