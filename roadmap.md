# Roadmap

- [x] Sjednocené přechody přímo k objednávkovému formuláři bez překrytí hlavičkou, opakované kliknutí zachovává rozepsané údaje; mobilní menu uvolní posouvání a spodní lišta se skryje u formuláře. Ověřeno 36 kontrolami na telefonu 390 × 844 a počítači 1280 × 1800 včetně dotykového ovládání a klávesnice: úvod, menu, patička, podstránky, skutečný blogový článek, AI výsledek s testovací odpovědí, přímý odkaz/obnovení/návrat a skutečné karty i porovnání Srovnávače. Všech 163 testů prošlo; odeslání poptávky do CARS-EU nebylo měněno ani testováno. Ostrý web čeká na publikování.

- [x] Mobilní Srovnávač: kompaktní úvod a rozbalovací statistiky/filtry, posuvné doporučené vozy, štíhlá lišta porovnání bez obecného plovoucího tlačítka. Ověřeno šest scénářů na telefonu 390 × 844 a počítači 1280 × 1800; hledání na y=371, lišta 69 bodů.
- [x] Objednávka: předvyplnit lokalitu inzerátu bez hádání obce/PSČ, uvést cenu u akce a schovat nepovinná pole na telefonu. Ověřeno skutečné předvyplnění Hradce Králové a PSČ, rozbalení a odkaz vozu bez odeslání; cena vybrané obce a ruční změna PSČ pokryty testy.

- [x] Oddělené Sauto: půlhodinové načítání bez starých kontrol, samostatné ověřování až 30 nabídek každou hodinu v 37. minutě bez posunu či přepsání času načítání; historie rozlišuje `sauto` a `sauto-recheck`. Skutečné běhy v náhledu: 1 584 načtených / 4 nové / 0 ověřených a samostatně 30 ověřených / 1 změna ceny / 3 stažené. Ověřeny zápisy i nezměněná pozice, 401 bez oprávnění, 400 neplatný režim a 159 testů. Ostrý nový režim čeká na publikování.

- [x] Vlastní plán Sauta každých 30 minut (ve 22. a 52. minutě, 48 běhů denně) mimo hodinové střídání ostatních zdrojů; hodinová fronta Sauto převezme jen při výpadku vlastního plánu. Čtyři testy pravidel a dva skutečné běhy po sobě (1 587 a 1 600 načtených inzerátů, 30 ověření v každém). Na ostrém webu začne fungovat po publikování; do té doby ostrý server nový režim odmítá.

- [x] Kvalitnější náhledy Annonce: karty používají originál stejné přílohy (ověřeno až 1 180 × 885 místo 141 × 106), při výpadku původní náhled a pak běžný stav bez fotografie. Ostatní zdroje i ukládání beze změny. Čtyři testy a pět kontrol v prohlížeči ověřily rozměry, tablet, telefon a oba chybové stavy; celá sada testů prošla.

- [x] Varování na podezřele nízkou cenu: alespoň 30 % pod mediánem nejméně pěti dalších aktivních nabídek stejné značky a modelu v ročnících ±2 roky; dávkový souhrn bez ukládání. Běžné i doporučené karty mají rozbalovací vysvětlení a varovné signály bez tvrzení o podvodu. Šest testů pravidel a šest kontrol v prohlížeči ověřilo skutečný medián, obě řady karet, běžnou cenu bez označení, rozbalení a telefon; všechny testy prošly.

- [x] Minimální cena 80 000 Kč: odstraněno 5 062 levnějších vozů; oba databázové zapisovače odmítají nižší cenu a při poklesu vůz odstraní bez označení jako prodaný. Sauto používá hranici i v nejnovějším výpisu a cenových pásmech. Ověřeno hranicemi 79 999 / 80 000 Kč, poklesem při importu i kontrole, skutečnými výsledky a doporučeními v prohlížeči, a 139 testy. Nabídky bez ceny zůstávají v běžných výsledcích.

- [x] Doporučené vozy: samostatný první řádek až tří aktivních aut podle značky a modelu, nezávisle na ostatních filtrech; dva nejlevnější a výrazné zlevnění z celé kategorie. Testy a prohlížeč ověřily skutečné ceny, ignorování cenového filtru, stránkování, porovnání, otevření objednávky bez odeslání, prázdnou kategorii a telefon.

- [x] Zkrátit karty Srovnávače: výrazné štítky, rozbalovací historie a další možnosti; testy štítků a prohlížeč ověřily historii, AI dialog, porovnání, otevření objednávky bez odeslání, tablet a telefon.

- [x] Výběr 2–3 aut, porovnání parametrů vedle sebe a otevření předvyplněné kontroly; tři testy pravidel a prohlížeč ověřily limit, odebírání, výběr mezi stránkami, telefon a předvyplnění objednávky bez odeslání poptávky.

- [x] Zjednodušit filtry Srovnávače: pět základních polí, Další filtry, společné potvrzení Hledat, rušitelné štítky a Vymazat vše; ověřeno čtyřmi testy pravidel a prohlížečem na počítači i telefonu.

- [x] Historie běhů stahování: tabulka `aggregator_runs` (zdroj, typ běhu, čas a délka, výsledek, počty načtených/nových/ověřených/změn ceny/zmizelých, dotazy, neúspěšné stránky, pozice pokračování, shrnutí; 180 dní), zápis z pravidelných běhů i jednorázového dotažení a čtení na `/api/public/aggregator-runs?limit=&source=&outcome=` pouze se sdíleným heslem CARS-EU. Ověřeno skutečným během Sauta a Bazoše. Opraveno mazání posledního stavu ostatních zdrojů při každém běhu. Na ostrém webu po publikování.
- [ ] V projektu CARS-EU upravit existující stránku „Historie stahování“ tak, aby `https://kontrolyaut.cz/api/public/aggregator-runs` načítala přes vlastní server s `AGGREGATOR_RUNS_ADMIN_SECRET`, nikoli přímo z prohlížeče; tento chat má k CARS-EU jen čtecí přístup.

- [x] Jednorázové dotažení Sauta: chráněný režim po osmi stránkách bez starých kontrol, deset skutečných navazujících dávek (80 stránek, 15 517 načtených, 11 920 nových inzerátů, bez chyb); v databázi 28 478 Sauto inzerátů / 28 390 aktivních, pokračování Škoda 600 000–999 999 Kč, posun 200. V prohlížeči 33 993 aktivních nabídek všech zdrojů; 86 testů prošlo. Pravidelný plán beze změny, opakovatelný režim na publikovaném serveru vyžaduje publikování.

Agregátor autobazarů na /srovnavac (od 26. 12. 2026 veřejný: v menu, patičce, na hlavní stránce, v mapě webu a indexovaný):

- [x] Plný provoz: odstraněno označení pilotní verze a zákaz indexace, doplněn titulek, popis, kanonická adresa a strukturovaná data; odkazy v menu, patičce, na hlavní stránce, v sitemap.xml a llms.txt; výzva ke kontrole technikem přímo na srovnávači.

- [x] Rozhodnuto: správa zdrojů v admin menu CARS-EU; první zdroj https://auto.bazos.cz/.
- [x] Úložiště: zdroje, inzeráty, historie cen, datum prvního a posledního výskytu, stav stažení.
- [x] Načítání z auto.bazos.cz (rubriky značek osobních aut) každou hodinu po částech; stažený inzerát = pravděpodobně prodaný.
- [x] Vyhledávání na /srovnavac a přehled cen a doby prodeje; ověřeno v prohlížeči i na mobilu.
- [x] Filtrování konkrétních vozů podle nájezdu od/do, ročníku, výkonu motoru v kW a typu paliva; hodnoty zůstávají v URL.
- [x] Řazení výsledků je samostatný ovládací prvek mimo formulář vyhledávacích parametrů; mění se okamžitě a hodnota zůstává v URL.
- [x] AI kontrola u každého inzerátu: sdílený formulář s předvyplněnými údaji, e-mailem a souhlasem; ověřen skutečný výsledek AI na telefonu, validace i otevření dalšího vozu.
- [x] Objednání kontroly technikem u každého inzerátu v nabídce: stávající objednávkový formulář s předvyplněným vozem a odkazem; poptávka je v CARS-EU označená jako „ze srovnávače“.
- [x] Průměrná inzerovaná cena a průměrná doba do stažení vedle mediánů; přepočet podle značky a modelu, ověřeno vůči databázovým datům i v prohlížeči.
- [x] Doba prodeje ze skutečných dat: od zveřejnění u zdroje do zmizení (střed mezi dvěma kontrolami); Bazoš pozná smazání podle přesměrování na hledání, Sauto podle stavu inzerátu.
- [ ] V administraci CARS-EU přidat do existujícího seznamu `aggregator_sources` také https://www.tipcars.com/; prázdný seznam používá výchozí Bazoš, Sauto a čekající TipCars.
- [x] Druhý zdroj https://www.sauto.cz/: veřejný výpis, parametry, pokračování stránkování a ověření; první načtení 240 inzerátů, zobrazení ověřeno na počítači i telefonu.
- [x] Zrychlit ověřování: 30 inzerátů na běh místo 24; další kontrola možná po 12 hodinách místo 20. Čekající zdroje neblokují rotaci funkčních zdrojů.
- [x] Četnost a stránky: číst `aggregator_interval_hours` (1–168 hodin, výchozí 3) a `aggregator_sauto_pages_per_run` (3–8 stránek, výchozí 6) z CARS-EU při každém běhu; hodinový plán kontroluje připravenost zdrojů, TipCars zůstává nejdříve po 12 hodinách.
- [x] Sauto: opraven zaseknutý kurzor na limitu 10 000; stránky po 200 inzerátech a 25 cenových pásem rozšiřují sběr bez neplatných posunů. Ověřeno 100 testy a skutečným čtením 6 stránek bez zápisu; ostré pravidelné načítání se spustí po publikování.
- [ ] V projektu CARS-EU změnit existující `aggregator_interval_hours` z 6 na 3 a přidat `aggregator_sauto_pages_per_run = 6` (popisek „Sauto – počet stránek na běh“, veřejně čitelné netajné nastavení, úprava jen administrátorem), zahrnout pole do skupiny Srovnávač a ověřit uložení obou hodnot. Tento chat má k CARS-EU jen čtecí přístup.
- [x] TipCars: napojení na oficiální XML-export hotové podle dokumentace (seznam povolených prodejců, časy změn, nabídky, fotky do vlastního úložiště, zmizení z úplné nabídky prodejce); ověřeno testy a proti chybové odpovědi skutečného exportního serveru.
- [ ] TipCars se zapne po vložení registračního kódu exportu do tajného údaje `TIPCARS_EXPORT_CODE` (čeká na schválení registrace u TipCars) a po publikování. Poté ověřit první skutečné načtení a domluvené časy stahování.
- [x] Srovnávač je publikovaný na kontrolyaut.cz/srovnavac a načítání běží také na ostrém webu.
- [x] Změny cen při opakované kontrole jednotlivého inzerátu: čte se aktuální cena, změna se zapíše do historie; inzerát se stálou cenou se ověřuje řidčeji (12 → 24 → 48 → 96 hodin), po změně ceny opět po 12 hodinách. Karta ukazuje, kdy byla cena naposledy ověřena. Na ostrém webu poběží po publikování.
- [x] Historie cen typů vozů (značka + model): denní záznam inzerovaných cen v databázi, průměr za poslední 3 měsíce. U každého vozu „Průměrná cena typu“ (prodané vozy = zmizelé inzeráty, blízké ročníky ±2 i celý model, srovnání ceny vozu s průměrem) a „Podobné vozy“ (stejná značka, model, palivo, ročník ±2). Ověřeno v prohlížeči i na telefonu; denní záznamy přibývají až s načítáním na ostrém webu po publikování.
- [x] Čtvrtý zdroj Arval (https://www.arvalauto.cz/nabidka-vozu/prodej/ojeta-vozidla/): veřejný výpis po 6 stránkách na běh (celá nabídka asi 665 vozů za zhruba den), cena s DPH, opakovaná kontrola ceny a prodeje přes detail vozu; ověřeno testy a čtením skutečných stránek, bez zápisu do databáze.
- [x] Arval je v seznamu `aggregator_sources` a na ostrém webu načten: po ručním obnovení 20. 12. 2026 má 324 aktivních inzerátů. U šesti skutečných vozů z různých stránek nabídky byla v prohlížeči ověřena shoda ceny, roku, nájezdu i odkazu s Arvalem.

- [x] Doplněno 44 chybějících modelů Arvalu a jejich rozpoznávání při načítání nových inzerátů. Průměrné ceny a podobné vozy ověřeny na skutečných kartách Kia ProCeed a Cupra Formentor i na telefonu; srovnání zahrnuje všechny zdroje včetně Arvalu.

- [x] Sbazar: veřejné JSON rozhraní osobních aut, 8 nejnovějších + 16 postupně procházených detailů na běh, fotografie, parametry a napojení na historii cen i ověřování zmizení. Skutečný zkušební běh načetl 24 vozů bez zápisu; aktivace čeká na sdílený seznam CARS-EU a publikování.
- [ ] Aktivovat Sbazar přidáním https://www.sbazar.cz/ do seznamu zdrojů v administraci CARS-EU a publikováním; čeká na úpravu sdíleného seznamu v projektu CARS-EU.
- [x] Annonce: načítání osobních aut, cen, parametrů, fotografií a opakovaných kontrol; jeden nový a tři rotující výpisy na běh. Ověřeno 80 skutečných nabídek bez zápisu, shoda tří detailů a 97 testů; sdílený seznam zatím Annonce neobsahuje.
- [ ] Aktivovat Annonce přidáním https://www.annonce.cz/auto-moto.html do sdíleného seznamu zdrojů v CARS-EU a publikováním; čeká na úpravu seznamu v projektu CARS-EU.

- [x] Chytré dělení Sauta: hlavní značky × široká cenová pásma, automatické zúžení hustých pásem, doplňkový průchod všemi značkami a využití zbytku dávky po konci pásma; testy a skutečné čtení 8 stránek (1 580 různých inzerátů, pokračování Škoda do 299 999 Kč na posunu 1 400). Ostré načítání novým postupem začne po publikování; četnost spouštění a 30 opakovaných kontrol zůstávají beze změny.

- [x] Přepsané inzeráty (jiné auto pod stejným číslem): kontrola shody značky a modelu při ověřování Bazoše i při načítání výpisů; původní vůz se uzavře jako stažený, nový začíná s čistou historií cen. Vyčištěna Kia Sorento č. 227334631 a 12 dalších přepsaných nabídek z Bazoše. Kontrola při ověřování poběží na ostrém webu po publikování.
