import {runForm} from './form-engine.js';
import {schema} from './rules.js';
import {normalizeProfile,profileSummary} from './profile.js';
import {CORE_BUILD} from './core-version.js';
const running=new Set();
const trusted=()=>chrome.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'});
trusted().catch(()=>{});
chrome.runtime.onInstalled.addListener(()=>trusted().catch(()=>{}));
async function target(id){
  const tab=await chrome.tabs.get(id);
  if(!tab.active||!/^https?:\/\//.test(tab.url||''))throw Error('请先切到要填写的招聘申请表，然后重新打开插件。');
  return tab;
}
async function handle(message){
  if(message.type==='health'){
    const tab=await target(message.tabId);
    const results=await chrome.scripting.executeScript({target:{tabId:tab.id},func:runForm,args:[{},{mode:'version'},schema]});
    return {backgroundBuild:CORE_BUILD,engineBuild:results[0]?.result?.engineBuild};
  }
  if(message.type==='import'){
    if(running.size)throw Error('请等待当前填写结束后再替换资料。');
    const profile=normalizeProfile(message.profile);
    await chrome.storage.local.set({profile});
    const stored=await chrome.storage.local.get(null);
    const reports=Object.keys(stored).filter(key=>key.startsWith('report-'));
    if(reports.length)await chrome.storage.local.remove(reports);
    return {summary:profileSummary(profile)};
  }
  if(message.type==='radar'){
    const tab=await target(message.tabId);const url=new URL(tab.url);
    if(!['localhost','127.0.0.1'].includes(url.hostname))throw Error('请在本机job-radar页面打开插件，再读取已保存资料。其他网站请使用 JSON 导入。');
    const [result]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>{
      if(!/job-radar|秋招雷达/i.test(document.title)||!document.getElementById('profile'))throw Error('当前不是 job-radar 资料库');
      return localStorage.getItem('job-pilot.application-profile.v1');
    }});
    if(!result?.result)throw Error('雷达还没有保存资料，请先在网申资料库保存。');
    return handle({type:'import',profile:JSON.parse(result.result)});
  }
  if(message.type==='run'){
    if(running.has(message.tabId))throw Error('当前页面正在处理，请等待本次填写结束。');
    if(!['scan','fill','check'].includes(message.mode))throw Error('无效操作');
    const tab=await target(message.tabId);
    const {profile:input}=await chrome.storage.local.get('profile');
    const profile=normalizeProfile(input);
    if(message.mode==='fill'&&(message.confirmedUrl!==tab.url||message.confirmed!==true))throw Error('页面或资料已变化，请重新识别并确认当前网站。');
    // Compare the stored import revision, not the revalidation timestamp.
    if(message.mode==='fill'&&message.confirmedVersion!==input.updatedAt)throw Error('资料已更新，请重新识别');
    running.add(tab.id);
    try{
      await chrome.storage.local.set({[`report-${tab.id}`]:{status:'running',url:tab.url,profileVersion:input.updatedAt,fields:[],at:new Date().toISOString()}});
      const results=await chrome.scripting.executeScript({target:{tabId:tab.id},func:runForm,args:[profile,{mode:message.mode},schema]});
      const report=results[0]?.result;if(!report)throw Error('页面未返回检查结果');
      const current=await chrome.tabs.get(tab.id);
      if(current.url!==tab.url)throw Error('处理过程中页面已经跳转，请在新表单重新识别');
      const saved={...report,status:report.blocked?'blocked':'complete',profileVersion:input.updatedAt};
      const storage=await chrome.storage.local.get(null);
      const old=Object.keys(storage).filter(k=>k.startsWith('report-')).sort((a,b)=>String(storage[b].at).localeCompare(String(storage[a].at))).slice(19);
      if(old.length)await chrome.storage.local.remove(old);
      await chrome.storage.local.set({[`report-${tab.id}`]:saved});return saved;
    }catch(error){await chrome.storage.local.set({[`report-${tab.id}`]:{status:'failed',url:tab.url,profileVersion:input.updatedAt,error:error.message,fields:[],at:new Date().toISOString()}});throw error;}
    finally{running.delete(tab.id);}
  }
  if(message.type==='clear'){if(running.size)throw Error('请等待当前填写结束后再清除资料。');const all=await chrome.storage.local.get(null);await chrome.storage.local.remove(Object.keys(all).filter(k=>k==='profile'||k.startsWith('report-')));return {};}
  throw Error('未知操作');
}
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  if(sender.id!==chrome.runtime.id||!sender.url?.startsWith(chrome.runtime.getURL('')))return false;
  handle(message).then(data=>reply({ok:true,data})).catch(error=>reply({ok:false,error:error.message||'操作失败'}));
  return true;
});
