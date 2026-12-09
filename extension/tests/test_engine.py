import json
from pathlib import Path
import subprocess
import unittest
from playwright.async_api import async_playwright

EXT=Path(__file__).resolve().parents[1]
RULES=json.loads(subprocess.check_output(['node','--input-type=module','-e',f"import {{schema}} from '{(EXT/'rules.js').as_uri()}';console.log(JSON.stringify(schema));"],text=True))
SOURCE=(EXT/'form-engine.js').read_text().replace('export async function','async function',1)

class ExtensionEngineTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.p=await async_playwright().start()
        self.browser=await self.p.chromium.launch()
        self.page=await self.browser.new_page()
        await self.page.route('https://fixture.invalid/**',lambda route:route.fulfill(body='<html></html>',content_type='text/html'))
        await self.page.goto('https://fixture.invalid/apply')

    async def asyncTearDown(self):
        await self.browser.close();await self.p.stop()

    async def run_form(self,profile,mode='fill'):
        return await self.page.evaluate('async (args)=>{'+SOURCE+';return runForm(args.profile,{mode:args.mode},args.schema);}',{'profile':profile,'mode':mode,'schema':RULES})

    async def test_switch_profile_updates_only_unchanged_plugin_owned_values(self):
        await self.page.set_content('<label>姓名<input></label><label>邮箱<input></label>')
        basic={'personal':{'name':'测试甲'},'contact':{'email':'a@example.com'}}
        replacement={'personal':{'name':'测试乙'},'contact':{'email':'b@example.com'}}
        await self.run_form(basic)
        await self.page.get_by_label('邮箱').fill('manual@example.com')
        await self.run_form(replacement)
        self.assertEqual(await self.page.get_by_label('姓名').input_value(),'测试乙')
        self.assertEqual(await self.page.get_by_label('邮箱').input_value(),'manual@example.com')

    async def test_switch_profile_updates_plugin_value(self):
        await self.page.set_content('<label>姓名<input></label>')
        await self.run_form({'personal':{'name':'测试甲'}})
        await self.run_form({'personal':{'name':'测试乙'}})
        self.assertEqual(await self.page.get_by_label('姓名').input_value(),'测试乙')

    async def test_partial_education_can_resume_by_unique_qualification(self):
        await self.page.set_content('<section><h2>教育背景</h2><fieldset><label>学校名称<input></label><label>专业名称<input></label><label>学历<input value="硕士"></label></fieldset><fieldset><label>学校名称<input></label><label>专业名称<input></label><label>学历<input value="本科"></label></fieldset></section>')
        result=await self.run_form({'educations':[{'school':'甲学校','major':'甲专业','educationLevel':'硕士'},{'school':'乙学校','major':'乙专业','educationLevel':'本科'}]})
        self.assertEqual(await self.page.get_by_label('学校名称').evaluate_all('(es)=>es.map(e=>e.value)'),['甲学校','乙学校'])
        self.assertFalse(any(r['status']=='ambiguous' for r in result['fields']))

    async def test_moka_school_selection_requires_mousedown_and_clears_query(self):
        await self.page.set_content('''<div class="apply-field-demo"><div class="title-demo">学校名称</div><div class="sd-Dropdown-container-demo"><label class="sd-Select-demo"><span class="sd-Input-display-value-demo"></span><input placeholder="学校名称"></label><div class="sd-Select-menu-demo"></div></div></div><script>
        const input=document.querySelector('input');input.oninput=()=>{setTimeout(()=>{const menu=document.querySelector('.sd-Select-menu-demo');menu.innerHTML='<div class="sd-Select-common-item-demo"><div class="sd-Menu-container-demo"><div class="sd-Menu-content-item-demo">浙江大学</div></div></div>';menu.firstChild.onmousedown=e=>{e.preventDefault();document.querySelector('.sd-Input-display-value-demo').textContent='浙江大学';input.value='';menu.innerHTML='';};},100);};
        </script>''')
        result=await self.run_form({'education':{'school':'浙江大学'}})
        self.assertEqual(await self.page.locator('.sd-Input-display-value-demo').text_content(),'浙江大学')
        self.assertEqual(await self.page.locator('input').input_value(),'')
        self.assertTrue(any(r['status']=='filled' and r['path']=='education.school' for r in result['fields']))
        again=await self.run_form({'education':{'school':'浙江大学'}},'check')
        self.assertTrue(any(r['status']=='same' and r['path']=='education.school' for r in again['fields']))

    async def test_moka_delayed_search_clicks_outer_option_and_never_accepts_query_as_selection(self):
        await self.page.set_content('''<label class="sd-Select-demo">学校名称<span class="sd-Input-display-value-demo"></span><input placeholder="学校名称"></label><div id="other" role="option">浙江大学</div><div id="menu"></div><script>
        const input=document.querySelector('input'),display=document.querySelector('.sd-Input-display-value-demo');
        let timer;input.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>{document.querySelector('#menu').innerHTML='<div class="sd-Select-common-item-demo"><div class="sd-Menu-content-item-demo">浙江大学</div></div>';const outer=document.querySelector('.sd-Select-common-item-demo');outer.onclick=()=>{display.textContent='浙江大学';input.value='';document.querySelector('#menu').innerHTML='';};outer.firstChild.onclick=e=>e.stopPropagation();},700);};
        </script>''')
        # This menu belongs to the active field via aria-controls; another open
        # menu deliberately exposes the same label and must not be clicked.
        await self.page.locator('input').evaluate("e=>e.setAttribute('aria-controls','menu')")
        result=await self.run_form({'education':{'school':'浙江大学'}})
        self.assertEqual(await self.page.locator('.sd-Input-display-value-demo').text_content(),'浙江大学')
        self.assertTrue(any(r['path']=='education.school' and r['status']=='filled' for r in result['fields']))

    async def test_moka_unconfirmed_search_text_is_not_reported_same(self):
        await self.page.set_content('<div class="apply-field-demo"><div class="title-demo">学校名称</div><label class="sd-Select-demo"><span class="sd-Input-display-value-demo"></span><input value="浙江大学"></label></div>')
        result=await self.run_form({'education':{'school':'浙江大学'}},'check')
        self.assertFalse(any(r['path']=='education.school' and r['status']=='same' for r in result['fields']))

    async def test_moka_split_year_month_and_range(self):
        await self.page.set_content('''<div class="apply-field-demo"><div class="title-demo">毕业时间</div><select placeholder="年"><option value=""></option><option>2027</option></select><select placeholder="月"><option value=""></option><option>6</option></select></div><section><h2>实习经历</h2><fieldset><label>公司名称<input></label><div class="apply-field-demo"><div class="title-demo">起止时间</div><select placeholder="年"><option value=""></option><option>2026</option></select><select placeholder="月"><option value=""></option><option>7</option></select><select placeholder="年"><option value=""></option><option>2026</option></select><select placeholder="月"><option value=""></option><option>9</option></select></div></fieldset></section>''')
        result=await self.run_form({'education':{'graduationDate':'2027-06'},'internships':[{'company':'虚构公司','startDate':'2026-07','endDate':'2026-09'}]})
        self.assertEqual(await self.page.locator('select').evaluate_all('(es)=>es.map(e=>e.value)'),['2027','6','2026','7','2026','9'])
        self.assertFalse(any(r['status']=='ambiguous' for r in result['fields']))

    async def test_moka_adds_record_slots_before_mapping(self):
        await self.page.set_content('''<div class="apply-block-demo"><div class="blockTitle-demo">实习经历<button type="button" onclick="const slot=document.createElement('div');slot.className='apply-fields-demo';slot.innerHTML='<label>公司名称<input></label>';this.parentElement.parentElement.append(slot)">添加</button></div><div class="apply-fields-demo"><label>公司名称<input></label></div></div>''')
        rows=[{'company':'甲公司'},{'company':'乙公司'},{'company':'丙公司'}]
        scan=await self.run_form({'internships':rows},'scan')
        self.assertEqual(await self.page.locator('input').count(),1)
        self.assertTrue(any(r['status']=='missing_slot' for r in scan['fields']))
        result=await self.run_form({'internships':rows})
        self.assertEqual(await self.page.locator('input').evaluate_all('(es)=>es.map(e=>e.value)'),['甲公司','乙公司','丙公司'])
        self.assertFalse(any(r['status']=='missing_slot' for r in result['fields']))

    async def test_auto_add_never_clicks_submit_button(self):
        await self.page.set_content('''<form><div class="apply-block-demo"><div class="blockTitle-demo">实习经历<button onclick="window.clicked=true">添加</button></div><div class="apply-fields-demo"><label>公司名称<input></label></div></div></form>''')
        await self.run_form({'internships':[{'company':'甲公司'},{'company':'乙公司'}]})
        self.assertFalse(await self.page.evaluate('!!window.clicked'))
        self.assertEqual(await self.page.locator('input').count(),1)

    async def test_moka_phone_excludes_country_code(self):
        await self.page.set_content('''<div class="apply-field-demo"><div class="title-demo">手机号码</div><div class="code-demo"><label class="sd-Select-demo"><input value="+86"></label></div><div class="number-demo"><label><input placeholder="请输入手机号"></label></div></div>''')
        result=await self.run_form({'contact':{'phone':'00000000000'}})
        self.assertEqual(await self.page.get_by_placeholder('请输入手机号').input_value(),'00000000000')
        self.assertEqual(await self.page.locator('.code-demo input').input_value(),'+86')
        self.assertTrue(any(r['path']=='contact.phone' and r['status']=='filled' for r in result['fields']))

    async def test_missing_record_slot_is_one_actionable_notice(self):
        await self.page.set_content('<section><h2>实习经历</h2><fieldset><label>公司名称<input></label><label>职位<input></label></fieldset></section>')
        result=await self.run_form({'internships':[{'company':'甲公司','role':'甲职位'},{'company':'乙公司','role':'乙职位'}]})
        missing=[r for r in result['fields'] if r['path'].startswith('internships.1')]
        self.assertEqual(len(missing),1)
        self.assertEqual(missing[0]['status'],'missing_slot')
        self.assertEqual(await self.page.get_by_label('公司名称').input_value(),'甲公司')

    async def test_deli_selected_label_and_add_button_section_heading(self):
        await self.page.set_content('''<div class="apply-block-fixture"><div class="blockTitle-fixture">个人信息</div><div class="apply-fields-fixture"><div class="apply-field-fixture"><div class="title-fixture">性别</div><div><label class="sd-Select-container-fixture"><span class="sd-Input-display-value-fixture">女</span><input></label></div></div></div></div><div class="apply-block-fixture"><div class="blockTitle-fixture">实习经历<button type="button">添加</button></div><div class="apply-fields-fixture multi-fixture"><div class="apply-field-fixture"><div class="title-fixture">公司名称</div><label><input placeholder="公司名称"></label></div><div class="apply-field-fixture"><div class="title-fixture">工作职责</div><textarea></textarea></div></div></div>''')
        result=await self.run_form({'personal':{'gender':'女'},'internships':[{'company':'虚构公司','description':'虚构职责'}]},'scan')
        states={r['path']:r['status'] for r in result['fields']}
        self.assertEqual(states.get('personal.gender'),'same')
        self.assertEqual(states.get('internships.0.company'),'ready')
        self.assertEqual(states.get('internships.0.description'),'ready')
        filled=await self.run_form({'internships':[{'company':'虚构公司','description':'虚构职责'}],'projects':[{'name':'虚构项目'}]})
        self.assertEqual(await self.page.get_by_placeholder('公司名称').input_value(),'虚构公司')
        self.assertEqual(await self.page.locator('textarea').input_value(),'虚构职责')
        self.assertTrue(any(r['path']=='projects' and r['status']=='section_absent' for r in filled['fields']))

    async def test_switch_profile_updates_select_and_back_again(self):
        await self.page.set_content('<label>性别<select><option value="">请选择</option><option value="f">女</option><option value="m">男</option></select></label>')
        await self.run_form({'personal':{'gender':'女'}})
        preview=await self.run_form({'personal':{'gender':'男'}},'scan')
        self.assertTrue(any(r['status']=='update_ready' for r in preview['fields']))
        self.assertEqual(await self.page.get_by_label('性别').input_value(),'f')
        await self.run_form({'personal':{'gender':'男'}})
        self.assertEqual(await self.page.get_by_label('性别').input_value(),'m')
        await self.run_form({'personal':{'gender':'女'}})
        self.assertEqual(await self.page.get_by_label('性别').input_value(),'f')

    async def test_existing_matching_value_is_not_claimed_and_manual_clear_is_preserved(self):
        await self.page.set_content('<label>姓名<input value="测试甲"></label><label>邮箱<input></label>')
        await self.run_form({'personal':{'name':'测试甲'},'contact':{'email':'a@example.com'}})
        await self.page.get_by_label('邮箱').fill('')
        result=await self.run_form({'personal':{'name':'测试乙'},'contact':{'email':'b@example.com'}})
        self.assertEqual(await self.page.get_by_label('姓名').input_value(),'测试甲')
        self.assertEqual(await self.page.get_by_label('邮箱').input_value(),'')
        self.assertEqual(sum(r['status']=='preserved' for r in result['fields']),2)

    async def test_new_profile_missing_value_preserves_previous_fill_and_reports_missing(self):
        await self.page.set_content('<label>姓名<input></label>')
        await self.run_form({'personal':{'name':'测试甲'}})
        result=await self.run_form({'personal':{}})
        self.assertEqual(await self.page.get_by_label('姓名').input_value(),'测试甲')
        self.assertTrue(any(r['status']=='source_missing' and '保留页面旧值' in r['reason'] for r in result['fields']))

    async def test_native_controls_and_no_submission(self):
        await self.page.set_content('''<form onsubmit="window.submitted=true;return false"><h2>个人信息</h2><label>姓名<input></label><label>邮箱<input type=email></label><label>性别<select><option value="">请选择</option><option value=f>女</option></select></label><label>自我评价<textarea></textarea></label><label><input type=checkbox>同意条款</label><button>提交</button></form>''')
        profile={'personal':{'name':'虚构求职者','gender':'女'},'contact':{'email':'demo@example.com'},'introduction':{'selfEvaluation':'虚构评价'}}
        result=await self.run_form(profile)
        self.assertEqual(sum(r['status']=='filled' for r in result['fields']),4)
        self.assertEqual(await self.page.get_by_label('姓名').input_value(),'虚构求职者')
        self.assertEqual(await self.page.get_by_label('性别').input_value(),'f')
        self.assertFalse(await self.page.locator('input[type=checkbox]').is_checked())
        self.assertFalse(await self.page.evaluate('!!window.submitted'))
        again=await self.run_form(profile,'check')
        self.assertEqual(sum(r['status']=='same' for r in again['fields']),4)

    async def test_dry_run_and_ambiguity_preserve_existing(self):
        await self.page.set_content('<label>姓名<input></label><label>邮箱<input></label><label>邮箱<input></label><label>手机号<input value="existing"></label>')
        profile={'personal':{'name':'虚构'},'contact':{'phone':'new','email':'demo@example.com'}}
        preview=await self.run_form(profile,'scan')
        self.assertTrue(any(r['status']=='ready' for r in preview['fields']))
        self.assertEqual(await self.page.get_by_label('姓名').input_value(),'')
        result=await self.run_form(profile)
        self.assertTrue(any(r['status']=='ambiguous' and r['path']=='contact.email' for r in result['fields']))
        self.assertEqual(await self.page.get_by_label('手机号').input_value(),'existing')
        check=await self.run_form(profile,'check')
        self.assertTrue(any(r['status']=='mismatch' and r['path']=='contact.phone' for r in check['fields']))

    async def test_repeated_education_identity_and_awards(self):
        await self.page.set_content('''<section><h2>教育经历</h2><fieldset><label>学校<input value="乙学校"></label><label>专业<input></label></fieldset><fieldset><label>学校<input value="甲学校"></label><label>专业<input></label></fieldset></section><section><h2>获奖经历</h2><fieldset><label>奖项名称<input></label><label>获奖等级<input></label></fieldset></section>''')
        result=await self.run_form({'educations':[{'school':'甲学校','major':'甲专业'},{'school':'乙学校','major':'乙专业'}],'awards':[{'name':'虚构奖项','level':'校级'}]})
        self.assertEqual(await self.page.locator('fieldset').nth(0).get_by_label('专业').input_value(),'乙专业')
        self.assertEqual(await self.page.locator('fieldset').nth(1).get_by_label('专业').input_value(),'甲专业')
        self.assertEqual(await self.page.get_by_label('奖项名称').input_value(),'虚构奖项')
        self.assertEqual(sum(r['status']=='filled' for r in result['fields']),4)

    async def test_missing_slots_are_reported_without_overwrite(self):
        await self.page.set_content('<section><h2>教育经历</h2><fieldset><label>学校<input value="未知学校"></label><label>专业<input value="已有专业"></label></fieldset></section>')
        result=await self.run_form({'educations':[{'school':'甲学校','major':'甲专业'}]})
        self.assertTrue(any(r['status']=='ambiguous' for r in result['fields']))
        self.assertEqual(await self.page.get_by_label('专业').input_value(),'已有专业')

    async def test_dates_sensitive_controls_and_login(self):
        await self.page.set_content('<label>出生日期<input type=date></label><label>身份证号码<input></label><label>验证码<input></label>')
        result=await self.run_form({'personal':{'birthDate':'2003-11','idNumber':'never-send'}})
        self.assertTrue(any(r['status']=='invalid_source' for r in result['fields']))
        self.assertEqual(await self.page.get_by_label('身份证号码').input_value(),'')
        self.assertEqual(sum(r['status']=='manual' for r in result['fields']),2)
        await self.page.set_content('<label>密码<input type=password></label><label>手机号<input></label>')
        login=await self.run_form({'contact':{'phone':'never-send'}})
        self.assertIn('登录',login['blocked'])
        self.assertEqual(await self.page.get_by_label('手机号').input_value(),'')

    async def test_rerender_is_not_claimed_successful(self):
        await self.page.set_content('''<label>姓名<input oninput="const n=this.cloneNode();n.value='';n.removeAttribute('oninput');this.replaceWith(n)"></label>''')
        result=await self.run_form({'personal':{'name':'虚构'}})
        self.assertTrue(any(r['status']=='unverified' for r in result['fields']))
        self.assertEqual(await self.page.get_by_label('姓名').input_value(),'')

    async def test_exact_custom_dropdown_verifies_selection(self):
        await self.page.set_content('''<div class="ant-select"><input aria-label="性别" role="combobox" readonly><span class="ant-select-selection-item"></span></div><div role=option onclick="document.querySelector('.ant-select-selection-item').textContent='女'">女</div>''')
        result=await self.run_form({'personal':{'gender':'女'}})
        self.assertTrue(any(r['path']=='personal.gender' and r['status']=='filled' for r in result['fields']))

    async def test_submit_capable_option_is_never_clicked(self):
        await self.page.set_content('''<form onsubmit="window.submitted=true;event.preventDefault()"><div class="ant-select"><input aria-label="性别" role="combobox" readonly><span class="ant-select-selection-item"></span></div><button role=option onclick="document.querySelector('.ant-select-selection-item').textContent='女'">女</button></form>''')
        result=await self.run_form({'personal':{'gender':'女'}})
        self.assertFalse(await self.page.evaluate('!!window.submitted'))
        self.assertTrue(any(r['path']=='personal.gender' and r['status']=='manual' for r in result['fields']))
        # The guard must not prevent a subsequent explicit human action.
        await self.page.get_by_role('option').click()
        self.assertTrue(await self.page.evaluate('!!window.submitted'))

    async def test_submit_event_is_blocked_during_fill(self):
        await self.page.set_content('''<form onsubmit="window.submitted=true;event.preventDefault()"><div class="ant-select"><input aria-label="性别" role="combobox" readonly><span class="ant-select-selection-item"></span></div><div role=option onclick="document.querySelector('.ant-select-selection-item').textContent='女';document.querySelector('form').requestSubmit()">女</div></form>''')
        result=await self.run_form({'personal':{'gender':'女'}})
        self.assertFalse(await self.page.evaluate('!!window.submitted'))
        self.assertEqual(result['blockedSubmits'],1)
        self.assertTrue(any(r['label']=='表单提交保护' for r in result['fields']))

    async def test_unlabelled_required_fields_remain_visible_in_report(self):
        await self.page.set_content('<label>姓名<input></label><input required name=unknownRequired>')
        result=await self.run_form({'personal':{'name':'虚构求职者'}})
        self.assertTrue(any(r['status']=='unmapped' and '未标注必填' in r['label'] for r in result['fields']))
        self.assertEqual(await self.page.locator('input:required').input_value(),'')

if __name__=='__main__':unittest.main()
