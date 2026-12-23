-- Kodaticket : schéma, règles métier et droits.
-- Principe : aucune table n'est accessible directement depuis le navigateur.
-- Tout passe par des fonctions qui vérifient le rôle de l'appelant.

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  active boolean not null default true
);

create table public.stations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  city text not null,
  name text not null,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  radius_m integer not null default 200 check (radius_m between 50 and 2000),
  active boolean not null default true
);

create table public.schedules (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references public.stations(id),
  destination text not null,
  departure_time time not null,
  price integer not null check (price > 0),
  service_fee integer not null default 250 check (service_fee >= 0),
  company_commission integer not null default 250 check (company_commission >= 0),
  active boolean not null default true,
  unique (station_id, destination, departure_time)
);

create table public.closed_departures (
  schedule_id uuid not null references public.schedules(id),
  travel_date date not null,
  closed_by uuid,
  primary key (schedule_id, travel_date)
);

create table public.profiles (
  id uuid primary key references auth.users(id),
  full_name text not null,
  role text not null check (role in ('agent', 'supervisor', 'admin')),
  station_id uuid references public.stations(id),
  active boolean not null default true,
  check (role <> 'agent' or station_id is not null)
);

create table public.agent_days (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.profiles(id),
  station_id uuid not null references public.stations(id),
  status text not null check (status in ('pending', 'open', 'rejected', 'closed')),
  opened_at timestamptz not null default now(),
  open_lat double precision not null,
  open_lng double precision not null,
  open_accuracy_m integer not null,
  open_distance_m integer not null,
  selfie_path text not null,
  opening_cash integer not null check (opening_cash >= 0),
  reviewed_by uuid references public.profiles(id),
  closed_at timestamptz,
  close_distance_m integer,
  closing_cash integer check (closing_cash >= 0),
  expected_cash integer
);
create unique index one_active_day_per_agent on public.agent_days (agent_id)
  where status in ('pending', 'open');

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  token uuid not null unique default gen_random_uuid(),
  reference text not null unique,
  schedule_id uuid not null references public.schedules(id),
  station_id uuid not null references public.stations(id),
  travel_date date not null,
  passenger_name text not null,
  phone text not null,
  price integer not null,
  service_fee integer not null,
  company_commission integer not null,
  status text not null default 'pending_payment' check (status in
    ('pending_payment', 'expired', 'paid', 'confirmed', 'delivered', 'refund_due', 'refunded')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes',
  paid_at timestamptz,
  agent_day_id uuid references public.agent_days(id),
  ticket_number text,
  seat text,
  ticket_photo_path text,
  confirm_distance_m integer,
  confirmed_at timestamptz,
  pickup_code text,
  pickup_attempts integer not null default 0,
  delivered_at timestamptz,
  refund_reason text,
  refund_reference text
);
create index orders_station_status on public.orders (station_id, status);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id),
  provider text not null,
  provider_ref text not null,
  amount integer not null,
  created_at timestamptz not null default now(),
  unique (provider, provider_ref)
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  action text not null,
  target uuid,
  details jsonb not null default '{}'
);

create function public.block_audit_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Le journal ne peut pas être modifié';
end $$;
create trigger audit_log_immutable before update or delete on public.audit_log
  for each row execute function public.block_audit_change();
create trigger audit_log_no_truncate before truncate on public.audit_log
  for each statement execute function public.block_audit_change();

-- ---------------------------------------------------------------- outils

create function public.local_now() returns timestamp
language sql stable set search_path = '' as
$$ select now() at time zone 'Africa/Ouagadougou' $$;

create function public.distance_m(lat1 float8, lng1 float8, lat2 float8, lng2 float8) returns integer
language sql immutable set search_path = '' as $$
  select round(2 * 6371000 * asin(least(1, sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2)
    + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)))))::int
$$;

create function public.log_action(p_action text, p_target uuid, p_details jsonb default '{}') returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_log (actor, action, target, details)
  values (auth.uid(), p_action, p_target, p_details)
$$;

create function public.require_role(variadic p_roles text[]) returns public.profiles
language plpgsql stable security definer set search_path = '' as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id = auth.uid() and active;
  if p.id is null or not (p.role = any (p_roles)) then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  return p;
end $$;

create function public.require_open_day() returns public.agent_days
language plpgsql stable security definer set search_path = '' as $$
declare p public.profiles; d public.agent_days;
begin
  p := public.require_role('agent');
  select * into d from public.agent_days where agent_id = p.id and status = 'open';
  if d.id is null then raise exception 'Ouvrez d''abord votre journée'; end if;
  return d;
end $$;

create function public.station_is_open(p_station uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.agent_days d join public.profiles p on p.id = d.agent_id
    where d.station_id = p_station and d.status = 'open' and p.active
      and (d.opened_at at time zone 'Africa/Ouagadougou')::date = public.local_now()::date)
$$;

-- Raison pour laquelle un départ n'est pas vendable, ou null s'il l'est.
create function public.departure_block(p_schedule uuid, p_date date) returns text
language plpgsql stable security definer set search_path = '' as $$
declare s record; today date := public.local_now()::date;
begin
  select sc.*, st.active as st_active, c.active as c_active into s
  from public.schedules sc join public.stations st on st.id = sc.station_id
    join public.companies c on c.id = st.company_id
  where sc.id = p_schedule;
  if not found or not (s.active and s.st_active and s.c_active) then return 'Départ indisponible'; end if;
  if p_date is null or p_date < today or p_date > today + 7 then return 'Date non disponible'; end if;
  if exists (select 1 from public.closed_departures where schedule_id = p_schedule and travel_date = p_date) then
    return 'Complet';
  end if;
  if p_date + s.departure_time < public.local_now() + interval '45 minutes' then return 'Trop tard'; end if;
  if p_date = today and not public.station_is_open(s.station_id) then return 'Agent absent'; end if;
  return null;
end $$;

-- ---------------------------------------------------------------- voyageur

create function public.list_places() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'companies', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name), '[]')
      from public.companies where active),
    'routes', (select coalesce(jsonb_agg(distinct jsonb_build_object(
        'company_id', st.company_id, 'from', st.city, 'to', sc.destination)), '[]')
      from public.schedules sc join public.stations st on st.id = sc.station_id
        join public.companies c on c.id = st.company_id
      where sc.active and st.active and c.active))
$$;

create function public.search_departures(p_from text, p_to text, p_date date, p_company uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', sc.id, 'company', c.name, 'station', st.name, 'from', st.city, 'to', sc.destination,
      'time', to_char(sc.departure_time, 'HH24:MI'), 'price', sc.price, 'fee', sc.service_fee,
      'blocked', public.departure_block(sc.id, p_date)) order by sc.departure_time, c.name), '[]')
  from public.schedules sc join public.stations st on st.id = sc.station_id
    join public.companies c on c.id = st.company_id
  where sc.active and st.active and c.active and st.city = p_from and sc.destination = p_to
    and (p_company is null or c.id = p_company)
$$;

create function public.create_order(p_schedule uuid, p_date date, p_name text, p_phone text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare s public.schedules; reason text; v_phone text; v_token uuid;
begin
  v_phone := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if length(v_phone) = 11 and v_phone like '226%' then v_phone := substr(v_phone, 4); end if;
  if v_phone !~ '^[0-9]{8}$' then raise exception 'Numéro de téléphone invalide (8 chiffres)'; end if;
  if length(trim(coalesce(p_name, ''))) not between 3 and 80 then raise exception 'Indiquez le nom complet du voyageur'; end if;
  reason := public.departure_block(p_schedule, p_date);
  if reason is not null then raise exception 'Réservation impossible : %', lower(reason); end if;
  if (select count(*) from public.orders where phone = v_phone and status = 'pending_payment' and expires_at > now()) >= 3 then
    raise exception 'Trop de commandes en attente pour ce numéro';
  end if;
  select * into s from public.schedules where id = p_schedule;
  insert into public.orders (reference, schedule_id, station_id, travel_date, passenger_name, phone,
      price, service_fee, company_commission)
  values ('KT-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)), s.id, s.station_id, p_date,
      trim(p_name), v_phone, s.price, s.service_fee, s.company_commission)
  returning token into v_token;
  return v_token;
end $$;

create function public.get_order(p_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('reference', o.reference,
    'status', case when o.status = 'pending_payment' and o.expires_at <= now() then 'expired' else o.status end,
    'company', c.name, 'station', st.name, 'from', st.city, 'to', sc.destination,
    'date', o.travel_date, 'time', to_char(sc.departure_time, 'HH24:MI'),
    'name', o.passenger_name, 'price', o.price, 'fee', o.service_fee, 'total', o.price + o.service_fee,
    'expires_at', o.expires_at, 'station_open', public.station_is_open(o.station_id),
    'ticket_number', o.ticket_number, 'seat', o.seat,
    'pickup_code', case when o.status = 'confirmed' then o.pickup_code end,
    'refund_reason', o.refund_reason)
  from public.orders o join public.schedules sc on sc.id = o.schedule_id
    join public.stations st on st.id = o.station_id join public.companies c on c.id = st.company_id
  where o.token = p_token
$$;

-- Appelée uniquement par le serveur, après vérification auprès de l'agrégateur.
-- Rejouer la même notification est sans effet.
create function public.confirm_payment(p_token uuid, p_provider text, p_ref text, p_amount integer) returns text
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_order uuid; v_status text := 'paid'; v_reason text;
begin
  select * into o from public.orders where token = p_token for update;
  if o.id is null then raise exception 'Commande introuvable'; end if;
  select order_id into v_order from public.payments where provider = p_provider and provider_ref = p_ref;
  if found then
    if v_order <> o.id then raise exception 'Référence de paiement déjà utilisée'; end if;
    return o.status;
  end if;
  if p_amount is distinct from o.price + o.service_fee then raise exception 'Montant incorrect'; end if;
  insert into public.payments (order_id, provider, provider_ref, amount) values (o.id, p_provider, p_ref, p_amount);
  if o.status not in ('pending_payment', 'expired') then
    -- Second paiement réel pour une commande déjà payée : à traiter à la main.
    perform public.log_action('double_paiement', o.id, jsonb_build_object('ref', p_ref, 'montant', p_amount));
    return o.status;
  end if;
  -- Argent reçu trop tard ou départ fermé entre-temps : on rembourse, on ne perd pas la trace.
  if o.status = 'expired' or o.expires_at <= now() then
    v_status := 'refund_due'; v_reason := 'Paiement reçu après expiration';
  elsif exists (select 1 from public.closed_departures where schedule_id = o.schedule_id and travel_date = o.travel_date) then
    v_status := 'refund_due'; v_reason := 'Car complet';
  end if;
  update public.orders set status = v_status, paid_at = now(), refund_reason = v_reason where id = o.id;
  perform public.log_action('paiement', o.id, jsonb_build_object('ref', p_ref, 'montant', p_amount, 'statut', v_status));
  return v_status;
end $$;

-- ---------------------------------------------------------------- agent

create function public.my_profile() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'name', p.full_name, 'role', p.role,
    'station', st.name, 'city', st.city, 'company', c.name)
  from public.profiles p left join public.stations st on st.id = p.station_id
    left join public.companies c on c.id = st.company_id
  where p.id = auth.uid() and p.active
$$;

create function public.day_spent(p_day uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(price), 0)::int from public.orders where agent_day_id = p_day and confirmed_at is not null
$$;

create function public.open_day(p_lat float8, p_lng float8, p_accuracy float8, p_cash integer, p_selfie text) returns text
language plpgsql security definer set search_path = '' as $$
declare p public.profiles; st public.stations; dist int; v_status text; v_id uuid;
begin
  p := public.require_role('agent');
  if p_lat is null or p_lng is null or p_accuracy is null then raise exception 'Position GPS requise'; end if;
  if coalesce(p_selfie, '') not like p.id::text || '/%' then raise exception 'Selfie requis'; end if;
  if exists (select 1 from public.agent_days where agent_id = p.id and status in ('pending', 'open')) then
    raise exception 'Une journée est déjà ouverte';
  end if;
  select * into st from public.stations where id = p.station_id;
  dist := public.distance_m(p_lat, p_lng, st.lat, st.lng);
  -- Loin de la gare ou position trop imprécise : le superviseur décide.
  v_status := case when dist <= st.radius_m and p_accuracy <= 200 then 'open' else 'pending' end;
  insert into public.agent_days (agent_id, station_id, status, open_lat, open_lng, open_accuracy_m,
      open_distance_m, selfie_path, opening_cash)
  values (p.id, st.id, v_status, p_lat, p_lng, round(p_accuracy)::int, dist, p_selfie, p_cash)
  returning id into v_id;
  perform public.log_action('ouverture', v_id, jsonb_build_object('distance_m', dist, 'precision_m', round(p_accuracy), 'statut', v_status));
  return v_status;
end $$;

create function public.agent_dashboard() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p public.profiles; d public.agent_days;
begin
  p := public.require_role('agent');
  select * into d from public.agent_days where agent_id = p.id order by opened_at desc limit 1;
  return jsonb_build_object(
    'day', case when d.id is not null then jsonb_build_object('status', d.status, 'opened_at', d.opened_at,
      'distance_m', d.open_distance_m, 'opening_cash', d.opening_cash,
      'remaining_cash', d.opening_cash - public.day_spent(d.id),
      'closing_cash', d.closing_cash, 'expected_cash', d.expected_cash) end,
    'orders', case when d.status = 'open' then (
      select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'reference', o.reference, 'status', o.status,
        'name', o.passenger_name, 'phone', o.phone, 'to', sc.destination, 'date', o.travel_date,
        'time', to_char(sc.departure_time, 'HH24:MI'), 'price', o.price, 'paid_at', o.paid_at,
        'ticket_number', o.ticket_number, 'seat', o.seat, 'locked', o.pickup_attempts >= 5)
        order by o.travel_date, sc.departure_time, o.paid_at), '[]')
      from public.orders o join public.schedules sc on sc.id = o.schedule_id
      where o.station_id = p.station_id and o.status in ('paid', 'confirmed')
        and o.travel_date >= public.local_now()::date - 1) else '[]'::jsonb end);
end $$;

create function public.confirm_ticket(p_order uuid, p_ticket text, p_seat text, p_photo text, p_lat float8, p_lng float8) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.agent_days; o public.orders; st public.stations; dist int;
begin
  d := public.require_open_day();
  select * into o from public.orders where id = p_order and station_id = d.station_id for update;
  if o.id is null then raise exception 'Commande introuvable'; end if;
  if o.status <> 'paid' then raise exception 'Commande déjà traitée'; end if;
  if length(trim(coalesce(p_ticket, ''))) < 2 then raise exception 'Numéro de ticket requis'; end if;
  if coalesce(p_photo, '') not like d.agent_id::text || '/%' then raise exception 'Photo du ticket requise'; end if;
  if p_lat is null or p_lng is null then raise exception 'Position GPS requise'; end if;
  if exists (select 1 from public.orders where station_id = d.station_id and travel_date = o.travel_date
      and lower(ticket_number) = lower(trim(p_ticket))) then
    raise exception 'Ce numéro de ticket est déjà utilisé';
  end if;
  select * into st from public.stations where id = d.station_id;
  dist := public.distance_m(p_lat, p_lng, st.lat, st.lng);
  update public.orders set status = 'confirmed', agent_day_id = d.id, ticket_number = trim(p_ticket),
    seat = nullif(trim(p_seat), ''), ticket_photo_path = p_photo, confirm_distance_m = dist, confirmed_at = now(),
    pickup_code = lpad((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 7))::bit(28)::int % 1000000)::text, 6, '0')
  where id = o.id;
  perform public.log_action('ticket_achete', o.id, jsonb_build_object('ticket', trim(p_ticket), 'distance_m', dist));
end $$;

create function public.mark_full(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.agent_days; o public.orders;
begin
  d := public.require_open_day();
  select * into o from public.orders where id = p_order and station_id = d.station_id for update;
  if o.id is null or o.status <> 'paid' then raise exception 'Commande déjà traitée'; end if;
  insert into public.closed_departures values (o.schedule_id, o.travel_date, d.agent_id) on conflict do nothing;
  update public.orders set status = 'refund_due', refund_reason = 'Car complet'
    where schedule_id = o.schedule_id and travel_date = o.travel_date and status = 'paid';
  perform public.log_action('car_complet', o.schedule_id, jsonb_build_object('date', o.travel_date));
end $$;

-- Renvoie {ok:false} au lieu d'une erreur : une erreur annulerait le compteur d'essais.
create function public.deliver_order(p_order uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d public.agent_days; o public.orders;
begin
  d := public.require_open_day();
  select * into o from public.orders where id = p_order and station_id = d.station_id for update;
  if o.id is null or o.status <> 'confirmed' then raise exception 'Commande déjà traitée'; end if;
  if o.pickup_attempts >= 5 then
    return jsonb_build_object('ok', false, 'message', 'Code bloqué, appelez le superviseur');
  end if;
  if trim(p_code) is distinct from o.pickup_code then
    update public.orders set pickup_attempts = pickup_attempts + 1 where id = o.id;
    perform public.log_action('code_errone', o.id);
    return jsonb_build_object('ok', false, 'message', format('Code incorrect, %s essai(s) restant(s)', 4 - o.pickup_attempts));
  end if;
  update public.orders set status = 'delivered', delivered_at = now() where id = o.id;
  perform public.log_action('ticket_remis', o.id);
  return jsonb_build_object('ok', true);
end $$;

create function public.close_day(p_lat float8, p_lng float8, p_cash integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d public.agent_days; st public.stations; v_expected int; dist int;
begin
  d := public.require_open_day();
  if p_lat is null or p_lng is null then raise exception 'Position GPS requise'; end if;
  if p_cash is null then raise exception 'Montant de caisse requis'; end if;
  select * into st from public.stations where id = d.station_id;
  v_expected := d.opening_cash - public.day_spent(d.id);
  dist := public.distance_m(p_lat, p_lng, st.lat, st.lng);
  update public.agent_days set status = 'closed', closed_at = now(), closing_cash = p_cash,
    expected_cash = v_expected, close_distance_m = dist where id = d.id;
  perform public.log_action('fermeture', d.id, jsonb_build_object('attendu', v_expected, 'compte', p_cash, 'distance_m', dist));
  return jsonb_build_object('expected', v_expected, 'counted', p_cash, 'gap', p_cash - v_expected);
end $$;

-- ---------------------------------------------------------------- superviseur

create function public.supervisor_dashboard() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_role('supervisor', 'admin');
  return jsonb_build_object(
    'days', (select coalesce(jsonb_agg(x order by x->>'opened_at' desc), '[]') from (
      select jsonb_build_object('id', d.id, 'agent', p.full_name, 'station', st.name, 'city', st.city, 'status', d.status,
        'opened_at', d.opened_at, 'closed_at', d.closed_at, 'distance_m', d.open_distance_m,
        'accuracy_m', d.open_accuracy_m, 'radius_m', st.radius_m, 'lat', d.open_lat, 'lng', d.open_lng,
        'selfie_path', d.selfie_path, 'opening_cash', d.opening_cash, 'closing_cash', d.closing_cash,
        'close_distance_m', d.close_distance_m,
        'expected_cash', coalesce(d.expected_cash, d.opening_cash - public.day_spent(d.id))) as x
      from public.agent_days d join public.profiles p on p.id = d.agent_id join public.stations st on st.id = d.station_id
      where d.opened_at > now() - interval '3 days' or d.status in ('pending', 'open')) q),
    'orders', (select coalesce(jsonb_agg(x order by x->>'created_at' desc), '[]') from (
      select jsonb_build_object('id', o.id, 'reference', o.reference, 'status', o.status, 'name', o.passenger_name,
        'phone', o.phone, 'from', st.city, 'to', sc.destination, 'company', c.name, 'date', o.travel_date,
        'time', to_char(sc.departure_time, 'HH24:MI'), 'total', o.price + o.service_fee, 'created_at', o.created_at,
        'ticket_number', o.ticket_number, 'photo_path', o.ticket_photo_path, 'reason', o.refund_reason,
        'far', coalesce(o.confirm_distance_m > st.radius_m, false), 'locked', o.pickup_attempts >= 5,
        'late', o.status = 'paid' and o.paid_at < now() - interval '15 minutes'
          and (o.travel_date = public.local_now()::date or public.station_is_open(o.station_id))) as x
      from public.orders o join public.schedules sc on sc.id = o.schedule_id
        join public.stations st on st.id = o.station_id join public.companies c on c.id = st.company_id
      where o.paid_at is not null and (o.status in ('paid', 'refund_due') or o.paid_at > now() - interval '7 days')
      order by o.created_at desc limit 200) q),
    'today', (select jsonb_build_object('tickets', count(*), 'collected', coalesce(sum(o.price + o.service_fee), 0),
        'margin', coalesce(sum(o.service_fee + o.company_commission), 0))
      from public.orders o where o.status in ('confirmed', 'delivered')
        and (o.confirmed_at at time zone 'Africa/Ouagadougou')::date = public.local_now()::date));
end $$;

create function public.review_day(p_day uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.profiles;
begin
  p := public.require_role('supervisor', 'admin');
  if p_accept is null then raise exception 'Décision requise'; end if;
  update public.agent_days set status = case when p_accept then 'open' else 'rejected' end, reviewed_by = p.id
    where id = p_day and status = 'pending';
  if not found then raise exception 'Journée déjà traitée'; end if;
  perform public.log_action(case when p_accept then 'ouverture_acceptee' else 'ouverture_refusee' end, p_day);
end $$;

create function public.unlock_pickup(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_role('supervisor', 'admin');
  update public.orders set pickup_attempts = 0 where id = p_order and status = 'confirmed';
  if not found then raise exception 'Commande introuvable'; end if;
  perform public.log_action('code_debloque', p_order);
end $$;

-- ---------------------------------------------------------------- administrateur

create function public.mark_refunded(p_order uuid, p_reference text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_role('admin');
  if length(trim(coalesce(p_reference, ''))) < 3 then raise exception 'Référence du remboursement requise'; end if;
  update public.orders set status = 'refunded', refund_reference = trim(p_reference)
    where id = p_order and status = 'refund_due';
  if not found then raise exception 'Commande déjà traitée'; end if;
  perform public.log_action('remboursement', p_order, jsonb_build_object('ref', trim(p_reference)));
end $$;

create function public.admin_catalog() returns jsonb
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
    'staff', (select coalesce(jsonb_agg(to_jsonb(p) || jsonb_build_object('station', s.city || ' – ' || s.name) order by p.full_name), '[]')
      from public.profiles p left join public.stations s on s.id = p.station_id));
end $$;

create function public.add_company(p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  perform public.require_role('admin');
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Nom requis'; end if;
  insert into public.companies (name) values (trim(p_name)) returning id into v;
  perform public.log_action('compagnie_ajoutee', v);
  return v;
end $$;

create function public.add_station(p_company uuid, p_city text, p_name text, p_lat float8, p_lng float8, p_radius integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  perform public.require_role('admin');
  if trim(coalesce(p_city, '')) = '' or trim(coalesce(p_name, '')) = '' then raise exception 'Ville et nom requis'; end if;
  insert into public.stations (company_id, city, name, lat, lng, radius_m)
    values (p_company, trim(p_city), trim(p_name), p_lat, p_lng, p_radius) returning id into v;
  perform public.log_action('gare_ajoutee', v);
  return v;
end $$;

create function public.add_schedule(p_station uuid, p_destination text, p_time time, p_price integer, p_fee integer, p_commission integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  perform public.require_role('admin');
  if trim(coalesce(p_destination, '')) = '' then raise exception 'Destination requise'; end if;
  insert into public.schedules (station_id, destination, departure_time, price, service_fee, company_commission)
    values (p_station, trim(p_destination), p_time, p_price, p_fee, p_commission) returning id into v;
  perform public.log_action('horaire_ajoute', v, jsonb_build_object('prix', p_price, 'frais', p_fee, 'commission', p_commission));
  return v;
end $$;

create function public.update_schedule(p_id uuid, p_price integer, p_fee integer, p_commission integer, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_role('admin');
  update public.schedules set price = p_price, service_fee = p_fee, company_commission = p_commission, active = p_active
    where id = p_id;
  if not found then raise exception 'Horaire introuvable'; end if;
  perform public.log_action('horaire_modifie', p_id, jsonb_build_object('prix', p_price, 'frais', p_fee, 'commission', p_commission, 'actif', p_active));
end $$;

create function public.set_staff_active(p_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_role('admin');
  if p_id = auth.uid() then raise exception 'Vous ne pouvez pas désactiver votre propre compte'; end if;
  update public.profiles set active = p_active where id = p_id;
  if not found then raise exception 'Compte introuvable'; end if;
  perform public.log_action(case when p_active then 'compte_active' else 'compte_desactive' end, p_id);
end $$;

-- Appelée par le serveur après création du compte dans Supabase Auth.
create function public.create_profile(p_id uuid, p_name text, p_role text, p_station uuid, p_by uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, role, station_id) values (p_id, trim(p_name), p_role, p_station);
  insert into public.audit_log (actor, action, target, details)
    values (p_by, 'compte_cree', p_id, jsonb_build_object('role', p_role));
end $$;

create function public.is_active_admin(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = p_id and active and role = 'admin')
$$;

-- ---------------------------------------------------------------- droits

do $$ declare t text; begin
  foreach t in array array['companies','stations','schedules','closed_departures','profiles','agent_days','orders','payments','audit_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.list_places(), public.search_departures(text, text, date, uuid),
  public.create_order(uuid, date, text, text), public.get_order(uuid) to anon, authenticated;
grant execute on function public.my_profile(), public.open_day(float8, float8, float8, integer, text),
  public.agent_dashboard(), public.confirm_ticket(uuid, text, text, text, float8, float8), public.mark_full(uuid),
  public.deliver_order(uuid, text), public.close_day(float8, float8, integer),
  public.supervisor_dashboard(), public.review_day(uuid, boolean), public.unlock_pickup(uuid),
  public.mark_refunded(uuid, text), public.admin_catalog(), public.add_company(text),
  public.add_station(uuid, text, text, float8, float8, integer),
  public.add_schedule(uuid, text, time, integer, integer, integer),
  public.update_schedule(uuid, integer, integer, integer, boolean),
  public.set_staff_active(uuid, boolean) to authenticated;
grant execute on function public.confirm_payment(uuid, text, text, integer),
  public.create_profile(uuid, text, text, uuid, uuid), public.get_order(uuid),
  public.is_active_admin(uuid) to service_role;

-- Photos (selfies, tickets) : espace privé, chacun écrit dans son dossier.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('preuves', 'preuves', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']);

create function public.can_view_proofs() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and active and role in ('supervisor', 'admin'))
$$;
revoke execute on function public.can_view_proofs() from public, anon;
grant execute on function public.can_view_proofs() to authenticated;

create policy preuves_ajout on storage.objects for insert to authenticated
  with check (bucket_id = 'preuves' and (storage.foldername(name))[1] = auth.uid()::text);
create policy preuves_lecture on storage.objects for select to authenticated
  using (bucket_id = 'preuves' and ((storage.foldername(name))[1] = auth.uid()::text or public.can_view_proofs()));
