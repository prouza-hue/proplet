# Spojky v Propletu 4.14.1

Spojky mohou začít slovem nebo dvojicí kartiček. Chybná dvojice ponechá správně nalezené slovo vyznačené pro další pokus. „Napovědět dvojici“ doplní kartičky a započítá se jako nápověda. Vysvětlení hotové spojky se rozbalí u článku řetězu. Pořadí hráčů, časomíra a odměna za první dohrání se nemění.

## Přechod mezi vydáními

Rozvrh i všech 104 identit jsou stejné. Pro přepnutí 22. nebo 23. prosince 2026 zůstává beze změny prvních osm vydání včetně úterní desky z 22. prosince. Nová sada zahrnuje 96 desek od 24. prosince 2026 do 8. června 2027 včetně. Nové pondělní vydání je lehké, úterní a čtvrteční střední a sobotní těžké. U původních desek se štítek zpětně nepřidává.

Při změně vydání po půlnoci zůstává otevřená deska spojená se svým ID. Při dalším uložení se přenáší její postup, i když se mezitím na Domů nabízí nová. Nepotvrzené nálezy a nápovědy jsou oddělené podle účtu. Synchronizace postupu sama nepřidává XP ani nevytváří soutěžní čas.

Domů, Pondělní novinky a vydávání Zápletky zůstávají zachované. Spojky nemají druhou vánoční rozesílku. Starší společná pozvánka Spojek a Tajenky počká po dobu vánoční pozvánky od 24. do 26. prosince.

## Ochrana obsahu

Historická JSON slouží jako výchozí podklad pro prvních osm vydání a reprodukovatelné veřejné testy. Další původní záznamy jsou historické ukázky. Od devátého vydání je v produkci určující chráněná sada `data/spojky_release_20261222.enc`. Server ji otevírá v paměti s odděleným produkčním tajemstvím `PROPLET_SPOJKY_20261222_KEY`. Prohlížeč dostane jen vydání určené pražským kalendářem. Náhled bez klíče nemůže hráčům nabídnout nahrazenou budoucí desku se stejnou identitou.

Před novým vydáním ověř datum přepnutí v Praze, zachovej již zveřejněné desky včetně pořadí kartiček, tras a ID. Sestav zdroj i banku v soukromé pracovní kopii. Nástroj `tools/generate_spojky_crossings.py --check` porovnává právě přítomné zdroje, proto jej pro skutečnou sadu spouštěj nad redakční kopií. Produkční sestavení přes `tools/check_spojky_release.py` ověřuje chráněný soubor, návaznost na původní rozvrh, platnost cest i rozložení nových obtížností. Do veřejné větve neposílej rozbalenou sadu ani klíč.

Pokud by se přepnutí posunulo na 24. prosince nebo později, je potřeba připravit banku znovu podle skutečně vydaného obsahu. Po premiéře první upravené desky se při opravě klienta musí ponechat odpovídající verze serverové banky. Obnovení starého zadání pod stejným ID by mohlo porušit návaznost rozehrané hry.
