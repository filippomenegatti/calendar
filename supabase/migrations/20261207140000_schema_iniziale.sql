-- Schema del Calendario di famiglia
-- Una "cerchia" contiene più famiglie; gli utenti (account) appartengono a una cerchia e a una famiglia.

create extension if not exists pgcrypto with schema extensions;

create table public.circles (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  alerts int[] not null default '{30,15,7,1}',
  created_at timestamptz not null default now()
);

create table public.families (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  color text not null default '#ff7a45' check (color ~ '^#[0-9a-fA-F]{6}$'),
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create index on public.families(circle_id);

create table public.circle_users (
  circle_id uuid not null references public.circles(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  family_id uuid references public.families(id) on delete set null,
  role text not null default 'member' check (role in ('admin','member')),
  joined_at timestamptz not null default now(),
  primary key (circle_id, user_id)
);
create index on public.circle_users(user_id);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  color text not null default '#3b6cff' check (color ~ '^#[0-9a-fA-F]{6}$'),
  bday date,
  kid boolean not null default false,
  user_id uuid references auth.users(id) on delete set null,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create index on public.members(circle_id);
create index on public.members(family_id);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  date date not null,
  start_time text check (start_time is null or start_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  end_time text check (end_time is null or end_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  people uuid[] not null default '{}',
  rep text not null default '' check (rep in ('','w','m','y')),
  kind text not null default '' check (kind in ('','ann','school','home','baby')),
  notes text not null default '' check (char_length(notes) <= 2000),
  cm text not null default '' check (cm in ('','fam')),
  color text not null default '' check (color = '' or color ~ '^#[0-9a-fA-F]{6}$'),
  driver uuid,
  items jsonb not null default '[]' check (jsonb_typeof(items) = 'array'),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
create index on public.events(circle_id);

-- Idee regalo: private, ognuno vede solo le proprie
create table public.gift_notes (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  text text not null default '' check (char_length(text) <= 1000),
  updated_at timestamptz not null default now(),
  primary key (user_id, member_id)
);

create table public.invites (
  code text primary key,
  circle_id uuid not null references public.circles(id) on delete cascade,
  family_id uuid references public.families(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  used_by uuid references auth.users(id) on delete set null,
  used_at timestamptz
);

create table public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index on public.push_subscriptions(user_id);

-- Solo per il server (nessuna policy: inaccessibili dall'app)
create table public.notification_log (key text primary key, sent_at timestamptz not null default now());
create table public.app_secrets (name text primary key, value text not null);
-- Valori pubblici letti dall'app (es. chiave VAPID pubblica)
create table public.app_public (name text primary key, value text not null);

-- ---------- funzioni di supporto ----------
create or replace function public.is_member(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.circle_users where circle_id = c and user_id = auth.uid());
$$;
create or replace function public.is_admin(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.circle_users where circle_id = c and user_id = auth.uid() and role = 'admin');
$$;
create or replace function public.my_family(c uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select family_id from public.circle_users where circle_id = c and user_id = auth.uid();
$$;

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end; $$;
create trigger events_touch before update on public.events for each row execute function public.touch_updated_at();

-- Crea una cerchia con la prima famiglia; chi la crea è amministratore
create or replace function public.create_circle(p_name text, p_family text, p_color text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare c uuid; f uuid;
begin
  if auth.uid() is null then raise exception 'Accesso richiesto'; end if;
  insert into public.circles(name) values (p_name) returning id into c;
  insert into public.families(circle_id, name, color) values (c, p_family, coalesce(p_color,'#ff7a45')) returning id into f;
  insert into public.circle_users(circle_id, user_id, family_id, role) values (c, auth.uid(), f, 'admin');
  return c;
end; $$;

-- Crea un codice invito per una famiglia (amministratore, o membro della stessa famiglia)
create or replace function public.create_invite(p_circle uuid, p_family uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare code text;
begin
  if not (public.is_admin(p_circle) or (p_family is not null and public.my_family(p_circle) = p_family)) then
    raise exception 'Non puoi invitare in questa famiglia';
  end if;
  if p_family is not null and not exists (select 1 from public.families where id = p_family and circle_id = p_circle) then
    raise exception 'Famiglia non valida';
  end if;
  code := upper(substr(translate(encode(extensions.gen_random_bytes(9), 'base64'), '+/=0O1Il', 'XYZ23456'), 1, 8));
  insert into public.invites(code, circle_id, family_id, created_by) values (code, p_circle, p_family, auth.uid());
  return code;
end; $$;

-- Entra in una cerchia con un codice invito (valido una volta, 14 giorni)
create or replace function public.join_circle(p_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare i public.invites;
begin
  if auth.uid() is null then raise exception 'Accesso richiesto'; end if;
  select * into i from public.invites where code = upper(trim(p_code)) for update;
  if not found or i.used_at is not null or i.expires_at < now() then
    raise exception 'Codice non valido o scaduto';
  end if;
  insert into public.circle_users(circle_id, user_id, family_id, role)
    values (i.circle_id, auth.uid(), i.family_id, 'member')
    on conflict (circle_id, user_id) do update set family_id = excluded.family_id;
  update public.invites set used_by = auth.uid(), used_at = now() where code = i.code;
  return i.circle_id;
end; $$;

-- ---------- sicurezza a livello di riga ----------
alter table public.circles enable row level security;
alter table public.families enable row level security;
alter table public.circle_users enable row level security;
alter table public.members enable row level security;
alter table public.events enable row level security;
alter table public.gift_notes enable row level security;
alter table public.invites enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.notification_log enable row level security;
alter table public.app_secrets enable row level security;
alter table public.app_public enable row level security;

create policy "leggi la tua cerchia" on public.circles for select to authenticated using (public.is_member(id));
create policy "admin modifica la cerchia" on public.circles for update to authenticated using (public.is_admin(id)) with check (public.is_admin(id));

create policy "leggi le famiglie" on public.families for select to authenticated using (public.is_member(circle_id));
create policy "admin aggiunge famiglie" on public.families for insert to authenticated with check (public.is_admin(circle_id));
create policy "modifica la tua famiglia" on public.families for update to authenticated
  using (public.is_admin(circle_id) or public.my_family(circle_id) = id)
  with check (public.is_admin(circle_id) or public.my_family(circle_id) = id);
create policy "admin elimina famiglie" on public.families for delete to authenticated using (public.is_admin(circle_id));

create policy "leggi chi c'è" on public.circle_users for select to authenticated using (public.is_member(circle_id));
create policy "admin gestisce gli utenti" on public.circle_users for update to authenticated using (public.is_admin(circle_id)) with check (public.is_admin(circle_id));
create policy "esci o rimuovi" on public.circle_users for delete to authenticated using (user_id = auth.uid() or public.is_admin(circle_id));

create policy "leggi le persone" on public.members for select to authenticated using (public.is_member(circle_id));
create policy "aggiungi persone alla tua famiglia" on public.members for insert to authenticated
  with check (public.is_member(circle_id) and (public.is_admin(circle_id) or public.my_family(circle_id) = family_id)
              and exists (select 1 from public.families f where f.id = family_id and f.circle_id = members.circle_id));
create policy "modifica persone della tua famiglia" on public.members for update to authenticated
  using (public.is_admin(circle_id) or public.my_family(circle_id) = family_id)
  with check (public.is_admin(circle_id) or public.my_family(circle_id) = family_id);
create policy "togli persone della tua famiglia" on public.members for delete to authenticated
  using (public.is_admin(circle_id) or public.my_family(circle_id) = family_id);

create policy "leggi gli eventi" on public.events for select to authenticated using (public.is_member(circle_id));
create policy "crea eventi" on public.events for insert to authenticated with check (public.is_member(circle_id));
create policy "modifica eventi" on public.events for update to authenticated using (public.is_member(circle_id)) with check (public.is_member(circle_id));
create policy "elimina eventi" on public.events for delete to authenticated using (public.is_member(circle_id));

create policy "le tue idee regalo" on public.gift_notes for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.members m where m.id = member_id and public.is_member(m.circle_id)));

create policy "i tuoi dispositivi" on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "valori pubblici" on public.app_public for select to anon, authenticated using (true);

-- ---------- permessi ----------
revoke all on all tables in schema public from anon;
grant select on public.app_public to anon;
grant select, insert, update, delete on public.circles, public.families, public.circle_users, public.members,
  public.events, public.gift_notes, public.push_subscriptions to authenticated;
grant select on public.app_public to authenticated;
revoke all on public.invites, public.notification_log, public.app_secrets from anon, authenticated;
revoke execute on function public.create_circle(text,text,text), public.create_invite(uuid,uuid), public.join_circle(text),
  public.is_member(uuid), public.is_admin(uuid), public.my_family(uuid) from public, anon;
grant execute on function public.create_circle(text,text,text), public.create_invite(uuid,uuid), public.join_circle(text),
  public.is_member(uuid), public.is_admin(uuid), public.my_family(uuid) to authenticated;

-- ---------- aggiornamenti in tempo reale ----------
alter publication supabase_realtime add table public.events, public.members, public.families, public.circles;
