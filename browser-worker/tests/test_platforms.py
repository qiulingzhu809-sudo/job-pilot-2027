import unittest
from playwright.async_api import async_playwright
from job_pilot_browser.platforms import detect_platform
from job_pilot_browser.controls import fill_profile_controls


class PlatformTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.p = await async_playwright().start()
        self.browser = await self.p.chromium.launch()
        self.page = await self.browser.new_page()

    async def asyncTearDown(self):
        await self.browser.close()
        await self.p.stop()

    async def test_moka_structural_labels(self):
        await self.page.set_content('''<div class="apply-block-test"><div class="blockTitle-test">获奖经历</div>
        <div class="apply-fields-test"><div class="apply-field-test"><div class="title-test">奖项名称</div><input></div>
        <div class="apply-field-test"><div class="title-test">获奖时间</div><input type=month></div></div></div>''')
        platform = await detect_platform(self.page)
        self.assertEqual(platform['name'], 'moka')
        self.assertFalse(platform['live_verified'])
        report = await fill_profile_controls(self.page, {'awards':[{'name':'测试奖项','date':'2026-06'}]})
        self.assertEqual(await self.page.locator('input').nth(0).input_value(), '测试奖项')
        self.assertTrue(any(r.status == 'filled' for r in report))

    async def test_feishu_two_records(self):
        await self.page.set_content('''<div class=createFormSection><div class=createFormSection-title>项目经历</div><div class=createFormSection-formList>
        <div class=resumeEditForm-item><div class=atsx-form-item><div class=atsx-form-item-label>项目名称</div><input value="项目乙"></div><div class=atsx-form-item><div class=atsx-form-item-label>项目描述</div><textarea></textarea></div></div>
        <div class=resumeEditForm-item><div class=atsx-form-item><div class=atsx-form-item-label>项目名称</div><input value="项目甲"></div><div class=atsx-form-item><div class=atsx-form-item-label>项目描述</div><textarea></textarea></div></div>
        </div></div>''')
        self.assertEqual((await detect_platform(self.page))['name'], 'feishu-atsx')
        await fill_profile_controls(self.page, {'projects':[{'name':'项目甲','description':'甲描述'}, {'name':'项目乙','description':'乙描述'}]})
        self.assertEqual(await self.page.locator('textarea').nth(0).input_value(), '乙描述')
        self.assertEqual(await self.page.locator('textarea').nth(1).input_value(), '甲描述')

    async def test_beisen_explicit_groups(self):
        await self.page.set_content('''<div class=form_part_container><div class=dl_menutit>教育经历</div><div class=form_container><div role=group>
        <div class=form-item><span class=form-item__text>学校名称</span><input></div>
        <div class=form-item><span class=form-item__text>专业</span><input></div></div></div></div>''')
        self.assertEqual((await detect_platform(self.page))['name'], 'beisen')
        await fill_profile_controls(self.page, {'educations':[{'school':'测试大学','major':'测试专业'}]})
        self.assertEqual(await self.page.locator('input').nth(0).input_value(), '测试大学')
        self.assertEqual(await self.page.locator('input').nth(1).input_value(), '测试专业')

    async def test_domain_and_partial_classes_do_not_prove_platform(self):
        await self.page.set_content('<div class="apply-block-test">招聘广告</div><input placeholder="姓名">')
        self.assertEqual((await detect_platform(self.page))['name'], 'generic')

    async def test_mixed_platforms_fallback(self):
        await self.page.set_content('''<div class=apply-block-x><div class=blockTitle-x>获奖经历</div><div class=apply-field-x><input></div></div>
        <div class=createFormSection><div class=createFormSection-title>教育经历</div><div class=atsx-form-item><input></div></div>''')
        self.assertEqual((await detect_platform(self.page))['name'], 'generic')

    async def test_pause_preserves_completed_field_and_resume_is_idempotent(self):
        from job_pilot_browser.main import PauseRequested
        await self.page.set_content('<label>姓名<input></label><label>手机号<input></label>')
        async def checkpoint(report):
            if any(r.status == 'filled' for r in report): raise PauseRequested()
        profile = {'personal':{'name':'测试用户'},'contact':{'phone':'13800000000'}}
        with self.assertRaises(PauseRequested):
            await fill_profile_controls(self.page, profile, checkpoint=checkpoint)
        self.assertEqual(await self.page.get_by_label('姓名').input_value(), '测试用户')
        self.assertEqual(await self.page.get_by_label('手机号').input_value(), '')
        report = await fill_profile_controls(self.page, profile)
        self.assertEqual(report[0].status, 'same')
        self.assertEqual(report[1].status, 'filled')

    async def test_login_overlay_stops_before_writing(self):
        from job_pilot_browser.main import ApplicationRun, StartApplication, LoginRequired, fill_and_upload
        await self.page.set_content('<label>姓名<input></label><div role=dialog>手机号登录<input placeholder="验证码"></div>')
        run = ApplicationRun(id='login-test', request=StartApplication(job={'company':'测试','role':'测试','official_url':'https://example.com'}, profile={'personal':{'name':'测试'}}), page=self.page)
        with self.assertRaises(LoginRequired): await fill_and_upload(run)
        self.assertEqual(await self.page.get_by_label('姓名').input_value(), '')

if __name__ == '__main__': unittest.main()
