import json
from pathlib import Path
import tempfile
import unittest
from playwright.async_api import async_playwright

EXT=Path(__file__).resolve().parents[1]

class ExtensionLoadTest(unittest.IsolatedAsyncioTestCase):
    async def test_reimport_three_json_files_and_reselect_same_file(self):
        with tempfile.TemporaryDirectory() as directory:
            async with async_playwright() as p:
                context=await p.chromium.launch_persistent_context(directory,channel='chromium',headless=True,args=[f'--disable-extensions-except={EXT}',f'--load-extension={EXT}'])
                try:
                    worker=context.service_workers[0] if context.service_workers else await context.wait_for_event('serviceworker')
                    extension_id=worker.url.split('/')[2]
                    page=await context.new_page()
                    await page.goto(f'chrome-extension://{extension_id}/popup.html')
                    for filename in ['basic.json','multiple-records.json','missing-fields.json','basic.json','basic.json']:
                        source=EXT/'demo/profiles'/filename
                        expected=json.loads(source.read_text())['personal']['name']
                        await page.locator('#profile-file').set_input_files(str(source))
                        await page.wait_for_function("expected=>document.getElementById('profile-summary').textContent.includes(expected)",arg=expected)
                        await page.wait_for_function("document.getElementById('profile-file').value === ''")
                        stored=await worker.evaluate("chrome.storage.local.get('profile')")
                        self.assertEqual(stored['profile']['personal']['name'],expected)
                finally:await context.close()

    async def test_manifest_service_worker_and_popup_import(self):
        with tempfile.TemporaryDirectory() as directory:
            async with async_playwright() as p:
                context=await p.chromium.launch_persistent_context(directory,channel='chromium',headless=True,args=[f'--disable-extensions-except={EXT}',f'--load-extension={EXT}'])
                try:
                    worker=context.service_workers[0] if context.service_workers else await context.wait_for_event('serviceworker')
                    extension_id=worker.url.split('/')[2]
                    manifest=await worker.evaluate('chrome.runtime.getManifest()')
                    self.assertEqual(set(manifest['permissions']),{'storage','activeTab','scripting'})
                    self.assertNotIn('host_permissions',manifest)
                    page=await context.new_page()
                    await page.goto(f'chrome-extension://{extension_id}/popup.html')
                    profile={'personal':{'name':'扩展集成测试'},'contact':{'email':'fiction@example.com'},'awards':[{'name':'虚构奖项'}]}
                    await page.locator('details').click()
                    await page.get_by_label('资料 JSON',exact=True).fill(json.dumps(profile,ensure_ascii=False))
                    await page.get_by_role('button',name='导入粘贴内容',exact=True).click()
                    await page.wait_for_function("document.getElementById('profile-summary').textContent.includes('扩展集成测试')")
                    stored=await worker.evaluate("chrome.storage.local.get('profile')")
                    self.assertEqual(stored['profile']['awards'][0]['name'],'虚构奖项')
                    await page.reload()
                    await page.wait_for_function("document.getElementById('profile-summary').textContent.includes('扩展集成测试')")
                    self.assertFalse(await page.get_by_role('button',name='一键填写当前页面').is_enabled())
                    # Only fictional data is used in this development screenshot.
                    outputs=EXT.parent/'outputs'
                    outputs.mkdir(exist_ok=True)
                    await page.set_viewport_size({'width':450,'height':700})
                    await page.screenshot(path=str(outputs/'extension-popup.png'))
                finally:await context.close()

if __name__=='__main__':unittest.main()
