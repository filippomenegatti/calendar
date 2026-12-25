-- 0.20.0: un'iscrizione alle notifiche può puntare solo ai servizi push dei browser.
-- Prima un utente poteva registrare un indirizzo qualsiasi, e il server gli avrebbe mandato le richieste.
-- Stesso elenco in supabase/functions/push/endpoint.ts: se cambia uno, va cambiato anche l'altro.
alter table public.push_subscriptions add constraint push_subscriptions_endpoint_check check (
  length(endpoint) <= 1000
  and endpoint ~ '^https://(fcm\.googleapis\.com|jmt17\.google\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)/'
);
