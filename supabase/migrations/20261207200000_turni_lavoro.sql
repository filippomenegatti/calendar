-- Turni di lavoro: categorie personalizzabili per cerchia e un turno per persona al giorno.
create table public.shift_types (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  abbr text not null check (char_length(abbr) between 1 and 3),
  start_time time,
  end_time time,
  color text not null default '#5b6b7a' check (color ~ '^#[0-9a-fA-F]{6}$'),
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create index on public.shift_types(circle_id);

create table public.shifts (
  circle_id uuid not null references public.circles(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  date date not null,
  type_id uuid not null references public.shift_types(id) on delete cascade,
  primary key (member_id, date)
);
create index on public.shifts(circle_id, date);
create index on public.shifts(type_id);

alter table public.shift_types enable row level security;
alter table public.shifts enable row level security;
create policy "leggi i tipi di turno" on public.shift_types for select to authenticated using (public.is_member(circle_id));
create policy "gestisci i tipi di turno" on public.shift_types for all to authenticated using (public.is_member(circle_id)) with check (public.is_member(circle_id));
create policy "leggi i turni" on public.shifts for select to authenticated using (public.is_member(circle_id));
create policy "gestisci i turni" on public.shifts for all to authenticated using (public.is_member(circle_id))
  with check (public.is_member(circle_id)
    and exists (select 1 from public.members m where m.id = member_id and m.circle_id = shifts.circle_id)
    and exists (select 1 from public.shift_types t where t.id = type_id and t.circle_id = shifts.circle_id));
grant select, insert, update, delete on public.shift_types, public.shifts to authenticated;

-- Categorie di partenza per ogni cerchia, nuove ed esistenti
create or replace function public.default_shift_types() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.shift_types(circle_id, name, abbr, start_time, end_time, color, sort) values
    (new.id, 'Mattina',    'M', '06:00', '14:00', '#f2a900', 1),
    (new.id, 'Pomeriggio', 'P', '14:00', '22:00', '#ff7a45', 2),
    (new.id, 'Notte',      'N', '22:00', '06:00', '#3b4a8f', 3),
    (new.id, 'Smonto',     'S', null,    null,    '#8fa3b8', 4),
    (new.id, 'Riposo',     'R', null,    null,    '#14a37f', 5);
  return new;
end $$;
revoke execute on function public.default_shift_types() from public, anon, authenticated;
create trigger circles_default_shift_types after insert on public.circles
  for each row execute function public.default_shift_types();

insert into public.shift_types(circle_id, name, abbr, start_time, end_time, color, sort)
select c.id, v.name, v.abbr, v.s::time, v.e::time, v.color, v.sort
from public.circles c,
  (values ('Mattina','M','06:00','14:00','#f2a900',1), ('Pomeriggio','P','14:00','22:00','#ff7a45',2),
          ('Notte','N','22:00','06:00','#3b4a8f',3), ('Smonto','S',null,null,'#8fa3b8',4),
          ('Riposo','R',null,null,'#14a37f',5)) as v(name, abbr, s, e, color, sort)
where not exists (select 1 from public.shift_types t where t.circle_id = c.id);

alter publication supabase_realtime add table public.shift_types, public.shifts;
alter table public.shifts replica identity full;
alter table public.shift_types replica identity full;
