-- The gift RPC applies the Prague opening date and computes eligibility from paid_on.
insert into proplet_private.gift_editions (month_start)
values (date '2027-01-01')
on conflict (month_start) do nothing;
