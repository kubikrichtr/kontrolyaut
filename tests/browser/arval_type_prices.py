import asyncio, re
from pathlib import Path
from urllib.parse import urlencode
from playwright.async_api import async_playwright, expect

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        page = await browser.new_page(viewport={"width":1280,"height":1800})
        page.on('pageerror', lambda e: print('PAGEERROR:', e))
        try:
            for brand, model, ad_id, year, fuel in [('Kia','ProCeed','95509',2023,'benzín'),('Cupra','Formentor','95214',2022,'benzín')]:
                await page.goto('http://localhost:8080/srovnavac?' + urlencode({'brand':brand,'model':model}), wait_until='domcontentloaded')
                # The original ad address uniquely identifies its card.
                card = page.get_by_role('listitem').filter(has=page.locator(f'a[href*="/{ad_id}/"]'))
                await expect(card).to_contain_text('Arval')
                await expect(card.get_by_role('button', name='Průměrná cena typu', exact=True)).to_be_enabled()
                await card.get_by_role('button', name='Průměrná cena typu', exact=True).click()
                dialog = page.get_by_role('dialog')
                await expect(dialog.get_by_role('heading', name=f'Průměrná prodejní cena — {brand} {model}', exact=True)).to_be_visible()
                panel = dialog.get_by_test_id('agg-type-prices')
                await expect(panel.get_by_role('heading', name='Všechny ročníky modelu', exact=True)).to_be_visible()
                await expect(panel).to_contain_text('včetně Arvalu')
                await expect(panel).to_contain_text('průměrná inzerovaná cena')
                await expect(panel).to_contain_text('prodaných vozů za 3 měsíce')
                print(brand, model, await panel.inner_text())
                await panel.get_by_role('button', name='Zobrazit podobné vozy', exact=True).click()
                await expect(dialog).to_have_count(0)
                await expect(page.get_by_label('Model', exact=True)).to_contain_text(model)
                await expect(page.get_by_label('Rok od', exact=True)).to_have_value(str(year-2))
                await expect(page.get_by_label('Rok do', exact=True)).to_have_value(str(year+2))
                await expect(page).to_have_url(re.compile('fuel='))
                await expect(card).to_contain_text('Arval')
                print('OK: Arval', model, 'average and similar cars')
            await page.set_viewport_size({'width':390,'height':844})
            await expect(card.get_by_role('button', name='Průměrná cena typu', exact=True)).to_be_enabled()
            await card.get_by_role('button', name='Průměrná cena typu', exact=True).click()
            await expect(page.get_by_test_id('agg-type-prices')).to_be_visible()
            assert await page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            await page.get_by_role('dialog').screenshot(path=str(Path(__file__).parent/'mobile.png'))
            print('OK: mobile')
        except Exception:
            print(await page.locator('body').aria_snapshot())
            raise
        finally:
            await browser.close()

asyncio.run(main())
