# Archiv ve Volné hře

Stav k 13. 12. 2026. Výchozí produkce hrajproplet.cz odpovídala větvi main na `bf27098cd16899811d470abbc6eb162bc23ef9df` ve verzi 4.12.4. Návrh pro 4.12.5 vyžaduje samostatné schválení vydání.

## Kde se hráč ztrácel

| Místo | Původní stav | Změna |
|---|---|---|
| Hrát | Pod šesti obtížnostmi byl mezi drobnými odkazy Archiv s celkovým počtem 800. Na malém telefonu se číslo skrývalo. | Samostatný řádek s původní ilustrací, popisem a osobním zůstatkem napříč čtyřmi obtížnostmi. Na krátkých displejích může vyžadovat posun. |
| Dnes | Podle rozložení se na desktopu může objevit zkratka. Na rozehraný Archiv může navázat karta pokračování. | Stejné umístění a žádné nové okno. |
| Katalog | Z obrazovky Hrát tři klepnutí přes Archiv, číslo desky a potvrzení. Změna obtížnosti přidá jedno, z Dnes přes Hrát další. Zobrazuje stav hraní a zvlášť dostupnost odměny. | Ruční výběr zůstává. Když není známá historie účtu, do ověření nelze filtrovat podle toho, co hráč ještě nehrál. |
| Konec obtížnosti | Výsledkové tlačítko Hraj další úroveň mohlo znovu otevřít první desku. Na kartě zbývalo Znovu. | Jedno klepnutí otevře rozdělanou nebo první nedokončenou archivní desku téže obtížnosti. Funguje i při návratu. Znovu je samostatná volba. |
| Konec archivní desky | Obě cesty vedly do seznamu. | Jedno klepnutí pro další desku. Druhá cesta ponechává výběr v Archivu. Po vyčerpání nabídneme jinou obtížnost. |
| Dokončená Denní | Po běžné výhře mířil hlavní krok na Dnes. | Dnešní dostupná Extra má přednost. Jinak první dohrání nabídne Volnou hru a vedle ní návrat na Dnes. Opakování, trénink a úvodní průvodce zachovávají vlastní cestu. |

Rozhoduje skutečný postup v celé dostupné řadě, takže samotné číslo poslední desky ještě neznamená dohrání. U průběžně doplňovaných obtížností kontrolujeme pražské datum a očekávaný počet desek. Rozehraná běžná hra má přednost. V Pondělní pětce má přednost zbývající novinka. Pokud vhodná archivní deska chybí, pokračování po výsledku neotevře automaticky první úroveň.

## Obsah a historie

Při kontrole 13. 12. mělo šest běžných řad postupně 519, 519, 519, 418, 250 a 200 desek, dohromady 2 425. Archiv obsahuje po 200 deskách pro Snadnou, Střední, Těžkou a Mozkožrouta. Pro Mozkomor a Mozkokalypsu další obsah v Archivu není. Při porovnání obou sad se neshodovala žádná ID, celé mřížky ani celé sady slov. Jednotlivá slova se mohou opakovat.

- Každá archivní deska má jedno ID, i když připouští víc správných řešení. Z banky 800 desek vzniká 879 schválených řešení.
- Zůstatek odečítá místní dokončení včetně těch, která čekají na synchronizaci, a potvrzená dokončení účtu podle ID desky. Historická odměna za pozici sama dokončení této desky nedokládá. Odměny nadále potvrzuje server.
- Host má postup v zařízení. Přihlášení používá stávající převod výsledků a rozehraných tahů. Mezi zařízeními se ověřují dokončené archivní desky. Rozpracované tahy Archivu zůstávají místní.
- Při nedostupné historii účtu osobní číslo i přímou nabídku skryjeme. Ruční výběr zůstává dostupný podle stažených dat. Před startem zkratkou ověřujeme účet a dostupnost desky znovu. Změna účtu nebo opuštění obrazovky zneplatní čekající požadavek.

## Jak odlišit využití od pouhé viditelnosti

Ve výchozí skupině 22 aktivních hráčů došla oblíbená obtížnost devíti, ze kterých čtyři měli pokračování stejné obtížnosti v Archivu. Ve druhém období připadlo 57 ze 61 dokončení v Archivu na jediného hráče. Osm hráčů po vyčerpání spustilo dohromady 44 opakování první úrovně. U 18 chybělo dokončení. Ze záznamů nelze určit, kolik opakování bylo záměrných.

Ve skupině 11 hráčů s výrazným útlumem klesl počet hráčských dnů s Volnou hrou po Denní z 92 ze 127 na 51 ze 105 mezi 15.–28. 11. a 29. 11.–12. 12. 2026. Změna u Denní má vlastní důvod. Vliv obou úprav nelze z prostého časového srovnání oddělit.

Po vydání sledujte počet různých hráčů, dokončení po nabídce, přechod jinam do 24 hodin a návrat D1 a D7. [Metodika](ARCHIVE-READOUT.md) a [dotaz](ARCHIVE-READOUT.sql) zachovávají původní historické pokusy. Katalog otevřený z Dnes je veden pod `catalog`, z Hrát pod `free`. Ukázání tlačítka se měří při viditelnosti nejméně poloviny plochy a přístupném středu. Bez záznamu expozice nelze zpětně určit historickou konverzi.

## Ověření a návrat

- `python tools/test_current.py` zahrnuje izolované testy obou typů hráčů, převodu po přihlášení, rozdílu mezi odměnou a dokončením, změny účtu, výpadků, souběhu požadavků, přechodů výsledkovky a měření.
- S nainstalovaným Playwrightem a Chromium spusťte `python tools/verify_archive_continuation.py --width 390 --height 844` a pro desktop doplňte rozměry 1366 × 850. Skript používá lokální data, pevné datum a zachytává síťové požadavky. Další kontrolované rozměry jsou 320 × 568, 832 × 900 a tmavá varianta 390 × 844.
- Kontrolní průchod začíná na 518 z 519 Snadných. Po dohrání se nabízejí dvě stovky v Archivu. Po první archivní desce zbývá 199 Snadných a 799 celkem. Obnovení na druhé zachová slovo i ID pokusu. Na krátkém mobilu se nabídka pod spodním okrajem nezapočítá, dokud ji hráč neuvidí.
- Před vydáním stačí PR zavřít. Po případném vydání vraťte změnu jako celek přes revert a vydejte kompatibilní sestavení s novým identifikátorem mezipaměti. Není potřeba zásah do databáze, výsledků, odměn, konfigurace ani rozvrhu vydávání desek.
