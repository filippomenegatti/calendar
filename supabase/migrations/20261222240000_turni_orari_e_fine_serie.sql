-- 0.19.0: orario facoltativo dei turni e data di fine degli eventi che si ripetono.
-- L'orario solito sta nella categoria (shift_types.start_time/end_time); qui solo quello dei giorni diversi dal solito.
-- Se la fine è prima dell'inizio il turno finisce il giorno dopo.
alter table public.shifts add column if not exists start_time time, add column if not exists end_time time;
alter table public.shifts drop constraint if exists shifts_orario_completo;
alter table public.shifts add constraint shifts_orario_completo check ((start_time is null) = (end_time is null));
-- Ultimo giorno in cui la serie può iniziare di nuovo; vuoto = senza fine
alter table public.events add column if not exists rep_until date;
