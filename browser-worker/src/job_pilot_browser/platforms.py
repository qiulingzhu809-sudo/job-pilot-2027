"""Versioned structural profiles. Presence is not a claim of live-site compatibility."""
from dataclasses import dataclass
from playwright.async_api import Locator, Page

@dataclass(frozen=True)
class PlatformProfile:
    name: str
    version: str
    section: str
    title: str
    records: str
    field: str
    field_label: str

PROFILES = [
    PlatformProfile('moka', '1', '[class^="apply-block-"]', '[class^="blockTitle-"]', '[class^="apply-fields"]', '[class^="apply-field-"]', '[class^="title-"]'),
    PlatformProfile('feishu-atsx', '1', '.createFormSection', '.createFormSection-title', '.createFormSection-formList > .resumeEditForm-item', '.atsx-form-item', '.atsx-form-item-label'),
    PlatformProfile('beisen', '1', '.form_part_container', '[class^="dl_menutit"]', ':scope > .form_container > [role="group"]', '.form-item, li', '[class^="form-item__text"], :scope > label'),
]

async def detect_platform(page: Page) -> dict:
    matches = set()
    for frame in page.frames:
        for profile in PROFILES:
            roots = frame.locator(profile.section)
            for root in await roots.all():
                if await root.is_visible() and await root.locator(profile.title).count() and await root.locator(profile.field).count():
                    matches.add(profile.name)
    return {'name': next(iter(matches)) if len(matches) == 1 else 'generic',
            'version': '1', 'reason': '结构特征匹配' if len(matches) == 1 else '无唯一平台结构，使用通用模式',
            'live_verified': False}

async def platform_sections(page: Page):
    # Imported lazily to keep controls/records free of initialization cycles.
    from .records import Section, TITLES
    selected = await detect_platform(page)
    profile = next((p for p in PROFILES if p.name == selected['name']), None)
    if profile is None: return []
    result = []
    for frame in page.frames:
        for root in await frame.locator(profile.section).all():
            titles = root.locator(profile.title)
            if not await root.is_visible() or await titles.count() != 1: continue
            title = (await titles.inner_text()).strip()
            title = title.replace('添加', '').replace('新增', '').strip()
            for kind, names in TITLES.items():
                if title in names:
                    result.append(Section(kind, root, frame, record_selector=profile.records, platform=profile.name))
    return result

async def structural_controls(root: Locator, aliases: list[str]) -> list[Locator]:
    """Resolve unassociated labels inside platform field containers, never the whole page."""
    result = []
    for profile in PROFILES:
        for field in await root.locator(profile.field).all():
            labels = field.locator(profile.field_label)
            if await labels.count() != 1: continue
            name = (await labels.inner_text()).replace('*', '').replace('＊', '').strip()
            if name not in aliases: continue
            candidates = field.locator('input,textarea,select,[role="combobox"],[role="radiogroup"]')
            visible = [c for c in await candidates.all() if await c.is_visible()]
            if len(visible) == 1: result.append(visible[0])
    return result
