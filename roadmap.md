# Roadmap

Agregátor autobazarů na /srovnavac (skrytý, bez odkazu v nabídce, noindex):

- [x] Rozhodnuto: správa zdrojů v admin menu CARS-EU; první zdroj https://auto.bazos.cz/.
- [x] Úložiště: zdroje, inzeráty, historie cen, datum prvního a posledního výskytu, stav stažení.
- [x] Načítání z auto.bazos.cz (rubriky značek osobních aut) každou hodinu po částech; stažený inzerát = pravděpodobně prodaný.
- [x] Vyhledávání na /srovnavac a přehled cen a doby prodeje; ověřeno v prohlížeči i na mobilu.
- [x] Průměrná inzerovaná cena a průměrná doba do stažení vedle mediánů; přepočet podle značky a modelu, ověřeno vůči databázovým datům i v prohlížeči.
- [x] Doba prodeje ze skutečných dat: od zveřejnění u zdroje do zmizení (střed mezi dvěma kontrolami); Bazoš pozná smazání podle přesměrování na hledání, Sauto podle stavu inzerátu.
- [ ] Čeká na úpravu v projektu CARS-EU: položka nastavení `aggregator_sources` (seznam adres) v Kontroly aut — Nastavení; do té doby se používají výchozí zdroje Bazoš a Sauto.
- [x] Druhý zdroj https://www.sauto.cz/: veřejný výpis, parametry, pokračování stránkování a ověření; první načtení 240 inzerátů, zobrazení ověřeno na počítači i telefonu.
- [ ] Zpřesnit parametry (rok, nájezd, model) čtením detailu inzerátu — nyní jen z názvu a krátkého popisu.
- [ ] Zveřejnění na kontrolyaut.cz/srovnavac čeká na výslovný pokyn k publikování; hodinové načítání na ostrém webu poběží až po něm.
