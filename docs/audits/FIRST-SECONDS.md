# První sekundy Volné hry

Kandidát 4.13.5. Vychází z 0aa0482a a zachovává přímý vstup, přiřazení desky i původní význam pokynu a spojení. Bez změny databáze. Samostatně schválit a po vydání zaznamenat přesný čas a client_release.

## Co měříme

Všechny nové signály používají původní product_events, frontu se stabilním UUID a předponu `first_steps_v1_direct_`. Nevkládají do ní slova, souřadnice ani vlastní identifikátory lidí. Atribuce se dál řídí souhlasem. Při zamítnutí zůstává hra funkční. Nepřítomnost kampaně má hodnotu unknown.

| Signál | Význam |
| --- | --- |
| requested | Klient spouští žádost o první desku. Serverové potvrzení je nadále first_board_experiment_assigned. |
| data_ready | Volání skutečného startGame dostalo desku s písmeny, maskou a řešeními. Obě časné fáze mají pouze identitu, desku a first_steps_run_id. |
| first_board_experiment_started | Původní jméno bez předpony. Vznikl interní herní stav, registrace pokusu na serveru běží nezávisle. |
| rendered | V DOM je očekávaný počet písmen. |
| available | Aktivní běžící hra v popředí, vstupní modul, viditelná plocha, každé pole ve viewportu a jeho střed dostupný pro dotyk. Kontrola neprokáže, kam se člověk dívá. |
| touch / repeat_tap | Prohlížečem potvrzený přijatý stisk na písmeni / druhé odevzdání jediného písmene. Samostatné klepání ve Volné hře slovo neskládá. |
| drag / link | První spojení sousedů s původním aktivním pokynem / bez něj. Počítat společně jako jeden krok. |
| move / short | První odevzdání alespoň dvou písmen / odevzdání dvou nebo tří. Zrušení ukazatele není tah. |
| invalid | Rozpoznávač zamítl pokus o nejméně čtyřech písmenech mimo cíle. Výpadek rozpoznávání zůstává neznámý. Uznané slovo mimo řešení má původní valid_nonsolution_detected. |
| correct | První přijaté cílové slovo. Srovnat s first_correct_ms pokusu. Skutečné dokončení ověřit přes completed_at a oddělené completion_received_at, proti události first_board_experiment_completed. |
| idle_5 / idle_15 | Alespoň 5 / 15 sekund pozorované souvislé dostupnosti bez dotyku písmene. Omezený vzorek stavu, velmi krátké překrytí mezi kontrolami může uniknout. |
| interrupted | Jednou za doložený důvod v průchodu. navigation, paused, blur, hidden a pagehide rozlišují změny stavu, obscured a not_visible dostupnost, input_missing a attempt_failed technický problém. Neznamená ukončení hry. Chyba načítání má původní entry_board_load_failed. |

Událost available obsahuje open_ms od začátku navigace aktuálního dokumentu. Na touch, move, correct a dokončení je since_available_ms od prvního zpřístupnění tohoto pokusu včetně času mimo aplikaci, pokud je uložený a v rozsahu 0 až 24 hodin. Herní čas zůstává samostatný. Při obnově přes jiný klientský release číst také changed_release. Skrytí a změny vlastníka neumožňují zaručit doručení všech zpráv. Při nedostupném úložišti, úplném zavření nebo po vypršení sedmidenní fronty mohou data chybět. Jednou lze bezpečně zopakovat registraci téhož pokusu po síťové chybě pod týmž vlastníkem.

## Odečet a návrat

V [dotazu](FIRST-SECONDS-READOUT.sql) nastav from_local na okamžik nasazení v Praze. Pro první 10, 25 nebo 50 přiřazení použij take_n, po týdnu a dvou týdnech nastav výlučnou hranici until_local. Nezralé průchody ponech v celku a do výsledku za 24 hodin počítej jen mature_24h. Pro meziobdobní srovnání použij core_wins_24h podle původního DIRECT-ENTRY-READOUT, rozšířený any_wins_24h zahrnuje i doložené Spojky. Souhrn a rozpady podle verze či zdroje se nesčítají.

Vyhodnoť počet prvních slov, prvních dokončení a všech dokončení do 24 hodin proti počtu způsobilých. Sleduj také dostupnost, dotyk, spojení, odevzdání a mediány. Největší rozdíl v počtech nemusí znamenat odchody. Nejdřív prověř missing_signals, check_link, extra_rows a technical. U starých klientů bez měření čti word_on_attempt jako existenci slova bez průkazného okamžiku nálezu. Nuly nových kroků při measured = 0 jsou nedostupná data.

Před sloučením stačí PR uzavřít. Po schváleném nasazení při regresi vrátit změnový commit, obnovit konzistentní odkazy v HTML, theme-init, app.js a sw.js a vydat pod čerstvou revizí. Zachovat historii i konfiguraci přímého vstupu. Po návratu v dotazu ohraničit měřené releasy. Žádné zpětné dopisování událostí.
