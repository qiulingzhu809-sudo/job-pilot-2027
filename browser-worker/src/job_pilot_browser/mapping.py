"""Local mapping snapshots; model can return references only, never selectors or values."""
import hashlib
import json
from collections import Counter
from uuid import uuid4
from .controls import fill_control, read_value
from .records import discover_sections

VERSION = 'mapping-v1'
SOURCES = {
    'personal.name':'姓名', 'personal.gender':'性别', 'personal.birthDate':'出生日期',
    'personal.nationality':'国籍', 'personal.nativePlace':'籍贯', 'personal.ethnicity':'民族', 'personal.politicalStatus':'政治面貌',
    'contact.phone':'手机号', 'contact.email':'邮箱', 'contact.currentCity':'现居城市',
    'education.school':'学校', 'education.major':'专业', 'education.educationLevel':'最高学历',
    'preference.targetRoles':'目标岗位', 'preference.preferredCities':'意向城市',
    'introduction.selfEvaluation':'自我评价', 'introduction.selfDescription':'自我描述',
}

def source_value(profile, path):
    section, field = path.split('.')
    data = profile.get(section, {})
    value = data.get(field) if isinstance(data, dict) else None
    return value.strip() if isinstance(value, str) else ''

async def describe(control):
    return await control.evaluate(r'''el => {
      const labels=Array.from(el.labels || []).map(l=>{const c=l.cloneNode(true);c.querySelectorAll('input,textarea,select,button').forEach(n=>n.remove());return c.textContent.trim()});
      const labelled=(el.getAttribute('aria-labelledby')||'').split(/\s+/).map(id=>el.ownerDocument.getElementById(id)?.textContent || '').join(' ').trim();
      const field=el.closest('[class^="apply-field-"],.atsx-form-item,.form-item');
      const title=field?.querySelector('[class^="title-"],.atsx-form-item-label,[class^="form-item__text"]')?.textContent;
      const label=(el.getAttribute('aria-label') || labelled || labels.join(' ') || title || el.placeholder || '').trim().slice(0,150);
      const section=el.closest('fieldset,section,[role="region"]')?.querySelector('legend,h2,h3')?.textContent?.trim().slice(0,100)||'';
      return {label, section, type:el.type || el.getAttribute('role') || el.tagName.toLowerCase(), name:el.name||'', domId:el.id||'', placeholder:el.placeholder||'',
        options:el.tagName==='SELECT'?Array.from(el.options).slice(0,60).map(o=>o.textContent.trim().slice(0,80)):[]};
    }''')

async def scan(page, profile, *, include_existing=False):
    from .main import LoginRequired
    for frame in page.frames:
        for marker in await frame.get_by_text('请先登录', exact=True).all():
            if await marker.is_visible(): raise LoginRequired()
        for dialog in await frame.get_by_role('dialog').all():
            if await dialog.is_visible():
                text = await dialog.inner_text()
                if any(s in text for s in ['验证码','密码登录','手机号登录','扫码登录']): raise LoginRequired()
    sections = await discover_sections(page)
    sources = [{'path': path, 'label': label, 'preview': source_value(profile, path)} for path, label in SOURCES.items() if source_value(profile, path) and not (path.startswith('education.') and any(s.kind == 'educations' for s in sections))]
    token = str(uuid4())
    targets, fields, shapes = {}, [], []
    for frame_index, frame in enumerate(page.frames):
        for index, control in enumerate(await frame.locator('input,textarea,select').all()):
            if len(fields) >= 80: break
            if not await control.is_visible() or not await control.is_enabled(): continue
            info = await describe(control)
            if info['type'] in ('hidden','file','password','submit','button','checkbox','radio') or not info['label']: continue
            if any(word in info['label'] for word in ['验证码','密码','证件','身份证','护照','紧急联系人','详细地址','同意','授权']): continue
            inside_record = False
            for section in sections:
                if section.frame != frame: continue
                if await control.evaluate('(el, root)=>root.contains(el)', await section.root.element_handle()):
                    inside_record = True; break
            if inside_record: continue
            shape = {'frame':frame_index, 'url':frame.url, 'index':index, **info}
            shapes.append(shape)
            value = await read_value(control)
            if value and not (info['type'] == 'select-one' and value in ['请选择','选择','Please select']) and not include_existing: continue
            field_id = f'f{frame_index}-{index}'
            targets[field_id] = (control, frame, info)
            fields.append({'id':field_id, **{k:info[k] for k in ['label','section','type','options']}, **({'value':value} if include_existing else {})})
    fingerprint = hashlib.sha256(json.dumps({'version':VERSION,'url':page.url,'shapes':shapes}, ensure_ascii=False, sort_keys=True).encode()).hexdigest()
    counts = Counter((f['label'],f['section'],f['type']) for f in fields)
    fields = [f for f in fields if counts[(f['label'],f['section'],f['type'])] == 1]
    targets = {f['id']:targets[f['id']] for f in fields}
    public = {'token':token,'version':VERSION,'fingerprint':fingerprint,'url':page.url,'fields':fields,'sources':sources}
    return public, targets

async def apply_snapshot(page, profile, snapshot, targets, mappings):
    if page.url != snapshot['url']: raise ValueError('页面已跳转，请重新扫描')
    if not isinstance(mappings, list) or not 1 <= len(mappings) <= 80: raise ValueError('映射数量无效')
    allowed = {s['path'] for s in snapshot['sources']}
    seen = set()
    # Validate the entire plan before the first write.
    for item in mappings:
        if not isinstance(item, dict) or set(item) != {'fieldId','sourcePath'}: raise ValueError('映射只能包含字段引用')
        if item['fieldId'] not in targets or item['fieldId'] in seen or item['sourcePath'] not in allowed: raise ValueError('无效或重复字段引用')
        seen.add(item['fieldId'])
    for item in mappings:
        control, _, info = targets[item['fieldId']]
        if await control.count() != 1 or await describe(control) != info: raise ValueError('字段结构已变化，请重新扫描')
    results = []
    for item in mappings:
        control, frame, _ = targets[item['fieldId']]
        value = source_value(profile, item['sourcePath'])
        result = await fill_control(control, value, label=targets[item['fieldId']][2]['label'], scope=frame)
        results.append({'fieldId':item['fieldId'], 'sourcePath':item['sourcePath'], **result.as_dict()})
    return results
