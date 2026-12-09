import { useState } from 'react';
import { newProfileRecord, ProfileRecord, ProfileRecords, recordFields, RecordKind, recordTitles } from './profile-records';

export function ProfileRecordEditor({ records, onChange }: { records: ProfileRecords; onChange: (kind: RecordKind, rows: ProfileRecord[]) => void }) {
  const [removed, setRemoved] = useState<{ kind: RecordKind; row: ProfileRecord; index: number } | null>(null);
  return <div className="profile-records">
    <p className="record-hint">教育、实习和项目优先从上方简历草稿核对后导入；简历没有写的成绩、奖项和竞赛等可在这里补充。</p>
    {(Object.keys(recordFields) as RecordKind[]).map((kind, sectionIndex) => <details key={kind}>
      <summary><span>{String(sectionIndex + 3).padStart(2, '0')}</span>{recordTitles[kind]}<small>{records[kind].length} 条</small></summary>
      {kind === 'educations' && <p className="record-hint">将最高学历经历放在第一条，供现有填写器使用。成绩和排名按已知信息填写，缺失可留空。</p>}
      {records[kind].length === 0 && <p className="record-hint">暂无记录，可在简历解析后补充，也可手动添加。</p>}
      {records[kind].map((row, index) => <fieldset className="profile-record" key={row.id}>
        <legend>{recordTitles[kind]} {index + 1}{kind === 'educations' && index === 0 ? ' · 主要学历' : ''}</legend>
        <div className="record-actions">
          <button type="button" disabled={index === 0} onClick={() => { const next = [...records[kind]]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; onChange(kind, next); }}>上移</button>
          <button type="button" disabled={index === records[kind].length - 1} onClick={() => { const next = [...records[kind]]; [next[index + 1], next[index]] = [next[index], next[index + 1]]; onChange(kind, next); }}>下移</button>
          <button type="button" onClick={() => { setRemoved({ kind, row, index }); onChange(kind, records[kind].filter(r => r.id !== row.id)); }}>删除此条</button>
        </div>
        <div className="profile-fields">{Object.entries(recordFields[kind]).map(([key, label]) => {
          const props = { value: row[key] ?? '', onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(kind, records[kind].map(r => r.id === row.id ? { ...r, [key]: e.target.value } : r)) };
          const multiline = ['description', 'achievements'].includes(key);
          return <label key={key} className={multiline ? 'record-wide' : ''}><span>{label}</span>{multiline ? <textarea rows={4} {...props} /> : <input {...props} placeholder={/Date$|^date$/.test(key) ? '例如：2026-06；结束时间也可填“至今”' : ''} />}</label>;
        })}</div>
      </fieldset>)}
      <button className="record-add" type="button" onClick={() => onChange(kind, [...records[kind], newProfileRecord(kind)])}>＋ 添加{recordTitles[kind]}</button>
    </details>)}
    {removed && <p className="record-hint" role="status">已删除一条{recordTitles[removed.kind]}。<button type="button" onClick={() => { const next = [...records[removed.kind]]; next.splice(removed.index, 0, removed.row); onChange(removed.kind, next); setRemoved(null); }}>撤销删除</button></p>}
  </div>;
}
