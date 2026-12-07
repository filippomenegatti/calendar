-- Invio giornaliero delle notifiche: pg_cron chiama la funzione "push" alle 07:00 UTC (08:00 in inverno, 09:00 in estate in Italia)
create extension if not exists pg_cron;
create extension if not exists pg_net;

insert into public.app_secrets(name, value)
values ('cron_secret', encode(extensions.gen_random_bytes(24), 'hex'))
on conflict (name) do nothing;

select cron.schedule(
  'calendario-notifiche-giornaliere',
  '0 7 * * *',
  $$
  select net.http_post(
    url := 'https://wkxrlxbuquiknvfjzukc.supabase.co/functions/v1/push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select value from public.app_secrets where name = 'cron_secret')
    ),
    body := '{"action":"daily"}'::jsonb,
    timeout_milliseconds := 60000
  );
  $$
);
