import { useEffect, useRef, useState } from 'react';
import { ApplicationProfile, ProfileSection } from './application-profile';
import { RecordKind, recordFields, recordTitles } from './profile-records';
import { extractPdfText } from './pdf-text';
import { mergeSuggestions, parseLocal, parserVersion, ResumeDraft, validateSuggestions } from './resume-parser';
import { loadResumeFile, readResumeCache, ResumeMetadata, writeResumeCache } from './resume-vault';

async function hash(data: ArrayBuffer) { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data))).map(x => x.toString(16).padStart(2, '0')).join(''); }
export function ResumeReview({ profile, resume, onApply }: { profile: ApplicationProfile; resume: ResumeMetadata | null; onApply: (next: ApplicationProfile) => void }) {
  const [text, setText] = useState('');
  const [draft, setDraft] = useState<ResumeDraft | null>(null);
  const [selected, setSelected] = useState<Record<number, boolean>>({});
  const [targets, setTargets] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [service, setService] = useState<{ enabled: boolean; host: string; model: string }>({ enabled: false, host: '', model: '' });
  const revision = useRef(0);
  const resumeUpdatedAt = resume?.updatedAt;
  function show(result: ResumeDraft) { setDraft(result); setText(result.text); setSelected({}); setTargets({}); }
  useEffect(() => { fetch('/api/resume/parse').then(r => r.json() as Promise<typeof service>).then(setService).catch(() => {}); }, []);
  useEffect(() => {
    let active = true;
    const version = ++revision.current;
    if (!resumeUpdatedAt) return;
    async function extract() {
      setBusy(true); setNotice('正在本机读取PDF，未调用模型'); setDraft(null); setText(''); setSelected({}); setTargets({});
      try {
        const file = await loadResumeFile();
        if (!file) throw new Error('没有已保存的PDF');
        const key = `${parserVersion}:pdf:${await hash(await file.arrayBuffer())}`;
        const cached = await readResumeCache<ResumeDraft>(key);
        const source = cached?.text ?? await extractPdfText(file);
        const result = cached ?? { text: source, suggestions: parseLocal(source), method: '本地规则识别', cacheKey: key };
        if (!cached) await writeResumeCache(key, result);
        if (active && version === revision.current) { show(result); setNotice(cached ? '已复用本地解析缓存，请核对草稿' : '本地识别完成。复杂经历可能仅提取为原文，请编辑或使用模型解析。'); }
      } catch (error) { if (active) setNotice(error instanceof Error ? error.message : 'PDF读取失败'); }
      finally { if (active) setBusy(false); }
    }
    void extract();
    return () => { active = false; };
  }, [resumeUpdatedAt]);
  async function modelParse() {
    const version = ++revision.current;
    setBusy(true);
    try {
      const key = `${parserVersion}:model:${service.host}:${service.model}:${await hash(new TextEncoder().encode(text).buffer)}`;
      const cached = await readResumeCache<ResumeDraft>(key);
      if (cached) { show(cached); setNotice('已复用模型解析缓存，本次未发起模型请求'); return; }
      const response = await fetch('/api/resume/parse', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) });
      const data = await response.json() as { error?: string; suggestions?: unknown; method: string };
      if (!response.ok) throw new Error(data.error || '解析失败');
      const result: ResumeDraft = { text, suggestions: validateSuggestions(data.suggestions, text), method: data.method, cacheKey: key };
      await writeResumeCache(key, result);
      if (version === revision.current) { show(result); setNotice('模型草稿已生成，请逐项核对后选择合并'); }
    } catch (e) { setNotice(e instanceof Error ? e.message : '解析失败'); }
    finally { setBusy(false); }
  }
  const groups = [...new Set(draft?.suggestions.filter(i => Object.hasOwn(recordFields, i.section)).map(i => `${i.section}:${i.entry}`))];
  return <section className="resume-review" aria-label="简历识别与核对">
    <h3>简历识别与核对</h3><p className="record-hint">上传或更换PDF后自动进行本地识别。选择要采用的字段，再合并到资料库；已有信息默认保留。</p>
    <details><summary>查看或粘贴简历文字</summary><textarea aria-label="简历原文" rows={10} value={text} disabled={busy} onChange={e => { setText(e.target.value); setDraft(null); setSelected({}); }} /></details>
    <button type="button" disabled={busy || !text.trim()} onClick={() => { show({ text, suggestions: parseLocal(text), method: '本地规则识别' }); setNotice('本地草稿已生成，请核对'); }}>本地识别文字</button>
    {service.enabled ? <><p className="record-hint">模型解析会将上面的简历文字发送到 {service.host}（{service.model}）。相同内容优先使用本地缓存。</p><button type="button" disabled={busy || text.length < 30} onClick={modelParse}>发送给上述模型并解析</button></> : <p className="record-hint">模型服务尚未配置，当前可用本地识别；复杂多段经历需手动核对和补充。</p>}
    <p role="status" className="record-hint">{busy ? '处理中… ' : ''}{notice}</p>
    {draft && <><p>识别方式：{draft.method} · {draft.suggestions.length} 个候选字段</p>
      {groups.map(key => { const kind = key.split(':')[0] as RecordKind; return <label className="resume-target" key={key}>{recordTitles[kind]}第 {Number(key.split(':')[1]) + 1} 条合并到<select value={targets[key] || ''} onChange={e => { setTargets({ ...targets, [key]: e.target.value }); setSelected({}); }}><option value="">新增一条（请检查是否重复）</option>{profile[kind].map((r, i) => <option key={r.id} value={r.id}>已有第{i + 1}条：{r.school || r.company || r.name || '未命名'}</option>)}</select></label>; })}
      {draft.suggestions.map((item, index) => {
        const list = Object.hasOwn(recordFields, item.section);
        const old = list ? profile[item.section as RecordKind].find(r => r.id === targets[`${item.section}:${item.entry}`])?.[item.field] : (profile[item.section as ProfileSection] as Record<string, string>)[item.field];
        const scalarLabels: Record<string, string> = { name: '姓名', email: '邮箱', phone: '手机号', gender: '性别', birthDate: '出生日期', selfEvaluation: '自我评价', selfDescription: '自我描述', nativePlace: '籍贯', nationality: '国籍', targetRoles: '目标岗位', preferredCities: '意向城市', politicalStatus: '政治面貌', idNumber: '证件号码' };
        const label = list ? (recordFields[item.section as RecordKind] as Record<string, string>)[item.field] : scalarLabels[item.field] || item.field;
        return <fieldset className="resume-suggestion" key={`${item.section}:${item.entry}:${item.field}`}><label><input type="checkbox" checked={Boolean(selected[index])} onChange={e => setSelected({ ...selected, [index]: e.target.checked })} />采用 {list ? `${recordTitles[item.section as RecordKind]} ${(item.entry ?? 0) + 1} · ` : ''}{label || item.field}</label>
          {old && <p className="record-hint">已有值：{old}。选择采用将替换此字段。</p>}
          <textarea aria-label={`候选字段 ${index + 1}`} rows={2} value={item.value} onChange={e => setDraft({ ...draft, suggestions: draft.suggestions.map((s, i) => i === index ? { ...s, value: e.target.value } : s) })} />
          <details><summary>原文依据</summary><blockquote>{item.evidence}</blockquote></details>
        </fieldset>;
      })}
      {draft.suggestions.length === 0 && <p>未识别到明确字段，请检查文字，使用模型解析或到下方资料库补充。</p>}
      <button type="button" disabled={busy || !Object.values(selected).some(Boolean)} onClick={() => { onApply(mergeSuggestions(profile, draft.suggestions.filter((_, i) => selected[i]), targets)); setDraft(null); setSelected({}); setNotice('已合并所选字段并保存；其他字段保持原值'); }}>确认合并所选字段</button>
    </>}
  </section>;
}
