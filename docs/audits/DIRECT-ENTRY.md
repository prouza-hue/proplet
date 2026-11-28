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

Medián času do prvního správného slova vychází z aktivního herního času u pokusů s uloženým prvním slovem. Vedle mediánu čti i počet těchto pokusů. `first_board_resumed` počítá hry alespoň jednou obnovené z uloženého pokusu, včetně obnovení po refreshi. Prohlížeč přesný okamžik opuštění spolehlivě nepotvrdí. `last_signal_within_30s` je zástupný ukazatel pro nedokončené, znovu neotevřené pokusy se zaznamenanou poslední aktivitou během prvních 30 sekund po startu a s odstupem alespoň 24 hodin od přiřazení. Pokusy bez této informace zůstávají nezapočtené.
