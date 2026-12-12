import asyncio
from pathlib import Path
from playwright.async_api import async_playwright

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        page = await browser.new_page()
        await page.goto('http://localhost:8080/#ai-analyza', wait_until='domcontentloaded')
        await page.locator('#listing-text').wait_for()
        await page.evaluate('''() => { window.testEvents = []; window.__lovableEvents = { track: (event, properties) => { window.testEvents.push({event, properties}); return null; } }; }''')
        await page.get_by_role('button', name='Zdarma analyzovat inzerát').click()
        assert await page.evaluate('window.testEvents.length') == 0, 'Invalid submission must not count'
        await page.get_by_role('button', name='Vložit ukázkový inzerát').click()
        await page.locator('#analysis-email').fill('ai-usage-check-20261212@example.com')
        await page.locator('#analysis-consent').check()
        await page.get_by_role('button', name='Zdarma analyzovat inzerát').click()
        await page.get_by_role('heading', name='Otázky pro prodávajícího', exact=True).wait_for(timeout=180000)
        events = await page.evaluate('window.testEvents')
        assert events == [{'event': 'project.ai_listing_analysis_completed', 'properties': {'input_mode': 'text'}}], events
        await page.get_by_role('heading', name='Otázky pro prodávajícího', exact=True).scroll_into_view_if_needed()
        await page.screenshot(path='/tmp/browser/ai-usage/result.png')
        print('Real AI analysis displayed seller questions; one completion event, input mode only; invalid submission emitted nothing.')
        await browser.close()

asyncio.run(main())
