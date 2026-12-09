import unittest
from playwright.async_api import async_playwright
from job_pilot_browser.controls import fill_profile_controls


class RecordsTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.p = await async_playwright().start()
        self.browser = await self.p.chromium.launch()
        self.page = await self.browser.new_page()

    async def asyncTearDown(self):
        await self.browser.close()
        await self.p.stop()

    async def test_reversed_education_identity(self):
        await self.page.set_content('''<section><h2>教育背景</h2>
          <fieldset id=b><legend>经历</legend><label>学校<input value="乙大学"></label><label>专业<input></label><label>GPA<input value="手动成绩"></label></fieldset>
          <fieldset id=a><legend>经历</legend><label>学校<input value="甲大学"></label><label>专业<input></label><label>GPA<input></label></fieldset></section>''')
        rows = [{'id':'a','school':'甲大学','major':'计算机','gpa':'3.5'}, {'id':'b','school':'乙大学','major':'数学','gpa':'4.0'}]
        result = await fill_profile_controls(self.page, {'educations': rows})
        self.assertEqual(await self.page.locator('#a').get_by_label('专业').input_value(), '计算机')
        self.assertEqual(await self.page.locator('#b').get_by_label('专业').input_value(), '数学')
        self.assertEqual(await self.page.locator('#b').get_by_label('GPA').input_value(), '手动成绩')
        self.assertTrue(any(r.status == 'preserved' for r in result))

    async def test_dynamic_awards_and_repeat(self):
        await self.page.set_content('''<section><h2>获奖经历</h2><fieldset><label>奖项名称<input></label><label>获奖时间<input type=month></label></fieldset>
          <button type=button onclick="this.before(this.previousElementSibling.cloneNode(true))">添加获奖经历</button></section>''')
        profile = {'awards':[{'id':'a','name':'奖项甲','date':'2025-05'}, {'id':'b','name':'奖项乙','date':'2026-06'}]}
        await fill_profile_controls(self.page, profile)
        self.assertEqual(await self.page.locator('fieldset').count(), 2)
        self.assertEqual(await self.page.get_by_label('奖项名称').nth(1).input_value(), '奖项乙')
        again = await fill_profile_controls(self.page, profile)
        self.assertEqual(await self.page.locator('fieldset').count(), 2)
        self.assertTrue(any(r.status == 'same' for r in again))

    async def test_no_cross_section_writes(self):
        await self.page.set_content('''<section><h2>项目经历</h2><fieldset><label>项目名称<input></label><label>开始时间<input type=month></label></fieldset></section>
          <section><h2>竞赛经历</h2><fieldset><label>竞赛名称<input></label><label>开始时间<input type=month></label></fieldset></section>''')
        await fill_profile_controls(self.page, {'projects':[{'name':'项目甲','startDate':'2025-01'}], 'competitions':[{'name':'竞赛乙','startDate':'2026-03'}]})
        self.assertEqual(await self.page.get_by_label('开始时间').nth(0).input_value(), '2025-01')
        self.assertEqual(await self.page.get_by_label('开始时间').nth(1).input_value(), '2026-03')

    async def test_preserve_unidentified_partial_record(self):
        await self.page.set_content('<section><h2>实习经历</h2><fieldset><label>公司名称<input></label><label>职位<input value="用户手填职位"></label></fieldset></section>')
        result = await fill_profile_controls(self.page, {'internships':[{'company':'甲公司','role':'开发'}]})
        self.assertEqual(await self.page.get_by_label('公司名称').input_value(), '')
        self.assertTrue(any(r.status == 'preserved' for r in result))

    async def test_ambiguous_identity_and_unknown_layout(self):
        await self.page.set_content('<section><h2>教育经历</h2><fieldset><label>学校<input value="甲大学"></label><label>专业<input></label></fieldset></section>')
        result = await fill_profile_controls(self.page, {'educations':[{'school':'甲大学','major':'专业甲'},{'school':'甲大学','major':'专业乙'}], 'awards':[{'name':'奖项'}]})
        self.assertEqual(await self.page.get_by_label('专业').input_value(), '')
        self.assertTrue(any(r.status == 'ambiguous' for r in result))
        self.assertTrue(any(r.label == '获奖经历' and r.status == 'not_found' for r in result))

    async def test_same_company_different_roles(self):
        await self.page.set_content('''<section><h2>实习经历</h2>
        <fieldset><label>公司名称<input value="甲公司"></label><label>职位<input value="产品"></label><label>工作内容<textarea></textarea></label></fieldset>
        <fieldset><label>公司名称<input value="甲公司"></label><label>职位<input value="开发"></label><label>工作内容<textarea></textarea></label></fieldset></section>''')
        await fill_profile_controls(self.page, {'internships':[{'company':'甲公司','role':'开发','description':'开发贡献'}, {'company':'甲公司','role':'产品','description':'产品贡献'}]})
        self.assertEqual(await self.page.get_by_label('工作内容').nth(0).input_value(), '产品贡献')
        self.assertEqual(await self.page.get_by_label('工作内容').nth(1).input_value(), '开发贡献')

    async def test_missing_slot_is_reported(self):
        await self.page.set_content('<section><h2>证书</h2><fieldset><label>证书名称<input></label></fieldset></section>')
        report = await fill_profile_controls(self.page, {'certificates':[{'name':'甲证书'}, {'name':'乙证书'}]})
        self.assertEqual(await self.page.get_by_label('证书名称').input_value(), '甲证书')
        self.assertTrue(any(r.label == '证书第2条' and r.status == 'not_found' for r in report))

if __name__ == '__main__': unittest.main()
