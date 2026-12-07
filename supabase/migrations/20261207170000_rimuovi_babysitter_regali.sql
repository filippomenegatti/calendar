-- Rimuove le funzioni "babysitter" e "idee regalo"
update public.events set kind = '' where kind = 'baby';
alter table public.events drop constraint if exists events_kind_check;
alter table public.events add constraint events_kind_check check (kind in ('','ann','school','home'));
drop table if exists public.gift_notes;
