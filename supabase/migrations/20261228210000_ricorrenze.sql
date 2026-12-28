-- 0.21.0: ricorrenze. Compleanno ('bday'), Anniversario ('anniv'), altra ricorrenza ('occ'): si ripetono ogni anno, senza orario.
-- In title c'è solo il nome ("Nonna Rosa"); se l'anno non si sa, date ha come anno 1904 (bisestile, così vale anche il 29 febbraio).
alter table public.events drop constraint if exists events_kind_check;
alter table public.events add constraint events_kind_check check (kind in ('', 'med', 'rem', 'bday', 'anniv', 'occ'));
