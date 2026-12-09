import { useEffect, useState } from 'react';
import { ApplicationRun, MappingScan, scanApplicationMapping, applyApplicationMapping } from './application-runner';

type Mapping = {fieldId:string;sourcePath:string;reason?:string};
const cacheKey = 'job-pilot.mapping-cache.v1';
function readCache(): Record<string, Mapping[]> {
  try { return JSON.parse(localStorage.getItem(cacheKey) || '{}'); } catch { return {}; }
}
export function ApplicationMappingReview({run,onRun}:{run:ApplicationRun;onRun:(run:ApplicationRun)=>void}) {
  const [scan,setScan] = useState<MappingScan|null>(null);
  const [mappings,setMappings] = useState<Record<string,string>>({});
  const [checked,setChecked] = useState<Record<string,boolean>>({});
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState('');
  const [usage,setUsage] = useState<number|null>(null);
  const [service,setService] = useState({enabled:false,host:'',model:''});
  useEffect(()=>{fetch('/api/application-mapping').then(r=>r.json() as Promise<typeof service>).then(setService).catch(()=>{});},[]);
  async function inspect() {
    setBusy(true); setScan(null); setChecked({}); setMappings({}); setUsage(null);
    try {
      const current = await scanApplicationMapping(run.id);
      const cached = readCache()[`${current.version}:${current.fingerprint}`] || [];
      const valid = cached.filter(m=>current.fields.some(f=>f.id===m.fieldId)&&current.sources.some(s=>s.path===m.sourcePath));
      setScan(current);setMappings(Object.fromEntries(valid.map(m=>[m.fieldId,m.sourcePath])));
      setNotice(valid.length ? `复用了${valid.length}个已验证映射，本次没有调用模型；请勾选确认` : `发现${current.fields.length}个可核对的空字段，可手动对应或请求模型建议`);
    } catch(e) { setNotice(e instanceof Error?e.message:'扫描失败'); }
    finally {setBusy(false);}
  }
  async function suggest() {
    if(!scan)return;
    setBusy(true);setUsage(null);
    try {
      const remaining = scan.fields.filter(f=>!mappings[f.id]);
      if(!remaining.length){setNotice('所有字段已有映射建议，无需模型请求');return;}
      const response = await fetch('/api/application-mapping',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({fields:remaining,sources:scan.sources.map(({path,label})=>({path,label}))})});
      const data = await response.json() as {error?:string;mappings:Mapping[];usage?:{total_tokens?:number}};
      if(!response.ok)throw Error(data.error||'请求失败');
      setMappings(current=>({...current,...Object.fromEntries(data.mappings.map(m=>[m.fieldId,m.sourcePath]))}));
      setChecked({});setUsage(data.usage?.total_tokens??null);setNotice('模型建议已返回，尚未填写；请核对对应关系和实际值，再勾选采用');
    }catch(e){setNotice(e instanceof Error?e.message:'模型请求失败');}finally{setBusy(false);}
  }
  async function apply() {
    if(!scan)return;
    setBusy(true);
    try {
      const chosen = scan.fields.filter(f=>checked[f.id]&&mappings[f.id]).map(f=>({fieldId:f.id,sourcePath:mappings[f.id]}));
      const result = await applyApplicationMapping(run.id,scan.token,chosen);
      onRun(result.run);
      const verified = result.results.filter(r=>['filled','same'].includes(r.status)).map(({fieldId,sourcePath})=>({fieldId,sourcePath}));
      const cache = readCache();const key = `${scan.version}:${scan.fingerprint}`;
      const combined = new Map([...(cache[key]||[]),...verified].map(m=>[m.fieldId,m]));
      delete cache[key];cache[key]=[...combined.values()];
      try { localStorage.setItem(cacheKey,JSON.stringify(Object.fromEntries(Object.entries(cache).slice(-20)))); }
      catch {setNotice('填写已完成，但映射缓存保存失败；请查看逐字段结果');setScan(null);return;}
      setNotice(`已执行${result.results.length}项，其中${verified.length}项回读通过并记住映射；请查看逐字段结果`);setScan(null);setChecked({});
    }catch(e){setScan(null);setNotice(e instanceof Error?e.message:'执行失败，请重新扫描');}finally{setBusy(false);}
  }
  const available = ['review','ready','waiting_user'].includes(run.status);
  return <section className="resume-review" aria-label="未匹配字段处理"><h3>处理未匹配字段</h3>
    <p className="record-hint">扫描空白字段，核对它对应哪项已保存资料。已有内容、重复经历、证件和验证码不进入此流程。</p>
    <button disabled={!available||busy} onClick={inspect}>扫描空白字段 / 复用映射</button>
    {service.enabled ? <><p className="record-hint">模型服务：{service.host} / {service.model}。仅发送字段名称、类型、选项和资料字段名称，不发送下方个人资料值。</p><button disabled={!scan||busy||!scan.fields.length} onClick={suggest}>发送字段描述并生成映射建议</button></> : <p className="record-hint">模型尚未配置；可以手动选择对应关系，填写核对成功后同样会记住映射。</p>}
    {usage!==null&&<p>本次模型用量：{usage} tokens（服务返回）</p>}
    <p role="status" className="record-hint">{busy?'处理中… ':''}{notice}</p>
    {scan&&<p className="record-hint">本次填写页面：{scan.url}</p>}
    {scan?.fields.map(f=><fieldset className="resume-suggestion" key={f.id}><legend>{f.section?f.section+' · ':''}{f.label}</legend><label><input type="checkbox" disabled={!available||busy||!mappings[f.id]} checked={!!checked[f.id]} onChange={e=>setChecked({...checked,[f.id]:e.target.checked})}/>确认填写此字段</label><select aria-label={`对应资料 ${f.label}`} disabled={!available||busy} value={mappings[f.id]||''} onChange={e=>{setMappings({...mappings,[f.id]:e.target.value});setChecked({...checked,[f.id]:false});}}><option value="">暂不填写</option>{scan.sources.map(s=><option key={s.path} value={s.path}>{s.label}</option>)}</select>{mappings[f.id]&&<p className="record-hint">拟填入：{scan.sources.find(s=>s.path===mappings[f.id])?.preview}</p>}</fieldset>)}
    {scan&&<button disabled={!available||busy||!scan.fields.some(f=>checked[f.id]&&mappings[f.id])} onClick={apply}>确认执行所选映射</button>}
  </section>;
}
