'use client';
import { useEffect, useState } from 'react';
import { ApplicationRun, readApplicationCorrections } from './application-runner';
import { ApplicationProfile, loadApplicationProfile, saveApplicationProfile } from './application-profile';

const historyKey='job-pilot.application-history.v1';
type Entry={id:string;company:string;role:string;url:string;status:string;updatedAt:string;filled:number;issues:number};
export function ApplicationSession({run,onProfile}:{run:ApplicationRun;onProfile?:(profile:ApplicationProfile)=>void}) {
  const [visible,setVisible]=useState(false);
  const [tick,setTick]=useState(0);
  const [notice,setNotice]=useState('');
  const [corrections,setCorrections]=useState<Awaited<ReturnType<typeof readApplicationCorrections>>|null>(null);
  const [choices,setChoices]=useState<Record<string,string>>({});
  const [history,setHistory]=useState<Entry[]>([]);
  useEffect(()=>{
    const timer=setTimeout(()=>{
      try {
        const saved=JSON.parse(localStorage.getItem(historyKey)||'[]');
        const old:Entry[]=Array.isArray(saved)?saved:[];
        const results=run.field_results||[];
        const row:Entry={id:run.id,company:run.company||'',role:run.role||'',url:run.current_url||'',status:run.status,updatedAt:run.updated_at,filled:results.filter(f=>['filled','same'].includes(f.status)).length,issues:results.filter(f=>!['filled','same'].includes(f.status)).length};
        const next=[row,...old.filter(x=>x.id!==run.id)].slice(0,100);
        localStorage.setItem(historyKey,JSON.stringify(next));setHistory(next);
      }catch{setNotice('本地填写记录无法保存，请检查浏览器存储空间');}
    },0);return()=>clearTimeout(timer);
  },[run]);
  useEffect(()=>{if(!visible)return;const timer=setInterval(()=>setTick(t=>t+1),1800);return()=>clearInterval(timer);},[visible]);
  async function readCorrections(){try{setCorrections(await readApplicationCorrections(run.id));setChoices({});setNotice('只读取当前网页中非敏感的单值字段。请选择要保存到资料库的项目，再确认保存。');}catch(e){setNotice(e instanceof Error?e.message:'读取失败');}}
  function saveCorrections(){
    if(!corrections)return;
    const selected=corrections.fields.filter(f=>choices[f.id]);
    if(!selected.length){setNotice('请先选择字段对应的资料项');return;}
    if(new Set(selected.map(f=>choices[f.id])).size!==selected.length){setNotice('多个网页字段不能同时覆盖同一个资料项，请逐个核对');return;}
    const next=structuredClone(loadApplicationProfile());
    for(const f of selected){const path=choices[f.id];if(!corrections.sources.some(s=>s.path===path))return;const [section,key]=path.split('.');const target=next[section as keyof ApplicationProfile];if(!target||typeof target!=='object'||Array.isArray(target)||!(key in target))return;Object.assign(target,{[key]:f.value});
      if(section==='education'&&next.educations[0])next.educations[0][key]=f.value;
    }
    const saved=saveApplicationProfile(next);onProfile?.(saved);setCorrections(null);setNotice(`已将 ${selected.length} 项修正保存到本地资料库，下次填写使用新值。`);
  }
  return <div className="application-session">
    <p><strong>{run.company} · {run.role}</strong></p>
    {run.current_url&&<p>当前网页：<a href={run.current_url} target="_blank" rel="noreferrer">{run.current_url}</a></p>}
    {!['failed','closed','queued'].includes(run.status)&&<><button onClick={()=>setVisible(!visible)}>{visible?'隐藏浏览器画面':'查看实际填写画面'}</button>{visible&&
      // The local screenshot changes continuously; image optimization would cache private form content.
      // eslint-disable-next-line @next/next/no-img-element
      <img src={`${process.env.NEXT_PUBLIC_BROWSER_HARNESS_URL??'http://127.0.0.1:8765'}/applications/${run.id}/preview?t=${tick}`} alt="当前招聘网页实时画面" style={{width:'100%',marginTop:12}} />}</>}
    {onProfile&&['review','waiting_user','ready'].includes(run.status)&&<button onClick={readCorrections}>读取网页中手动修正的资料</button>}
    {corrections&&<div><p>读取来源：{corrections.url}</p>{corrections.fields.map(f=><label key={f.id} style={{display:'block',margin:'10px 0'}}>{f.label}：{f.value}<select aria-label={`${f.label}保存到资料项`} value={choices[f.id]||''} onChange={e=>setChoices({...choices,[f.id]:e.target.value})}><option value="">不保存</option>{corrections.sources.map(s=><option key={s.path} value={s.path}>{s.label}</option>)}</select></label>)}{!corrections.fields.length&&<p>没有可读取的单值字段；多段经历请在资料库中修改。</p>}<button onClick={saveCorrections}>确认所选字段并保存到本地资料库</button><button onClick={()=>setCorrections(null)}>取消</button></div>}
    {notice&&<p role="status">{notice}</p>}
    <details><summary>本地填写记录（{history.length} 次）</summary><p>填写完成不等于已投递。提交状态请在“我的投递阶段”中按实际情况更新。</p>{history.slice(0,10).map(h=><p key={h.id}>{h.company} · {h.role} · {h.status} · 核对通过 {h.filled} 项 / 需检查 {h.issues} 项 · {new Date(h.updatedAt).toLocaleString()}</p>)}</details>
  </div>;
}
