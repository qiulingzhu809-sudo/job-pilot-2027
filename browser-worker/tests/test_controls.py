import unittest
from playwright.async_api import async_playwright
from job_pilot_browser.controls import fill_control, fill_profile_controls


class ControlsTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.p = await async_playwright().start()
        self.browser = await self.p.chromium.launch()
        self.page = await self.browser.new_page()

    async def asyncTearDown(self):
        await self.browser.close()
        await self.p.stop()

    async def test_native_and_preserve(self):
        await self.page.set_content('''<label>姓名<input id=n></label><label>性别<select id=s><option value="">请选择</option><option value=f>女</option></select></label><label>出生日期<input id=d type=date></label><textarea id=t>手写内容</textarea><input id=m type=month>''')
        report = await fill_profile_controls(self.page, {'personal': {'name': '测试用户', 'gender': '女', 'birthDate': '2003-11-23'}})
        self.assertEqual([x.status for x in report if x.label in ['姓名', '性别', '出生日期']], ['filled', 'filled', 'filled'])
        self.assertEqual((await fill_control(self.page.locator('#t'), '替换', label='说明')).status, 'preserved')
        self.assertEqual((await fill_control(self.page.locator('#m'), '2027-06', label='月份')).status, 'filled')
        again = await fill_profile_controls(self.page, {'personal': {'name': '测试用户', 'gender': '女'}})
        self.assertTrue(all(x.status == 'same' for x in again if x.label in ['姓名', '性别']))

    async def test_ambiguity_and_semantics(self):
        await self.page.set_content('<input placeholder="姓名"><input placeholder="姓名"><input id=house placeholder="户口所在地"><input id=school placeholder="学校" hidden>')
        report = await fill_profile_controls(self.page, {'personal': {'name': '测试'}, 'contact': {'currentCity': '深圳'}, 'education': {'school': '测试大学'}})
        self.assertEqual(report[0].status, 'ambiguous')
        self.assertEqual(next(x.status for x in report if x.label == '现居城市'), 'not_found')
        self.assertEqual(await self.page.locator('#house').input_value(), '')

    async def test_custom_portal_and_missing_option(self):
        await self.page.set_content('''<input id=c role=combobox readonly aria-label="学校"><div id=popup hidden><div role=option>测试大学</div></div>
        <script>const c=document.querySelector('#c'),p=document.querySelector('#popup');c.onclick=()=>p.hidden=false;p.firstElementChild.onclick=()=>{c.value='测试大学';p.hidden=true};</script>''')
        control = self.page.locator('#c')
        self.assertEqual((await fill_control(control, '测试大学', label='学校', scope=self.page)).status, 'filled')
        self.assertEqual((await fill_control(control, '另一大学', label='学校', scope=self.page)).status, 'preserved')

    async def test_search_text_is_not_selected(self):
        await self.page.set_content('''<input id=c role=combobox><div role=option>深圳</div>''')
        result = await fill_control(self.page.locator('#c'), '深圳', label='城市', scope=self.page)
        self.assertEqual(result.status, 'unverified')

    async def test_validation_and_dates(self):
        await self.page.set_content('''<input id=e type=email><input id=d type=date><input id=r placeholder="出生日期" readonly>''')
        self.assertEqual((await fill_control(self.page.locator('#e'), 'not-email', label='邮箱')).status, 'validation_error')
        self.assertEqual((await fill_control(self.page.locator('#d'), '2027-06', label='日期')).status, 'invalid_source')
        self.assertEqual((await fill_control(self.page.locator('#r'), '2027-06-01', label='日期')).status, 'unsupported')

    async def test_radio_group(self):
        await self.page.set_content('''<div role=radiogroup aria-label="性别"><label><input type=radio name=g value=f>女</label><label><input type=radio name=g value=m>男</label></div>''')
        result = await fill_control(self.page.get_by_role('radiogroup'), '女', label='性别')
        self.assertEqual(result.status, 'filled')
        self.assertEqual((await fill_control(self.page.get_by_role('radiogroup'), '男', label='性别')).status, 'preserved')

    async def test_reactive_rejection(self):
        await self.page.set_content('<input id=n onblur="this.value=\'\'">')
        self.assertEqual((await fill_control(self.page.locator('#n'), '测试', label='姓名')).status, 'mismatch')

    async def test_harness_report_and_no_implicit_upload(self):
        from pathlib import Path
        from job_pilot_browser.main import ApplicationRun, StartApplication, fill_and_upload
        await self.page.set_content('<label>姓名<input></label><input type=file>')
        run = ApplicationRun(id='test', request=StartApplication(job={'company':'测试','role':'测试','official_url':'https://example.com'}, profile={'personal':{'name':'测试用户'}}), page=self.page, resume_path=Path(__file__))
        count, missing, attachment = await fill_and_upload(run)
        self.assertEqual(count, 1)
        self.assertEqual(run.view().field_results[0]['status'], 'filled')
        self.assertTrue(missing)
        self.assertEqual(attachment, '附件待单独确认上传')
        self.assertEqual(await self.page.locator('input[type=file]').evaluate('el => el.files.length'), 0)

if __name__ == '__main__': unittest.main()
