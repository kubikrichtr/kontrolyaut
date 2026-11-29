# AI kontrola inzerátu

## Co návštěvník získá
- Novou veřejnou sekci na hlavní stránce mezi „Jak kontrola probíhá“ a referencemi.
- Povinný e-mail před analýzou a souhlas se zpracováním pro vyhodnocení inzerátu a nabídku kontroly vozu.
- Textové pole pro vložení inzerátu, kontrolu minimální a maximální délky, stav analyzování a srozumitelné chybové hlášení.
- Výsledek v češtině: stručné shrnutí, míru rizika, konkrétní varovné signály s vysvětlením, chybějící informace a otázky pro prodávajícího.
- Upozornění, že AI analýza nenahrazuje fyzickou kontrolu vozu, s přechodem k objednávce kontroly.
- Ukázkový inzerát k vyzkoušení a možnost vymazat vstup i výsledek.

## Technické provedení
- Nainstalovat `@lovable.dev/ai-gateway`, ověřit dostupné modely a použít výchozí textový model na podporovaném rozhraní Responses.
- Vytvořit typy pro zvolený model a použít `generateResponse` se striktním JSON schématem, aby výstup měl vždy stejnou strukturu.
- Analýzu provádět pouze v `createServerFn`; do prohlížeče se nedostane žádný klíč ani přímý přístup k AI.
- Validovat vstup na serveru, odstranit nadbytečné bílé znaky a nepřijímat text delší než 12 000 znaků.
- Prompt má oddělit údaje uvedené v inzerátu od domněnek, nevymýšlet fakta a formulovat otázky, které lze přímo poslat prodávajícímu.
- Přidat základní ochranu proti nadměrnému volání veřejné funkce podle e-mailu a anonymizované adresy návštěvníka.
- Uložit e-mail, datum, stav analýzy a míru rizika pro pozdější nabídku kontroly; obsah inzerátu neukládat.
- Doplnit informaci o zpracování e-mailu a AI analýzy do zásad ochrany osobních údajů.
- Ošetřit odmítnutí, nedostupnost a chyby AI bez automatického opakovaného odesílání; uživatel si zachová zadaný text.
- Doplnit testy validace a zpracování strukturovaného výsledku a ověřit celý postup v náhledu s ukázkovým inzerátem.

## Vzhled
- Modro-bílý stávající design, stejné karty, tlačítka a typografie jako zbytek hlavní stránky.
- Přehledné výsledky na mobilu i počítači, žádná nová samostatná stránka ani změna stávající navigace.
