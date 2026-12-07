-- Promemoria per i singoli eventi: minuti di anticipo (0 = all'inizio), al massimo 4.
alter table public.events add column if not exists remind int[] not null default '{}'
  check (cardinality(remind) <= 4 and 0 <= all(remind) and 20160 >= all(remind));
-- Chi ha creato l'evento riceve il promemoria anche se non è tra "chi c'è"
alter table public.events add column if not exists created_by uuid default auth.uid() references auth.users(id) on delete set null;

-- Ogni 5 minuti la funzione "push" controlla i promemoria in scadenza
select cron.schedule(
  'calendario-promemoria-eventi',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://wkxrlxbuquiknvfjzukc.supabase.co/functions/v1/push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select value from public.app_secrets where name = 'cron_secret')
    ),
    body := '{"action":"reminders"}'::jsonb,
    timeout_milliseconds := 60000
  );
  $$
);
