# Roadmap

Agregátor autobazarů na /srovnavac (skrytý, bez odkazu v nabídce, noindex):

- [x] Rozhodnuto: správa zdrojů v admin menu CARS-EU; první zdroj https://auto.bazos.cz/.
- [x] Úložiště: zdroje, inzeráty, historie cen, datum prvního a posledního výskytu, stav stažení.
- [x] Načítání z auto.bazos.cz (rubriky značek osobních aut) každou hodinu po částech; stažený inzerát = pravděpodobně prodaný.
- [x] Vyhledávání na /srovnavac a přehled cen a doby prodeje; ověřeno v prohlížeči i na mobilu.
- [x] Filtrování konkrétních vozů podle nájezdu od/do, ročníku, výkonu motoru v kW a typu paliva; hodnoty zůstávají v URL.
- [x] AI kontrola u každého inzerátu: sdílený formulář s předvyplněnými údaji, e-mailem a souhlasem; ověřen skutečný výsledek AI na telefonu, validace i otevření dalšího vozu.
- [x] Objednání kontroly technikem u každého inzerátu v nabídce: stávající objednávkový formulář s předvyplněným vozem a odkazem; poptávka je v CARS-EU označená jako „ze srovnávače“.
- [x] Průměrná inzerovaná cena a průměrná doba do stažení vedle mediánů; přepočet podle značky a modelu, ověřeno vůči databázovým datům i v prohlížeči.
- [x] Doba prodeje ze skutečných dat: od zveřejnění u zdroje do zmizení (střed mezi dvěma kontrolami); Bazoš pozná smazání podle přesměrování na hledání, Sauto podle stavu inzerátu.
- [ ] V administraci CARS-EU přidat do existujícího seznamu `aggregator_sources` také https://www.tipcars.com/; prázdný seznam používá výchozí Bazoš, Sauto a čekající TipCars.
- [x] Druhý zdroj https://www.sauto.cz/: veřejný výpis, parametry, pokračování stránkování a ověření; první načtení 240 inzerátů, zobrazení ověřeno na počítači i telefonu.
- [x] Zrychlit ověřování: 30 inzerátů na běh místo 24; další kontrola možná po 12 hodinách místo 20. Čekající zdroje neblokují rotaci funkčních zdrojů.
- [x] Četnost: každý funkční zdroj nejdříve po 6 hodinách. Hodinový plán kontroluje připravenost, ale předčasně nestahuje; čte konfigurační klíč `aggregator_interval_hours` z CARS-EU (1–168 hodin, výchozí 6).
- [ ] V projektu CARS-EU přidat `aggregator_interval_hours = 6`, popisek „Interval načítání inzerátů (hodiny)“, do skupiny Srovnávač. Tento chat má k CARS-EU jen čtecí přístup.
- [x] TipCars: napojení na oficiální XML-export hotové podle dokumentace (seznam povolených prodejců, časy změn, nabídky, fotky do vlastního úložiště, zmizení z úplné nabídky prodejce); ověřeno testy a proti chybové odpovědi skutečného exportního serveru.
- [ ] TipCars se zapne po vložení registračního kódu exportu do tajného údaje `TIPCARS_EXPORT_CODE` (čeká na schválení registrace u TipCars) a po publikování. Poté ověřit první skutečné načtení a domluvené časy stahování.
- [ ] Zveřejnění na kontrolyaut.cz/srovnavac čeká na výslovný pokyn k publikování; hodinové načítání na ostrém webu poběží až po něm.
