"""Read-only live compatibility probe. No login, clicks, profile values or submission."""
import asyncio
from datetime import datetime, UTC
import json
import os
from pathlib import Path
from playwright.async_api import async_playwright

# Supply explicit public test URLs locally; do not commit actual job records.
TARGETS = json.loads(os.environ.get('JOB_RADAR_PROBE_TARGETS', '[]'))


async def main():
    if not TARGETS:
        raise SystemExit("Set JOB_RADAR_PROBE_TARGETS to a JSON array of [platform, URL] pairs.")
    results = []
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        for platform, url in TARGETS:
            context = await browser.new_context(locale='zh-CN')
            page = await context.new_page()
            row = {'platform': platform, 'requestedUrl': url}
            try:
                response = await page.goto(url, wait_until='domcontentloaded', timeout=25000)
                await page.wait_for_timeout(4000)
                row.update(httpStatus=response.status if response else None, finalUrl=page.url, title=await page.title())
                row.update(await page.evaluate('''() => ({
                  loginSignal:/请先登录|验证码登录|扫码登录/.test(document.body.innerText),
                  formCount:document.querySelectorAll('input:not([type=hidden]),textarea,select').length,
                  structures:Array.from(document.querySelectorAll('[class*="apply-block-"],.resumeEditForm-item,.form_part_container,.ux-standard-form')).slice(0,20).map(el=>({
                    tag:el.tagName,className:el.className,
                    title:el.querySelector('[class*="blockTitle"],.createFormSection-title,h2,h3')?.textContent?.trim(),
                    children:Array.from(el.children).slice(0,12).map(n=>({tag:n.tagName,className:n.className,children:Array.from(n.children).slice(0,8).map(c=>({tag:c.tagName,className:c.className}))}))
                  }))
                })'''))
            except Exception as error:
                row['error'] = type(error).__name__
            finally:
                results.append(row)
                await context.close()
        await browser.close()
    report = {'observedAt': datetime.now(UTC).isoformat(), 'mode':'navigation-only, fresh profiles', 'results':results}
    output = Path(__file__).resolve().parents[2] / '.runtime/platform-probes.json'
    output.parent.mkdir(exist_ok=True)
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2))
    print(json.dumps(report, ensure_ascii=False))

if __name__ == '__main__': asyncio.run(main())
