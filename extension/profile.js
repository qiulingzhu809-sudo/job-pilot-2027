import {scalarFields,recordGroups} from './rules.js';
export function normalizeProfile(input){
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('请选择雷达导出的资料 JSON 对象。');
  if(input.schemaVersion!==undefined&&![1,2].includes(input.schemaVersion))throw Error('暂不支持此资料版本。');
  const result={schemaVersion:2,updatedAt:new Date().toISOString()};
  const text=(v,label)=>{if(v===undefined)return '';if(typeof v!=='string')throw Error(`${label}必须为文本`);if(v.length>20000)throw Error(`${label}过长`);return v.trim();};
  for(const [path,label] of scalarFields){const [section,key]=path.split('.');const group=input[section];if(group!==undefined&&(!group||typeof group!=='object'||Array.isArray(group)))throw Error(`${section}格式错误`);result[section]??={};result[section][key]=text(group?.[key],label);}
  for(const [kind,rule] of Object.entries(recordGroups)){
    let rows=input[kind];
    if(rows===undefined&&kind==='educations'&&Object.values(result.education).some(Boolean))rows=[result.education];
    if(rows!==undefined&&(!Array.isArray(rows)||rows.length>30))throw Error(`${rule.titles[0]}应为最多 30 段的列表`);
    result[kind]=(rows||[]).map(row=>{if(!row||typeof row!=='object'||Array.isArray(row))throw Error('经历条目格式错误');return Object.fromEntries(Object.keys(rule.fields).map(key=>[key,text(row[key],rule.fields[key][0])]));}).filter(row=>Object.values(row).some(Boolean));
  }
  if(!scalarFields.some(([path])=>{const [s,k]=path.split('.');return result[s]?.[k];})&&!Object.keys(recordGroups).some(kind=>result[kind].length))throw Error('未找到可填写的基础资料，请导出雷达资料 JSON。');
  return result;
}
export function profileSummary(profile){
  if(!profile)return '尚未导入资料';
  const count=scalarFields.filter(([path])=>{const [s,k]=path.split('.');return profile[s]?.[k];}).length;
  const records=Object.entries(recordGroups).filter(([key])=>profile[key]?.length).map(([key,rule])=>`${rule.titles[0]} ${profile[key].length} 段`);
  return `${profile.personal?.name||'未填写姓名'} · ${count} 项基础资料${records.length?' · '+records.join(' / '):''}`;
}
