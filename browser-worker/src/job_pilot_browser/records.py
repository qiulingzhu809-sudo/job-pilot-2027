"""Semantic repeated-section binding; unknown layouts remain explicit gaps."""
import json
import re
from dataclasses import dataclass
from playwright.async_api import Locator, Frame, Page
from .controls import FieldResult, fill_control, read_value

TITLES = {
    'educations': ['教育经历', '教育背景', '教育信息'],
    'internships': ['实习经历', '工作经历', '工作经验'],
    'projects': ['项目经历', '项目经验'],
    'awards': ['获奖经历', '获奖情况', '荣誉奖项', '获奖'],
    'certificates': ['证书', '专业证书', '资格证书'],
    'competitions': ['竞赛经历', '竞赛经验'],
}
FIELDS = {
    'educations': {'school':['学校','学校名称','毕业院校','请输入就读学校'], 'college':['学院','院系'], 'major':['专业','专业名称','请输入专业名称'], 'educationLevel':['学历'], 'degree':['学位'], 'studyType':['学习形式'], 'enrollmentDate':['入学时间','开始时间'], 'graduationDate':['毕业时间','结束时间'], 'gpa':['GPA','成绩'], 'ranking':['排名','专业排名']},
    'internships': {'company':['公司名称','实习单位','工作单位'], 'role':['职位','职位名称','岗位'], 'department':['部门'], 'startDate':['开始时间','起始时间'], 'endDate':['结束时间'], 'description':['工作内容','工作职责','工作描述']},
    'projects': {'name':['项目名称'], 'role':['担任角色','职责'], 'startDate':['开始时间','起始时间'], 'endDate':['结束时间'], 'technologies':['技术栈'], 'description':['项目描述','项目介绍'], 'achievements':['个人贡献与成果','个人贡献'], 'url':['项目链接']},
    'awards': {'name':['奖项名称','奖项'], 'level':['奖项等级','获奖等级'], 'issuer':['颁发机构','颁奖单位'], 'date':['获奖时间'], 'description':['奖项说明','获奖描述']},
    'certificates': {'name':['证书名称'], 'issuer':['颁发机构'], 'date':['获得时间','取得时间'], 'expiryDate':['有效期至'], 'number':['证书编号'], 'description':['证书说明']},
    'competitions': {'name':['竞赛名称','比赛名称'], 'level':['竞赛级别'], 'role':['担任角色'], 'startDate':['开始时间'], 'endDate':['结束时间'], 'result':['比赛结果','竞赛结果'], 'description':['参赛经历与个人贡献','竞赛描述']},
}
IDENTITIES = {'educations':'school','internships':'company','projects':'name','awards':'name','certificates':'name','competitions':'name'}
RECORD_SELECTOR = ':scope > fieldset, :scope > [role="group"], :scope > [data-resume-record]'


@dataclass
class Section:
    kind: str
    root: Locator
    frame: Frame
    record_selector: str = RECORD_SELECTOR
    platform: str = 'generic'


async def discover_sections(page: Page) -> list[Section]:
    sections = []
    for frame in page.frames:
        roots = frame.locator('section,fieldset,[role="region"],[data-resume-section]')
        descriptors = await roots.evaluate_all("""els => els.map((el,index) => {
          const heading=Array.from(el.children).find(n=>n.matches('legend,h2,h3,h4,[role="heading"]'));
          return {index,title:(el.getAttribute('aria-label') || heading?.textContent || '').trim()};
        })""")
        for item in descriptors:
            for kind, titles in TITLES.items():
                if item['title'] in titles:
                    root = roots.nth(item['index'])
                    if await root.is_visible(): sections.append(Section(kind, root, frame))
    from .platforms import platform_sections
    platform = await platform_sections(page)
    # Prefer a platform-specific layout only when the generic discovery found none for that kind.
    sections.extend(s for s in platform if not any(g.kind == s.kind for g in sections))
    return sections


async def controls(root: Locator, aliases: list[str]) -> list[Locator]:
    pattern = re.compile(r'^\s*[*＊]?\s*(?:' + '|'.join(re.escape(a) for a in aliases) + r')\s*[*＊]?\s*$')
    candidates = root.locator('input,textarea,select,[role="combobox"],[role="radiogroup"]').and_(root.get_by_label(pattern).or_(root.get_by_placeholder(pattern)))
    labels = root.locator('label')
    extra = await labels.evaluate_all("""(els, aliases) => els.flatMap((el,index) => {
      const clone=el.cloneNode(true);clone.querySelectorAll('input,textarea,select,button,[role="combobox"]').forEach(n=>n.remove());
      return aliases.includes(clone.textContent.replace(/[*＊]/g,'').trim()) ? [{index,target:el.htmlFor}] : [];
    })""", aliases)
    for item in extra:
        if item['target']:
            candidates = candidates.or_(root.locator('[id=' + json.dumps(item['target']) + ']'))
        else:
            candidates = candidates.or_(labels.nth(item['index']).locator('input,textarea,select,[role="combobox"],[role="radiogroup"]'))
    visible = [c for c in await candidates.all() if await c.is_visible()]
    if visible: return visible
    from .platforms import structural_controls
    return await structural_controls(root, aliases)


async def fill_records(page: Page, profile: dict, sections: list[Section], checkpoint=None) -> list[FieldResult]:
    report = []
    for kind, mapping in FIELDS.items():
        if checkpoint: await checkpoint(report)
        rows = profile.get(kind, [])
        if kind == 'educations' and kind not in profile and isinstance(profile.get('education'), dict):
            rows = [profile['education']]
        if not isinstance(rows, list):
            report.append(FieldResult(TITLES[kind][0], 'invalid_source', '经历资料必须为列表'))
            continue
        rows = [r for r in rows if isinstance(r, dict) and any(isinstance(r.get(k), str) and r[k].strip() for k in mapping)]
        if not rows: continue
        matches = [s for s in sections if s.kind == kind]
        if len(matches) != 1:
            report.append(FieldResult(TITLES[kind][0], 'ambiguous' if matches else 'not_found', '未找到唯一经历区块；未写入'))
            continue
        section = matches[0]
        records = section.root.locator(section.record_selector)
        # Generic mode adds rows only through an explicit section-named button and a proven record container.
        buttons = section.root.get_by_role('button', name=re.compile(r'^(?:添加|新增)' + re.escape(TITLES[kind][0]) + r'$'))
        if await records.count() and await buttons.count() == 1:
            for _ in range(min(max(0, len(rows) - await records.count()), 20)):
                if checkpoint: await checkpoint(report)
                before = await records.count()
                if not await buttons.is_visible() or not await buttons.is_enabled(): break
                await buttons.click(timeout=2500)
                try:
                    await records.nth(before).wait_for(state='visible', timeout=2500)
                except Exception: break
                if await records.count() != before + 1: break
        slots = [r for r in await records.all() if await r.is_visible()]
        if not slots:
            report.append(FieldResult(TITLES[kind][0], 'unsupported', '缺少明确的重复记录容器，请先展开或手动添加经历'))
            continue
        identity = IDENTITIES[kind]
        used = set()
        bindings = []
        blanks = []
        for slot in slots:
            inputs = await controls(slot, mapping[identity])
            if len(inputs) != 1:
                report.append(FieldResult(TITLES[kind][0], 'ambiguous', '条目缺少唯一身份字段，未绑定'))
                continue
            existing = await read_value(inputs[0])
            if not existing:
                # A record with any other manual value is not an empty slot.
                values = await slot.locator('input:not([type="hidden"]):not([type="button"]),textarea,select').evaluate_all("els=>els.filter(e=>!['checkbox','radio'].includes(e.type)).map(e=>e.value).filter(Boolean)")
                if values:
                    report.append(FieldResult(TITLES[kind][0], 'preserved', '未命名条目包含已有内容，保留不绑定'))
                else: blanks.append(slot)
                continue
            candidates = [i for i, row in enumerate(rows) if str(row.get(identity, '')).strip() == existing]
            # Same school/company can appear twice; use existing explicit facts to disambiguate.
            for discriminator in ('educationLevel', 'role', 'major', 'startDate', 'enrollmentDate'):
                if len(candidates) < 2: break
                if discriminator not in mapping: continue
                hints = await controls(slot, mapping[discriminator])
                if len(hints) != 1: continue
                hint = await read_value(hints[0])
                if hint and all(rows[i].get(discriminator) for i in candidates):
                    candidates = [i for i in candidates if str(rows[i][discriminator]).strip() == hint]
            if len(candidates) == 1 and candidates[0] not in used:
                used.add(candidates[0]); bindings.append((slot, candidates[0]))
            else:
                report.append(FieldResult(TITLES[kind][0], 'ambiguous', '已有条目身份不能唯一对应资料，保留原值'))
        # Explicit empty record slots follow profile order, after matching all existing identities.
        pending = [i for i in range(len(rows)) if i not in used]
        for slot, index in zip(blanks, pending):
            used.add(index); bindings.append((slot, index))
        for slot, index in bindings:
            row = rows[index]
            prefix = f'{TITLES[kind][0]}第{index + 1}条'
            for key, aliases in mapping.items():
                if checkpoint: await checkpoint(report)
                value = row.get(key, '')
                if not isinstance(value, str) or not value.strip(): continue
                candidates = await controls(slot, aliases)
                label = f'{prefix} · {aliases[0]}'
                if len(candidates) != 1:
                    report.append(FieldResult(label, 'ambiguous' if candidates else 'not_found', '未找到唯一条目内控件'))
                    continue
                report.append(await fill_control(candidates[0], value.strip(), label=label, scope=section.frame))
        for index in range(len(rows)):
            if index not in used:
                report.append(FieldResult(f'{TITLES[kind][0]}第{index + 1}条', 'not_found', '没有可绑定的空记录；请手动新增后继续'))
    return report
