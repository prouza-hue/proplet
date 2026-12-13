# Volná hra a Pondělní novinky

13. 12. 2026. Kandidát 4.13.0 vychází z produkčního commitu ce10e54e5e39566718c913b70522f1c0c91a9077. Identická pracovní kopie měla strom 073b51e695dac6729f1dafe9ccd3703d3382d8da. Vydání vyžaduje samostatný souhlas. Žádné nové odesílání zpráv, migrace, změny XP, placené služby ani změna časového plánu automatizace.

| Obtížnost | Hned | Nově vyrobené přírůstky k pondělkům | Každé pondělí od 21. 12. včetně původních desek |
|---|---:|---:|---:|
| Snadná | 0 | 7 | 2 |
| Střední | 0 | 7 | 2 |
| Těžká | 0 | 8 | 2 |
| Mozkožrout | 140 | 28 | 4 |
| Mozkomor | 160 | 40 | 4 |
| Mozkokalypsa | 140 | 40 | 4 |
| Celkem | 440 | 130 | 18 |

Pětka 14. 12. zůstává beze změny. Deset následujících pondělků zahrnuje 50 dříve připravených a 130 nově vyrobených desek. Poslední pokryté pondělí je 22. 2. 2027, další připadá na 1. 3. Původní ID, čísla úrovní, termíny, slova a cesty jsme zachovali i u rezervovaných pětic. Pořadí releaseIndex se změnilo pouze u zatím nevydaných dávek od 21. 12. Nové ID používají g6-winter nebo g6-weekly. V každé osmnáctce se každé cílové slovo objeví nejvýše jednou. Desky zůstávají ve Volné hře i po skončení týdne.

## Proč tato skladba

U hráčů, kterým zbývá méně než 50 desek, s pěti aktivními dny za 30 dní a aspoň 20 prvními dokončeními v řadě od 2. 11., činilo mediánové tempo nejtěžších řad 18,3, 17,1 a 17,1 desky týdně. První velká várka překlene okamžitý nedostatek. Čtyři týdenní přírůstky na řadu samy toto tempo nepokryjí. Podle stavu k 12. 12. a při vydání v prosinci vychází za osm týdnů při nulovém využití Archivu pokrytí u 5 ze 6, 9 z 9 a 5 ze 7 hráčů. Po deseti týdnech u Mozkožrouta rozhoduje Archiv. Bez něj je to 0 ze 6, při plném využití 5 ze 6. Nejde o předpověď návratnosti. Po 7, 14 a 30 dnech porovnat jedinečná první dokončení, zásobu, návraty a pokračování v Archivu. Další velkou várku plánovat podle čerpání, nezaměňovat zásobu pondělních balíčků se zásobou hráče.

## Slovník a výrobní kontrola

- Lexikon v3 zůstává beze změny. Přidali jsme 620 redakčně vybraných hesel z rozpoznávaného slovníku. Podle délky jde o 372 osmipísmenných, 116 devítipísmenných a 132 desetipísmenných slov. Použito 619 nových hesel. Nemění se platnost bonusových slov ani hodnocení starších výsledků. Redakci provedla AI.
- Výroba ponechává původní stupnici obtížnosti, parametry cest, rozestupy a limity četností. Kontrola zahrnuje obě pondělní banky, soukromé rezervy a všech 879 přípustných řešení 800 archivních desek. Filtr zahazuje páry s nejméně třemi společnými slovy při alespoň 70% překryvu větší sady. Mřížky stejných rozměrů porovnáváme v osmi orientacích s prahem shody 85 % většího počtu aktivních polí.
- U Mozkokalypsy vybíráme slova před rozmístěním, hlídáme i dvojice a obměňujeme sousední cesty. Na 180 deskách vzniklo 180 různých rozložení i po odstranění rotací, zrcadlení a obrácení cest. U 149 se rozložení neobjevilo v dřívějších 200 deskách. V 900 osmipísmenných pozicích je 789 různých slov, tedy 87,7 % oproti 68,6 % v listopadu. Žádná z 16 380 dvojic cílových slov se neopakuje. Hodnoceno 4 705 řešitelných umístění s minimem 16 na desku a 48 pro 36 zvlášť kontrolovaných koncovek. Model koncovky nenahrazuje měření při skutečném hraní.
- Výrobní řešič používá trie a nezávislá kontrola používá prefixové množiny a jiné prohledávání pokrytí. Obojí pro všech 570 desek s konečným slovníkem 103 837 tvarů. Každá deska má jediné úplné pokrytí i jednoznačné cesty k cílům. Ověřená sada má 3 529 různých cílů. Nejčastější slovo se objevuje pětkrát.
- Důkazní soubory manufacture.json.gz a verification.json obsahují přesné vstupy, otisky a výsledky. production-boundaries.json uložené původní otisky. Při kontrole integrace test_winter_release.py porovnává všechna vydávaná písmena a řešení s ověřenou sadou, včetně přejmenování 130 plánovaných přírůstků. Výrobní metadata nejsou součástí herních dat.

## Technická návaznost

Pro opětovné ověření nad původním stavem použít čistý strom výchozí revize, doplnit tools/winter a lexicon.json z tohoto PR, Python 3.12 a wordfreq 3.1.1. Předem ověřené pole z manufacture.json.gz rozdělit podle difficulty ve stávajícím pořadí do ../winter-build/{difficulty}.json. Hodnotu editedBoards z verification.json uložit vedle jako edits.json. Následuje `python -m tools.winter.verify --reviewed` po redakci a `python tools/winter/integrate.py --dry-run` před ostrým lokálním sestavením. Pro výrobu od začátku slouží tools.winter.manufacture, tools.winter.mk_run a pak tools.winter.editorial v pořadí před společnou kontrolou. Časové limity výroby mohou změnit výběr kandidátů. Nové výsledky vždy posoudit samostatně.

Další pondělky importuje `python -m tools.extend_rolling_reserve --weeks 1 --verified-dir ../weekly-build`. Vyžaduje dokončenou a ověřenou šestici řad a doklad o redakci, bez --apply pouze kontroluje. Při příštím doplňování počítat s 18 deskami na týden.

Ve velikosti gzip úrovně 6 roste úvodní soubor z 38 550 na 41 888 B, plná banka z 658 057 na 780 401 B. Jde o kompresi souborů, skutečný přenos se může lišit. Server publikuje jen odemčenou část rezervy. Keš aplikace je verzovaná společně s klientem. Lokální Chrome s emulací mobilu ověřil přechod ze 4.12.5 u rozehrané hry, zachování 202 testovacích výsledků i následný start bez serveru a spuštění týdenní Mozkokalypsy. Náhledy okna jsme kontrolovali na šířkách 320 až 1 280 px, skutečnou první osmnáctku na šířkách 390 a 832 px.

Okno s nabídkou se samo zobrazí nejvýše jednou v daném profilu a prohlížeči během prvních 30 dní. Rozehrané nebo dokončené zimní desky potlačují nabídku i po synchronizaci. Samotné zavření se nepřenáší na jiné zařízení. Hra i dříve domluvené nabídky mají přednost. Další pondělky okno nevyvolávají.

Při potížích po vydání ponechat nová ID i uložené hry. V případě chyby okna nebo výběru vrátit jen dotčenou část klienta s novou revizí shellu. Před prvním odehráním lze vrátit celé nasazení na předchozí verzi. Po rozehrání nových desek neopakovat ani nepřepisovat výsledky, zachovat doručené desky a opravit problém dopředně.
