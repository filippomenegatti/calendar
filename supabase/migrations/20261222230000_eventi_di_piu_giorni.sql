-- 0.18.0: eventi che durano più giorni. Si salva la durata e non la data di fine: così spostare l'evento, o modificarlo
-- da un telefono con una versione precedente dell'app, non la cambia. Per gli eventi che si ripetono vale per ogni volta.
alter table public.events add column if not exists days smallint not null default 1
  check (days between 1 and 366);
