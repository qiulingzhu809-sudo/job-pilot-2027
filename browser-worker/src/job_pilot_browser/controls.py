"""Shared deterministic controls. No model calls, uploads or submission actions."""
import re
import json
from dataclasses import asdict, dataclass
from typing import Any
from playwright.async_api import Locator, Page, TimeoutError as PlaywrightTimeoutError


@dataclass
class FieldResult:
    label: str
    status: str
    reason: str = ''

    def as_dict(self):
        return asdict(self)


async def read_value(control: Locator) -> str:
    return await control.evaluate("""el => {
      if (el.tagName === 'SELECT') return el.selectedOptions[0]?.textContent?.trim() || '';
      const root=el.closest('[class*="ant-select"], [class*="el-select"], [class*="sd-Select"]');
      const selected=root?.querySelector('.ant-select-selection-item, .el-select__selected-item, [class*="sd-Input-display-value"]');
      if (selected?.textContent?.trim()) return selected.textContent.trim();
      if ('value' in el) return String(el.value || '').trim();
      return (el.getAttribute('aria-valuetext') || el.textContent || '').trim();
    }""")


async def fill_control(control: Locator, value: str, *, label: str, scope=None) -> FieldResult:
    """The caller supplies one uniquely identified control; never use first-match fallback."""
    result = lambda status, reason='': FieldResult(label, status, reason)
    if not value.strip():
        return result('source_missing', '资料库未提供')
    try:
        if await control.count() != 1:
            return result('ambiguous', '匹配到多个控件，未写入')
        if not await control.is_visible() or not await control.is_enabled():
            return result('unsupported', '控件不可见或被禁用')
        info = await control.evaluate("""el => ({tag:el.tagName,type:el.type || '',role:el.getAttribute('role'),readonly:el.readOnly,
          popup:el.getAttribute('aria-haspopup'),expanded:el.getAttribute('aria-expanded'),
          custom:!!el.closest('[class*="ant-select"], [class*="el-select"], [class*="sd-Select"], [class*="phoenix-select"]')})""")
        if info['type'] in ('file', 'password', 'hidden', 'submit', 'button', 'checkbox', 'radio'):
            return result('unsupported', '该控件需要独立的选项或确认流程')
        if info['role'] == 'radiogroup':
            checked = control.locator('input[type="radio"]:checked, [role="radio"][aria-checked="true"]')
            target = control.get_by_role('radio', name=value, exact=True)
            if await target.count() != 1:
                return result('option_missing', '没有唯一单选项')
            if await checked.count():
                return result('same' if await target.is_checked() else 'preserved', '保留已有选择')
            await target.check(timeout=2500)
            return result('filled' if await target.is_checked() else 'mismatch', '单选项回读')
        existing = await read_value(control)
        # Native select values may differ from their visible option text.
        if existing == value or (info['tag'] == 'SELECT' and await control.input_value() == value):
            return result('same', '已有相同内容')
        if info['tag'] == 'SELECT':
            current = await control.evaluate("el => ({value:el.value,index:el.selectedIndex,text:el.selectedOptions[0]?.textContent?.trim() || ''})")
            if current['value'] and current['text'] not in ('请选择', '选择', 'Please select', '--请选择--'):
                return result('preserved', '保留网站已有内容')
            options = await control.locator('option').evaluate_all("els => els.map(e => ({value:e.value,text:e.textContent.trim(),disabled:e.disabled}))")
            matches = [o for o in options if not o['disabled'] and (o['text'] == value or o['value'] == value)]
            if len(matches) != 1:
                return result('ambiguous' if matches else 'option_missing', '未找到唯一精确选项')
            await control.select_option(value=matches[0]['value'])
        elif info['role'] == 'combobox' or info['custom'] or info['popup'] in ('listbox', 'tree'):
            if existing and existing not in ('请选择', 'Please select'):
                return result('preserved', '保留网站已有内容')
            if scope is None:
                return result('unsupported', '缺少选项搜索范围')
            await control.click(timeout=2500)
            if info['tag'] in ('INPUT', 'TEXTAREA') and not info['readonly']:
                await control.fill(value, timeout=2500)
            # Portal options are commonly mounted outside the field container.
            candidates = scope.locator('[role="option"], [role="treeitem"], .ant-select-item-option, .el-select-dropdown__item, [class*="sd-Menu-content-item"], [class*="phoenix-selectList__listItem"]')
            try:
                await candidates.filter(has_text=re.compile(r'^\s*' + re.escape(value) + r'\s*$')).first.wait_for(state='visible', timeout=2500)
            except PlaywrightTimeoutError:
                pass
            matches = []
            for option in await candidates.all():
                if await option.is_visible() and (await option.inner_text()).strip() == value and await option.get_attribute('aria-disabled') != 'true':
                    matches.append(option)
            if len(matches) != 1:
                # Revert only the search query introduced by this operation.
                if info['tag'] == 'INPUT' and not info['readonly']:
                    await control.fill(existing)
                await control.press('Escape')
                return result('ambiguous' if matches else 'option_missing', '没有唯一候选；已撤回搜索文字')
            await matches[0].click(timeout=2500)
            # A typed search query alone does not prove a selected option.
            if info['tag'] == 'INPUT' and not info['readonly']:
                selected = await control.evaluate("""el => {
                  const root=el.closest('[role="combobox"], [class*="ant-select"], [class*="el-select"], [class*="sd-Select"]') || el.parentElement;
                  return [el.getAttribute('aria-valuetext'), root?.querySelector('.ant-select-selection-item, .el-select__selected-item, [class*="sd-Input-display-value"]')?.textContent].filter(Boolean).map(s=>s.trim());
                }""")
                if value not in selected:
                    return result('unverified', '候选已点击，但没有可验证的选中值；搜索文字不算成功')
        else:
            if existing:
                return result('preserved', '保留网站已有内容')
            if info['tag'] not in ('INPUT', 'TEXTAREA') or info['readonly']:
                return result('unsupported', '只读日期或未知控件需要专用操作')
            if info['type'] == 'date' and not re.fullmatch(r'\d{4}-\d{2}-\d{2}', value):
                return result('invalid_source', '日期缺少明确年月日，不补造日期')
            if info['type'] == 'month' and not re.fullmatch(r'\d{4}-\d{2}', value):
                return result('invalid_source', '需要明确年月')
            await control.fill(value, timeout=2500)
            await control.press('Tab')
        if await read_value(control) != value and not (info['tag'] == 'SELECT' and await control.input_value() == value):
            return result('mismatch', '操作后回读不一致')
        validity = await control.evaluate("el => ({invalid:el.getAttribute('aria-invalid') === 'true' || ('validity' in el && !el.validity.valid)})")
        if validity['invalid']:
            return result('validation_error', '网站标记为无效或浏览器格式校验未通过')
        return result('filled', '页面回读一致；不代表网站已保存')
    except Exception as exc:
        return result('failed', f'控件操作异常：{type(exc).__name__}')


FIELD_MAP = [
    ('姓名', 'personal', 'name', ['姓名', '真实姓名']),
    ('手机号', 'contact', 'phone', ['手机号', '手机号码', '联系电话', '请输入手机号']),
    ('邮箱', 'contact', 'email', ['邮箱', '电子邮箱', '邮箱地址']),
    ('出生日期', 'personal', 'birthDate', ['出生日期', '出生日期 (年龄)']),
    ('现居城市', 'contact', 'currentCity', ['现居城市', '现居地', '当前居住城市']),
    ('意向工作城市', 'preference', 'preferredCities', ['意向工作城市', '意向城市']),
    ('学校', 'education', 'school', ['学校', '学校名称', '毕业院校', '请输入就读学校']),
    ('专业', 'education', 'major', ['专业', '专业名称', '请输入专业名称']),
    ('性别', 'personal', 'gender', ['性别']),
    ('最高学历', 'education', 'educationLevel', ['最高学历']),
]


async def fill_profile_controls(page: Page, profile: dict[str, Any], checkpoint=None) -> list[FieldResult]:
    from .records import discover_sections, fill_records
    sections = await discover_sections(page)
    report = []
    for label, section, field, aliases in FIELD_MAP:
        if checkpoint: await checkpoint(report)
        if section == 'education' and field in ('school', 'major') and any(s.kind == 'educations' for s in sections):
            continue  # These fields are bound per education record below.
        value = profile.get(section, {}).get(field, '') if isinstance(profile.get(section), dict) else ''
        if not isinstance(value, str) or not value.strip():
            report.append(FieldResult(label, 'source_missing', '资料库未提供'))
            continue
        found = []
        for frame in page.frames:
            # Union locators deduplicate one element with both a label and placeholder.
            locator = frame.locator('input,textarea,select,[role="combobox"],[role="radiogroup"]')
            names = re.compile(r'^\s*\*?\s*(?:' + '|'.join(re.escape(a) for a in aliases) + r')\s*\*?\s*$')
            labeled = frame.get_by_label(names)
            placeholders = frame.get_by_placeholder(names)
            candidates = locator.and_(labeled.or_(placeholders))
            # A wrapping label around a select can include every option in its name.
            labels = frame.locator('label')
            extra = await labels.evaluate_all("""(els, aliases) => els.flatMap((el,index) => {
              const clone=el.cloneNode(true);
              clone.querySelectorAll('input,textarea,select,button,[role="combobox"]').forEach(n=>n.remove());
              const text=clone.textContent.replace(/[*＊]/g,'').trim();
              return aliases.includes(text) ? [{index, target:el.htmlFor}] : [];
            })""", aliases)
            for label_info in extra:
                if label_info['target']:
                    candidates = candidates.or_(locator.and_(frame.locator('[id=' + json.dumps(label_info['target']) + ']')))
                else:
                    candidates = candidates.or_(labels.nth(label_info['index']).locator('input,textarea,select,[role="combobox"],[role="radiogroup"]'))
            for item in await candidates.all():
                if await item.is_visible():
                    found.append((item, frame))
        if len(found) != 1:
            if not found:
                from .platforms import structural_controls
                for frame in page.frames:
                    for item in await structural_controls(frame.locator('body'), aliases):
                        found.append((item, frame))
        if len(found) != 1:
            report.append(FieldResult(label, 'ambiguous' if found else 'not_found', '多个可见控件，需区块绑定' if found else '未定位到控件'))
            continue
        report.append(await fill_control(found[0][0], value.strip(), label=label, scope=found[0][1]))
    async def record_checkpoint(partial):
        if checkpoint: await checkpoint(report + partial)
    try:
        report.extend(await fill_records(page, profile, sections, checkpoint=record_checkpoint))
    except Exception as exc:
        report.append(FieldResult('多段经历', 'failed', f'页面结构变化或操作异常：{type(exc).__name__}；请检查已填字段后继续'))
    return report
