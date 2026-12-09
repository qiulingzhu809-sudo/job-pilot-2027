import unittest
from playwright.async_api import async_playwright
from job_pilot_browser.mapping import scan, apply_snapshot

class MappingTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.p = await async_playwright().start()
        self.browser = await self.p.chromium.launch()
        self.page = await self.browser.new_page()
        self.profile = {'personal':{'name':'虚构用户','idNumber':'not-exported'},'contact':{'email':'test@example.com'},'introduction':{'selfEvaluation':'测试评价'}}

    async def asyncTearDown(self):
        await self.browser.close()
        await self.p.stop()

    async def test_scan_excludes_existing_sensitive_and_repeats(self):
        await self.page.set_content('''<label>您的称呼<input></label><label>邮件联系<input value="existing@example.com"></label>
        <label>身份证号码<input></label><label>验证码<input></label><input type=password aria-label="密码">
        <section><h2>教育经历</h2><fieldset><label>学校<input></label></fieldset></section>''')
        snapshot, targets = await scan(self.page,self.profile)
        self.assertEqual([f['label'] for f in snapshot['fields']], ['您的称呼'])
        self.assertNotIn('personal.idNumber', [s['path'] for s in snapshot['sources']])
        self.assertEqual(len(targets),1)

    async def test_apply_uses_local_value(self):
        await self.page.set_content('<label>您的称呼<input></label>')
        snapshot, targets = await scan(self.page,self.profile)
        plan = [{'fieldId':snapshot['fields'][0]['id'],'sourcePath':'personal.name'}]
        result = await apply_snapshot(self.page,self.profile,snapshot,targets,plan)
        self.assertEqual(result[0]['status'],'filled')
        self.assertEqual(await self.page.locator('input').input_value(),'虚构用户')
        again = await apply_snapshot(self.page,self.profile,snapshot,targets,plan)
        self.assertEqual(again[0]['status'],'same')

    async def test_rejects_values_selectors_or_unknown_paths_before_write(self):
        await self.page.set_content('<label>您的称呼<input></label>')
        snapshot, targets = await scan(self.page,self.profile)
        f = snapshot['fields'][0]['id']
        for plan in [[{'fieldId':f,'sourcePath':'personal.name','value':'恶意值'}], [{'fieldId':f,'sourcePath':'personal.idNumber'}], [{'fieldId':f,'sourcePath':'personal.name'},{'fieldId':f,'sourcePath':'contact.email'}]]:
            with self.assertRaises(ValueError): await apply_snapshot(self.page,self.profile,snapshot,targets,plan)
            self.assertEqual(await self.page.locator('input').input_value(),'')

    async def test_structure_fingerprint_and_duplicate_labels(self):
        await self.page.set_content('<label>称呼<input></label>')
        first, targets = await scan(self.page,self.profile)
        await self.page.locator('input').evaluate("el=>el.setAttribute('aria-label','不同字段')")
        second, _ = await scan(self.page,self.profile)
        self.assertNotEqual(first['fingerprint'],second['fingerprint'])
        with self.assertRaises(ValueError): await apply_snapshot(self.page,self.profile,first,targets,[{'fieldId':first['fields'][0]['id'],'sourcePath':'personal.name'}])
        await self.page.set_content('<label>称呼<input></label><label>称呼<input></label>')
        third,_=await scan(self.page,self.profile)
        self.assertFalse(third['fields'])

    async def test_login_scan_stops(self):
        from job_pilot_browser.main import LoginRequired
        await self.page.set_content('<div role=dialog>手机号登录</div><label>称呼<input></label>')
        with self.assertRaises(LoginRequired): await scan(self.page,self.profile)

    async def test_api_token_is_single_use(self):
        from fastapi import HTTPException
        from job_pilot_browser.main import ApplicationRun, StartApplication, MappingPlan, runs, mapping_scan, mapping_apply
        await self.page.set_content('<label>称呼<input></label>')
        run = ApplicationRun(id='mapping-test', request=StartApplication(job={'company':'测试','role':'测试','official_url':'https://example.com'},profile=self.profile),page=self.page,status='review')
        runs[run.id]=run
        try:
            snapshot=await mapping_scan(run.id)
            plan=MappingPlan(token=snapshot['token'],mappings=[{'fieldId':snapshot['fields'][0]['id'],'sourcePath':'personal.name'}])
            result=await mapping_apply(run.id,plan)
            self.assertEqual(result['results'][0]['status'],'filled')
            with self.assertRaises(HTTPException): await mapping_apply(run.id,plan)
        finally: runs.pop(run.id,None)

    async def test_corrections_are_read_only_and_exclude_private_fields(self):
        from job_pilot_browser.main import ApplicationRun, StartApplication, runs, read_corrections
        await self.page.set_content('<label>称呼<input value="网页修正姓名"></label><label>身份证号码<input value="private"></label><label>密码<input type=password value="secret"></label>')
        run=ApplicationRun(id='correction-test',request=StartApplication(job={'company':'测试','role':'测试','official_url':'https://example.com'},profile=self.profile),page=self.page,status='review')
        runs[run.id]=run
        try:
            result=await read_corrections(run.id)
            self.assertEqual([(f['label'],f['value']) for f in result['fields']],[('称呼','网页修正姓名')])
            self.assertEqual(self.profile['personal']['name'],'虚构用户')
            self.assertNotIn('personal.idNumber',[s['path'] for s in result['sources']])
        finally:runs.pop(run.id,None)

    async def test_closed_browser_returns_structured_error(self):
        from fastapi import HTTPException
        from job_pilot_browser.main import ApplicationRun, StartApplication, runs, mapping_scan, get_application
        run=ApplicationRun(id='closed-test',request=StartApplication(job={'company':'测试','role':'测试','official_url':'https://example.com'},profile=self.profile),page=self.page,status='review')
        runs[run.id]=run
        try:
            await self.page.close()
            with self.assertRaises(HTTPException) as ctx: await mapping_scan(run.id)
            self.assertEqual(ctx.exception.status_code,409)
            self.assertEqual((await get_application(run.id)).status,'failed')
        finally:runs.pop(run.id,None)

    async def test_open_only_never_fills_profile(self):
        from job_pilot_browser.main import ApplicationRun, StartApplication, execute
        await self.page.route('https://example.com/**',lambda route:route.fulfill(body='<h2>个人信息</h2><label>姓名<input></label><label>邮箱<input type=email></label>',content_type='text/html; charset=utf-8'))
        run=ApplicationRun(id='open-only-test',request=StartApplication(job={'company':'测试','role':'测试','official_url':'https://example.com'},profile=self.profile,open_only=True),page=self.page,context=self.page.context)
        await execute(run)
        self.assertEqual(run.status,'waiting_user')
        self.assertEqual(await self.page.get_by_label('姓名').count(),1,
                         f'Fixture missing at {self.page.url}: {(await self.page.locator("body").inner_text())[:150]}')
        self.assertEqual(await self.page.get_by_label('姓名').input_value(),'')
        self.assertEqual(run.field_results,[])

if __name__ == '__main__': unittest.main()
