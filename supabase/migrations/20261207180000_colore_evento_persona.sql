-- Il colore di un evento può seguire una persona ('p:<id>') o una famiglia ('f:<id>').
alter table public.events drop constraint if exists events_cm_check;
alter table public.events add constraint events_cm_check check (cm in ('','fam') or cm ~ '^[pf]:[0-9a-fA-F-]{36}$');
