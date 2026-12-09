import type { ApplicationRun } from './application-runner';
import { ApplicationMappingReview } from './application-mapping-review';
import { ApplicationSession } from './application-session';
const labels: Record<string, string> = { filled:'已填并核对', same:'原值相同', preserved:'保留原值', source_missing:'缺少资料', ambiguous:'存在歧义', not_found:'未定位', unsupported:'暂不支持', option_missing:'无精确选项', unverified:'无法核实选择', mismatch:'回读不一致', validation_error:'格式未通过', invalid_source:'资料格式不适用', failed:'操作失败' };
export function ApplicationFieldReport({ run, onPause, onRun }: { run: ApplicationRun | null; onPause: () => void; onRun:(run:ApplicationRun)=>void }) {
  if (!run) return null;
  return <div className="field-report">
    <ApplicationSession run={run} onProfile={()=>window.dispatchEvent(new Event('job-pilot-profile-updated'))} />
    {run.platform?.name && <p>识别模式：{run.platform.name} · {run.platform.reason}</p>}
    {run.status === 'running' && <button type="button" onClick={onPause}>暂停填写</button>}
    {!!run.field_results?.length && <details><summary>查看逐字段填写结果（{run.field_results.length}项）</summary><ul>{run.field_results.map((item, i) => <li key={i}><strong>{item.label}</strong> · {labels[item.status] || item.status}<small>{item.reason}</small></li>)}</ul></details>}
    <ApplicationMappingReview key={run.id} run={run} onRun={onRun} />
  </div>;
}
