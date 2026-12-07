-- Tipo "visita medica" e accompagnatore "altro" (nonni, parenti: dettagli nelle note).
alter table public.events drop constraint if exists events_kind_check;
alter table public.events add constraint events_kind_check check (kind in ('','ann','school','home','med'));
alter table public.events add column if not exists driver_other boolean not null default false;
