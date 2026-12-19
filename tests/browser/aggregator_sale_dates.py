import asyncio
from playwright.async_api import async_playwright, expect

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        page = await browser.new_page(viewport={"width": 1280, "height": 1800})
        try:
            await page.goto("http://localhost:8080/srovnavac?brand=ZZTest&status=removed", wait_until="domcontentloaded")
            await expect(page.get_by_test_id("agg-total")).to_have_text("1 stažených inzerátů")
            stat = page.get_by_text("Průměrná doba prodeje", exact=True).locator("..")
            await expect(stat).to_contain_text("9 dní")
            await expect(stat).to_contain_text("zmizelých inzerátů: 1")
            card = page.get_by_role("listitem").filter(has_text="ZZTEST Škoda Octavia")
            await expect(card).to_contain_text("prodej trval přibližně 9 dní")
            await expect(card).to_contain_text("zmizelo mezi")
            print(await card.get_by_text("Zveřejněno").inner_text())
            await page.screenshot(path="/tmp/browser/sale-dates/removed.png")
            await page.goto("http://localhost:8080/srovnavac", wait_until="domcontentloaded")
            first = page.get_by_text("naposledy ověřeno").first
            await expect(first).to_be_visible()
            print(await first.inner_text())
            await page.set_viewport_size({"width": 390, "height": 844})
            await page.goto("http://localhost:8080/srovnavac?brand=ZZTest&status=removed", wait_until="domcontentloaded")
            await expect(page.get_by_test_id("agg-total")).to_be_visible()
            assert await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth") <= 0
            print("OK")
        except Exception:
            print(await page.locator("main").aria_snapshot())
            raise
        finally:
            await browser.close()
asyncio.run(main())
