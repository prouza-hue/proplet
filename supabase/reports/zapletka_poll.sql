-- Soukromé vyhodnocení ankety po první výhře v Zápletce, 27. 12. 2026 až 2. 1. 2027.
-- Podíly u účasti vycházejí ze zobrazených anket. U otázek a vzkazů vycházejí
-- z odeslaných hlasů. Rezervace bez zobrazení se nepočítají.
with shown as materialized (
  select submitted_at is not null as sent, dismissed_at is not null as dismissed,
         note is not null as has_note, rating, difficulty, frequency
  from proplet_private.zapletka_poll
  where shown_at is not null
), totals as (
  select count(*) as shown_count,
         count(*) filter (where sent) as submitted,
         count(*) filter (where dismissed) as closed,
         count(*) filter (where sent and has_note) as notes
  from shown
), answers as (
  select a.section, a.choice, count(*) as n
  from shown cross join lateral (values
    (1,rating::text),(2,difficulty::text),(3,frequency)
  ) a(section,choice)
  where sent
  group by a.section,a.choice
), choices(section,pos,choice,label) as (
  values
    (1,1,'5','5 – Moc'), (1,2,'4','4 – Docela'), (1,3,'3','3 – Ujde to'),
    (1,4,'2','2 – Moc ne'), (1,5,'1','1 – Vůbec'),
    (2,1,'1','1 – Moc lehká'), (2,2,'2','2 – Spíš lehká'), (2,3,'3','3 – Tak akorát'),
    (2,4,'4','4 – Spíš těžká'), (2,5,'5','5 – Moc těžká'),
    (3,1,'daily','Denně'), (3,2,'alternate','Obden'), (3,3,'twice_weekly','2× týdně'),
    (3,4,'weekly','1× týdně'), (3,5,'never','Vůbec'), (3,6,'any','Je mi to jedno')
), report as (
  select 0 as section, s.pos, 'Účast' as topic, s.label, s.n, s.base
  from totals cross join lateral (values
    (1,'Zobrazeno',shown_count,shown_count),
    (2,'Odesláno',submitted,shown_count),
    (3,'Zavřeno bez odpovědi',closed,shown_count),
    (4,'Bez zaznamenané reakce',shown_count-submitted-closed,shown_count),
    (5,'Odesláno se vzkazem',notes,submitted)
  ) s(pos,label,n,base)
  union all
  select c.section,c.pos,
         case c.section when 1 then 'Hodnocení' when 2 then 'Obtížnost' else 'Četnost vydávání' end,
         c.label,coalesce(a.n,0),t.submitted
  from choices c cross join totals t
  left join answers a on a.section=c.section and a.choice=c.choice
)
select topic as "Oblast", label as "Odpověď", n as "Počet",
       round(100.0*n/nullif(base,0),1) as "Podíl (%)"
from report order by section,pos;
