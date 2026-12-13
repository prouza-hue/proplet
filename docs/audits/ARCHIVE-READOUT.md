# Jak vyhodnocovat Archiv

Soubor [ARCHIVE-READOUT.sql](ARCHIVE-READOUT.sql) jen čte produkční netestovací záznamy. Výchozí interval je čtrnáct uzavřených pražských dní. Pro opakovaný odečet zadejte v první části dotazu pevné hodnoty `first_day` včetně a `until_day` bez posledního dne. Po případném vydání porovnávejte celé dny na obou stranách změny. První neúplný den vynechte.

| Řádek `kind` | Co počítá |
|---|---|
| `free_exhausted` | Hráč narazil na potvrzený konec dané obtížnosti. Při návratu nemusí být znám den, kdy ji skutečně dokončil. |
| `archive_offer_shown` | Zobrazení nabídky. `used_offer_24h` vyjadřuje počet hráčů, kteří do 24 hodin nabídku využili. |
| `archive_opened` | Otevření katalogu, nikoli odehraná hra. |
| `archive_selected` | Výběr archivní desky s vazbou na pokus, včetně pokračování rozehrané hry. |
| `archive_started` | Začátky skutečných pokusů podle `puzzle_attempts.started_at`. |
| `archive_completed` | Dokončení podle `puzzle_attempts.completed_at`, bez ohledu na datum spuštění a čas synchronizace. |

Zdroj `free` označuje běžnou cestu z Volné hry. `result` znamená nabídku po dokončení celé obtížnosti, `return` nabídku již vyčerpané řady v přehledu. `catalog` je ruční výběr v Archivu, `next` pokračování v něm. Bez doložené vazby ponecháváme zdroj pokusu jako `unknown`. Dřívější vstupy ani chybějící události nenahrazujeme odhadem.

## Čtení výsledků

- Pro celkový počet hráčů použijte řádek se zdrojem i obtížností `all`. Pro jednotlivé obtížnosti nechte jen zdroj `all`. Dílčí řádky se překrývají, nesčítejte je. `people` představuje unikátní účty a dosud anonymní instalace. `still_anonymous` je jejich dosud anonymní podmnožina. Po převodu postupu se starší historie může spojit s účtem. `auth_at_event` uchovává stav při pořízení události, nerozhoduje o vlastnictví pokusu.
- `observations` je počet událostí nebo u posledních dvou řádků počet pokusů. Při pokračování ve stejném pokusu nepřibývá další start. Při skutečném opakování desky vzniká další pokus. Archiv zůstává součástí Volné hry, takže ho k Volné podruhé nepřičítáme. Pro srovnání v čase jej určují identifikátory edice `free-gen3-v1` od 001 do 200 v řadách e, m, h, x. Start ani dokončení neposíláme znovu jako produktovou událost.
- U běžné nabídky je využitím otevření katalogu, u přímé výběr desky se stejnou obtížností a zdrojem. Vazba na nabídku vychází ze stejného hráče, zdroje, případné obtížnosti a času. Není to důkaz konkrétního kliknutí. Původ skutečné hry se připojí jen při přesné shodě hráče, ID desky a ID pokusu. Rozhoduje první pozorovaný výběr tohoto pokusu.
- U `free_exhausted` je `other_difficulty_24h` počet hráčů, kteří během následujících 24 hodin zahájili i dohráli běžnou Volnou jiné obtížnosti. U obou 24hodinových metrik je jmenovatelem `eligible_24h` příslušného řádku.
- Návrat D1 a D7 vyžaduje dohrání Denní nebo Volné přesně další den či sedmý den. Dělte pouze počtem se zralým oknem `eligible_d1` nebo `eligible_d7`. Výchozí okamžik je vždy první výskyt v období u stejného hráče, typu, zdroje a obtížnosti. V souhrnu stačí splnit podmínku u jedné takové kombinace. Měření před zavedením událostí, chybějící řádky ani neúplná okna nevydávejte za nulový zájem.

## Srovnání před vydáním

V období 15.–28. listopadu 2026 dohráli tři hráči 35 archivních her. Od 29. listopadu do 12. prosince čtyři hráči dohráli 64, z toho jediný hráč 57. Počet otevření a využití nabídky tehdejší klient neukládal. Při čtení po 7, 14 a 30 dnech oddělte nově příchozí od stávající skupiny a uveďte i koncentraci her. Vliv svátků, akvizice a nových pondělních sad nelze z pouhé časové návaznosti oddělit.
