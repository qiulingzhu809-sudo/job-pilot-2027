import { normalizeRecords, ProfileRecords, recordFields, RecordKind } from './profile-records';

export type ApplicationProfile = ProfileRecords & {
  schemaVersion: 2;
  introduction: { selfEvaluation: string; selfDescription: string };
  personal: { name: string; gender: string; birthDate: string; nationality: string; nativePlace: string; ethnicity: string; politicalStatus: string; heightCm: string; weightKg: string; idType: string; idNumber: string; householdType: string };
  contact: { phoneCountryCode: string; phone: string; email: string; currentCity: string; address: string; emergencyContact: string; emergencyPhone: string };
  education: { school: string; college: string; major: string; degree: string; educationLevel: string; studyType: string; enrollmentDate: string; graduationDate: string; gpa: string; ranking: string };
  preference: { graduationYear: string; targetRoles: string; preferredCities: string; acceptsRelocation: string; acceptsOverseas: string; earliestStartDate: string; expectedSalary: string };
  attachments: { resumeName: string; portraitName: string; transcriptName: string; portfolioUrl: string };
  updatedAt: string;
};

export type ProfileSection = 'personal' | 'contact' | 'education' | 'preference' | 'attachments' | 'introduction';

export const emptyApplicationProfile: ApplicationProfile = {
  schemaVersion: 2,
  educations: [], internships: [], projects: [], awards: [], certificates: [], competitions: [],
  introduction: { selfEvaluation: '', selfDescription: '' },
  personal: { name: '', gender: '', birthDate: '', nationality: '中国', nativePlace: '', ethnicity: '', politicalStatus: '', heightCm: '', weightKg: '', idType: '身份证', idNumber: '', householdType: '' },
  contact: { phoneCountryCode: '+86', phone: '', email: '', currentCity: '', address: '', emergencyContact: '', emergencyPhone: '' },
  education: { school: '', college: '', major: '', degree: '', educationLevel: '', studyType: '全日制', enrollmentDate: '', graduationDate: '', gpa: '', ranking: '' },
  preference: { graduationYear: '2027', targetRoles: '', preferredCities: '', acceptsRelocation: '', acceptsOverseas: '', earliestStartDate: '', expectedSalary: '' },
  attachments: { resumeName: '', portraitName: '', transcriptName: '', portfolioUrl: '' },
  updatedAt: '',
};

export const applicationProfileStorageKey = 'job-pilot.application-profile.v1';
const requiredPaths: Array<[ProfileSection, string]> = [
  ['personal', 'name'], ['personal', 'gender'], ['personal', 'birthDate'], ['personal', 'nationality'],
  ['contact', 'phone'], ['contact', 'email'], ['contact', 'currentCity'], ['education', 'school'],
  ['education', 'major'], ['education', 'educationLevel'], ['education', 'studyType'],
  ['education', 'graduationDate'], ['preference', 'graduationYear'], ['preference', 'targetRoles'],
  ['preference', 'preferredCities'],
];

function mergeProfile(value: Partial<ApplicationProfile>): ApplicationProfile {
  if (value.schemaVersion !== undefined && value.schemaVersion !== 2) throw new Error('不支持此资料版本');
  for (const section of ['personal', 'contact', 'education', 'preference', 'attachments', 'introduction'] as const) {
    const input = value[section];
    if (input !== undefined && (!input || typeof input !== 'object' || Array.isArray(input))) throw new Error('资料分区格式不正确');
    if (input && Object.values(input).some(v => typeof v !== 'string')) throw new Error('资料字段必须是文本');
  }
  const records = Object.fromEntries((Object.keys(recordFields) as RecordKind[]).map(kind => [kind, normalizeRecords(kind, value[kind] === undefined ? [] : value[kind])])) as ProfileRecords;
  if (value.educations === undefined && value.education && Object.values(value.education).some(v => typeof v === 'string' && v.trim())) {
    records.educations = normalizeRecords('educations', [{ ...value.education, id: 'legacy-education' }]);
  }
  return {
    ...records, schemaVersion: 2,
    introduction: { ...emptyApplicationProfile.introduction, ...value.introduction },
    personal: { ...emptyApplicationProfile.personal, ...value.personal },
    contact: { ...emptyApplicationProfile.contact, ...value.contact },
    education: { ...emptyApplicationProfile.education, ...value.education, ...records.educations[0] },
    preference: { ...emptyApplicationProfile.preference, ...value.preference },
    attachments: { ...emptyApplicationProfile.attachments, ...value.attachments },
    updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : '',
  };
}

export function loadApplicationProfile(): ApplicationProfile {
  if (typeof window === 'undefined') return emptyApplicationProfile;
  try {
    const saved = window.localStorage.getItem(applicationProfileStorageKey);
    return saved ? mergeProfile(JSON.parse(saved) as Partial<ApplicationProfile>) : emptyApplicationProfile;
  } catch { return emptyApplicationProfile; }
}

export function saveApplicationProfile(profile: ApplicationProfile): ApplicationProfile {
  const next = { ...mergeProfile(profile), updatedAt: new Date().toISOString() };
  const previous = window.localStorage.getItem(applicationProfileStorageKey);
  const backupKey = `${applicationProfileStorageKey}.before-v2`;
  if (previous && !window.localStorage.getItem(backupKey)) {
    const parsed = JSON.parse(previous);
    if (parsed.schemaVersion === undefined) window.localStorage.setItem(backupKey, previous);
  }
  window.localStorage.setItem(applicationProfileStorageKey, JSON.stringify(next));
  return next;
}

export function importApplicationProfile(value: unknown): ApplicationProfile {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('资料文件格式不正确');
  return mergeProfile(value as Partial<ApplicationProfile>);
}

export function profileCompleteness(profile: ApplicationProfile) {
  const completed = requiredPaths.filter(([section, field]) => (profile[section] as Record<string, string>)[field]?.trim()).length;
  return { completed, total: requiredPaths.length, percent: Math.round((completed / requiredPaths.length) * 100) };
}
