import asyncio
from pathlib import Path
from playwright.async_api import async_playwright, expect

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        page = await browser.new_page(viewport={"width":1280,"height":1800})
        page.on('pageerror', lambda error: print('PAGEERROR:',error))
        try:
            await page.goto('http://localhost:8080/srovnavac', wait_until='domcontentloaded')
            button = page.get_by_role('button', name='AI kontrola inzerátu', exact=True).first
            await expect(button).to_be_enabled()
            await button.click()
            dialog = page.get_by_role('dialog')
            await expect(dialog).to_be_visible()
            text = dialog.get_by_role('textbox', name='Text inzerátu', exact=True)
            await expect(text).to_have_value(__import__('re').compile(r'Inzerát: .+'))
            original = await text.input_value()
            await dialog.get_by_role('button', name='Zdarma analyzovat inzerát', exact=True).click()
            await expect(dialog.get_by_role('alert')).to_contain_text('Zadejte platnou e-mailovou adresu.')
            await dialog.get_by_role('textbox', name='Váš e-mail', exact=True).fill('aggregator-ai-check-20261219@example.com')
            await dialog.get_by_role('button', name='Zdarma analyzovat inzerát', exact=True).click()
            await expect(dialog.get_by_role('alert')).to_contain_text('Pro spuštění analýzy je potřeba souhlas.')
            print('check: selected ad prefilled; email and consent required')
            await page.set_viewport_size({'width':390,'height':844})
            await expect(dialog).to_be_visible()
            assert await dialog.evaluate('(el) => el.scrollWidth <= el.clientWidth'), 'Dialog overflows horizontally'
            await dialog.get_by_role('checkbox').check()
            await dialog.get_by_role('button', name='Zdarma analyzovat inzerát', exact=True).click()
            await expect(dialog.get_by_role('heading', name='Otázky pro prodávajícího', exact=True)).to_be_visible(timeout=180000)
            await expect(text).to_have_value(original)
            await dialog.get_by_role('heading', name='Otázky pro prodávajícího', exact=True).screenshot(path='/tmp/browser/aggregator-ai/result.png')
            print('check: real AI analysis returned seller questions inside mobile dialog')
            await page.keyboard.press('Escape')
            await expect(dialog).not_to_be_visible()
            await page.get_by_role('button', name='AI kontrola inzerátu', exact=True).nth(1).click()
            await expect(page.get_by_role('dialog')).to_be_visible()
            await expect(page.get_by_role('dialog').get_by_role('textbox', name='Váš e-mail', exact=True)).to_have_value('')
            print('check: another ad opens fresh form')
        except Exception:
            print(await page.locator('body').aria_snapshot())
            await page.screenshot(path='/tmp/browser/aggregator-ai/failure.png')
            raise
        finally:
            await browser.close()
asyncio.run(main())
