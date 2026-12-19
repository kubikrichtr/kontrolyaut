import asyncio
from pathlib import Path
from playwright.async_api import async_playwright, expect
ROOT=Path(__file__).parent
expect.set_options(timeout=15000)
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  page=await browser.new_page(viewport={"width":1280,"height":1800})
  page.on('pageerror',lambda e: print('PAGEERROR:',e))
  try:
   for source,query in [('all',''),('Sauto','?q=Mercedes-Benz')]:
    await page.goto('http://localhost:8080/srovnavac'+query,wait_until='domcontentloaded')
    await expect(page.get_by_role('heading',name='Srovnávač inzerátů ojetých vozů',exact=True)).to_be_visible()
    card=page.get_by_role('listitem').filter(has_text='Otevřít inzerát')
    if source=='Sauto': card=card.filter(has_text='— Sauto')
    photo=card.first.get_by_test_id('agg-photo')
    await expect(photo.get_by_role('img')).to_be_visible()
    await photo.scroll_into_view_if_needed()
    await page.wait_for_function("() => {const i=document.querySelector('[data-testid=agg-photo] img');return i && i.complete && i.naturalWidth>0}") if source=='all' else None
    image=photo.get_by_role('img')
    await expect(image).to_have_js_property('complete',True)
    assert await image.evaluate('(i)=>i.naturalWidth')>0
    await photo.screenshot(path=str(ROOT/(source+'.png')))
    print('OK: real photo loaded',source,await image.get_attribute('src'))
   await page.set_viewport_size({'width':390,'height':1800})
   await expect(photo).to_be_visible()
   assert await page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth')
   await page.screenshot(path=str(ROOT/'mobile.png'))
   print('OK: mobile without overflow')
   await page.route('https://**/*',lambda route: route.abort() if route.request.resource_type=='image' else route.continue_())
   await page.reload(wait_until='domcontentloaded')
   await expect(page.get_by_test_id('agg-total')).to_be_visible()
   await page.get_by_test_id('agg-photo').first.scroll_into_view_if_needed()
   await expect(page.get_by_test_id('agg-photo').first.get_by_text('Fotografie není dostupná',exact=True)).to_be_visible()
   print('OK: failed image has visible fallback')
  except Exception:
   print(await page.locator('body').aria_snapshot())
   raise
  finally: await browser.close()
asyncio.run(main())
