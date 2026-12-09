import type { ApplicationProfile } from './application-profile';

export type ApplicationRun = {
  id: string;
  status: 'queued' | 'running' | 'waiting_user' | 'ready' | 'review' | 'unsupported' | 'failed' | 'closed';
  message: string;
  step: number;
  created_at: string;
  updated_at: string;
  result: string | null;
  resume_name: string | null;
  resume_ready: boolean;
  current_url?: string;
  company?: string;
  role?: string;
  field_results?: { label: string; status: string; reason: string }[];
  platform?: { name: string; version: string; reason: string; live_verified: boolean };
};

type JobTarget = { company: string; role: string; officialUrl: string };
export function readApplicationCorrections(id:string) {
  return harnessRequest<{url:string;fields:{id:string;label:string;value:string}[];sources:{path:string;label:string}[]}>(`/applications/${encodeURIComponent(id)}/corrections`,{method:'POST'});
}
export type MappingScan = { token:string; version:string; fingerprint:string; url:string; fields:{id:string;label:string;section:string;type:string;options:string[]}[]; sources:{path:string;label:string;preview:string}[] };
export function scanApplicationMapping(id:string) {
  return harnessRequest<MappingScan>(`/applications/${encodeURIComponent(id)}/mapping-scan`, {method:'POST'});
}
export function applyApplicationMapping(id:string, token:string, mappings:{fieldId:string;sourcePath:string}[]) {
  return harnessRequest<{results:{fieldId:string;sourcePath:string;label:string;status:string;reason:string}[];run:ApplicationRun}>(`/applications/${encodeURIComponent(id)}/mapping-apply`, {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({token,mappings})}, 120000);
}
const harnessUrl = process.env.NEXT_PUBLIC_BROWSER_HARNESS_URL ?? 'http://127.0.0.1:8765';

async function harnessRequest<T>(path: string, init?: RequestInit, timeout = 15000): Promise<T> {
  const response = await fetch(`${harnessUrl}${path}`, { ...init, signal: AbortSignal.timeout(timeout) });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { detail?: string } | null;
    throw new Error(body?.detail ?? `Browser Harness 请求失败（${response.status}）`);
  }
  return response.json() as Promise<T>;
}

export function startApplication(job: JobTarget, profile: ApplicationProfile, resume: File | null, openOnly = false) {
  const body = new FormData();
  body.set('payload', JSON.stringify({ job: { company: job.company, role: job.role, official_url: job.officialUrl }, profile: openOnly ? {} : profile, open_only: openOnly }));
  if (resume) body.set('resume', resume);
  return harnessRequest<ApplicationRun>('/applications', {
    method: 'POST',
    body,
  });
}

export function readApplication(id: string) {
  return harnessRequest<ApplicationRun>(`/applications/${encodeURIComponent(id)}`);
}

export function pauseApplication(id: string) {
  return harnessRequest<ApplicationRun>(`/applications/${encodeURIComponent(id)}/pause`, { method: 'POST' });
}

export function resumeApplication(id: string, profile: ApplicationProfile) {
  return harnessRequest<ApplicationRun>(`/applications/${encodeURIComponent(id)}/resume`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ profile }),
  });
}

export function uploadApplicationResume(id: string) {
  return harnessRequest<ApplicationRun>(`/applications/${encodeURIComponent(id)}/upload-resume`, { method: 'POST' });
}

export function closeApplication(id: string) {
  return harnessRequest<ApplicationRun>(`/applications/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
