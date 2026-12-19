import asyncio, json, re
from playwright.async_api import async_playwright, expect

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        page = await browser.new_page(viewport={"width":1280,"height":1800})
        page.on('pageerror', lambda e: print('PAGEERROR:', e))
        sent = []
        async def handle(route):
            sent.append(json.loads(route.request.post_data))
            await route.fulfill(status=200, content_type='application/json', body='{"ok":true}')
        await page.route('**/functions/v1/public-submit-inquiry', handle)
        try:
            await page.goto('http://localhost:8080/srovnavac', wait_until='domcontentloaded')
            card = page.get_by_role('listitem').filter(has=page.get_by_role('button', name='Objednat kontrolu technikem', exact=True)).first
            button = card.get_by_role('button', name='Objednat kontrolu technikem', exact=True)
            await expect(button).to_be_enabled()
            title = (await card.get_by_role('heading', level=3).inner_text()).strip()
            href = await card.get_by_role('link').get_attribute('href')
            await button.click()
            dialog = page.get_by_role('dialog')
            await expect(dialog).to_contain_text(title)
            await expect(dialog).to_contain_text('3 790 Kč')
            await expect(dialog.get_by_label('Odkaz na inzerát (nepovinné)')).to_have_value(href)
            print('check: dialog names the car, base price, prefilled link')
            await dialog.get_by_role('button', name='Objednat kontrolu', exact=True).click()
            await expect(dialog.get_by_text('Zadejte jméno a příjmení')).to_be_visible()
            assert not sent
            await dialog.get_by_label('Jméno a příjmení').fill('Test Srovnávač')
            await dialog.get_by_label('E-mail').fill('agg-book-check@example.com')
            await dialog.get_by_label('Telefon').fill('+420 777 000 000')
            await dialog.get_by_label('PSČ').fill('60200')
            await expect(dialog.get_by_text('Cena celkem')).to_be_visible(timeout=20000)
            await expect(dialog.get_by_role('combobox').first).not_to_have_value('')
            await page.set_viewport_size({'width':390,'height':844})
            assert await dialog.evaluate('(el) => el.scrollWidth <= el.clientWidth'), 'overflow'
            await dialog.get_by_role('button', name='Objednat kontrolu', exact=True).click()
            await expect(dialog.get_by_role('heading', name='Děkujeme za objednávku')).to_be_visible()
            body = sent[0]
            assert body['car_name'] == title, body
            assert body['vehicle_url'] == href, body
            assert body['source_site'] == 'kontrolyaut'
            assert body['message'].startswith('Objednáno ze srovnávače: ' + title), body['message']
            print('check: order sent with car, link and aggregator origin:', body['message'].split('\n')[0])
            await page.screenshot(path='/tmp/browser/agg-book/done.png')
            await page.set_viewport_size({'width':1280,'height':1800})
            await page.goto('http://localhost:8080/', wait_until='domcontentloaded')
            form = page.locator('#kontakt')
            await expect(form.get_by_role('heading', name='Objednejte kontrolu vozu')).to_be_visible()
            await expect(form.get_by_label('Odkaz na inzerát (nepovinné)')).to_have_value('')
            await form.get_by_label('PSČ').fill('60200')
            await expect(form.get_by_text('Cena celkem')).to_be_visible(timeout=20000)
            print('check: homepage order form unchanged and pricing works')
        except Exception:
            print(await page.locator('body').aria_snapshot())
            raise
        finally:
            await browser.close()
asyncio.run(main())
