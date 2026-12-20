import asyncio, re
from pathlib import Path
from playwright.async_api import async_playwright, expect

SCREENSHOTS = Path(__file__).parent / "screenshots"
SCREENSHOTS.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=15_000)
BASE = "http://localhost:8080/srovnavac"

async def main():
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True)
        context = await browser.new_context(viewport={"width": 1280, "height": 1800})
        page = await context.new_page()
        page.on("pageerror", lambda e: print("PAGEERROR:", e))
        page.on("console", lambda m: m.type == "error" and print("CONSOLE ERROR:", m.text))
        try:
            # 1. Average price of the same type for a car on offer
            await page.goto(f"{BASE}?brand=%C5%A0koda&model=Octavia&yearFrom=2017&yearTo=2019", wait_until="domcontentloaded")
            button = page.get_by_role("button", name="Průměrná cena typu").first
            await expect(button).to_be_enabled()
            await button.click()
            dialog = page.get_by_role("dialog")
            await expect(dialog.get_by_role("heading", name="Průměrná prodejní cena — Škoda Octavia")).to_be_visible()
            panel = dialog.get_by_test_id("agg-type-prices")
            await expect(panel.get_by_role("heading", name="Všechny ročníky modelu")).to_be_visible()
            await expect(panel.get_by_role("heading", name=re.compile(r"^Ročníky 20\d\d–20\d\d$"))).to_be_visible()
            await expect(panel.get_by_text(re.compile(r"než průměr nabízených vozů ročníků|stejně jako průměr nabízených"))).to_be_visible()
            await expect(panel.get_by_text("denní záznamy od")).to_be_visible()
            print("check 1 ok:", (await panel.inner_text()).replace("\n", " | "))
            await dialog.screenshot(path=SCREENSHOTS / "dialog.png")

            # 2. Similar cars from the dialog
            await panel.get_by_role("button", name="Zobrazit podobné vozy").click()
            await expect(dialog).to_have_count(0)
            await expect(page).to_have_url(re.compile(r"model=Octavia"))
            await expect(page).not_to_have_url(re.compile(r"yearFrom=2017&"))
            print("check 2 ok:", page.url, "|", await page.get_by_test_id("agg-total").inner_text())

            # 3. Similar cars from a card with other filters set: they are replaced
            await page.goto(f"{BASE}?brand=Volkswagen&model=Golf&priceTo=900000&q=golf", wait_until="domcontentloaded")
            similar = page.get_by_role("button", name="Podobné vozy", exact=True).first
            await expect(similar).to_be_enabled()
            await similar.click()
            await expect(page).not_to_have_url(re.compile(r"priceTo|q=golf"))
            await expect(page).to_have_url(re.compile(r"brand=Volkswagen.*model=Golf"))
            await expect(page.get_by_label("Hledat v názvu")).to_have_value("")
            await expect(page.get_by_label("Cena do (Kč)")).to_have_value("")
            await expect(page.get_by_role("listitem").filter(has_text="Otevřít inzerát").first).to_contain_text("Golf")
            print("check 3 ok:", page.url, "| rok od:", await page.get_by_label("Rok od").input_value(), "| ", await page.get_by_test_id("agg-total").inner_text())

            # 4. A type with sold cars shows a real average
            await page.goto(f"{BASE}?brand=Mazda&model=2&status=removed", wait_until="domcontentloaded")
            button = page.get_by_role("button", name="Průměrná cena typu").first
            await expect(button).to_be_enabled()
            await button.click()
            block = page.get_by_test_id("agg-type-prices").locator("div.rounded-xl").filter(has_text="Všechny ročníky modelu")
            await expect(block).to_contain_text("prodaných vozů za 3 měsíce: 4")
            await expect(block).to_contain_text("medián")
            print("check 4 ok:", (await block.inner_text()).replace("\n", " | "))
            await page.keyboard.press("Escape")

            # 5. Phone: no sideways scroll on cards or in the dialog
            await page.set_viewport_size({"width": 390, "height": 844})
            await page.goto(f"{BASE}?brand=%C5%A0koda&model=Fabia", wait_until="domcontentloaded")
            button = page.get_by_role("button", name="Průměrná cena typu").first
            await expect(button).to_be_enabled()
            assert await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
            await button.click()
            await expect(page.get_by_test_id("agg-type-prices")).to_be_visible()
            assert await page.evaluate("(() => { const d = document.querySelector('[role=dialog]'); return d.scrollWidth <= d.clientWidth && d.getBoundingClientRect().right <= window.innerWidth; })()")
            await page.screenshot(path=SCREENSHOTS / "mobile.png")
            print("check 5 ok: mobile without overflow")
        except Exception:
            print("URL:", page.url)
            print(await page.locator("body").aria_snapshot())
            await page.screenshot(path=SCREENSHOTS / "failure.png")
            raise
        finally:
            await browser.close()

asyncio.run(main())
