# Ukázka prvního tahu

Kandidát 4.13.8 pro #314 navazuje na měření 4.13.5 a opravy pozvánek 4.13.7. Původní návrh měl označení 4.13.6. Vydání ukázky vyžaduje samostatné rozhodnutí.

## Kontrola před rozhodnutím 18. prosince

[Pozvánky #315](https://github.com/prouza-hue/proplet/pull/315) byly vydány 16. 12. 2026 v 03:15:41,035 Europe/Prague jako 4.13.7 na revizi f1e35c497cba60f8ec3d8954930944bc3d220994. Jde o výchozí stav této větve. Původní [měření #313](https://github.com/prouza-hue/proplet/pull/313) běží od 16. 12. 00:40:14,781.

V pátek 18. 12. v 9:30 v Praze uplyne od nasazení pozvánek přibližně 54 hodin a 14 minut. Vyhodnotit běžný přímý vstup samostatně pro každý skutečný klient při přidělení. Starší PWA a změna verze uprostřed prvních 24 hodin mají zůstat viditelné. Nezkracovat čas sledování na hranici vydání. Přímý odkaz na konkrétní desku nepodléhá přidělení. Ověřená pozvánka a možná souvislost s otevřením odkazu bez průkazného propojení mají odlišnou váhu. Pouhá nabídka sdílet na výsledkovce není příchozí návštěva.

První desítka pro lednovou kampaň je samostatný cíl. Ukázku sloučit až po zvláštním schválení a kontrole, že nastupuje jen v původním přímém vstupu. Zachovat sdílení desky, porovnání obou prvních slov i odpověď. Při dalším pohybu main znovu prověřit revize, diff, testy a aktuální produkci.

## Co uvidí hráč

Na g4-e-009 je sedm řešení po čtyřech písmenech. Z nich má BOBR přirozený začátek zleva doprava. DĚDA by začínal opačně, ČÁST a NULA svisle. Cesta je vypočtená z řešení zobrazené desky. Na přímém úseku ukážeme nejvýše tři písmena. U krátkého slova nebo při časné zatáčce stačí dvě. Poslední písmeno zůstane skryté.

Hráč může začít hned. Po 1,75 s dostupnosti se přes B, O a B vykreslí stopa dlouhá přibližně dvě sekundy. Pokud hráč nezačne hrát, ještě jednou se po 3,3 s zopakuje. Text „Táhni přes sousední písmena.“ zůstává, protože oddělené klepání ve Volné hře slovo neskládá.

Ukázka se váže na čerstvé přímé přiřazení ve stejném dokumentu a na první hru s pokynem. Po obnovení se nevrací. Nový prohlížeč bez uloženého postupu nedovoluje poznat zkušeného hráče, který se teprve později přihlásí. Přihlášený hráč nebo známý postup ukázku vylučuje.

Izolovaná vrstva SVG nepřebírá dotyky. Dráha vede pod písmeny, časomíra běží dál. Ukázka nevolá žádnou herní akci, nezadává slovo a nemá přístup k odměnám. Při omezeném pohybu je vypnutá. Přerušení při skutečném tahu nezruší hráčův první dotyk. Změna obrazovky, skrytí, pauza, výměna desky nebo její změna rozměrů během kreslení ukázku ukončí.

## Co vyhodnotit

[Dotaz pro první sekundy](FIRST-SECONDS-READOUT.sql) používá nová jména s předponou `first_steps_v1_demo_`. Způsobilost je eligible. Skutečné zobrazení je shown. Doběhnutí bez interakce je ended, druhé zobrazení repeated. Dotyk během kreslení je interrupted. Každý signál se eviduje nejvýše jednou za průchod. Doběhlé první zobrazení a přerušení opakování se mohou překrývat. Časný dotyk bez dokladu o zobrazení je odvozený údaj. Chybějící telemetrie může jeho počet nadhodnotit. Tah, slovo i dokončení se berou ze skutečné hry.

Srovnej stejně dlouhá okna klientů 4.13.7 a 4.13.8 podle skutečného nasazení v pražském čase. V obou obdobích odliš běžný přímý vstup od příchodu z odkazu. Hráče s přímým odkazem na konkrétní desku nepovažuj za účastníky ukázky. Oprava jejich vstupu od 4.13.7 změnila složení přiřazení oproti 4.13.5. Pro první kontrolu stačí 48 až 72 hodin původního rozhraní se zapnutým novým měřením. Při nízké návštěvnosti bude sloužit zejména k ověření měření. Vzorky bez reklamy a kampaně se stejnou atribucí posuzuj zvlášť. Nezaměňuj chybějící souhlas za přirozený příchod.

| Kontrolní bod | Rozhodnutí |
|---|---|
| 10 přiřazení | Ověřit doručení a vazby, chyby, dostupnost, časné tahy a přesné počty prvních slov. Při opakovaném selhání vstupu nebo blokování tahu pozastavit rozšiřování kampaně. |
| 25 přiřazení | Ověřit první slova a dokončení oproti všem přiřazeným i vůči dostupným deskám. Zkontrolovat změnu skladby klientů a zdrojů. |
| 50 přiřazení | Posoudit směr všech tří hlavních metrik. Růst dotyků bez slov a dohrávek nestačí pro navýšení rozpočtu. |
| 7 a 14 dní | Vždy znovu načíst oba výřezy, uvést přesné počty, zralost, chybějící data, pozdní potvrzení a návraty přes účty. Malé skupiny hodnotit popisně. |

Hráči, kterým se stopa ukázala, nezačali okamžitě. Jejich přímé porovnání s rychlými hráči by bylo zkreslené. Srovnávej celé kohorty před vydáním a po něm. Bez experimentu nelze prokázat příčinu změny.

Do krátkého ranního reportu stačí věta „Ze včerejších N nových vstupů začalo T hrát, S našlo první slovo a D dokončilo úvodní desku.“ Při chybějících vazbách uvést počet neověřených. Údaj o libovolné výhře do 24 hodin uvádět až za uzavřené období. Nezavádět nový harmonogram.

## Návrat

Při problému s ukázkou vrátit jen druhý PR a vydat novou revizi klienta včetně PWA odkazů. Zachovat měření a opravy načítání. Poté zopakovat průchod s okamžitým tahem, obnovením a pomalým startem. Bez změny dat nebo přepnutí zásad přiřazování.
