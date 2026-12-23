-- Mot de passe provisoire : le compte ne peut rien faire tant qu'il ne l'a pas changé.
begin;

alter table public.profiles add column must_change_password boolean not null default false;

create or replace function public.create_profile(p_id uuid, p_name text, p_role text, p_station uuid, p_by uuid, p_company uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Créé par quelqu'un d'autre : le mot de passe est provisoire.
  insert into public.profiles (id, full_name, role, station_id, company_id, must_change_password)
    values (p_id, trim(p_name), p_role, p_station, p_company, p_by is not null and p_by <> p_id);
  insert into public.audit_log (actor, action, target, details)
    values (p_by, 'compte_cree', p_id, jsonb_build_object('role', p_role));
end $$;

create or replace function public.require_role(variadic p_roles text[]) returns public.profiles
language plpgsql stable security definer set search_path = '' as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id = auth.uid() and active;
  if p.id is null or not (p.role = any (p_roles)) then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p.must_change_password then
    raise exception 'Changez d''abord votre mot de passe provisoire' using errcode = '42501';
  end if;
  return p;
end $$;

create or replace function public.is_active_admin(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
    where id = p_id and active and role = 'admin' and not must_change_password)
$$;

create or replace function public.can_view_proofs() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
    where id = auth.uid() and active and role in ('supervisor', 'admin') and not must_change_password)
$$;

create or replace function public.my_profile() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'name', p.full_name, 'role', p.role,
    'station', st.name, 'city', st.city, 'company', c.name, 'must_change_password', p.must_change_password)
  from public.profiles p left join public.stations st on st.id = p.station_id
    left join public.companies c on c.id = coalesce(p.company_id, st.company_id)
  where p.id = auth.uid() and p.active
    and (p.role not in ('company', 'station') or c.active)
$$;

-- Appelée par le serveur seulement, autour du changement réel dans Supabase Auth.
create function public.note_password(p_id uuid, p_by uuid, p_provisional boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set must_change_password = p_provisional where id = p_id;
  if not found then raise exception 'Compte introuvable'; end if;
  insert into public.audit_log (actor, action, target)
    values (p_by, case when p_provisional then 'mot_de_passe_provisoire' else 'mot_de_passe_change' end, p_id);
end $$;
revoke execute on function public.note_password(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.note_password(uuid, uuid, boolean) to service_role;

commit;
