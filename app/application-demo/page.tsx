'use client';
import { useEffect, useState } from 'react';
import { ApplicationFieldReport } from '../application-field-report';
import { emptyApplicationProfile } from '../application-profile';
import { ApplicationRun, startApplication, readApplication, pauseApplication, closeApplication } from '../application-runner';

const harness = process.env.NEXT_PUBLIC_BROWSER_HARNESS_URL ?? 'http://127.0.0.1:8765';
export default function ApplicationDemo() {
  const [isForm,setIsForm]=useState(false);
  const [run,setRun]=useState<ApplicationRun|null>(null);
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const [tick,setTick]=useState(0);
  useEffect(()=>{const timer=setTimeout(()=>setIsForm(new URLSearchParams(window.location.search).get('form')==='1'),0);return()=>clearTimeout(timer);},[]);
  const runId=run?.id;
  useEffect(()=>{
    if(!runId)return;
    const timer=setInterval(()=>{readApplication(runId).then(setRun).catch(e=>setNotice(e.message));setTick(t=>t+1);},1500);
    return ()=>clearInterval(timer);
  },[runId]);
  async function begin() {
    setBusy(true);setNotice('正在启动真实浏览器…');
    try {
      if(run&&run.status!=='closed')await closeApplication(run.id);
      const profile=structuredClone(emptyApplicationProfile);
      profile.personal.name='演示求职者';profile.contact.email='demo@example.com';
      profile.introduction.selfDescription='这是虚构演示资料。我喜欢将复杂问题拆分成可验证的小任务。';
      const next=await startApplication({company:'本地虚构公司',role:'演示岗位',officialUrl:window.location.origin+'/application-demo?form=1'},profile,null);
      setRun(next);setNotice('已启动。规则先填写姓名和邮箱，剩余介绍字段通过手动映射补全。');
    }catch(e){setNotice(e instanceof Error?e.message:'启动失败');}finally{setBusy(false);}
  }
  if(isForm)return <main style={{padding:32,maxWidth:760,margin:'auto',background:'#fff',color:'#172033',minHeight:'100vh'}}><h1>本地虚构公司 · 演示岗位</h1><p>此页面仅演示填写，不会提交申请。</p><h2>个人信息</h2><div className="profile-fields"><label>姓名<input /></label><label>邮箱<input type="email" /></label><label className="record-wide">给HR的介绍<textarea rows={5} /></label></div><button disabled style={{padding:12,marginTop:20}}>最终提交（演示中禁用）</button></main>;
  return <main style={{maxWidth:1400,margin:'auto',padding:28}}><h1>申请填写流程演示</h1><p>虚构资料 · 实际浏览器操作 · 模型未配置时使用手动映射 · 同一表单可验证缓存复用</p><button className="record-add" disabled={busy} onClick={begin}>{run?'新开一遍流程，验证映射缓存':'开始演示'}</button>{run&&<button className="record-add" disabled={busy||run.status==='closed'} onClick={async()=>{try{setRun(await closeApplication(run.id));}catch(e){setNotice(e instanceof Error?e.message:'关闭失败');}}}>关闭演示浏览器</button>}<p role="status">{notice}</p>
    {run&&<div style={{display:'grid',gridTemplateColumns:'minmax(0,1.2fr) minmax(320px,1fr)',gap:24}}><section><h2>实际浏览器画面</h2><p>{run.status} · {run.message}</p>{!['closed','failed','queued'].includes(run.status)&&<img alt="演示浏览器截图，每1.5秒更新" style={{width:'100%',border:'1px solid #ccc'}} src={`${harness}/applications/${run.id}/preview?t=${tick}`} />}<small>画面来自Harness，不是独立表单副本。</small></section><ApplicationFieldReport run={run} onRun={setRun} onPause={async()=>{try{setRun(await pauseApplication(run.id));}catch(e){setNotice(e instanceof Error?e.message:'暂停失败');}}}/></div>}
  </main>;
}
