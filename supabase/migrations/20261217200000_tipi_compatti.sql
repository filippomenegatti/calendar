-- 0.13.0: tipi di evento ridotti a tre: Impegno (''), Visita medica ('med'), Promemoria ('rem').
-- Scuola diventa Impegno; Casa / scadenza e Anniversario / ricorrenza diventano Promemoria
-- (un Promemoria che si ripete ogni anno ha gli avvisi in anticipo come i compleanni).
alter table public.events drop constraint if exists events_kind_check;
update public.events set kind = '' where kind = 'school';
update public.events set kind = 'rem' where kind in ('home', 'ann');
alter table public.events add constraint events_kind_check check (kind in ('', 'med', 'rem'));
