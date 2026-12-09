"""Diagnostic probes against the actual engine, using fictional isolated forms only."""
import asyncio
import json
from pathlib import Path
import subprocess
from playwright.async_api import async_playwright

ROOT=Path(__file__).resolve().parents[1]
ENGINE=(ROOT/'extension/form-engine.js').read_text().replace('export async function','async function',1)
SCHEMA=json.loads(subprocess.check_output(['node','--input-type=module','-e',f"import {{schema}} from '{(ROOT/'extension/rules.js').as_uri()}';console.log(JSON.stringify(schema));"],text=True))

async def main():
    findings=[]
    async with async_playwright() as p:
        browser=await p.chromium.launch()
        page=await browser.new_page()
        await page.route('https://audit.invalid/**',lambda route:route.fulfill(body='<html></html>',content_type='text/html'))
        await page.goto('https://audit.invalid/apply')
        async def run(html,profile):
            await page.set_content(html)
            return await page.evaluate('async (args)=>{'+ENGINE+';return runForm(args.profile,{mode:"fill"},args.schema);}',{'profile':profile,'schema':SCHEMA})

        report=await run('''<form onsubmit="window.auditSubmitted=true;event.preventDefault()"><div class="ant-select"><input aria-label="性别" role="combobox" readonly><span class="ant-select-selection-item"></span></div><button role="option" onclick="document.querySelector('.ant-select-selection-item').textContent='女'">女</button></form>''',{'personal':{'gender':'女'}})
        findings.append({'id':'submit-capable-option','severity':'P0','observedSubmit':await page.evaluate('!!window.auditSubmitted'),'engineClaimedFilled':any(r['status']=='filled' for r in report['fields']),'note':'Probe: options implemented as implicit submit buttons must not be clicked.'})

        report=await run('<label>姓名<input></label><input required name="unknownRequired">',{'personal':{'name':'虚构求职者'}})
        findings.append({'id':'unlabelled-required-field','severity':'P0','missingRequired':await page.locator('input:required:invalid').count(),'reportedIssues':sum(r['status'] not in ('filled','same') for r in report['fields']),'note':'Probe: visible required fields without labels must remain in the issue report.'})

        report=await run('<label>出生日期 (年龄)<input readonly></label>',{'personal':{'birthDate':'2003-11-23'}})
        findings.append({'id':'observed-moka-label-variant','severity':'P1','statuses':[r['status'] for r in report['fields'] if r['path']=='personal.birthDate'],'note':'The label seen on the Deli form does not match the current exact aliases; the read-only calendar also needs an adapter. This fixture reproduces the label, not a saved real-site DOM.'})

        report=await run('''<div class="ant-select"><input aria-label="性别" role="combobox" readonly onclick="setTimeout(()=>{document.getElementById('choice').style.display='block'},700)"><span class="ant-select-selection-item"></span></div><div id="choice" role="option" style="display:none" onclick="document.querySelector('.ant-select-selection-item').textContent='女'">女</div>''',{'personal':{'gender':'女'}})
        findings.append({'id':'async-options-fixed-delay','severity':'P1','statuses':[r['status'] for r in report['fields'] if r['path']=='personal.gender'],'note':'An option appearing after 700 ms is missed by the fixed wait.'})
        await browser.close()
    output=ROOT/'.runtime/extension-usability-audit.json';output.parent.mkdir(exist_ok=True)
    output.write_text(json.dumps(findings,ensure_ascii=False,indent=2))
    print(json.dumps(findings,ensure_ascii=False,indent=2))

if __name__=='__main__':asyncio.run(main())
