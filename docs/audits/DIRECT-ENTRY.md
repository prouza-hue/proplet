# První vstup bez tréninku

Po zapnutí dostane každý způsobilý nový hráč při běžném online vstupu dosavadní variantu B. Otevře se první Volná hra g4-e-009 a po dohrání pokračuje obvyklá nabídka uložení výsledků. Trénink 3×3 a jeho odměna se při tomto vstupu přeskočí. Dosavadní přiřazení, rozehrané hry, běžné návraty a vlastní vstupy přes odkazy používají zavedená pravidla.

## Zapnutí při startu kampaně

Nasazení migrace připraví vypnutý produkční přepínač. Po nasazení ověř dostupnost aplikace, produkční `entryExperimentEnabled` z `/api/config` a vypnutý řádek v databázi. Produkční nastavení `PROPLET_ENTRY_EXPERIMENT_ENABLED=1` musí být aktivní pro dosavadní vstupní API. Operátor spustí následující příkaz při startu kampaně.

```sql
UPDATE proplet_experiment_internal.entry_direct_control
SET enabled=true, starts_at=coalesce(starts_at,clock_timestamp())
WHERE environment='production' AND NOT enabled
RETURNING starts_at,enabled;
```

Při potížích lze stejný produkční řádek přepnout na `enabled=false`. Tím se pro nové návštěvy po uzavřeném listopadovém náboru vrátí obvyklý vstup s tréninkem. Již přiřazený rozpracovaný vstup se dokončí v původní podobě. Opětovné zapnutí zachová první čas spuštění.

## Měření

`DIRECT-ENTRY-READOUT.sql` počítá produkční netestovací přiřazení tohoto spuštění, selhání načtení a dokončení skutečné hry do 24 hodin. Pro podíl používej `completed_24h / observed_24h`. Do jmenovatele patří všichni přiřazení, jimž už uplynulo celých 24 hodin. Počítají se Volná hra, Denní hra, Denní Extra a Tajenka. Spojky zatím ukládají dokončení jen v zařízení. Změny proti dřívějšímu provozu popisuj s ohledem na rozdílnou návštěvnost kampaně.

Pokyn „Táhni přes sousední písmena.“ se týká nové přímé návštěvy. `DIRECT-GESTURE-READOUT.sql` rozlišuje přijetí pokynu a první spojení dvou sousedních políček, každé jednou na přiřazený průchod. Pro Release B vyber řádek s příslušným `client_release`. Chyby načtení sleduj ze všech přiřazení, včetně těch, kde se deska vůbec neotevřela. Dokončení první desky počítej jako `first_board_completed_24h / coach_observed_24h`. Při nulovém jmenovateli čekej na dozrání kohorty.

Medián času do prvního správného slova vychází z aktivního herního času u pokusů s uloženým prvním slovem. Vedle mediánu čti i počet těchto pokusů. `first_board_resume_signal` zachycuje příznak obnovy, nikoli jistý návrat hráče. Dříve jej vytvářela i prázdná odpověď časomíry při prvním spuštění. I v nové verzi se tentýž signál používá při přepnutí režimu Klid. Prohlížeč přesný okamžik opuštění spolehlivě nepotvrdí. `last_signal_within_30s` je zástupný ukazatel pro nedokončené, znovu neotevřené pokusy se zaznamenanou poslední aktivitou během prvních 30 sekund po startu a s odstupem alespoň 24 hodin od přiřazení. Pokusy bez této informace zůstávají nezapočtené.

## Kontrola přímého vstupu 13. 12. 2026

Výchozí 4.13.0 (`cdfd94a`), odečet k 10.30.43 UTC. U 30 přiřazení bez účtu, staršího dokončení základní hry nebo Extra a bez app_open staršího než den je 17 pokusů na zařízení. Z nich 15 má přesně shodnou instalaci, průchod a ID pokusu. Původní porovnání klientského času se serverem našlo jen 10. Největší záporný rozdíl byl 6,58 s. Upravený dotaz povolí u klientských událostí dvouminutovou odchylku před přiřazením. Skutečný start vyžaduje ve 24 hodinách podle serveru. Tři propojené pokusy s prvním slovem a jedno dokončení. Výchozí úzký výběr se liší od všech přiřazení v pravidelném přehledu. Dva další pokusy nelze vydávat za zobrazení desky. Čas prvního slova je herní, bez samostatného času přijetí nelze omezit pozdější dohrávky na 24 hodin.

V kandidátu 4.13.1 událost direct_coach čeká na viditelný pokyn a dosažitelné pole po odeznění načítání. Starší verze hlásila vložení prvku. Ani nové měření není důkazem přečtení. Porovnávat podle verze. Úplné zavření prohlížeče nebo ztráta připojení může záznam stále přerušit.

Na čistém profilu v lokálním Chromiu na 320 × 568 a při emulaci 390 × 622 lišta překrývala spodní řadu. Dotyk přes BOBR se nepovedl, po odmítnutí ano. Kandidát ponechá volbu na návrat do menu, bez předchozího spuštění reklamního měření. Ověřit přes tools/test_first_board_challenger_browser.cjs se zablokovaným puzzles.json, návrat a obě volby. Není to test skutečné aplikace Instagram.

Návrat před vydáním uzavřením změny. Po vydání vrátit změnový commit a sjednotit revize aplikace i PWA v nové opravné verzi. Bez SQL migrace či zpětných úprav dat.
