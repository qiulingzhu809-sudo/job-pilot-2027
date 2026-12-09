"""Regression against the running local UI; all API responses use fictional jobs."""
import asyncio
from playwright.async_api import async_playwright


async def main():
    def job(key):
        return dict(id=key, company='虚构测试公司', role='测试岗位'+key, base=['广州'],
                    industry='测试行业', companyType='测试企业', track='前端', tags=[],
                    batch='测试批次', graduationYear=2027, officialUrl='https://example.com/'+key,
                    applyStatus='待核验', remoteInterview='未知', verifiedAt='2026-12-09',
                    duplicateCheck='测试', score=0, scoreReason='测试', source='测试')
    async with async_playwright() as p:
        browser=await p.chromium.launch()
        page=await browser.new_page()
        calls=0
        async def api(route):
            nonlocal calls
            path=route.request.url.split('/api/')[1].split('?')[0]
            if path=='jobs':
                calls+=1
                body=[job('A'),job('B')] if calls==1 else [job('C'),job('A'),job('B')]
            elif path=='progress':body=[]
            else:body={}
            await route.fulfill(json=body)
        await page.route('**/api/**',api)
        await page.clock.install()
        await page.goto('http://localhost:3000/')
        await page.locator('#workflow h2').wait_for()
        assert await page.locator('#workflow h2').inner_text()=='测试岗位A'
        await page.clock.fast_forward(61000)
        await page.wait_for_function("document.querySelector('#jobs').innerText.includes('测试岗位C')")
        actual=await page.locator('#workflow h2').inner_text()
        assert actual=='测试岗位A',f'后台刷新使岗位从 A 变成了 {actual}'
        print('PASS: background refresh preserves the original job selection')
        await browser.close()


asyncio.run(main())
