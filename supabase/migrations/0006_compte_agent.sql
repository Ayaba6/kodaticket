-- Compte de l'agent : connexion par numéro de téléphone et historique de ses opérations.
begin;

alter table public.profiles add column phone text unique check (phone ~ '^[0-9]{8}$');

drop function public.create_profile(uuid, text, text, uuid, uuid, uuid);
create function public.create_profile(p_id uuid, p_name text, p_role text, p_station uuid, p_by uuid, p_company uuid default null, p_phone text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Créé par quelqu'un d'autre : le mot de passe est provisoire.
  insert into public.profiles (id, full_name, role, station_id, company_id, phone, must_change_password)
    values (p_id, trim(p_name), p_role, p_station, p_company, p_phone, p_by is not null and p_by <> p_id);
  insert into public.audit_log (actor, action, target, details)
    values (p_by, 'compte_cree', p_id, jsonb_build_object('role', p_role));
end $$;

-- Appelée par le serveur seulement, avec le changement d'identifiant dans Supabase Auth. Renvoie l'ancien numéro.
create function public.set_agent_phone(p_id uuid, p_phone text, p_by uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_old text;
begin
  select phone into v_old from public.profiles where id = p_id and role = 'agent' for update;
  if not found then raise exception 'Agent introuvable'; end if;
  if exists (select 1 from public.profiles where phone = p_phone and id <> p_id) then raise exception 'Ce numéro est déjà utilisé'; end if;
  update public.profiles set phone = p_phone where id = p_id;
  insert into public.audit_log (actor, action, target) values (p_by, 'numero_change', p_id);
  return v_old;
end $$;

create or replace function public.my_profile() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'name', p.full_name, 'role', p.role, 'phone', p.phone,
    'station', st.name, 'city', st.city, 'company', c.name, 'must_change_password', p.must_change_password)
  from public.profiles p left join public.stations st on st.id = p.station_id
    left join public.companies c on c.id = coalesce(p.company_id, st.company_id)
  where p.id = auth.uid() and p.active
    and (p.role not in ('company', 'station') or c.active)
$$;

-- Minuscules sans accents : « ouedraogo » trouve « Ouédraogo ».
create function public.flat(p text) returns text
language sql immutable set search_path = '' as $$
  select translate(lower(coalesce(p, '')), 'àâäéèêëîïôöùûüç', 'aaaeeeeiioouuuc')
$$;

-- L'agent ne voit que ses propres opérations, lues dans le journal que personne ne peut modifier.
create function public.agent_history(p_month date, p_kind text default null, p_search text default '', p_before bigint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p public.profiles; v_from timestamptz; v_to timestamptz; v_rows jsonb;
begin
  p := public.require_role('agent');
  if p_month is null then raise exception 'Mois requis'; end if;
  v_from := date_trunc('month', p_month::timestamp) at time zone 'Africa/Ouagadougou';
  v_to := (date_trunc('month', p_month::timestamp) + interval '1 month') at time zone 'Africa/Ouagadougou';
  select coalesce(jsonb_agg(x order by (x->>'id')::bigint desc), '[]') into v_rows from (
    select jsonb_build_object('id', l.id, 'at', l.at, 'action', l.action, 'reference', o.reference, 'name', o.passenger_name,
      'price', o.price, 'ticket_number', o.ticket_number, 'seat', o.seat, 'status', o.status, 'to', sc.destination,
      'time', to_char(sc.departure_time, 'HH24:MI'), 'date', coalesce(o.travel_date::text, l.details->>'date')) as x
    from public.audit_log l left join public.orders o on o.id = l.target
      join public.schedules sc on sc.id = coalesce(o.schedule_id, l.target)
    where l.actor = p.id and l.at >= v_from and l.at < v_to and l.action in ('ticket_achete', 'ticket_remis', 'car_complet')
      and (p_kind is null or l.action = p_kind) and (p_before is null or l.id < p_before)
      and strpos(public.flat(concat_ws(' ', o.reference, o.passenger_name, o.ticket_number, sc.destination)), public.flat(trim(p_search))) > 0
    order by l.id desc limit 51) q;
  return jsonb_build_object(
    'rows', case when jsonb_array_length(v_rows) > 50 then v_rows - 50 else v_rows end, 'more', jsonb_array_length(v_rows) > 50,
    'since', (select min(at) from public.audit_log where actor = p.id),
    'delivered', (select count(*) from public.audit_log where actor = p.id and action = 'ticket_remis' and at >= v_from and at < v_to),
    -- Achats par jour : ce que l'agent a payé au guichet.
    'days', (select coalesce(jsonb_agg(jsonb_build_object('date', d, 'tickets', n, 'spent', s) order by d desc), '[]') from (
      select (l.at at time zone 'Africa/Ouagadougou')::date d, count(*) n, sum(o.price) s
      from public.audit_log l join public.orders o on o.id = l.target
      where l.actor = p.id and l.action = 'ticket_achete' and l.at >= v_from and l.at < v_to group by 1) t));
end $$;
create index audit_log_actor on public.audit_log (actor, id desc);

-- Supabase ouvre toute nouvelle fonction à tous par défaut : on referme.
revoke execute on function public.create_profile(uuid, text, text, uuid, uuid, uuid, text), public.set_agent_phone(uuid, text, uuid),
  public.agent_history(date, text, text, bigint), public.flat(text) from public, anon, authenticated;
grant execute on function public.agent_history(date, text, text, bigint) to authenticated;
grant execute on function public.create_profile(uuid, text, text, uuid, uuid, uuid, text), public.set_agent_phone(uuid, text, uuid) to service_role;

commit;
