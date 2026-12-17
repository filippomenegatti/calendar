-- 0.11.0: diagnostica delle notifiche.
-- Prima una notifica veniva segnata come "inviata" anche quando chi la doveva ricevere non aveva
-- nessun dispositivo registrato, o quando l'invio falliva: non veniva più ritentata e non restava traccia.
-- Ora il registro conserva l'esito di ogni invio e il server ritenta quelle non consegnate.

-- ---------- registro degli invii con esito ----------
alter table public.notification_log
  add column if not exists user_id uuid references auth.users(id) on delete cascade,
  add column if not exists circle_id uuid references public.circles(id) on delete cascade,
  add column if not exists kind text,
  add column if not exists title text,
  add column if not exists status text not null default 'sent',
  add column if not exists devices int not null default 0,
  add column if not exists delivered int not null default 0,
  add column if not exists attempts int not null default 0,
  add column if not exists detail text,
  add column if not exists payload jsonb,
  add column if not exists retry_until timestamptz;
-- le righe scritte dalle versioni precedenti non hanno l'esito
update public.notification_log set status = 'unknown' where kind is null;
alter table public.notification_log add constraint notification_log_status_check
  check (status in ('sent', 'no_device', 'failed', 'unknown'));
create index if not exists notification_log_circle_idx on public.notification_log (circle_id, sent_at desc);
create index if not exists notification_log_retry_idx on public.notification_log (retry_until) where status in ('no_device', 'failed');

-- ---------- stato di ogni iscrizione push ----------
alter table public.push_subscriptions
  add column if not exists device_id text check (length(device_id) <= 64),
  add column if not exists last_ok timestamptz,
  add column if not exists last_error text check (length(last_error) <= 300),
  add column if not exists fails int not null default 0;

-- ---------- dispositivi: ogni telefono o computer che apre l'app ----------
create table if not exists public.devices (
  id text not null check (length(id) between 8 and 64),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  label text not null default '' check (length(label) <= 80),
  standalone boolean not null default false,
  permission text not null default '' check (length(permission) <= 20),
  endpoint text check (length(endpoint) <= 1000),
  app_version text not null default '' check (length(app_version) <= 20),
  opens int not null default 1,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (id, user_id)
);
create index if not exists devices_user_idx on public.devices (user_id);
alter table public.devices enable row level security;
create policy "i tuoi dispositivi" on public.devices for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.devices to authenticated;

create or replace function public.touch_device(p_id text, p_label text, p_standalone boolean, p_permission text, p_endpoint text, p_version text)
returns void language sql security invoker set search_path = '' as $$
  insert into public.devices (id, user_id, label, standalone, permission, endpoint, app_version)
  values (p_id, auth.uid(), left(coalesce(p_label, ''), 80), coalesce(p_standalone, false), left(coalesce(p_permission, ''), 20), p_endpoint, left(coalesce(p_version, ''), 20))
  on conflict (id, user_id) do update set
    label = excluded.label, standalone = excluded.standalone, permission = excluded.permission,
    endpoint = excluded.endpoint, app_version = excluded.app_version,
    opens = public.devices.opens + 1, last_seen = now();
$$;
revoke execute on function public.touch_device(text, text, boolean, text, text, text) from public, anon;
grant execute on function public.touch_device(text, text, boolean, text, text, text) to authenticated;

-- ---------- di quali eventi ricevere i promemoria ----------
-- mine: solo quelli in cui sei coinvolto o che hai creato; family: anche quelli della tua famiglia; all: tutti
alter table public.circle_users
  add column if not exists remind_scope text not null default 'family' check (remind_scope in ('mine', 'family', 'all'));

create or replace function public.set_remind_scope(p_scope text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_scope not in ('mine', 'family', 'all') then raise exception 'Valore non valido'; end if;
  update public.circle_users set remind_scope = p_scope where user_id = auth.uid();
end $$;
revoke execute on function public.set_remind_scope(text) from public, anon;
grant execute on function public.set_remind_scope(text) to authenticated;

-- ---------- dati che solo il server legge, per la diagnostica ----------
-- Ultimo accesso degli account, esecuzioni dei controlli automatici e risposte della funzione.
create or replace function public.diag_server(p_circle uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'users', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', cu.user_id, 'role', cu.role, 'family_id', cu.family_id, 'scope', cu.remind_scope, 'email', u.email,
        'last_active', (select max(greatest(s.refreshed_at, s.updated_at, s.created_at)) from auth.sessions s where s.user_id = cu.user_id),
        'last_sign_in', u.last_sign_in_at)), '[]'::jsonb)
      from public.circle_users cu join auth.users u on u.id = cu.user_id where cu.circle_id = p_circle),
    'jobs', (select coalesce(jsonb_agg(jsonb_build_object(
        'name', j.jobname, 'schedule', j.schedule, 'active', j.active,
        'last_start', r.start_time, 'last_status', r.status, 'last_message', left(r.return_message, 200),
        'runs_24h', (select count(*) from cron.job_run_details d where d.jobid = j.jobid and d.start_time > now() - interval '24 hours'),
        'failed_24h', (select count(*) from cron.job_run_details d where d.jobid = j.jobid and d.start_time > now() - interval '24 hours' and d.status <> 'succeeded'))
        order by j.jobid), '[]'::jsonb)
      from cron.job j
      left join lateral (select d.start_time, d.status, d.return_message from cron.job_run_details d where d.jobid = j.jobid order by d.start_time desc limit 1) r on true
      where j.jobname like 'calendario-%'),
    'http', (select jsonb_build_object(
        'count', count(*),
        'errors', count(*) filter (where h.status_code is distinct from 200),
        'last_error', (select left(coalesce(h2.error_msg, h2.content::text, ''), 200) from net._http_response h2
                       where h2.status_code is distinct from 200 order by h2.created desc limit 1))
      from net._http_response h)
  );
$$;
revoke execute on function public.diag_server(uuid) from public, anon, authenticated;
grant execute on function public.diag_server(uuid) to service_role;
