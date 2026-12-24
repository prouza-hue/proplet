# Zápletka a Domů v Propletu 4.14.0

## Vydání

Hlavní navigace používá Domů. Rozvrh je pod tlačítkem Týden v kartě Denní výzvy. Volná hra má vlastní vstup i k rozehrané desce. Hned vedle ní zůstávají Pondělní novinky s postupem v aktuální várce, dokud zbývá některá nevyluštěná deska. Po jejím dokončení se na stejné místo vrátí Archiv. Přes Hrát je Archiv dostupný pořád. Do premiéry se o řádek slovních her dělí Tajenka a Spojky.

Prvních šest Zápletek vychází 24. 12. 2026 v 00.00 v Praze. Po dvou od každé obtížnosti. Další vycházejí obden od 26. 12. do 17. 1. 2027 včetně, vždy po jedné. Střídají se Pro pokročilé, Pro mistry a Na pohodu. Každá obtížnost se vrátí za šest dní. Předchozí partie zůstávají dostupné. Změna data nepřeruší rozehranou hru.

- `GET /api/zapletka` vrací pouze vydané partie z neveřejné banky a datum dalšího vydání. Rozhoduje pražský den na serveru. Veřejný klient nemá parametr pro změnu data. Podporovaný vstup je `/?open=zapletka`.
- `POST /api/zapletka/result` vyžaduje ověřený účet. Server kontroluje vybrané intervaly v jednotlivých větách a uznané rozuzlení. Odesílají se souřadnice nálezů a správná odpověď z redakčního seznamu. Rozepsané ani chybné tipy se neukládají do měření.
- Od verze 4.14.5 se přihlášenému hráči přenášejí nálezy, použité nápovědy, dostupnost dalšího tipu, uspořádání slov i písmen na zkoušku a výhry. Hra ukládá tahy i v prohlížeči a po připojení je odešle na účet. Starší rozehrávka se přenese při otevření aktualizované hry v původním prohlížeči. Host hraje místně a při přihlášení může svůj postup převzít.
- `POST /api/zapletka/progress` přijímá souřadnice nálezů a číselné údaje pro vydané partie. Po výhře může obsahovat i ověřené rozuzlení. Chybný ani rozepsaný tip se neposílá. O přístup k účtu se stará stejná autentizace jako u výsledků. Migrace `20261224221202_zapletka_progress.sql` doplňuje samostatné soukromé úložiště se smazáním při zrušení účtu.
- Při souběhu se spojí různá nalezená slova z obou zařízení. Stejné slovo ani jeho jiná uznaná podoba neodemkne nový pokus. Po čtyřech nálezech lze tipovat bez omezení. První výhra zůstává stejná i po doplnění zbývajících slov. U starší výhry doložené jen připsáním XP se zobrazí výsledek bez domyšlených nálezů. Dodatečná synchronizace z původního zařízení je doplní. Samotné ukládání postupu nepřipisuje XP ani soutěžní body.
- Oznámení v aplikaci používá společnou frontu a místní záznam o zobrazení. Přímý odkaz i osobní pozvánka mají přednost. Vánoční varianta platí 24.–26. 12., krátké představení hry pak do 3. 1. V ranním okně 24. 12. 08.00–09.00 v Praze vánoční zpráva nahradí obvyklé upozornění jen u způsobilých odběratelů se souhlasem s novinkami. Zachovává stejnou rezervaci. Nepřidává se další čas rozesílky.

## XP a soutěže

| Obtížnost | XP za první výhru |
|---|---:|
| Na pohodu | 100 |
| Pro pokročilé | 150 |
| Pro mistry | 200 |

Výhra po prvním nálezu má stejnou hodnotu jako po čtyřech. Nápověda ji nesnižuje. Při netrefeném tipu se další pokus otevře dalším nálezem. Po čtvrtém nálezu už počet tipů není omezen. Pozdější dohledání ostatních slov ani opakování nedává další XP.

Každému účtu náleží jediná odměna na desku. Hodnotu a okamžik připsání stanoví databáze. V té chvíli se uloží také příslušnost k týmu. Osobní pořadí, týmové výsledky, týdenní vítězství a měsíční Další hraní vycházejí ze stejného záznamu. Zápletka nemění sérii Denní výzvy.

Za devět vybraných prosincových vydání náleží navíc po 20 bodech do měsíční soutěže jednotlivců, pokud server výhru potvrdí do konce prosince. Po vyčerpání 6 000 XP v Dalším hraní tyto body stále platí. Prosincové maximum se při premiéře změní z 3 650 na 3 830. Dvě ze tří i Hra týdne dál používají původní režimy. Výhra poprvé potvrzená v lednu dostane XP v lednu, bez přímých prosincových bodů. Při opakovaném přenosu zůstává datum původního potvrzení.

## Provoz a kontrola

Produkční databázi nejprve rozšíří migrace `20261221082701_zapletka_release_awards.sql`. Před vydáním klienta ulož schválenou banku do `proplet_private.zapletka_editions` z oddělených redakčních podkladů. Porovnej všechna ID, pořadí, data a počty s `content/zapletka/vydani.json`. Nezveřejňuj skutečné podklady a budoucí odpovědi v Gitu. Ověř hlavičku `Cache-Control: no-store`, termín další partie, přístup hosta a obnovu nainstalované aplikace. Před premiérou musí být veřejný katalog prázdný.

Každá nová partie má stálé ID podle obtížnosti a původní pozice. Do banky ji vkládej až po redakční kontrole včetně alternativních tipů, kontroly přesahů slov a zkoušky bez znalosti řešení. Při drobné opravě zadání neměň identitu. Další plánovaný termín po první sadě připadá na 19. ledna pro pokročilé.

Na lokálním počítači a v CI se používají smyšlené desky z `tests/fixtures/zapletka/bank.json`. Příklady ověřují tytéž hranice vydání i typy odpovědí. Testy API a fronty odměn jsou v `tests/current`, browserové průchody v `tools/test_zapletka_browser.py` a `tools/test_zapletka_launch_browser.py`. Izolovaný PostgreSQL test `supabase/tests/zapletka_awards.sql` zahrnuje i přesun mezi týmy, prosincový limit a přelom roku. Skutečné desky podléhají samostatné místní kontrole.

Při chybě aplikace se vrať k poslednímu funkčnímu společnému sestavení webu a API. Zachovej serverové odměny a místní klíče, aby se dal po opravě obnovit postup. Při výpadku katalogu a bez místní kopie musí jít dál hrát ostatní hry.

## Anketa po výhře

Hráčům, kteří už vyřešili alespoň jednu Zápletku, nabídneme od **27. prosince 2026** do **2. ledna 2027 včetně** na Domů krátkou anketu. Rozhoduje pražský čas. Začíná o půlnoci na 27. prosince, končí o půlnoci na 3. ledna. Termín ověřuje server. Otevření ani ukončení nevyžaduje ruční zásah nebo samostatnou úlohu.

Anketa má tři povinné volby. Ptá se na oblibu hry, četnost vydávání a obtížnost. Hráč může připojit vzkaz o nejvýše 300 znacích. Nic se nevybírá předem. Křížek nebo návrat zavře anketu bez odeslání. Při výpadku spojení zůstane formulář vyplněný a odeslání lze zopakovat.

- Stačí i předčasná výhra po jednom nálezu. Pouhá rozehrávka nestačí. Na účtu se výhra ověřuje z odměny nebo správně vyřešeného rozuzlení. Hosta pozná hra podle výhry v místním uložení.
- Anketa používá frontu oznámení. Přednost má vánoční pozvánka a v jedné relaci se nenabídnou obě okna. Anketa se otevře pouze na Domů. Při hře se neukazuje a nic se neposílá do telefonu.
- `POST /api/zapletka/poll` vybírá účet výhradně podle přihlášení. Dokud hráč zůstane hostem, nabídka je svázaná s jeho prohlížečem. Při přihlášení se jeho lístek převede k účtu. Na účtu se nabídka neopakuje ani po zavření bez odpovědi. Odpovědi se nezapisují do místního úložiště nebo analytiky.
- Pro soukromé vyhodnocení slouží [souhrnný dotaz](../../supabase/reports/zapletka_poll.sql). Vrací účast a rozložení voleb bez jmen, identifikátorů a obsahu vzkazů. Podklady pro jednotlivé hlasy jsou pouze v neveřejné tabulce. Podíl odpovědí se počítá ze zobrazených anket, podíly variant otázky z odeslaných hlasů. Výsledky vypovídají o hráčích, kteří Zápletku dohráli a odpověděli.
