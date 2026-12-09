// Exercise the actual TypeScript modules without adding a test-runner dependency.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');
const storage = new Map();
const cache = new Map();
function load(name) {
  const filename = path.resolve(__dirname, '../app', name + '.ts');
  if (cache.has(filename)) return cache.get(filename);
  const compiledModule = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const context = { module: compiledModule, exports: compiledModule.exports, require: dependency => load(dependency), crypto: globalThis.crypto,
    window: { localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) } } };
  vm.runInNewContext(code, context, { filename });
  cache.set(filename, compiledModule.exports);
  return compiledModule.exports;
}
const p = load('application-profile');
const r = load('profile-records');
const plain = x => JSON.parse(JSON.stringify(x));
const old = { personal: { name: '测试用户' }, contact: { phone: '00000000000' }, education: { school: '测试大学', major: '软件工程', gpa: '3.5' } };
storage.set(p.applicationProfileStorageKey, JSON.stringify(old));
const migrated = p.loadApplicationProfile();
assert.equal(migrated.educations.length, 1);
assert.equal(migrated.educations[0].school, old.education.school);
assert.equal(migrated.contact.phone, old.contact.phone);
const saved = p.saveApplicationProfile(migrated);
assert.equal(storage.get(p.applicationProfileStorageKey + '.before-v2'), JSON.stringify(old));
assert.deepEqual(plain(p.loadApplicationProfile()), plain(saved));
const profile = p.importApplicationProfile({ ...saved, educations: [{ ...saved.educations[0], school: '新大学' }, { ...r.newProfileRecord('educations'), school: '另一所大学' }], awards: [{ ...r.newProfileRecord('awards'), name: '奖项甲' }, { ...r.newProfileRecord('awards'), name: '奖项乙' }], competitions: [{ ...r.newProfileRecord('competitions'), name: '竞赛甲', result: '一等奖' }], introduction: { selfEvaluation: '评价', selfDescription: '描述' } });
assert.equal(profile.education.school, '新大学');
assert.equal(profile.educations.length, 2);
assert.equal(profile.awards.length, 2);
assert.equal(profile.competitions[0].result, '一等奖');
assert.deepEqual(plain(p.importApplicationProfile(JSON.parse(JSON.stringify(profile)))), plain(profile));
assert.equal(p.profileCompleteness(profile).percent, p.profileCompleteness({ ...profile, awards: [], competitions: [], introduction: { selfEvaluation: '', selfDescription: '' } }).percent);
for (const bad of [[], { awards: null }, { education: 'invalid' }, { awards: [{ name: 123 }] }, { schemaVersion: 99 }]) assert.throws(() => p.importApplicationProfile(bad));
const duplicate = p.importApplicationProfile({ awards: [{ id: 'same', name: '甲' }, { id: 'same', name: '乙' }] });
assert.notEqual(duplicate.awards[0].id, duplicate.awards[1].id);
const deleted = p.saveApplicationProfile({ ...profile, educations: [], education: { ...p.emptyApplicationProfile.education } });
assert.equal(p.loadApplicationProfile().educations.length, 0);
assert.equal(deleted.education.school, '');
console.log('PASS: legacy migration/backup, save/reload, multi-entry export/import, optional fields, invalid imports, stable IDs, education deletion');
