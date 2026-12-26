import asyncio, re
from pathlib import Path
from playwright.async_api import async_playwright, expect

SCREENSHOTS = Path(__file__).parent / "screenshots"
SCREENSHOTS.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=15_000)

async def main():
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True)
        context = await browser.new_context(viewport={"width": 1280, "height": 1800})
        page = await context.new_page()
        page.on("pageerror", lambda e: print("PAGEERROR:", e))
        page.on("console", lambda m: m.type == "error" and print("CONSOLE ERROR:", m.text))
        try:
            await page.goto("http://localhost:8080/o-mne", wait_until="domcontentloaded")
            await page.wait_for_timeout(2000)
            print("--- o-mne loaded (baseline for console errors)")
            await page.goto("http://localhost:8080/srovnavac", wait_until="domcontentloaded")
            await expect(page.get_by_role("heading", name="Srovnávač inzerátů ojetých vozů")).to_be_visible()
            await expect(page.get_by_test_id("agg-total")).to_contain_text("inzerátů v nabídce")
            await expect(page.get_by_role("listitem").filter(has_text="Otevřít inzerát")).to_have_count(24)
            await expect(page.locator('meta[name="robots"]')).to_have_count(0)
            assert await page.locator('link[rel="canonical"]').get_attribute("href") == "https://kontrolyaut.cz/srovnavac"
            await expect(page.get_by_role("banner").get_by_role("link", name="Srovnávač aut", exact=True).filter(visible=True)).to_have_count(1)
            print("check 1 ok: page lists 24 listings, indexable with canonical, nav link present")
            await page.screenshot(path=SCREENSHOTS / "top.png")

            await page.wait_for_function("() => { const el = document.querySelector('button[role=combobox]'); return el && Object.keys(el).some(k => k.startsWith('__reactProps')); }")
            await page.get_by_role("combobox", name="Značka").click()
            await page.get_by_role("option", name="Audi", exact=True).click()
            await expect(page).to_have_url(re.compile(r"brand=Audi"))
            await expect(page.get_by_text("Aktuálně v nabídce — Audi")).to_be_visible()
            before = await page.get_by_test_id("agg-total").inner_text()
            await page.get_by_label("Cena do (Kč)").fill("300000")
            await page.get_by_role("button", name="Hledat").click()
            await expect(page).to_have_url(re.compile(r"priceTo=300000"))
            await expect(page.get_by_test_id("agg-total")).not_to_have_text(before)
            prices = page.locator("li p.text-primary")
            await expect(prices.first).to_be_visible()
            for text in await prices.all_inner_texts():
                assert int(re.sub(r"\D", "", text)) <= 300000, text
            print("check 2 ok: brand + price filter applied, prices:", len(await prices.all_inner_texts()))

            await page.goto("http://localhost:8080/srovnavac?status=removed&brand=%C5%A0koda", wait_until="domcontentloaded")
            card = page.get_by_role("listitem").filter(has_text="TEST stažený inzerát")
            await expect(card).to_contain_text("12 dní")
            await expect(card).to_contain_text("zlevněno o 20 000 Kč")
            await expect(page.get_by_role("region", name="Přehled trhu").get_by_text("12 dní")).to_be_visible()
            print("check 3 ok: removed listing shows 12 days and price drop; median 12 days")

            await page.set_viewport_size({"width": 390, "height": 1800})
            await page.goto("http://localhost:8080/srovnavac", wait_until="domcontentloaded")
            await expect(page.get_by_test_id("agg-total")).to_be_visible()
            overflow = await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            assert overflow <= 0, overflow
            await page.screenshot(path=SCREENSHOTS / "mobile.png")
            print("check 4 ok: no horizontal overflow on mobile")
        except Exception:
            print("URL:", page.url)
            print(await page.locator("body").aria_snapshot())
            await page.screenshot(path=Path(__file__).parent / "failure.png")
            raise
        finally:
            await browser.close()

asyncio.run(main())
