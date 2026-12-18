# Roadmap

Agregátor autobazarů na /srovnavac (skrytý, bez odkazu v nabídce, noindex):

- [x] Rozhodnuto: správa zdrojů v admin menu CARS-EU; první zdroj https://auto.bazos.cz/.
- [x] Úložiště: zdroje, inzeráty, historie cen, datum prvního a posledního výskytu, stav stažení.
- [x] Načítání z auto.bazos.cz (rubriky značek osobních aut) každou hodinu po částech; stažený inzerát = pravděpodobně prodaný.
- [x] Vyhledávání na /srovnavac a přehled cen a doby prodeje; ověřeno v prohlížeči i na mobilu.
- [ ] Čeká na úpravu v projektu CARS-EU: položka nastavení `aggregator_sources` (seznam adres) v Kontroly aut — Nastavení; do té doby se používá výchozí Bazoš.
- [ ] Další autobazary: každý web potřebuje vlastní čtení výpisu; přidat po zadání konkrétních adres.
- [ ] Zpřesnit parametry (rok, nájezd, model) čtením detailu inzerátu — nyní jen z názvu a krátkého popisu.
- [ ] Zveřejnění na kontrolyaut.cz/srovnavac čeká na výslovný pokyn k publikování; hodinové načítání na ostrém webu poběží až po něm.
