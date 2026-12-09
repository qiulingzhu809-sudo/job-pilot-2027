export const recordFields = {
  educations: { school: '学校', college: '学院', major: '专业', educationLevel: '学历', degree: '学位', studyType: '学习形式', enrollmentDate: '入学时间', graduationDate: '毕业时间', gpa: 'GPA', ranking: '排名' },
  internships: { company: '公司名称', role: '职位', department: '部门', startDate: '开始时间', endDate: '结束时间', description: '工作内容' },
  projects: { name: '项目名称', role: '担任角色', startDate: '开始时间', endDate: '结束时间', technologies: '技术栈', description: '项目描述', achievements: '个人贡献与成果', url: '项目链接' },
  awards: { name: '奖项名称', level: '奖项等级', issuer: '颁发机构', date: '获奖时间', description: '奖项说明' },
  certificates: { name: '证书名称', issuer: '颁发机构', date: '获得时间', expiryDate: '有效期至', number: '证书编号', description: '证书说明' },
  competitions: { name: '竞赛名称', level: '竞赛级别', role: '担任角色', startDate: '开始时间', endDate: '结束时间', result: '比赛结果', description: '参赛经历与个人贡献' },
} as const;
export type RecordKind = keyof typeof recordFields;
export type ProfileRecord = { id: string } & Record<string, string>;
export type ProfileRecords = { [K in RecordKind]: ProfileRecord[] };
export const recordTitles: Record<RecordKind, string> = { educations: '教育经历', internships: '实习经历', projects: '项目经历', awards: '获奖经历', certificates: '证书', competitions: '竞赛经历' };
export function newProfileRecord(kind: RecordKind): ProfileRecord {
  return { ...Object.fromEntries(Object.keys(recordFields[kind]).map(key => [key, ''])), id: crypto.randomUUID() };
}
export function normalizeRecords(kind: RecordKind, value: unknown): ProfileRecord[] {
  if (!Array.isArray(value)) throw new Error(`${recordTitles[kind]}必须是列表`);
  const ids = new Set<string>();
  return value.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error(`${recordTitles[kind]}条目格式不正确`);
    const result = newProfileRecord(kind);
    for (const key of Object.keys(result)) {
      if (item[key] !== undefined && typeof item[key] !== 'string') throw new Error(`${recordTitles[kind]}字段必须是文本`);
      if (typeof item[key] === 'string') result[key] = item[key];
    }
    if (!result.id || ids.has(result.id)) result.id = crypto.randomUUID();
    ids.add(result.id);
    return result;
  });
}
