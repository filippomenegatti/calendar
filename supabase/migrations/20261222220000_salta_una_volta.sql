-- 0.15.0: un evento che si ripete può essere saltato in singoli giorni, senza eliminare tutta la serie.
alter table public.events add column if not exists skip date[] not null default '{}'
  check (cardinality(skip) <= 1000);
