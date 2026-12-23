-- SaaS : comptes « compagnie » (toutes ses gares) et « gare » (une seule gare).
-- Le rôle 'admin' est le super administrateur Kodaticket.
begin;

alter table public.profiles add column company_id uuid references public.companies(id);
alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('agent', 'supervisor', 'admin', 'company', 'station'));
alter table public.profiles add constraint profiles_scope_check check (
  case role when 'company' then company_id is not null and station_id is null
            when 'station' then station_id is not null and company_id is null
            else company_id is null end);

drop function public.create_profile(uuid, text, text, uuid, uuid);
create function public.create_profile(p_id uuid, p_name text, p_role text, p_station uuid, p_by uuid, p_company uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, role, station_id, company_id)
    values (p_id, trim(p_name), p_role, p_station, p_company);
  insert into public.audit_log (actor, action, target, details)
    values (p_by, 'compte_cree', p_id, jsonb_build_object('role', p_role));
end $$;

create or replace function public.my_profile() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'name', p.full_name, 'role', p.role,
    'station', st.name, 'city', st.city, 'company', c.name)
  from public.profiles p left join public.stations st on st.id = p.station_id
    left join public.companies c on c.id = coalesce(p.company_id, st.company_id)
  where p.id = auth.uid() and p.active
    and (p.role not in ('company', 'station') or c.active)
$$;

-- Seule source du périmètre d'un client : toutes les fonctions partner_* s'y réfèrent.
create function public.partner_stations() returns setof uuid
language plpgsql stable security definer set search_path = '' as $$
declare p public.profiles;
begin
  p := public.require_role('company', 'station');
  if not exists (select 1 from public.companies c left join public.stations st on st.id = p.station_id
      where c.id = coalesce(p.company_id, st.company_id) and c.active) then
    raise exception 'Compte suspendu, contactez Kodaticket' using errcode = '42501';
  end if;
  return query select s.id from public.stations s where s.id = p.station_id or s.company_id = p.company_id;
end $$;

create function public.partner_dashboard() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_ids uuid[]; v_month timestamp := date_trunc('month', public.local_now());
begin
  v_ids := array(select public.partner_stations());
  return jsonb_build_object(
    'stations', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'city', s.city, 'name', s.name,
        'open', public.station_is_open(s.id), 'tickets', t.n, 'sales', t.sales, 'commission', t.commission) order by s.city, s.name), '[]')
      from public.stations s cross join lateral (
        select count(*) n, coalesce(sum(o.price), 0) sales, coalesce(sum(o.company_commission), 0) commission
        from public.orders o where o.station_id = s.id and o.status in ('confirmed', 'delivered')
          and o.confirmed_at at time zone 'Africa/Ouagadougou' >= v_month) t
      where s.id = any (v_ids)),
    'schedules', (select coalesce(jsonb_agg(jsonb_build_object('id', sc.id, 'from', s.city, 'station', s.name,
        'to', sc.destination, 'time', to_char(sc.departure_time, 'HH24:MI'), 'price', sc.price, 'active', sc.active,
        'closed', (select coalesce(jsonb_agg(cd.travel_date order by cd.travel_date), '[]') from public.closed_departures cd
          where cd.schedule_id = sc.id and cd.travel_date >= public.local_now()::date))
        order by s.city, sc.destination, sc.departure_time), '[]')
      from public.schedules sc join public.stations s on s.id = sc.station_id where sc.station_id = any (v_ids)),
    'orders', (select coalesce(jsonb_agg(x), '[]') from (
      select jsonb_build_object('id', o.id, 'reference', o.reference, 'status', o.status, 'name', o.passenger_name,
        'from', s.city, 'to', sc.destination, 'date', o.travel_date, 'time', to_char(sc.departure_time, 'HH24:MI'),
        'price', o.price, 'ticket_number', o.ticket_number, 'seat', o.seat) as x
      from public.orders o join public.schedules sc on sc.id = o.schedule_id join public.stations s on s.id = o.station_id
      where o.station_id = any (v_ids) and o.status in ('paid', 'confirmed', 'delivered')
        and o.travel_date >= public.local_now()::date - 30
      order by o.travel_date desc, sc.departure_time desc limit 200) q));
end $$;

create function public.partner_add_schedule(p_station uuid, p_destination text, p_time time, p_price integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if not exists (select 1 from public.partner_stations() x where x = p_station) then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if trim(coalesce(p_destination, '')) = '' then raise exception 'Destination requise'; end if;
  -- Frais et commission : valeurs par défaut, modifiables par le super administrateur seulement.
  insert into public.schedules (station_id, destination, departure_time, price)
    values (p_station, trim(p_destination), p_time, p_price) returning id into v;
  perform public.log_action('horaire_ajoute', v, jsonb_build_object('prix', p_price));
  return v;
end $$;

create function public.partner_update_schedule(p_id uuid, p_price integer, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.schedules set price = p_price, active = p_active
    where id = p_id and station_id in (select public.partner_stations());
  if not found then raise exception 'Accès refusé' using errcode = '42501'; end if;
  perform public.log_action('horaire_modifie', p_id, jsonb_build_object('prix', p_price, 'actif', p_active));
end $$;

-- Ferme ou rouvre la vente d'un départ. Les commandes déjà payées restent à traiter par l'agent.
create function public.partner_set_departure(p_schedule uuid, p_date date, p_open boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.schedules where id = p_schedule and station_id in (select public.partner_stations())) then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_open is null or p_date is null or p_date < public.local_now()::date then raise exception 'Date non disponible'; end if;
  if p_open then delete from public.closed_departures where schedule_id = p_schedule and travel_date = p_date;
  else insert into public.closed_departures values (p_schedule, p_date, auth.uid()) on conflict do nothing;
  end if;
  perform public.log_action(case when p_open then 'depart_rouvert' else 'depart_ferme' end, p_schedule, jsonb_build_object('date', p_date));
end $$;

-- Suspendre une compagnie arrête ses ventes et bloque ses comptes.
create function public.set_company_active(p_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_role('admin');
  update public.companies set active = p_active where id = p_id;
  if not found then raise exception 'Compagnie introuvable'; end if;
  perform public.log_action(case when p_active then 'compagnie_activee' else 'compagnie_suspendue' end, p_id);
end $$;

create or replace function public.admin_catalog() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_role('admin');
  return jsonb_build_object(
    'companies', (select coalesce(jsonb_agg(to_jsonb(c) order by c.name), '[]') from public.companies c),
    'stations', (select coalesce(jsonb_agg(to_jsonb(s) || jsonb_build_object('company', c.name) order by c.name, s.city), '[]')
      from public.stations s join public.companies c on c.id = s.company_id),
    'schedules', (select coalesce(jsonb_agg(to_jsonb(sc) || jsonb_build_object('company', c.name, 'from', s.city,
        'time', to_char(sc.departure_time, 'HH24:MI')) order by c.name, s.city, sc.destination, sc.departure_time), '[]')
      from public.schedules sc join public.stations s on s.id = sc.station_id join public.companies c on c.id = s.company_id),
    'staff', (select coalesce(jsonb_agg(to_jsonb(p) || jsonb_build_object('company', c.name,
        'station', s.city || ' – ' || s.name) order by p.full_name), '[]')
      from public.profiles p left join public.stations s on s.id = p.station_id
        left join public.companies c on c.id = coalesce(p.company_id, s.company_id)));
end $$;

-- Supabase ouvre toute nouvelle fonction à tous par défaut : on referme.
revoke execute on function public.create_profile(uuid, text, text, uuid, uuid, uuid), public.partner_stations(),
  public.partner_dashboard(), public.partner_add_schedule(uuid, text, time, integer),
  public.partner_update_schedule(uuid, integer, boolean), public.partner_set_departure(uuid, date, boolean),
  public.set_company_active(uuid, boolean) from public, anon, authenticated;
grant execute on function public.partner_dashboard(), public.partner_add_schedule(uuid, text, time, integer),
  public.partner_update_schedule(uuid, integer, boolean), public.partner_set_departure(uuid, date, boolean),
  public.set_company_active(uuid, boolean) to authenticated;
grant execute on function public.create_profile(uuid, text, text, uuid, uuid, uuid) to service_role;

commit;
