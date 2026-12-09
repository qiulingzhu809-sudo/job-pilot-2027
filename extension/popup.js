import {profileSummary} from './profile.js';
import {CORE_BUILD,RELOAD_MESSAGE,verifyCore} from './core-version.js';
const $=id=>document.getElementById(id);
let tab=null,profile=null,report=null,busy=false,coreReady=false,operationError='';
const names={ready:'待填写',filled:'已填并核对',same:'原值相同',preserved:'保留原值',source_missing:'缺少资料',ambiguous:'存在歧义',not_found:'未定位',unsupported:'暂不支持',option_missing:'无精确选项',unverified:'选中值未核实',mismatch:'回读不一致',validation_error:'格式未通过',invalid_source:'资料格式不适用',failed:'操作失败',stale:'页面已变化',manual:'请亲自填写',unmapped:'未匹配'};
names.updated='已更新并核对';names.update_ready='可更新旧资料';
names.section_absent='本页未发现栏目';
names.missing_slot='请新增经历条目';
const good=new Set(['filled','updated','same']);
function currentReport(candidate){return candidate?.engineBuild===CORE_BUILD&&candidate?.url===tab?.url&&candidate?.profileVersion===profile?.updatedAt;}
async function send(message){const response=await chrome.runtime.sendMessage(message);if(!response?.ok)throw Error(response?.error||'插件暂未响应，请重新打开');return response.data;}
function notice(text,error=false){$('notice').textContent=text;$('notice').classList.toggle('error',error);}
function controls(){
  const valid=!!tab&&/^https?:\/\//.test(tab.url||'');
  const active=busy||(report?.status==='running'&&Date.now()-Date.parse(report.at)<60000);
  $('read-radar').disabled=active||!valid;
  for(const id of ['scan','check'])$(id).disabled=active||!profile||!valid;
  $('fill').disabled=!coreReady||busy||!profile||!valid||!$('consent').checked||!report||report.url!==tab.url||report.profileVersion!==profile.updatedAt||report.status!=='complete'||!!report.blocked;
}
function render(){
  $('profile-summary').textContent=profileSummary(profile);
  $('target-title').textContent=tab?.title||'未选择可填写的网页';$('target-url').textContent=tab?.url||'请在招聘网页点击插件图标';
  const rows=report?.fields||[];const count=s=>rows.filter(f=>s.includes(f.status)).length;
  $('stats').textContent=rows.length?`核对通过 ${count(['filled','updated','same'])} · 待填写/更新 ${count(['ready','update_ready'])} · 需处理 ${rows.filter(f=>!good.has(f.status)&&!['ready','update_ready'].includes(f.status)).length}`:'尚无结果';
  $('fill').textContent=rows.some(f=>f.status==='update_ready')?'确认后更新插件填写的旧资料':'一键填写当前页面';
  $('results').replaceChildren();
  for(const row of rows.filter(r=>!$('issues-only').checked||!good.has(r.status))){const li=document.createElement('li'),strong=document.createElement('strong'),badge=document.createElement('span'),small=document.createElement('small');strong.textContent=row.label;badge.textContent=names[row.status]||row.status;badge.className='badge '+(good.has(row.status)?'good':'warn');small.textContent=row.reason;li.append(strong,badge,small);$('results').append(li);}
  if(operationError)notice(operationError,true);
  else if(report?.status==='running')notice('正在操作当前申请表。可以关闭弹窗，稍后再打开查看结果。');
  else if(report?.blocked)notice(report.blocked,true);
  else if(report?.error)notice(report.error,true);
  else if(report?.status==='complete'&&!busy)notice((report.mode==='fill'?'填写结束，请核对逐字段结果；最终提交由你完成。':report.mode==='check'?'检查完成，未修改网页。':'识别完成。核对域名和资料用途后，可以确认填写。')+(report.frames?` 当前页另有 ${report.frames} 个 iframe，其中的字段尚未处理。`:''));
  controls();
}
async function refreshProfile(){({profile}=await chrome.storage.local.get('profile'));$('consent').checked=false;report=null;render();}
async function importData(value){await send({type:'import',profile:value});await refreshProfile();notice('新资料已导入，旧扫描结果已清除。请重新识别表单并确认填写；本插件填入且未被改动的旧值可更新，手动内容保留。');}
async function act(mode){
  busy=true;operationError='';controls();notice(mode==='fill'?'正在填写并逐字段回读…':'正在识别当前表单…');
  try{
    try{verifyCore(await send({type:'health',tabId:tab.id}));coreReady=true;}catch{coreReady=false;report=null;throw Error(RELOAD_MESSAGE);}
    const current=await chrome.tabs.get(tab.id);if(current.url!==tab.url){tab=current;$('consent').checked=false;report=null;throw Error('网页已跳转，请重新识别当前表单');}
    const next=await send({type:'run',tabId:tab.id,mode,confirmed:mode==='fill'&&$('consent').checked,confirmedUrl:tab.url,confirmedVersion:profile.updatedAt});
    if(!currentReport(next))throw Error('资料或网页已变化，请重新识别当前表单。');
    report=next;
    if(!report.blocked)notice((mode==='fill'?'填写结束，请检查下方结果；最终提交由你完成。':'已完成检查，未修改网页。')+(report.frames?` 当前页另有 ${report.frames} 个 iframe；其中的字段尚未处理。`:''));
  }catch(e){operationError=e.message;notice(e.message,true);}finally{busy=false;render();}
}
$('profile-file').addEventListener('change',async event=>{try{const file=event.target.files[0];if(!file)return;if(file.size>2*1024*1024)throw Error('资料 JSON 不能超过 2 MB');await importData(JSON.parse(await file.text()));}catch(e){notice(e.message,true);}finally{event.target.value='';}});
$('import-text').addEventListener('click',async()=>{try{if($('profile-text').value.length>2*1024*1024)throw Error('资料 JSON 不能超过 2 MB');await importData(JSON.parse($('profile-text').value));$('profile-text').value='';}catch(e){notice(e.message,true);}});
$('read-radar').addEventListener('click',async()=>{try{await send({type:'radar',tabId:tab.id});await refreshProfile();notice('已读取当前雷达资料。请切换到招聘申请表后打开插件。');}catch(e){notice(e.message,true);}});
$('clear').addEventListener('click',async()=>{if(!confirm('清除插件中的资料和检查记录？雷达资料库不会改变。'))return;try{await send({type:'clear'});await refreshProfile();notice('插件资料已清除。');}catch(e){notice(e.message,true);}});
for(const mode of ['scan','fill','check'])$(mode).addEventListener('click',()=>act(mode));
$('consent').addEventListener('change',controls);$('issues-only').addEventListener('change',render);
chrome.storage.onChanged.addListener((changes,area)=>{if(area!=='local')return;if(changes.profile){profile=changes.profile.newValue;report=null;$('consent').checked=false;render();}if(tab&&changes[`report-${tab.id}`]){const next=changes[`report-${tab.id}`].newValue;if(!next||currentReport(next))report=next;render();}});
async function init(){try{[tab]=await chrome.tabs.query({active:true,currentWindow:true});await refreshProfile();if(tab){const data=await chrome.storage.local.get(`report-${tab.id}`);const saved=data[`report-${tab.id}`];report=currentReport(saved)?saved:null;render();}if(profile&&!report)notice('点击“识别当前表单”检查可填项目，再确认填写。');}catch(e){notice(e.message,true);}}
init();
