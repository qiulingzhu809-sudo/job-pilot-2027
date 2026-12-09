import { ApplicationProfile, emptyApplicationProfile, importApplicationProfile, ProfileSection } from './application-profile';
import { newProfileRecord, recordFields, RecordKind } from './profile-records';

export const parserVersion = 'resume-v1';
export type Suggestion = { section: ProfileSection | RecordKind; field: string; value: string; evidence: string; entry?: number };
export type ResumeDraft = { text: string; suggestions: Suggestion[]; method: string; cacheKey?: string };
const scalarSections: ProfileSection[] = ['personal', 'contact', 'preference', 'introduction'];
export function validateSuggestions(value: unknown, text: string): Suggestion[] {
  if (!Array.isArray(value) || value.length > 500) throw new Error('解析结果格式错误');
  const seen = new Set<string>();
  return value.map(item => {
    if (!item || typeof item !== 'object') throw new Error('解析字段格式错误');
    const { section, field, value: content, evidence, entry } = item;
    const list = Object.hasOwn(recordFields, section);
    const allowed = list ? recordFields[section as RecordKind] : scalarSections.includes(section) ? emptyApplicationProfile[section as ProfileSection] : {};
    if (!Object.hasOwn(allowed, field) || typeof content !== 'string' || !content.trim() || content.length > 10000 || typeof evidence !== 'string' || !evidence.trim() || !text.includes(evidence)) throw new Error('解析字段无有效原文依据');
    if (list && (!Number.isInteger(entry) || entry < 0 || entry > 100)) throw new Error('经历编号格式错误');
    const key = `${section}:${list ? entry : ''}:${field}`;
    if (seen.has(key)) throw new Error('解析结果有重复字段');
    seen.add(key);
    return { section, field, value: content, evidence, ...(list ? { entry } : {}) };
  });
}

export function parseLocal(text: string): Suggestion[] {
  const result: Suggestion[] = [];
  const add = (section: Suggestion['section'], field: string, value: string, evidence = value, entry?: number) => result.push({ section, field, value, evidence, ...(entry === undefined ? {} : { entry }) });
  const email = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0];
  if (email) add('contact', 'email', email);
  const phone = text.match(/(?<!\d)1[3-9]\d{9}(?!\d)/)?.[0];
  if (phone) add('contact', 'phone', phone);
  const name = text.match(/姓名\s*[:：]\s*([^\s|｜]{2,20})/);
  if (name) add('personal', 'name', name[1], name[0]);
  const headings: Record<string, RecordKind | 'selfEvaluation' | 'selfDescription'> = { 教育经历: 'educations', 教育背景: 'educations', 实习经历: 'internships', 工作经历: 'internships', 项目经历: 'projects', 项目经验: 'projects', 获奖经历: 'awards', 荣誉奖项: 'awards', 获奖情况: 'awards', 专业证书: 'certificates', 证书: 'certificates', 竞赛经历: 'competitions', 竞赛经验: 'competitions', 自我评价: 'selfEvaluation', 自我描述: 'selfDescription' };
  const sections: Array<{ kind: typeof headings[string]; lines: string[] }> = [];
  let active: typeof sections[number] | undefined;
  for (const line of text.split('\n').map(s => s.trim()).filter(Boolean)) {
    const title = line.replace(/[\s:：]/g, '');
    if (headings[title]) { active = { kind: headings[title], lines: [] }; sections.push(active); }
    else if (/^(技能|个人信息|联系方式|求职意向|兴趣爱好|语言能力)[：:]?$/.test(title)) active = undefined;
    else active?.lines.push(line);
  }
  const counts: Partial<Record<RecordKind, number>> = {};
  for (const block of sections) {
    if (!block.lines.length) continue;
    const content = block.lines.join('\n');
    if (block.kind === 'selfEvaluation' || block.kind === 'selfDescription') { add('introduction', block.kind, content); continue; }
    const kind = block.kind;
    if (kind === 'awards' || kind === 'certificates') {
      for (const line of block.lines) {
        const entry = counts[kind] ?? 0; counts[kind] = entry + 1;
        add(kind, 'name', line, line, entry);
      }
    } else {
      const entry = counts[kind] ?? 0; counts[kind] = entry + 1;
      if (kind === 'educations') {
        const school = content.match(/[\u4e00-\u9fffA-Za-z]+(?:大学|学院)/)?.[0];
        if (school) add(kind, 'school', school, school, entry);
        const level = content.match(/博士|硕士|本科|专科/)?.[0];
        if (level) add(kind, 'educationLevel', level, level, entry);
        const gpa = content.match(/GPA\s*[:：]?\s*([\d.]+(?:\s*\/\s*[\d.]+)?)/i);
        if (gpa) add(kind, 'gpa', gpa[1], gpa[0], entry);
      } else {
        add(kind, 'description', content, content, entry);
      }
    }
  }
  return result;
}

// Existing values remain authoritative. Explicit replacement/append selections live in the review UI.
export function mergeSuggestions(profile: ApplicationProfile, selected: Suggestion[], targets: Record<string, string> = {}): ApplicationProfile {
  const next = structuredClone(profile);
  const entries = new Map<string, string>();
  for (const item of selected) {
    if (Object.hasOwn(recordFields, item.section)) {
      const kind = item.section as RecordKind;
      const key = `${kind}:${item.entry}`;
      let id = entries.get(key);
      if (!id) {
        id = targets[key];
        if (!id || !next[kind].some(r => r.id === id)) { const row = newProfileRecord(kind); next[kind].push(row); id = row.id; }
        entries.set(key, id);
      }
      next[kind].find(row => row.id === id)![item.field] = item.value;
    } else {
      (next[item.section as ProfileSection] as Record<string, string>)[item.field] = item.value;
    }
  }
  next.education = { ...emptyApplicationProfile.education, ...next.educations[0] };
  return importApplicationProfile(next);
}
