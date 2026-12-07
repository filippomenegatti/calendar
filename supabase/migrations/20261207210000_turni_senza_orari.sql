-- I turni non hanno più orari: la sigla basta, il colore è quello della persona.
update public.shift_types set start_time = null, end_time = null;
create or replace function public.default_shift_types() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.shift_types(circle_id, name, abbr, sort) values
    (new.id, 'Mattina', 'M', 1), (new.id, 'Pomeriggio', 'P', 2), (new.id, 'Notte', 'N', 3),
    (new.id, 'Smonto', 'S', 4), (new.id, 'Riposo', 'R', 5);
  return new;
end $$;
revoke execute on function public.default_shift_types() from public, anon, authenticated;
